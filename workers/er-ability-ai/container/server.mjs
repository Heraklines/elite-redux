import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import readline from "node:readline";
import { pathToFileURL } from "node:url";

const port = Number(process.env.PORT || 8080);
const codexHome = process.env.CODEX_HOME || "/var/lib/ability-ai/codex";
const codexBin = process.env.CODEX_BIN || "codex";
const codexCwd = process.env.CODEX_CWD || "/srv/empty";
const authPath = `${codexHome}/auth.json`;
const instanceId = randomUUID();
const codexModel = process.env.CODEX_MODEL || "gpt-5.6-luna";
const codexEffort = process.env.CODEX_EFFORT || "high";
const nimModel = process.env.NVIDIA_NIM_MODEL || "moonshotai/kimi-k3";
const nimFallbackModel = process.env.NVIDIA_NIM_FALLBACK_MODEL || "deepseek-ai/deepseek-v4-flash-0731";
const nimKey = process.env.NVIDIA_NIM_API_KEY || "";
const openaiKey = process.env.OPENAI_API_KEY || "";
const openaiModel = process.env.OPENAI_MODEL || "gpt-6.1-terra";
const openaiEffort = process.env.OPENAI_REASONING_EFFORT || "medium";
const maxGenerateBodyBytes = 8_388_608;
let activeTurn = null;
let generationBusy = false;

const parameterValueSchema = {
  anyOf: [
    { type: "string" },
    { type: "number" },
    { type: "boolean" },
    { type: "null" },
    { type: "array", items: { type: "string" }, maxItems: 32 },
    { type: "array", items: { type: "number" }, maxItems: 32 },
    { type: "array", items: { type: "boolean" }, maxItems: 32 },
  ],
};

const parameterOverridesSchema = {
  type: "object",
  additionalProperties: parameterValueSchema,
};

const sourceSchema = {
  type: "object",
  properties: {
    abilityId: { type: "integer", minimum: 1 },
    attrIndex: { type: "integer", minimum: 0 },
    attrType: { type: "string", minLength: 2, maxLength: 120 },
    parameterOverrides: parameterOverridesSchema,
  },
  required: ["abilityId", "attrIndex", "attrType"],
  additionalProperties: false,
};

const conditionReferenceSchema = {
  type: "object",
  properties: {
    abilityId: { type: "integer", minimum: 1 },
    attrIndex: { type: "integer", minimum: 0 },
    attrType: { type: "string", minLength: 2, maxLength: 120 },
    kind: { type: "string", enum: ["ability", "holder", "event"] },
    conditionIndex: { type: ["integer", "null"], minimum: 0 },
    parameterOverrides: parameterOverridesSchema,
  },
  required: ["abilityId", "attrIndex", "attrType", "kind", "conditionIndex"],
  additionalProperties: false,
};

const filterSchema = {
  type: "object",
  properties: {
    type: { type: ["string", "null"] },
    category: { type: ["string", "null"] },
    flag: { type: ["string", "null"] },
    damaging: { type: ["boolean", "null"] },
  },
  required: ["type", "category", "flag", "damaging"],
  additionalProperties: false,
};

const simpleConditionSchema = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["holder-hp", "holder-status", "other-status", "weather", "terrain", "move"] },
    minPercent: { type: ["number", "null"] },
    maxPercent: { type: ["number", "null"] },
    status: { type: ["string", "null"] },
    weather: { type: ["string", "null"] },
    terrain: { type: ["string", "null"] },
    filter: filterSchema,
  },
  required: ["kind", "minPercent", "maxPercent", "status", "weather", "terrain", "filter"],
  additionalProperties: false,
};

const simpleEffectSchema = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: ["stat-stage", "status", "heal-percent", "cure-status", "set-weather", "set-terrain"],
    },
    target: { enum: [null, "holder", "other", "holder-side", "opposing-side"] },
    stat: { enum: [null, "ATK", "DEF", "SPATK", "SPDEF", "SPD", "ACC", "EVA"] },
    stages: { type: ["integer", "null"] },
    status: { type: ["string", "null"] },
    percent: { type: ["number", "null"] },
    weather: { type: ["string", "null"] },
    terrain: { type: ["string", "null"] },
  },
  required: ["kind", "target", "stat", "stages", "status", "percent", "weather", "terrain"],
  additionalProperties: false,
};

const modifierSchema = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["move-power", "received-damage", "stat-multiplier", "priority"] },
    multiplier: { type: ["number", "null"] },
    stat: { type: ["string", "null"] },
    amount: { type: ["integer", "null"] },
    filter: filterSchema,
  },
  required: ["kind", "multiplier", "stat", "amount", "filter"],
  additionalProperties: false,
};

const outputSchema = {
  type: "object",
  properties: {
    explanation: { type: "string", minLength: 1, maxLength: 1000 },
    blueprint: {
      type: "object",
      properties: {
        version: { type: "integer", enum: [1] },
        id: { type: "integer", minimum: 20000, maximum: 29999 },
        name: { type: "string", minLength: 2, maxLength: 40 },
        description: { type: "string", minLength: 2, maxLength: 500 },
        generation: { type: "integer", minimum: 1, maximum: 9 },
        includes: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 12 },
        mechanics: { type: "array", items: sourceSchema, maxItems: 64 },
        componentRules: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            properties: {
              key: { type: "string", pattern: "^[a-z0-9-]{1,48}$" },
              prerequisiteHooks: { type: "array", items: sourceSchema, maxItems: 7 },
              hook: sourceSchema,
              chance: { type: "number", minimum: 1, maximum: 100 },
              conditionLogic: { type: "string", enum: ["all", "any"] },
              conditions: {
                type: "array",
                items: { anyOf: [conditionReferenceSchema, simpleConditionSchema] },
                maxItems: 16,
              },
              effects: {
                type: "array",
                items: { anyOf: [sourceSchema, simpleEffectSchema] },
                minItems: 1,
                maxItems: 8,
              },
            },
            required: ["key", "prerequisiteHooks", "hook", "chance", "conditionLogic", "conditions", "effects"],
            additionalProperties: false,
          },
        },
        rules: {
          type: "array",
          maxItems: 24,
          items: {
            type: "object",
            properties: {
              key: { type: "string", pattern: "^[a-z0-9-]{1,40}$" },
              trigger: {
                type: "string",
                enum: ["on-entry", "after-attack", "after-hit", "after-ko", "end-turn", "after-faint"],
              },
              chance: { type: "number", minimum: 1, maximum: 100 },
              conditionLogic: { type: "string", enum: ["all", "any"] },
              conditions: { type: "array", items: simpleConditionSchema, maxItems: 8 },
              effects: { type: "array", items: simpleEffectSchema, minItems: 1, maxItems: 8 },
            },
            required: ["key", "trigger", "chance", "conditionLogic", "conditions", "effects"],
            additionalProperties: false,
          },
        },
        modifiers: { type: "array", items: modifierSchema, maxItems: 24 },
        flags: {
          type: "object",
          properties: {
            bypassFaint: { type: "boolean" },
            ignorable: { type: "boolean" },
            unsuppressable: { type: "boolean" },
            uncopiable: { type: "boolean" },
            unreplaceable: { type: "boolean" },
          },
          required: ["bypassFaint", "ignorable", "unsuppressable", "uncopiable", "unreplaceable"],
          additionalProperties: false,
        },
      },
      required: [
        "version",
        "id",
        "name",
        "description",
        "generation",
        "includes",
        "mechanics",
        "componentRules",
        "rules",
        "modifiers",
        "flags",
      ],
      additionalProperties: false,
    },
  },
  required: ["explanation", "blueprint"],
  additionalProperties: false,
};

const _catalogSearchPlanSchema = {
  type: "object",
  properties: {
    queries: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["components", "abilities", "moves"] },
          role: { type: "string", enum: ["any", "hook", "condition", "effect", "parameter"] },
          query: { type: "string", minLength: 2, maxLength: 120 },
          limit: { type: "integer", minimum: 1, maximum: 24 },
        },
        required: ["scope", "role", "query", "limit"],
        additionalProperties: false,
      },
    },
  },
  required: ["queries"],
  additionalProperties: false,
};

const componentPartSelectionSchema = {
  type: "object",
  properties: {
    componentId: { type: "string", pattern: "^c[0-9]+$" },
    partIndex: { type: ["integer", "null"], minimum: 0 },
    parameterOverrides: parameterOverridesSchema,
  },
  required: ["componentId", "partIndex", "parameterOverrides"],
  additionalProperties: false,
};

const assemblyPlanSchema = {
  type: "object",
  properties: {
    explanation: { type: "string", minLength: 1, maxLength: 1000 },
    draft: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 2, maxLength: 40 },
        description: { type: "string", minLength: 2, maxLength: 500 },
        generation: { type: "integer", minimum: 1, maximum: 9 },
        includes: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 12 },
        componentRules: {
          type: "array",
          maxItems: 32,
          items: {
            type: "object",
            properties: {
              key: { type: "string", pattern: "^[a-z0-9-]{1,48}$" },
              prerequisiteHooks: { type: "array", items: componentPartSelectionSchema, maxItems: 7 },
              hook: componentPartSelectionSchema,
              chance: { type: "number", minimum: 1, maximum: 100 },
              conditionLogic: { type: "string", enum: ["all", "any"] },
              conditions: {
                type: "array",
                items: { anyOf: [componentPartSelectionSchema, simpleConditionSchema] },
                maxItems: 16,
              },
              effects: {
                type: "array",
                items: { anyOf: [componentPartSelectionSchema, simpleEffectSchema] },
                minItems: 1,
                maxItems: 8,
              },
            },
            required: ["key", "prerequisiteHooks", "hook", "chance", "conditionLogic", "conditions", "effects"],
            additionalProperties: false,
          },
        },
        rules: outputSchema.properties.blueprint.properties.rules,
        modifiers: outputSchema.properties.blueprint.properties.modifiers,
        flags: outputSchema.properties.blueprint.properties.flags,
      },
      required: ["name", "description", "generation", "includes", "componentRules", "rules", "modifiers", "flags"],
      additionalProperties: false,
    },
  },
  required: ["explanation", "draft"],
  additionalProperties: false,
};

function componentIdsForRole(searchContext, role) {
  return searchContext.components
    .filter(component => {
      if (role === "hook") {
        return component.selectableParts.hook;
      }
      const indexes =
        role === "condition" ? component.selectableParts.conditionIndexes : component.selectableParts.effectIndexes;
      return indexes.length > 0;
    })
    .map(component => component.componentId);
}

function componentSelectionSchemaForRole(searchContext, role) {
  const componentIds = componentIdsForRole(searchContext, role);
  const variants = [];
  for (const component of searchContext.components) {
    if (!componentIds.includes(component.componentId)) {
      continue;
    }
    const schema = structuredClone(componentPartSelectionSchema);
    schema.properties.componentId.enum = [component.componentId];
    schema.properties.partIndex.enum =
      role === "hook"
        ? [null]
        : role === "condition"
          ? component.selectableParts.conditionIndexes
          : component.selectableParts.effectIndexes;
    const parameterProperties = {};
    for (const parameter of component.rule.parameters || []) {
      if (parameter.path) {
        parameterProperties[parameter.path] = { $ref: "#/$defs/parameterValue" };
      }
    }
    schema.properties.parameterOverrides = {
      type: "object",
      properties: parameterProperties,
      additionalProperties: false,
    };
    variants.push(schema);
  }
  return variants.length > 0 ? { anyOf: variants } : null;
}

function catalogEnum(values, extras = []) {
  return [...new Set([null, ...extras, ...(values || [])])];
}

function primitiveSchemasForCatalog(catalog) {
  const conditionSchema = structuredClone(simpleConditionSchema);
  conditionSchema.properties.status.enum = catalogEnum(catalog.statuses, ["NONE"]);
  conditionSchema.properties.weather.enum = catalogEnum(catalog.weathers);
  conditionSchema.properties.terrain.enum = catalogEnum(catalog.terrains);
  conditionSchema.properties.filter.properties.type.enum = catalogEnum(catalog.types);
  conditionSchema.properties.filter.properties.category.enum = catalogEnum(catalog.categories);
  conditionSchema.properties.filter.properties.flag.enum = catalogEnum(catalog.moveFlags);

  const effectSchema = structuredClone(simpleEffectSchema);
  effectSchema.properties.status.enum = catalogEnum(catalog.statuses, ["NONE", "ANY"]);
  effectSchema.properties.weather.enum = catalogEnum(catalog.weathers);
  effectSchema.properties.terrain.enum = catalogEnum(catalog.terrains);

  const modifierSchemaForCatalog = structuredClone(modifierSchema);
  modifierSchemaForCatalog.properties.stat.enum = catalogEnum(catalog.statMultiplierStats);
  modifierSchemaForCatalog.properties.filter.properties.type.enum = catalogEnum(catalog.types);
  modifierSchemaForCatalog.properties.filter.properties.category.enum = catalogEnum(catalog.categories);
  modifierSchemaForCatalog.properties.filter.properties.flag.enum = catalogEnum(catalog.moveFlags);
  return { conditionSchema, effectSchema, modifierSchema: modifierSchemaForCatalog };
}

function isPrimitiveStatRuleRequest(payload) {
  if (activeVocabularyAssets) {
    return false;
  }
  const prompt = normalizedSearchText(payload.prompt);
  const namesAbility = (payload.abilityIndex || []).some(ability => {
    const name = normalizedSearchText(ability.name);
    return name.length >= 3 && containsCatalogName(prompt, name);
  });
  return (
    requestedMoveEntries(payload).length === 0
    && !namesAbility
    && /\b(?:raise|lower|boost|drop|increase|decrease)\b/.test(prompt)
    && /\b(?:attack|defense|special attack|special defense|speed|accuracy|evasion|atk|def|spatk|spdef|spd)\b/.test(
      prompt,
    )
  );
}

function assemblyPlanSchemaForSearch(searchContext, catalog, payload) {
  const schema = structuredClone(assemblyPlanSchema);
  const ruleProperties = schema.properties.draft.properties.componentRules.items.properties;
  const hookSchema = componentSelectionSchemaForRole(searchContext, "hook");
  const componentConditionSchema = componentSelectionSchemaForRole(searchContext, "condition");
  const componentEffectSchema = componentSelectionSchemaForRole(searchContext, "effect");
  const primitiveSchemas = primitiveSchemasForCatalog(catalog);
  schema.$defs = {
    parameterValue: parameterValueSchema,
    hook: hookSchema || componentPartSelectionSchema,
    condition: primitiveSchemas.conditionSchema,
    effect: primitiveSchemas.effectSchema,
  };
  ruleProperties.prerequisiteHooks.items = { $ref: "#/$defs/hook" };
  ruleProperties.hook = { $ref: "#/$defs/hook" };
  schema.$defs.componentCondition = componentConditionSchema
    ? componentConditionSchema
    : primitiveSchemas.conditionSchema;
  schema.$defs.componentEffect = componentEffectSchema ? componentEffectSchema : primitiveSchemas.effectSchema;
  ruleProperties.conditions.items.anyOf = componentConditionSchema
    ? [{ $ref: "#/$defs/componentCondition" }, { $ref: "#/$defs/condition" }]
    : [{ $ref: "#/$defs/condition" }];
  ruleProperties.effects.items.anyOf = componentEffectSchema
    ? [{ $ref: "#/$defs/componentEffect" }, { $ref: "#/$defs/effect" }]
    : [{ $ref: "#/$defs/effect" }];
  const primitiveRuleProperties = schema.properties.draft.properties.rules.items.properties;
  primitiveRuleProperties.conditions.items = { $ref: "#/$defs/condition" };
  primitiveRuleProperties.effects.items = { $ref: "#/$defs/effect" };
  schema.properties.draft.properties.modifiers.items = primitiveSchemas.modifierSchema;
  if (isPrimitiveStatRuleRequest(payload)) {
    schema.properties.draft.properties.componentRules = { type: "array", maxItems: 0 };
  }
  if (searchContext.vocabulary) {
    const composition = compositionSchemaFor(searchContext.vocabulary);
    Object.assign(schema.$defs, composition.defs);
    schema.properties.draft.properties.composition = composition.property;
    schema.properties.draft.required.push("composition");
  }
  return schema;
}

const _blueprintExamples = [
  {
    explanation: "Burn contact targets after attacking.",
    blueprint: {
      version: 1,
      id: 20000,
      name: "Cinder Touch",
      description: "After this Pokemon lands a damaging contact Fire-type move, it burns the target.",
      generation: 9,
      includes: [],
      mechanics: [],
      componentRules: [],
      rules: [
        {
          key: "burn-contact-target",
          trigger: "after-attack",
          chance: 100,
          conditionLogic: "all",
          conditions: [
            {
              kind: "move",
              minPercent: null,
              maxPercent: null,
              status: null,
              weather: null,
              terrain: null,
              filter: { type: "FIRE", category: null, flag: "MAKES_CONTACT", damaging: true },
            },
          ],
          effects: [
            {
              kind: "status",
              target: "other",
              stat: null,
              stages: null,
              status: "BURN",
              percent: null,
              weather: null,
              terrain: null,
            },
          ],
        },
      ],
      modifiers: [],
      flags: { bypassFaint: false, ignorable: false, unsuppressable: false, uncopiable: false, unreplaceable: false },
    },
  },
  {
    explanation: "Arm a scripted Eruption while the holder is at low HP, then use it after attacking.",
    blueprint: {
      version: 1,
      id: 20001,
      name: "Critical Eruption",
      description: "At low HP, this Pokemon follows its attack with a 50 BP Eruption.",
      generation: 9,
      includes: [],
      mechanics: [],
      componentRules: [
        {
          key: "low-hp-eruption",
          prerequisiteHooks: [{ abilityId: 66, attrIndex: 0, attrType: "LowHpMoveTypePowerBoostAbAttr" }],
          hook: { abilityId: 5119, attrIndex: 0, attrType: "PostAttackScriptedMoveAbAttr" },
          chance: 100,
          conditionLogic: "all",
          conditions: [
            {
              abilityId: 66,
              attrIndex: 0,
              attrType: "LowHpMoveTypePowerBoostAbAttr",
              kind: "holder",
              conditionIndex: null,
            },
            {
              abilityId: 5119,
              attrIndex: 0,
              attrType: "PostAttackScriptedMoveAbAttr",
              kind: "event",
              conditionIndex: null,
            },
          ],
          effects: [
            {
              abilityId: 5119,
              attrIndex: 0,
              attrType: "PostAttackScriptedMoveAbAttr",
              parameterOverrides: { "opts.moveId": 284, "opts.power": 50 },
            },
          ],
        },
      ],
      rules: [],
      modifiers: [],
      flags: { bypassFaint: false, ignorable: false, unsuppressable: false, uncopiable: false, unreplaceable: false },
    },
  },
  {
    explanation: "Combine two complete abilities and add a filtered passive modifier.",
    blueprint: {
      version: 1,
      id: 20002,
      name: "Blazing Dancer",
      description: "Has the complete effects of Blaze and Dancer, and further strengthens Fire-type moves.",
      generation: 9,
      includes: [66, 216],
      mechanics: [],
      componentRules: [],
      rules: [],
      modifiers: [
        {
          kind: "move-power",
          multiplier: 1.2,
          stat: null,
          amount: null,
          filter: { type: "FIRE", category: null, flag: null, damaging: true },
        },
      ],
      flags: { bypassFaint: false, ignorable: false, unsuppressable: false, uncopiable: false, unreplaceable: false },
    },
  },
];

function writeJson(response, value, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function readBody(request, limit = maxGenerateBodyBytes) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) {
      throw Object.assign(new Error("Request is too large"), { status: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function ndjson(response, value) {
  response.write(`${JSON.stringify(value)}\n`);
}

function errorInfo(error) {
  const value = error?.codexErrorInfo || error?.error?.codexErrorInfo || {};
  return {
    message: error?.message || error?.error?.message || String(error),
    type: typeof value === "string" ? value : value.type || Object.keys(value)[0] || "Other",
  };
}

class CodexRpc {
  child = null;
  pending = new Map();
  listeners = new Set();
  nextId = 1;
  starting = null;

  async start() {
    if (this.starting) {
      return this.starting;
    }
    if (this.child && !this.child.killed) {
      return;
    }
    this.starting = this.startProcess();
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
  }

  async startProcess() {
    await mkdir(codexHome, { recursive: true });
    this.child = spawn(codexBin, ["app-server"], {
      cwd: codexCwd,
      env: { ...process.env, CODEX_HOME: codexHome, HOME: process.env.HOME || "/var/lib/ability-ai" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const lines = readline.createInterface({ input: this.child.stdout });
    lines.on("line", line => this.receive(line));
    this.child.stderr.on("data", chunk => process.stderr.write(chunk));
    this.child.once("exit", (code, signal) => {
      const error = new Error(`Codex App Server exited (${code ?? signal ?? "unknown"})`);
      for (const pending of this.pending.values()) {
        pending.reject(error);
      }
      this.pending.clear();
      this.child = null;
    });
    await new Promise((resolve, reject) => {
      this.child.once("spawn", resolve);
      this.child.once("error", reject);
    });
    await this.request("initialize", {
      clientInfo: { name: "er_ability_studio", title: "ER Ability Studio", version: "1.0.0" },
      capabilities: { experimentalApi: true },
    });
    this.notify("initialized", {});
  }

  receive(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.id !== undefined && !message.method) {
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      this.pending.delete(message.id);
      if (message.error) {
        pending.reject(Object.assign(new Error(message.error.message || "Codex request failed"), message.error));
      } else {
        pending.resolve(message.result);
      }
      return;
    }
    if (message.id !== undefined && message.method) {
      this.send({ id: message.id, result: { decision: "decline" } });
      return;
    }
    for (const listener of this.listeners) {
      listener(message);
    }
  }

  send(message) {
    if (!this.child?.stdin.writable) {
      throw new Error("Codex App Server is unavailable");
    }
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  notify(method, params) {
    this.send({ method, params });
  }

  async request(method, params = {}, timeoutMs = 30_000) {
    if (method !== "initialize") {
      await this.start();
    }
    const id = this.nextId++;
    const promise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: value => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: error => {
          clearTimeout(timeout);
          reject(error);
        },
      });
    });
    this.send({ method, id, params });
    return promise;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

const rpc = new CodexRpc();

function stripNulls(value) {
  if (Array.isArray(value)) {
    return value.map(stripNulls);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== null) {
      result[key] = stripNulls(item);
    }
  }
  return result;
}

function extractJson(text, source = "primary model", fallback = true) {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {}
    }
    const detail = trimmed.length === 0 ? "the response was empty" : "the response was not valid JSON";
    throw Object.assign(new Error(`The ${source} could not produce a valid ability blueprint: ${detail}`), {
      fallback,
    });
  }
}

function messageContentText(content) {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map(part => {
      if (typeof part === "string") {
        return part;
      }
      if (typeof part?.text === "string") {
        return part.text;
      }
      if (typeof part?.content === "string") {
        return part.content;
      }
      return "";
    })
    .join("");
}

function completedTurnText(turn) {
  const items = Array.isArray(turn?.items) ? turn.items : [];
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item?.type === "agentMessage" && typeof item.text === "string" && item.text.trim()) {
      return item.text;
    }
  }
  return "";
}

function sourceKey(source) {
  return `${source.abilityId}:${source.attrIndex}:${source.attrType}`;
}

function validateParameterOverrides(source, parameters, payload, label) {
  const overrides = source.parameterOverrides;
  if (overrides === undefined) {
    return;
  }
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new Error(`${label} parameter overrides must be an object`);
  }
  if (Object.keys(overrides).length > 32) {
    throw new Error(`${label} has too many parameter overrides`);
  }
  const definitions = new Map((parameters || []).map(parameter => [parameter.path || parameter.key, parameter]));
  const moveIds = new Set((payload.moveIndex || []).map(move => Number(move.id)));
  const abilityIds = new Set((payload.abilityIndex || []).map(ability => Number(ability.id)));
  for (const [path, value] of Object.entries(overrides)) {
    const parameter = definitions.get(path);
    const options = parameter?.options || payload.componentOptionSets?.[parameter?.optionsRef] || [];
    if (!parameter?.editable) {
      throw new Error(`${label} cannot override ${path}`);
    }
    if (value === null) {
      if (!parameter.optional) {
        throw new Error(`${label} cannot clear ${path}`);
      }
      continue;
    }
    if (parameter.control === "ability") {
      if (!Number.isInteger(value) || !abilityIds.has(value)) {
        throw new Error(`${label}.${path} is not an available ability id`);
      }
    } else if (parameter.control === "move") {
      if (!Number.isInteger(value) || !moveIds.has(value)) {
        throw new Error(`${label}.${path} is not an available move id`);
      }
    } else if (parameter.control === "move-list") {
      if (!Array.isArray(value) || value.some(item => !Number.isInteger(item) || !moveIds.has(item))) {
        throw new Error(`${label}.${path} contains an unavailable move id`);
      }
    } else if (parameter.control === "number") {
      if (
        typeof value !== "number"
        || !Number.isFinite(value)
        || (parameter.min !== undefined && value < parameter.min)
        || (parameter.max !== undefined && value > parameter.max)
      ) {
        throw new Error(`${label}.${path} is outside its valid range`);
      }
    } else if (parameter.control === "number-list") {
      if (
        !Array.isArray(value)
        || value.length === 0
        || value.some(
          item =>
            typeof item !== "number"
            || !Number.isFinite(item)
            || (parameter.min !== undefined && item < parameter.min)
            || (parameter.max !== undefined && item > parameter.max),
        )
      ) {
        throw new Error(`${label}.${path} contains an invalid number`);
      }
    } else if (parameter.control === "boolean") {
      if (typeof value !== "boolean") {
        throw new Error(`${label}.${path} must be boolean`);
      }
    } else if (parameter.control === "select") {
      if (!options.some(option => option.value === value)) {
        throw new Error(`${label}.${path} is not an available option`);
      }
    } else if (parameter.control === "multi-select") {
      if (!Array.isArray(value) || value.some(item => !options.some(option => option.value === item))) {
        throw new Error(`${label}.${path} contains an unavailable option`);
      }
    } else if (parameter.control === "text") {
      if (typeof value !== "string" || value.length > 500) {
        throw new Error(`${label}.${path} must be text`);
      }
    } else {
      throw new Error(`${label}.${path} is not safely configurable`);
    }
  }
}

function requireCatalogValue(values, value, label) {
  if (value != null && !values.includes(value)) {
    throw new Error(`${label} is not available`);
  }
}

function validateMoveFilter(filter, catalog, label) {
  if (!filter || typeof filter !== "object" || Array.isArray(filter)) {
    throw new Error(`${label} must define a move filter`);
  }
  requireCatalogValue(catalog.types || [], filter.type, `${label}.type`);
  requireCatalogValue(catalog.categories || [], filter.category, `${label}.category`);
  requireCatalogValue(catalog.moveFlags || [], filter.flag, `${label}.flag`);
  if (filter.damaging != null && typeof filter.damaging !== "boolean") {
    throw new Error(`${label}.damaging must be boolean`);
  }
}

function validateSimpleCondition(condition, catalog, label) {
  requireCatalogValue(catalog.conditionKinds || [], condition.kind, `${label}.kind`);
  if (condition.kind === "move") {
    validateMoveFilter(condition.filter, catalog, `${label}.filter`);
  }
  if ((condition.kind === "holder-status" || condition.kind === "other-status") && condition.status !== "NONE") {
    requireCatalogValue(catalog.statuses || [], condition.status, `${label}.status`);
  }
  if (condition.kind === "weather") {
    requireCatalogValue(catalog.weathers || [], condition.weather, `${label}.weather`);
  }
  if (condition.kind === "terrain") {
    requireCatalogValue(catalog.terrains || [], condition.terrain, `${label}.terrain`);
  }
  for (const key of ["minPercent", "maxPercent"]) {
    if (condition[key] != null && (typeof condition[key] !== "number" || condition[key] < 0 || condition[key] > 100)) {
      throw new Error(`${label}.${key} must be 0-100`);
    }
  }
}

function validateSimpleEffect(effect, catalog, label) {
  requireCatalogValue(catalog.effectKinds || [], effect.kind, `${label}.kind`);
  if (effect.target != null) {
    requireCatalogValue(catalog.targets || [], effect.target, `${label}.target`);
  }
  if (effect.kind === "stat-stage") {
    requireCatalogValue(catalog.stats || [], effect.stat, `${label}.stat`);
    if (!Number.isInteger(effect.stages) || effect.stages === 0 || Math.abs(effect.stages) > 6) {
      throw new Error(`${label}.stages must be a non-zero integer from -6 to 6`);
    }
  } else if (effect.kind === "status") {
    requireCatalogValue(catalog.statuses || [], effect.status, `${label}.status`);
  } else if (effect.kind === "heal-percent") {
    if (typeof effect.percent !== "number" || effect.percent < 1 || effect.percent > 100) {
      throw new Error(`${label}.percent must be 1-100`);
    }
  } else if (effect.kind === "set-weather") {
    requireCatalogValue(catalog.weathers || [], effect.weather, `${label}.weather`);
  } else if (effect.kind === "set-terrain") {
    requireCatalogValue(catalog.terrains || [], effect.terrain, `${label}.terrain`);
  }
}

function validateModifier(modifier, catalog, label) {
  requireCatalogValue(catalog.modifierKinds || [], modifier.kind, `${label}.kind`);
  if (modifier.kind === "move-power" || modifier.kind === "received-damage") {
    if (typeof modifier.multiplier !== "number" || !Number.isFinite(modifier.multiplier)) {
      throw new Error(`${label}.multiplier must be a number`);
    }
    validateMoveFilter(modifier.filter, catalog, `${label}.filter`);
  } else if (modifier.kind === "stat-multiplier") {
    requireCatalogValue(catalog.statMultiplierStats || [], modifier.stat, `${label}.stat`);
    if (typeof modifier.multiplier !== "number" || !Number.isFinite(modifier.multiplier)) {
      throw new Error(`${label}.multiplier must be a number`);
    }
  } else if (modifier.kind === "priority" && !Number.isInteger(modifier.amount)) {
    throw new Error(`${label}.amount must be an integer`);
  }
}

function validateBlueprintShape(result, payload) {
  const blueprint = result?.blueprint;
  const catalog = payload.primitiveCatalog || {};
  if (!blueprint || typeof blueprint !== "object" || Array.isArray(blueprint)) {
    throw new Error("The model did not return an ability blueprint");
  }
  if (typeof result.explanation !== "string" || result.explanation.trim().length === 0) {
    throw new Error("The model did not explain the generated draft");
  }
  if (
    (blueprint.version !== 1 && blueprint.version !== 2)
    || !Number.isInteger(blueprint.id)
    || blueprint.id < 20000
    || blueprint.id > 29999
  ) {
    throw new Error("The model returned invalid blueprint identity fields");
  }
  if (typeof blueprint.name !== "string" || blueprint.name.trim().length < 2 || blueprint.name.length > 40) {
    throw new Error("The model returned an invalid ability name");
  }
  if (
    typeof blueprint.description !== "string"
    || blueprint.description.trim().length < 2
    || blueprint.description.length > 500
  ) {
    throw new Error("The model returned an invalid ability description");
  }
  const limits = { includes: 12, mechanics: 64, componentRules: 32, rules: 24, modifiers: 24 };
  for (const [key, limit] of Object.entries(limits)) {
    if (!Array.isArray(blueprint[key]) || blueprint[key].length > limit) {
      throw new Error(`The model returned an invalid ${key} list`);
    }
  }
  if (
    blueprint.composition !== undefined
    && (!Array.isArray(blueprint.composition) || blueprint.composition.length > 32)
  ) {
    throw new Error("The model returned an invalid composition list");
  }
  if (Object.keys(limits).every(key => blueprint[key].length === 0) && blueprint.composition?.length === 0) {
    throw new Error("The model returned an empty ability blueprint");
  }
  const componentKeys = new Set();
  for (const [index, rule] of blueprint.componentRules.entries()) {
    if (!rule || typeof rule !== "object" || !/^[a-z0-9-]{1,48}$/.test(rule.key) || componentKeys.has(rule.key)) {
      throw new Error(`Component rule ${index + 1} has an invalid key`);
    }
    componentKeys.add(rule.key);
    if (!rule.hook || !Array.isArray(rule.prerequisiteHooks) || !Array.isArray(rule.conditions)) {
      throw new Error(`Component rule ${index + 1} is incomplete`);
    }
    if (!Array.isArray(rule.effects) || rule.effects.length === 0) {
      throw new Error(`Component rule ${index + 1} has no effects`);
    }
    if (rule.chance < 1 || rule.chance > 100 || !["all", "any"].includes(rule.conditionLogic)) {
      throw new Error(`Component rule ${index + 1} has invalid execution settings`);
    }
    for (const [conditionIndex, condition] of rule.conditions.entries()) {
      if (!Number.isInteger(condition.abilityId)) {
        validateSimpleCondition(condition, catalog, `Component rule ${index + 1} condition ${conditionIndex + 1}`);
      }
    }
    for (const [effectIndex, effect] of rule.effects.entries()) {
      if (!Number.isInteger(effect.abilityId)) {
        validateSimpleEffect(effect, catalog, `Component rule ${index + 1} effect ${effectIndex + 1}`);
      }
    }
  }
  const ruleKeys = new Set();
  for (const [index, rule] of blueprint.rules.entries()) {
    if (!rule || typeof rule !== "object" || !/^[a-z0-9-]{1,40}$/.test(rule.key) || ruleKeys.has(rule.key)) {
      throw new Error(`Rule ${index + 1} has an invalid key`);
    }
    ruleKeys.add(rule.key);
    requireCatalogValue(catalog.triggers || [], rule.trigger, `Rule ${index + 1}.trigger`);
    if (rule.chance < 1 || rule.chance > 100 || !["all", "any"].includes(rule.conditionLogic)) {
      throw new Error(`Rule ${index + 1} has invalid execution settings`);
    }
    if (!Array.isArray(rule.conditions) || !Array.isArray(rule.effects) || rule.effects.length === 0) {
      throw new Error(`Rule ${index + 1} is incomplete`);
    }
    rule.conditions.forEach((condition, conditionIndex) =>
      validateSimpleCondition(condition, catalog, `Rule ${index + 1} condition ${conditionIndex + 1}`),
    );
    rule.effects.forEach((effect, effectIndex) =>
      validateSimpleEffect(effect, catalog, `Rule ${index + 1} effect ${effectIndex + 1}`),
    );
  }
  blueprint.modifiers.forEach((modifier, index) => validateModifier(modifier, catalog, `Modifier ${index + 1}`));
}

function validateSources(result, payload) {
  validateBlueprintShape(result, payload);
  const abilityIds = new Set((payload.abilityIndex || []).map(ability => Number(ability.id)));
  const hooks = new Map();
  const conditions = new Map();
  const effects = new Map();
  for (const ability of payload.componentCandidates || []) {
    for (const rule of ability.rules || []) {
      hooks.set(sourceKey(rule.source), { hook: rule.hook, parameters: rule.parameters });
      for (const condition of rule.conditions || []) {
        conditions.set(`${sourceKey(condition.source)}:${condition.kind}:${condition.source.conditionIndex ?? ""}`, {
          condition,
          hook: rule.hook,
          parameters: rule.parameters,
        });
      }
      for (const effect of rule.effects || []) {
        effects.set(sourceKey(effect.source), {
          effect,
          hook: rule.hook,
          parameters: effect.parameters || rule.parameters,
        });
      }
    }
  }
  const blueprint = result.blueprint;
  for (const id of blueprint.includes || []) {
    if (!abilityIds.has(Number(id))) {
      throw new Error(`The model referenced unknown ability #${id}`);
    }
  }
  const componentRuleKeys = new Set((blueprint.componentRules || []).map(rule => rule.key));
  const migratedMechanics = (blueprint.mechanics || []).map((source, index) => {
    const key = sourceKey(source);
    const hook = hooks.get(key);
    const effect = effects.get(key);
    if (!hook || !effect) {
      throw new Error(`The model referenced an unavailable runtime component (${key})`);
    }
    validateParameterOverrides(source, effect.parameters || hook.parameters, payload, `DO ${key}`);
    let ruleKey = `ai-mechanic-${index + 1}`;
    while (componentRuleKeys.has(ruleKey)) {
      ruleKey = `${ruleKey}-migrated`;
    }
    componentRuleKeys.add(ruleKey);
    return {
      key: ruleKey,
      prerequisiteHooks: [],
      hook: {
        abilityId: source.abilityId,
        attrIndex: source.attrIndex,
        attrType: source.attrType,
      },
      chance: 100,
      conditionLogic: "all",
      conditions: [],
      effects: [{ ...source }],
    };
  });
  blueprint.mechanics = [];
  blueprint.componentRules = [...(blueprint.componentRules || []), ...migratedMechanics];
  for (const rule of blueprint.componentRules || []) {
    for (const hook of [...(rule.prerequisiteHooks || []), rule.hook]) {
      const candidate = hooks.get(sourceKey(hook));
      if (!candidate) {
        throw new Error(`The model referenced an unavailable WHEN component (${sourceKey(hook)})`);
      }
      validateParameterOverrides(hook, candidate.parameters, payload, `WHEN ${sourceKey(hook)}`);
    }
    for (const condition of rule.conditions || []) {
      if (!Number.isInteger(condition.abilityId)) {
        continue;
      }
      if (condition.kind && condition.kind !== "ability") {
        condition.conditionIndex = undefined;
      }
      const key = `${sourceKey(condition)}:${condition.kind}:${condition.conditionIndex ?? ""}`;
      const candidate = conditions.get(key);
      if (!candidate) {
        throw new Error(`The model referenced an unavailable IF component (${key})`);
      }
      validateParameterOverrides(condition, candidate.parameters, payload, `IF ${key}`);
    }
    for (const effect of rule.effects || []) {
      if (!Number.isInteger(effect.abilityId)) {
        continue;
      }
      const candidate = effects.get(sourceKey(effect));
      if (!candidate) {
        throw new Error(`The model referenced an unavailable DO component (${sourceKey(effect)})`);
      }
      validateParameterOverrides(effect, candidate.parameters, payload, `DO ${sourceKey(effect)}`);
    }
  }
  validateCompositionBlueprint(result);
}

function requestedMoveIds(payload) {
  return requestedMoveEntries(payload).map(move => Number(move.id));
}

function blueprintMoveIds(result, payload) {
  const parametersBySource = new Map();
  for (const ability of payload.componentCandidates) {
    for (const rule of ability.rules || []) {
      parametersBySource.set(sourceKey(rule.source), rule.parameters || []);
      for (const condition of rule.conditions || []) {
        parametersBySource.set(sourceKey(condition.source), rule.parameters || []);
      }
      for (const effect of rule.effects || []) {
        parametersBySource.set(sourceKey(effect.source), effect.parameters || rule.parameters || []);
      }
    }
  }
  const ids = new Set();
  const collect = source => {
    if (!source) {
      return;
    }
    for (const parameter of parametersBySource.get(sourceKey(source)) || []) {
      if (parameter.control !== "move" && parameter.control !== "move-list") {
        continue;
      }
      const path = parameter.path || parameter.key;
      const value = Object.hasOwn(source.parameterOverrides || {}, path)
        ? source.parameterOverrides[path]
        : Object.hasOwn(parameter, "rawValue")
          ? parameter.rawValue
          : parameter.value;
      for (const moveId of Array.isArray(value) ? value : [value]) {
        if (Number.isInteger(Number(moveId))) {
          ids.add(Number(moveId));
        }
      }
    }
  };
  for (const rule of result.blueprint.componentRules || []) {
    collect(rule.hook);
    rule.conditions?.forEach(collect);
    rule.effects?.forEach(collect);
  }
  for (const moveId of compositionMoveIds(result.blueprint, payload)) {
    ids.add(moveId);
  }
  return ids;
}

function requestedStatChanges(prompt) {
  const statIds = {
    accuracy: "ACC",
    attack: "ATK",
    defense: "DEF",
    evasion: "EVA",
    "special attack": "SPATK",
    "special defense": "SPDEF",
    speed: "SPD",
  };
  const changes = [];
  const pattern =
    /\b(raise|raises|boost|boosts|increase|increases|lower|lowers|drop|drops)\b([^.;,]{0,60}?)\b(special attack|special defense|attack|defense|speed|accuracy|evasion)\b\s+by\s+(\d+)\s+stages?/gi;
  for (const match of prompt.matchAll(pattern)) {
    const direction = /^(?:lower|lowers|drop|drops)$/i.test(match[1]) ? -1 : 1;
    const target = /\b(?:target|opponent|foe|enemy)\b/i.test(match[2]) ? "other" : "holder";
    changes.push({ target, stat: statIds[match[3].toLowerCase()], stages: direction * Number(match[4]) });
  }
  return changes;
}

function blueprintHasStatChange(result, expected) {
  return (
    compositionHasStatChange(result.blueprint, expected)
    || (result.blueprint.rules || []).some(rule =>
      (rule.effects || []).some(
        effect =>
          effect.kind === "stat-stage"
          && effect.target === expected.target
          && effect.stat === expected.stat
          && Number(effect.stages) === expected.stages,
      ),
    )
  );
}

function blueprintMovePower(result, moveId, payload = {}) {
  const composed = compositionMovePower(result.blueprint, payload, moveId);
  if (composed !== null) {
    return composed;
  }
  const sources = [];
  for (const rule of result.blueprint.componentRules || []) {
    sources.push(rule.hook, ...(rule.prerequisiteHooks || []), ...(rule.conditions || []), ...(rule.effects || []));
  }
  for (const source of sources) {
    const overrides = source?.parameterOverrides || {};
    const moveEntry = Object.entries(overrides).find(([path]) => /(?:^|\.)(?:move|moveId)$/i.test(path));
    if (Number(moveEntry?.[1]) !== moveId) {
      continue;
    }
    const powerEntry = Object.entries(overrides).find(([path]) => /(?:power|basePower)$/i.test(path));
    if (powerEntry) {
      return Number(powerEntry[1]);
    }
  }
  return null;
}

function validatePromptRequirements(result, payload) {
  const prompt = normalizedSearchText(payload.prompt);
  for (const abilityId of result.blueprint.includes || []) {
    const ability = payload.abilityIndex.find(candidate => Number(candidate.id) === Number(abilityId));
    const name = normalizedSearchText(ability?.name);
    if (!name || !containsCatalogName(prompt, name)) {
      throw new Error(`Generated draft included unrelated ability ${ability?.name || abilityId}`);
    }
  }
  for (const expected of requestedStatChanges(payload.prompt)) {
    if (!blueprintHasStatChange(result, expected)) {
      throw new Error(
        `Generated draft omitted the requested ${expected.target} ${expected.stat} ${expected.stages > 0 ? "+" : ""}${expected.stages} stage change`,
      );
    }
  }
  const requiredMoves = requestedMoveIds(payload);
  if (requiredMoves.length === 0) {
    return;
  }
  const usedMoves = blueprintMoveIds(result, payload);
  const missingMove = requiredMoves.find(moveId => !usedMoves.has(moveId));
  if (missingMove !== undefined) {
    const move = payload.moveIndex.find(candidate => Number(candidate.id) === missingMove);
    throw new Error(`Generated draft omitted the requested move ${move?.name || missingMove}`);
  }
  const powerMatch = payload.prompt.match(/\b(\d{1,3})\s*(?:BP|base power)\b/i);
  if (powerMatch) {
    const expectedPower = Number(powerMatch[1]);
    const wrongPowerMove = requiredMoves.find(moveId => blueprintMovePower(result, moveId, payload) !== expectedPower);
    if (wrongPowerMove !== undefined) {
      const move = payload.moveIndex.find(candidate => Number(candidate.id) === wrongPowerMove);
      throw new Error(`Generated draft did not set ${move?.name || wrongPowerMove} to ${expectedPower} BP`);
    }
  }
}

function normalizedSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function containsCatalogName(text, name) {
  return ` ${normalizedSearchText(text)} `.includes(` ${normalizedSearchText(name)} `);
}

const catalogSearchStopWords = new Set([
  "ability",
  "after",
  "against",
  "also",
  "and",
  "create",
  "does",
  "each",
  "from",
  "holder",
  "into",
  "move",
  "opponent",
  "pokemon",
  "stage",
  "target",
  "that",
  "the",
  "then",
  "this",
  "uses",
  "when",
  "with",
]);

function catalogSearchTerms(value) {
  return [
    ...new Set(
      normalizedSearchText(value)
        .split(" ")
        .filter(term => term.length >= 3 && !catalogSearchStopWords.has(term)),
    ),
  ];
}

function componentRoleValue(rule, role) {
  if (role === "hook") {
    return { label: rule.label, hook: rule.hook, source: rule.source };
  }
  if (role === "condition") {
    return rule.conditions || [];
  }
  if (role === "effect") {
    return { label: rule.label, effects: rule.effects || [], source: rule.source };
  }
  if (role === "parameter") {
    return rule.parameters || [];
  }
  return rule;
}

function componentSearchScore(query, terms, rule, role = "any", requestedMoves = []) {
  const text = normalizedSearchText(JSON.stringify(componentRoleValue(rule, role)));
  if (!text) {
    return 0;
  }
  let score = terms.reduce((total, term) => total + (text.includes(term) ? Math.min(term.length, 8) : 0), 0);
  if (query.length >= 4 && text.includes(query)) {
    score += 80;
  }
  if (/\bon entry\b|\bswitch(?:es|ed|ing)? in\b/.test(query) && /on entry|post summon/.test(text)) {
    score += 40;
  }
  if (/\bafter (?:landing|using)\b|\bafter attack/.test(query) && /after landing|post attack/.test(text)) {
    score += 40;
  }
  if (/\bend of (?:each |the )?turn\b/.test(query) && /end of each turn|post turn/.test(text)) {
    score += 40;
  }
  if (/\bcontact\b/.test(query) && /contact/.test(text)) {
    score += 24;
  }
  if (/\b(?:raise|lower|boost|drop)\b/.test(query) && /stat stage|stage change/.test(text)) {
    score += 24;
  }
  if (requestedMoves.length > 0) {
    const controls = new Set((rule.parameters || []).map(parameter => parameter.control));
    if (controls.has("move")) {
      score += 100;
      if (/scripted move|post summon|post attack/.test(text)) {
        score += 60;
      }
    } else if (controls.has("move-list")) {
      score += 20;
    }
  }
  return score;
}

const FIELD_AND_COMMON_MOVE_NAMES = new Set([
  "psychic terrain",
  "electric terrain",
  "grassy terrain",
  "misty terrain",
  "sandstorm",
  "hail",
  "snowscape",
  "rain dance",
  "sunny day",
  "trick room",
  "gravity",
  "tailwind",
  "mist",
  "safeguard",
  "reflect",
  "light screen",
  "toxic",
  "recover",
  "rest",
  "protect",
  "substitute",
  "growth",
  "curse",
  "counter",
  "bide",
  "focus energy",
  "transform",
  "metronome",
  "mimic",
  "sketch",
  // Mechanic words that are also move names: "gain 1 soul charge" or "block status moves" must not force the move.
  "charge",
  "block",
  "stockpile",
  "disable",
  "taunt",
  "encore",
  "torment",
  "stealth rock",
  "spikes",
  "toxic spikes",
  "sticky web",
  "aurora veil",
  "heal block",
  "embargo",
  "wish",
  "haze",
  "endure",
  "roar",
  "whirlwind",
  "trick",
  "fling",
  "recycle",
  "snatch",
  "thief",
  "drain",
  "bite",
  "cut",
  "pound",
  "rage",
  "spark",
  "splash",
  "strength",
  "flash",
  "charm",
  "swagger",
  "yawn",
  "amnesia",
  "barrier",
  "minimize",
  "leech seed",
  "perish song",
  "destiny bond",
  "ingrain",
  "aqua ring",
  "magnet rise",
]);

function requestedMoveEntries(payload) {
  const query = normalizedSearchText(payload.prompt);
  return (payload.moveIndex || []).filter(move => {
    const name = normalizedSearchText(move.name);
    if (name.length < 3 || !containsCatalogName(query, name)) {
      return false;
    }
    if (FIELD_AND_COMMON_MOVE_NAMES.has(name)) {
      const explicitUse = new RegExp(
        `\\b(?:use|uses|cast|casts|fire|fires|launch|launches|execute|executes|with the move|move)\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        "i",
      );
      return explicitUse.test(query);
    }
    return true;
  });
}

function defaultCatalogSearchPlan(payload) {
  const queries = [{ scope: "components", role: "any", query: payload.prompt, limit: 16 }];
  const clauses = payload.prompt
    .split(/[,;]|\b(?:and then|then|additionally|also)\b/gi)
    .map(clause => clause.trim())
    .filter(clause => clause.length >= 4 && clause.length <= 120);
  for (const clause of clauses.slice(0, 6)) {
    queries.push({ scope: "components", role: "any", query: clause, limit: 8 });
  }
  for (const move of requestedMoveEntries(payload)) {
    queries.push({ scope: "moves", role: "any", query: move.name, limit: 4 });
    queries.push({ scope: "components", role: "effect", query: `scripted move ${payload.prompt}`, limit: 10 });
  }
  for (const ability of payload.abilityIndex || []) {
    const name = normalizedSearchText(ability.name);
    if (name.length >= 3 && containsCatalogName(payload.prompt, name)) {
      queries.push({ scope: "abilities", role: "any", query: ability.name, limit: 4 });
    }
  }
  return { queries: queries.slice(0, 12) };
}

function normalizeCatalogSearchPlan(plan, payload) {
  const combined = [
    ...defaultCatalogSearchPlan(payload).queries,
    ...(Array.isArray(plan?.queries) ? plan.queries : []),
  ];
  const queries = [];
  const seen = new Set();
  for (const raw of combined) {
    const scope = ["components", "abilities", "moves"].includes(raw?.scope) ? raw.scope : "components";
    const role = ["any", "hook", "condition", "effect", "parameter"].includes(raw?.role) ? raw.role : "any";
    const query = String(raw?.query || "")
      .trim()
      .slice(0, 120);
    if (query.length < 2) {
      continue;
    }
    const key = `${scope}:${role}:${normalizedSearchText(query)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    queries.push({ scope, role, query, limit: Math.max(1, Math.min(24, Number(raw.limit) || 12)) });
  }
  return { queries: queries.slice(0, 20) };
}

function catalogValueScore(query, value) {
  const normalizedQuery = normalizedSearchText(query);
  const text = normalizedSearchText(JSON.stringify(value));
  const terms = catalogSearchTerms(normalizedQuery);
  let score = terms.reduce((total, term) => total + (text.includes(term) ? Math.min(term.length, 8) : 0), 0);
  if (text.includes(normalizedQuery)) {
    score += 80;
  }
  return score;
}

function executeCatalogSearch(payload, rawPlan, assets = activeVocabularyAssets) {
  const plan = normalizeCatalogSearchPlan(rawPlan, payload);
  const requestedMoves = requestedMoveEntries(payload);
  const components = new Map();
  const abilities = new Map();
  const moves = new Map();
  const searches = [];
  let componentRuleCount = 0;
  for (const ability of payload.componentCandidates || []) {
    componentRuleCount += (ability.rules || []).length;
  }
  for (const search of plan.queries) {
    const query = normalizedSearchText(search.query);
    if (search.scope === "components") {
      const terms = catalogSearchTerms(query);
      const matches = [];
      for (const ability of payload.componentCandidates || []) {
        for (const [ruleIndex, rule] of (ability.rules || []).entries()) {
          const score = componentSearchScore(query, terms, rule, search.role, requestedMoves);
          if (score > 0) {
            matches.push({ ability, rule, ruleIndex, score });
          }
        }
      }
      matches.sort((left, right) => right.score - left.score);
      for (const match of matches.slice(0, search.limit)) {
        const key = `${match.ability.id}:${match.ruleIndex}`;
        components.set(key, {
          ability: {
            id: match.ability.id,
            name: match.ability.name,
            description: match.ability.description,
          },
          rule: match.rule,
        });
      }
      searches.push({ ...search, matches: Math.min(matches.length, search.limit) });
    } else if (search.scope === "abilities") {
      const matches = (payload.abilityIndex || [])
        .map(ability => ({ ability, score: catalogValueScore(query, ability) }))
        .filter(match => match.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, search.limit);
      for (const match of matches) {
        abilities.set(Number(match.ability.id), match.ability);
      }
      searches.push({ ...search, matches: matches.length });
    } else {
      const matches = (payload.moveIndex || [])
        .map(move => ({ move, score: catalogValueScore(query, move) }))
        .filter(match => match.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, search.limit);
      for (const match of matches) {
        moves.set(Number(match.move.id), match.move);
      }
      searches.push({ ...search, matches: matches.length });
    }
  }
  for (const move of requestedMoves) {
    moves.set(Number(move.id), move);
  }
  return {
    catalogCounts: {
      abilities: (payload.abilityIndex || []).length,
      componentRules: componentRuleCount,
      moves: (payload.moveIndex || []).length,
    },
    searches,
    requestedMoves: requestedMoves.map(move => ({
      id: move.id,
      name: move.name,
      type: move.type,
      category: move.category,
      power: move.power,
      enumName: moveEnumName(move.name),
    })),
    vocabulary: assets ? vocabularyContextFor(assets, payload.prompt) : undefined,
    components: [...components.values()].slice(0, 120).map((component, index) => ({
      componentId: `c${index}`,
      selectableParts: {
        hook: Boolean(component.rule.source),
        conditionIndexes: (component.rule.conditions || [])
          .map((condition, conditionIndex) => (condition.source ? conditionIndex : null))
          .filter(conditionIndex => conditionIndex !== null),
        effectIndexes: (component.rule.effects || [])
          .map((effect, effectIndex) => (effect.source ? effectIndex : null))
          .filter(effectIndex => effectIndex !== null),
      },
      ...component,
    })),
    abilities: [...abilities.values()].slice(0, 48),
    moves: [...moves.values()].slice(0, 48),
  };
}

function expandComponentSelection(selection, searchContext, role) {
  const component = searchContext.components.find(candidate => candidate.componentId === selection?.componentId);
  if (!component) {
    throw new Error(`Unknown catalog component ${selection?.componentId || "missing"}`);
  }
  let source;
  let selectedPart;
  if (role === "condition") {
    selectedPart = component.rule.conditions?.[selection.partIndex ?? 0];
    source = selectedPart?.source;
    if (!source && component.selectableParts.conditionIndexes.length === 1) {
      selectedPart = component.rule.conditions[component.selectableParts.conditionIndexes[0]];
      source = selectedPart.source;
    }
  } else if (role === "effect") {
    source = component.rule.effects?.[selection.partIndex ?? 0]?.source;
    if (!source && component.selectableParts.effectIndexes.length === 1) {
      source = component.rule.effects[component.selectableParts.effectIndexes[0]].source;
    }
  } else {
    source = component.rule.source;
  }
  if (!source) {
    throw new Error(`${selection.componentId} has no selectable ${role}`);
  }
  const expanded = { ...source };
  if (role === "condition") {
    expanded.kind = selectedPart.kind;
  }
  if (selection.parameterOverrides && Object.keys(selection.parameterOverrides).length > 0) {
    expanded.parameterOverrides = selection.parameterOverrides;
  }
  return expanded;
}

function expandAssemblyPart(part, searchContext, role) {
  if (part && Object.hasOwn(part, "componentId")) {
    return expandComponentSelection(part, searchContext, role);
  }
  return part;
}

function expandAssemblyPlan(result, searchContext) {
  const draft = result?.draft;
  if (!draft) {
    throw new Error("The model returned an empty ability blueprint");
  }
  const composition = Array.isArray(draft.composition) ? draft.composition : [];
  return {
    explanation: result.explanation,
    blueprint: {
      // Version 2 only means the blueprint carries `composition`; everything else stays a version 1 blueprint.
      version: composition.length > 0 ? 2 : 1,
      id: 20000,
      name: draft.name,
      description: draft.description,
      generation: draft.generation,
      includes: draft.includes || [],
      mechanics: [],
      componentRules: (draft.componentRules || []).map(rule => ({
        key: rule.key,
        prerequisiteHooks: (rule.prerequisiteHooks || []).map(selection =>
          expandComponentSelection(selection, searchContext, "hook"),
        ),
        hook: expandComponentSelection(rule.hook, searchContext, "hook"),
        chance: rule.chance,
        conditionLogic: rule.conditionLogic,
        conditions: (rule.conditions || []).map(part => expandAssemblyPart(part, searchContext, "condition")),
        effects: (rule.effects || []).map(part => expandAssemblyPart(part, searchContext, "effect")),
      })),
      ...(composition.length > 0
        ? {
            composition: composition.map(rule => ({
              key: rule.key,
              when: { block: rule.when?.block },
              if: rule.if || [],
              do: rule.do || [],
              chance: rule.chance ?? 100,
            })),
          }
        : {}),
      rules: draft.rules || [],
      modifiers: draft.modifiers || [],
      flags: draft.flags,
    },
  };
}

function normalizedPrimitiveAlias(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizePrimitiveAliases(result) {
  const triggerAliases = {
    "after-landing-a-move": "after-attack",
    "after-landing-a-hit": "after-attack",
    "after-attacking": "after-attack",
    "after-being-hit": "after-hit",
    "on-entry": "on-entry",
    "end-of-turn": "end-turn",
  };
  const conditionAliases = {
    "move-filter": "move",
    "move-condition": "move",
    hp: "holder-hp",
    status: "holder-status",
  };
  const effectAliases = {
    stat: "stat-stage",
    "stat-change": "stat-stage",
    "change-stat-stages": "stat-stage",
    heal: "heal-percent",
    "apply-status": "status",
  };
  const targetAliases = {
    self: "holder",
    user: "holder",
    target: "other",
    opponent: "other",
    foe: "other",
  };
  const statAliases = {
    atk: "ATK",
    attack: "ATK",
    def: "DEF",
    defense: "DEF",
    spatk: "SPATK",
    "special-attack": "SPATK",
    spdef: "SPDEF",
    "special-defense": "SPDEF",
    spd: "SPD",
    speed: "SPD",
    acc: "ACC",
    accuracy: "ACC",
    eva: "EVA",
    evasion: "EVA",
  };
  normalizeCompositionParams(result);
  if (
    Array.isArray(result.blueprint?.modifiers)
    && result.blueprint.modifiers.length > 0
    && ((result.blueprint.composition || []).length > 0
      || (result.blueprint.componentRules || []).length > 0
      || (result.blueprint.rules || []).length > 0)
  ) {
    result.blueprint.modifiers = result.blueprint.modifiers.filter(
      mod => !(mod && typeof mod.multiplier === "number" && mod.multiplier === 1 && !mod.type && !mod.category),
    );
  }
  for (const rule of [...(result.blueprint.rules || []), ...(result.blueprint.componentRules || [])]) {
    const triggerKey = normalizedPrimitiveAlias(rule.trigger);
    if (rule.trigger != null) {
      rule.trigger = triggerAliases[triggerKey] || rule.trigger;
    }
    for (const condition of rule.conditions || []) {
      if (Number.isInteger(condition.abilityId)) {
        continue;
      }
      const kindKey = normalizedPrimitiveAlias(condition.kind);
      condition.kind = conditionAliases[kindKey] || condition.kind;
      if (condition.filter) {
        condition.filter.type = condition.filter.type?.toUpperCase() || condition.filter.type;
        condition.filter.category = condition.filter.category?.toUpperCase() || condition.filter.category;
        condition.filter.flag =
          condition.filter.flag?.toUpperCase().replace(/[^A-Z0-9]+/g, "_") || condition.filter.flag;
      }
    }
    for (const effect of rule.effects || []) {
      if (Number.isInteger(effect.abilityId)) {
        continue;
      }
      const kindKey = normalizedPrimitiveAlias(effect.kind);
      const targetKey = normalizedPrimitiveAlias(effect.target);
      const statKey = normalizedPrimitiveAlias(effect.stat);
      effect.kind = effectAliases[kindKey] || effect.kind;
      effect.target = targetAliases[targetKey] || effect.target;
      effect.stat = statAliases[statKey] || effect.stat;
      effect.status = effect.status?.toUpperCase() || effect.status;
      effect.weather = effect.weather?.toUpperCase() || effect.weather;
      effect.terrain = effect.terrain?.toUpperCase() || effect.terrain;
    }
  }
}

function _catalogSearchPrompt(payload) {
  return `Plan exhaustive searches over a closed Pokemon ability catalog. Return exactly one JSON object matching CATALOG SEARCH PLAN SCHEMA. Request 4-12 focused searches that together cover every clause in the user's request. Search scopes are components, abilities, and moves. Component roles are hook, condition, effect, parameter, or any. Search semantic mechanic terms likely to occur in labels and class names, such as "on entry", "scripted move", "contact", "stat stage", or "weather". Search a named move in moves and search its mechanism separately in components. Search a named complete ability in abilities. Do not create the ability yet.

PRIMITIVE CATALOG:
${JSON.stringify(payload.primitiveCatalog)}

USER REQUEST:
${payload.prompt}

CATALOG SEARCH PLAN SCHEMA:
${JSON.stringify(_catalogSearchPlanSchema)}`;
}

// ---------------------------------------------------------------------------------------------
// Vocabulary-first search and composition (spec section 5, AI server).
//
// The container ships three generated files next to this script (written by the catalog writer,
// test/tests/elite-redux/tools/catalog-writer.ts): vocabulary.json (WHEN, IF, DO, guards, slots),
// blocks.json (one entry per class declaration: label, synonyms, examples) and validate-composition.mjs (the
// game's own validator, bundled). The request is searched against them FIRST, by label, synonyms and examples.
// Whole-attr components (componentCandidates) stay as the fallback for mechanics the vocabulary cannot build.
// The plan schema's enums and the composition rules come from the same data, so a vocabulary change needs no
// change here (the AI regression set gates vocabulary changes).

const assetDirectory =
  process.env.ABILITY_AI_ASSET_DIR
  || (typeof process.argv?.[1] === "string" ? process.argv[1].replace(/[\\/][^\\/]*$/, "") : "")
  || "/app";

let vocabularyAssetsPromise;
// The assets of the request being generated (one request runs at a time), read by validateSources.
let activeVocabularyAssets = null;

function setActiveVocabularyAssets(assets) {
  activeVocabularyAssets = assets;
}

const vocabularyStopWords = new Set([
  "a",
  "ability",
  "after",
  "all",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "for",
  "from",
  "get",
  "gets",
  "has",
  "have",
  "i",
  "if",
  "in",
  "is",
  "it",
  "its",
  "make",
  "makes",
  "me",
  "my",
  "of",
  "on",
  "or",
  "pokemon",
  "so",
  "that",
  "the",
  "then",
  "this",
  "to",
  "up",
  "when",
  "whenever",
  "while",
  "with",
]);

function vocabStem(word) {
  let stem = word;
  if (stem.length > 4 && stem.endsWith("ies")) {
    stem = `${stem.slice(0, -3)}y`;
  } else if (stem.length > 5 && stem.endsWith("ing")) {
    stem = stem.slice(0, -3);
  } else if (stem.length > 4 && stem.endsWith("ed")) {
    stem = stem.slice(0, -2);
  } else if (stem.length > 3 && stem.endsWith("s") && !stem.endsWith("ss")) {
    stem = stem.slice(0, -1);
  }
  if (stem.length > 3 && stem.at(-1) === stem.at(-2) && !/[aeiouls]/.test(stem.at(-1))) {
    stem = stem.slice(0, -1);
  }
  return stem;
}

function vocabWords(value) {
  return normalizedSearchText(String(value ?? "").replace(/\{[^}]*\}/g, " "))
    .split(" ")
    .filter(word => word.length >= 2 && !vocabularyStopWords.has(word))
    .map(vocabStem);
}

function vocabPhrase(value) {
  const words = vocabWords(value);
  return words.length === 0 ? "" : ` ${words.join(" ")} `;
}

function paramWords(params) {
  return (params || []).flatMap(param => [param.label, param.id]);
}

function vocabularyEntry(kind, def, extra = {}) {
  const field = values => new Set(values.flatMap(value => vocabWords(value)));
  const synonyms = def.synonyms || [];
  const examples = def.examples || [];
  const entry = {
    kind,
    id: def.id,
    def,
    usable: extra.usable !== false,
    labelTerms: field([def.label]),
    synonymTerms: field(synonyms),
    exampleTerms: field(examples),
    idTerms: field([def.id.replace(/[._-]+/g, " ")]),
    otherTerms: field([def.group, def.summary, def.whenLabel, ...(extra.other || []), ...paramWords(def.params)]),
    synonymPhrases: synonyms.map(vocabPhrase).filter(Boolean),
    examplePhrases: examples.map(vocabPhrase).filter(Boolean),
    labelPhrase: vocabPhrase(def.label),
    optionTerms: new Set(
      (def.params || []).flatMap(param =>
        Array.isArray(param.options)
          ? param.options.flatMap(option => vocabWords(String(option).replace(/_/g, " ")))
          : [],
      ),
    ),
  };
  entry.allTerms = new Set([
    ...entry.labelTerms,
    ...entry.synonymTerms,
    ...entry.exampleTerms,
    ...entry.idTerms,
    ...entry.otherTerms,
  ]);
  return entry;
}

const vocabularyIndexes = new WeakMap();

/** Entries for every trigger, condition, effect and block, plus the inverse document frequency of every word. */
function buildVocabularyIndex(vocabulary, blocks) {
  const cached = vocabularyIndexes.get(vocabulary);
  if (cached && cached.blocks === blocks) {
    return cached;
  }
  const entries = [];
  for (const when of vocabulary.whens) {
    entries.push(vocabularyEntry("when", when, { usable: when.composable === true && when.kind !== "while-active" }));
  }
  for (const condition of vocabulary.conditions) {
    entries.push(vocabularyEntry("condition", condition, { usable: condition.escapeHatch !== true }));
  }
  for (const effect of vocabulary.effects) {
    entries.push(
      vocabularyEntry("effect", effect, { usable: effect.implemented === true && effect.kind !== "package" }),
    );
  }
  for (const block of blocks || []) {
    entries.push(vocabularyEntry("block", block, { other: [block.kind] }));
  }
  const documentFrequency = new Map();
  for (const entry of entries) {
    for (const term of entry.allTerms) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
  }
  const index = { vocabulary, blocks, entries, documentFrequency };
  vocabularyIndexes.set(vocabulary, index);
  return index;
}

function scoreVocabularyEntry(index, entry, query) {
  let score = 0;
  const total = index.entries.length;
  for (const term of query.terms) {
    const weight = Math.log(1 + total / (index.documentFrequency.get(term) || total));
    if (entry.labelTerms.has(term)) {
      score += 6 * weight;
    }
    if (entry.synonymTerms.has(term)) {
      score += 5 * weight;
    }
    if (entry.exampleTerms.has(term)) {
      score += 3 * weight;
    }
    if (entry.idTerms.has(term)) {
      score += 3 * weight;
    }
    if (entry.otherTerms.has(term)) {
      score += weight;
    }
    if (entry.optionTerms.has(term)) {
      score += 3 * weight;
    }
  }
  for (const phrase of entry.synonymPhrases) {
    if ((phrase.trim().includes(" ") || phrase.length >= 7) && query.phrase.includes(phrase)) {
      score += 25;
    }
  }
  for (const phrase of entry.examplePhrases) {
    if (query.phrase.includes(phrase)) {
      score += 40;
    }
  }
  if (entry.labelPhrase && query.phrase.includes(entry.labelPhrase)) {
    score += 20;
  }
  return score;
}

const vocabularyResultLimits = { when: 120, condition: 175, effect: 160, block: 14, notBuildable: 6 };

/**
 * Ranks the vocabulary against a request. Blocks (whole-class declarations) are searched too, and what a
 * matching block is built from (its trigger, its effect, its condition atoms) is boosted, so "wimp out" finds
 * the force-switch effect and the after-taking-damage trigger even though those words are not in their labels.
 */
function searchVocabulary(vocabulary, blocks, prompt) {
  const index = buildVocabularyIndex(vocabulary, blocks);
  const query = { terms: new Set(vocabWords(prompt)), phrase: vocabPhrase(prompt) };
  const scored = new Map(
    index.entries.map(entry => [
      `${entry.kind}:${entry.id}`,
      { entry, score: scoreVocabularyEntry(index, entry, query) },
    ]),
  );
  const blockHits = [...scored.values()]
    .filter(hit => hit.entry.kind === "block" && hit.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, vocabularyResultLimits.block);
  for (const { entry, score } of blockHits) {
    const block = entry.def;
    const boosts = [
      ["when", block.when],
      ["effect", block.effect?.id],
      ...(block.conditions || []).map(condition => ["condition", condition.lib]),
    ];
    for (const [kind, id] of boosts) {
      const target = id ? scored.get(`${kind}:${id}`) : undefined;
      if (target) {
        target.score += score * 0.6;
      }
    }
  }
  const ranked = kind =>
    [...scored.values()]
      .filter(hit => hit.entry.kind === kind && hit.score > 0)
      .sort((left, right) => right.score - left.score || (left.entry.id < right.entry.id ? -1 : 1));
  // Every buildable trigger and implemented effect is offered (ranked by relevance first), so natural-language
  // paraphrases ("can never miss", "doubles stat changes", "block crits") never miss a live effect or trigger.
  const everyUsableWhen = [...scored.values()]
    .filter(hit => hit.entry.kind === "when" && hit.entry.usable)
    .sort((left, right) => right.score - left.score || (left.entry.id < right.entry.id ? -1 : 1));
  const everyUsableCondition = [...scored.values()]
    .filter(hit => hit.entry.kind === "condition" && hit.entry.usable)
    .sort((left, right) => right.score - left.score || (left.entry.id < right.entry.id ? -1 : 1));
  const everyUsableEffect = [...scored.values()]
    .filter(hit => hit.entry.kind === "effect" && hit.entry.usable)
    .sort((left, right) => right.score - left.score || (left.entry.id < right.entry.id ? -1 : 1));
  return {
    whens: everyUsableWhen.slice(0, vocabularyResultLimits.when),
    conditions: everyUsableCondition.slice(0, vocabularyResultLimits.condition),
    effects: everyUsableEffect.slice(0, vocabularyResultLimits.effect),
    blocks: blockHits,
    notBuildable: ["when", "effect"]
      .flatMap(kind =>
        ranked(kind)
          .filter(hit => !hit.entry.usable)
          .slice(0, vocabularyResultLimits.notBuildable),
      )
      .sort((left, right) => right.score - left.score)
      .slice(0, vocabularyResultLimits.notBuildable),
  };
}

function compactParam(param) {
  const card = { id: param.id, label: param.label };
  if (param.control === "select") {
    card.type = "select";
    card.options = param.options;
  } else if (param.control === "boolean") {
    card.type = "boolean";
  } else if (param.control === "text") {
    card.type = "text";
  } else {
    card.type = param.integer === true ? "integer" : "number";
    card.min = param.min;
    card.max = param.max;
  }
  card.default = param.default;
  return card;
}

function whenCard(when) {
  return {
    id: when.id,
    label: when.label,
    kind: when.kind,
    provides: when.provides,
    ...(when.modifies === undefined ? {} : { modifies: when.modifies }),
  };
}

function conditionCard(condition) {
  return {
    id: condition.id,
    label: condition.label,
    requires: condition.requires,
    ...(condition.whoParam === undefined ? {} : { whoParam: condition.whoParam }),
    ...(condition.pure === false ? { rollsDice: true } : {}),
    params: (condition.params || []).map(compactParam),
  };
}

function effectCard(effect) {
  return {
    id: effect.id,
    label: effect.label,
    kind: effect.kind,
    ...(effect.modifies === undefined ? {} : { modifies: effect.modifies }),
    requires: effect.requires,
    params: (effect.params || []).map(compactParam),
    ...(effect.guards?.length > 0 ? { lockedSafetyRules: effect.guards } : {}),
    ...(effect.feasibility?.length > 0 ? { alsoRequires: effect.feasibility } : {}),
  };
}

function recipeCard(block) {
  return {
    id: block.id,
    label: block.label,
    summary: block.summary,
    when: block.when,
    ...(block.effect ? { effect: block.effect.id } : {}),
    conditions: (block.conditions || []).map(condition => condition.lib).filter(Boolean),
    examples: block.examples,
  };
}

/** Can `effect` run under `when` (slots, kind and the calculated value)? Mirrors validateEffect of the shared validator. */
function effectFitsWhen(effect, when) {
  if (!(effect.requires || []).every(slot => when.provides.includes(slot))) {
    return false;
  }
  if (effect.kind === "calc") {
    return when.kind === "calc" && when.modifies === effect.modifies;
  }
  return effect.kind === "event" && when.kind === "event";
}

/** The plain-language composition rules, derived from the vocabulary actually offered to the model. */
function compositionRuleLines(cards) {
  const limits = activeVocabularyAssets?.limits || {
    rules: 32,
    conditionsPerRule: 16,
    effectsPerRule: 8,
    groupDepth: 4,
  };
  const lines = [
    "A composition rule is WHEN (the trigger) + IF (a list of conditions that must ALL hold) + DO (a list of effects) + chance (1-100, default 100, rolled after every IF).",
    "Reference triggers, conditions and effects only by the ids listed in VOCABULARY. Triggers take no settings. Give a condition or effect only the settings it advertises; leave a setting out to take its default.",
    "A block can be used only when everything it requires is provided by the trigger (requires is a subset of provides). The schema lists only compatible ids per trigger.",
    'Triggers of kind calc ("While the game calculates ...") change a value in the middle of a calculation: they accept only effects of kind calc whose modifies equals the trigger\'s modifies, only conditions that never roll dice or remember things (no rng.chance, time.once-per, time.nth-use), and chance must be 100. Triggers of kind event accept effects of kind event only.',
    'Conditions can only make a rule fire less often. For OR use {"any": [...]}, for NOT use {"not": condition}, for AND list them or use {"all": [...]}. Do not recreate a locked safety rule (lockedSafetyRules) as a condition; it always runs.',
    `Limits: ${limits.rules} rules, ${limits.conditionsPerRule} conditions per rule, ${limits.effectsPerRule} effects per rule, groups nested at most ${limits.groupDepth} deep. Distinct WHEN clauses need distinct rules.`,
    "Effects under notBuildableYet are listed so they can be named but cannot run. If the request needs one, build the closest safe composition and say what is missing in explanation.",
  ];
  const eventEffects = cards.effects.filter(effect => effect.kind === "event").map(effect => effect.id);
  lines.push(
    `Event triggers (kind: event) accept any event effect whose requires is a subset of provides: ${eventEffects.join(", ")}`,
  );
  for (const when of cards.whens) {
    if (when.kind === "event") {
      lines.push(`${when.id} (event) provides ${when.provides.join(", ")}`);
    } else {
      const effects = cards.effects.filter(effect => effectFitsWhen(effect, when)).map(effect => effect.id);
      lines.push(
        `${when.id} (calc, modifies ${when.modifies}) provides ${when.provides.join(", ")}; calc effects: ${effects.join(", ") || "none offered"}`,
      );
    }
  }
  return lines;
}

/** The vocabulary part of the search context: cards for the best matches, recipes, and the composition rules. */
function vocabularyContextFor(assets, prompt) {
  const hits = searchVocabulary(assets.vocabulary, assets.blocks, prompt);
  const cards = {
    whens: hits.whens.map(hit => whenCard(hit.entry.def)),
    conditions: hits.conditions.map(hit => conditionCard(hit.entry.def)),
    effects: hits.effects.map(hit => effectCard(hit.entry.def)),
  };
  // An effect that fits none of the offered triggers is useless, and a trigger without a fitting effect cannot
  // build a rule: pull in the best compatible partner so every offered trigger can end in at least one effect.
  const everyWhen = assets.vocabulary.whens.filter(when => when.composable === true);
  for (const when of everyWhen) {
    if (cards.whens.some(card => card.id === when.id) && !cards.effects.some(effect => effectFitsWhen(effect, when))) {
      const partner = assets.vocabulary.effects.find(
        effect => effect.implemented === true && effectFitsWhen(effect, when),
      );
      if (partner) {
        cards.effects.push(effectCard(partner));
      }
    }
  }
  return {
    hash: assets.vocabulary.hash,
    whens: cards.whens,
    conditions: cards.conditions,
    effects: cards.effects,
    recipes: hits.blocks.map(hit => recipeCard(hit.entry.def)),
    notBuildableYet: hits.notBuildable.map(hit => ({ id: hit.entry.id, label: hit.entry.def.label })),
    rules: compositionRuleLines(cards),
  };
}

/**
 * The `composition` part of the assembly plan schema, built from the vocabulary cards: the trigger enum, and per
 * group of triggers that provide the same things, enums of the conditions and effects that can run there. Each block
 * has ONE definition (typed params with their enums and ranges) shared by every group.
 */
function compositionSchemaFor(vocabularyContext) {
  const whenIds = vocabularyContext.whens.map(when => when.id);
  const conditionIds = vocabularyContext.conditions.map(card => card.id);
  const effectIds = vocabularyContext.effects.map(card => card.id);
  const nodeRef = { $ref: "#/$defs/compositionConditionNode" };
  const paramMap = {
    type: "object",
    additionalProperties: { anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
  };
  const defs = {
    compositionConditionNode: {
      anyOf: [
        {
          type: "object",
          properties: {
            block: { enum: conditionIds },
            params: paramMap,
          },
          required: ["block"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: { all: { type: "array", items: nodeRef, minItems: 1, maxItems: 16 } },
          required: ["all"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: { any: { type: "array", items: nodeRef, minItems: 1, maxItems: 16 } },
          required: ["any"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: { not: nodeRef },
          required: ["not"],
          additionalProperties: false,
        },
      ],
    },
    compositionEffectBlock: {
      type: "object",
      properties: {
        block: { enum: effectIds },
        params: paramMap,
      },
      required: ["block"],
      additionalProperties: false,
    },
  };
  const ruleItem =
    whenIds.length > 0 && effectIds.length > 0
      ? {
          type: "object",
          properties: {
            key: { type: "string", pattern: "^[a-z0-9-]{2,48}$" },
            when: {
              type: "object",
              properties: { block: { enum: whenIds } },
              required: ["block"],
              additionalProperties: false,
            },
            if: { type: "array", items: nodeRef, maxItems: 16 },
            do: {
              type: "array",
              items: { $ref: "#/$defs/compositionEffectBlock" },
              minItems: 1,
              maxItems: 8,
            },
            chance: { type: "integer", minimum: 1, maximum: 100 },
          },
          required: ["key", "when", "if", "do", "chance"],
          additionalProperties: false,
        }
      : { not: {} };
  return {
    defs,
    property: { type: "array", maxItems: 32, items: ruleItem },
  };
}

async function readVocabularyAssets() {
  const read = async name => JSON.parse(await readFile(`${assetDirectory}/${name}`, "utf8"));
  const vocabulary = await read("vocabulary.json");
  const catalog = await read("blocks.json");
  const validator = await import(pathToFileURL(`${assetDirectory}/validate-composition.mjs`).href);
  if (typeof validator.validateCompositionWith !== "function") {
    throw new Error("validate-composition.mjs does not export validateCompositionWith");
  }
  // blocks.json carries the hash of the vocabulary it was generated with; a stale one is ignored, not trusted.
  const blocks = catalog.vocabularyHash === vocabulary.hash ? catalog.blocks : [];
  return {
    vocabulary,
    blocks,
    validate: (rules, path) => validator.validateCompositionWith(rules, vocabulary, path),
    validateWith: validator.validateCompositionWith,
    limits: validator.VALIDATOR_LIMITS,
  };
}

function normalizeCustomConditionsInput(raw) {
  if (!raw) {
    return [];
  }
  const list = Array.isArray(raw) ? raw : typeof raw === "object" ? Object.values(raw) : [];
  return list
    .filter(c => c && typeof c === "object" && c.enabled !== false && typeof c.enumKey === "string" && c.enumKey.trim())
    .slice(0, 120);
}

function augmentAssetsWithCustomConditions(assets, rawCustomConditions) {
  if (!assets) {
    return assets;
  }
  const list = normalizeCustomConditionsInput(rawCustomConditions);
  if (list.length === 0) {
    return assets;
  }

  const weatherKeys = [];
  const terrainKeys = [];
  const primaryStatusKeys = [];
  const volatileStatusKeys = [];
  const arenaTagKeys = [];
  for (const bp of list) {
    if (bp.kind === "weather") {
      weatherKeys.push(bp.enumKey);
    } else if (bp.kind === "terrain") {
      terrainKeys.push(bp.enumKey);
    } else if (bp.kind === "status") {
      if (bp.status?.mode === "volatile") {
        volatileStatusKeys.push(bp.enumKey);
      } else {
        primaryStatusKeys.push(bp.enumKey);
      }
    } else if (bp.kind === "hazard") {
      arenaTagKeys.push(bp.enumKey);
    }
  }
  const extendParam = p => {
    const opts = p?.options;
    if (!Array.isArray(opts) || opts.length === 0) {
      return p;
    }
    let extra = null;
    if (opts.includes("SUNNY") && opts.includes("RAIN") && weatherKeys.length > 0) {
      extra = weatherKeys;
    } else if (opts.includes("MISTY") && opts.includes("ELECTRIC") && terrainKeys.length > 0) {
      extra = terrainKeys;
    } else if (opts.includes("BURN") && opts.includes("PARALYSIS") && primaryStatusKeys.length > 0) {
      extra = primaryStatusKeys;
    } else if (opts.includes("CONFUSED") && volatileStatusKeys.length > 0) {
      extra = volatileStatusKeys;
    } else if (opts.includes("STEALTH_ROCK") && arenaTagKeys.length > 0) {
      extra = arenaTagKeys;
    }
    if (!extra) {
      return p;
    }
    const seen = new Set(opts);
    const additions = extra.filter(k => !seen.has(k));
    return additions.length > 0 ? { ...p, options: [...opts, ...additions] } : p;
  };
  const augmentedVocab = {
    ...assets.vocabulary,
    conditions: (assets.vocabulary.conditions || []).map(c => ({ ...c, params: (c.params || []).map(extendParam) })),
    effects: (assets.vocabulary.effects || []).map(e => ({ ...e, params: (e.params || []).map(extendParam) })),
  };
  return {
    ...assets,
    vocabulary: augmentedVocab,
    validate: (rules, path) => assets.validateWith(rules, augmentedVocab, path),
  };
}

function formatCustomConditionsSection(rawCustomConditions) {
  const list = normalizeCustomConditionsInput(rawCustomConditions);
  if (list.length === 0) {
    return "";
  }
  const lines = [
    "",
    "CUSTOM CONDITIONS AVAILABLE IN THIS BUILD (first-class parameters usable in field.weather, effect.set-weather, field.terrain, effect.set-terrain, status.has, effect.inflict-status, effect.cure-status, tag.has, effect.apply-tag, effect.remove-tag, field.arena-tag, effect.arena-tag):",
  ];
  for (const c of list) {
    const sub =
      c.kind === "status"
        ? c.status?.mode === "volatile"
          ? "volatile-status (use in tag.has / effect.apply-tag / effect.remove-tag)"
          : "primary-status (use in status.has / effect.inflict-status / effect.cure-status)"
        : c.kind === "hazard"
          ? `arena-${c.hazard?.scope || "entry-hazard"} (use in field.arena-tag / effect.arena-tag)`
          : c.kind;
    lines.push(`- ${c.enumKey} [${sub}] "${c.name}": ${String(c.description || "").slice(0, 110)}`);
  }
  return lines.join("\n");
}

/** The vocabulary assets of this container, or null when they are missing (the older component-only flow then runs). */
function loadVocabularyAssets() {
  vocabularyAssetsPromise ??= readVocabularyAssets().catch(error => {
    console.error(JSON.stringify({ event: "ability-vocabulary-unavailable", message: error.message || String(error) }));
    return null;
  });
  return vocabularyAssetsPromise;
}

let itemAssetsPromise = null;

async function readItemAssets() {
  const read = async name => JSON.parse(await readFile(`${assetDirectory}/${name}`, "utf8"));
  const itemVocabulary = await read("item-vocabulary.json");
  const itemCatalog = await read("item-catalog.json");
  return {
    vocabulary: itemVocabulary,
    catalog: Array.isArray(itemCatalog?.items) ? itemCatalog.items : [],
  };
}

function loadItemAssets() {
  itemAssetsPromise ??= readItemAssets().catch(error => {
    console.error(JSON.stringify({ event: "item-vocabulary-unavailable", message: error.message || String(error) }));
    return null;
  });
  return itemAssetsPromise;
}

let moveAssetsPromise = null;

async function readMoveAssets() {
  const read = async name => JSON.parse(await readFile(`${assetDirectory}/${name}`, "utf8"));
  const moveVocabulary = await read("move-vocabulary.json");
  const animCatalog = await read("move-anim-catalog.json");
  let borrowCatalog = [];
  try {
    const rawBorrow = await read("move-borrow-catalog.json");
    borrowCatalog = Array.isArray(rawBorrow?.entries) ? rawBorrow.entries : [];
  } catch {
    borrowCatalog = [];
  }
  return {
    vocabulary: moveVocabulary,
    animCatalog: Array.isArray(animCatalog?.moves) ? animCatalog.moves : [],
    borrowCatalog,
  };
}

function loadMoveAssets() {
  moveAssetsPromise ??= readMoveAssets().catch(error => {
    console.error(JSON.stringify({ event: "move-vocabulary-unavailable", message: error.message || String(error) }));
    return null;
  });
  return moveAssetsPromise;
}

let encounterAssetsPromise = null;

async function readEncounterAssets() {
  const read = async name => JSON.parse(await readFile(`${assetDirectory}/${name}`, "utf8"));
  const catalog = await read("encounter-ai-catalog.json");
  return { catalog };
}

function loadEncounterAssets() {
  encounterAssetsPromise ??= readEncounterAssets().catch(error => {
    console.error(JSON.stringify({ event: "encounter-catalog-unavailable", message: error.message || String(error) }));
    return null;
  });
  return encounterAssetsPromise;
}

/** Plain-language problems the shared validator finds in the composition the model produced; throws so the repair loop sees them. */
function validateCompositionBlueprint(result, assets = activeVocabularyAssets) {
  const rules = result.blueprint?.composition;
  if (!Array.isArray(rules) || rules.length === 0) {
    return;
  }
  if (!assets) {
    throw new Error("The ability builder cannot check compositions right now");
  }
  const problems = assets.validate(rules, "composition");
  if (problems.length > 0) {
    throw new Error(`The composition was rejected: ${problems.slice(0, 6).join("; ")}`);
  }
}

/**
 * Models write "fire" for FIRE and "Steam Eruption" for STEAM_ERUPTION. A select value that matches an option
 * ignoring case and punctuation is corrected before validation; a text move id becomes the enum name.
 */
function normalizeCompositionParams(result) {
  const assets = activeVocabularyAssets;
  if (!assets || !Array.isArray(result.blueprint?.composition)) {
    return;
  }
  const whenDefs = new Map((assets.vocabulary.whens || []).map(def => [def.id, def]));
  const defs = new Map([...assets.vocabulary.conditions, ...assets.vocabulary.effects].map(def => [def.id, def]));
  const loose = value =>
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const selectAliases = {
    sun: "SUNNY",
    sunlight: "SUNNY",
    harshsunlight: "SUNNY",
    sunnyday: "SUNNY",
    sand: "SANDSTORM",
    raindance: "RAIN",
    burned: "BURN",
    paralyzed: "PARALYSIS",
    para: "PARALYSIS",
    poisoned: "POISON",
    badlypoisoned: "TOXIC",
    asleep: "SLEEP",
    frozen: "FREEZE",
    attack: "ATK",
    defense: "DEF",
    specialattack: "SPATK",
    spattack: "SPATK",
    specialdefense: "SPDEF",
    spdefense: "SPDEF",
    speed: "SPD",
    accuracy: "ACC",
    evasion: "EVA",
    self: "holder",
    user: "holder",
    me: "holder",
    foe: "other",
    opponent: "other",
    target: "other",
    attacker: "other",
    defender: "other",
    allies: "holder-side",
    team: "holder-side",
    myside: "holder-side",
    foes: "opposing-side",
    opponents: "opposing-side",
    enemyside: "opposing-side",
  };
  const usedKeys = new Set();
  for (let idx = 0; idx < result.blueprint.composition.length; idx++) {
    const rule = result.blueprint.composition[idx];
    let baseKey =
      String(rule.key || `rule-${idx + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || `rule-${idx + 1}`;
    if (baseKey.length < 2) {
      baseKey = `rule-${idx + 1}`;
    }
    let uniqueKey = baseKey;
    let suffix = 2;
    while (usedKeys.has(uniqueKey)) {
      uniqueKey = `${baseKey.slice(0, 44)}-${suffix++}`;
    }
    usedKeys.add(uniqueKey);
    rule.key = uniqueKey;
    if (typeof rule.when?.block === "string") {
      let wb = rule.when.block.trim().toLowerCase();
      if (wb === "calc.always-hit-check") {
        wb = "calc.accuracy";
      }
      rule.when.block = wb;
      const wDef = whenDefs.get(wb);
      if (wDef?.kind === "calc") {
        rule.chance = 100;
      }
    }
    for (const ref of [...(rule.if || []).flatMap(node => conditionBlockRefs(node)), ...(rule.do || [])]) {
      const def = defs.get(ref.block);
      if (!def || !ref.params) {
        continue;
      }
      for (const param of def.params || []) {
        const value = ref.params[param.id];
        if (value === undefined || value === null) {
          continue;
        }
        if (param.control === "select" && typeof value === "string") {
          const opts = param.options || [];
          const key = loose(value);
          const mapped = selectAliases[key];
          const option =
            opts.find(candidate => loose(candidate) === key)
            || (mapped ? opts.find(candidate => loose(candidate) === loose(mapped)) : undefined);
          if (option !== undefined) {
            ref.params[param.id] = option;
          }
        } else if (param.control === "text" && param.id === "moveId" && typeof value === "string") {
          ref.params[param.id] = moveEnumName(value);
        } else if ((param.control === "number" || param.control === "slider") && typeof value === "string") {
          const parsed = Number(value);
          if (Number.isFinite(parsed)) {
            ref.params[param.id] = param.integer ? Math.round(parsed) : parsed;
          }
        } else if (param.control === "boolean" && typeof value === "string") {
          if (value.toLowerCase() === "true") {
            ref.params[param.id] = true;
          } else if (value.toLowerCase() === "false") {
            ref.params[param.id] = false;
          }
        }
      }
    }
  }
}

function conditionBlockRefs(node, found = []) {
  if (!node || typeof node !== "object") {
    return found;
  }
  if (typeof node.block === "string") {
    found.push(node);
  }
  for (const child of [...(node.all || []), ...(node.any || []), ...(node.not ? [node.not] : [])]) {
    conditionBlockRefs(child, found);
  }
  return found;
}

/** Every effect and condition reference of the composition rules, in order. */
function compositionBlockRefs(blueprint) {
  return (blueprint.composition || []).flatMap(rule => [
    ...(rule.if || []).flatMap(node => conditionBlockRefs(node)),
    ...(rule.do || []),
  ]);
}

function moveEnumName(name) {
  return String(name || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/** Moves a composition mentions (a scripted follow-up, an is-move or last-move condition), by move id. */
function compositionMoveIds(blueprint, payload) {
  const ids = new Set();
  for (const ref of compositionBlockRefs(blueprint)) {
    const moveName = ref.params?.moveId;
    if (typeof moveName !== "string") {
      continue;
    }
    const move = (payload.moveIndex || []).find(candidate => moveEnumName(candidate.name) === moveEnumName(moveName));
    if (move) {
      ids.add(Number(move.id));
    }
  }
  return ids;
}

function compositionMovePower(blueprint, payload, moveId) {
  for (const ref of compositionBlockRefs(blueprint)) {
    if (ref.block !== "effect.scripted-move") {
      continue;
    }
    const move = (payload.moveIndex || []).find(
      candidate => moveEnumName(candidate.name) === moveEnumName(ref.params?.moveId),
    );
    if (move && Number(move.id) === moveId) {
      return Number(ref.params?.power ?? 50);
    }
  }
  return null;
}

function compositionHasStatChange(blueprint, expected) {
  return (blueprint.composition || []).some(rule =>
    (rule.do || []).some(
      effect =>
        effect.block === "effect.stat-stage"
        && (effect.params?.target ?? "holder") === expected.target
        && (effect.params?.stat ?? "ATK") === expected.stat
        && Number(effect.params?.stages ?? 1) === expected.stages,
    ),
  );
}

function modelPrompt(payload, searchContext = executeCatalogSearch(payload, null), planSchema = assemblyPlanSchema) {
  const { vocabulary, ...contextWithoutVocabulary } = searchContext;
  const vocabularyGuidance = vocabulary
    ? `
VOCABULARY FIRST (MANDATORY): Build EVERY expressible clause as V2 draft.composition rules from VOCABULARY (do NOT put clauses in legacy draft.rules or draft.modifiers when VOCABULARY can express them — e.g. use calc.move-power + effect.multiply-power instead of modifiers, and event.* + effect.stat-stage / effect.cure-status / effect.heal-percent instead of draft.rules). Use draft.componentRules, rules, or modifiers ONLY for mechanics VOCABULARY genuinely cannot express, and never express the same clause twice. This applies identically to custom abilities AND custom held battle items (treat the item holder as holder).

CHARGE & COUNTER MECHANICS (for abilities with stacks/charges/counters):
- Use effect.gain-charge (on event.* triggers), charge.compare (in IF[]), effect.spend-charge (atomic cost in event.* DO[]), effect.set-charge, effect.multiply-power-per-charge / effect.multiply-damage-per-charge / effect.multiply-stat-per-charge (on calc.* triggers), and effect.negate-with-charge (on cancel.* triggers). Use slot="default" or any short slot name like "frost" or "soul".

MULTI-CLAUSE COMPLETENESS (CRITICAL — NEVER DROP A CLAUSE): Before outputting JSON, list every distinct clause in the user's request (power/damage boosts, stat multipliers, priority, type conversion, accuracy/never-miss, crit force/block/stage/damage, STAB, protection bypass, Sturdy/endure, Unaware, Simple/Contrary, immunities, status/stat/heal/cure/recoil/drain, weather/terrain/screens/hazards, item removal/theft, forced switches, scripted moves) and emit a matching draft.composition rule for EVERY SINGLE ONE. Distinct triggers or distinct calc modifies targets MUST be separate composition rules:
- Type conversion + power boost (e.g. Pixilate/Galvanize): 1 rule on calc.move-type (effect.change-move-type) + 1 separate rule on calc.move-power (effect.multiply-power, matching the converted or original move type).
- Weather-gated boost + priority + end-of-turn cure: 3 separate rules (calc.move-power with field.weather-in-effect + move.type, calc.priority with field.weather-in-effect + move.type + effect.change-priority, event.end-of-turn with effect.cure-status).
- Never miss (optionally checking target status/HP/type): calc.accuracy (provides holder, other, move, moveUser, simulated) + effect.always-hit (or effect.set-accuracy / effect.raise-base-accuracy).
- Always crit (optionally checking target status/HP): calc.crit-roll (provides holder, other, move, moveUser) + effect.force-crit. Block crits: cancel.crit + effect.block-crit.
- Bypass Substitute/screens/Safeguard (optionally filtered by move type/flag): cancel.infiltrate (provides holder, other, move, moveUser, simulated) + effect.bypass-protections.
- Unaware (ignore foe stat changes): calc.ignore-stat-stages + effect.ignore-stat-changes. Simple/Contrary: calc.stage-change-amount + effect.multiply-stat-changes.
- Sturdy (survive lethal hit at 1 HP from full HP): calc.damage-taken + if:[hp.full] + effect.survive-lethal-hit.
- Stat multipliers (Huge Power, Swift Swim, Fur Coat): calc.stat-value + effect.multiply-stat.
- Status/stat-drop/indirect/OHKO/forced-switch/weather-damage immunity: the matching cancel.* trigger + effect.negate (or cancel.stat-reflect + effect.reflect-stat-drop; cancel.reflect-status-move + effect.reflect-move).
- Drain/recoil on hit: event.after-my-hit (provides damage) + effect.drain / effect.recoil.
- Scripted move (on entry or after hit): use effect.scripted-move (or effect.scripted-move-at) with moveId set to the move's enumName and power set to the requested BP.
- OR conditions ("Ghost or Dark moves", "Fire or Water moves"): ONE condition {"any": [{"block": "move.type", "params": {"type": "GHOST"}}, {"block": "move.type", "params": {"type": "DARK"}}]}.
- Check every condition's requires against its trigger's provides list, and every calc effect's modifies against its trigger's modifies. Calc rules always have chance: 100. Recipes show how known abilities are built; reuse their trigger and effect ids, never their names.`
    : "";
  const vocabularySections = vocabulary
    ? `VOCABULARY (ranked by the search; hash ${vocabulary.hash}):
${JSON.stringify({ whens: vocabulary.whens, conditions: vocabulary.conditions, effects: vocabulary.effects, recipes: vocabulary.recipes, notBuildableYet: vocabulary.notBuildableYet })}

COMPOSITION RULES:
${vocabulary.rules.map(line => `- ${line}`).join("\n")}

`
    : "";
  return `You assemble Elite Redux Pokemon abilities from a closed catalog. Return exactly one compact assembly plan matching ASSEMBLY PLAN SCHEMA and nothing else: no markdown, commentary, or code fences. Never write code, commands, files, runtime class names, ability ids for runtime components, or unsupported mechanics. The worker expands catalog component IDs into exact runtime objects after your response. Before returning, verify that the draft has at least one composition rule, include, componentRule, primitive rule, or modifier and that every componentRule has one hook and at least one effect. Leave draft.modifiers, draft.rules, and draft.componentRules EMPTY whenever draft.composition already expresses every clause — NEVER emit a no-op multiplier: 1 modifier. When multiple event effects happen on the same trigger with the same conditions (e.g. on KO heal 25% HP AND raise Speed by 1), put all of them in that composition rule's do[] array instead of using componentRules.

Triggers, conditions, and effects are independent. Recombine them freely. ${vocabulary ? "Prefer V2 draft.composition rules from VOCABULARY for every clause VOCABULARY can express; only use componentRules, primitive rules, or modifiers as fallbacks for clauses outside VOCABULARY." : "componentRules may mix catalog component selections with configurable primitive conditions and effects. Prefer primitive rules whenever PRIMITIVE CATALOG expresses the requested mechanic exactly."} Event IF components can be observed under their native dispatcher and consumed by any WHEN hook. Hook-bound DO/THEN components can be armed by any WHEN hook and execute once through their native dispatcher. Use includes only when the user explicitly wants the complete existing ability.

The worker executed every requested search against the complete runtime catalog and expanded the exact matches below. Select a runtime hook, condition, or effect only by its componentId and selectableParts. A component is valid as a hook only when selectableParts.hook is true. A condition or effect partIndex must appear in selectableParts.conditionIndexes or selectableParts.effectIndexes for that role. For hooks set partIndex to null. Use parameterOverrides only with paths advertised by the selected component's parameters. An optionsRef points to the zero-based list in COMPONENT OPTION SETS; choose the option value, never its label. Move parameters must use an id from the move matches in CATALOG SEARCH RESULTS. Ability parameters must use an id from the ability matches in CATALOG SEARCH RESULTS. Leave optional parameters absent unless requested. A trigger's holder is the ability owner, not the move target. Damaging scripted moves normally target an opponent. Chance is 1-100 and defaults to 100 unless requested. Primitive conditions and effects must use PRIMITIVE CATALOG. If the request cannot be represented exactly, create the closest safe draft and state the limitation in explanation. Keep name and description player-facing and precise.

Every requested clause must appear in the mechanics. Distinct WHEN clauses require distinct rules. A component may be reused in multiple IF or DO/THEN entries with separate parameterOverrides. For "after a Fire or Water move", use conditionLogic:"any" with conditions:[{"kind":"move","filter":{"type":"FIRE"}},{"kind":"move","filter":{"type":"WATER"}}]. Do not invent a condition kind for OR or put several types into filter.type. If CATALOG SEARCH RESULTS lists a requested move, use a runtime component whose editable parameter control is "move" and set its parameterOverrides to that move id; set an advertised power parameter when the request specifies BP. Never approximate a scripted move with a primitive move filter or a move-list status proc. Never add an included ability unless the user explicitly names that complete ability and it appears in the ability matches.
${isPrimitiveStatRuleRequest(payload) ? "This request is fully expressible as a primitive stat-stage rule. Leave componentRules empty and implement it only in draft.rules." : ""}${vocabularyGuidance}

${vocabularySections}PRIMITIVE CATALOG:
${JSON.stringify(payload.primitiveCatalog)}

COMPONENT OPTION SETS:
${JSON.stringify(payload.componentOptionSets || [])}

CATALOG SEARCH RESULTS (every component has a short componentId for selection):
${JSON.stringify(contextWithoutVocabulary)}

FINAL REQUEST TO IMPLEMENT:
${payload.prompt}

ASSEMBLY PLAN SCHEMA:
${JSON.stringify(planSchema)}

Return exactly one non-empty assembly plan for that request. Use only primitive values and catalog componentIds.`;
}

function promptRequestsSelfTarget(prompt) {
  return /\b(?:target(?:s|ed|ing)?|hit(?:s|ting)?|affect(?:s|ed|ing)?|cast(?:s|ing)?|use(?:s|d|ing)?)\s+(?:the\s+)?(?:holder|user|itself|self)\b|\b(?:on|at)\s+(?:the\s+)?(?:holder|user|itself|self)\b/i.test(
    prompt,
  );
}

function normalizeRuntimeSource(source, candidates) {
  if (!source || !Number.isInteger(source.abilityId)) {
    return;
  }
  const matches = candidates.filter(candidate => candidate.source.attrType === source.attrType);
  if (matches.length === 0) {
    return;
  }
  const candidate =
    candidates.find(match => sourceKey(match.source) === sourceKey(source))
    || matches.find(match => match.source.abilityId === source.abilityId)
    || matches[0];
  source.abilityId = candidate.source.abilityId;
  source.attrIndex = candidate.source.attrIndex;
  source.attrType = candidate.source.attrType;
  if (source.kind && candidate.source.kind) {
    source.kind = candidate.source.kind;
    source.conditionIndex = candidate.source.conditionIndex;
  }
  const allowedPaths = new Set((candidate.parameters || []).map(parameter => parameter.path));
  if (source.parameterOverrides) {
    source.parameterOverrides = Object.fromEntries(
      Object.entries(source.parameterOverrides).map(([path, value]) => {
        if (!allowedPaths.has(path) && allowedPaths.has(`opts.${path}`)) {
          return [`opts.${path}`, value];
        }
        if (!allowedPaths.has(path) && path.startsWith("opts.") && allowedPaths.has(path.slice(5))) {
          return [path.slice(5), value];
        }
        return [path, value];
      }),
    );
  }
}

function normalizeRuntimeSourceReferences(result, payload) {
  const hooks = [];
  const conditions = [];
  const effects = [];
  for (const ability of payload.componentCandidates || []) {
    for (const rule of ability.rules || []) {
      hooks.push({ source: rule.source, parameters: rule.parameters });
      conditions.push(
        ...(rule.conditions || []).map(condition => ({ source: condition.source, parameters: rule.parameters })),
      );
      effects.push(
        ...(rule.effects || []).map(effect => ({
          source: effect.source,
          parameters: effect.parameters || rule.parameters,
        })),
      );
    }
  }
  for (const source of result.blueprint?.mechanics || []) {
    normalizeRuntimeSource(source, effects);
  }
  for (const rule of result.blueprint?.componentRules || []) {
    normalizeRuntimeSource(rule.hook, hooks);
    for (const source of rule.prerequisiteHooks || []) {
      normalizeRuntimeSource(source, hooks);
    }
    for (const source of rule.conditions || []) {
      normalizeRuntimeSource(source, conditions);
    }
    for (const source of rule.effects || []) {
      normalizeRuntimeSource(source, effects);
    }
  }
}

function normalizeComponentRuleHooks(result) {
  for (const rule of result.blueprint?.componentRules || []) {
    const seen = new Set([sourceKey(rule.hook)]);
    rule.prerequisiteHooks = (rule.prerequisiteHooks || []).filter(hook => {
      const key = sourceKey(hook);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }
}

function normalizeScriptedMoveTargets(result, payload) {
  if (promptRequestsSelfTarget(payload.prompt)) {
    return;
  }
  const moves = new Map((payload.moveIndex || []).map(move => [Number(move.id), move]));
  const blueprint = result.blueprint || {};
  const sources = [
    ...(blueprint.mechanics || []),
    ...(blueprint.componentRules || []).flatMap(rule => [
      ...(rule.prerequisiteHooks || []),
      rule.hook,
      ...(rule.conditions || []),
      ...(rule.effects || []),
    ]),
  ].filter(Boolean);
  let corrected = false;
  for (const source of sources) {
    const overrides = source.parameterOverrides;
    if (source.attrType !== "PostSummonScriptedMoveAbAttr" || overrides?.["opts.targetsSelf"] !== true) {
      continue;
    }
    const move = moves.get(Number(overrides["opts.moveId"]));
    if (!move || Number(move.power) <= 0) {
      continue;
    }
    source.parameterOverrides = Object.fromEntries(
      Object.entries(overrides).filter(([path]) => path !== "opts.targetsSelf"),
    );
    corrected = true;
  }
  if (corrected) {
    result.explanation =
      "Created a validated ability draft from the available runtime components and requested parameters.";
  }
}

async function _runCodex(payload, emit) {
  await rpc.start();
  const account = await rpc.request("account/read", { refreshToken: true });
  if (!account?.account || account.account.type !== "chatgpt") {
    throw Object.assign(new Error("The ability builder is temporarily unavailable"), { fallback: true });
  }
  const limits = await rpc.request("account/rateLimits/read").catch(() => null);
  if (limits?.rateLimits?.rateLimitReachedType || limits?.rateLimits?.primary?.usedPercent >= 100) {
    throw Object.assign(new Error("The ability builder is temporarily at its usage limit"), { fallback: true });
  }
  emit({ type: "status", message: "Preparing the requested ability" });
  const threadResult = await rpc.request("thread/start", {
    model: codexModel,
    cwd: codexCwd,
    approvalPolicy: "never",
    sandbox: "read-only",
    serviceName: "er_ability_studio",
    ephemeral: true,
  });
  const threadId = threadResult.thread.id;
  let turnId = "";
  let finalText = "";
  let turnError = null;
  let completed;
  const done = new Promise(resolve => {
    completed = resolve;
  });
  const unsubscribe = rpc.subscribe(message => {
    const params = message.params || {};
    if (params.threadId && params.threadId !== threadId) {
      return;
    }
    if (message.method === "item/reasoning/summaryTextDelta" && params.delta) {
      emit({ type: "reasoning", delta: params.delta });
    } else if (message.method === "item/agentMessage/delta" && params.delta) {
      finalText += params.delta;
    } else if (message.method === "item/completed" && params.item?.type === "agentMessage" && params.item.text) {
      finalText = params.item.text;
    } else if (message.method === "rawResponseItem/completed" && params.item?.role === "assistant") {
      const text = messageContentText(params.item.content);
      if (text.trim()) {
        finalText = text;
      }
    } else if (message.method === "thread/tokenUsage/updated") {
      emit({ type: "usage", usage: params.tokenUsage || params.usage || params });
    } else if (message.method === "error") {
      turnError = params.error || params;
    } else if (message.method === "turn/completed" && (!turnId || params.turn?.id === turnId)) {
      if (params.turn?.error) {
        turnError = params.turn.error;
      }
      completed(params.turn);
    }
  });
  try {
    const started = await rpc.request("turn/start", {
      threadId,
      input: [{ type: "text", text: modelPrompt(payload), text_elements: [] }],
      model: codexModel,
      effort: codexEffort,
      summary: "concise",
      approvalPolicy: "never",
      sandboxPolicy: {
        type: "readOnly",
        networkAccess: false,
      },
      outputSchema,
    });
    turnId = started.turn.id;
    activeTurn = { requestId: payload.requestId, threadId, turnId };
    try {
      const finishedTurn = await Promise.race([
        done,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(Object.assign(new Error("Ability generation timed out"), { fallback: true })),
            45_000,
          ),
        ),
      ]);
      const completedText = completedTurnText(finishedTurn);
      if (completedText.trim()) {
        finalText = completedText;
      }
    } catch (error) {
      await rpc.request("turn/interrupt", { threadId, turnId }).catch(() => {});
      throw error;
    }
    if (turnError) {
      const info = errorInfo(turnError);
      const fallbackMessage = /network|connection|timed out|temporarily unavailable/i.test(info.message);
      throw Object.assign(new Error(info.message), {
        fallback:
          fallbackMessage
          || ["UsageLimitExceeded", "Unauthorized", "HttpConnectionFailed", "ResponseStreamConnectionFailed"].includes(
            info.type,
          ),
        reauthRequired: info.type === "Unauthorized",
      });
    }
    const result = stripNulls(extractJson(finalText));
    normalizeRuntimeSourceReferences(result, payload);
    normalizeComponentRuleHooks(result);
    normalizeScriptedMoveTargets(result, payload);
    validateSources(result, payload);
    validatePromptRequirements(result, payload);
    return result;
  } finally {
    activeTurn = null;
    unsubscribe();
    await rpc.request("thread/delete", { threadId }).catch(() => {});
  }
}

async function requestOpenAiJson(body, schema, source, timeoutMs, preserveNulls = false) {
  let response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: openaiModel,
        input: body.messages,
        max_output_tokens: 16_000,
        reasoning: { effort: openaiEffort },
        store: false,
        text: { format: { type: "json_schema", name: "ability_assembly_plan", strict: false, schema } },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error(`The ${source} timed out`, { cause: error });
    }
    throw new Error(`Could not connect to the ${source}. Please retry.`, { cause: error });
  }
  if (!response.ok) {
    // Provider error bodies stay in the server log; the browser only sees the status.
    const providerError = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 1000);
    console.error(JSON.stringify({ event: "ability-model-http-error", status: response.status, providerError }));
    throw new Error(`The ability builder could not complete the request (${response.status}). Please retry.`);
  }
  const resultBody = await response.json();
  const content = (resultBody?.output ?? [])
    .filter(item => item?.type === "message")
    .flatMap(item => item.content ?? [])
    .filter(part => part?.type === "output_text")
    .map(part => part.text)
    .join("");
  console.log(JSON.stringify({ event: "ability-model-usage", model: openaiModel, usage: resultBody?.usage }));
  try {
    const parsed = extractJson(content, source, false);
    return preserveNulls ? parsed : stripNulls(parsed);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "ability-model-invalid-output",
        model: openaiModel,
        status: resultBody?.status,
        contentLength: content.length,
        preview: content.slice(0, 400),
      }),
    );
    throw error;
  }
}

async function requestNimJson(model, body, schema, source, timeoutMs, forceGuidedJson = false, preserveNulls = false) {
  if (openaiKey && model === openaiModel) {
    return await requestOpenAiJson(body, schema, source, Math.max(timeoutMs, 150_000), preserveNulls);
  }
  let response;
  try {
    response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${nimKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(
        model === "deepseek-ai/deepseek-v4-flash-0731"
          || model === "moonshotai/kimi-k3"
          || (model.startsWith("nvidia/nemotron-3-") && !forceGuidedJson)
          ? {
              ...body,
              model,
              ...(model === "deepseek-ai/deepseek-v4-flash-0731"
                ? { chat_template_kwargs: { thinking: false } }
                : model.startsWith("nvidia/nemotron-3-")
                  ? { chat_template_kwargs: { enable_thinking: false } }
                  : {}),
            }
          : {
              ...body,
              model,
              guided_json: schema,
              ...(model.startsWith("nvidia/nemotron-3-") ? { chat_template_kwargs: { enable_thinking: false } } : {}),
            },
      ),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error(`The ${source} timed out`, { cause: error });
    }
    throw new Error(`Could not connect to the ${source}. Please retry.`, { cause: error });
  }
  if (!response.ok) {
    const providerError = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 1000);
    throw new Error(
      `The ability builder could not complete the request (${response.status})${providerError ? `: ${providerError}` : ""}`,
    );
  }
  const resultBody = await response.json();
  const choice = resultBody?.choices?.[0];
  const message = choice?.message;
  const contentCandidates = [message?.content, message?.reasoning_content, message?.reasoning]
    .map(messageContentText)
    .filter(Boolean);
  const content = (contentCandidates[0] || "").replace(/<think>[\s\S]*?<\/think>/gi, "");
  try {
    const parsed = extractJson(content, source, false);
    return preserveNulls ? parsed : stripNulls(parsed);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "ability-model-invalid-output",
        model,
        finishReason: choice?.finish_reason,
        contentType: Array.isArray(message?.content) ? "array" : typeof message?.content,
        contentLength: content.length,
        preview: content.slice(0, 400),
        tail: content.slice(-400),
      }),
    );
    throw error;
  }
}

async function runNimModel(model, body, payload, searchContext, planSchema, emit) {
  const generationTimeout = model === "deepseek-ai/deepseek-v4-flash-0731" ? 25_000 : 60_000;
  const forceGuidedJson = model === "nvidia/nemotron-3-nano-30b-a3b" && isPrimitiveStatRuleRequest(payload);
  let plan = await requestNimJson(model, body, planSchema, "ability model", generationTimeout, forceGuidedJson);
  const history = [...body.messages];
  const maxRepairs = 2;
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    try {
      const result = expandAssemblyPlan(plan, searchContext);
      normalizePrimitiveAliases(result);
      normalizeRuntimeSourceReferences(result, payload);
      normalizeComponentRuleHooks(result);
      normalizeScriptedMoveTargets(result, payload);
      validateSources(result, payload);
      validatePromptRequirements(result, payload);
      return result;
    } catch (error) {
      if (attempt >= maxRepairs) {
        throw error;
      }
      emit({ type: "status", message: `Correcting a rejected draft (${attempt + 1}/${maxRepairs})` });
      history.push(
        { role: "assistant", content: JSON.stringify(plan) },
        {
          role: "user",
          content: `The assembly plan was rejected by deterministic validation: ${error.message || String(error)}. Return a corrected complete assembly plan preserving EVERY requested clause. For draft.composition: verify each trigger's provides list and modifies field in VOCABULARY; put conditions requiring other/move/damage only on triggers that provide those slots; split distinct calc effects (different modifies) or distinct WHEN moments into separate composition rules; use only advertised param names and option values; keep chance=100 on calc rules.`,
        },
      );
      const repairBody = {
        ...body,
        messages: [...history],
        temperature: 0,
      };
      plan = await requestNimJson(model, repairBody, planSchema, "ability repair model", 45_000, forceGuidedJson);
    }
  }
}

async function runNim(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The ability builder is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const baseAbilityAssets = await loadVocabularyAssets();
  setActiveVocabularyAssets(augmentAssetsWithCustomConditions(baseAbilityAssets, payload.customConditions));
  emit({
    type: "status",
    message: activeVocabularyAssets
      ? "Searching the ability vocabulary, then the complete ability catalog"
      : "Searching the complete ability catalog",
  });
  const searchContext = executeCatalogSearch(payload, null);
  emit({
    type: "status",
    message: `Building from ${searchContext.vocabulary ? `${searchContext.vocabulary.effects.length} matched effects and ` : ""}${searchContext.components.length} matched runtime mechanics`,
  });
  const planSchema = assemblyPlanSchemaForSearch(searchContext, payload.primitiveCatalog || {}, payload);
  const modelSearchContext = isPrimitiveStatRuleRequest(payload)
    ? { ...searchContext, components: [], abilities: [], moves: [] }
    : searchContext;
  const systemContent =
    "Return only one compact JSON assembly plan matching the requested schema. Do not include markdown or hidden reasoning.";
  const userContent = modelPrompt(payload, modelSearchContext, planSchema);
  const inputCharacters = systemContent.length + userContent.length;
  console.log(JSON.stringify({ event: "ability-model-input", inputCharacters }));
  if (inputCharacters > 1_000_000) {
    throw new Error("The complete ability catalog exceeds the model input limit");
  }
  const body = {
    messages: [
      {
        role: "system",
        content: systemContent,
      },
      { role: "user", content: userContent },
    ],
    temperature: 0.1,
    max_tokens: 4500,
    stream: false,
  };
  let lastError = new Error("The ability builder is temporarily unavailable");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      return await runNimModel(model, body, payload, searchContext, planSchema, emit);
    } catch (error) {
      console.error(JSON.stringify({ event: "ability-model-failed", model, message: error.message || String(error) }));
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

function validateGeneratePayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw Object.assign(new Error("Invalid request"), { status: 400 });
  }
  if (typeof payload.prompt !== "string" || payload.prompt.trim().length < 3 || payload.prompt.length > 4000) {
    throw Object.assign(new Error("Describe the ability in 3-4000 characters"), { status: 400 });
  }
  if (!Array.isArray(payload.abilityIndex) || !Array.isArray(payload.componentCandidates)) {
    throw Object.assign(new Error("Ability catalog context is missing"), { status: 400 });
  }
  if (!Array.isArray(payload.componentOptionSets)) {
    payload.componentOptionSets = [];
  }
  if (
    payload.abilityIndex.length > 3000
    || payload.componentCandidates.length > 3000
    || payload.componentOptionSets.length > 100
    || (Array.isArray(payload.moveIndex) && payload.moveIndex.length > 5000)
  ) {
    throw Object.assign(new Error("Ability catalog context is too large"), { status: 413 });
  }
  payload.prompt = payload.prompt.trim();
  payload.requestId = typeof payload.requestId === "string" ? payload.requestId : randomUUID();
  return payload;
}

async function generate(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another ability is currently being generated" }, 409);
  }
  const payload = validateGeneratePayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another ability is currently being generated" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Matching the request to available ability components" });
    const result = await runNim(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({
      type: "error",
      message: error.message || String(error),
    });
  } finally {
    generationBusy = false;
    response.end();
  }
}

function validateGenerateItemPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw Object.assign(new Error("Invalid request"), { status: 400 });
  }
  if (typeof payload.prompt !== "string" || payload.prompt.trim().length < 3 || payload.prompt.length > 4000) {
    throw Object.assign(new Error("Describe the item in 3-4000 characters"), { status: 400 });
  }
  payload.prompt = payload.prompt.trim();
  const hint = String(payload.kindHint || "auto").toLowerCase();
  payload.kindHint = ["held", "consumable", "passive"].includes(hint) ? hint : "auto";
  payload.requestId = typeof payload.requestId === "string" ? payload.requestId : randomUUID();
  return payload;
}

function compactItemEffectCard(def) {
  return {
    id: def.id,
    label: def.label,
    summary: def.summary,
    category: def.category,
    ...(def.requiresPokemon === undefined ? {} : { requiresPokemon: def.requiresPokemon }),
    ...(def.usesPicker ? { usesPicker: def.usesPicker } : {}),
    params: (def.params || []).map(compactParam),
  };
}

function rankItemRecipes(catalog, prompt, kindHint) {
  const queryTerms = new Set(vocabWords(prompt));
  const phrase = vocabPhrase(prompt);
  const scored = (catalog || []).map(entry => {
    const text = vocabPhrase(
      `${entry.name} ${entry.description} ${entry.kind} ${entry.category} ${(entry.tags || []).join(" ")}`,
    );
    let score = 0;
    for (const term of queryTerms) {
      if (text.includes(term)) {
        score += Math.min(term.length, 8);
      }
    }
    if (phrase.includes(vocabPhrase(entry.name))) {
      score += 40;
    }
    if (kindHint !== "auto" && entry.kind === kindHint) {
      score += 12;
    }
    return { entry, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 12).map(s => s.entry);
  // Always ensure at least one recipe of each kind is present when kindHint is auto
  for (const kind of ["held", "consumable", "passive"]) {
    if (!top.some(e => e.kind === kind)) {
      const sample = (catalog || []).find(e => e.kind === kind);
      if (sample) {
        top.push(sample);
      }
    }
  }
  return top.slice(0, 14).map(e => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    tier: e.tier,
    icon: e.icon,
    blueprint: e.blueprint,
  }));
}

function itemPlanSchemaFor(itemAssets, battleVocab) {
  const iv = itemAssets.vocabulary;
  const comp = compositionSchemaFor(battleVocab);
  const consumableIds = (iv.consumableEffects || []).map(e => e.id);
  const passiveIds = (iv.passiveEffects || []).map(e => e.id);
  const paramMap = {
    type: "object",
    additionalProperties: { anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
  };
  return {
    type: "object",
    $defs: {
      ...comp.defs,
      consumableEffectBlock: {
        type: "object",
        properties: {
          block: { enum: consumableIds },
          params: paramMap,
        },
        required: ["block"],
        additionalProperties: false,
      },
      passiveEffectBlock: {
        type: "object",
        properties: {
          block: { enum: passiveIds },
          params: paramMap,
        },
        required: ["block"],
        additionalProperties: false,
      },
    },
    properties: {
      explanation: { type: "string", minLength: 1, maxLength: 1200 },
      item: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 2, maxLength: 48 },
          description: { type: "string", minLength: 4, maxLength: 300 },
          kind: { enum: iv.kinds || ["held", "consumable", "passive"] },
          tier: { enum: iv.tiers || ["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"] },
          weight: { type: "integer", minimum: 0, maximum: 1000 },
          maxStack: { type: "integer", minimum: 1, maximum: 99 },
          icon: { type: "string", minLength: 1, maxLength: 64 },
          iconTint: { type: ["string", "null"] },
          consumable: { type: ["boolean", "null"] },
          transferable: { type: ["boolean", "null"] },
          stackMode: { enum: [null, ...(iv.stackModes || ["none", "additive", "multiplicative"])] },
          speciesFilter: {
            type: ["object", "null"],
            properties: {
              species: { type: ["array", "null"], items: { type: "string" }, maxItems: 16 },
              types: { type: ["array", "null"], items: { type: "string" }, maxItems: 6 },
              notFullyEvolved: { type: ["boolean", "null"] },
            },
            additionalProperties: false,
          },
          charges: {
            type: ["object", "null"],
            properties: {
              maxCharges: { type: "integer", minimum: 1, maximum: 99 },
              startCharges: { type: ["integer", "null"], minimum: 0, maximum: 99 },
              rechargeWaves: { type: ["integer", "null"], minimum: 0, maximum: 999 },
              rechargeAmount: { type: ["integer", "null"], minimum: 0, maximum: 99 },
              drainOnSteal: { type: ["boolean", "null"] },
              resetScope: { enum: [null, "never", "battle", "wave", "switch"] },
            },
            required: ["maxCharges"],
            additionalProperties: false,
          },
          composition: comp.property,
          ui: {
            type: ["object", "null"],
            properties: {
              partyPicker: { type: "boolean" },
              partyFilter: {
                enum: iv.partyFilters || ["any", "injured", "fainted", "statused", "can-evolve", "has-moves"],
              },
              listPicker: {
                enum: iv.listPickers || [
                  "none",
                  "known-moves",
                  "learnable-moves",
                  "tm-moves",
                  "abilities",
                  "innates",
                  "natures",
                  "stats",
                  "types",
                  "custom-list",
                ],
              },
              listTitle: { type: ["string", "null"] },
              customOptions: {
                type: ["array", "null"],
                maxItems: 12,
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string", minLength: 1, maxLength: 40 },
                    label: { type: "string", minLength: 1, maxLength: 64 },
                    description: { type: ["string", "null"] },
                    effects: {
                      type: "array",
                      items: { $ref: "#/$defs/consumableEffectBlock" },
                      minItems: 1,
                      maxItems: 6,
                    },
                  },
                  required: ["id", "label", "effects"],
                  additionalProperties: false,
                },
              },
            },
            required: ["partyPicker", "partyFilter", "listPicker"],
            additionalProperties: false,
          },
          effects: {
            type: "array",
            items: { $ref: "#/$defs/consumableEffectBlock" },
            maxItems: 12,
          },
          passiveEffects: {
            type: "array",
            items: { $ref: "#/$defs/passiveEffectBlock" },
            maxItems: 12,
          },
        },
        required: ["name", "description", "kind", "tier", "weight", "maxStack", "icon"],
        additionalProperties: false,
      },
    },
    required: ["explanation", "item"],
    additionalProperties: false,
  };
}

function itemModelPrompt(payload, itemAssets, battleVocab, planSchema) {
  const iv = itemAssets.vocabulary;
  const recipes = rankItemRecipes(itemAssets.catalog, payload.prompt, payload.kindHint);
  const iconSet = [
    ...new Set([
      ...(Array.isArray(payload.availableIcons)
        ? payload.availableIcons.slice(0, 120).map(x =>
            String(x || "")
              .trim()
              .toLowerCase(),
          )
        : []),
      ...itemAssets.catalog.map(e =>
        String(e.icon || "")
          .trim()
          .toLowerCase(),
      ),
      "leftovers",
      "er_life_orb",
      "er_rocky_helmet",
      "er_assault_vest",
      "er_air_balloon",
      "er_weakness_policy",
      "er_expert_belt",
      "er_muscle_band",
      "er_wise_glasses",
      "er_covert_cloak",
      "er_red_card",
      "er_eject_button",
      "er_safety_goggles",
      "er_clear_amulet",
      "er_mental_herb",
      "er_throat_spray",
      "er_zoom_lens",
      "white_herb",
      "eviolite",
      "scope_lens",
      "wide_lens",
      "quick_claw",
      "kings_rock",
      "flame_orb",
      "toxic_orb",
      "black_sludge",
      "shell_bell",
      "focus_band",
      "sitrus_berry",
      "lum_berry",
      "leppa_berry",
      "mystical_rock",
      "charcoal",
      "hyper_potion",
      "max_potion",
      "full_restore",
      "revive",
      "max_revive",
      "sacred_ash",
      "max_elixir",
      "pp_max",
      "rare_candy",
      "rarer_candy",
      "mint",
      "relic_gold",
      "ability_capsule",
      "memory_mushroom",
      "x_attack",
      "dire_hit",
      "lure",
      "exp_charm",
      "super_exp_charm",
      "amulet_coin",
      "healing_charm",
      "shiny_charm",
      "catching_charm",
      "berry_pouch",
      "golden_pokeball",
      "coin_case",
      "mega_bracelet",
      "tera_orb",
      "dynamax_band",
      "map",
      "iv_scanner",
      "lock_capsule",
      "voucher",
    ]),
  ];
  const currentBlock =
    payload.currentItem && typeof payload.currentItem === "object"
      ? `\nCURRENT ITEM (if the user asks to edit, tweak, or add to it, preserve untouched fields and apply the requested changes; if they describe a brand-new item, design it from scratch):\n${JSON.stringify(payload.currentItem)}\n`
      : "";
  return `You are the Elite Redux / PokeRogue Item Studio AI Composer. Build a complete, runnable, 100%-valid CustomItemBlueprint JSON matching ITEM PLAN SCHEMA and nothing else (no markdown, no code fences).

CHOOSE THE RIGHT ITEM KIND${payload.kindHint === "auto" ? "" : ` (user selected tab hint: "${payload.kindHint}" — use this kind unless the prompt explicitly describes a different kind)`}:
1. "held" (Held Battle Item — equipped on one Pokemon in battle):
   - Express EVERY battle mechanic as V2 composition[] rules using BATTLE VOCABULARY (triggers, conditions, effects).
   - For hybrid items that have a passive effect AND pop/consume on a specific trigger (like Air Balloon: Ground immunity + pops when hit), set consumable: false and put {"block": "effect.consume-held-item"} in the DO[] of ONLY the trigger that consumes it! For pure single-use items whose single rule consumes it, you may use {"block": "effect.consume-held-item"} (preferred) or consumable: true.
   - Use stackMode: "additive" or "multiplicative" whenever the prompt asks for stack scaling (e.g. "+10% per stack" -> maxStack > 1, stackMode: "additive"; "compounds per stack" -> stackMode: "multiplicative").
   - Use speciesFilter ({ species: [...], types: [...], notFullyEvolved: true }) when the item only works for specific species, types, or unevolved Pokemon (also include mon.not-fully-evolved / mon.species / mon.has-type in composition if desired).
   - CHARGE SYSTEM (Ward Stones, rechargeable shields, kinetic batteries, buildup/discharge items — works on BOTH "held" AND "passive" items!):
     * Configure item.charges = { maxCharges, startCharges, rechargeWaves, rechargeAmount, drainOnSteal, resetScope } whenever the item has charges!
       - For Ward-Stone-style defensive items that start full and recharge over won waves: startCharges = maxCharges, rechargeWaves = N (e.g. 10/15/20), rechargeAmount = 0 (full refill) or k (+k per interval), drainOnSteal = true (if stolen stones arrive empty), resetScope = "never".
       - For buildup items that earn charges during battle: startCharges = 0, rechargeWaves = 0, resetScope = "battle" (or "switch" or "never").
     * To BLOCK an incoming status / CC / crit / OHKO / stat drop / indirect damage by spending charges: use cancel.status-immunity (+ status.incoming), cancel.battle-effect-immunity (+ tag.incoming with tags="ANY_CC" for flinch/confusion/infatuation/Encore/Taunt/Disable/Torment/Frostbite/Bleed/Fear, or specific tag names), cancel.one-hit-ko, cancel.stat-protect-field, cancel.weather-damage, or cancel.indirect-damage with DO: [{"block": "effect.negate-with-charge", "params": {"cost": 1, "ignoreSelf": true, "slot": "default"}}]; and on cancel.crit use {"block": "effect.block-crit-with-charge", "params": {"cost": 1, "slot": "default"}}!
     * To GAIN charges on any condition (hit, attack, KO, end of turn, weather, move type, etc.): use {"block": "effect.gain-charge", "params": {"target": "holder", "amount": 1, "max": maxCharges, "slot": "default"}} on the matching event.* trigger.
     * To CHECK charges in IF[]: use {"block": "charge.compare", "params": {"who": "holder", "cmp": "gte", "compareTo": "number"|"max", "n": k, "slot": "default"}}.
     * To SPEND charges atomically on an event.* trigger (if not enough charges, the whole rule skips!): put {"block": "effect.spend-charge", "params": {"target": "holder", "amount": k, "all": false|true, "slot": "default"}} in DO[] alongside the payoff effects (heal, stat-stage, damage, status, etc.).
     * To SCALE move power, damage dealt/taken, or stats by current stored charges: use effect.multiply-power-per-charge (calc.move-power), effect.multiply-damage-per-charge (calc.damage-dealt with +%, or calc.damage-taken with -%), or effect.multiply-stat-per-charge (calc.stat-value).
   - Leave ui, effects, passiveEffects absent/empty on held items.
2. "consumable" (Consumable / Picker UI Item — used from the reward shop / bag with optional party picker and list picker):
   - Configure ui: { partyPicker, partyFilter, listPicker, listTitle, customOptions }.
   - If the item lets the player pick between multiple distinct choices (like a Shrine, Multi-Elixir, Choice Bundle, or Option Menu), set listPicker: "custom-list" and put each choice in ui.customOptions[] with its own label, description, and effects[] array!
   - If the item lets the player pick a Pokemon's move, learnable move, TM move, ability, innate, nature, stat, or Tera type, set listPicker to "known-moves" | "learnable-moves" | "tm-moves" | "abilities" | "innates" | "natures" | "stats" | "types" and set the effect's param to "chosen-move" | "chosen-ability" | "chosen-nature" | "chosen-stat" | "chosen-type"!
   - If the item affects the ENTIRE PARTY or is a global reward/temp wave buff (Sacred Ash, Rarer Candy, Nugget, Voucher, X-Items, Dire Hit, Lure), set partyPicker: false (and scope: "party" where applicable).
   - Chain multiple effects in effects[] (or inside each customOption's effects[]) for multi-effect bundles (e.g. Full Restore = item.heal-hp-percent + item.cure-status; Battle Bundle = item.heal-hp-percent + item.temp-stat-boost + item.temp-crit-boost).
   - Leave composition and passiveEffects empty on consumable items.
3. "passive" (Run-Wide / Party Passive Relic — permanent run charm, key item, or Party-Wide Battle Aura):
   - Express run-wide charms, shop/economy perks, and mechanic unlocks in passiveEffects[] using PASSIVE EFFECTS vocabulary.
   - CRITICAL SUPERPOWER: If the prompt ALSO asks for a party-wide or team-wide in-battle effect (e.g. "all party Pokemon deal +15% Fire damage", "every team member cures status at turn end", "party gains +1 priority on entry"), put those battle rules in composition[] right alongside passiveEffects[]! The runtime automatically applies composition[] on a passive item to EVERY player Pokemon in battle!
   - Leave ui and effects empty on passive items.

MULTI-CLAUSE COMPLETENESS (CRITICAL — NEVER DROP A CLAUSE):
- List every requested effect, condition, stat, type, scope, duration, stack behavior, species restriction, or picker option, and represent EVERY SINGLE ONE using valid vocabulary IDs and advertised param names/options.
- Distinct battle triggers or distinct calc modifies targets MUST be separate composition[] rules. Calc rules MUST have chance: 100 and MUST NOT use rng.chance, time.once-per, or time.nth-use.
- Pick a fitting sprite key from AVAILABLE ICONS (and optional #RRGGBB iconTint when a tinted color fits the theme).

ITEM VOCABULARY (consumable effects & run-wide passive effects):
${JSON.stringify({
  kinds: iv.kinds,
  tiers: iv.tiers,
  stackModes: iv.stackModes,
  partyFilters: iv.partyFilters,
  listPickers: iv.listPickers,
  consumableEffects: (iv.consumableEffects || []).map(compactItemEffectCard),
  passiveEffects: (iv.passiveEffects || []).map(compactItemEffectCard),
})}

BATTLE VOCABULARY (for held items AND party-wide passive battle auras; hash ${battleVocab.hash}):
${JSON.stringify({
  whens: battleVocab.whens,
  conditions: battleVocab.conditions,
  effects: battleVocab.effects,
})}

BATTLE COMPOSITION RULES:
${battleVocab.rules.map(line => `- ${line}`).join("\n")}

VERIFIED ITEM RECIPES (examples of real decomposed items across all 3 kinds):
${JSON.stringify(recipes)}

AVAILABLE ICONS:
${JSON.stringify(iconSet)}
${currentBlock}
USER REQUEST:
${payload.prompt}

ITEM PLAN SCHEMA:
${JSON.stringify(planSchema)}

Return exactly one valid JSON object matching ITEM PLAN SCHEMA.`;
}

function normalizeItemEffectList(list, defsById) {
  if (!Array.isArray(list)) {
    return [];
  }
  const loose = value =>
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const aliasMap = {
    attack: "ATK",
    defense: "DEF",
    specialattack: "SPATK",
    spatk: "SPATK",
    specialdefense: "SPDEF",
    spdef: "SPDEF",
    speed: "SPD",
    accuracy: "ACC",
    allstats: "ALL",
    all6: "ALL",
    wholeparty: "party",
    team: "party",
    chosen: "chosen-stat",
    selected: "chosen-stat",
    selectedstat: "chosen-stat",
    selectednature: "chosen-nature",
    selectedmove: "chosen-move",
    selectedability: "chosen-ability",
    selectedtype: "chosen-type",
    regular: "REGULAR",
    plus: "PLUS",
    premium: "PREMIUM",
    pokeball: "POKEBALL",
    greatball: "GREAT_BALL",
    ultraball: "ULTRA_BALL",
    rogueball: "ROGUE_BALL",
    masterball: "MASTER_BALL",
  };
  return list
    .filter(ref => ref && typeof ref === "object" && typeof ref.block === "string")
    .map(ref => {
      const def = defsById.get(ref.block);
      const next = { block: ref.block, params: ref.params && typeof ref.params === "object" ? { ...ref.params } : {} };
      if (!def) {
        return next;
      }
      for (const param of def.params || []) {
        const val = next.params[param.id];
        if (val === undefined || val === null) {
          continue;
        }
        if (param.control === "select" && typeof val === "string") {
          const opts = param.options || [];
          const k = loose(val);
          const mapped = aliasMap[k];
          const found =
            opts.find(o => loose(o) === k) || (mapped ? opts.find(o => loose(o) === loose(mapped)) : undefined);
          if (found !== undefined) {
            next.params[param.id] = found;
          }
        } else if ((param.control === "number" || param.control === "slider") && typeof val === "string") {
          const parsed = Number(val);
          if (Number.isFinite(parsed)) {
            next.params[param.id] = param.integer ? Math.round(parsed) : parsed;
          }
        } else if (param.control === "boolean" && typeof val === "string") {
          if (val.toLowerCase() === "true") {
            next.params[param.id] = true;
          } else if (val.toLowerCase() === "false") {
            next.params[param.id] = false;
          }
        }
      }
      return next;
    });
}

function normalizeGeneratedItem(result, itemAssets, battleAssets) {
  const iv = itemAssets.vocabulary;
  const item = result?.item;
  if (!item || typeof item !== "object") {
    throw new Error("Response is missing item object");
  }
  item.version = 1;
  item.name = String(item.name || "Custom Item")
    .trim()
    .slice(0, 48);
  item.description = String(item.description || "")
    .trim()
    .slice(0, 300);
  if (!["held", "consumable", "passive"].includes(item.kind)) {
    item.kind = "held";
  }
  if (["COMMON", "GREAT", "ULTRA", "ROGUE", "MASTER"].includes(String(item.tier || "").toUpperCase())) {
    item.tier = String(item.tier).toUpperCase();
  } else {
    item.tier = "ULTRA";
  }
  item.weight = Math.max(0, Math.min(1000, Math.round(Number(item.weight ?? 8))));
  item.maxStack = Math.max(1, Math.min(99, Math.round(Number(item.maxStack ?? (item.kind === "consumable" ? 1 : 1)))));
  item.icon = String(
    item.icon || (item.kind === "passive" ? "shiny_charm" : item.kind === "consumable" ? "full_restore" : "leftovers"),
  )
    .trim()
    .toLowerCase();
  if (typeof item.iconTint === "string" && !/^#[0-9a-fA-F]{6}$/.test(item.iconTint.trim())) {
    item.iconTint = undefined;
  }

  const consDefs = new Map((iv.consumableEffects || []).map(d => [d.id, d]));
  const passDefs = new Map((iv.passiveEffects || []).map(d => [d.id, d]));

  if (Array.isArray(item.composition) && item.composition.length > 0) {
    item.composition = item.composition.map((rule, idx) => {
      const normalized = { ...rule };
      if (typeof normalized.when === "string") {
        normalized.when = { block: normalized.when };
      }
      if (!Array.isArray(normalized.if)) {
        normalized.if = [];
      }
      if (!Array.isArray(normalized.do)) {
        normalized.do = [];
      }
      if (typeof normalized.chance !== "number" || !Number.isFinite(normalized.chance)) {
        normalized.chance = 100;
      }
      normalized.chance = Math.max(1, Math.min(100, Math.round(normalized.chance)));
      if (!normalized.key) {
        normalized.key = `rule-${idx + 1}`;
      }
      return normalized;
    });
    setActiveVocabularyAssets(battleAssets);
    normalizeCompositionParams({ blueprint: { composition: item.composition } });
  } else {
    item.composition = [];
  }

  if (item.charges && typeof item.charges === "object" && (item.kind === "held" || item.kind === "passive")) {
    const rawMax = Math.round(Number(item.charges.maxCharges ?? 0));
    if (Number.isFinite(rawMax) && rawMax >= 1) {
      const maxCharges = Math.max(1, Math.min(99, rawMax));
      const rawStart =
        item.charges.startCharges === null || item.charges.startCharges === undefined
          ? maxCharges
          : Math.round(Number(item.charges.startCharges));
      const rawWaves = Math.round(Number(item.charges.rechargeWaves ?? 0));
      const rawAmt = Math.round(Number(item.charges.rechargeAmount ?? 0));
      const scope = ["never", "battle", "wave", "switch"].includes(String(item.charges.resetScope || ""))
        ? String(item.charges.resetScope)
        : "never";
      item.charges = {
        maxCharges,
        startCharges: Math.max(0, Math.min(maxCharges, Number.isFinite(rawStart) ? rawStart : maxCharges)),
        rechargeWaves: Math.max(0, Math.min(999, Number.isFinite(rawWaves) ? rawWaves : 0)),
        rechargeAmount: Math.max(0, Math.min(maxCharges, Number.isFinite(rawAmt) ? rawAmt : 0)),
        drainOnSteal: Boolean(item.charges.drainOnSteal),
        resetScope: scope,
      };
    } else {
      item.charges = undefined;
    }
  } else {
    item.charges = undefined;
  }

  if (item.kind === "held") {
    item.consumable = Boolean(item.consumable);
    item.transferable = item.transferable !== false;
    item.stackMode = ["none", "additive", "multiplicative"].includes(item.stackMode) ? item.stackMode : "none";
    item.ui = undefined;
    item.effects = undefined;
    item.passiveEffects = undefined;
    if (item.speciesFilter && typeof item.speciesFilter === "object") {
      const sf = {};
      if (Array.isArray(item.speciesFilter.species) && item.speciesFilter.species.length > 0) {
        sf.species = item.speciesFilter.species.map(s => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(item.speciesFilter.types) && item.speciesFilter.types.length > 0) {
        sf.types = item.speciesFilter.types.map(t => String(t).trim().toUpperCase()).filter(Boolean);
      }
      if (item.speciesFilter.notFullyEvolved === true) {
        sf.notFullyEvolved = true;
      }
      if (Object.keys(sf).length > 0) {
        item.speciesFilter = sf;
      } else {
        item.speciesFilter = undefined;
      }
    } else {
      item.speciesFilter = undefined;
    }
  } else if (item.kind === "consumable") {
    item.effects = normalizeItemEffectList(item.effects, consDefs);
    const ui =
      item.ui && typeof item.ui === "object"
        ? { ...item.ui }
        : { partyPicker: true, partyFilter: "any", listPicker: "none" };
    if (Array.isArray(ui.customOptions) && ui.customOptions.length > 0) {
      ui.listPicker = "custom-list";
      ui.customOptions = ui.customOptions.map((opt, idx) => ({
        id:
          String(opt.id || `opt-${idx + 1}`)
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, "-")
            .slice(0, 36) || `opt-${idx + 1}`,
        label: String(opt.label || `Option ${idx + 1}`)
          .trim()
          .slice(0, 64),
        description: opt.description ? String(opt.description).trim().slice(0, 160) : "",
        effects: normalizeItemEffectList(opt.effects, consDefs),
      }));
    } else {
      ui.customOptions = undefined;
    }
    if (!iv.partyFilters.includes(ui.partyFilter)) {
      ui.partyFilter = "any";
    }
    if (!iv.listPickers.includes(ui.listPicker)) {
      ui.listPicker = "none";
    }
    ui.partyPicker = Boolean(ui.partyPicker);
    item.ui = ui;
    item.composition = undefined;
    item.passiveEffects = undefined;
    item.consumable = undefined;
    item.transferable = undefined;
    item.stackMode = undefined;
    item.speciesFilter = undefined;
  } else {
    // passive
    item.passiveEffects = normalizeItemEffectList(item.passiveEffects, passDefs);
    item.stackMode = ["none", "additive", "multiplicative"].includes(item.stackMode) ? item.stackMode : "none";
    item.ui = undefined;
    item.effects = undefined;
    item.consumable = undefined;
    item.transferable = undefined;
  }
  return result;
}

function validateItemEffectList(list, defsById, label) {
  const errors = [];
  for (let i = 0; i < list.length; i++) {
    const ref = list[i];
    const def = defsById.get(ref?.block);
    if (!def) {
      errors.push(`${label}[${i}]: unknown effect "${ref?.block || ""}"`);
      continue;
    }
    const params = ref.params || {};
    for (const p of def.params || []) {
      const val = params[p.id];
      if (val === undefined) {
        continue;
      }
      if (p.control === "select" && Array.isArray(p.options) && !p.options.includes(String(val))) {
        errors.push(
          `${label}[${i}].params.${p.id}: "${val}" is not allowed (valid: ${p.options.slice(0, 8).join(", ")})`,
        );
      } else if (
        (p.control === "number" || p.control === "slider")
        && (typeof val !== "number" || !Number.isFinite(val))
      ) {
        errors.push(`${label}[${i}].params.${p.id}: must be a number`);
      } else if (p.control === "boolean" && typeof val !== "boolean") {
        errors.push(`${label}[${i}].params.${p.id}: must be a boolean`);
      }
    }
  }
  return errors;
}

function validateGeneratedItem(result, itemAssets, battleAssets) {
  const iv = itemAssets.vocabulary;
  const item = result?.item;
  const errors = [];
  if (!item || typeof item !== "object") {
    throw new Error("Missing item blueprint");
  }
  if (!item.name || item.name.length < 2) {
    errors.push("item.name is required");
  }
  if (!item.description || item.description.length < 4) {
    errors.push("item.description is required");
  }
  if (item.charges !== undefined) {
    const ch = item.charges;
    if (!Number.isInteger(ch.maxCharges) || ch.maxCharges < 1 || ch.maxCharges > 99) {
      errors.push("item.charges.maxCharges must be an integer 1..99");
    }
    if (
      ch.startCharges !== undefined
      && (!Number.isInteger(ch.startCharges) || ch.startCharges < 0 || ch.startCharges > ch.maxCharges)
    ) {
      errors.push("item.charges.startCharges must be 0..maxCharges");
    }
  }
  if (item.kind === "held") {
    if (!Array.isArray(item.composition) || item.composition.length === 0) {
      errors.push("Held Battle Item must have at least one rule in item.composition");
    } else {
      errors.push(...battleAssets.validate(item.composition, "item.composition"));
    }
  } else if (item.kind === "consumable") {
    const consDefs = new Map((iv.consumableEffects || []).map(d => [d.id, d]));
    const hasCustom =
      item.ui?.listPicker === "custom-list"
      && Array.isArray(item.ui?.customOptions)
      && item.ui.customOptions.length > 0;
    const hasTop = Array.isArray(item.effects) && item.effects.length > 0;
    if (!hasCustom && !hasTop) {
      errors.push("Consumable item must define at least one effect in item.effects or ui.customOptions");
    }
    errors.push(...validateItemEffectList(item.effects || [], consDefs, "item.effects"));
    if (item.ui?.listPicker === "custom-list") {
      if (hasCustom) {
        item.ui.customOptions.forEach((opt, oi) => {
          if (!Array.isArray(opt.effects) || opt.effects.length === 0) {
            errors.push(`ui.customOptions[${oi}] needs at least one effect`);
          } else {
            errors.push(...validateItemEffectList(opt.effects, consDefs, `ui.customOptions[${oi}].effects`));
          }
        });
      } else {
        errors.push("ui.listPicker is custom-list so ui.customOptions must have at least 1 option");
      }
    }
  } else if (item.kind === "passive") {
    const passDefs = new Map((iv.passiveEffects || []).map(d => [d.id, d]));
    const hasPassives = Array.isArray(item.passiveEffects) && item.passiveEffects.length > 0;
    const hasAura = Array.isArray(item.composition) && item.composition.length > 0;
    if (!hasPassives && !hasAura) {
      errors.push(
        "Passive item must define at least one entry in item.passiveEffects or party-wide battle rules in item.composition",
      );
    }
    errors.push(...validateItemEffectList(item.passiveEffects || [], passDefs, "item.passiveEffects"));
    if (hasAura) {
      errors.push(...battleAssets.validate(item.composition, "item.composition"));
    }
  } else {
    errors.push(`Invalid item.kind "${item.kind}"`);
  }
  if (errors.length > 0) {
    throw new Error(`Item validation failed: ${errors.slice(0, 8).join("; ")}`);
  }
}

async function runGenerateItemModel(model, body, itemAssets, battleAssets, planSchema, emit) {
  const generationTimeout = model === "deepseek-ai/deepseek-v4-flash-0731" ? 25_000 : 60_000;
  let draft = await requestNimJson(model, body, planSchema, "item model", generationTimeout, false);
  const history = [...body.messages];
  const maxRepairs = 2;
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    try {
      normalizeGeneratedItem(draft, itemAssets, battleAssets);
      validateGeneratedItem(draft, itemAssets, battleAssets);
      return draft;
    } catch (error) {
      if (attempt >= maxRepairs) {
        throw error;
      }
      emit({ type: "status", message: `Refining item draft (${attempt + 1}/${maxRepairs})` });
      history.push(
        { role: "assistant", content: JSON.stringify(draft) },
        {
          role: "user",
          content: `Your item draft was rejected by deterministic validation: ${error.message || String(error)}. Return a corrected complete JSON object preserving EVERY requested clause. Verify every battle composition rule's trigger provides/modifies and chance=100 for calc triggers, and every consumable/passive effect id and param option against ITEM VOCABULARY.`,
        },
      );
      draft = await requestNimJson(
        model,
        { ...body, messages: [...history], temperature: 0 },
        planSchema,
        "item repair model",
        45_000,
        false,
      );
    }
  }
}

async function runGenerateItem(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The item builder is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const battleAssets = augmentAssetsWithCustomConditions(await loadVocabularyAssets(), payload.customConditions);
  const itemAssets = await loadItemAssets();
  if (!battleAssets || !itemAssets) {
    throw new Error("Item Studio vocabulary assets are not available on the builder server");
  }
  setActiveVocabularyAssets(battleAssets);
  emit({ type: "status", message: "Searching item vocabulary, recipes, and battle mechanics" });
  const battleVocab = vocabularyContextFor(battleAssets, payload.prompt);
  const planSchema = itemPlanSchemaFor(itemAssets, battleVocab);
  const systemContent =
    "Return only one compact JSON item plan matching the requested schema. Do not include markdown or hidden reasoning.";
  const userContent =
    itemModelPrompt(payload, itemAssets, battleVocab, planSchema)
    + formatCustomConditionsSection(payload.customConditions);
  console.log(
    JSON.stringify({
      event: "item-model-input",
      inputCharacters: systemContent.length + userContent.length,
      kindHint: payload.kindHint,
    }),
  );
  const historyMessages = (payload.conversationHistory || []).map(m => ({
    role: m.role,
    content: m.content,
  }));
  const body = {
    messages: [{ role: "system", content: systemContent }, ...historyMessages, { role: "user", content: userContent }],
    temperature: 0.1,
    max_tokens: 4500,
    stream: false,
  };
  let lastError = new Error("The item builder could not complete the request");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      return await runGenerateItemModel(model, body, itemAssets, battleAssets, planSchema, emit);
    } catch (error) {
      console.error(JSON.stringify({ event: "item-model-failed", model, message: error.message || String(error) }));
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateItem(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateItemPayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Designing item blueprint from your description" });
    const result = await runGenerateItem(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

// =============================================================================
// Move Studio AI Builder (/generate-move)
// =============================================================================

const MOVE_TYPE_SET = new Set([
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
]);
const MOVE_CATEGORY_SET = new Set(["PHYSICAL", "SPECIAL", "STATUS"]);
const MOVE_CLASS_SET = new Set([
  "AttackMove",
  "StatusMove",
  "SelfStatusMove",
  "ChargingAttackMove",
  "ChargingSelfStatusMove",
]);
const MOVE_TARGET_SET = new Set([
  "USER",
  "OTHER",
  "ALL_OTHERS",
  "NEAR_OTHER",
  "ALL_NEAR_OTHERS",
  "NEAR_ENEMY",
  "ALL_NEAR_ENEMIES",
  "RANDOM_NEAR_ENEMY",
  "ALL_ENEMIES",
  "ATTACKER",
  "NEAR_ALLY",
  "ALLY",
  "USER_OR_NEAR_ALLY",
  "USER_AND_ALLIES",
  "ALL",
  "USER_SIDE",
  "ENEMY_SIDE",
  "BOTH_SIDES",
  "PARTY",
  "CURSE",
]);
const MOVE_ABILITY_MOMENT_SET = new Set([
  "move.calc-power",
  "move.calc-type",
  "move.calc-accuracy",
  "move.calc-priority",
  "move.before-use",
  "move.on-hit",
  "move.on-crit",
  "move.on-ko",
  "move.on-miss",
]);
const MOVE_AURA_TARGET_SET = new Set(["user", "target", "ally", "user-side", "enemy-side", "field"]);
const MOVE_AURA_DURATION_SET = new Set([
  "1-turn",
  "2-turns",
  "3-turns",
  "4-turns",
  "5-turns",
  "until-switch",
  "rest-of-battle",
]);
const MOVE_ITEM_TRIGGER_SET = new Set(["before-use", "on-hit", "on-crit", "on-ko"]);
const MOVE_ITEM_TARGET_SET = new Set(["user", "target", "party"]);
const MOVE_SAFE_ITEM_EFFECTS = new Set([
  "item.heal-hp-percent",
  "item.heal-hp-flat",
  "item.revive-percent",
  "item.cure-status",
  "item.pp-restore",
  "item.temp-stat-boost",
  "item.temp-crit-boost",
  "item.add-money",
  "item.boost-friendship",
  "item.change-tera-type",
  "item.add-pokeballs",
  "passive.money-multiplier",
  "passive.exp-multiplier",
  "passive.healing-multiplier",
  "passive.preserve-berry",
  "passive.copy-held-item",
  "passive.critical-catch",
]);

function validateGenerateMovePayload(body) {
  if (!body || typeof body !== "object") {
    throw Object.assign(new Error("Request body must be a JSON object"), { status: 400 });
  }
  const prompt = String(body.prompt || "").trim();
  if (!prompt || prompt.length < 3) {
    throw Object.assign(new Error("Describe the move you want to create"), { status: 400 });
  }
  if (prompt.length > 4000) {
    throw Object.assign(new Error("Move description is too long (max 4,000 characters)"), { status: 400 });
  }
  const rawHist = Array.isArray(body.conversationHistory) ? body.conversationHistory : [];
  const conversationHistory = rawHist
    .filter(
      m =>
        m
        && typeof m === "object"
        && (m.role === "user" || m.role === "assistant")
        && typeof m.content === "string"
        && m.content.trim().length > 0,
    )
    .slice(-12)
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 1200) }));
  return {
    prompt,
    currentMove: body.currentMove && typeof body.currentMove === "object" ? body.currentMove : null,
    conversationHistory,
  };
}

const ICONIC_ANIM_NAMES = [
  "Hyper Beam",
  "Flamethrower",
  "Fire Blast",
  "Overheat",
  "Sacred Fire",
  "Blue Flare",
  "Hydro Pump",
  "Surf",
  "Origin Pulse",
  "Scald",
  "Liquidation",
  "Thunderbolt",
  "Thunder",
  "Volt Tackle",
  "Plasma Fists",
  "Zap Cannon",
  "Ice Beam",
  "Blizzard",
  "Glaciate",
  "Freeze-Dry",
  "Sheer Cold",
  "Solar Beam",
  "Leaf Storm",
  "Frenzy Plant",
  "Giga Drain",
  "Petal Dance",
  "Spore",
  "Psychic",
  "Psyshock",
  "Future Sight",
  "Trick Room",
  "Gravity",
  "Cosmic Power",
  "Luster Purge",
  "Photon Geyser",
  "Shadow Ball",
  "Phantom Force",
  "Astral Barrage",
  "Moongeist Beam",
  "Poltergeist",
  "Hex",
  "Dark Pulse",
  "Night Daze",
  "Foul Play",
  "Sucker Punch",
  "Black Hole Eclipse",
  "Hyperspace Fury",
  "Draco Meteor",
  "Dragon Pulse",
  "Outrage",
  "Roar of Time",
  "Spacial Rend",
  "Core Enforcer",
  "Moonblast",
  "Dazzling Gleam",
  "Fleur Cannon",
  "Light of Ruin",
  "Misty Explosion",
  "Play Rough",
  "Close Combat",
  "Aura Sphere",
  "Focus Blast",
  "Drain Punch",
  "Mach Punch",
  "Sacred Sword",
  "Earthquake",
  "Earth Power",
  "Precipice Blades",
  "Fissure",
  "Sandsear Storm",
  "Stone Edge",
  "Rock Slide",
  "Power Gem",
  "Meteor Beam",
  "Diamond Storm",
  "Flash Cannon",
  "Meteor Mash",
  "Iron Head",
  "Steel Beam",
  "Sunsteel Strike",
  "Doom Desire",
  "Sludge Bomb",
  "Sludge Wave",
  "Gunk Shot",
  "Toxic",
  "Venoshock",
  "Malignant Chain",
  "Hurricane",
  "Brave Bird",
  "Air Slash",
  "Aeroblast",
  "Oblivion Wing",
  "Dragon Ascent",
  "Bug Buzz",
  "X-Scissor",
  "Megahorn",
  "First Impression",
  "Quiver Dance",
  "Explosion",
  "Giga Impact",
  "Extreme Speed",
  "Tri Attack",
  "Judgment",
  "Boomburst",
  "Metronome",
  "Swords Dance",
  "Calm Mind",
  "Shell Smash",
  "Recover",
  "Protect",
  "Substitute",
  "Perish Song",
  "Pain Split",
  "Court Change",
  "Trick",
  "Topsy-Turvy",
  "Mirror Coat",
  "Rapid Spin",
  "U-turn",
];

const ANIM_VISUAL_SYNONYMS = {
  beam: [
    "hyper beam",
    "prismatic laser",
    "solar beam",
    "moongeist beam",
    "eternabeam",
    "photon geyser",
    "ice beam",
    "signal beam",
    "flash cannon",
    "aurora beam",
  ],
  laser: [
    "prismatic laser",
    "hyper beam",
    "moongeist beam",
    "photon geyser",
    "eternabeam",
    "flash cannon",
    "solar beam",
  ],
  pillar: ["judgment", "doom desire", "photon geyser", "dragon ascent", "sky attack", "fissure", "eruption"],
  sky: ["judgment", "doom desire", "draco meteor", "dragon ascent", "sky attack", "hurricane", "thunder"],
  heaven: ["judgment", "doom desire", "light that burns the sky", "moonblast", "dazzling gleam"],
  rain: ["doom desire", "draco meteor", "blizzard", "surf", "judgment", "meteor assault", "astral barrage"],
  meteor: ["draco meteor", "meteor mash", "doom desire", "judgment", "rock wrecker", "core enforcer"],
  star: ["swift", "doom desire", "judgment", "astral barrage", "cosmic power", "dazzling gleam", "moonblast"],
  explosion: [
    "misty explosion",
    "explosion",
    "self-destruct",
    "mind blown",
    "fusion flare",
    "blue flare",
    "eruption",
    "core enforcer",
  ],
  burst: ["misty explosion", "focus blast", "aura sphere", "dazzling gleam", "fusion flare", "origin pulse"],
  vortex: [
    "hurricane",
    "dark void",
    "spacial rend",
    "whirlpool",
    "magma storm",
    "roar of time",
    "astral barrage",
    "shadow force",
  ],
  void: ["dark void", "spacial rend", "roar of time", "shadow force", "astral barrage", "black hole", "phantom force"],
  slash: [
    "night slash",
    "psycho cut",
    "sacred sword",
    "air slash",
    "x-scissor",
    "spacial rend",
    "behemoth blade",
    "secret sword",
  ],
  blade: ["sacred sword", "behemoth blade", "leaf blade", "solar blade", "psycho cut", "night slash"],
  flame: [
    "blue flare",
    "fusion flare",
    "sacred fire",
    "fire blast",
    "flamethrower",
    "overheat",
    "magma storm",
    "blast burn",
  ],
  fire: ["blue flare", "fusion flare", "sacred fire", "fire blast", "overheat", "blast burn", "eruption"],
  thunder: ["thunder", "bolt strike", "fusion bolt", "volt tackle", "discharge", "zap cannon", "plasma fists"],
  lightning: ["thunder", "bolt strike", "fusion bolt", "discharge", "zap cannon", "plasma fists"],
  ice: ["blizzard", "sheer cold", "ice beam", "glacial lance", "freeze shock", "ice burn", "icicle crash"],
  wave: ["surf", "origin pulse", "sludge wave", "heat wave", "psychic", "expanding force", "shock wave"],
  orb: ["aura sphere", "shadow ball", "energy ball", "focus blast", "moonblast", "mist ball", "electro ball"],
  storm: ["hurricane", "blizzard", "sandstorm", "magma storm", "bleakwind storm", "wildbolt storm", "springtide storm"],
};

function rankMoveAnimations(animCatalog, prompt, currentMove) {
  const promptLow = String(prompt || "").toLowerCase();
  const words = new Set(
    promptLow
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 3),
  );
  const wantsAnimSwap =
    Boolean(currentMove)
    && (/(change|swap|replace|different|another|new|redesign|switch|instead|don'?t like|doesn'?t look|better)\s+(the\s+)?(anim|animation|vfx|visual|look|effect)/i.test(
      promptLow,
    )
      || (/(anim|animation|vfx|visual)/i.test(promptLow)
        && /(change|swap|replace|different|another|instead|new|beam|laser|pillar|meteor|slash|blade|vortex|void|explosion|rain|flame|thunder|ice|storm|star)/i.test(
          promptLow,
        )));
  const boostedVisualNames = new Set();
  for (const w of words) {
    const syns = ANIM_VISUAL_SYNONYMS[w];
    if (syns) {
      for (const nm of syns) {
        boostedVisualNames.add(nm);
      }
    }
  }
  const iconicLower = new Set(ICONIC_ANIM_NAMES.map(n => n.toLowerCase()));
  const currentId = Number(currentMove?.animSourceMoveId || 0);
  const scored = [];
  for (const m of animCatalog || []) {
    if (!m || !Number.isInteger(m.id) || m.id < 1 || m.id >= 7000) {
      continue;
    }
    let score = 0;
    const nameLow = String(m.name || "").toLowerCase();
    const typeLow = String(m.type || "").toLowerCase();
    const catLow = String(m.category || "").toLowerCase();
    const currentLayerIds = new Set(
      Array.isArray(currentMove?.animLayers)
        ? currentMove.animLayers.map(l => Number(l?.animSourceMoveId)).filter(Number.isInteger)
        : [],
    );
    if (m.id === currentId || currentLayerIds.has(m.id)) {
      // Do NOT lock-in the existing animation when the user is explicitly asking to change/redesign the VFX!
      score += wantsAnimSwap ? 4 : 100;
    }
    if (boostedVisualNames.has(nameLow)) {
      score += 48;
    }
    if (iconicLower.has(nameLow)) {
      score += 30;
    }
    if (words.has(typeLow)) {
      score += 18;
    }
    if (words.has(catLow)) {
      score += 6;
    }
    for (const w of words) {
      if (nameLow.includes(w)) {
        score += 24;
      }
    }
    if (score > 0) {
      scored.push({ m, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.m.id - b.m.id);
  const picked = [];
  const seen = new Set();
  for (const row of scored) {
    if (seen.has(row.m.id)) {
      continue;
    }
    seen.add(row.m.id);
    picked.push(row.m);
    if (picked.length >= 90) {
      break;
    }
  }
  return picked.map(m => ({ id: m.id, name: m.name, type: m.type, cat: m.category, pwr: m.power }));
}

function rankBorrowableAttrs(borrowCatalog, prompt) {
  const words = new Set(
    String(prompt || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 3),
  );
  const scored = [];
  for (const e of borrowCatalog || []) {
    const hay = `${e.moveName} ${e.label}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) {
        score += e.moveName.toLowerCase().includes(w) ? 25 : 10;
      }
    }
    if (score > 0) {
      scored.push({ e, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.e.moveId - b.e.moveId);
  return scored.slice(0, 32).map(x => x.e);
}

function movePlanSchemaFor(moveAssets, battleVocab, itemAssets) {
  const mv = moveAssets.vocabulary;
  const iv = itemAssets.vocabulary;
  const comp = compositionSchemaFor(battleVocab);
  const nativeBlockIds = (mv.blocks || []).map(b => b.id);
  const safeItemIds = [
    ...(iv.consumableEffects || []).map(e => e.id),
    ...(iv.passiveEffects || []).map(e => e.id),
  ].filter(id => MOVE_SAFE_ITEM_EFFECTS.has(id));
  const paramMap = {
    type: "object",
    additionalProperties: {
      anyOf: [
        { type: "string" },
        { type: "number" },
        { type: "boolean" },
        { type: "array", items: { type: "string" }, maxItems: 8 },
      ],
    },
  };
  const recolorSchema = {
    type: ["object", "null"],
    properties: {
      hue: { type: ["number", "null"], minimum: -180, maximum: 180 },
      saturate: { type: ["number", "null"], minimum: 0, maximum: 2.5 },
      brightness: { type: ["number", "null"], minimum: 0.3, maximum: 2.0 },
      tint: { type: ["string", "null"] },
      tintStrength: { type: ["number", "null"], minimum: 0, maximum: 1 },
      invert: { type: ["boolean", "null"] },
      speed: { type: ["number", "null"], minimum: 0.5, maximum: 2.0 },
      scale: { type: ["number", "null"], minimum: 0.5, maximum: 2.0 },
      angleOffset: { type: ["number", "null"], minimum: -180, maximum: 180 },
      opacity: { type: ["number", "null"], minimum: 0.2, maximum: 1.0 },
      flipX: { type: ["boolean", "null"] },
      flipY: { type: ["boolean", "null"] },
      additive: { type: ["boolean", "null"] },
      colors: {
        type: ["array", "null"],
        items: { type: "string" },
        maxItems: 6,
      },
      colorMode: { enum: [null, "gradient", "cycle"] },
    },
    additionalProperties: false,
  };
  return {
    type: "object",
    $defs: {
      ...comp.defs,
      moveAnimLayer: {
        type: "object",
        properties: {
          label: { type: ["string", "null"], maxLength: 40 },
          animSourceMoveId: { type: "integer", minimum: 1, maximum: 6999 },
          recolor: recolorSchema,
          delayMs: { type: ["integer", "null"], minimum: 0, maximum: 3000 },
          offsetX: { type: ["integer", "null"], minimum: -120, maximum: 120 },
          offsetY: { type: ["integer", "null"], minimum: -120, maximum: 120 },
        },
        required: ["animSourceMoveId"],
        additionalProperties: false,
      },
      nativeMoveBlock: {
        type: "object",
        properties: {
          block: { enum: nativeBlockIds },
          params: paramMap,
          isCharge: { type: ["boolean", "null"] },
        },
        required: ["block"],
        additionalProperties: false,
      },
      borrowedMoveAttr: {
        type: "object",
        properties: {
          sourceMoveId: { type: "integer", minimum: 1, maximum: 6999 },
          attrIndex: { type: "integer", minimum: 0, maximum: 30 },
          isCharge: { type: ["boolean", "null"] },
          label: { type: ["string", "null"], maxLength: 80 },
        },
        required: ["sourceMoveId", "attrIndex"],
        additionalProperties: false,
      },
      moveAbilityHook: {
        type: "object",
        properties: {
          label: { type: ["string", "null"], maxLength: 64 },
          moment: { enum: [...MOVE_ABILITY_MOMENT_SET] },
          if: { type: ["array", "null"], items: { $ref: "#/$defs/compositionConditionNode" }, maxItems: 8 },
          guards: { type: ["array", "null"], items: { type: "string" }, maxItems: 4 },
          chance: { type: ["integer", "null"], minimum: 1, maximum: 100 },
          powerMultiplier: { type: ["number", "null"], minimum: 0.1, maximum: 10 },
          powerAdd: { type: ["integer", "null"], minimum: -200, maximum: 300 },
          overrideType: {
            enum: [null, ...MOVE_TYPE_SET, "USER_PRIMARY", "USER_SECONDARY", "TERA"],
          },
          overrideAccuracy: { type: ["integer", "null"], minimum: -1, maximum: 100 },
          priorityDelta: { type: ["integer", "null"], minimum: -6, maximum: 6 },
          do: { type: ["array", "null"], items: { $ref: "#/$defs/compositionEffectBlock" }, maxItems: 8 },
        },
        required: ["moment"],
        additionalProperties: false,
      },
      moveAura: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 40 },
          description: { type: ["string", "null"], maxLength: 160 },
          target: { enum: [...MOVE_AURA_TARGET_SET] },
          duration: { enum: [...MOVE_AURA_DURATION_SET] },
          trigger: { enum: [...MOVE_ITEM_TRIGGER_SET] },
          chance: { type: ["integer", "null"], minimum: 1, maximum: 100 },
          rules: comp.property,
        },
        required: ["name", "target", "duration", "trigger", "rules"],
        additionalProperties: false,
      },
      moveItemEffect: {
        type: "object",
        properties: {
          trigger: { enum: [...MOVE_ITEM_TRIGGER_SET] },
          target: { enum: [...MOVE_ITEM_TARGET_SET] },
          chance: { type: ["integer", "null"], minimum: 1, maximum: 100 },
          if: { type: ["array", "null"], items: { $ref: "#/$defs/compositionConditionNode" }, maxItems: 6 },
          effect: {
            type: "object",
            properties: {
              block: { enum: safeItemIds },
              params: paramMap,
            },
            required: ["block"],
            additionalProperties: false,
          },
        },
        required: ["trigger", "target", "effect"],
        additionalProperties: false,
      },
    },
    properties: {
      explanation: { type: "string", minLength: 1, maxLength: 1200 },
      changeSummary: { type: "array", items: { type: "string", maxLength: 120 }, maxItems: 6 },
      move: {
        type: "object",
        properties: {
          name: { type: "string", minLength: 2, maxLength: 40 },
          description: { type: "string", minLength: 4, maxLength: 320 },
          moveClass: { enum: [...MOVE_CLASS_SET] },
          type: { enum: [...MOVE_TYPE_SET] },
          category: { enum: [...MOVE_CATEGORY_SET] },
          power: { type: "integer", minimum: -1, maximum: 500 },
          accuracy: { type: "integer", minimum: -1, maximum: 100 },
          pp: { type: "integer", minimum: 1, maximum: 64 },
          priority: { type: "integer", minimum: -7, maximum: 6 },
          chance: { type: "integer", minimum: -1, maximum: 100 },
          target: { enum: [...MOVE_TARGET_SET] },
          flags: {
            type: "array",
            items: { enum: (mv.flags || []).map(f => (typeof f === "string" ? f : f.id)) },
            maxItems: 12,
          },
          animSourceMoveId: { type: "integer", minimum: 1, maximum: 6999 },
          animRecolor: recolorSchema,
          animLayers: { type: ["array", "null"], items: { $ref: "#/$defs/moveAnimLayer" }, maxItems: 6 },
          chargeAnimSourceMoveId: { type: ["integer", "null"], minimum: 1, maximum: 6999 },
          chargeAnimRecolor: recolorSchema,
          chargeAnimLayers: { type: ["array", "null"], items: { $ref: "#/$defs/moveAnimLayer" }, maxItems: 6 },
          chargeText: { type: ["string", "null"], maxLength: 160 },
          nativeBlocks: { type: "array", items: { $ref: "#/$defs/nativeMoveBlock" }, maxItems: 20 },
          borrowedAttrs: { type: "array", items: { $ref: "#/$defs/borrowedMoveAttr" }, maxItems: 8 },
          abilityHooks: { type: "array", items: { $ref: "#/$defs/moveAbilityHook" }, maxItems: 16 },
          auras: { type: "array", items: { $ref: "#/$defs/moveAura" }, maxItems: 6 },
          itemEffects: { type: "array", items: { $ref: "#/$defs/moveItemEffect" }, maxItems: 8 },
        },
        required: [
          "name",
          "description",
          "moveClass",
          "type",
          "category",
          "power",
          "accuracy",
          "pp",
          "priority",
          "chance",
          "target",
          "flags",
          "animSourceMoveId",
        ],
        additionalProperties: false,
      },
    },
    required: ["explanation", "move"],
    additionalProperties: false,
  };
}

function moveModelPrompt(payload, moveAssets, battleVocab, itemAssets, planSchema) {
  const mv = moveAssets.vocabulary;
  const iv = itemAssets.vocabulary;
  const anims = rankMoveAnimations(moveAssets.animCatalog, payload.prompt, payload.currentMove);
  const borrowHits = rankBorrowableAttrs(moveAssets.borrowCatalog, payload.prompt);
  const heldItemRecipes = rankItemRecipes(itemAssets.catalog, payload.prompt, "held")
    .filter(r => r.kind === "held" && Array.isArray(r.blueprint?.composition) && r.blueprint.composition.length > 0)
    .slice(0, 6)
    .map(r => ({ name: r.name, rules: r.blueprint.composition }));
  const safeItemCards = [...(iv.consumableEffects || []), ...(iv.passiveEffects || [])]
    .filter(e => MOVE_SAFE_ITEM_EFFECTS.has(e.id))
    .map(e => ({ id: e.id, label: e.label, params: e.params }));
  const nativeCards = (mv.blocks || []).map(b => ({
    id: b.id,
    cat: b.category,
    label: b.label,
    params: (b.params || []).map(p => ({
      key: p.key,
      type: p.type,
      def: p.defaultValue,
      opts: p.options
        ? p.options.slice(0, 20).map(o => (typeof o === "object" && o !== null ? o.value : o))
        : undefined,
    })),
  }));
  const currentBlock =
    payload.currentMove && typeof payload.currentMove === "object"
      ? `\nCURRENT MOVE (MULTI-TURN ITERATION MODE: When the user asks to adjust, refine, buff/nerf, tweak the animation/VFX look, swap animSourceMoveId, recolor, or add/remove a mechanic, PRESERVE ALL untouched fields, nativeBlocks, borrowedAttrs, abilityHooks, auras, itemEffects, and stats! Return a short changeSummary[] bulleting exactly what changed.
CRITICAL VFX ITERATION RULES:
- If the user asks to CHANGE the animation, says they don't like the current animation, or describes a DIFFERENT visual motion/shape (beam, laser, pillar, meteor, slash, vortex, explosion, rain, storm, etc.), YOU MUST SWAP animSourceMoveId (and/or animLayers[]) to DIFFERENT matching move(s) from AVAILABLE MOVE ANIMATIONS (do NOT keep currentMove.animSourceMoveId=${payload.currentMove.animSourceMoveId}!). Only keep the same animSourceMoveId if the user explicitly asks to only recolor/resize/speed up the current animation, or asks to ADD another animation layer on top of it.
- MULTI-ANIMATION LAYERING: If the user asks to combine/layer/stack/chain multiple animations (e.g. "add an explosion after the beam", "combine Flamethrower and Ice Beam", "layer 3 effects"), populate animLayers[] (2..6 entries, each with { animSourceMoveId, delayMs, offsetX, offsetY, recolor }), mirror animLayers[0] into animSourceMoveId/animRecolor, and preserve untouched layers when editing one layer!
- MULTI-COLOR PALETTES: If the user asks for multiple colors (e.g. "fire and ice", "rainbow", "gold to violet gradient", "cycling colors"), set recolor.colors to 2..6 vivid "#rrggbb" hex strings, set recolor.colorMode to "gradient" (multi-color gradient across the sprite) or "cycle" (smoothly transitions through the colors across the animation frames), set recolor.tint = colors[0], and set recolor.tintStrength 0.65..0.9!
- NEVER apply a near-invisible white/pale tint ("#ffffff") on top of an already-bright additive animation when the user wants a visible change — make bold, unmistakable shifts using animSourceMoveId/animLayers + recolor.
- Always state the donor move name(s) and color palette you picked in explanation/changeSummary.):\n${JSON.stringify(payload.currentMove)}\n`
      : "";

  return `You are the Elite Redux / PokeRogue Move Studio AI Composer. Design a complete, creative, 100%-valid CustomMoveBlueprintV1 JSON matching MOVE PLAN SCHEMA and nothing else (no markdown, no code fences).

YOU HAVE 5 POWERFUL COMPOSABLE LAYERS -- USE ALL OF THEM FREELY TO BUILD UNIQUE, SIGNATURE, OR WACKY MOVES:
1. LAYER 1 -- nativeBlocks[] (${(mv.blocks || []).length} native engine MoveBlocks):
   - Core combat: move.drain, move.recoil, move.multi-hit, move.high-crit, move.always-crit, move.flinch, move.status (supports BURN, PARALYSIS, POISON, TOXIC, SLEEP, FREEZE, FROSTBITE, BLEED -- you may emit MULTIPLE move.status or move.battler-tag blocks for multi-status moves!), move.stat-stage, move.self-heal, move.priority, move.fixed-damage, move.level-damage, move.ohko, move.set-weather, move.set-terrain, move.set-hazard, move.clear-hazards, move.set-screen, move.break-screens, move.self-switch, move.force-switch, move.protect, move.substitute, move.destiny-bond, move.remove-item, move.steal-item, move.eat-berry, move.suppress-ability, move.copy-ability, move.swap-ability, move.recharge (Hyper Beam full skip-turn drawback), move.no-consecutive-use (Gigaton Hammer / Blood Moon drawback -- cannot be used twice in a row; ALWAYS use move.no-consecutive-use when asked for a Gigaton Hammer / Blood Moon / no-consecutive-turns drawback, NOT Torment or move.recharge).
   - WACKY & CHAOTIC NATIVE BLOCKS:
     * move.adaptive-category: Automatically uses Physical if user's Atk > SpA, else Special!
     * move.invert-stats: Topsy-Turvy -- flips all of the target's stat stages!
     * move.copy-stats: Psych Up -- steals/copies the target's stat boosts!
     * move.hp-split: Pain Split -- equalizes user and target HP!
     * move.force-room: Activates TRICK_ROOM, INVERSE_ROOM (flips type chart!), GRAVITY, WONDER_ROOM, MAGIC_ROOM, or SWIRLY_ROOM for N turns!
     * move.swap-field-effects: Court Change -- swaps all hazards, screens, and Tailwind between sides!
     * move.swap-items: Trick/Switcheroo -- swaps held items with the target!
     * move.change-target-type / move.add-target-type / move.copy-target-type / move.shed-type: Manipulates Pokemon types mid-battle!
     * move.weather-type / move.terrain-type / move.match-user-type / move.typeless: Dynamic or typeless damage!
     * move.bypass-redirect: Ignores Follow Me / Storm Drain / Lightning Rod!
     * move.echo-followup: Chains a bonus scripted follow-up move on hit (params: moveId, power, chance)!
     * move.random-move: Metronome -- calls a random move!
     * move.copy-last-move: Mirror Move -- echoes the target's last move!
     * move.type-effectiveness: Override effectiveness vs a specific PokemonType (e.g. Freeze-Dry style 2x vs WATER)!
   - For ChargingAttackMove / ChargingSelfStatusMove: set chargeText and optionally mark charge-turn blocks with isCharge: true (e.g. move.semi-invulnerable or move.stat-stage with isCharge: true).
   - For STATUS moves: set category="STATUS", moveClass="StatusMove" (or "SelfStatusMove" when target="USER"), power=-1.

2. LAYER 2 -- borrowedAttrs[] (Clone Unique Signature Move Attrs from Any Vanilla/ER Move!):
   - When the user asks for an exotic signature mechanic that Layer 1 nativeBlocks cannot express (e.g. Foul Play, Psyshock, Flying Press, Thrash frenzy, Spirit Shackle, Throat Chop, Ceaseless Edge, Population Bomb, Dire Claw, Glaive Rush, etc.), pick an exact { sourceMoveId, attrIndex, isCharge, label } from BORROWABLE SIGNATURE MOVE ATTRS below! Prefer Layer 1 nativeBlocks whenever Layer 1 already covers it.

3. LAYER 3 -- abilityHooks[] (Move-Lifecycle Ability Studio Hooks):
   - Moments:
     * Calc moments: "move.calc-power" (use powerMultiplier and/or powerAdd), "move.calc-type" (use overrideType), "move.calc-accuracy" (use overrideAccuracy: -1 for never-miss or 1..100), "move.calc-priority" (use priorityDelta: -6..6). Calc moments MUST NOT use do[].
     * Event moments: "move.before-use", "move.on-hit", "move.on-crit", "move.on-ko", "move.on-miss" -- MUST use do[] with event-safe Ability Studio effects (e.g. effect.stat-stage, effect.heal-percent, effect.inflict-status, effect.set-weather, effect.set-terrain, effect.add-hazard, effect.gain-charge, effect.spend-charge, effect.scripted-move, effect.add-battler-tag, effect.cure-status). NEVER put calc-only effects (like effect.multiply-power or effect.force-crit) inside event hook do[]!
   - Optional if[] conditions use BATTLE VOCABULARY conditions (where holder = move user, other = target, move = this move).
   - Optional chance (1..100).

3. LAYER 4 -- auras[] (Timed Battle Stances / Buffs / Curses):
   - Applies a temporary bundle of FULL V2 Ability/Item CompositionRuleV2[] to target ("user", "target", "ally", "user-side", "enemy-side", "field") for duration ("1-turn".."5-turns", "until-switch", "rest-of-battle") on trigger ("before-use", "on-hit", "on-crit", "on-ko")!
   - Perfect for signature stances, curses, marks, or field-altering forms (e.g. a 3-turn "Chrono Warp" aura that gives +1 priority to Psychic moves and reflects stat drops, or a "Vampiric Hex" curse on target that drains HP at end of turn!).
   - Every rule inside aura.rules[] MUST strictly follow BATTLE COMPOSITION RULES (valid when/if/do, chance=100 for calc.* triggers, valid slot providers & modifiers!).
   - IMPORTANT: Inside a 1-turn "before-use" aura meant to buff this turn's strike (e.g. conditional guaranteed crit), do NOT use move.is-move with the brand-new custom move's own name -- omit move.is-move or filter by move.type / move.category instead.
   - You can freely reuse ANY Ability Studio mechanic OR Held-Item V2 recipe (see VERIFIED HELD-ITEM RECIPES below, e.g. Assault Vest, Life Orb, Leftovers, Weakness Policy, Air Balloon, Choice Band, Magic Bounce, Fur Coat, Huge Power, Speed Boost) inside aura.rules[]!

4. LAYER 5 -- itemEffects[] (Battle-Safe Item Studio Effects):
   - Trigger battle-safe item effects ("before-use", "on-hit", "on-crit", "on-ko") on "user", "target", or "party" (e.g. item.heal-hp-percent, item.cure-status, item.revive-percent, item.pp-restore, item.add-money, item.change-tera-type).

5. ANIMATION REUSE, MULTI-LAYER STACKING & MULTI-COLOR PALETTES (CRITICAL -- MAKE EVERY MOVE LOOK AMAZING!):
   - ALWAYS choose exciting, thematically fitting existing move ID(s) from AVAILABLE MOVE ANIMATIONS for animSourceMoveId (never default to Pound/Tackle unless asked).
   - MULTI-LAYER ANIMATIONS (animLayers[], 1..6 layers; chargeAnimLayers[] for charging moves):
     * You can combine MULTIPLE built-in move animations into one signature sequence!
     * Each layer has: { label?, animSourceMoveId, delayMs (0..3000; 0 = play simultaneously, 250..900 = chain after previous impact), offsetX (-120..120), offsetY (-120..120), recolor }.
     * Use animLayers[] whenever the user asks for multiple animations, a combo/multi-stage spectacle (e.g. beam + explosion, slash + lightning, vortex + meteor shower), or dual-element visuals! Always mirror animLayers[0] into top-level animSourceMoveId and animRecolor.
   - SINGLE & MULTI-COLOR RECOLORING (animRecolor and per-layer recolor):
     * hue (-180..180 deg), saturate (0..2.5), brightness (0.3..2.0), invert (boolean for void/negative-space).
     * Single tint: tint ("#rrggbb") + tintStrength (0..1).
     * MULTI-COLOR PALETTES: colors (2..6 "#rrggbb" hex strings, e.g. ["#ff4500", "#00e5ff"] for fire & ice or ["#ff3b6b", "#ffd700", "#00f5a0", "#a855f7"] for prismatic rainbow) + colorMode ("gradient" for a multi-color gradient across the VFX sprite, or "cycle" to smoothly shift through all colors over the animation's frames) + tint = colors[0] + tintStrength (0.65..0.9)!
     * Motion transforms: speed (0.5..2.0), scale (0.5..2.0), angleOffset (-180..180 deg), opacity (0.2..1.0), flipX / flipY, additive (true for glowing neon/laser energy)!
   - If the user asks for specific animations or multiple colors ("combine Hyper Beam and Draco Meteor in fire-and-ice gradient"), match every layer and color directly!

NATIVE MOVE BLOCKS (Layer 1):
${JSON.stringify(nativeCards)}

MOVE FLAGS:
${JSON.stringify((mv.flags || []).map(f => (typeof f === "string" ? f : f.id)))}

BATTLE VOCABULARY (for Layer 3 abilityHooks if[]/do[] AND Layer 4 auras[].rules[]; hash ${battleVocab.hash}):
${JSON.stringify({
  whens: battleVocab.whens,
  conditions: battleVocab.conditions,
  effects: battleVocab.effects,
})}

BATTLE COMPOSITION RULES (for aura.rules[]):
${battleVocab.rules.map(line => `- ${line}`).join("\n")}

BATTLE-SAFE ITEM EFFECTS (Layer 5 itemEffects[].effect):
${JSON.stringify(safeItemCards)}

BORROWABLE SIGNATURE MOVE ATTRS (Layer 2 -- exact sourceMoveId + attrIndex pairs for exotic donor mechanics):
${JSON.stringify(borrowHits)}

VERIFIED HELD-ITEM V2 RECIPES (can be reused directly inside Layer 4 auras[].rules[]):
${JSON.stringify(heldItemRecipes)}

AVAILABLE MOVE ANIMATIONS (pick animSourceMoveId from these real move IDs):
${JSON.stringify(anims)}
${currentBlock}
USER REQUEST:
${payload.prompt}

MOVE PLAN SCHEMA:
${JSON.stringify(planSchema)}

Return exactly one valid JSON object matching MOVE PLAN SCHEMA.`;
}

function slugifyMoveName(name) {
  return (
    String(name || "custom_move")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 44) || "custom_move"
  );
}

function normalizeAnimRecolor(raw) {
  if (!raw || typeof raw !== "object") {
    return;
  }
  const out = {};
  if (typeof raw.hue === "number" && Number.isFinite(raw.hue)) {
    const h = Math.max(-180, Math.min(180, Math.round(raw.hue)));
    if (h !== 0) {
      out.hue = h;
    }
  }
  if (typeof raw.saturate === "number" && Number.isFinite(raw.saturate)) {
    const sat = Math.round(Math.max(0, Math.min(2.5, raw.saturate)) * 100) / 100;
    if (Math.abs(sat - 1) > 0.01) {
      out.saturate = sat;
    }
  }
  if (typeof raw.brightness === "number" && Number.isFinite(raw.brightness)) {
    const br = Math.round(Math.max(0.3, Math.min(2.0, raw.brightness)) * 100) / 100;
    if (Math.abs(br - 1) > 0.01) {
      out.brightness = br;
    }
  }
  if (typeof raw.tint === "string" && raw.tint.trim()) {
    let t = raw.tint.trim();
    if (!t.startsWith("#")) {
      t = `#${t}`;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(t)) {
      out.tint = t.toLowerCase();
      if (typeof raw.tintStrength === "number" && Number.isFinite(raw.tintStrength)) {
        out.tintStrength = Math.round(Math.max(0, Math.min(1, raw.tintStrength)) * 100) / 100;
      } else {
        out.tintStrength = 0.65;
      }
    }
  }
  if (raw.invert === true) {
    out.invert = true;
  }
  if (typeof raw.speed === "number" && Number.isFinite(raw.speed)) {
    const sp = Math.round(Math.max(0.5, Math.min(2.0, raw.speed)) * 100) / 100;
    if (Math.abs(sp - 1) > 0.01) {
      out.speed = sp;
    }
  }
  if (typeof raw.scale === "number" && Number.isFinite(raw.scale)) {
    const sc = Math.round(Math.max(0.5, Math.min(2.0, raw.scale)) * 100) / 100;
    if (Math.abs(sc - 1) > 0.01) {
      out.scale = sc;
    }
  }
  if (typeof raw.angleOffset === "number" && Number.isFinite(raw.angleOffset)) {
    const ang = Math.max(-180, Math.min(180, Math.round(raw.angleOffset)));
    if (ang !== 0) {
      out.angleOffset = ang;
    }
  }
  if (typeof raw.opacity === "number" && Number.isFinite(raw.opacity)) {
    const op = Math.round(Math.max(0.2, Math.min(1.0, raw.opacity)) * 100) / 100;
    if (Math.abs(op - 1) > 0.01) {
      out.opacity = op;
    }
  }
  if (raw.flipX === true) {
    out.flipX = true;
  }
  if (raw.flipY === true) {
    out.flipY = true;
  }
  if (raw.additive === true) {
    out.additive = true;
  }
  if (Array.isArray(raw.colors)) {
    const parsedColors = raw.colors
      .map(c => {
        if (typeof c !== "string") {
          return "";
        }
        let hex = c.trim();
        if (hex && !hex.startsWith("#")) {
          hex = `#${hex}`;
        }
        return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : "";
      })
      .filter(Boolean)
      .slice(0, 6);
    if (parsedColors.length >= 2) {
      out.colors = parsedColors;
      out.colorMode = raw.colorMode === "cycle" ? "cycle" : "gradient";
      out.tint = parsedColors[0];
      if (typeof raw.tintStrength === "number" && Number.isFinite(raw.tintStrength) && raw.tintStrength > 0) {
        out.tintStrength = Math.round(Math.max(0, Math.min(1, raw.tintStrength)) * 100) / 100;
      } else if (out.tintStrength === undefined || out.tintStrength <= 0) {
        out.tintStrength = 0.75;
      }
    } else if (parsedColors.length === 1 && !out.tint) {
      out.tint = parsedColors[0];
      out.tintStrength = out.tintStrength ?? 0.65;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeNativeMoveBlocks(list, moveVocab) {
  if (!Array.isArray(list)) {
    return [];
  }
  const defs = new Map((moveVocab.blocks || []).map(b => [b.id, b]));
  const loose = v =>
    String(v ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const aliasMap = {
    sun: "SUNNY",
    sunlight: "SUNNY",
    sunnyday: "SUNNY",
    raindance: "RAIN",
    sand: "SANDSTORM",
    hail: "SNOW",
    burned: "BURN",
    paralyzed: "PARALYSIS",
    para: "PARALYSIS",
    poisoned: "POISON",
    badlypoisoned: "TOXIC",
    asleep: "SLEEP",
    frozen: "FREEZE",
    frostbite: "ER_FROSTBITE",
    bleed: "BLEED",
    bleeding: "BLEED",
    erbleed: "ER_BLEED",
    erfrostbite: "FROSTBITE",
    attack: "ATK",
    defense: "DEF",
    specialattack: "SPATK",
    spattack: "SPATK",
    specialdefense: "SPDEF",
    spdefense: "SPDEF",
    speed: "SPD",
    accuracy: "ACC",
    evasion: "EVA",
    stealthrocks: "STEALTH_ROCK",
    trickroom: "TRICK_ROOM",
    inverseroom: "INVERSE_ROOM",
    wonderroom: "WONDER_ROOM",
    magicroom: "MAGIC_ROOM",
    swirlyroom: "SWIRLY_ROOM",
    grassyterrain: "GRASSY",
    electricterrain: "ELECTRIC",
    psychicterrain: "PSYCHIC",
    mistyterrain: "MISTY",
    self: "USER",
    holder: "USER",
    foe: "TARGET",
    opponent: "TARGET",
  };
  return list
    .filter(ref => ref && typeof ref === "object" && typeof ref.block === "string")
    .map(ref => {
      const def = defs.get(ref.block);
      const next = {
        block: ref.block,
        params: ref.params && typeof ref.params === "object" ? { ...ref.params } : {},
      };
      if (ref.isCharge === true) {
        next.isCharge = true;
      }
      if (!def) {
        return next;
      }
      const optValues = p => (p.options || []).map(o => (typeof o === "object" && o !== null ? o.value : o));
      for (const p of def.params || []) {
        const pk = p.key || p.id;
        const val = next.params[pk];
        if (val === undefined || val === null) {
          if (p.defaultValue !== undefined) {
            next.params[pk] = p.defaultValue;
          }
          continue;
        }
        if (p.type === "type" && typeof val === "string") {
          const up = val.trim().toUpperCase();
          if (MOVE_TYPE_SET.has(up)) {
            next.params[pk] = up;
          }
        } else if (p.type === "select" && Array.isArray(p.options) && typeof val === "string") {
          const vals = optValues(p);
          const k = loose(val);
          const mapped = aliasMap[k];
          const found =
            vals.find(o => loose(o) === k)
            || (mapped ? vals.find(o => loose(o) === loose(mapped)) : undefined)
            || vals.find(o => loose(o) === `er${k}`);
          if (found !== undefined) {
            next.params[pk] = found;
          }
        } else if (p.type === "multi-select" && Array.isArray(p.options)) {
          const vals = optValues(p);
          const arr = Array.isArray(val) ? val : [val];
          next.params[pk] = arr
            .map(item => {
              const k = loose(item);
              const mapped = aliasMap[k];
              return (
                vals.find(o => loose(o) === k) || (mapped ? vals.find(o => loose(o) === loose(mapped)) : undefined)
              );
            })
            .filter(Boolean);
        } else if (p.type === "number" || p.type === "percent") {
          const num = Number(val);
          if (Number.isFinite(num)) {
            let clamped = num;
            if (typeof p.min === "number") {
              clamped = Math.max(p.min, clamped);
            }
            if (typeof p.max === "number") {
              clamped = Math.min(p.max, clamped);
            }
            next.params[pk] = p.step && p.step < 1 ? Math.round(clamped * 100) / 100 : Math.round(clamped);
          }
        } else if (p.type === "boolean") {
          if (typeof val === "string") {
            next.params[pk] = val.toLowerCase() === "true";
          } else {
            next.params[pk] = Boolean(val);
          }
        }
      }
      return next;
    });
}

function normalizeGeneratedMove(result, moveAssets, _battleAssets, itemAssets, currentMove) {
  const mv = moveAssets.vocabulary;
  const iv = itemAssets.vocabulary;
  const m = result?.move;
  if (!m || typeof m !== "object") {
    throw new Error("Response is missing move object");
  }
  const flagSet = new Set((mv.flags || []).map(f => (typeof f === "string" ? f : f.id)));
  const animById = new Map((moveAssets.animCatalog || []).map(a => [a.id, a]));
  const animByName = new Map(
    (moveAssets.animCatalog || []).map(a => [
      String(a.name || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ""),
      a,
    ]),
  );

  m.version = 1;
  m.mode = currentMove?.mode === "override" ? "override" : "custom";
  m.id = Number.isInteger(currentMove?.id) ? currentMove.id : 7000;
  m.name = String(m.name || "Custom Move")
    .trim()
    .slice(0, 40);
  m.slug =
    currentMove?.slug && typeof currentMove.slug === "string" && /^[a-z0-9][a-z0-9_-]{1,47}$/.test(currentMove.slug)
      ? currentMove.slug
      : slugifyMoveName(m.name);
  if (m.slug.length < 2) {
    m.slug = `move_${m.id}`;
  }
  m.description = String(m.description || "")
    .trim()
    .slice(0, 320);

  const rawType = String(m.type || "NORMAL")
    .trim()
    .toUpperCase();
  m.type = MOVE_TYPE_SET.has(rawType) ? rawType : "NORMAL";

  const rawCat = String(m.category || "SPECIAL")
    .trim()
    .toUpperCase();
  m.category = MOVE_CATEGORY_SET.has(rawCat) ? rawCat : "SPECIAL";

  const rawTarget = String(m.target || "NEAR_OTHER")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  m.target = MOVE_TARGET_SET.has(rawTarget) ? rawTarget : m.category === "STATUS" ? "USER" : "NEAR_OTHER";

  const rawClass = String(m.moveClass || "").trim();
  if (MOVE_CLASS_SET.has(rawClass)) {
    m.moveClass = rawClass;
  } else if (m.category === "STATUS") {
    m.moveClass = m.target === "USER" ? "SelfStatusMove" : "StatusMove";
  } else {
    m.moveClass = "AttackMove";
  }

  if (m.category === "STATUS") {
    m.power = -1;
  } else {
    const pwr = Math.round(Number(m.power ?? 80));
    m.power = Number.isFinite(pwr) ? Math.max(-1, Math.min(500, pwr)) : 80;
  }

  const acc = Math.round(Number(m.accuracy ?? 100));
  if (!Number.isFinite(acc) || acc === 0) {
    m.accuracy = -1;
  } else {
    m.accuracy = Math.max(-1, Math.min(100, acc));
  }

  m.pp = Math.max(1, Math.min(64, Math.round(Number(m.pp ?? 10) || 10)));
  m.priority = Math.max(-7, Math.min(6, Math.round(Number(m.priority ?? 0) || 0)));
  const ch = Math.round(Number(m.chance ?? -1));
  m.chance = Number.isFinite(ch) ? Math.max(-1, Math.min(100, ch)) : -1;

  m.flags = [
    ...new Set(
      (Array.isArray(m.flags) ? m.flags : [])
        .map(f =>
          String(f || "")
            .trim()
            .toUpperCase(),
        )
        .filter(f => flagSet.has(f)),
    ),
  ].slice(0, 12);

  // Animation source resolution (accepts integer ID or move name)
  const resolveAnimId = val => {
    if (typeof val === "number" && Number.isInteger(val) && animById.has(val)) {
      return val;
    }
    if (typeof val === "string" && val.trim()) {
      const asNum = Number(val);
      if (Number.isInteger(asNum) && animById.has(asNum)) {
        return asNum;
      }
      const key = val.toLowerCase().replace(/[^a-z0-9]+/g, "");
      const found = animByName.get(key);
      if (found) {
        return found.id;
      }
    }
    return;
  };
  let animId = resolveAnimId(m.animSourceMoveId);
  if (!animId) {
    const fallback = (moveAssets.animCatalog || []).find(a => a.type === m.type && a.category === m.category) || {
      id: 63,
    };
    animId = fallback.id;
  }
  m.animSourceMoveId = animId;

  const normRecolor = normalizeAnimRecolor(m.animRecolor);
  if (normRecolor) {
    m.animRecolor = normRecolor;
  } else {
    m.animRecolor = undefined;
  }

  const normalizeLayerList = rawLayers => {
    if (!Array.isArray(rawLayers) || rawLayers.length === 0) {
      return;
    }
    const cleaned = [];
    for (const raw of rawLayers.slice(0, 6)) {
      if (!raw || typeof raw !== "object") {
        continue;
      }
      const lid = resolveAnimId(raw.animSourceMoveId);
      if (!lid) {
        continue;
      }
      const entry = { animSourceMoveId: lid };
      if (typeof raw.label === "string" && raw.label.trim()) {
        entry.label = raw.label.trim().slice(0, 40);
      }
      const lrc = normalizeAnimRecolor(raw.recolor);
      if (lrc) {
        entry.recolor = lrc;
      }
      if (typeof raw.delayMs === "number" && Number.isFinite(raw.delayMs)) {
        const d = Math.max(0, Math.min(3000, Math.round(raw.delayMs)));
        if (d > 0) {
          entry.delayMs = d;
        }
      }
      if (typeof raw.offsetX === "number" && Number.isFinite(raw.offsetX)) {
        const ox = Math.max(-120, Math.min(120, Math.round(raw.offsetX)));
        if (ox !== 0) {
          entry.offsetX = ox;
        }
      }
      if (typeof raw.offsetY === "number" && Number.isFinite(raw.offsetY)) {
        const oy = Math.max(-120, Math.min(120, Math.round(raw.offsetY)));
        if (oy !== 0) {
          entry.offsetY = oy;
        }
      }
      cleaned.push(entry);
    }
    return cleaned.length > 0 ? cleaned : undefined;
  };

  const hadExplicitAnimLayers = Object.hasOwn(m, "animLayers") && m.animLayers !== undefined;
  const normAnimLayers = normalizeLayerList(m.animLayers);
  if (normAnimLayers) {
    m.animSourceMoveId = normAnimLayers[0].animSourceMoveId;
    m.animRecolor = normAnimLayers[0].recolor;
    const singleSimple =
      normAnimLayers.length === 1
      && !normAnimLayers[0].delayMs
      && !normAnimLayers[0].offsetX
      && !normAnimLayers[0].offsetY
      && !normAnimLayers[0].label;
    m.animLayers = singleSimple ? undefined : normAnimLayers;
  } else if (
    !hadExplicitAnimLayers
    && Array.isArray(currentMove?.animLayers)
    && currentMove.animLayers.length > 1
    && m.animSourceMoveId === currentMove.animSourceMoveId
    && JSON.stringify(m.animRecolor || null) === JSON.stringify(currentMove.animRecolor || null)
  ) {
    m.animLayers = currentMove.animLayers;
  } else {
    m.animLayers = undefined;
  }

  const chargeAnimId = resolveAnimId(m.chargeAnimSourceMoveId);
  if (chargeAnimId) {
    m.chargeAnimSourceMoveId = chargeAnimId;
  } else {
    m.chargeAnimSourceMoveId = undefined;
  }
  const normChargeRecolor = normalizeAnimRecolor(m.chargeAnimRecolor);
  if (normChargeRecolor) {
    m.chargeAnimRecolor = normChargeRecolor;
  } else {
    m.chargeAnimRecolor = undefined;
  }
  const hadExplicitChargeLayers = Object.hasOwn(m, "chargeAnimLayers") && m.chargeAnimLayers !== undefined;
  const normChargeLayers = normalizeLayerList(m.chargeAnimLayers);
  if (normChargeLayers) {
    m.chargeAnimSourceMoveId = normChargeLayers[0].animSourceMoveId;
    m.chargeAnimRecolor = normChargeLayers[0].recolor;
    const singleSimple =
      normChargeLayers.length === 1
      && !normChargeLayers[0].delayMs
      && !normChargeLayers[0].offsetX
      && !normChargeLayers[0].offsetY
      && !normChargeLayers[0].label;
    m.chargeAnimLayers = singleSimple ? undefined : normChargeLayers;
  } else if (
    !hadExplicitChargeLayers
    && Array.isArray(currentMove?.chargeAnimLayers)
    && currentMove.chargeAnimLayers.length > 1
    && m.chargeAnimSourceMoveId === currentMove.chargeAnimSourceMoveId
    && JSON.stringify(m.chargeAnimRecolor || null) === JSON.stringify(currentMove.chargeAnimRecolor || null)
  ) {
    m.chargeAnimLayers = currentMove.chargeAnimLayers;
  } else {
    m.chargeAnimLayers = undefined;
  }
  if (typeof m.chargeText === "string" && m.chargeText.trim()) {
    m.chargeText = m.chargeText.trim().slice(0, 160);
  } else {
    m.chargeText = undefined;
  }

  // Layer 1: nativeBlocks
  m.nativeBlocks = normalizeNativeMoveBlocks(m.nativeBlocks, mv);

  // Layer 3: abilityHooks (reuse normalizeCompositionParams on synthetic rule wrappers!)
  if (Array.isArray(m.abilityHooks)) {
    m.abilityHooks = m.abilityHooks
      .filter(h => h && typeof h === "object" && MOVE_ABILITY_MOMENT_SET.has(String(h.moment)))
      .map(h => {
        const clean = { moment: String(h.moment) };
        if (typeof h.label === "string" && h.label.trim()) {
          clean.label = h.label.trim().slice(0, 64);
        }
        if (Array.isArray(h.if) && h.if.length > 0) {
          clean.if = h.if;
        }
        if (Array.isArray(h.guards) && h.guards.length > 0) {
          clean.guards = h.guards.filter(g => typeof g === "string" && g.trim()).slice(0, 4);
        }
        if (typeof h.chance === "number" && Number.isFinite(h.chance)) {
          clean.chance = Math.max(1, Math.min(100, Math.round(h.chance)));
        }
        if (clean.moment === "move.calc-power") {
          if (typeof h.powerMultiplier === "number" && Number.isFinite(h.powerMultiplier)) {
            clean.powerMultiplier = Math.max(0.1, Math.min(10, h.powerMultiplier));
          }
          if (typeof h.powerAdd === "number" && Number.isFinite(h.powerAdd)) {
            clean.powerAdd = Math.max(-200, Math.min(300, Math.round(h.powerAdd)));
          }
        } else if (clean.moment === "move.calc-type") {
          const ot = String(h.overrideType || "")
            .trim()
            .toUpperCase();
          if (MOVE_TYPE_SET.has(ot) || ["USER_PRIMARY", "USER_SECONDARY", "TERA"].includes(ot)) {
            clean.overrideType = ot;
          }
        } else if (clean.moment === "move.calc-accuracy") {
          if (typeof h.overrideAccuracy === "number" && Number.isFinite(h.overrideAccuracy)) {
            clean.overrideAccuracy = Math.max(-1, Math.min(100, Math.round(h.overrideAccuracy)));
          }
        } else if (clean.moment === "move.calc-priority") {
          if (typeof h.priorityDelta === "number" && Number.isFinite(h.priorityDelta)) {
            clean.priorityDelta = Math.max(-6, Math.min(6, Math.round(h.priorityDelta)));
          }
        } else if (Array.isArray(h.do) && h.do.length > 0) {
          clean.do = h.do;
        }
        // Normalize condition & effect params using the battle vocabulary normalizer
        const synth = {
          blueprint: {
            composition: [
              {
                key: "hook-norm",
                when: { block: "event.after-my-hit" },
                if: clean.if || [],
                do: clean.do || [],
              },
            ],
          },
        };
        normalizeCompositionParams(synth);
        if (clean.if) {
          clean.if = synth.blueprint.composition[0].if;
        }
        if (clean.do) {
          clean.do = synth.blueprint.composition[0].do;
        }
        return clean;
      });
  } else {
    m.abilityHooks = [];
  }

  // Layer 4: auras (normalize every aura's V2 composition rules!)
  if (Array.isArray(m.auras)) {
    m.auras = m.auras
      .filter(a => a && typeof a === "object" && Array.isArray(a.rules) && a.rules.length > 0)
      .map((a, idx) => {
        const synth = { blueprint: { composition: a.rules } };
        normalizeCompositionParams(synth);
        const target = MOVE_AURA_TARGET_SET.has(String(a.target)) ? String(a.target) : "user";
        const duration = MOVE_AURA_DURATION_SET.has(String(a.duration)) ? String(a.duration) : "3-turns";
        const trigger = MOVE_ITEM_TRIGGER_SET.has(String(a.trigger)) ? String(a.trigger) : "on-hit";
        const out = {
          name: String(a.name || `Aura ${idx + 1}`)
            .trim()
            .slice(0, 40),
          target,
          duration,
          trigger,
          rules: synth.blueprint.composition,
        };
        if (typeof a.description === "string" && a.description.trim()) {
          out.description = a.description.trim().slice(0, 160);
        }
        if (typeof a.chance === "number" && Number.isFinite(a.chance)) {
          out.chance = Math.max(1, Math.min(100, Math.round(a.chance)));
        }
        return out;
      });
  } else {
    m.auras = [];
  }

  // Layer 5: itemEffects
  const allItemDefs = new Map([...(iv.consumableEffects || []), ...(iv.passiveEffects || [])].map(d => [d.id, d]));
  if (Array.isArray(m.itemEffects)) {
    m.itemEffects = m.itemEffects
      .filter(ie => ie && typeof ie === "object" && ie.effect && typeof ie.effect.block === "string")
      .map(ie => {
        const normEff = normalizeItemEffectList([ie.effect], allItemDefs)[0];
        const out = {
          trigger: MOVE_ITEM_TRIGGER_SET.has(String(ie.trigger)) ? String(ie.trigger) : "on-hit",
          target: MOVE_ITEM_TARGET_SET.has(String(ie.target)) ? String(ie.target) : "user",
          effect: normEff,
        };
        if (typeof ie.chance === "number" && Number.isFinite(ie.chance)) {
          out.chance = Math.max(1, Math.min(100, Math.round(ie.chance)));
        }
        if (Array.isArray(ie.if) && ie.if.length > 0) {
          const synth = {
            blueprint: { composition: [{ key: "ie", when: { block: "event.after-my-hit" }, if: ie.if, do: [] }] },
          };
          normalizeCompositionParams(synth);
          out.if = synth.blueprint.composition[0].if;
        }
        return out;
      });
  } else {
    m.itemEffects = [];
  }

  // Layer 2: borrowedAttrs normalization against verified borrowCatalog
  if (Array.isArray(m.borrowedAttrs)) {
    const validBorrow = new Map(
      (moveAssets.borrowCatalog || []).map(b => [`${b.moveId}:${b.attrIndex}:${Boolean(b.isCharge)}`, b]),
    );
    m.borrowedAttrs = m.borrowedAttrs
      .filter(b => b && typeof b === "object" && Number.isInteger(b.sourceMoveId) && Number.isInteger(b.attrIndex))
      .map(b => {
        const key = `${b.sourceMoveId}:${b.attrIndex}:${Boolean(b.isCharge)}`;
        const hit = validBorrow.get(key);
        return {
          sourceMoveId: b.sourceMoveId,
          attrIndex: b.attrIndex,
          isCharge: Boolean(b.isCharge),
          label: hit
            ? `${hit.moveName}: ${hit.label}`
            : String(b.label || `Move #${b.sourceMoveId} Attr #${b.attrIndex}`).slice(0, 80),
        };
      });
  } else if (currentMove?.borrowedAttrs) {
    m.borrowedAttrs = currentMove.borrowedAttrs;
  } else {
    m.borrowedAttrs = [];
  }
  if (currentMove?.learnsetAssignments && !m.learnsetAssignments) {
    m.learnsetAssignments = currentMove.learnsetAssignments;
  }

  return result;
}

function validateGeneratedMove(result, moveAssets, battleAssets, itemAssets) {
  const mv = moveAssets.vocabulary;
  const iv = itemAssets.vocabulary;
  const m = result?.move;
  const errors = [];
  if (!m || typeof m !== "object") {
    throw new Error("Missing move blueprint");
  }
  if (!m.name || m.name.length < 2) {
    errors.push("move.name is required");
  }
  if (!m.description || m.description.length < 4) {
    errors.push("move.description is required");
  }
  const nativeDefs = new Map((mv.blocks || []).map(b => [b.id, b]));
  for (let i = 0; i < (m.nativeBlocks || []).length; i++) {
    const ref = m.nativeBlocks[i];
    const def = nativeDefs.get(ref.block);
    if (!def) {
      errors.push(`nativeBlocks[${i}]: unknown native block "${ref.block}"`);
      continue;
    }
    for (const p of def.params || []) {
      const pk = p.key || p.id;
      const val = ref.params?.[pk];
      if (val === undefined) {
        continue;
      }
      if (p.type === "type" && !MOVE_TYPE_SET.has(String(val).toUpperCase())) {
        errors.push(`nativeBlocks[${i}].params.${pk}: "${val}" is not a valid Pokemon type`);
      } else if (p.type === "select" && Array.isArray(p.options)) {
        const allowed = p.options.map(o => String(typeof o === "object" && o !== null ? o.value : o));
        if (!allowed.includes(String(val))) {
          errors.push(`nativeBlocks[${i}].params.${pk}: "${val}" not in [${allowed.slice(0, 8).join(", ")}]`);
        }
      }
    }
  }

  // Validate Layer 2 borrowedAttrs against real deconstructed donor catalog
  if (Array.isArray(m.borrowedAttrs) && m.borrowedAttrs.length > 0) {
    const validBorrow = new Set(
      (moveAssets.borrowCatalog || []).map(b => `${b.moveId}:${b.attrIndex}:${Boolean(b.isCharge)}`),
    );
    for (let i = 0; i < m.borrowedAttrs.length; i++) {
      const b = m.borrowedAttrs[i];
      const key = `${b.sourceMoveId}:${b.attrIndex}:${Boolean(b.isCharge)}`;
      if (validBorrow.size > 0 && !validBorrow.has(key)) {
        errors.push(
          `borrowedAttrs[${i}]: (${b.sourceMoveId}, attrIndex=${b.attrIndex}) is not in BORROWABLE SIGNATURE MOVE ATTRS`,
        );
      }
    }
  }

  // Validate Layer 3 abilityHooks
  const condMap = new Map((battleAssets.vocabulary.conditions || []).map(c => [c.id, c]));
  const effMap = new Map((battleAssets.vocabulary.effects || []).map(e => [e.id, e]));
  const calcMoments = new Set(["move.calc-power", "move.calc-type", "move.calc-accuracy", "move.calc-priority"]);
  for (let i = 0; i < (m.abilityHooks || []).length; i++) {
    const h = m.abilityHooks[i];
    if (!MOVE_ABILITY_MOMENT_SET.has(h.moment)) {
      errors.push(`abilityHooks[${i}]: invalid moment "${h.moment}"`);
      continue;
    }
    if (Array.isArray(h.if)) {
      for (const node of h.if) {
        for (const ref of conditionBlockRefs(node)) {
          if (!condMap.has(ref.block)) {
            errors.push(`abilityHooks[${i}].if: unknown condition "${ref.block}"`);
          }
        }
      }
    }
    if (calcMoments.has(h.moment)) {
      if (h.moment === "move.calc-power" && h.powerMultiplier === undefined && h.powerAdd === undefined) {
        errors.push(`abilityHooks[${i}]: move.calc-power requires powerMultiplier or powerAdd`);
      }
      if (h.moment === "move.calc-type" && !h.overrideType) {
        errors.push(`abilityHooks[${i}]: move.calc-type requires overrideType`);
      }
      if (h.moment === "move.calc-accuracy" && h.overrideAccuracy === undefined) {
        errors.push(`abilityHooks[${i}]: move.calc-accuracy requires overrideAccuracy`);
      }
      if (h.moment === "move.calc-priority" && h.priorityDelta === undefined) {
        errors.push(`abilityHooks[${i}]: move.calc-priority requires priorityDelta`);
      }
    } else if (!Array.isArray(h.do) || h.do.length === 0) {
      errors.push(`abilityHooks[${i}]: event moment "${h.moment}" must include at least one effect in do[]`);
    } else {
      for (const ref of h.do) {
        const ed = effMap.get(ref.block);
        if (!ed) {
          errors.push(`abilityHooks[${i}].do: unknown effect "${ref.block}"`);
        } else if (ed.modifies && ed.modifies !== "event") {
          errors.push(
            `abilityHooks[${i}].do: effect "${ref.block}" modifies "${ed.modifies}" and cannot run in event hook "${h.moment}" (use a calc hook or timed aura instead)`,
          );
        }
      }
    }
  }

  // Validate Layer 4 auras via battleAssets.validate
  for (let i = 0; i < (m.auras || []).length; i++) {
    const aura = m.auras[i];
    if (!Array.isArray(aura.rules) || aura.rules.length === 0) {
      errors.push(`auras[${i}]: must have at least 1 V2 composition rule`);
    } else {
      errors.push(...battleAssets.validate(aura.rules, `auras[${i}].rules`));
    }
  }

  // Validate Layer 5 itemEffects
  const allItemDefs = new Map([...(iv.consumableEffects || []), ...(iv.passiveEffects || [])].map(d => [d.id, d]));
  for (let i = 0; i < (m.itemEffects || []).length; i++) {
    const ie = m.itemEffects[i];
    if (MOVE_SAFE_ITEM_EFFECTS.has(ie.effect?.block)) {
      errors.push(...validateItemEffectList([ie.effect], allItemDefs, `itemEffects[${i}].effect`));
    } else {
      errors.push(`itemEffects[${i}]: effect "${ie.effect?.block}" is not battle-safe`);
    }
  }

  // Validate multi-layer animations & multi-color palettes
  const validateLayers = (list, fieldName) => {
    if (list === undefined) {
      return;
    }
    if (!Array.isArray(list) || list.length === 0 || list.length > 6) {
      errors.push(`${fieldName}: must be 1-6 animation layers`);
      return;
    }
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      if (
        !l
        || typeof l !== "object"
        || !Number.isInteger(l.animSourceMoveId)
        || l.animSourceMoveId < 1
        || l.animSourceMoveId >= 7000
      ) {
        errors.push(`${fieldName}[${i}]: invalid animSourceMoveId`);
      }
      if (l?.delayMs !== undefined && (typeof l.delayMs !== "number" || l.delayMs < 0 || l.delayMs > 3000)) {
        errors.push(`${fieldName}[${i}].delayMs must be 0..3000`);
      }
      if (
        l?.recolor?.colors !== undefined
        && (!Array.isArray(l.recolor.colors)
          || l.recolor.colors.length < 2
          || l.recolor.colors.length > 6
          || !l.recolor.colors.every(c => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c)))
      ) {
        errors.push(`${fieldName}[${i}].recolor.colors must be 2-6 #rrggbb hex colors`);
      }
    }
  };
  validateLayers(m.animLayers, "animLayers");
  validateLayers(m.chargeAnimLayers, "chargeAnimLayers");

  if (errors.length > 0) {
    throw new Error(`Move validation failed: ${errors.slice(0, 8).join("; ")}`);
  }
}

async function runGenerateMoveModel(model, body, moveAssets, battleAssets, itemAssets, planSchema, currentMove, emit) {
  const generationTimeout = model === "deepseek-ai/deepseek-v4-flash-0731" ? 28_000 : 65_000;
  let draft = await requestNimJson(model, body, planSchema, "move model", generationTimeout, false);
  const history = [...body.messages];
  const maxRepairs = 2;
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    try {
      normalizeGeneratedMove(draft, moveAssets, battleAssets, itemAssets, currentMove);
      validateGeneratedMove(draft, moveAssets, battleAssets, itemAssets);
      return draft;
    } catch (error) {
      if (attempt >= maxRepairs) {
        throw error;
      }
      emit({ type: "status", message: `Refining move blueprint (${attempt + 1}/${maxRepairs})` });
      history.push(
        { role: "assistant", content: JSON.stringify(draft) },
        {
          role: "user",
          content: `Your move draft failed deterministic validation: ${error.message || String(error)}. Return a corrected complete JSON object preserving EVERY requested mechanic and animation/recolor detail. Double-check native block IDs/enum params, abilityHook moment vs effect compatibility, and aura.rules V2 trigger provides/modifies + chance=100 for calc triggers.`,
        },
      );
      draft = await requestNimJson(
        model,
        { ...body, messages: [...history], temperature: 0 },
        planSchema,
        "move repair model",
        45_000,
        false,
      );
    }
  }
}

async function runGenerateMove(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The move builder AI is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const battleAssets = augmentAssetsWithCustomConditions(await loadVocabularyAssets(), payload.customConditions);
  const itemAssets = await loadItemAssets();
  const moveAssets = await loadMoveAssets();
  if (!battleAssets || !itemAssets || !moveAssets) {
    throw new Error("Move Studio vocabulary assets are not available on the builder server");
  }
  setActiveVocabularyAssets(battleAssets);
  emit({ type: "status", message: "Searching move blocks, animations, and cross-studio mechanics" });
  const battleVocab = vocabularyContextFor(battleAssets, payload.prompt);
  const planSchema = movePlanSchemaFor(moveAssets, battleVocab, itemAssets);
  const systemContent =
    "Return only one compact JSON move plan matching the requested schema. Do not include markdown or hidden reasoning.";
  const userContent =
    moveModelPrompt(payload, moveAssets, battleVocab, itemAssets, planSchema)
    + formatCustomConditionsSection(payload.customConditions);
  console.log(
    JSON.stringify({
      event: "move-model-input",
      inputCharacters: systemContent.length + userContent.length,
      hasCurrentMove: Boolean(payload.currentMove),
    }),
  );
  const historyMessages = (payload.conversationHistory || []).map(m => ({
    role: m.role,
    content: m.content,
  }));
  const body = {
    messages: [{ role: "system", content: systemContent }, ...historyMessages, { role: "user", content: userContent }],
    temperature: 0.15,
    max_tokens: 4500,
    stream: false,
  };
  let lastError = new Error("The move builder could not complete the request");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      return await runGenerateMoveModel(
        model,
        body,
        moveAssets,
        battleAssets,
        itemAssets,
        planSchema,
        payload.currentMove,
        emit,
      );
    } catch (error) {
      console.error(JSON.stringify({ event: "move-model-failed", model, message: error.message || String(error) }));
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateMove(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateMovePayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Composing custom move & VFX animation from your description" });
    const result = await runGenerateMove(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

// =============================================================================
// Mystery Encounter Studio AI Forger (/generate-encounter)
// =============================================================================

const ENC_TIERS = new Set(["COMMON", "GREAT", "ULTRA", "ROGUE"]);
const ENC_BIOME_MODES = new Set(["ANY", "CIVILIZATION", "HUMAN_TRANSITABLE", "EXTREME", "NON_EXTREME", "CUSTOM"]);
const ENC_OPTION_MODES = new Set(["DEFAULT", "DISABLED_OR_DEFAULT", "DEFAULT_OR_SPECIAL", "DISABLED_OR_SPECIAL"]);
const ENC_TOOLTIP_MODES = new Set(["AUTO", "MYSTERIOUS", "MANUAL"]);
const ENC_BUILTIN_TOKENS = new Set([
  "biomeName",
  "wave",
  "leadMon",
  "chosenMon",
  "chosenMon2",
  "chosenItem",
  "chosenMove",
  "playerMoney",
]);
const ENC_VALID_EFFECT_KINDS = new Set([
  "giveMoney",
  "takeMoney",
  "healParty",
  "damageParty",
  "healTarget",
  "damageTarget",
  "inflictStatus",
  "cureStatus",
  "grantExp",
  "grantLevels",
  "changeFriendship",
  "changeNature",
  "boostIVs",
  "teachMove",
  "grantAbility",
  "giveHeldItem",
  "removeHeldItem",
  "transmuteHeldItem",
  "givePersistentModifier",
  "addPokemonToParty",
  "removePickedPokemon",
  "queueEncounter",
  "warpNextBiome",
  "showMessage",
  "setRunFlag",
  "incRunCounter",
  "giveVoucher",
  "giveEgg",
  "givePokeballs",
  "changeTeraType",
  "addBonusType",
  "upgradeShiny",
  "tempBattleBoost",
  "applyRunAura",
  "modifyShop",
  "grantRandomEggMove",
  "grantKeyItem",
  "tradePokemon",
  "grantStarterCandy",
  "restorePP",
  "grantVitamin",
  "replaceTypes",
  "shuffleParty",
  "randomizeParty",
  "clonePartyMon",
  "fusePickedMons",
  "unfuseMon",
  "forceFormChange",
  "stageCue",
]);

function validateGenerateEncounterPayload(body) {
  if (!body || typeof body !== "object") {
    throw Object.assign(new Error("Request body must be a JSON object"), { status: 400 });
  }
  const prompt = String(body.prompt || "").trim();
  if (!prompt || prompt.length < 3) {
    throw Object.assign(new Error("Describe the Mystery Event you want to create"), { status: 400 });
  }
  if (prompt.length > 4500) {
    throw Object.assign(new Error("Encounter description is too long (max 4,500 characters)"), { status: 400 });
  }
  const rawHist = Array.isArray(body.conversationHistory) ? body.conversationHistory : [];
  const conversationHistory = rawHist
    .filter(
      m =>
        m
        && typeof m === "object"
        && (m.role === "user" || m.role === "assistant")
        && typeof m.content === "string"
        && m.content.trim().length > 0,
    )
    .slice(-12)
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 1200) }));
  return {
    prompt,
    currentEncounter: body.currentEncounter && typeof body.currentEncounter === "object" ? body.currentEncounter : null,
    conversationHistory,
  };
}

function rankByPromptWords(list, prompt, getText, limit, mustInclude = []) {
  const words = new Set(
    String(prompt || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 3),
  );
  const scored = [];
  for (const item of list || []) {
    const txt = String(getText(item) || "").toLowerCase();
    let score = 0;
    for (const w of words) {
      if (txt === w) {
        score += 40;
      } else if (txt.includes(w)) {
        score += 18;
      }
    }
    if (score > 0) {
      scored.push({ item, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const x of [...mustInclude, ...scored.map(s => s.item)]) {
    if (!x) {
      continue;
    }
    const k = JSON.stringify(x);
    if (seen.has(k)) {
      continue;
    }
    seen.add(k);
    out.push(x);
    if (out.length >= limit) {
      break;
    }
  }
  return out;
}

function slugifyEncounterName(title) {
  return (
    String(title || "custom-encounter")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "custom-encounter"
  );
}

function encounterModelPrompt(payload, encAssets, battleVocab, itemAssets, moveAssets) {
  const cat = encAssets.catalog;
  const iconicSpeciesNames = new Set([
    "Pikachu",
    "Charizard",
    "Gengar",
    "Alakazam",
    "Lucario",
    "Gardevoir",
    "Garchomp",
    "Dragonite",
    "Mewtwo",
    "Mew",
    "Rayquaza",
    "Giratina",
    "Darkrai",
    "Arceus",
    "Dialga",
    "Palkia",
    "Aegislash",
    "Zoroark",
    "Spiritomb",
    "Mimikyu",
    "Dragapult",
    "Kingambit",
    "Sableye",
    "Rotom",
    "Metagross",
    "Tyranitar",
    "Volcarona",
    "Sylveon",
    "Umbreon",
    "Espeon",
    "Snorlax",
    "Chansey",
    "Shedinja",
    "Absol",
    "Scizor",
    "Ceruledge",
    "Armarouge",
    "Iron Valiant",
    "Roaring Moon",
    "Deoxys",
    "Hoopa",
  ]);
  const iconicSpecies = (cat.species || []).filter(s => iconicSpeciesNames.has(s.name)).slice(0, 30);
  const speciesHits = rankByPromptWords(cat.species, payload.prompt, s => s.name, 75, iconicSpecies);
  const itemHits = rankByPromptWords(
    cat.items,
    payload.prompt,
    i => `${i.key} ${i.name}`,
    50,
    (cat.items || []).slice(0, 20),
  );
  const moveHits = rankMoveAnimations(moveAssets.animCatalog, payload.prompt, null).slice(0, 50);
  const heldRecipes = rankItemRecipes(itemAssets.catalog, payload.prompt, "held")
    .filter(r => r.kind === "held" && Array.isArray(r.blueprint?.composition) && r.blueprint.composition.length > 0)
    .slice(0, 6)
    .map(r => ({ name: r.name, rules: r.blueprint.composition }));
  const bgmHits = rankByPromptWords(
    cat.bgm || [],
    payload.prompt,
    k => k.replace(/_/g, " "),
    24,
    [
      "mystery_encounter_mysterious",
      "mystery_encounter_fun",
      "mystery_encounter_intense",
      "battle_boss",
      "battle_legendary",
      "battle_rival",
      "battle_evil_team",
      "battle_champion",
    ].filter(k => (cat.bgm || []).includes(k)),
  );
  const currentBlock =
    payload.currentEncounter && typeof payload.currentEncounter === "object"
      ? `\nCURRENT ENCOUNTER (if the user asks to edit, refine, add a choice, or add battle rules to it, preserve untouched fields and apply the requested changes; if they ask for a brand-new event, design from scratch):\n${JSON.stringify(payload.currentEncounter)}\n`
      : "";

  return `You are the Elite Redux / PokeRogue Mystery Encounter Studio AI Director. Design or iteratively refine a rich, dramatic, 100%-valid CustomEncounterBlueprint JSON wrapped in {"explanation": string, "changeSummary": string[], "encounter": CustomEncounterBlueprint} and NOTHING else (no markdown, no code fences).

DESIGN PRINCIPLES (MAKE IT FUN, TACTICAL, AND CRISP):
- Keep text crisp for GBA/Emerald dialogue boxes: title <= 36 chars, description <= 140 chars, query <= 60 chars, option label <= 32 chars, introDialogue 1..3 punchy beats.
- NEVER create a soft-lock! At least ONE option MUST be unconditionally selectable (mode: "DEFAULT", no primaryRequirements, picker: {"kind": "NONE"} or omitted) -- e.g. a safe Leave / Decline / Observe fallback!
- Design 2 to 4 genuinely distinct risk/reward options! Avoid filler. Use:
  * mode "DEFAULT_OR_SPECIAL" or "DISABLED_OR_SPECIAL" with specialRequirements (party type/move/moveGroup/ability/heldItem or scene runFlag/runCounter/weather/money) + specialOutcome for clever secret branches!
  * outcome.kind "DIRECT", "WEIGHTED_RNG" (press-your-luck weighted outcomes with weights summing to 100), or "SUB_CHOICE" (interactive sub-menu up to depth 5; EACH sub-choice can have its own requirements, disabledTooltip, and picker like PAY_MONEY or PICK_PARTY_MON!).
  * Options can ALSO chain a 2nd picker via "secondaryPicker" (e.g. picker PICK_PARTY_MON + secondaryPicker PICK_PARTY_MON to pick two mons {{chosenMon}} & {{chosenMon2}} for fusePickedMons, or PAY_MONEY + PICK_PARTY_MON)!
  * variables[] (rolled once on init: waveMoney, rolledPokemon, rolledItem, rolledMove, partyMember) referenced via {{varName}} in text or varRef/itemVarRef/moveVarRef in effects!
  * Built-in dialogue tokens: {{biomeName}}, {{wave}}, {{leadMon}}, {{chosenMon}} (ONLY inside options or sub-choices with PICK_PARTY_MON), {{chosenMon2}} (ONLY inside options with secondaryPicker.kind="PICK_PARTY_MON"), {{chosenItem}} (ONLY with PICK_HELD_ITEM), {{chosenMove}} (ONLY with PICK_MOVE), {{playerMoney}}, {{flag_<key>}}.

AVAILABLE ENCOUNTER EFFECTS (45 kinds in effects[]):
- Economy: {"kind":"giveMoney","amount":2000} or {"varRef":"fee"} or {"waveMultiplier":2}; {"kind":"takeMoney",...}
- Health/Status: {"kind":"healParty","percent":100,"cureStatus":true,"reviveFainted":false}; {"kind":"damageParty","percent":25,"canFaint":false}; {"kind":"healTarget","target":"PICKED"|"LEAD"|"RANDOM"|"ALL_PARTY","percent":100,"cureStatus":true}; {"kind":"damageTarget",...}; {"kind":"inflictStatus","target":...,"status":<StatusId>}; {"kind":"cureStatus","target":...}
- Growth & Builds: {"kind":"grantExp","target":...,"baseExp":1500}; {"kind":"grantLevels","target":...,"levels":2}; {"kind":"changeFriendship","target":...,"delta":30}; {"kind":"changeNature","target":...,"nature":<NatureId>}; {"kind":"boostIVs","target":...,"amount":5}; {"kind":"teachMove","target":...,"moveId":<MoveId>} or {"moveVarRef":"..."}; {"kind":"grantAbility","target":...,"abilityId":<AbilityId>,"slot":"PRIMARY"|"INNATE_1"|"INNATE_2"|"INNATE_3"|"UNLOCK_ALL_INNATES"}
- Items & Party: {"kind":"giveHeldItem","target":...,"itemKey":"LEFTOVERS"} or {"itemVarRef":"..."}; {"kind":"removeHeldItem","target":...}; {"kind":"transmuteHeldItem","target":...,"newItemKey":"..."}; {"kind":"givePersistentModifier","modifierKey":"AMULET_COIN"}; {"kind":"addPokemonToParty","speciesId":<SpeciesId>,"levelOffset":0,"shiny":false,"moveIds":[...]}; {"kind":"removePickedPokemon"}
- World & Chains: {"kind":"queueEncounter","encounterId":<id>,"spawnPercent":50}; {"kind":"warpNextBiome","biomeId":<BiomeId>}; {"kind":"showMessage","speaker":"...","text":"..."}
- RUN MEMORY (Factions / Multi-Part Quests / Pacts):
  * {"kind":"setRunFlag","key":"faction.syndicate_ally","value":true}
  * {"kind":"incRunCounter","key":"faction.syndicate_rep","delta":1}
  * Scene requirements can check {"scope":"scene","kind":"runFlag","key":"...","expected":true} or {"scope":"scene","kind":"runCounter","key":"...","op":">=","value":2}!
- META, SHOP & ER MUTATORS:
  * {"kind":"giveVoucher","voucherType":"REGULAR"|"PLUS"|"PREMIUM","amount":1}
  * {"kind":"giveEgg","tier":"COMMON"|"RARE"|"EPIC"|"LEGENDARY"|"MANAPHY","count":1}
  * {"kind":"givePokeballs","ballType":"POKEBALL"|"GREAT_BALL"|"ULTRA_BALL"|"ROGUE_BALL"|"MASTER_BALL","amount":5}
  * {"kind":"changeTeraType","target":...,"teraType":<PokemonTypeId>}
  * {"kind":"addBonusType","target":...,"pokemonType":<PokemonTypeId>} (adds an ER 3rd bonus type!)
  * {"kind":"upgradeShiny","target":...,"variant":0|1|2}
  * {"kind":"tempBattleBoost","stat":"ATK"|"DEF"|"SPATK"|"SPDEF"|"SPD"|"CRIT","stages":1,"waves":5}
  * {"kind":"applyRunAura","name":"...","target":"player-side"|"field","rules":[...V2 CompositionRuleV2...]}
  * {"kind":"modifyShop","extraSlots":1,"waves":10,"healDiscount":true,"moneyInterest":false,"moneyMultiplier":false} (upgrades Reward Shop slots/discounts/interest!)
  * {"kind":"grantRandomEggMove","target":"PICKED"|"LEAD"|"RANDOM"|"ALL_PARTY"} (teaches a real species Egg Move!)
  * {"kind":"grantKeyItem","itemKey":"MEGA_BRACELET"|"TERA_ORB"|"DYNAMAX_BAND"|"DNA_SPLICERS"|"LOCK_CAPSULE"|"SHINY_CHARM"|"ABILITY_CHARM"|"CATCHING_CHARM"|"HEALING_CHARM"|"EXP_CHARM"|"SUPER_EXP_CHARM"|"AMULET_COIN"|"GOLDEN_POKEBALL"|"MAP"}
  * {"kind":"tradePokemon","speciesId":<SpeciesId>,"levelOffset":0,"shiny":false,"boostIvs":8,"moveIds":[...]} (swaps picked/lead mon for a new one at matching level!)
- BUCKET A — CANDY, CHAOS, FUSION, FORM CHANGE & STAGE CHOREOGRAPHY:
  * {"kind":"grantStarterCandy","target":"PICKED"|"LEAD"|"RANDOM"|"ALL_PARTY","amount":3} (awards persistent Starter Candy for target's root species!)
  * {"kind":"restorePP","target":"PICKED"|"LEAD"|"ALL_PARTY","percent":100} (restores move PP!)
  * {"kind":"grantVitamin","target":"PICKED"|"LEAD"|"ALL_PARTY","stat":"HP"|"ATK"|"DEF"|"SPATK"|"SPDEF"|"SPD","count":2} (save-safe Vitamin stat booster!)
  * {"kind":"replaceTypes","target":"PICKED"|"LEAD","type1":<TypeId>,"type2":<TypeId optional>} (rewrites primary/secondary typing!)
  * {"kind":"shuffleParty","mode":"TYPES"|"ABILITIES"} (rotates/scrambles types or abilities across all living party mons!)
  * {"kind":"randomizeParty","minBstBoost":40,"keepItems":true} (Weird-Dream chaos: transforms entire living party into higher-BST random species!)
  * {"kind":"clonePartyMon","target":"PICKED"|"LEAD"} (clones target mon into an open party slot if party < 6!)
  * {"kind":"fusePickedMons"} (DNA-splices picker + secondaryPicker party mons together!)
  * {"kind":"unfuseMon","target":"PICKED"|"LEAD"} (un-fuses a fused party Pokémon!)
  * {"kind":"forceFormChange","target":"PICKED"|"LEAD","formIndex":1} (triggers/cycles alternate form!)
  * {"kind":"stageCue","action":"REVEAL"|"SHOW"|"HIDE"|"SLIDE_OUT"|"FLASH_TINT","actorIndex":0,"tintHex":"#a855f7"} (live stage choreography: unmask silhouette actor, slide actor off-stage, or flash screen!)
  * {"kind":"queueEncounter","encounterSlug":"my-followup-slug","spawnPercent":100} (chains into another custom encounter by slug OR built-in encounterId!)

SPAWN & TIMING CONTROLS (YOU HAVE FULL CONTROL OVER WHERE & WHEN IT SPAWNS!):
- tier: "COMMON" | "GREAT" | "ULTRA" | "ROGUE"
- weightMultiplier: 0.1..5.0 (relative spawn likelihood inside its tier; higher = spawns more often)
- waveRange: { "min": 15, "max": 170 } (earliest..latest wave window, 1..200)
- exactWaves?: [50, 100, 150] (optional exact milestone wave numbers!)
- guaranteedOnExactWaves?: true (when true + exactWaves matches & biome/requirements pass, FORCES the encounter to spawn deterministically on those exact waves!)
- maxPerRun: 1..10
- biomeMode: "ANY" | "NON_EXTREME" | "EXTREME" | "CIVILIZATION" | "HUMAN_TRANSITABLE" | "CUSTOM"
- biomes?: [<BiomeId>, ...] (REQUIRED when biomeMode is "CUSTOM"! Pick real BiomeIds from BIOMES below — e.g. Volcano=18, Space=29, Abyss=22, Temple=25, Cave=5!)
- sceneRequirements?: { "op": "AND"|"OR", "items": [ {"scope":"scene","kind":"weather","weathers":[...]}, {"scope":"scene","kind":"timeOfDay","times":[0..3]}, {"scope":"scene","kind":"money","amount":1000}, {"scope":"scene","kind":"partySize","min":2,"max":6}, {"scope":"scene","kind":"runFlag","key":"...","expected":true}, {"scope":"scene","kind":"runCounter","key":"...","op":">=","value":2} ] }
- partyRequirements?: { "op": "AND"|"OR", "items": [ {"scope":"party","kind":"type","types":[...]}, {"scope":"party","kind":"species","speciesIds":[...]}, {"scope":"party","kind":"moveGroup","group":"..."} ] }

CUSTOM SIGNATURE FIGHTS (battle inside OutcomeBranch):
- kind: "WILD_SINGLE" | "WILD_DOUBLE" | "BOSS" | "TRAINER" | "CUSTOM_TRAINER"
- enemies[]: [{ speciesId (or varRef), nickname, isBoss, bossSegments (2..5), levelOffset (-5..+10), shiny, moveIds (1..4), heldItemKeys, teraType, omniBoost (0..4), statBoosts, startWithSubstitute }]
- twists:
  * weather (<WeatherId>), terrain (<TerrainId>), arenaTags: [{ tag: "TRICK_ROOM"|"INVERSE_ROOM"|"GRAVITY"|"MAGIC_ROOM"|"WONDER_ROOM"|"SWIRLY_ROOM"|"STEALTH_ROCK"|"SPIKES"|"TOXIC_SPIKES"|"STICKY_WEB"|"REFLECT"|"LIGHT_SCREEN"|"TAILWIND", side: "BOTH"|"PLAYER"|"ENEMY", turns: 5 }]
  * CROSS-STUDIO BATTLE AURAS (twists.battleAuras[] -- SUPERPOWER FOR BOSS & GIMMICK FIGHTS!):
    [{ "name": "Boss Law Name", "description": "...", "target": "player-side"|"enemy-side"|"field", "duration": "rest-of-battle"|"5-turns"|"3-turns", "rules": [ ...Ability Studio / Held-Item V2 CompositionRuleV2[]... ] }]
    Every rule in battleAuras[].rules[] MUST strictly follow BATTLE COMPOSITION RULES (valid when/if/do, chance=100 for calc.* triggers)!
  * MIRROR MATCH: twists.mirrorPlayerParty = { levelOffset: 0, omniBoost: 1, shiny: false } (clones player's own party as shadow clones! enemies[] can be omitted!)
  * RENTAL / PUZZLE TEAM: twists.rentalParty = [ { speciesId, levelOffset, moveIds, teraType } ... ] (temporarily swaps player into preset team, automatically restored on win/loss!)
  * PLAYER PRE-BATTLE HANDICAP / BOON: twists.playerStart = { hpPercent: 50, status: <StatusId>, omniBoost: 1, statBoosts: {"SPD": 2}, startWithSubstitute: true }
  * 1v1 TRIAL: twists.oneVsOneTrial = true (pair with PICK_PARTY_MON or uses lead!)
  * NON-LETHAL SPAR: twists.nonLethalSpar = true (include battle.onLossOrFlee resolution!)
  * disableSwitch, catchAllowed, fleeAllowed
- MULTI-ROUND GAUNTLET (battle.gauntlet[] — 1..3 follow-up rounds fought back-to-back before victory rewards!):
  "gauntlet": [{ "label": "Round 2: Boss Phase", "introDialogue": [{"speaker":"Boss","text":"..."}], "healBetweenRoundsPercent": 50, "cureStatusBetweenRounds": true, "kind": "BOSS", "enemies": [{...}], "weather": <WeatherId>, "battleAuras": [...V2 CompositionRuleV2...] }]
- Post-battle branches: onWinKO, onWinCatch, onLossOrFlee -- each with { dialogue?, effects?, rewards?: { guaranteedItemKeys?, guaranteedTiers?, fillRemaining?, pickCount?, allowReroll?, rerollMultiplier? }, expMultiplier? }

STAGE & ENVIRONMENTAL DETAILS (stage):
- previewBiome (<BiomeId>), bgm (<bgmKey>), stageTint ("#rrggbb" atmospheric tint), ambientVfx: { animSourceMoveId: <real MoveId>, recolor: { hue, saturate, brightness, tint, tintStrength, invert, speed, scale, additive } }, introCue: "NONE"|"EXCLAMATION"|"CRY_FIRST_MON"
- actors[] (1..4): { id, kind: "species"|"trainer"|"customTrainer"|"item", speciesId/varRef/trainerType/customTrainerKey/itemKey, x (-70..70), y (-15..20), scale (0.7..1.4), alpha (0.4..1), hasShadow: true, silhouette?: true (darkened mystery figure until stageCue REVEAL!), hidden?: true (hidden until stageCue SHOW!) }

BIOMES: ${JSON.stringify(cat.biomes)}
WEATHERS: ${JSON.stringify(cat.weathers)}
TERRAINS: ${JSON.stringify(cat.terrains)}
STATUSES: ${JSON.stringify(cat.statuses)}
TYPES: ${JSON.stringify(cat.types)}
NATURES: ${JSON.stringify(cat.natures)}
ARENA TAGS: ${JSON.stringify(cat.arenaTags)}
MOVE GROUPS: ${JSON.stringify(cat.moveGroups)}
BGM KEYS: ${JSON.stringify(bgmHits)}
SPECIES CANDIDATES: ${JSON.stringify(speciesHits)}
ITEM KEYS: ${JSON.stringify(itemHits)}
MOVE CANDIDATES (for teachMove / enemy moveIds / ambientVfx): ${JSON.stringify(moveHits)}
CUSTOM TRAINERS: ${JSON.stringify((cat.customTrainers || []).slice(0, 20))}

BATTLE VOCABULARY (for battleAuras[].rules[] & applyRunAura.rules[]; hash ${battleVocab.hash}):
${JSON.stringify({ whens: battleVocab.whens, conditions: battleVocab.conditions, effects: battleVocab.effects })}

BATTLE COMPOSITION RULES:
${battleVocab.rules.map(line => `- ${line}`).join("\n")}

VERIFIED HELD-ITEM V2 RECIPES (can be used inside battleAuras or applyRunAura):
${JSON.stringify(heldRecipes)}
${currentBlock}
USER REQUEST:
${payload.prompt}

Return ONLY one valid JSON object: {"explanation": "concise 1-3 sentence summary of what you built or changed", "changeSummary": ["short bullet of change 1", "short bullet of change 2"], "encounter": { ...CustomEncounterBlueprint... }}.`;
}

function walkEncounterBranches(enc, fn) {
  const visitBranch = (branch, path, opt, subChoice = null) => {
    if (!branch || typeof branch !== "object") {
      return;
    }
    fn(branch, path, opt, subChoice);
  };
  const visitOutcome = (outcome, path, opt, depth = 0) => {
    if (!outcome || typeof outcome !== "object" || depth > 5) {
      return;
    }
    if (outcome.kind === "DIRECT") {
      visitBranch(outcome.branch, `${path}.branch`, opt, null);
    } else if (outcome.kind === "WEIGHTED_RNG" && Array.isArray(outcome.entries)) {
      outcome.entries.forEach((e, i) => visitBranch(e?.branch, `${path}.entries[${i}].branch`, opt, null));
    } else if (outcome.kind === "SUB_CHOICE" && Array.isArray(outcome.choices)) {
      outcome.choices.forEach((c, i) => visitBranch(c?.resolution, `${path}.choices[${i}].resolution`, opt, c));
    }
  };
  (enc.options || []).forEach((opt, oi) => {
    visitOutcome(opt?.outcome, `options[${oi}].outcome`, opt, 0);
    if (opt?.specialOutcome) {
      visitOutcome(opt.specialOutcome, `options[${oi}].specialOutcome`, opt, 0);
    }
  });
}

function normalizeGeneratedEncounter(result, encAssets, moveAssets, currentEncounter) {
  const cat = encAssets.catalog;
  const enc = result?.encounter;
  if (!enc || typeof enc !== "object") {
    throw new Error("Response is missing encounter object");
  }
  const loose = v =>
    String(v ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const speciesByName = new Map((cat.species || []).map(s => [loose(s.name), s.id]));
  const speciesIdSet = new Set((cat.species || []).map(s => s.id));
  const moveByName = new Map((moveAssets.animCatalog || []).map(m => [loose(m.name), m.id]));
  const typeByName = new Map((cat.types || []).map(t => [loose(t.label || t.key || t.name), t.id]));
  const biomeByName = new Map((cat.biomes || []).map(b => [loose(b.label || b.key), b.id]));
  const weatherByName = new Map((cat.weathers || []).map(w => [loose(w.label || w.key), w.id]));
  const terrainByName = new Map((cat.terrains || []).map(t => [loose(t.label || t.key), t.id]));
  const statusByName = new Map((cat.statuses || []).map(st => [loose(st.label || st.key), st.id]));

  const resolveNum = (val, map, fallback) => {
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.round(val);
    }
    if (typeof val === "string" && val.trim()) {
      const asN = Number(val);
      if (Number.isFinite(asN)) {
        return Math.round(asN);
      }
      const hit = map.get(loose(val));
      if (hit !== undefined) {
        return hit;
      }
    }
    return fallback;
  };

  enc.version = 1;
  enc.enabled = true;
  enc.id =
    Number.isInteger(currentEncounter?.id) && currentEncounter.id >= 40000 && currentEncounter.id <= 49999
      ? currentEncounter.id
      : 40001;
  enc.title =
    String(enc.title || "")
      .trim()
      .slice(0, 48) || "Mysterious Event";
  enc.slug =
    currentEncounter?.slug && /^[a-z0-9][a-z0-9_-]{1,63}$/.test(currentEncounter.slug)
      ? currentEncounter.slug
      : slugifyEncounterName(enc.title);
  if (enc.slug.length < 2) {
    enc.slug = `event-${enc.id}`;
  }
  enc.description =
    String(enc.description || "")
      .trim()
      .slice(0, 220) || "Something unusual unfolds ahead.";
  enc.query =
    String(enc.query || "")
      .trim()
      .slice(0, 80) || "What will you do?";

  const rawTier = String(enc.tier || "GREAT")
    .trim()
    .toUpperCase();
  enc.tier = ENC_TIERS.has(rawTier) ? rawTier : "GREAT";
  enc.weightMultiplier = Math.max(0.25, Math.min(3, Number(enc.weightMultiplier ?? 1) || 1));

  const wrMin = Math.max(1, Math.min(180, Math.round(Number(enc.waveRange?.min ?? 15) || 15)));
  const wrMax = Math.max(wrMin, Math.min(200, Math.round(Number(enc.waveRange?.max ?? 170) || 170)));
  enc.waveRange = { min: wrMin, max: wrMax };
  enc.maxPerRun = Math.max(1, Math.min(10, Math.round(Number(enc.maxPerRun ?? 1) || 1)));

  if (Array.isArray(enc.exactWaves)) {
    const cleanW = [
      ...new Set(enc.exactWaves.map(w => Math.round(Number(w))).filter(w => Number.isInteger(w) && w >= 1 && w <= 200)),
    ]
      .sort((a, b) => a - b)
      .slice(0, 20);
    enc.exactWaves = cleanW.length > 0 ? cleanW : undefined;
    if (enc.exactWaves && enc.exactWaves.length > 0) {
      enc.waveRange.min = Math.min(enc.waveRange.min, enc.exactWaves[0]);
      enc.waveRange.max = Math.max(enc.waveRange.max, enc.exactWaves.at(-1));
    }
  } else {
    enc.exactWaves = undefined;
  }
  enc.guaranteedOnExactWaves = Boolean(enc.guaranteedOnExactWaves && enc.exactWaves?.length > 0);

  const rawBiomes = (Array.isArray(enc.biomes) ? enc.biomes : [])
    .map(b => resolveNum(b, biomeByName, undefined))
    .filter(b => typeof b === "number");
  let rawBm = String(enc.biomeMode || "")
    .trim()
    .toUpperCase();
  if ((!rawBm || rawBm === "ANY") && rawBiomes.length > 0) {
    rawBm = "CUSTOM";
  }
  enc.biomeMode = ENC_BIOME_MODES.has(rawBm) ? rawBm : "ANY";
  if (enc.biomeMode === "CUSTOM") {
    enc.biomes = [...new Set(rawBiomes)];
    if (enc.biomes.length === 0) {
      enc.biomeMode = "ANY";
      enc.biomes = undefined;
    }
  } else {
    enc.biomes = undefined;
  }

  // Stage
  enc.stage = enc.stage && typeof enc.stage === "object" ? enc.stage : { actors: [] };
  if (enc.stage.previewBiome !== undefined) {
    enc.stage.previewBiome = resolveNum(enc.stage.previewBiome, biomeByName, 5);
  } else if (enc.biomes?.[0] === undefined) {
    enc.stage.previewBiome = 5;
  } else {
    enc.stage.previewBiome = enc.biomes[0];
  }
  if (!["NONE", "EXCLAMATION", "CRY_FIRST_MON"].includes(enc.stage.introCue)) {
    enc.stage.introCue = "EXCLAMATION";
  }
  if (enc.stage.ambientVfx && typeof enc.stage.ambientVfx === "object") {
    const mid = resolveNum(enc.stage.ambientVfx.animSourceMoveId, moveByName, undefined);
    if (mid && mid >= 1 && mid < 7000) {
      enc.stage.ambientVfx.animSourceMoveId = mid;
      enc.stage.ambientVfx.recolor = normalizeAnimRecolor(enc.stage.ambientVfx.recolor);
    } else {
      enc.stage.ambientVfx = undefined;
    }
  }
  if (!Array.isArray(enc.stage.actors) || enc.stage.actors.length === 0) {
    enc.stage.actors = [{ id: "actor-1", kind: "species", speciesId: 25, x: 0, y: 0, scale: 1, hasShadow: true }];
  } else {
    enc.stage.actors = enc.stage.actors.slice(0, 4).map((a, idx) => {
      const out = { ...a, id: String(a.id || `actor-${idx + 1}`).trim() };
      if (out.kind === "species" && !out.varRef) {
        const sp = resolveNum(out.speciesId, speciesByName, 25);
        out.speciesId = speciesIdSet.has(sp) ? sp : 25;
      }
      if (out.kind === "trainer") {
        out.trainerType = Math.max(0, Math.round(Number(out.trainerType ?? 0) || 0));
      }
      out.x = Math.max(-90, Math.min(90, Math.round(Number(out.x ?? (idx === 0 ? 0 : idx * 28 - 28)) || 0)));
      out.y = Math.max(-30, Math.min(30, Math.round(Number(out.y ?? 0) || 0)));
      out.scale = Math.max(0.5, Math.min(1.6, Number(out.scale ?? 1) || 1));
      if (out.silhouette !== undefined) {
        out.silhouette = Boolean(out.silhouette);
      }
      if (out.hidden !== undefined) {
        out.hidden = Boolean(out.hidden);
      }
      return out;
    });
  }

  // Intro dialogue
  const encByName = new Map((cat.builtInEncounters || []).map(e => [loose(e.label || e.key), e.id]));
  const normDialogue = list =>
    (Array.isArray(list) ? list : [])
      .map(b => (typeof b === "string" ? { text: b } : b))
      .filter(b => b && typeof b.text === "string" && b.text.trim())
      .slice(0, 6)
      .map(b =>
        b.speaker?.trim()
          ? { speaker: b.speaker.trim().slice(0, 32), text: b.text.trim().slice(0, 220) }
          : { text: b.text.trim().slice(0, 220) },
      );

  const normReqLeaf = raw => {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    if (Array.isArray(raw.items)) {
      return normReqGroup(raw);
    }
    const out = { ...raw };
    if (out.scope !== "scene" && out.scope !== "party") {
      out.scope = [
        "money",
        "partySize",
        "weather",
        "timeOfDay",
        "waveRange",
        "previousEncounter",
        "persistentModifier",
        "runFlag",
        "runCounter",
      ].includes(out.kind)
        ? "scene"
        : "party";
    }
    if (out.scope === "scene") {
      if (out.kind === "money") {
        if (out.amount === undefined && typeof out.value === "number") {
          out.amount = out.value;
        }
        if (out.amount === undefined && !out.varRef) {
          out.amount = Math.max(100, Math.round(Number(out.waveMultiplier || 1) * 500));
        }
        out.value = undefined;
        out.op = undefined;
        out.waveMultiplier = undefined;
      } else if (out.kind === "weather") {
        const rawW = Array.isArray(out.weathers) ? out.weathers : out.weather === undefined ? [1] : [out.weather];
        out.weathers = rawW.map(w => resolveNum(w, weatherByName, 1));
        out.weather = undefined;
      } else if (out.kind === "timeOfDay") {
        const rawT = Array.isArray(out.times) ? out.times : out.time === undefined ? [0] : [out.time];
        out.times = rawT.map(t => Number(t) || 0);
        out.time = undefined;
      } else if (out.kind === "persistentModifier") {
        out.modifierKeys = Array.isArray(out.modifierKeys)
          ? out.modifierKeys
          : out.modifierKey
            ? [String(out.modifierKey)]
            : ["SHINY_CHARM"];
        out.modifierKey = undefined;
      } else if (out.kind === "runFlag") {
        out.key = String(out.key || "story.flag")
          .replace(/[^a-zA-Z0-9_.-]/g, "_")
          .slice(0, 48);
        out.expected = out.expected !== false;
      } else if (out.kind === "runCounter") {
        out.key = String(out.key || "story.counter")
          .replace(/[^a-zA-Z0-9_.-]/g, "_")
          .slice(0, 48);
        out.op = [">=", "<=", ">", "<", "=="].includes(out.op) ? out.op : ">=";
        out.value = Number.isFinite(Number(out.value)) ? Number(out.value) : 1;
      }
    } else if (out.kind === "type") {
      const rawTp = Array.isArray(out.types) ? out.types : out.type === undefined ? [0] : [out.type];
      out.types = rawTp.map(t => resolveNum(t, typeByName, 0));
      out.type = undefined;
    } else if (out.kind === "species") {
      const rawSp = Array.isArray(out.speciesIds)
        ? out.speciesIds
        : out.speciesId === undefined
          ? [25]
          : [out.speciesId];
      out.speciesIds = rawSp.map(sp => resolveNum(sp, speciesByName, 25));
      out.speciesId = undefined;
    } else if (out.kind === "move") {
      const rawMv = Array.isArray(out.moveIds) ? out.moveIds : out.moveId === undefined ? [33] : [out.moveId];
      out.moveIds = rawMv.map(mv => resolveNum(mv, moveByName, 33));
      out.moveId = undefined;
    } else if (out.kind === "ability") {
      const rawAb = Array.isArray(out.abilityIds)
        ? out.abilityIds
        : out.abilityId === undefined
          ? [22]
          : [out.abilityId];
      out.abilityIds = rawAb.map(ab => Number(ab) || 22);
      out.abilityId = undefined;
    } else if (out.kind === "heldItem") {
      out.itemKeys = Array.isArray(out.itemKeys) ? out.itemKeys : out.itemKey ? [String(out.itemKey)] : ["LEFTOVERS"];
      out.itemKey = undefined;
    } else if (out.kind === "nature") {
      const rawN = Array.isArray(out.natures) ? out.natures : out.nature === undefined ? [0] : [out.nature];
      out.natures = rawN.map(n => Number(n) || 0);
      out.nature = undefined;
    } else if (out.kind === "status") {
      const rawSt = Array.isArray(out.statuses) ? out.statuses : out.status === undefined ? [1] : [out.status];
      out.statuses = rawSt.map(st => resolveNum(st, statusByName, 1));
      out.status = undefined;
    }
    return out;
  };

  const normReqGroup = raw => {
    if (!raw) {
      return;
    }
    if (Array.isArray(raw)) {
      const items = raw.map(normReqLeaf).filter(Boolean);
      return items.length > 0 ? { op: "AND", items } : undefined;
    }
    if (typeof raw === "object") {
      if (Array.isArray(raw.items)) {
        const items = raw.items.map(normReqLeaf).filter(Boolean);
        return items.length > 0 ? { op: raw.op === "OR" ? "OR" : "AND", items } : undefined;
      }
      if (raw.kind) {
        const leaf = normReqLeaf(raw);
        return leaf ? { op: "AND", items: [leaf] } : undefined;
      }
    }
    return;
  };

  enc.sceneRequirements = normReqGroup(enc.sceneRequirements);
  enc.partyRequirements = normReqGroup(enc.partyRequirements);
  enc.introDialogue = normDialogue(enc.introDialogue);

  // Variables
  if (Array.isArray(enc.variables)) {
    enc.variables = enc.variables
      .filter(v => v && typeof v.name === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,24}$/.test(v.name.trim()))
      .map(v => {
        const out = { ...v, name: v.name.trim() };
        if (out.kind === "waveMoney") {
          if (out.multiplier === undefined && out.waveMultiplier !== undefined) {
            out.multiplier = Number(out.waveMultiplier) || 1;
          }
          if (out.multiplier === undefined) {
            out.multiplier = 1;
          }
          out.waveMultiplier = undefined;
        }
        if (out.pokemonType !== undefined) {
          out.pokemonType = resolveNum(out.pokemonType, typeByName, 0);
        }
        return out;
      });
  } else {
    enc.variables = [];
  }

  // Normalize enemy spec helper
  const normEnemy = e => {
    const out = { ...e };
    if (!out.varRef) {
      const sp = resolveNum(out.speciesId, speciesByName, 25);
      out.speciesId = speciesIdSet.has(sp) ? sp : 25;
    }
    if (Array.isArray(out.moveIds)) {
      out.moveIds = out.moveIds
        .map(mv => resolveNum(mv, moveByName, undefined))
        .filter(mv => typeof mv === "number" && mv >= 1)
        .slice(0, 4);
    }
    if (out.teraType !== undefined) {
      out.teraType = resolveNum(out.teraType, typeByName, undefined);
    }
    if (out.status !== undefined) {
      out.status = resolveNum(out.status, statusByName, undefined);
    }
    return out;
  };

  // Normalize effects helper
  const normEffects = list => {
    if (!Array.isArray(list)) {
      return [];
    }
    return list
      .filter(fx => fx && typeof fx === "object" && ENC_VALID_EFFECT_KINDS.has(fx.kind))
      .map(fx => {
        const out = { ...fx };
        if (out.kind === "teachMove" && !out.moveVarRef && out.moveId !== undefined) {
          out.moveId = resolveNum(out.moveId, moveByName, 33);
        }
        if (out.kind === "addPokemonToParty" && !out.varRef) {
          const sp = resolveNum(out.speciesId, speciesByName, 25);
          out.speciesId = speciesIdSet.has(sp) ? sp : 25;
        }
        if (out.kind === "changeTeraType") {
          out.teraType = resolveNum(out.teraType, typeByName, 0);
        }
        if (out.kind === "addBonusType") {
          out.pokemonType = resolveNum(out.pokemonType, typeByName, 0);
        }
        if (out.kind === "inflictStatus") {
          out.status = resolveNum(out.status, statusByName, 1);
        }
        if (out.kind === "warpNextBiome") {
          out.biomeId = resolveNum(out.biomeId, biomeByName, 5);
        }
        if (out.kind === "queueEncounter") {
          if (typeof out.encounterSlug === "string" && out.encounterSlug.trim()) {
            out.encounterSlug = slugifyEncounterName(out.encounterSlug);
            out.encounterId = undefined;
          } else if (
            typeof out.encounterId === "string"
            && out.encounterId.trim()
            && !/^[0-9]+$/.test(out.encounterId.trim())
            && encByName.get(loose(out.encounterId)) === undefined
          ) {
            out.encounterSlug = slugifyEncounterName(out.encounterId);
            out.encounterId = undefined;
          } else {
            out.encounterId = resolveNum(out.encounterId, encByName, cat.builtInEncounters?.[0]?.id ?? 0);
          }
          out.spawnPercent = Math.max(1, Math.min(100, Math.round(Number(out.spawnPercent ?? 60))));
        }
        if (out.kind === "grantKeyItem") {
          out.itemKey = String(out.itemKey || "SHINY_CHARM")
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_]+/g, "_");
        }
        if (out.kind === "tradePokemon") {
          if (!out.varRef) {
            const sp = resolveNum(out.speciesId, speciesByName, 133);
            out.speciesId = speciesIdSet.has(sp) ? sp : 133;
          }
          if (Array.isArray(out.moveIds)) {
            out.moveIds = out.moveIds
              .map(mv => resolveNum(mv, moveByName, undefined))
              .filter(mv => typeof mv === "number" && mv >= 1)
              .slice(0, 4);
          }
        }
        if (out.kind === "modifyShop") {
          if (out.extraSlots !== undefined) {
            out.extraSlots = Math.max(0, Math.min(3, Math.round(Number(out.extraSlots) || 0)));
          }
          if (out.waves !== undefined) {
            out.waves = Math.max(1, Math.min(25, Math.round(Number(out.waves) || 5)));
          }
        }
        if (out.kind === "setRunFlag" || out.kind === "incRunCounter") {
          out.key = String(out.key || "story.flag")
            .replace(/[^a-zA-Z0-9_.-]/g, "_")
            .slice(0, 48);
        }
        if (out.kind === "applyRunAura" && Array.isArray(out.rules)) {
          const synth = { blueprint: { composition: out.rules } };
          normalizeCompositionParams(synth);
          out.rules = synth.blueprint.composition;
        }
        if (out.kind === "grantStarterCandy") {
          out.amount = Math.max(1, Math.min(25, Math.round(Number(out.amount ?? 2) || 2)));
        }
        if (out.kind === "restorePP") {
          out.percent = Math.max(1, Math.min(100, Math.round(Number(out.percent ?? 100) || 100)));
        }
        if (out.kind === "grantVitamin") {
          const st = String(out.stat || "ATK")
            .trim()
            .toUpperCase();
          out.stat = ["HP", "ATK", "DEF", "SPATK", "SPDEF", "SPD"].includes(st) ? st : "ATK";
          out.count = Math.max(1, Math.min(10, Math.round(Number(out.count ?? 1) || 1)));
        }
        if (out.kind === "replaceTypes") {
          out.type1 = resolveNum(out.type1, typeByName, 0);
          if (out.type2 !== undefined && out.type2 !== null && out.type2 !== "") {
            out.type2 = resolveNum(out.type2, typeByName, undefined);
          } else {
            out.type2 = undefined;
          }
        }
        if (out.kind === "shuffleParty") {
          out.mode = String(out.mode || "TYPES").toUpperCase() === "ABILITIES" ? "ABILITIES" : "TYPES";
        }
        if (out.kind === "randomizeParty") {
          out.minBstBoost = Math.max(0, Math.min(200, Math.round(Number(out.minBstBoost ?? 40) || 0)));
          out.keepItems = out.keepItems !== false;
        }
        if (out.kind === "forceFormChange" && out.formIndex !== undefined) {
          out.formIndex = Math.max(0, Math.round(Number(out.formIndex) || 0));
        }
        if (out.kind === "stageCue") {
          const act = String(out.action || "REVEAL")
            .trim()
            .toUpperCase();
          out.action = ["REVEAL", "SHOW", "HIDE", "SLIDE_OUT", "FLASH_TINT"].includes(act) ? act : "REVEAL";
          if (out.actorIndex !== undefined) {
            out.actorIndex = Math.max(0, Math.min(3, Math.round(Number(out.actorIndex) || 0)));
          }
          if (out.tintHex && !/^#[0-9a-f]{6}$/i.test(String(out.tintHex))) {
            out.tintHex = "#a855f7";
          }
        }
        return out;
      });
  };

  // Normalize options & branches
  const normOutcome = raw => {
    if (!raw || typeof raw !== "object") {
      return { kind: "DIRECT", branch: { leaveWithoutBattle: true } };
    }
    const kind = String(raw.kind || "DIRECT");
    if (kind === "WEIGHTED_RNG") {
      const src = Array.isArray(raw.entries) ? raw.entries : Array.isArray(raw.branches) ? raw.branches : [];
      const entries = src
        .filter(e => e && typeof e === "object")
        .slice(0, 6)
        .map((e, ei) => {
          const branch =
            e.branch && typeof e.branch === "object"
              ? e.branch
              : {
                  dialogue: e.dialogue,
                  effects: e.effects,
                  battle: e.battle,
                  rewards: e.rewards,
                  leaveWithoutBattle: e.leaveWithoutBattle,
                };
          return {
            label: String(e.label || `Outcome ${ei + 1}`)
              .trim()
              .slice(0, 32),
            weight: Math.max(1, Math.round(Number(e.weight ?? Math.floor(100 / Math.max(1, src.length))))),
            branch,
          };
        });
      if (entries.length > 0) {
        const sum = entries.reduce((acc, e) => acc + e.weight, 0);
        if (sum !== 100) {
          entries.at(-1).weight = Math.max(1, entries.at(-1).weight + (100 - sum));
        }
        return { kind: "WEIGHTED_RNG", entries };
      }
      return { kind: "DIRECT", branch: { leaveWithoutBattle: true } };
    }
    if (kind === "SUB_CHOICE") {
      const src = Array.isArray(raw.choices) ? raw.choices : [];
      const choices = src
        .filter(c => c && typeof c === "object")
        .slice(0, 4)
        .map((c, ci) => {
          let subPicker;
          if (c.picker && typeof c.picker === "object" && c.picker.kind && c.picker.kind !== "NONE") {
            subPicker = c.picker.filter ? { ...c.picker, filter: normReqGroup(c.picker.filter) } : { ...c.picker };
          }
          const subReqs = normReqGroup(c.requirements);
          return {
            id: String(c.id || `sub-${ci + 1}`).slice(0, 32),
            label: String(c.label || `Step ${ci + 1}`)
              .trim()
              .slice(0, 32),
            tooltip: c.tooltip ? String(c.tooltip).slice(0, 120) : undefined,
            disabledTooltip: c.disabledTooltip ? String(c.disabledTooltip).slice(0, 120) : undefined,
            requirements: subReqs?.items?.length > 0 ? subReqs : undefined,
            picker: subPicker,
            continueLoop: Boolean(c.continueLoop),
            resolution:
              c.resolution && typeof c.resolution === "object"
                ? c.resolution
                : c.branch && typeof c.branch === "object"
                  ? c.branch
                  : { leaveWithoutBattle: true },
          };
        });
      if (choices.length > 0) {
        return {
          kind: "SUB_CHOICE",
          prompt: String(raw.prompt || "What will you do next?").slice(0, 80),
          maxDepth: Math.max(1, Math.min(5, Math.round(Number(raw.maxDepth ?? 3)))),
          choices,
        };
      }
      return { kind: "DIRECT", branch: { leaveWithoutBattle: true } };
    }
    const branch =
      raw.branch && typeof raw.branch === "object"
        ? raw.branch
        : {
            dialogue: raw.dialogue,
            effects: raw.effects,
            battle: raw.battle,
            rewards: raw.rewards,
            leaveWithoutBattle: raw.leaveWithoutBattle,
          };
    return { kind: "DIRECT", branch };
  };

  enc.options = (Array.isArray(enc.options) ? enc.options : []).slice(0, 4).map((opt, idx) => {
    const out = { ...opt };
    out.id = String(out.id || `opt-${idx + 1}`)
      .trim()
      .slice(0, 32);
    out.label = String(out.label || `Option ${idx + 1}`)
      .trim()
      .slice(0, 40);
    const rawMode = String(out.mode || "DEFAULT");
    out.mode = ENC_OPTION_MODES.has(rawMode) ? rawMode : "DEFAULT";
    const rawTm = String(out.tooltipMode || "AUTO");
    out.tooltipMode = ENC_TOOLTIP_MODES.has(rawTm) ? rawTm : "AUTO";
    out.primaryRequirements = normReqGroup(out.primaryRequirements);
    out.specialRequirements = normReqGroup(out.specialRequirements);
    out.outcome = normOutcome(out.outcome);
    if (out.specialOutcome) {
      out.specialOutcome = normOutcome(out.specialOutcome);
    }
    if (!out.picker || typeof out.picker !== "object") {
      out.picker = { kind: "NONE" };
    } else if (out.picker.filter) {
      out.picker = { ...out.picker, filter: normReqGroup(out.picker.filter) };
    }
    if (
      out.secondaryPicker
      && typeof out.secondaryPicker === "object"
      && out.secondaryPicker.kind
      && out.secondaryPicker.kind !== "NONE"
    ) {
      out.secondaryPicker = out.secondaryPicker.filter
        ? { ...out.secondaryPicker, filter: normReqGroup(out.secondaryPicker.filter) }
        : { ...out.secondaryPicker };
    } else {
      out.secondaryPicker = undefined;
    }
    return out;
  });

  walkEncounterBranches(enc, branch => {
    if (branch.dialogue !== undefined) {
      branch.dialogue = normDialogue(branch.dialogue);
    }
    branch.effects = normEffects(branch.effects);
    if (branch.battle && typeof branch.battle === "object") {
      const b = branch.battle;
      if (!["WILD_SINGLE", "WILD_DOUBLE", "BOSS", "TRAINER", "CUSTOM_TRAINER"].includes(b.kind)) {
        b.kind = "BOSS";
      }
      if (b.twists?.mirrorPlayerParty && b.kind === "CUSTOM_TRAINER" && !b.customTrainerKey) {
        b.kind = "BOSS";
        if (!Array.isArray(b.enemies)) {
          b.enemies = [];
        }
      }
      if (Array.isArray(b.enemies)) {
        b.enemies = b.enemies.slice(0, 6).map(normEnemy);
      }
      if (b.twists && typeof b.twists === "object") {
        if (b.twists.weather !== undefined) {
          b.twists.weather = resolveNum(b.twists.weather, weatherByName, undefined);
        }
        if (b.twists.terrain !== undefined) {
          b.twists.terrain = resolveNum(b.twists.terrain, terrainByName, undefined);
        }
        if (Array.isArray(b.twists.rentalParty)) {
          b.twists.rentalParty = b.twists.rentalParty.slice(0, 6).map(normEnemy);
        }
        if (Array.isArray(b.twists.battleAuras)) {
          b.twists.battleAuras = b.twists.battleAuras
            .filter(a => a && typeof a === "object" && Array.isArray(a.rules) && a.rules.length > 0)
            .slice(0, 6)
            .map((a, ai) => {
              const synth = { blueprint: { composition: a.rules } };
              normalizeCompositionParams(synth);
              return {
                name: String(a.name || `Battle Rule ${ai + 1}`)
                  .trim()
                  .slice(0, 48),
                description: a.description ? String(a.description).trim().slice(0, 160) : undefined,
                target: ["player-side", "enemy-side", "field"].includes(a.target) ? a.target : "field",
                duration: ["1-turn", "2-turns", "3-turns", "4-turns", "5-turns", "rest-of-battle"].includes(a.duration)
                  ? a.duration
                  : "rest-of-battle",
                rules: synth.blueprint.composition,
              };
            });
        }
        if (b.twists.playerStart?.status !== undefined) {
          b.twists.playerStart.status = resolveNum(b.twists.playerStart.status, statusByName, undefined);
        }
      }
      if (Array.isArray(b.gauntlet)) {
        b.gauntlet = b.gauntlet
          .filter(gw => gw && typeof gw === "object")
          .slice(0, 3)
          .map((gw, gi) => {
            const outGw = { ...gw };
            if (outGw.label) {
              outGw.label = String(outGw.label).trim().slice(0, 48);
            }
            if (outGw.introDialogue !== undefined) {
              outGw.introDialogue = normDialogue(outGw.introDialogue);
            }
            if (outGw.healBetweenRoundsPercent !== undefined) {
              outGw.healBetweenRoundsPercent = Math.max(
                0,
                Math.min(100, Math.round(Number(outGw.healBetweenRoundsPercent) || 0)),
              );
            }
            if (Array.isArray(outGw.enemies)) {
              outGw.enemies = outGw.enemies.slice(0, 6).map(normEnemy);
            }
            if (outGw.weather !== undefined) {
              outGw.weather = resolveNum(outGw.weather, weatherByName, undefined);
            }
            if (outGw.terrain !== undefined) {
              outGw.terrain = resolveNum(outGw.terrain, terrainByName, undefined);
            }
            if (Array.isArray(outGw.battleAuras)) {
              outGw.battleAuras = outGw.battleAuras
                .filter(a => a && typeof a === "object" && Array.isArray(a.rules) && a.rules.length > 0)
                .slice(0, 4)
                .map((a, ai) => {
                  const synth = { blueprint: { composition: a.rules } };
                  normalizeCompositionParams(synth);
                  return {
                    name: String(a.name || `Round ${gi + 2} Rule ${ai + 1}`)
                      .trim()
                      .slice(0, 48),
                    description: a.description ? String(a.description).trim().slice(0, 160) : undefined,
                    target: ["player-side", "enemy-side", "field"].includes(a.target) ? a.target : "enemy-side",
                    duration: ["1-turn", "2-turns", "3-turns", "4-turns", "5-turns", "rest-of-battle"].includes(
                      a.duration,
                    )
                      ? a.duration
                      : "rest-of-battle",
                    rules: synth.blueprint.composition,
                  };
                });
            }
            return outGw;
          });
        if (b.gauntlet.length === 0) {
          b.gauntlet = undefined;
        }
      }
      for (const rk of ["onWinKO", "onWinCatch", "onLossOrFlee"]) {
        if (b[rk] && typeof b[rk] === "object") {
          if (b[rk].dialogue !== undefined) {
            b[rk].dialogue = normDialogue(b[rk].dialogue);
          }
          b[rk].effects = normEffects(b[rk].effects);
        }
      }
    }
  });

  return result;
}

function validateGeneratedEncounter(result, battleAssets) {
  const enc = result?.encounter;
  const errors = [];
  if (!enc || typeof enc !== "object") {
    throw new Error("Missing encounter blueprint");
  }
  if (!enc.title || enc.title.length < 2) {
    errors.push("encounter.title is required");
  }
  if (!enc.description || enc.description.length < 6) {
    errors.push("encounter.description is required");
  }
  if (!Array.isArray(enc.options) || enc.options.length < 2 || enc.options.length > 4) {
    errors.push("encounter.options must contain 2..4 choices");
  }

  const declaredVars = new Set((enc.variables || []).map(v => v.name));
  const checkTokens = (text, path, hasPickerKind, hasSecPickerKind = null) => {
    if (typeof text !== "string") {
      return;
    }
    for (const m of text.matchAll(/\{\{([a-zA-Z0-9_.-]+)\}\}/g)) {
      const tok = m[1];
      if (tok.startsWith("flag_")) {
        continue;
      }
      if (tok === "chosenMon" && hasPickerKind !== "PICK_PARTY_MON") {
        errors.push(`${path}: {{chosenMon}} requires option or sub-choice picker.kind="PICK_PARTY_MON"`);
        continue;
      }
      if (tok === "chosenMon2" && hasSecPickerKind !== "PICK_PARTY_MON") {
        errors.push(`${path}: {{chosenMon2}} requires option secondaryPicker.kind="PICK_PARTY_MON"`);
        continue;
      }
      if (tok === "chosenItem" && hasPickerKind !== "PICK_HELD_ITEM") {
        errors.push(`${path}: {{chosenItem}} requires option picker.kind="PICK_HELD_ITEM"`);
        continue;
      }
      if (tok === "chosenMove" && hasPickerKind !== "PICK_MOVE") {
        errors.push(`${path}: {{chosenMove}} requires option picker.kind="PICK_MOVE"`);
        continue;
      }
      if (!ENC_BUILTIN_TOKENS.has(tok) && !declaredVars.has(tok)) {
        errors.push(`${path}: unknown dialogue token {{${tok}}} (not declared in variables[])`);
      }
    }
  };

  checkTokens(enc.description, "description", null);
  checkTokens(enc.query, "query", null);
  (enc.introDialogue || []).forEach((b, i) => checkTokens(b.text, `introDialogue[${i}]`, null));

  // Gate 2: Soft-lock check (at least 1 option unconditionally selectable)
  let guaranteedReachable = 0;
  for (const opt of enc.options || []) {
    const hasPrimaryReq = Array.isArray(opt.primaryRequirements?.items) && opt.primaryRequirements.items.length > 0;
    const isDisabledMode = opt.mode === "DISABLED_OR_DEFAULT" || opt.mode === "DISABLED_OR_SPECIAL";
    const needsMoney = opt.picker?.kind === "PAY_MONEY" || opt.secondaryPicker?.kind === "PAY_MONEY";
    const needsItem = opt.picker?.kind === "PICK_HELD_ITEM" || opt.secondaryPicker?.kind === "PICK_HELD_ITEM";
    if (!hasPrimaryReq && !isDisabledMode && !needsMoney && !needsItem) {
      guaranteedReachable++;
    }
  }
  if (guaranteedReachable === 0) {
    errors.push(
      "Soft-lock risk: every option has blocking requirements or a money/item picker. Include at least 1 unconditioned fallback option (e.g. Leave / Decline).",
    );
  }

  // Gates 3, 4, 5: Dataflow, Battle integrity, and Cross-Studio V2 Aura validation
  walkEncounterBranches(enc, (branch, path, opt, subChoice) => {
    const pKind =
      subChoice?.picker?.kind && subChoice.picker.kind !== "NONE" ? subChoice.picker.kind : opt?.picker?.kind || "NONE";
    const secKind = opt?.secondaryPicker?.kind || "NONE";
    (branch.dialogue || []).forEach((b, i) => checkTokens(b.text, `${path}.dialogue[${i}]`, pKind, secKind));
    for (const [fi, fx] of (branch.effects || []).entries()) {
      if (fx.varRef && !declaredVars.has(fx.varRef)) {
        errors.push(`${path}.effects[${fi}]: unknown varRef "${fx.varRef}"`);
      }
      if (fx.itemVarRef && !declaredVars.has(fx.itemVarRef)) {
        errors.push(`${path}.effects[${fi}]: unknown itemVarRef "${fx.itemVarRef}"`);
      }
      if (fx.moveVarRef && !declaredVars.has(fx.moveVarRef)) {
        errors.push(`${path}.effects[${fi}]: unknown moveVarRef "${fx.moveVarRef}"`);
      }
      if (fx.target === "PICKED" && pKind !== "PICK_PARTY_MON") {
        errors.push(`${path}.effects[${fi}]: target="PICKED" requires picker.kind="PICK_PARTY_MON"`);
      }
      if (fx.kind === "applyRunAura") {
        if (!Array.isArray(fx.rules) || fx.rules.length === 0) {
          errors.push(`${path}.effects[${fi}]: applyRunAura requires at least 1 V2 rule`);
        } else {
          errors.push(...battleAssets.validate(fx.rules, `${path}.effects[${fi}].rules`));
        }
      }
    }
    if (branch.battle) {
      const b = branch.battle;
      if (
        (b.kind === "WILD_SINGLE" || b.kind === "WILD_DOUBLE" || b.kind === "BOSS")
        && !b.twists?.mirrorPlayerParty
        && (!Array.isArray(b.enemies) || b.enemies.length === 0)
      ) {
        errors.push(`${path}.battle: Wild/Boss fight requires enemies[] or twists.mirrorPlayerParty`);
      }
      for (const [ai, aura] of (b.twists?.battleAuras || []).entries()) {
        if (!Array.isArray(aura.rules) || aura.rules.length === 0) {
          errors.push(`${path}.battle.twists.battleAuras[${ai}]: requires at least 1 V2 rule`);
        } else {
          errors.push(...battleAssets.validate(aura.rules, `${path}.battle.twists.battleAuras[${ai}].rules`));
        }
      }
      for (const [gi, gw] of (b.gauntlet || []).entries()) {
        if (!gw.customTrainerKey && (!Array.isArray(gw.enemies) || gw.enemies.length === 0)) {
          errors.push(`${path}.battle.gauntlet[${gi}]: requires at least 1 enemy or customTrainerKey`);
        }
        for (const [ai, aura] of (gw.battleAuras || []).entries()) {
          if (!Array.isArray(aura.rules) || aura.rules.length === 0) {
            errors.push(`${path}.battle.gauntlet[${gi}].battleAuras[${ai}]: requires at least 1 V2 rule`);
          } else {
            errors.push(
              ...battleAssets.validate(aura.rules, `${path}.battle.gauntlet[${gi}].battleAuras[${ai}].rules`),
            );
          }
        }
      }
      for (const rk of ["onWinKO", "onWinCatch", "onLossOrFlee"]) {
        const res = b[rk];
        if (!res) {
          continue;
        }
        (res.dialogue || []).forEach((d, i) =>
          checkTokens(d.text, `${path}.battle.${rk}.dialogue[${i}]`, pKind, secKind),
        );
        for (const [fi, fx] of (res.effects || []).entries()) {
          if (fx.kind === "applyRunAura" && Array.isArray(fx.rules)) {
            errors.push(...battleAssets.validate(fx.rules, `${path}.battle.${rk}.effects[${fi}].rules`));
          }
        }
      }
    }
  });

  if (errors.length > 0) {
    throw new Error(`Encounter validation failed: ${errors.slice(0, 8).join("; ")}`);
  }
}

async function runGenerateEncounterModel(model, body, encAssets, battleAssets, moveAssets, currentEncounter, emit) {
  const generationTimeout = model === "deepseek-ai/deepseek-v4-flash-0731" ? 32_000 : 75_000;
  const openSchema = {
    type: "object",
    properties: {
      explanation: { type: "string" },
      changeSummary: { type: "array", items: { type: "string" } },
      encounter: { type: "object" },
    },
    required: ["explanation", "encounter"],
  };
  let draft = await requestNimJson(model, body, openSchema, "encounter model", generationTimeout, false);
  const history = [...body.messages];
  const maxRepairs = 2;
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    try {
      normalizeGeneratedEncounter(draft, encAssets, moveAssets, currentEncounter);
      validateGeneratedEncounter(draft, battleAssets);
      return draft;
    } catch (error) {
      if (attempt >= maxRepairs) {
        throw error;
      }
      emit({ type: "status", message: `Refining encounter blueprint (${attempt + 1}/${maxRepairs})` });
      history.push(
        { role: "assistant", content: JSON.stringify(draft) },
        {
          role: "user",
          content: `Your encounter draft failed deterministic validation: ${error.message || String(error)}. Return a corrected complete JSON object {"explanation": ..., "encounter": ...} preserving every requested option, fight gimmick, and cross-studio aura rule. Fix every validation error listed above.`,
        },
      );
      draft = await requestNimJson(
        model,
        { ...body, messages: [...history], temperature: 0 },
        openSchema,
        "encounter repair model",
        55_000,
        false,
      );
    }
  }
}

async function runGenerateEncounter(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The encounter builder AI is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const battleAssets = augmentAssetsWithCustomConditions(await loadVocabularyAssets(), payload.customConditions);
  const itemAssets = await loadItemAssets();
  const moveAssets = await loadMoveAssets();
  const encAssets = await loadEncounterAssets();
  if (!battleAssets || !itemAssets || !moveAssets || !encAssets) {
    throw new Error("Encounter Studio AI assets are not available on the builder server");
  }
  setActiveVocabularyAssets(battleAssets);
  emit({ type: "status", message: "Searching biomes, cast, items, and cross-studio battle rules" });
  const battleVocab = vocabularyContextFor(battleAssets, payload.prompt);
  const systemContent =
    "Return only one valid JSON object with keys explanation and encounter. Do not include markdown or hidden reasoning.";
  const userContent =
    encounterModelPrompt(payload, encAssets, battleVocab, itemAssets, moveAssets)
    + formatCustomConditionsSection(payload.customConditions);
  console.log(
    JSON.stringify({
      event: "encounter-model-input",
      inputCharacters: systemContent.length + userContent.length,
      hasCurrentEncounter: Boolean(payload.currentEncounter),
    }),
  );
  const body = {
    messages: [
      { role: "system", content: systemContent },
      { role: "user", content: userContent },
    ],
    temperature: 0.25,
    max_tokens: 5500,
    stream: false,
  };
  let lastError = new Error("The encounter builder could not complete the request");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      return await runGenerateEncounterModel(
        model,
        body,
        encAssets,
        battleAssets,
        moveAssets,
        payload.currentEncounter,
        emit,
      );
    } catch (error) {
      console.error(
        JSON.stringify({ event: "encounter-model-failed", model, message: error.message || String(error) }),
      );
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateEncounter(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateEncounterPayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Directing Mystery Encounter narrative, choices & fight rules" });
    const result = await runGenerateEncounter(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

// =============================================================================
// Condition Studio AI Forger (/generate-condition) — Multi-turn Mechanics + VFX
// =============================================================================

const COND_TYPES = new Set([
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
  "FAIRY",
  "STELLAR",
]);
const COND_STATS = new Set(["ATK", "DEF", "SPATK", "SPDEF", "SPD"]);
const COND_AMBIENT_SPRITES = new Set([
  "none",
  "ash",
  "bubble",
  "cloud",
  "fog_diagonal",
  "fog_horizontal",
  "rain",
  "sandstorm",
  "snow0",
  "snow1",
]);
const COND_COMMON_ANIMS = new Set([
  "SUNNY",
  "RAIN",
  "SANDSTORM",
  "HAIL",
  "SNOW",
  "WIND",
  "HEAVY_RAIN",
  "HARSH_SUN",
  "STRONG_WINDS",
  "FOG",
  "MISTY_TERRAIN",
  "ELECTRIC_TERRAIN",
  "GRASSY_TERRAIN",
  "PSYCHIC_TERRAIN",
  "POISON",
  "TOXIC",
  "PARALYSIS",
  "SLEEP",
  "FROZEN",
  "BURN",
  "CONFUSION",
  "ATTRACT",
  "CURSE",
  "CURSE_NO_GHOST",
  "LEECH_SEED",
  "SALT_CURE",
  "POWDER",
  "FIRE_SPIN",
  "WHIRLPOOL",
  "SAND_TOMB",
  "MAGMA_STORM",
  "INFESTATION",
  "PROTECT",
  "HEALTH_UP",
]);
const COND_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function validateGenerateConditionPayload(payload) {
  if (!payload || typeof payload !== "object") {
    const err = new Error("Request body must be a JSON object");
    err.status = 400;
    throw err;
  }
  const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
  if (prompt.length < 3 || prompt.length > 3500) {
    const err = new Error("Prompt must be 3 to 3500 characters");
    err.status = 400;
    throw err;
  }
  const kind = ["weather", "terrain", "status", "hazard"].includes(payload.kind) ? payload.kind : undefined;
  const conversationHistory = Array.isArray(payload.conversationHistory)
    ? payload.conversationHistory
        .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-10)
        .map(m => ({ role: m.role, content: m.content.slice(0, 4000) }))
    : [];
  const moveIndex = Array.isArray(payload.moveIndex) ? payload.moveIndex.slice(0, 1400) : [];
  return {
    prompt,
    kind,
    currentCondition:
      payload.currentCondition && typeof payload.currentCondition === "object" ? payload.currentCondition : null,
    customConditions: normalizeCustomConditionsInput(payload.customConditions),
    conversationHistory,
    moveIndex,
    requestId: typeof payload.requestId === "string" ? payload.requestId : randomUUID(),
  };
}

function slugifyCondition(text, fallback = "custom-condition") {
  const s = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  return s.length >= 2 ? s : fallback;
}

function canonicalConditionKey(kind, slug, statusMode) {
  const core =
    slug
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 34) || "CUSTOM";
  if (kind === "status" && statusMode === "volatile") {
    return core.startsWith("ER_CUSTOM_STATUS_") ? core : `ER_CUSTOM_STATUS_${core}`;
  }
  if (kind === "hazard") {
    return core.startsWith("ER_CUSTOM_ARENA_") ? core : `ER_CUSTOM_ARENA_${core}`;
  }
  return core;
}

function clampNum(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(lo, Math.min(hi, n));
}

function cleanHex(v, fallback) {
  return typeof v === "string" && COND_HEX_RE.test(v.trim()) ? v.trim().toLowerCase() : fallback;
}

function cleanTypeList(arr) {
  if (!Array.isArray(arr)) {
    return;
  }
  const out = [
    ...new Set(
      arr
        .map(x =>
          String(x || "")
            .trim()
            .toUpperCase(),
        )
        .filter(t => COND_TYPES.has(t)),
    ),
  ];
  return out.length > 0 ? out : undefined;
}

function cleanTypeMults(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return;
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const tk = String(k).trim().toUpperCase();
    const num = Number(v);
    if (COND_TYPES.has(tk) && Number.isFinite(num) && num >= 0.1 && num <= 4) {
      out[tk] = Math.round(num * 100) / 100;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function nextFreeConditionId(kind, existingList, preferredId) {
  const used = new Set(
    existingList
      .filter(c => c.kind === kind && (kind !== "status" || c.status?.mode !== "volatile"))
      .map(c => Number(c.id))
      .filter(Number.isInteger),
  );
  if (Number.isInteger(preferredId) && preferredId >= 100 && preferredId <= 999 && !used.has(preferredId)) {
    return preferredId;
  }
  for (let id = 100; id <= 999; id++) {
    if (!used.has(id)) {
      return id;
    }
  }
  return 100;
}

function normalizeAndValidateConditionDraft(rawDraft, payload, battleAssets) {
  if (!rawDraft || typeof rawDraft !== "object") {
    throw new Error("Condition response must be a JSON object");
  }
  const src = rawDraft.condition && typeof rawDraft.condition === "object" ? rawDraft.condition : rawDraft;
  const prev = payload.currentCondition;

  const kind = ["weather", "terrain", "status", "hazard"].includes(src.kind)
    ? src.kind
    : payload.kind || prev?.kind || "weather";

  const name = String(src.name || prev?.name || "Custom Condition")
    .trim()
    .slice(0, 40);
  const description = String(src.description || prev?.description || "A custom battle condition.")
    .trim()
    .slice(0, 260);
  const slug = prev?.slug && !payload.isNew ? prev.slug : slugifyCondition(src.slug || name);

  const out = {
    version: 1,
    slug,
    enumKey: "",
    kind,
    name,
    description,
    enabled: src.enabled !== false,
    vfx: {},
  };

  if (kind === "weather") {
    out.enumKey = prev?.kind === "weather" && prev.enumKey ? prev.enumKey : canonicalConditionKey("weather", slug);
    out.id = nextFreeConditionId("weather", payload.customConditions, prev?.kind === "weather" ? prev.id : src.id);
    const w = src.weather && typeof src.weather === "object" ? src.weather : {};
    const cfg = {
      defaultTurns: Math.round(clampNum(w.defaultTurns, 0, 15, 5)),
    };
    if (w.immutable === true) {
      cfg.immutable = true;
    }
    const tm = cleanTypeMults(w.typeMultipliers);
    if (tm) {
      cfg.typeMultipliers = tm;
    }
    const bm = cleanTypeList(w.blockedMoveTypes);
    if (bm) {
      cfg.blockedMoveTypes = bm;
    }
    if (
      typeof w.endTurnDamageFraction === "number"
      && Number.isFinite(w.endTurnDamageFraction)
      && w.endTurnDamageFraction !== 0
    ) {
      cfg.endTurnDamageFraction = Math.round(clampNum(w.endTurnDamageFraction, -0.5, 0.5, 0) * 10000) / 10000;
    }
    const im = cleanTypeList(w.damageImmuneTypes);
    if (im) {
      cfg.damageImmuneTypes = im;
    }
    const wb = String(w.weatherBallType || "")
      .trim()
      .toUpperCase();
    if (COND_TYPES.has(wb)) {
      cfg.weatherBallType = wb;
    }
    if (w.messages && typeof w.messages === "object") {
      const m = {};
      for (const mk of ["start", "lapse", "clear", "damage", "block"]) {
        if (typeof w.messages[mk] === "string" && w.messages[mk].trim()) {
          m[mk] = w.messages[mk].trim().slice(0, 140);
        }
      }
      if (Object.keys(m).length > 0) {
        cfg.messages = m;
      }
    }
    out.weather = cfg;
  } else if (kind === "terrain") {
    out.enumKey = prev?.kind === "terrain" && prev.enumKey ? prev.enumKey : canonicalConditionKey("terrain", slug);
    out.id = nextFreeConditionId("terrain", payload.customConditions, prev?.kind === "terrain" ? prev.id : src.id);
    const t = src.terrain && typeof src.terrain === "object" ? src.terrain : {};
    const cfg = {
      defaultTurns: Math.round(clampNum(t.defaultTurns, 0, 15, 5)),
      groundedOnly: t.groundedOnly !== false,
    };
    const tm = cleanTypeMults(t.typeMultipliers);
    if (tm) {
      cfg.typeMultipliers = tm;
    }
    if (t.blocksPriorityMoves === true) {
      cfg.blocksPriorityMoves = true;
    }
    if (Array.isArray(t.immuneStatuses) && t.immuneStatuses.length > 0) {
      cfg.immuneStatuses = [
        ...new Set(t.immuneStatuses.map(s => String(s).trim().toUpperCase()).filter(Boolean)),
      ].slice(0, 12);
    }
    if (
      typeof t.endTurnDamageFraction === "number"
      && Number.isFinite(t.endTurnDamageFraction)
      && t.endTurnDamageFraction !== 0
    ) {
      cfg.endTurnDamageFraction = Math.round(clampNum(t.endTurnDamageFraction, -0.5, 0.5, 0) * 10000) / 10000;
    }
    const im = cleanTypeList(t.damageImmuneTypes);
    if (im) {
      cfg.damageImmuneTypes = im;
    }
    const tp = String(t.terrainPulseType || "")
      .trim()
      .toUpperCase();
    if (COND_TYPES.has(tp)) {
      cfg.terrainPulseType = tp;
    }
    if (t.messages && typeof t.messages === "object") {
      const m = {};
      for (const mk of ["start", "clear", "damage", "heal", "block"]) {
        if (typeof t.messages[mk] === "string" && t.messages[mk].trim()) {
          m[mk] = t.messages[mk].trim().slice(0, 140);
        }
      }
      if (Object.keys(m).length > 0) {
        cfg.messages = m;
      }
    }
    out.terrain = cfg;
  } else if (kind === "status") {
    const s = src.status && typeof src.status === "object" ? src.status : {};
    const mode = s.mode === "volatile" ? "volatile" : "primary";
    out.enumKey =
      prev?.kind === "status" && prev.status?.mode === mode && prev.enumKey
        ? prev.enumKey
        : canonicalConditionKey("status", slug, mode);
    if (mode === "primary") {
      out.id = nextFreeConditionId("status", payload.customConditions, prev?.kind === "status" ? prev.id : src.id);
    }
    const cfg = { mode };
    const im = cleanTypeList(s.immuneTypes);
    if (im) {
      cfg.immuneTypes = im;
    }
    if (s.defaultTurns !== undefined) {
      cfg.defaultTurns = Math.round(clampNum(s.defaultTurns, 0, 15, 0));
    }
    if (mode === "volatile" && s.persistsOnSwitch === true) {
      cfg.persistsOnSwitch = true;
    }
    if (mode === "volatile") {
      cfg.maxStacks = Math.round(clampNum(s.maxStacks, 1, 5, 1));
    }
    if (
      typeof s.endTurnDamageFraction === "number"
      && Number.isFinite(s.endTurnDamageFraction)
      && s.endTurnDamageFraction !== 0
    ) {
      cfg.endTurnDamageFraction = Math.round(clampNum(s.endTurnDamageFraction, -0.5, 0.5, 0) * 10000) / 10000;
    }
    if (s.escalatingDamage === true) {
      cfg.escalatingDamage = true;
    }
    if (typeof s.skipTurnChancePct === "number" && s.skipTurnChancePct > 0) {
      cfg.skipTurnChancePct = Math.round(clampNum(s.skipTurnChancePct, 0, 100, 0));
    }
    if (typeof s.cureOnRollChancePct === "number" && s.cureOnRollChancePct > 0) {
      cfg.cureOnRollChancePct = Math.round(clampNum(s.cureOnRollChancePct, 0, 100, 0));
    }
    const curedBy = cleanTypeList(s.curedByMoveTypes);
    if (curedBy) {
      cfg.curedByMoveTypes = curedBy;
    }
    if (s.statMultipliers && typeof s.statMultipliers === "object") {
      const sm = {};
      for (const [k, v] of Object.entries(s.statMultipliers)) {
        const sk = String(k).trim().toUpperCase();
        const num = Number(v);
        if (COND_STATS.has(sk) && Number.isFinite(num) && num >= 0.1 && num <= 4) {
          sm[sk] = Math.round(num * 100) / 100;
        }
      }
      if (Object.keys(sm).length > 0) {
        cfg.statMultipliers = sm;
      }
    }
    if (s.negatesStatStages === true) {
      cfg.negatesStatStages = true;
    }
    if (mode === "primary" && s.catchRateMultiplier !== undefined) {
      cfg.catchRateMultiplier = Math.round(clampNum(s.catchRateMultiplier, 0.5, 4, 1.5) * 100) / 100;
    }
    if (s.messages && typeof s.messages === "object") {
      const m = {};
      for (const mk of ["obtain", "tick", "skip", "cure"]) {
        if (typeof s.messages[mk] === "string" && s.messages[mk].trim()) {
          m[mk] = s.messages[mk].trim().slice(0, 140);
        }
      }
      if (Object.keys(m).length > 0) {
        cfg.messages = m;
      }
    }
    out.status = cfg;
  } else {
    out.enumKey = prev?.kind === "hazard" && prev.enumKey ? prev.enumKey : canonicalConditionKey("hazard", slug);
    const h = src.hazard && typeof src.hazard === "object" ? src.hazard : {};
    const scope = ["entry-hazard", "side-screen", "field-room"].includes(h.scope) ? h.scope : "entry-hazard";
    const cfg = { scope };
    if (scope === "entry-hazard") {
      cfg.maxLayers = Math.round(clampNum(h.maxLayers, 1, 3, 1));
      cfg.groundedOnly = h.groundedOnly !== false;
      cfg.clearableByRapidSpin = h.clearableByRapidSpin !== false;
      cfg.clearableByDefog = h.clearableByDefog !== false;
      if (Array.isArray(h.switchInDamageFractions) && h.switchInDamageFractions.length > 0) {
        cfg.switchInDamageFractions = h.switchInDamageFractions
          .slice(0, 3)
          .map(f => Math.round(clampNum(f, 0, 0.5, 0.125) * 10000) / 10000);
      }
      const dt = String(h.switchInDamageType || "")
        .trim()
        .toUpperCase();
      if (COND_TYPES.has(dt)) {
        cfg.switchInDamageType = dt;
      }
      if (typeof h.switchInStatus === "string" && h.switchInStatus.trim()) {
        cfg.switchInStatus = h.switchInStatus.trim().toUpperCase();
      }
      const abs = cleanTypeList(h.absorbedByTypes);
      if (abs) {
        cfg.absorbedByTypes = abs;
      }
      if (h.switchInStatChanges && typeof h.switchInStatChanges === "object") {
        const sc = {};
        for (const [k, v] of Object.entries(h.switchInStatChanges)) {
          const sk = String(k).trim().toUpperCase();
          const num = Math.round(Number(v));
          if (COND_STATS.has(sk) && Number.isInteger(num) && num >= -6 && num <= 6 && num !== 0) {
            sc[sk] = num;
          }
        }
        if (Object.keys(sc).length > 0) {
          cfg.switchInStatChanges = sc;
        }
      }
    } else {
      cfg.defaultTurns = Math.round(clampNum(h.defaultTurns, 0, 15, 5));
      if (scope === "side-screen") {
        cfg.clearableByDefog = h.clearableByDefog !== false;
      }
      if (scope === "field-room" && h.toggleOnReuse === true) {
        cfg.toggleOnReuse = true;
      }
      if (
        typeof h.incomingPhysicalMult === "number"
        && Number.isFinite(h.incomingPhysicalMult)
        && h.incomingPhysicalMult !== 1
      ) {
        cfg.incomingPhysicalMult = Math.round(clampNum(h.incomingPhysicalMult, 0.25, 4, 1) * 100) / 100;
      }
      if (
        typeof h.incomingSpecialMult === "number"
        && Number.isFinite(h.incomingSpecialMult)
        && h.incomingSpecialMult !== 1
      ) {
        cfg.incomingSpecialMult = Math.round(clampNum(h.incomingSpecialMult, 0.25, 4, 1) * 100) / 100;
      }
      if (typeof h.speedMult === "number" && Number.isFinite(h.speedMult) && h.speedMult !== 1) {
        cfg.speedMult = Math.round(clampNum(h.speedMult, 0.25, 4, 1) * 100) / 100;
      }
    }
    if (h.messages && typeof h.messages === "object") {
      const m = {};
      for (const mk of ["start", "overlap", "trigger", "end"]) {
        if (typeof h.messages[mk] === "string" && h.messages[mk].trim()) {
          m[mk] = h.messages[mk].trim().slice(0, 140);
        }
      }
      if (Object.keys(m).length > 0) {
        cfg.messages = m;
      }
    }
    out.hazard = cfg;
  }

  // VFX normalization (preserve user-uploaded custom URLs from currentCondition if present!)
  const rv = src.vfx && typeof src.vfx === "object" ? src.vfx : {};
  const vfx = {};
  const animKind = ["common", "move", "none"].includes(rv.animSourceKind) ? rv.animSourceKind : "common";
  vfx.animSourceKind = animKind;
  if (animKind === "move" && Number.isInteger(Number(rv.animSourceMoveId)) && Number(rv.animSourceMoveId) > 0) {
    vfx.animSourceMoveId = Number(rv.animSourceMoveId);
  } else {
    const ca = String(rv.commonAnim || "")
      .trim()
      .toUpperCase();
    vfx.commonAnim = COND_COMMON_ANIMS.has(ca)
      ? ca
      : kind === "weather"
        ? "FOG"
        : kind === "terrain"
          ? "PSYCHIC_TERRAIN"
          : kind === "status"
            ? "CURSE"
            : "PROTECT";
    if (vfx.animSourceKind === "move") {
      vfx.animSourceKind = "common";
    }
  }
  if (rv.animRecolor && typeof rv.animRecolor === "object") {
    const ar = {};
    const t = cleanHex(rv.animRecolor.tint, null);
    if (t) {
      ar.tint = t;
    }
    if (typeof rv.animRecolor.hue === "number") {
      ar.hue = Math.round(clampNum(rv.animRecolor.hue, -180, 180, 0));
    }
    if (typeof rv.animRecolor.saturate === "number") {
      ar.saturate = Math.round(clampNum(rv.animRecolor.saturate, 0, 3, 1) * 100) / 100;
    }
    if (typeof rv.animRecolor.brightness === "number") {
      ar.brightness = Math.round(clampNum(rv.animRecolor.brightness, 0.3, 2.5, 1) * 100) / 100;
    }
    if (typeof rv.animRecolor.scale === "number") {
      ar.scale = Math.round(clampNum(rv.animRecolor.scale, 0.4, 2.5, 1) * 100) / 100;
    }
    if (typeof rv.animRecolor.speed === "number") {
      ar.speed = Math.round(clampNum(rv.animRecolor.speed, 0.4, 2.5, 1) * 100) / 100;
    }
    if (rv.animRecolor.additive === true) {
      ar.additive = true;
    }
    if (rv.animRecolor.invert === true) {
      ar.invert = true;
    }
    if (Object.keys(ar).length > 0) {
      vfx.animRecolor = ar;
    }
  }
  if (prev?.vfx?.ambientSprite === "custom" && prev.vfx.customAmbientUrl && !rv.ambientSprite) {
    vfx.ambientSprite = "custom";
    vfx.customAmbientUrl = prev.vfx.customAmbientUrl;
  } else {
    const amb = String(rv.ambientSprite || (kind === "weather" ? "fog_horizontal" : "none"));
    vfx.ambientSprite = COND_AMBIENT_SPRITES.has(amb) ? amb : "none";
  }
  if (vfx.ambientSprite !== "none") {
    vfx.ambientTint = cleanHex(rv.ambientTint, "#ffffff");
    vfx.ambientAlpha = Math.round(clampNum(rv.ambientAlpha, 0.05, 1, 0.45) * 100) / 100;
    vfx.ambientScrollX = Math.round(clampNum(rv.ambientScrollX, -6, 6, 0.4) * 100) / 100;
    vfx.ambientScrollY = Math.round(clampNum(rv.ambientScrollY, -6, 6, 0.15) * 100) / 100;
    vfx.ambientScale = Math.round(clampNum(rv.ambientScale, 0.25, 4, 1) * 100) / 100;
    if (rv.ambientAdditive === true) {
      vfx.ambientAdditive = true;
    }
  }
  const washCol = cleanHex(rv.screenWashColor, null);
  if (washCol && Number(rv.screenWashAlpha) > 0) {
    vfx.screenWashColor = washCol;
    vfx.screenWashAlpha = Math.round(clampNum(rv.screenWashAlpha, 0, 0.65, 0.16) * 100) / 100;
  }
  if (kind === "terrain") {
    vfx.groundColor = cleanHex(rv.groundColor, "#78c850");
  }
  if (kind === "status" || kind === "hazard" || rv.badgeLabel) {
    vfx.badgeLabel = String(rv.badgeLabel || name.replace(/[^A-Za-z0-9]/g, "").slice(0, 5) || "COND")
      .trim()
      .toUpperCase()
      .slice(0, 7);
    vfx.badgeColor = cleanHex(rv.badgeColor, "#f5f7f6");
    vfx.badgeBgColor = cleanHex(rv.badgeBgColor, "#3c265a");
  }
  if (prev?.vfx?.customBadgeUrl) {
    vfx.customBadgeUrl = prev.vfx.customBadgeUrl;
  }
  const spTint = cleanHex(rv.spriteTint, null);
  if (spTint && Number(rv.spriteTintAlpha) > 0) {
    vfx.spriteTint = spTint;
    vfx.spriteTintAlpha = Math.round(clampNum(rv.spriteTintAlpha, 0, 0.6, 0.25) * 100) / 100;
  }
  out.vfx = vfx;

  // V2 Composition rules (optional — validated deterministically against battleAssets augmented with THIS condition!)
  if (Array.isArray(src.composition) && src.composition.length > 0) {
    const cleanRules = src.composition.slice(0, 12).map((r, idx) => {
      const whenObj =
        typeof r.when === "string"
          ? { block: r.when.trim() }
          : r.when && typeof r.when === "object"
            ? r.when
            : { block: "event.end-of-turn" };
      const rule = {
        key: typeof r.key === "string" && r.key.trim() ? r.key.trim() : `cond-rule-${idx + 1}`,
        when: whenObj,
        if: Array.isArray(r.if) ? r.if : [],
        do: Array.isArray(r.do) ? r.do : [],
        chance: Math.max(1, Math.min(100, Math.round(Number(r.chance ?? 100) || 100))),
      };
      const wDef = battleAssets.vocabulary.whens.find(w => w.id === rule.when?.block);
      if (wDef && wDef.kind === "calc") {
        rule.chance = 100;
      }
      return rule;
    });
    const augForSelf = augmentAssetsWithCustomConditions(battleAssets, [...payload.customConditions, out]);
    setActiveVocabularyAssets(augForSelf);
    normalizeCompositionParams({ blueprint: { composition: cleanRules } });
    const problems = augForSelf.validate(cleanRules, "composition");
    if (problems.length > 0) {
      throw new Error(`composition validation failed: ${problems.slice(0, 3).join("; ")}`);
    }
    out.composition = cleanRules;
  } else {
    out.composition = [];
  }

  return {
    condition: out,
    summary: String(rawDraft.summary || rawDraft.explanation || `Forged ${out.name} (${out.kind}).`)
      .trim()
      .slice(0, 500),
    warnings: Array.isArray(rawDraft.warnings) ? rawDraft.warnings.map(String).slice(0, 6) : [],
  };
}

function conditionModelPrompt(payload, battleVocab) {
  const moveSample = (payload.moveIndex || [])
    .filter(m => m && m.id && m.name)
    .slice(0, 80)
    .map(m => `${m.id}:${m.name}(${m.type || ""})`)
    .join(", ");

  const lines = [
    "You are the Elite Redux Condition Studio AI Forger. Design or refine a custom battle condition (Weather, Terrain, Primary/Volatile Status, or Entry Hazard / Side Screen / Field Room) with COMPLETE native mechanics, optional V2 composition rules, AND vivid tailored VFX.",
    "",
    `USER REQUEST: ${payload.prompt}`,
    payload.kind
      ? `TARGET FAMILY HINT: ${payload.kind}`
      : `Choose the best family ("weather" | "terrain" | "status" | "hazard") for the request.`,
  ];
  if (payload.currentCondition) {
    lines.push(
      "",
      "CURRENT CONDITION BEING REFINED (preserve its slug, id, enumKey, and unchanged mechanics/VFX unless the user asked to modify them):",
      JSON.stringify(payload.currentCondition),
    );
  }
  lines.push(
    "",
    `OUTPUT STRICT JSON ONLY with top-level keys: { "summary": string, "warnings": string[], "condition": CustomConditionBlueprint }`,
    "",
    "SCHEMA BY KIND:",
    `- Common top-level fields: version: 1, slug (kebab-case), kind ("weather"|"terrain"|"status"|"hazard"), name (<=40 chars), description (<=260 chars), enabled: true, vfx: {...}, composition: CompositionRuleV2[]`,
    `- If kind="weather", set "weather": { defaultTurns (0=perm, 1..15, default 5), immutable?: bool, typeMultipliers?: {FIRE:1.3, WATER:0.5,...}, blockedMoveTypes?: Type[], endTurnDamageFraction?: number (>0 chip e.g. 0.0625 = 1/16, <0 heal), damageImmuneTypes?: Type[], weatherBallType?: Type, messages?: {start, lapse, clear, damage, block} }`,
    `- If kind="terrain", set "terrain": { defaultTurns (0..15, default 5), groundedOnly?: bool (default true), typeMultipliers?: {...}, blocksPriorityMoves?: bool, immuneStatuses?: ["ALL"|"SLEEP"|"BURN"|...], endTurnDamageFraction?: number, damageImmuneTypes?: Type[], terrainPulseType?: Type, messages?: {start, clear, damage, heal, block} }`,
    `- If kind="status", set "status": { mode: "primary"|"volatile", immuneTypes?: Type[], defaultTurns?: 0..15 (0=until cured), persistsOnSwitch?: bool (volatile), maxStacks?: 1..5 (volatile), endTurnDamageFraction?: number, escalatingDamage?: bool, skipTurnChancePct?: 0..100, cureOnRollChancePct?: 0..100, curedByMoveTypes?: Type[], statMultipliers?: {ATK,DEF,SPATK,SPDEF,SPD: 0.1..4}, negatesStatStages?: bool, catchRateMultiplier?: 1..3, messages?: {obtain, tick, skip, cure} }`,
    `- If kind="hazard", set "hazard": { scope: "entry-hazard"|"side-screen"|"field-room", maxLayers?: 1..3, defaultTurns?: 0..15, groundedOnly?: bool, clearableByRapidSpin?: bool, clearableByDefog?: bool, toggleOnReuse?: bool, switchInDamageFractions?: [0.125,0.1667,0.25], switchInDamageType?: Type, switchInStatus?: string (BURN|POISON|TOXIC|PARALYSIS|SLEEP|or custom enumKey), switchInStatChanges?: {SPD:-1,...}, absorbedByTypes?: Type[], incomingPhysicalMult?: 0.25..4, incomingSpecialMult?: 0.25..4, speedMult?: 0.25..4, messages?: {start, overlap, trigger, end} }`,
    "",
    `VFX STUDIO SPEC ("vfx"):`,
    `- animSourceKind: "common" | "move" | "none"`,
    `- commonAnim (if common): one of ${[...COND_COMMON_ANIMS].join(", ")}`,
    "- animSourceMoveId (if move): integer MoveId to borrow & recolor!",
    `- animRecolor?: { tint?: "#rrggbb", hue?: -180..180, saturate?: 0..3, brightness?: 0.3..2.5, scale?: 0.4..2.5, speed?: 0.4..2.5, additive?: bool, invert?: bool }`,
    "- ambientSprite (for weather / atmospheric terrain / field-room): one of none, ash, bubble, cloud, fog_diagonal, fog_horizontal, rain, sandstorm, snow0, snow1",
    `- ambientTint?: "#rrggbb", ambientAlpha?: 0.1..0.85, ambientScrollX?: -6..6, ambientScrollY?: -6..6, ambientScale?: 0.5..3, ambientAdditive?: bool`,
    `- screenWashColor?: "#rrggbb", screenWashAlpha?: 0..0.45`,
    `- groundColor (terrain only): "#rrggbb" floor tint`,
    `- badgeLabel (status/hazard): 2..6 uppercase chars (e.g. "BLIGHT", "SHARD", "VEIL"), badgeColor?: "#rrggbb", badgeBgColor?: "#rrggbb"`,
    `- spriteTint?: "#rrggbb", spriteTintAlpha?: 0..0.45 (optional afflicted mon tint)`,
    "",
    `OPTIONAL V2 COMPOSITION RULES ("composition"):`,
    `Any extra passive/triggered effect not covered by the native fields can be added as V2 CompositionRuleV2 entries in "composition"! Format EVERY rule strictly as { "key": "rule-1", "when": { "block": "<when.id>" }, "if": [{ "block": "<cond.id>", "params": {...} }], "do": [{ "block": "<eff.id>", "params": {...} }], "chance": 100 } (calc triggers MUST have chance: 100).`,
    "Available V2 triggers & blocks relevant to this prompt:",
    JSON.stringify(
      battleVocab.whens
        ? {
            whens: battleVocab.whens.slice(0, 14),
            conditions: battleVocab.conditions.slice(0, 18),
            effects: battleVocab.effects.slice(0, 22),
          }
        : battleVocab,
    ),
    moveSample ? `\nSample MoveIds for animSourceMoveId: ${moveSample}` : "",
    formatCustomConditionsSection(payload.customConditions),
  );
  return lines.filter(Boolean).join("\n");
}

async function runGenerateCondition(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The Condition Studio AI is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const baseAssets = await loadVocabularyAssets();
  if (!baseAssets) {
    throw new Error("Condition Studio vocabulary assets are not available on the builder server");
  }
  const battleAssets = augmentAssetsWithCustomConditions(baseAssets, payload.customConditions);
  setActiveVocabularyAssets(battleAssets);
  emit({ type: "status", message: "Analyzing condition mechanics, V2 rules, and VFX palette" });
  const battleVocab = vocabularyContextFor(battleAssets, payload.prompt);
  const systemContent =
    "Return ONLY one valid JSON object with keys summary, warnings, and condition. Never wrap in markdown code fences.";
  const userContent = conditionModelPrompt(payload, battleVocab);
  const historyMessages = (payload.conversationHistory || []).map(m => ({ role: m.role, content: m.content }));
  const baseMessages = [
    { role: "system", content: systemContent },
    ...historyMessages,
    { role: "user", content: userContent },
  ];

  let lastError = new Error("Condition AI failed to generate a valid condition");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    const conditionOpenSchema = {
      type: "object",
      properties: {
        summary: { type: "string" },
        warnings: { type: "array", items: { type: "string" } },
        condition: { type: "object" },
      },
      required: ["summary", "condition"],
    };
    try {
      const messages = [...baseMessages];
      let draft = await requestNimJson(
        model,
        { messages, temperature: 0.2, max_tokens: 4000, stream: false },
        conditionOpenSchema,
        "condition model",
        60_000,
        false,
      );
      for (let attempt = 0; attempt <= 2; attempt++) {
        try {
          return normalizeAndValidateConditionDraft(draft, payload, battleAssets);
        } catch (err) {
          if (attempt >= 2) {
            throw err;
          }
          emit({ type: "status", message: `Refining condition blueprint (${attempt + 1}/2)` });
          messages.push(
            { role: "assistant", content: JSON.stringify(draft) },
            {
              role: "user",
              content: `Your condition draft failed validation: ${err.message || String(err)}. Return a corrected complete JSON object with keys summary, warnings, and condition. Ensure composition rules use valid when/if/do block IDs and calc triggers have chance=100.`,
            },
          );
          draft = await requestNimJson(
            model,
            { messages, temperature: 0, max_tokens: 4000, stream: false },
            conditionOpenSchema,
            "condition repair model",
            45_000,
            false,
          );
        }
      }
    } catch (error) {
      console.error(
        JSON.stringify({ event: "condition-model-failed", model, message: error.message || String(error) }),
      );
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateCondition(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateConditionPayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Forging custom condition mechanics & VFX" });
    const result = await runGenerateCondition(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

// =============================================================================
// Biome & World Studio AI Forger (/generate-biome) — Multi-turn World & Biome Patcher
// =============================================================================

let biomeAiCatalogCache = null;

async function loadBiomeAiCatalog() {
  if (biomeAiCatalogCache) {
    return biomeAiCatalogCache;
  }
  try {
    const raw = await readFile(`${assetDirectory}/biome-ai-catalog.json`, "utf8");
    biomeAiCatalogCache = JSON.parse(raw);
    return biomeAiCatalogCache;
  } catch (error) {
    console.error(JSON.stringify({ event: "biome-catalog-unavailable", message: error.message || String(error) }));
    return null;
  }
}

const BIOME_AI_SHOP_CATEGORIES = new Set([
  "HEAL",
  "BALLS",
  "BATTLE",
  "BERRY",
  "TM",
  "HELD",
  "EVO",
  "CANDY",
  "MINT",
  "PP",
  "VITAMIN",
  "ARCANE",
  "KEYSTONE",
]);

function normalizeBiomeLinkEntry(entry) {
  if (Array.isArray(entry)) {
    return [Number(entry[0]), Math.max(1, Math.floor(Number(entry[1]) || 1))];
  }
  return [Number(entry), 1];
}

function computeBiomeDepthsAi(linksById, allIds) {
  const depths = { 0: [0, 1] };
  const traverse = (biomeId, depth, stackDepth) => {
    if (stackDepth > 256 || biomeId === 50) {
      return;
    }
    const links = linksById.get(biomeId) || [];
    for (const raw of links) {
      const [tid, w] = normalizeBiomeLinkEntry(raw);
      if (tid === 50 || !Number.isFinite(tid)) {
        continue;
      }
      const ex = depths[tid];
      if (!ex || w < ex[1] || (depth < ex[0] && w === ex[1])) {
        depths[tid] = [depth + 1, w];
        traverse(tid, depth + 1, stackDepth + 1);
      }
    }
  };
  traverse(0, 0, 0);
  let maxD = 0;
  for (const v of Object.values(depths)) {
    if (v[0] > maxD) {
      maxD = v[0];
    }
  }
  depths[50] = [maxD + 1, 1];
  const unreachable = allIds.filter(id => id !== 50 && !Object.hasOwn(depths, id));
  return { depths, unreachable };
}

function validateGenerateBiomePayload(raw) {
  if (!raw || typeof raw !== "object") {
    const err = new Error("Request body must be a JSON object");
    err.status = 400;
    throw err;
  }
  const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
  if (!prompt || prompt.length > 4000) {
    const err = new Error("Prompt must be 1..4000 characters");
    err.status = 400;
    throw err;
  }
  const scope = raw.scope === "world" ? "world" : "biome";
  const selectedBiomeKey =
    typeof raw.selectedBiomeKey === "string" ? raw.selectedBiomeKey.trim().toUpperCase() : "VOLCANO";
  const currentOverrides = raw.currentOverrides && typeof raw.currentOverrides === "object" ? raw.currentOverrides : {};
  const customConditions = raw.customConditions && typeof raw.customConditions === "object" ? raw.customConditions : {};
  const customItems = Array.isArray(raw.customItems) ? raw.customItems.slice(0, 120) : [];
  const conversationHistory = Array.isArray(raw.conversationHistory)
    ? raw.conversationHistory
        .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-10)
        .map(m => ({ role: m.role, content: m.content.slice(0, 5000) }))
    : [];
  return {
    prompt,
    scope,
    selectedBiomeKey,
    currentOverrides,
    customConditions,
    customItems,
    conversationHistory,
  };
}

function buildBiomeNameMaps(catalog, encCatalog, payload) {
  const biomeByKey = new Map();
  const biomeByNameLower = new Map();
  const biomeById = new Map();
  for (const b of catalog.biomes || []) {
    biomeByKey.set(b.key, b);
    biomeById.set(b.id, b);
    biomeByNameLower.set(b.key.toLowerCase(), b);
    biomeByNameLower.set(b.name.toLowerCase(), b);
    biomeByNameLower.set(b.key.toLowerCase().replace(/_/g, " "), b);
  }

  const speciesByNameLower = new Map();
  const speciesById = new Map();
  for (const sp of encCatalog?.species || []) {
    speciesById.set(Number(sp.id), sp);
    const low = String(sp.name || "")
      .trim()
      .toLowerCase();
    if (low && !speciesByNameLower.has(low)) {
      speciesByNameLower.set(low, Number(sp.id));
    }
    const slug = low.replace(/[^a-z0-9]+/g, "");
    if (slug && !speciesByNameLower.has(slug)) {
      speciesByNameLower.set(slug, Number(sp.id));
    }
  }

  const weatherByLookup = new Map();
  for (const w of catalog.weathers || []) {
    weatherByLookup.set(String(w.id), w.id);
    weatherByLookup.set(w.key.toLowerCase(), w.id);
    weatherByLookup.set(w.name.toLowerCase(), w.id);
  }
  for (const c of Object.values(payload.customConditions || {})) {
    if (c && c.kind === "weather" && typeof c.id === "number") {
      weatherByLookup.set(String(c.id), c.id);
      if (c.enumKey) {
        weatherByLookup.set(String(c.enumKey).toLowerCase(), c.id);
      }
      if (c.name) {
        weatherByLookup.set(String(c.name).toLowerCase(), c.id);
      }
    }
  }

  const terrainByLookup = new Map();
  for (const t of catalog.terrains || []) {
    terrainByLookup.set(String(t.id), t.id);
    terrainByLookup.set(t.key.toLowerCase(), t.id);
    terrainByLookup.set(t.name.toLowerCase(), t.id);
  }
  for (const c of Object.values(payload.customConditions || {})) {
    if (c && c.kind === "terrain" && typeof c.id === "number") {
      terrainByLookup.set(String(c.id), c.id);
      if (c.enumKey) {
        terrainByLookup.set(String(c.enumKey).toLowerCase(), c.id);
      }
      if (c.name) {
        terrainByLookup.set(String(c.name).toLowerCase(), c.id);
      }
    }
  }

  const typeByLookup = new Map();
  for (const t of catalog.pokemonTypes || []) {
    typeByLookup.set(String(t.id), t.id);
    typeByLookup.set(t.key.toLowerCase(), t.id);
    typeByLookup.set(t.name.toLowerCase(), t.id);
  }

  const trainerByLookup = new Map();
  for (const [idStr, name] of Object.entries(catalog.trainerNames || {})) {
    const id = Number(idStr);
    trainerByLookup.set(idStr, id);
    trainerByLookup.set(String(name).toLowerCase(), id);
    trainerByLookup.set(
      String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_"),
      id,
    );
  }

  const itemKeyByLookup = new Map();
  for (const list of Object.values(catalog.shopCategoryPools || {})) {
    for (const k of list) {
      itemKeyByLookup.set(k.toLowerCase(), k);
      itemKeyByLookup.set(k.replace(/^ER_/, "").toLowerCase(), k);
      itemKeyByLookup.set(k.replace(/^ER_/, "").replace(/_/g, " ").toLowerCase(), k);
    }
  }
  for (const it of encCatalog?.items || []) {
    if (it?.key) {
      itemKeyByLookup.set(String(it.key).toLowerCase(), String(it.key));
      if (it.name) {
        itemKeyByLookup.set(String(it.name).toLowerCase(), String(it.key));
      }
    }
  }
  for (const ci of payload.customItems || []) {
    if (ci?.key) {
      itemKeyByLookup.set(String(ci.key).toLowerCase(), String(ci.key));
      if (ci.name) {
        itemKeyByLookup.set(String(ci.name).toLowerCase(), String(ci.key));
      }
    }
  }

  return {
    biomeByKey,
    biomeByNameLower,
    biomeById,
    speciesByNameLower,
    speciesById,
    weatherByLookup,
    terrainByLookup,
    typeByLookup,
    trainerByLookup,
    itemKeyByLookup,
  };
}

function biomeModelPrompt(payload, catalog, encCatalog) {
  const sel = (catalog.biomes || []).find(b => b.key === payload.selectedBiomeKey) || catalog.biomes[0];
  const biomeIndex = (catalog.biomes || [])
    .map(b => `${b.key}(#${b.id}, R${b.vanillaDepth?.[0] ?? "?"}, exits:${JSON.stringify(b.biomeLinks)})`)
    .join("; ");

  const customWeathers = Object.values(payload.customConditions || {})
    .filter(c => c && c.kind === "weather" && c.enabled !== false && typeof c.id === "number")
    .map(c => `${c.name} (id=${c.id}, key=${c.enumKey})`);
  const customTerrains = Object.values(payload.customConditions || {})
    .filter(c => c && c.kind === "terrain" && c.enabled !== false && typeof c.id === "number")
    .map(c => `${c.name} (id=${c.id}, key=${c.enumKey})`);
  const customItemSummary = (payload.customItems || [])
    .slice(0, 40)
    .map(ci => `${ci.name} (key=${ci.key})`)
    .join(", ");

  // Provide matching species suggestions based on prompt words so species IDs are razor-accurate
  const promptWords = payload.prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3);
  const matchedSpecies = (encCatalog?.species || [])
    .filter(sp => {
      const low = String(sp.name || "").toLowerCase();
      return promptWords.some(w => low.includes(w));
    })
    .slice(0, 45)
    .map(sp => `${sp.name}=${sp.id}`);

  const bgmSample = (encCatalog?.bgm || []).slice(0, 40).join(", ");

  const lines = [
    "You are the Elite Redux **Biome & World Studio AI Forger**.",
    "You design rich, balanced, thematically coherent sparse biome overlays (`biomes` map keyed by stock BiomeId enum key like `VOLCANO`, `CAVE`, `ABYSS`).",
    "",
    `SCOPE: ${payload.scope === "world" ? "WHOLE WORLD ATLAS (you may patch 1..6 biomes and their route links coherently)" : `SINGLE BIOME FOCUS (${sel.key} #${sel.id} — patch ${sel.key}, and only touch neighbor links if explicitly asked)`}`,
    `USER REQUEST: ${payload.prompt}`,
    "",
    `SELECTED BIOME BASELINE (${sel.key} #${sel.id}):`,
    JSON.stringify({
      key: sel.key,
      id: sel.id,
      biomeLinks: sel.biomeLinks,
      trainerChance: sel.trainerChance,
      weatherPool: sel.weatherPool,
      terrainPool: sel.terrainPool,
      rules: sel.rules,
      economy: sel.economy,
      encounters: sel.encounters,
      itemFlavor: sel.itemFlavor,
      bgm: sel.bgm,
    }),
    "",
    Object.keys(payload.currentOverrides || {}).length > 0
      ? `CURRENT PENDING STAFF OVERRIDES (preserve untouched edits unless the user asks to change/remove them):\n${JSON.stringify(payload.currentOverrides).slice(0, 3500)}`
      : "CURRENT PENDING STAFF OVERRIDES: none (pure vanilla baseline).",
    "",
    "WORLD TOPOLOGY INDEX (all 35 stock biomes):",
    biomeIndex,
    "",
    "HARD ENGINE INVARIANTS (NEVER VIOLATE):",
    "1. NEVER link any biome to END (#50). END is entered strictly via Finale Wave Routing (`er-run-pacing.ts`).",
    "2. NEVER leave any non-END biome with 0 outgoing exits (dead end).",
    "3. NEVER disconnect any biome from TOWN (#0) — every non-END biome must remain reachable from TOWN.",
    "4. `biomeLinks` entries are EITHER a BiomeId integer (always offered, weight 1) OR `[BiomeId, n]` where `n` is an integer rarity denominator `2..20` meaning 'offered 1 in n visits' (NOT a percentage!). Link ORDER matters for the recursive depth walk.",
    "5. `pokemonPool` keys are tier `"
      + '"0".."8"'
      + "` (0=COMMON, 1=UNCOMMON, 2=RARE, 3=SUPER_RARE, 4=ULTRA_RARE, 5=BOSS, 6=BOSS_RARE, 7=BOSS_SUPER_RARE, 8=BOSS_ULTRA_RARE) -> TimeOfDay `"
      + '"-1"=ALL, "0"=DAWN, "1"=DAY, "2"=DUSK, "3"=NIGHT'
      + '` -> array of Pokémon species names (e.g. `["Larvesta", "Volcarona"]`) OR integer SpeciesIds! Only include tier×time cells you actually want to override.',
    '6. `trainerPool` keys are tier `"0".."8"` -> array of Trainer class names or IDs. `trainerChance` is integer `0..100` (`0` = no trainers, `12` = 1 in 12).',
    "7. `weatherPool` / `terrainPool` map numeric ID (or weather/terrain name) -> positive integer weight (relative % shares, sum > 0). Stock Weathers: 0=NONE, 1=SUNNY, 2=RAIN, 3=SANDSTORM, 4=HAIL, 5=SNOW, 6=FOG, 7=HEAVY_RAIN, 8=HARSH_SUN, 9=STRONG_WINDS. Stock Terrains: 0=NONE, 1=MISTY, 2=ELECTRIC, 3=GRASSY, 4=PSYCHIC.",
    customWeathers.length > 0 ? `   Custom Weathers from Conditions Studio: ${customWeathers.join(", ")}` : "",
    customTerrains.length > 0 ? `   Custom Terrains from Conditions Studio: ${customTerrains.join(", ")}` : "",
    '8. `rules` (Groups A–G, set any field to `null` to clear a stock rule): `weather` (id or name), `terrain` (id or name), `typeBoost: { type: <0..17 or type name>, mult: 1.05..2.0 }`, `accuracyMult` (0.5..1.5), `darkness` (bool), `groundedAccuracyMult`, `swimmerSpdDrop` (bool), `groundedSpdDrop` (bool), `entryStatus: { kind: "burn"|"frostbite", chance: 0..100 }`, `bogChip` (bool), `perTurnHealFraction` (e.g. 0.0625 for 1/16, 0.125 for 1/8), `runNeverFails`, `darkCritBoost`, `fairyBlessing`, `berrySaveChance` (0..100), `statStageFreeze`, `unresistedType` (type id/name), `moneyLossPctPerFaint` (0..25), `shopNoHeal` (bool), `wildItemDropCount` (0..4), `extraRewardSlots` (0..4), `ambushChance` (0..100), `ambushDefenseGate` (bool), `wildFusionChancePct` (0..100), `wildItemCount: { guaranteed, secondPct, thirdPct }`, `doubleBattleMult` (1..10), `wildLevelBonus` (0..15), `reduxFormBoost` (bool), `regionalBoost` (bool).',
    "9. `economy`: `{ cheap?: ShopCat[], dear?: ShopCat[], signature?: string[], priceMod?: 0.5..2.5, buysDear?: ShopCat|null, noShop?: bool }` where ShopCat ∈ [HEAL, BALLS, BATTLE, BERRY, TM, HELD, EVO, CANDY, MINT, PP, VITAMIN, ARCANE, KEYSTONE].",
    customItemSummary
      ? `   Custom Items from Item Studio (usable in signature / itemFlavor): ${customItemSummary}`
      : "",
    "10. `encounters`: `{ eventMult?: 0..5, trainerMult?: 0..5, bossPct?: 0..100, bossEveryWave?: bool, bossBars?: [min, max], skipChance?: 0..80, skipFallback?: { event: number, boss: number } }`.",
    "11. `itemFlavor`: `{ pool: string[], chance: 0..100 }` (or `null` to clear). Use real item keys like `ER_FIRE_GEM`, `CHARCOAL`, `ER_WEAKNESS_POLICY`, `ER_FOCUS_SASH`, `ER_RED_CARD`, `ER_COVERT_CLOAK`, `ER_PSYCHIC_SEED`, or custom item keys.",
    matchedSpecies.length > 0 ? `SPECIES NAME→ID HINTS FOR THIS PROMPT: ${matchedSpecies.join(", ")}` : "",
    bgmSample ? `SAMPLE BGM KEYS: ${bgmSample}` : "",
    "",
    "OUTPUT JSON FORMAT (strictly one JSON object, no markdown fences):",
    '{ "summary": "concise 1-2 sentence human summary of what changed", "warnings": ["optional balance or depth-shift notes"], "biomes": { "<BIOME_KEY>": { ...sparse fields to apply... } } }',
    "Only include biomes and fields that actually change. Do NOT emit empty objects or copy unchanged vanilla fields unnecessarily.",
  ];
  return lines.filter(Boolean).join("\n");
}

function normalizeAndValidateBiomeProposal(rawDraft, payload, catalog, encCatalog) {
  if (!rawDraft || typeof rawDraft !== "object") {
    throw new Error("Model output was not a JSON object");
  }
  const rawBiomes = rawDraft.biomes && typeof rawDraft.biomes === "object" ? rawDraft.biomes : null;
  const rawWarnings = Array.isArray(rawDraft.warnings) ? rawDraft.warnings.map(String).filter(Boolean) : [];
  if (!rawBiomes || Object.keys(rawBiomes).length === 0) {
    const sum = typeof rawDraft.summary === "string" ? rawDraft.summary.trim() : "";
    if ((rawDraft.refused === true || rawWarnings.length > 0) && sum) {
      return {
        summary: sum,
        warnings: rawWarnings.length > 0 ? rawWarnings : [sum],
        depthShifts: [],
        biomes: {},
        refused: true,
      };
    }
    throw new Error("Model output must include a non-empty `biomes` patch object");
  }

  const maps = buildBiomeNameMaps(catalog, encCatalog, payload);
  const warnings = Array.isArray(rawDraft.warnings) ? rawDraft.warnings.map(String) : [];
  const normalizedBiomes = {};

  const resolveBiomeId = v => {
    if (typeof v === "number" && maps.biomeById.has(v)) {
      return v;
    }
    const s = String(v ?? "").trim();
    if (/^\d+$/.test(s) && maps.biomeById.has(Number(s))) {
      return Number(s);
    }
    const found = maps.biomeByNameLower.get(s.toLowerCase()) || maps.biomeByKey.get(s.toUpperCase());
    return found ? found.id : null;
  };

  const resolveWeatherId = v => {
    if (v === null) {
      return null;
    }
    const found = maps.weatherByLookup.get(
      String(v ?? "")
        .trim()
        .toLowerCase(),
    );
    return found === undefined ? null : found;
  };

  const resolveTerrainId = v => {
    if (v === null) {
      return null;
    }
    const found = maps.terrainByLookup.get(
      String(v ?? "")
        .trim()
        .toLowerCase(),
    );
    return found === undefined ? null : found;
  };

  const resolveTypeId = v => {
    if (v === null) {
      return null;
    }
    const found = maps.typeByLookup.get(
      String(v ?? "")
        .trim()
        .toLowerCase(),
    );
    return found === undefined ? null : found;
  };

  const resolveSpeciesId = v => {
    if (typeof v === "number" && Number.isInteger(v) && v > 0 && maps.speciesById.has(v)) {
      return v;
    }
    const s = String(v ?? "").trim();
    if (/^\d+$/.test(s) && maps.speciesById.has(Number(s))) {
      return Number(s);
    }
    const low = s.toLowerCase();
    return maps.speciesByNameLower.get(low) ?? maps.speciesByNameLower.get(low.replace(/[^a-z0-9]+/g, "")) ?? null;
  };

  const resolveTrainerId = v => {
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) {
      return v;
    }
    const s = String(v ?? "")
      .trim()
      .toLowerCase();
    return maps.trainerByLookup.get(s) ?? maps.trainerByLookup.get(s.replace(/[^a-z0-9]+/g, "_")) ?? null;
  };

  const resolveItemKey = v => {
    const s = String(v ?? "").trim();
    if (!s) {
      return null;
    }
    const low = s.toLowerCase();
    return (
      maps.itemKeyByLookup.get(low)
      ?? maps.itemKeyByLookup.get(low.replace(/[^a-z0-9]+/g, "_"))
      ?? (/^[A-Z0-9_]{2,64}$/.test(s) ? s : null)
    );
  };

  const TIER_NAME_MAP = {
    common: 0,
    uncommon: 1,
    rare: 2,
    super_rare: 3,
    ultra_rare: 4,
    boss: 5,
    boss_rare: 6,
    boss_super_rare: 7,
    boss_ultra_rare: 8,
  };
  const TOD_NAME_MAP = { all: -1, dawn: 0, day: 1, dusk: 2, night: 3 };

  for (const [rawBKey, patch] of Object.entries(rawBiomes)) {
    const bId = resolveBiomeId(rawBKey);
    if (bId === null) {
      throw new Error(`Unknown biome key "${rawBKey}". Use exact stock BiomeId enum keys.`);
    }
    const baseBiome = maps.biomeById.get(bId);
    const bKey = baseBiome.key;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw new Error(`${bKey}: biome patch must be an object`);
    }

    const out = {};

    // biomeLinks
    if (patch.biomeLinks !== undefined) {
      if (!Array.isArray(patch.biomeLinks)) {
        throw new Error(`${bKey}.biomeLinks must be an array`);
      }
      if (bId === 50 && patch.biomeLinks.length > 0) {
        throw new Error("END (#50) cannot have outgoing links");
      }
      const nextLinks = [];
      const seenTargets = new Set();
      for (const rawLink of patch.biomeLinks) {
        const [rawTarget, rawWeight] = Array.isArray(rawLink) ? [rawLink[0], rawLink[1]] : [rawLink, 1];
        const tid = resolveBiomeId(rawTarget);
        if (tid === null) {
          throw new Error(`${bKey}.biomeLinks references unknown biome "${String(rawTarget)}"`);
        }
        if (tid === 50) {
          throw new Error(`${bKey}.biomeLinks cannot link into END (#50) — END is finale-routing only.`);
        }
        if (tid === bId || seenTargets.has(tid)) {
          continue;
        }
        seenTargets.add(tid);
        const w = Math.max(1, Math.min(20, Math.round(Number(rawWeight) || 1)));
        nextLinks.push(w <= 1 ? tid : [tid, w]);
      }
      if (bId !== 50 && nextLinks.length === 0) {
        throw new Error(`${bKey}.biomeLinks cannot be empty (dead end)`);
      }
      out.biomeLinks = nextLinks;
    }

    // pokemonPool
    if (patch.pokemonPool !== undefined && patch.pokemonPool !== null) {
      if (typeof patch.pokemonPool !== "object" || Array.isArray(patch.pokemonPool)) {
        throw new Error(`${bKey}.pokemonPool must be an object`);
      }
      const poolOut = {};
      for (const [rawTier, todMap] of Object.entries(patch.pokemonPool)) {
        const tierNum = /^\d+$/.test(rawTier)
          ? Number(rawTier)
          : TIER_NAME_MAP[rawTier.toLowerCase().replace(/[\s-]+/g, "_")];
        if (!Number.isInteger(tierNum) || tierNum < 0 || tierNum > 8) {
          throw new Error(`${bKey}.pokemonPool has invalid tier "${rawTier}"`);
        }
        if (!todMap || typeof todMap !== "object") {
          continue;
        }
        const todOut = {};
        for (const [rawTod, rawList] of Object.entries(todMap)) {
          const todNum = /^-?\d+$/.test(rawTod) ? Number(rawTod) : TOD_NAME_MAP[rawTod.toLowerCase()];
          if (!Number.isInteger(todNum) || todNum < -1 || todNum > 3) {
            throw new Error(`${bKey}.pokemonPool[${rawTier}] has invalid time "${rawTod}"`);
          }
          if (!Array.isArray(rawList)) {
            continue;
          }
          const resolvedIds = [];
          for (const item of rawList) {
            const sid = resolveSpeciesId(item);
            if (sid !== null && !resolvedIds.includes(sid)) {
              resolvedIds.push(sid);
            } else if (sid === null) {
              warnings.push(`Skipped unrecognized species "${String(item)}" in ${bKey}`);
            }
          }
          todOut[String(todNum)] = resolvedIds;
        }
        if (Object.keys(todOut).length > 0) {
          poolOut[String(tierNum)] = todOut;
        }
      }
      if (Object.keys(poolOut).length > 0) {
        out.pokemonPool = poolOut;
      }
    }

    // trainerPool & trainerChance
    if (patch.trainerPool && typeof patch.trainerPool === "object" && !Array.isArray(patch.trainerPool)) {
      const trOut = {};
      for (const [rawTier, rawList] of Object.entries(patch.trainerPool)) {
        const tierNum = /^\d+$/.test(rawTier)
          ? Number(rawTier)
          : TIER_NAME_MAP[rawTier.toLowerCase().replace(/[\s-]+/g, "_")];
        if (!Number.isInteger(tierNum) || tierNum < 0 || tierNum > 8 || !Array.isArray(rawList)) {
          continue;
        }
        const ids = [];
        for (const item of rawList) {
          const tid = resolveTrainerId(item);
          if (tid !== null && !ids.includes(tid)) {
            ids.push(tid);
          }
        }
        trOut[String(tierNum)] = ids;
      }
      if (Object.keys(trOut).length > 0) {
        out.trainerPool = trOut;
      }
    }
    if (typeof patch.trainerChance === "number" && Number.isFinite(patch.trainerChance)) {
      out.trainerChance = Math.max(0, Math.min(100, Math.round(patch.trainerChance)));
    }

    // weatherPool & terrainPool
    for (const [poolField, resolver] of [
      ["weatherPool", resolveWeatherId],
      ["terrainPool", resolveTerrainId],
    ]) {
      if (patch[poolField] && typeof patch[poolField] === "object" && !Array.isArray(patch[poolField])) {
        const pOut = {};
        let sum = 0;
        for (const [k, w] of Object.entries(patch[poolField])) {
          const id = resolver(k);
          const wn = Math.max(0, Math.round(Number(w) || 0));
          if (id !== null && wn > 0) {
            pOut[String(id)] = (pOut[String(id)] || 0) + wn;
            sum += wn;
          }
        }
        if (sum <= 0) {
          throw new Error(`${bKey}.${poolField} resolved weights summed to 0`);
        }
        out[poolField] = pOut;
      }
    }

    // rules
    if (patch.rules && typeof patch.rules === "object" && !Array.isArray(patch.rules)) {
      const rOut = {};
      const r = patch.rules;
      const isClear = v => v === null || v === false || String(v).toUpperCase() === "CLEAR";
      if (r.weather !== undefined) {
        const wid = isClear(r.weather) ? null : resolveWeatherId(r.weather);
        if (isClear(r.weather) || wid !== null) {
          rOut.weather = wid;
        }
      }
      if (r.terrain !== undefined) {
        const tid = isClear(r.terrain) ? null : resolveTerrainId(r.terrain);
        if (isClear(r.terrain) || tid !== null) {
          rOut.terrain = tid;
        }
      }
      if (r.typeBoost !== undefined) {
        if (isClear(r.typeBoost)) {
          rOut.typeBoost = null;
        } else if (typeof r.typeBoost === "object") {
          const tid = resolveTypeId(r.typeBoost.type);
          const mult = Math.max(1.05, Math.min(2.5, Number(r.typeBoost.mult) || 1.2));
          if (tid !== null) {
            rOut.typeBoost = { type: tid, mult: Number(mult.toFixed(2)) };
          }
        }
      }
      if (r.unresistedType !== undefined) {
        const tid = isClear(r.unresistedType) ? null : resolveTypeId(r.unresistedType);
        if (isClear(r.unresistedType) || tid !== null) {
          rOut.unresistedType = tid;
        }
      }
      if (r.entryStatus !== undefined) {
        if (isClear(r.entryStatus)) {
          rOut.entryStatus = null;
        } else if (typeof r.entryStatus === "object") {
          const kind = String(r.entryStatus.kind || "").toLowerCase();
          if (kind === "burn" || kind === "frostbite") {
            rOut.entryStatus = {
              kind,
              chance: Math.max(0, Math.min(100, Math.round(Number(r.entryStatus.chance) || 10))),
            };
          }
        }
      }
      if (r.wildItemCount !== undefined) {
        if (r.wildItemCount === null) {
          rOut.wildItemCount = null;
        } else if (typeof r.wildItemCount === "object") {
          rOut.wildItemCount = {
            guaranteed: Math.max(0, Math.min(3, Math.round(Number(r.wildItemCount.guaranteed) || 1))),
            secondPct: Math.max(0, Math.min(100, Math.round(Number(r.wildItemCount.secondPct) || 0))),
            thirdPct: Math.max(0, Math.min(100, Math.round(Number(r.wildItemCount.thirdPct) || 0))),
          };
        }
      }
      for (const bk of [
        "darkness",
        "swimmerSpdDrop",
        "groundedSpdDrop",
        "bogChip",
        "runNeverFails",
        "darkCritBoost",
        "fairyBlessing",
        "statStageFreeze",
        "shopNoHeal",
        "ambushDefenseGate",
        "reduxFormBoost",
        "regionalBoost",
      ]) {
        if (r[bk] === true || r[bk] === false || r[bk] === null) {
          rOut[bk] = r[bk] === false ? null : r[bk];
        }
      }
      for (const [nk, lo, hi] of [
        ["accuracyMult", 0.5, 1.5],
        ["groundedAccuracyMult", 0.5, 1.5],
        ["perTurnHealFraction", 0.02, 0.25],
        ["berrySaveChance", 0, 100],
        ["moneyLossPctPerFaint", 0, 25],
        ["wildItemDropCount", 0, 4],
        ["extraRewardSlots", 0, 4],
        ["ambushChance", 0, 100],
        ["wildFusionChancePct", 0, 100],
        ["doubleBattleMult", 1, 12],
        ["wildLevelBonus", 0, 20],
      ]) {
        if (r[nk] === null) {
          rOut[nk] = null;
        } else if (typeof r[nk] === "number" && Number.isFinite(r[nk])) {
          rOut[nk] = Math.max(lo, Math.min(hi, r[nk]));
        }
      }
      if (Object.keys(rOut).length > 0) {
        out.rules = rOut;
      }
    }

    // economy
    if (patch.economy && typeof patch.economy === "object" && !Array.isArray(patch.economy)) {
      const eOut = {};
      const ec = patch.economy;
      if (Array.isArray(ec.cheap)) {
        eOut.cheap = [
          ...new Set(ec.cheap.map(c => String(c).toUpperCase()).filter(c => BIOME_AI_SHOP_CATEGORIES.has(c))),
        ];
      }
      if (Array.isArray(ec.dear)) {
        const cheapSet = new Set(eOut.cheap || []);
        eOut.dear = [
          ...new Set(
            ec.dear.map(c => String(c).toUpperCase()).filter(c => BIOME_AI_SHOP_CATEGORIES.has(c) && !cheapSet.has(c)),
          ),
        ];
      }
      if (Array.isArray(ec.signature)) {
        const sigs = [];
        for (const s of ec.signature) {
          const key = resolveItemKey(s);
          if (key && !sigs.includes(key)) {
            sigs.push(key);
          }
        }
        eOut.signature = sigs;
      }
      if (typeof ec.priceMod === "number" && Number.isFinite(ec.priceMod)) {
        eOut.priceMod = Number(Math.max(0.25, Math.min(4, ec.priceMod)).toFixed(2));
      }
      if (ec.buysDear === null || ec.buysDear === false || String(ec.buysDear).toUpperCase() === "CLEAR") {
        eOut.buysDear = null;
      } else if (typeof ec.buysDear === "string") {
        const up = ec.buysDear.toUpperCase();
        if (BIOME_AI_SHOP_CATEGORIES.has(up)) {
          eOut.buysDear = up;
        }
      }
      if (typeof ec.noShop === "boolean") {
        eOut.noShop = ec.noShop;
      }
      if (Object.keys(eOut).length > 0) {
        out.economy = eOut;
      }
    }

    // encounters
    if (patch.encounters && typeof patch.encounters === "object" && !Array.isArray(patch.encounters)) {
      const enOut = {};
      const en = patch.encounters;
      for (const [nk, lo, hi] of [
        ["eventMult", 0, 5],
        ["trainerMult", 0, 5],
        ["bossPct", 0, 100],
        ["skipChance", 0, 80],
      ]) {
        if (en[nk] === null) {
          enOut[nk] = null;
        } else if (typeof en[nk] === "number" && Number.isFinite(en[nk])) {
          enOut[nk] = Math.max(lo, Math.min(hi, en[nk]));
        }
      }
      if (typeof en.bossEveryWave === "boolean" || en.bossEveryWave === null) {
        enOut.bossEveryWave = en.bossEveryWave === false ? null : en.bossEveryWave;
      }
      if (Array.isArray(en.bossBars) && en.bossBars.length === 2) {
        const lo = Math.max(1, Math.min(6, Math.round(Number(en.bossBars[0]) || 2)));
        const hi = Math.max(lo, Math.min(6, Math.round(Number(en.bossBars[1]) || lo)));
        enOut.bossBars = [lo, hi];
      }
      if (en.skipFallback && typeof en.skipFallback === "object") {
        enOut.skipFallback = {
          event: Math.max(0, Math.round(Number(en.skipFallback.event) || 50)),
          boss: Math.max(0, Math.round(Number(en.skipFallback.boss) || 50)),
        };
      }
      if (Object.keys(enOut).length > 0) {
        out.encounters = enOut;
      }
    }

    // itemFlavor
    if (patch.itemFlavor !== undefined) {
      if (
        patch.itemFlavor === null
        || patch.itemFlavor === false
        || String(patch.itemFlavor).toUpperCase() === "CLEAR"
      ) {
        out.itemFlavor = null;
      } else if (typeof patch.itemFlavor === "object") {
        const pool = [];
        for (const k of Array.isArray(patch.itemFlavor.pool) ? patch.itemFlavor.pool : []) {
          const resolved = resolveItemKey(k);
          if (resolved && !pool.includes(resolved)) {
            pool.push(resolved);
          }
        }
        const chance = Math.max(0, Math.min(100, Math.round(Number(patch.itemFlavor.chance) || 20)));
        if (pool.length > 0 && chance > 0) {
          out.itemFlavor = { pool, chance };
        }
      }
    }

    // bgm
    if (typeof patch.bgm === "string" && patch.bgm.trim()) {
      out.bgm = patch.bgm.trim();
    }

    if (Object.keys(out).length > 0) {
      normalizedBiomes[bKey] = out;
    }
  }

  if (Object.keys(normalizedBiomes).length === 0) {
    throw new Error("Biome patch resolved to zero valid field changes");
  }

  // Whole-world reachability & depth-shift verification against live graph + currentOverrides + proposal
  const allIds = (catalog.biomes || []).map(b => b.id);
  const linksMap = new Map();
  for (const b of catalog.biomes || []) {
    const proposedLinks = normalizedBiomes[b.key]?.biomeLinks;
    const curLinks = payload.currentOverrides?.[b.key]?.biomeLinks;
    linksMap.set(b.id, proposedLinks || curLinks || b.biomeLinks || []);
  }
  const depthRes = computeBiomeDepthsAi(linksMap, allIds);
  if (depthRes.unreachable.length > 0) {
    const names = depthRes.unreachable.map(id => maps.biomeById.get(id)?.key || `#${id}`).join(", ");
    throw new Error(`Proposed route changes leave biome(s) unreachable from TOWN: ${names}`);
  }

  const depthShifts = [];
  for (const b of catalog.biomes || []) {
    const prev = b.vanillaDepth;
    const next = depthRes.depths[b.id];
    if (prev && next && (prev[0] !== next[0] || prev[1] !== next[1])) {
      depthShifts.push({
        biomeKey: b.key,
        name: b.name,
        fromDepth: prev[0],
        toDepth: next[0],
        fromWeight: prev[1],
        toWeight: next[1],
      });
    }
  }
  if (depthShifts.length > 0) {
    warnings.push(
      `Depth Shift: ${depthShifts.length} biome(s) changed ring/weight (${depthShifts
        .slice(0, 4)
        .map(s => `${s.name} R${s.fromDepth}→R${s.toDepth}`)
        .join(", ")}${depthShifts.length > 4 ? "…" : ""}) — Daily Guard acknowledgement will be required on save.`,
    );
  }

  return {
    summary:
      typeof rawDraft.summary === "string" && rawDraft.summary.trim()
        ? rawDraft.summary.trim()
        : "Forged biome overlay.",
    warnings,
    depthShifts,
    biomes: normalizedBiomes,
  };
}

async function runGenerateBiome(payload, emit) {
  if (!openaiKey && !nimKey) {
    throw new Error("The Biome & World Studio AI is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const catalog = await loadBiomeAiCatalog();
  if (!catalog) {
    throw new Error("Biome AI catalog is not available on the builder server");
  }
  const encAssets = await loadEncounterAssets();
  const encCatalog = encAssets?.catalog || null;
  emit({ type: "status", message: "Charting world topology, spawns, rules & market economy" });

  const systemContent =
    "Return ONLY one valid JSON object with keys summary, warnings, and biomes. Never wrap in markdown code fences.";
  const userContent = biomeModelPrompt(payload, catalog, encCatalog);
  const historyMessages = (payload.conversationHistory || []).map(m => ({ role: m.role, content: m.content }));
  const baseMessages = [
    { role: "system", content: systemContent },
    ...historyMessages,
    { role: "user", content: userContent },
  ];

  const biomeOpenSchema = {
    type: "object",
    properties: {
      summary: { type: "string" },
      warnings: { type: "array", items: { type: "string" } },
      biomes: { type: "object" },
    },
    required: ["summary", "biomes"],
  };

  let lastError = new Error("Biome AI failed to generate a valid world patch");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      const messages = [...baseMessages];
      let draft = await requestNimJson(
        model,
        { messages, temperature: 0.25, max_tokens: 4000, stream: false },
        biomeOpenSchema,
        "biome model",
        60_000,
        false,
        true,
      );
      for (let attempt = 0; attempt <= 2; attempt++) {
        try {
          return normalizeAndValidateBiomeProposal(draft, payload, catalog, encCatalog);
        } catch (err) {
          if (attempt >= 2) {
            throw err;
          }
          emit({ type: "status", message: `Repairing world invariants (${attempt + 1}/2)` });
          messages.push(
            { role: "assistant", content: JSON.stringify(draft) },
            {
              role: "user",
              content: `Your biome patch failed validation: ${err.message || String(err)}. Return a corrected complete JSON object with keys summary, warnings, and biomes. Remember: NEVER link to END (#50), NEVER create dead ends or unreachable biomes from TOWN (#0), and ensure pools have positive weights.`,
            },
          );
          draft = await requestNimJson(
            model,
            { messages, temperature: 0, max_tokens: 4000, stream: false },
            biomeOpenSchema,
            "biome repair model",
            45_000,
            false,
            true,
          );
        }
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "biome-model-failed", model, message: error.message || String(error) }));
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateBiome(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateBiomePayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Forging Biome & World overlay" });
    const result = await runGenerateBiome(payload, emit);
    emit({ type: "result", ...result });
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

// =============================================================================
// Mode & Run Timeline Studio AI Forger (/generate-timeline) — multi-turn timeline & difficulty patcher
// =============================================================================
// The model drafts hunks against four files (timeline overrides, balance tuning, trainer tuning, custom-trainer
// spawn config). Everything after the draft is deterministic: allowlist, shape repair, wave legality repair
// (the shared timeline core's waveLegality / validateTimelineCollisions), then up to 2 LLM repair turns.
// The editor stages accepted hunks into its draft; nothing here saves.

let timelineAiCatalogCache = null;
let timelineCorePromise = null;

async function loadTimelineAiCatalog() {
  if (timelineAiCatalogCache) {
    return timelineAiCatalogCache;
  }
  try {
    const raw = await readFile(`${assetDirectory}/timeline-ai-catalog.json`, "utf8");
    timelineAiCatalogCache = JSON.parse(raw);
    return timelineAiCatalogCache;
  } catch (error) {
    console.error(JSON.stringify({ event: "timeline-catalog-unavailable", message: error.message || String(error) }));
    return null;
  }
}

function loadTimelineCore() {
  timelineCorePromise ??= import(pathToFileURL(`${assetDirectory}/timeline-core.mjs`).href).catch(error => {
    timelineCorePromise = null;
    console.error(JSON.stringify({ event: "timeline-core-unavailable", message: error.message || String(error) }));
    return null;
  });
  return timelineCorePromise;
}

const TL_OVERRIDES = "mode-timeline-overrides";
const TL_BALANCE = "balance-tuning";
const TL_TRAINER = "trainer-tuning";
const TL_CTR = "custom-trainers-config";
const TL_FILES = [TL_OVERRIDES, TL_BALANCE, TL_TRAINER, TL_CTR];
const TL_FILE_ALIASES = {
  "er-mode-timeline-overrides": TL_OVERRIDES,
  "timeline-overrides": TL_OVERRIDES,
  timeline: TL_OVERRIDES,
  "er-balance-tuning": TL_BALANCE,
  balance: TL_BALANCE,
  "er-trainer-tuning": TL_TRAINER,
  "trainer-frequency": TL_TRAINER,
  "er-custom-trainers-config": TL_CTR,
  "custom-trainers": TL_CTR,
};
const TL_PACING_FIELDS = [
  "mysteryEncounterMaxWave",
  "mysteryEncounterTarget",
  "finaleRoutingStartWave",
  "gymInterval",
  "earlyMovePowerCapWave",
];
const TL_PACING_FIELD_CODES = {
  mysteryEncounterMaxWave: "E_ME_MAX_RANGE",
  mysteryEncounterTarget: "E_ME_TARGET_RANGE",
  finaleRoutingStartWave: "E_FINALE_SET",
  gymInterval: "E_GYM_INTERVAL",
  earlyMovePowerCapWave: "E_MOVE_POWER_CAP",
};
/** Deepest writable override paths; a hunk path must be a (non-strict) prefix of one of these. */
const TL_OVERRIDE_LEAVES = (() => {
  const leaves = [];
  for (const list of ["ghostWaves", "extraRivals"]) {
    for (const pacing of ["normal", "sprint"]) {
      for (const diff of ["elite", "hell"]) {
        leaves.push(["schedules", list, pacing, diff]);
      }
    }
  }
  for (const pacing of ["normal", "sprint"]) {
    for (const field of TL_PACING_FIELDS) {
      leaves.push(["pacing", pacing, field]);
    }
  }
  leaves.push(["pacing", "sprint", "sprintVoucherCredit", "mode"]);
  for (const diff of ["youngster", "ace", "elite", "hell"]) {
    leaves.push(["pacing", "sprint", "sprintVoucherCredit", "rates", diff]);
  }
  leaves.push(["pacing", "earlyMovePowerStartPct"]);
  leaves.push(["difficulty", "hellLevelHandicap"]);
  leaves.push(["difficulty", "youngsterInnateUnlockLevels"]);
  return leaves;
})();
const TL_LOCKED_FIELD_RE =
  /^(finalWave|progressionScale|checkpointInterval|majorCheckpointInterval|gymOffset|fixedBattles|canonicalRivals|mysteryGhostWaves|superExpCharm\w*|locked)$/;
const TL_TRAINER_LIMITS = { trainerCadence: [1, 50, true], factoryTeamPct: [0, 100, false] };
const TL_CTR_LIMITS = { windowSize: [1, 100], windowChancePct: [0, 100] };
const TL_ALTERNATIVES = {
  finale: "Start finale routing earlier or later (Normal W150/160/170/180, Sprint W75/80/85/90)",
  meMax: "Move the Mystery Encounter window (max wave Normal 100–180, Sprint 50–95) or its target count",
  density: "Change Elite/Hell trainer density (cadence 1–50, not a multiple of 10; factory team %)",
  ghosts: "Reschedule the Elite/Hell ghost waves",
  rivals: "Add, remove or move EXTRA Elite/Hell rivals (story rivals stay)",
  gyms: "Change the gym interval (Normal 30–100, Sprint 15–50)",
  curve: "Reshape the level curve, boss multiplier or Elite/Hell BST cap ladders",
  youngster: "Youngster innate unlock levels (slot 2 / slot 3) are editable",
};

const tlIsRecord = value => typeof value === "object" && value !== null && !Array.isArray(value);
const tlClone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const tlSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tlNum = value => {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

function tlGetAt(obj, path) {
  let cur = obj;
  for (const key of path) {
    if (!tlIsRecord(cur)) {
      return;
    }
    cur = cur[key];
  }
  return cur;
}

function tlSetAt(obj, path, value) {
  let cur = obj;
  for (const key of path.slice(0, -1)) {
    if (!tlIsRecord(cur[key])) {
      cur[key] = {};
    }
    cur = cur[key];
  }
  cur[path.at(-1)] = value;
}

const tlIsPrefix = (prefix, path) => prefix.length <= path.length && prefix.every((key, i) => key === path[i]);
const tlPathsOverlap = (a, b) => tlIsPrefix(a, b) || tlIsPrefix(b, a);

function tlOverrideChildren(path) {
  return new Set(
    TL_OVERRIDE_LEAVES.filter(leaf => leaf.length > path.length && tlIsPrefix(path, leaf)).map(
      leaf => leaf[path.length],
    ),
  );
}

function tlLexLess(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return a[i] < b[i];
    }
  }
  return false;
}

function tlFocus(context, core) {
  const focus = context.focus || {};
  return {
    mode: core.TIMELINE_MODES.includes(focus.mode) ? focus.mode : "classic",
    pacing: focus.pacing === "sprint" ? "sprint" : "normal",
    difficulty: core.TIMELINE_DIFFICULTIES.includes(focus.difficulty) ? focus.difficulty : "elite",
    ...(Number.isInteger(focus.wave) ? { wave: focus.wave } : {}),
  };
}

/** Normalise the request context (idempotent; the repair function accepts either form). */
function normalizeTimelineAiContext(raw) {
  const c = tlIsRecord(raw) ? raw : {};
  const obj = value => (tlIsRecord(value) ? tlClone(value) : {});
  const focusIn = obj(c.focus);
  const { meta: _meta, ...overrides } = obj(c.overrides);
  overrides.schema = 1;
  const baseHashes = {};
  for (const [key, value] of Object.entries(obj(c.baseHashes))) {
    if (TL_FILES.includes(key) && typeof value === "string") {
      baseHashes[key] = value;
    }
  }
  return {
    focus: {
      mode: typeof focusIn.mode === "string" ? focusIn.mode : "classic",
      pacing: focusIn.pacing === "sprint" ? "sprint" : "normal",
      difficulty: typeof focusIn.difficulty === "string" ? focusIn.difficulty : "elite",
      ...(Number.isInteger(focusIn.wave) ? { wave: focusIn.wave } : {}),
    },
    overrides,
    knobs: tlIsRecord(c.knobs) ? tlClone(c.knobs) : null,
    balanceValues: obj(c.balanceValues),
    trainerFrequency: obj(c.trainerFrequency),
    customTrainersConfig: obj(c.customTrainersConfig),
    telemetry: c.telemetry === undefined ? null : tlClone(c.telemetry),
    baseHashes,
  };
}

/** The four editable sources, keyed by file, in hunk-path coordinates. */
function tlSourcesFromContext(context) {
  return {
    [TL_OVERRIDES]: tlClone(context.overrides),
    [TL_BALANCE]: tlClone(context.balanceValues),
    [TL_TRAINER]: { frequency: tlClone(context.trainerFrequency) },
    [TL_CTR]: tlClone(context.customTrainersConfig),
  };
}

/** deepMerge semantics for the overrides file (objects merge, lists replace, null resets); other files set. */
function tlMergeInto(target, value) {
  for (const [key, child] of Object.entries(value)) {
    if (tlIsRecord(child) && tlIsRecord(target[key])) {
      tlMergeInto(target[key], child);
    } else {
      target[key] = tlClone(child);
    }
  }
}

function tlApplyHunks(hunks, context) {
  const state = tlSourcesFromContext(context);
  for (const hunk of hunks) {
    const current = tlGetAt(state[hunk.file], hunk.path);
    if (hunk.file === TL_OVERRIDES && tlIsRecord(current) && tlIsRecord(hunk.after)) {
      tlMergeInto(current, hunk.after);
    } else {
      tlSetAt(state[hunk.file], hunk.path, tlClone(hunk.after));
    }
  }
  return state;
}

function tlBalanceFieldByKey(core) {
  return Object.fromEntries(Object.entries(core.TIMELINE_BALANCE_KEYS).map(([field, key]) => [key, field]));
}

function tlKnobs(core, state, context) {
  const fieldByKey = tlBalanceFieldByKey(core);
  const balance = state[TL_BALANCE];
  return core.knobsFromSources({
    balance: key => (Object.hasOwn(balance, key) ? balance[key] : context.knobs?.[fieldByKey[key]]),
    trainerFrequency: state[TL_TRAINER].frequency,
    ctrConfig: state[TL_CTR],
  });
}

/** Current effective value of an editable balance key (explicit value, else the editor's knobs, else shipped). */
function tlBalanceCurrent(key, context, core) {
  if (Object.hasOwn(context.balanceValues, key) && context.balanceValues[key] !== null) {
    return tlClone(context.balanceValues[key]);
  }
  const knobs = tlKnobs(core, tlSourcesFromContext(context), context);
  return tlClone(knobs[tlBalanceFieldByKey(core)[key]] ?? null);
}

function tlBalanceRow(key, catalog) {
  return (catalog?.editableKnobs || []).find(row => row && row.key === key) || null;
}

// ---- Hunk allowlist / normalisation -----------------------------------------

function tlSplitPath(path) {
  const parts = Array.isArray(path) ? path : typeof path === "string" ? [path] : [];
  return parts.flatMap(part => String(part).split(".")).filter(part => part !== "");
}

function tlNormalizeHunk(raw, index, context, core, resolvedBefore, dropped) {
  const fail = reason => {
    const entry = {
      hunk: typeof raw?.id === "string" ? raw.id : null,
      file: raw?.file ?? null,
      path: raw?.path ?? null,
      reason,
    };
    dropped.push(entry);
    console.log(JSON.stringify({ event: "timeline-hunk-dropped", ...entry }));
    return null;
  };
  if (!tlIsRecord(raw)) {
    return fail("hunk must be an object");
  }
  const fileIn = String(raw.file ?? "")
    .trim()
    .replace(/^.*\//, "")
    .replace(/\.json$/i, "");
  const file = TL_FILE_ALIASES[fileIn] ?? fileIn;
  if (!TL_FILES.includes(file)) {
    return fail(`file "${raw.file}" is not editable by the Timeline Forger`);
  }
  if (raw.op !== undefined && raw.op !== "set") {
    return fail(`op "${raw.op}" is not supported (only "set")`);
  }
  if (!Object.hasOwn(raw, "after") || raw.after === undefined) {
    return fail("hunk has no `after` value");
  }
  let after = tlClone(raw.after);
  let path;
  if (file === TL_BALANCE) {
    const key = (Array.isArray(raw.path) ? raw.path.map(String) : [String(raw.path ?? "")]).join(".");
    if (!core.TIMELINE_EDITABLE_BALANCE_KEYS.includes(key)) {
      return fail(`balance key "${key}" is not on the Timeline allowlist`);
    }
    path = [key];
  } else if (file === TL_TRAINER) {
    path = tlSplitPath(raw.path);
    if (path[0] !== "frequency") {
      path = ["frequency", ...path];
    }
    if (path.length === 3 && (path[1] === "youngster" || path[1] === "ace")) {
      return fail(`${path[1]} trainer frequency is locked (pure vanilla PokeRogue, #345)`);
    }
    if (path.length !== 3 || !["elite", "hell"].includes(path[1]) || !Object.hasOwn(TL_TRAINER_LIMITS, path[2])) {
      return fail(
        `trainer-tuning path ${path.join(".")} is not allowed (frequency.{elite,hell}.{trainerCadence,factoryTeamPct})`,
      );
    }
  } else if (file === TL_CTR) {
    path = tlSplitPath(raw.path);
    if (path.length !== 1 || !Object.hasOwn(TL_CTR_LIMITS, path[0])) {
      return fail(`custom-trainers-config path ${path.join(".")} is not allowed (windowSize, windowChancePct)`);
    }
  } else {
    path = tlSplitPath(raw.path);
    if (path.length === 0) {
      return fail("timeline override path is empty");
    }
    if (path[0] === "meta" || path[0] === "schema") {
      return fail(`${path[0]} is managed by the save worker`);
    }
    // Youngster unlock levels are validated as a pair: lift a single-slot hunk to the whole object.
    if (path.length === 3 && path[0] === "difficulty" && path[1] === "youngsterInnateUnlockLevels") {
      if (path[2] !== "slot2" && path[2] !== "slot3") {
        return fail(`difficulty.youngsterInnateUnlockLevels.${path[2]} is not editable`);
      }
      const current =
        tlGetAt(context.overrides, path.slice(0, 2)) ?? resolvedBefore.difficulty.youngsterInnateUnlockLevels;
      after = { ...tlClone(current), [path[2]]: after };
      path = path.slice(0, 2);
    }
    if (!TL_OVERRIDE_LEAVES.some(leaf => tlIsPrefix(path, leaf))) {
      const last = path.at(-1);
      return fail(
        TL_LOCKED_FIELD_RE.test(last)
          ? `${path.join(".")} is locked in the Timeline Studio`
          : `${path.join(".")} is not an editable timeline path`,
      );
    }
  }
  const sources = tlSourcesFromContext(context);
  const before =
    file === TL_BALANCE ? tlBalanceCurrent(path[0], context, core) : tlClone(tlGetAt(sources[file], path) ?? null);
  return {
    id: typeof raw.id === "string" && /^[\w.-]{1,32}$/.test(raw.id) ? raw.id : `h${index + 1}`,
    file,
    path,
    op: "set",
    before,
    after,
    why: typeof raw.why === "string" ? raw.why.slice(0, 600) : "",
  };
}

// ---- Deterministic value repair (phase 1: per hunk, no cross-hunk state) ------

function tlClampTo(value, range, integer = true) {
  let n = tlNum(value);
  if (n === undefined) {
    return value;
  }
  if (integer) {
    n = Math.round(n);
  }
  if (range.length > 2) {
    let best = range[0];
    for (const option of range) {
      if (Math.abs(option - n) < Math.abs(best - n)) {
        best = option;
      }
    }
    return best;
  }
  return Math.min(range[1], Math.max(range[0], n));
}

function tlDefaultRivalStage(wave, pacing, core) {
  let stage = "RIVAL";
  for (const entry of core.CANONICAL_RIVALS[pacing]) {
    if (entry.wave <= wave) {
      stage = entry.stage;
    }
  }
  return stage;
}

function tlRepairWaveNumber(value, pacing, core, rec, label) {
  const n = tlNum(value);
  if (n === undefined) {
    return value;
  }
  const final = core.TIMELINE_DEFAULTS.locked.finalWave[pacing];
  const wave = Math.min(final - 1, Math.max(2, Math.round(n)));
  if (wave !== value) {
    rec("E_WAVE_RANGE", value, wave, `${label}: W${value} moved into the run (2..${final - 1})`);
  }
  return wave;
}

function tlRepairGhostList(value, pacing, core, rec, label) {
  if (!Array.isArray(value)) {
    return value;
  }
  const waves = value.map(w => tlRepairWaveNumber(w, pacing, core, rec, label));
  if (!waves.every(Number.isInteger)) {
    return waves;
  }
  const sorted = [...new Set(waves)].sort((a, b) => a - b);
  if (sorted.length !== waves.length) {
    rec("E_DUPLICATE", waves, sorted, `${label}: duplicate waves removed`);
  } else if (!tlSame(sorted, waves)) {
    rec("SORT", waves, sorted, `${label}: waves sorted`);
  }
  return sorted;
}

function tlRepairRivalList(value, pacing, core, rec, label) {
  if (!Array.isArray(value)) {
    return value;
  }
  const entries = value.map(entry => {
    const rawWave = tlIsRecord(entry) ? entry.wave : entry;
    const wave = tlRepairWaveNumber(rawWave, pacing, core, rec, label);
    if (!Number.isInteger(wave)) {
      return entry;
    }
    let stage = tlIsRecord(entry) ? entry.stage : undefined;
    const stageNum = tlNum(stage);
    if (typeof stage === "string" && !core.RIVAL_STAGES.includes(stage)) {
      const normalized = stage.trim().toUpperCase().replace(/\s+/g, "_");
      stage = core.RIVAL_STAGES.includes(normalized) ? normalized : undefined;
    } else if (stageNum !== undefined) {
      stage = core.RIVAL_STAGES[Math.min(6, Math.max(1, Math.round(stageNum))) - 1];
    }
    if (!core.RIVAL_STAGES.includes(stage)) {
      stage = tlDefaultRivalStage(wave, pacing, core);
      rec(
        "E_RIVAL_STAGE",
        tlIsRecord(entry) ? (entry.stage ?? null) : null,
        stage,
        `${label}: W${wave} stage set to ${stage}`,
      );
    }
    return { wave, stage };
  });
  if (!entries.every(e => tlIsRecord(e) && Number.isInteger(e.wave))) {
    return entries;
  }
  const byWave = new Map();
  for (const entry of [...entries].sort((a, b) => a.wave - b.wave)) {
    byWave.set(entry.wave, entry);
  }
  const out = [...byWave.values()];
  if (out.length !== entries.length) {
    rec(
      "E_DUPLICATE",
      entries.map(e => e.wave),
      out.map(e => e.wave),
      `${label}: duplicate rival waves removed`,
    );
  } else if (!tlSame(out, entries)) {
    rec(
      "SORT",
      entries.map(e => e.wave),
      out.map(e => e.wave),
      `${label}: rivals sorted by wave`,
    );
  }
  return out;
}

function tlRepairHandicap(value, core, rec) {
  if (!Array.isArray(value)) {
    return value;
  }
  const R = core.TIMELINE_RANGES;
  const rows = value
    .filter(row => tlIsRecord(row) && tlNum(row.belowProgressionWave) !== undefined && tlNum(row.levels) !== undefined)
    .map(row => ({
      belowProgressionWave: tlClampTo(row.belowProgressionWave, [2, 200]),
      levels: tlClampTo(row.levels, R.hellHandicapLevels),
    }))
    .sort((a, b) => a.belowProgressionWave - b.belowProgressionWave);
  const out = [];
  for (const row of rows) {
    const prev = out.at(-1);
    if (prev && prev.belowProgressionWave === row.belowProgressionWave) {
      continue;
    }
    const levels = prev && row.levels >= prev.levels ? prev.levels - 1 : row.levels;
    if (levels >= 1) {
      out.push({ belowProgressionWave: row.belowProgressionWave, levels });
    }
  }
  const trimmed = out.slice(0, R.hellHandicapRows);
  if (!tlSame(trimmed, value)) {
    rec(
      "E_HANDICAP_ORDER",
      value,
      trimmed,
      "Hell handicap rows: waves ascending, levels strictly descending, within range",
    );
  }
  return trimmed;
}

function tlRepairYoungster(value, core, rec) {
  if (!tlIsRecord(value) || tlNum(value.slot2) === undefined || tlNum(value.slot3) === undefined) {
    return value;
  }
  const [min, max] = core.TIMELINE_RANGES.youngsterLevel;
  const slot2 = Math.min(max - 1, tlClampTo(value.slot2, [min, max]));
  const slot3 = Math.max(slot2 + 1, tlClampTo(value.slot3, [min, max]));
  const out = { slot2, slot3 };
  if (!tlSame(out, value)) {
    rec("E_YOUNGSTER_ORDER", value, out, `Youngster innate unlock levels need ${min} <= slot 2 < slot 3 <= ${max}`);
  }
  return out;
}

function tlRepairOverrideNode(path, value, core, rec, drop) {
  if (value === null) {
    return null;
  }
  const key = path.join(".");
  const R = core.TIMELINE_RANGES;
  let match = /^schedules\.ghostWaves\.(normal|sprint)\.(elite|hell)$/.exec(key);
  if (match) {
    return tlRepairGhostList(value, match[1], core, rec, `${match[1]} ${match[2]} ghosts`);
  }
  match = /^schedules\.extraRivals\.(normal|sprint)\.(elite|hell)$/.exec(key);
  if (match) {
    return tlRepairRivalList(value, match[1], core, rec, `${match[1]} ${match[2]} rivals`);
  }
  match = /^pacing\.(normal|sprint)\.(\w+)$/.exec(key);
  if (match && TL_PACING_FIELDS.includes(match[2])) {
    const out = tlClampTo(value, R[match[2]][match[1]]);
    if (out !== value) {
      rec(TL_PACING_FIELD_CODES[match[2]], value, out, `${key} clamped into its allowed range`);
    }
    return out;
  }
  if (key === "pacing.earlyMovePowerStartPct") {
    const out = tlClampTo(value, R.earlyMovePowerStartPct);
    if (out !== value) {
      rec("E_MOVE_POWER_START", value, out, `${key} clamped into ${R.earlyMovePowerStartPct.join("..")}`);
    }
    return out;
  }
  if (/^pacing\.sprint\.sprintVoucherCredit\.rates\.\w+$/.test(key)) {
    const n = tlNum(value);
    if (n === undefined) {
      return value;
    }
    const out = Math.round(Math.min(R.voucherRate[1], Math.max(R.voucherRate[0], n)) * 4) / 4;
    if (out !== value) {
      rec("E_VOUCHER_RATE", value, out, `${key} snapped to 0..5 in steps of 0.25`);
    }
    return out;
  }
  if (key === "pacing.sprint.sprintVoucherCredit.mode") {
    return value;
  }
  if (key === "difficulty.hellLevelHandicap") {
    return tlRepairHandicap(value, core, rec);
  }
  if (key === "difficulty.youngsterInnateUnlockLevels") {
    return tlRepairYoungster(value, core, rec);
  }
  if (!tlIsRecord(value)) {
    return value;
  }
  const children = tlOverrideChildren(path);
  const out = {};
  for (const [childKey, childValue] of Object.entries(value)) {
    const childPath = [...path, childKey];
    if (!children.has(childKey)) {
      drop(
        TL_LOCKED_FIELD_RE.test(childKey)
          ? `${childPath.join(".")} is locked in the Timeline Studio`
          : `${childPath.join(".")} is not an editable timeline path`,
      );
      continue;
    }
    out[childKey] = tlRepairOverrideNode(childPath, childValue, core, rec, drop);
  }
  return out;
}

function tlRepairBalance(key, value, before, row, defaults, rec) {
  if (value === null) {
    return null;
  }
  const kind =
    row?.kind
    ?? (Array.isArray(defaults)
      ? Array.isArray(defaults[0])
        ? "pairs"
        : "array"
      : tlIsRecord(defaults)
        ? "map"
        : "scalar");
  const min = typeof row?.min === "number" ? row.min : Number.NEGATIVE_INFINITY;
  const max = typeof row?.max === "number" ? row.max : Number.POSITIVE_INFINITY;
  const clamp = v => {
    let n = tlNum(v);
    if (n === undefined) {
      return;
    }
    if (row?.integer) {
      n = Math.round(n);
    }
    return Math.min(max, Math.max(min, n));
  };
  const rangeNote = `${key}: values clamped into ${min}..${max}${row?.integer ? " (integers)" : ""}`;
  if (kind === "scalar") {
    const out = clamp(value);
    if (out === undefined) {
      return value;
    }
    if (out !== value) {
      rec("E_BALANCE_RANGE", value, out, rangeNote);
    }
    return out;
  }
  if (kind === "map") {
    if (!tlIsRecord(value)) {
      return value;
    }
    const allowed = Object.keys(tlIsRecord(row?.default) ? row.default : tlIsRecord(defaults) ? defaults : value);
    const out = {};
    for (const [mapKey, mapValue] of Object.entries(value)) {
      const n = clamp(mapValue);
      if (allowed.includes(mapKey) && n !== undefined) {
        out[mapKey] = n;
      }
    }
    if (!tlSame(out, value)) {
      rec("E_BALANCE_RANGE", value, out, `${key}: unknown keys dropped and values clamped into ${min}..${max}`);
    }
    return out;
  }
  if (kind === "array") {
    if (!Array.isArray(value)) {
      return value;
    }
    const fallback = Array.isArray(before) ? before : Array.isArray(defaults) ? defaults : [];
    const length = typeof row?.length === "number" ? row.length : value.length;
    const out = [];
    for (let i = 0; i < length; i++) {
      const n = clamp(i < value.length ? value[i] : fallback[i]);
      out.push(n === undefined ? clamp(fallback[i]) : n);
    }
    if (out.some(n => n === undefined)) {
      return value;
    }
    if (!tlSame(out, value)) {
      rec("E_BALANCE_RANGE", value, out, `${key}: ${length} values clamped into ${min}..${max}`);
    }
    return out;
  }
  // pairs: [up-to-wave, cap] ladder; both columns must ascend.
  if (!Array.isArray(value)) {
    return value;
  }
  const rows = value
    .filter(pair => Array.isArray(pair) && pair.length === 2)
    .map(([a, b]) => [clamp(a), clamp(b)])
    .filter(([a, b]) => a !== undefined && b !== undefined);
  if (rows.length === 0) {
    return value;
  }
  if (!tlSame(rows, value)) {
    rec("E_BALANCE_RANGE", value, rows, rangeNote);
  }
  const byWave = new Map();
  for (const pair of [...rows].sort((a, b) => a[0] - b[0])) {
    byWave.set(pair[0], pair);
  }
  let ladder = [...byWave.values()];
  if (typeof row?.length === "number" && ladder.length > row.length) {
    ladder = ladder.slice(0, row.length);
  }
  if (!tlSame(ladder, rows)) {
    rec("E_LADDER_ORDER", rows, ladder, `${key}: rows sorted by wave, duplicates removed`);
  }
  // Rows unchanged from `before` are anchors; edited rows are clamped between their neighbours.
  const beforeRows = Array.isArray(before) ? before : [];
  const anchor = ladder.map(([w, cap]) => beforeRows.some(p => Array.isArray(p) && p[0] === w && p[1] === cap));
  const out = ladder.map(pair => pair.slice());
  for (let i = 0; i < out.length; i++) {
    const floor = i > 0 ? out[i - 1][1] : Number.NEGATIVE_INFINITY;
    let ceil = Number.POSITIVE_INFINITY;
    if (!anchor[i]) {
      for (let j = i + 1; j < out.length; j++) {
        if (anchor[j]) {
          ceil = Math.min(ceil, out[j][1]);
        }
      }
    }
    out[i][1] = Math.max(floor, Math.min(ceil, out[i][1]));
  }
  if (!tlSame(out, ladder)) {
    rec("E_LADDER_ORDER", ladder, out, `${key}: BST caps clamped between neighbouring rows so both columns ascend`);
  }
  return out;
}

/** Nearest non-aliasing Normal cadence for a multiple of 10 (10 → 5, else the neighbour closest in density). */
function tlFixCadence(value, core) {
  if (value % 10 !== 0) {
    return value;
  }
  if (value === 10) {
    return 5;
  }
  const target = 10 / value;
  const candidates = [value - 1, value + 1].filter(c => c >= 1 && c <= TL_TRAINER_LIMITS.trainerCadence[1]);
  candidates.sort(
    (a, b) => Math.abs(core.cadenceDensityPer10(a) - target) - Math.abs(core.cadenceDensityPer10(b) - target) || a - b,
  );
  return candidates[0];
}

function tlRepairHunkValue(hunk, core, catalog, rec, drop) {
  if (hunk.file === TL_OVERRIDES) {
    return tlRepairOverrideNode(hunk.path, hunk.after, core, rec, drop);
  }
  if (hunk.file === TL_BALANCE) {
    const key = hunk.path[0];
    const defaults = catalog?.defaultKnobs?.[tlBalanceFieldByKey(core)[key]];
    return tlRepairBalance(key, hunk.after, hunk.before, tlBalanceRow(key, catalog), defaults, rec);
  }
  if (hunk.after === null) {
    return null;
  }
  if (hunk.file === TL_TRAINER) {
    const [, diff, field] = hunk.path;
    const [min, max, integer] = TL_TRAINER_LIMITS[field];
    let out = tlClampTo(hunk.after, [min, max], integer);
    if (typeof out !== "number") {
      return hunk.after;
    }
    if (out !== hunk.after) {
      rec("E_TRAINER_RANGE", hunk.after, out, `frequency.${diff}.${field} clamped into ${min}..${max}`);
    }
    if (field === "trainerCadence" && out % 10 === 0) {
      const fixed = tlFixCadence(out, core);
      rec(
        "W_CADENCE_ZERO",
        out,
        fixed,
        `${diff} cadence ${out} never forces a trainer (multiples of 10 are boss waves); ${fixed} gives ${core.cadenceDensityPer10(fixed)} forced trainers per 10 waves`,
      );
      out = fixed;
    }
    return out;
  }
  const [min, max] = TL_CTR_LIMITS[hunk.path[0]];
  const out = tlClampTo(hunk.after, [min, max]);
  if (typeof out === "number" && out !== hunk.after) {
    rec("E_CTR_RANGE", hunk.after, out, `${hunk.path[0]} clamped into ${min}..${max}`);
  }
  return out;
}

// ---- Deterministic wave repair (phase 2: schedules against the applied timeline) ----

function tlListIn(hunk, listPath) {
  return hunk.path.length === listPath.length ? hunk.after : tlGetAt(hunk.after, listPath.slice(hunk.path.length));
}

function tlSetListIn(hunk, listPath, list) {
  if (hunk.path.length === listPath.length) {
    hunk.after = list;
  } else {
    tlSetAt(hunk.after, listPath.slice(hunk.path.length), list);
  }
}

function tlFindListHunk(hunks, listPath) {
  for (let i = hunks.length - 1; i >= 0; i--) {
    const hunk = hunks[i];
    if (hunk.file === TL_OVERRIDES && tlIsPrefix(hunk.path, listPath)) {
      const list = tlListIn(hunk, listPath);
      if (list !== undefined) {
        return hunk;
      }
    }
  }
  return null;
}

/** Move every wave that raises a legality error to the nearest legal wave within ±3 (same chapter first). */
function tlMoveIllegalWaves(waves, kind, pacing, diff, r, others, core, rec) {
  const out = waves.slice();
  const occupied = new Set(out);
  const errorsAt = wave =>
    core.waveLegality(wave, kind, pacing, diff, r, others).filter(issue => issue.severity === "error");
  for (let i = 0; i < out.length; i++) {
    const wave = out[i];
    const errors = errorsAt(wave);
    if (errors.length === 0) {
      continue;
    }
    let best = null;
    for (let d = -3; d <= 3; d++) {
      const candidate = wave + d;
      if (d === 0 || occupied.has(candidate) || errorsAt(candidate).length > 0) {
        continue;
      }
      const score = [
        core.chapterIndex(candidate, pacing) === core.chapterIndex(wave, pacing) ? 0 : 1,
        pacing === "sprint" && core.isChapterStart(candidate, "sprint") ? 1 : 0,
        Math.abs(d),
        candidate,
      ];
      if (!best || tlLexLess(score, best.score)) {
        best = { wave: candidate, score };
      }
    }
    if (best) {
      occupied.delete(wave);
      occupied.add(best.wave);
      out[i] = best.wave;
      rec(errors[0].code, wave, best.wave, `${pacing} ${diff} ${kind} W${wave} → W${best.wave}: ${errors[0].message}`);
    }
  }
  return out;
}

function tlRepairSchedules(hunks, context, core, rec) {
  for (const pacing of core.TIMELINE_PACINGS) {
    for (const diff of core.TIMELINE_EDITABLE_DIFFICULTIES) {
      const ghostPath = ["schedules", "ghostWaves", pacing, diff];
      const rivalPath = ["schedules", "extraRivals", pacing, diff];
      const ghostHunk = tlFindListHunk(hunks, ghostPath);
      const rivalHunk = tlFindListHunk(hunks, rivalPath);
      if (!ghostHunk && !rivalHunk) {
        continue;
      }
      const r = core.resolveTimeline(tlApplyHunks(hunks, context)[TL_OVERRIDES]);
      const ghostList = ghostHunk ? tlListIn(ghostHunk, ghostPath) : null;
      const rivalList = rivalHunk ? tlListIn(rivalHunk, rivalPath) : null;
      const ghostsValid = Array.isArray(ghostList) && ghostList.every(Number.isInteger);
      const rivalsValid =
        Array.isArray(rivalList) && rivalList.every(entry => tlIsRecord(entry) && Number.isInteger(entry.wave));
      const ghostWaves = ghostsValid ? ghostList : core.ghostWavesFor(r, pacing, diff);
      let rivalWaves = core.extraRivalsFor(r, pacing, diff).map(entry => entry.wave);
      if (rivalsValid) {
        const moved = tlMoveIllegalWaves(
          rivalList.map(entry => entry.wave),
          "rival",
          pacing,
          diff,
          r,
          ghostWaves,
          core,
          (code, from, to, note) => rec(code, from, to, note, rivalHunk.id),
        );
        const rivals = rivalList
          .map((entry, i) => ({ wave: moved[i], stage: entry.stage }))
          .sort((a, b) => a.wave - b.wave);
        tlSetListIn(rivalHunk, rivalPath, rivals);
        rivalWaves = rivals.map(entry => entry.wave);
      }
      if (ghostsValid) {
        const moved = tlMoveIllegalWaves(
          ghostList,
          "ghost",
          pacing,
          diff,
          r,
          rivalWaves,
          core,
          (code, from, to, note) => rec(code, from, to, note, ghostHunk.id),
        );
        tlSetListIn(
          ghostHunk,
          ghostPath,
          [...new Set(moved)].sort((a, b) => a - b),
        );
      }
    }
  }
}

// ---- Validation ---------------------------------------------------------------

function tlBalanceShapeError(key, value, row) {
  if (value === null || !row) {
    return null;
  }
  const ok = v =>
    typeof v === "number"
    && Number.isFinite(v)
    && v >= row.min
    && v <= row.max
    && (!row.integer || Number.isInteger(v));
  const ascending = list => list.every((v, i) => i === 0 || v >= list[i - 1]);
  switch (row.kind) {
    case "scalar":
      return ok(value) ? null : `${key} must be a number in ${row.min}..${row.max}`;
    case "array":
      return Array.isArray(value) && (row.length == null || value.length === row.length) && value.every(ok)
        ? null
        : `${key} must be ${row.length ?? "N"} numbers in ${row.min}..${row.max}`;
    case "pairs":
      return Array.isArray(value)
        && value.length > 0
        && (row.length == null || value.length <= row.length)
        && value.every(p => Array.isArray(p) && p.length === 2 && ok(p[0]) && ok(p[1]))
        && ascending(value.map(p => p[0]))
        && ascending(value.map(p => p[1]))
        ? null
        : `${key} must be 1-${row.length ?? "N"} [wave, cap] pairs in ${row.min}..${row.max} with both columns ascending`;
    case "map":
      return tlIsRecord(value)
        && Object.entries(value).every(([k, v]) => tlIsRecord(row.default) && Object.hasOwn(row.default, k) && ok(v))
        ? null
        : `${key} must map ${Object.keys(row.default || {}).join("/")} to numbers in ${row.min}..${row.max}`;
    default:
      return null;
  }
}

function tlHunkShapeError(hunk, core, catalog) {
  if (hunk.file === TL_OVERRIDES) {
    const delta = { schema: 1 };
    tlSetAt(delta, hunk.path, hunk.after);
    const result = core.validateTimelineOverridesDelta(delta);
    return result.ok ? null : result.error;
  }
  if (hunk.file === TL_BALANCE) {
    return tlBalanceShapeError(hunk.path[0], hunk.after, tlBalanceRow(hunk.path[0], catalog));
  }
  if (hunk.after === null) {
    return null;
  }
  if (hunk.file === TL_TRAINER) {
    const [min, max, integer] = TL_TRAINER_LIMITS[hunk.path[2]];
    const v = hunk.after;
    return typeof v === "number" && v >= min && v <= max && (!integer || Number.isInteger(v))
      ? null
      : `${hunk.path.join(".")} must be ${integer ? "an integer " : ""}${min}-${max} or null`;
  }
  const [min, max] = TL_CTR_LIMITS[hunk.path[0]];
  return Number.isInteger(hunk.after) && hunk.after >= min && hunk.after <= max
    ? null
    : `${hunk.path[0]} must be an integer ${min}-${max} or null`;
}

function tlLadderIssues(knobs, baseKnobs) {
  const issues = [];
  const bad = ladder => ladder.some((pair, i) => i > 0 && (pair[0] < ladder[i - 1][0] || pair[1] < ladder[i - 1][1]));
  for (const [field, key, difficulty] of [
    ["eliteBstCaps", "er.elite.bstCaps", "elite"],
    ["hellBstCaps", "er.hell.bstCaps", "hell"],
  ]) {
    if (bad(knobs[field])) {
      issues.push({
        code: "E_LADDER_ORDER",
        severity: "error",
        difficulty,
        message: `${key}: both columns (wave, BST cap) must ascend.`,
        baseline: bad(baseKnobs[field]),
        file: TL_BALANCE,
        path: [key],
      });
    }
  }
  return issues;
}

const TL_GYM_CODES = new Set(["W_GYM_COUNT_LOW", "W_SUPER_EXP_DESYNC", "I_TEMPLATE_GAP", "I_SUPER_EXP_SPRINT_SEED_B"]);

function tlAttributeIssue(issue, hunks) {
  if (issue.hunk) {
    return issue.hunk;
  }
  const targets = [];
  if (issue.file && issue.path) {
    targets.push([issue.file, issue.path]);
  }
  if (issue.kind && issue.pacing && issue.difficulty) {
    targets.push([
      TL_OVERRIDES,
      ["schedules", issue.kind === "ghost" ? "ghostWaves" : "extraRivals", issue.pacing, issue.difficulty],
    ]);
  }
  if (issue.pacing) {
    if (TL_GYM_CODES.has(issue.code) || /GYM/.test(issue.code)) {
      targets.push([TL_OVERRIDES, ["pacing", issue.pacing, "gymInterval"]]);
    }
    if (/^[WE]_ME_/.test(issue.code)) {
      targets.push([TL_OVERRIDES, ["pacing", issue.pacing, "mysteryEncounterMaxWave"]]);
      targets.push([TL_OVERRIDES, ["pacing", issue.pacing, "mysteryEncounterTarget"]]);
    }
  }
  if (/CADENCE/.test(issue.code) && issue.difficulty) {
    targets.push([TL_TRAINER, ["frequency", issue.difficulty, "trainerCadence"]]);
  }
  if (issue.code === "W_CT_WINDOW_TAIL") {
    targets.push([TL_CTR, ["windowSize"]]);
  }
  for (const [file, path] of targets) {
    const hunk = hunks.find(h => h.file === file && tlPathsOverlap(h.path, path));
    if (hunk) {
      return hunk.id;
    }
  }
  return null;
}

function tlEvaluate(hunks, context, core, catalog, focus) {
  const stateBefore = tlSourcesFromContext(context);
  const stateAfter = tlApplyHunks(hunks, context);
  const resolvedBefore = core.resolveTimeline(stateBefore[TL_OVERRIDES]);
  const resolvedAfter = core.resolveTimeline(stateAfter[TL_OVERRIDES]);
  const knobsBefore = tlKnobs(core, stateBefore, context);
  const knobsAfter = tlKnobs(core, stateAfter, context);
  const collisions = core.validateTimelineCollisions(resolvedAfter, knobsAfter, {
    baseline: resolvedBefore,
    baselineKnobs: knobsBefore,
  });
  const issues = [...collisions.issues, ...tlLadderIssues(knobsAfter, knobsBefore)];
  for (const hunk of hunks) {
    const error = tlHunkShapeError(hunk, core, catalog);
    if (error) {
      issues.push({ code: "E_HUNK_SHAPE", severity: "error", message: error, hunk: hunk.id, baseline: false });
    }
  }
  if (hunks.length === 0) {
    issues.push({
      code: "E_NO_CHANGES",
      severity: "error",
      message: "The proposal contains no applicable changes.",
      baseline: false,
    });
  }
  const annotated = issues.map(issue => {
    const { file: _file, path: _path, ...rest } = issue;
    return { ...rest, hunk: tlAttributeIssue(issue, hunks) };
  });
  const rank = { error: 0, warning: 1, info: 2 };
  const errors = annotated.filter(i => i.severity === "error" && !i.baseline);
  const warnings = annotated
    .filter(i => (i.severity === "error" && i.baseline) || (i.severity !== "error" && !i.baseline))
    .sort((a, b) => rank[a.severity] - rank[b.severity]);
  return {
    focus,
    errors,
    warnings,
    stateBefore,
    stateAfter,
    resolvedBefore,
    resolvedAfter,
    knobsBefore,
    knobsAfter,
  };
}

/**
 * Deterministic part of the /generate-timeline pipeline (pure; exported for offline tests).
 * rawHunks: model hunks `{ id?, file, path, op?, after, why? }`; context: the request context (C4);
 * core: the timeline-core module; catalog: timeline-ai-catalog.json. Returns the allowlisted, repaired
 * hunks with `before` filled from the context, every repair applied, the dropped hunks and the validation.
 */
export function repairTimelineProposal(rawHunks, contextIn, core, catalog, options = {}) {
  const attempt = options.attempt ?? 1;
  const context = normalizeTimelineAiContext(contextIn);
  const focus = tlFocus(context, core);
  const resolvedBefore = core.resolveTimeline(context.overrides);
  const dropped = [];
  const repairs = [];
  const usedIds = new Set();
  let hunks = [];
  for (const [index, raw] of (Array.isArray(rawHunks) ? rawHunks : []).entries()) {
    const hunk = tlNormalizeHunk(raw, index, context, core, resolvedBefore, dropped);
    if (!hunk) {
      continue;
    }
    let id = hunk.id;
    for (let n = 2; usedIds.has(id); n++) {
      id = `${hunk.id}-${n}`;
    }
    usedIds.add(id);
    hunks.push({ ...hunk, id });
  }
  // Phase 1: per-hunk value repair.
  for (const hunk of hunks) {
    const rec = (code, from, to, note) => repairs.push({ attempt, code, from, to, hunk: hunk.id, note });
    const drop = reason => {
      const entry = { hunk: hunk.id, file: hunk.file, path: hunk.path, reason };
      dropped.push(entry);
      console.log(JSON.stringify({ event: "timeline-hunk-dropped", ...entry }));
    };
    hunk.after = tlRepairHunkValue(hunk, core, catalog, rec, drop);
  }
  // Two hunks on the same file + path: the later one wins (the editor applies hunks in order).
  hunks = hunks.filter(
    (hunk, i) => !hunks.slice(i + 1).some(later => later.file === hunk.file && tlSame(later.path, hunk.path)),
  );
  // Phase 2: wave legality against the applied timeline (gym interval edits included).
  tlRepairSchedules(hunks, context, core, (code, from, to, note, hunkId) =>
    repairs.push({ attempt, code, from, to, hunk: hunkId, note }),
  );
  hunks = hunks.filter(hunk => {
    if (hunk.after !== null && tlSame(hunk.before, hunk.after)) {
      dropped.push({ hunk: hunk.id, file: hunk.file, path: hunk.path, reason: "no change from the current value" });
      return false;
    }
    return true;
  });
  const evaluation = tlEvaluate(hunks, context, core, catalog, focus);
  return { hunks, dropped, repairs, context, ...evaluation };
}

// ---- Milestones, refusals, prompt ------------------------------------------------

function tlMilestoneTable(core, evaluation) {
  const { focus } = evaluation;
  const ctx = { mode: focus.mode, pacing: focus.pacing, difficulty: focus.difficulty, seedB: false };
  const before = core.milestones(ctx, evaluation.resolvedBefore, evaluation.knobsBefore);
  const after = core.milestones(ctx, evaluation.resolvedAfter, evaluation.knobsAfter);
  const band = row => (row.bossBand ? `${row.bossBand[0]}–${row.bossBand[1]}` : null);
  const metrics = [
    ["Enemy base Lv", row => row.enemyBase],
    ["Boss band", band],
    ["EXP cap", row => row.expCap],
    [`BST cap (${focus.difficulty})`, row => row.bstCap],
    ["Ghosts so far", row => row.ghostsSoFar],
    ["Rivals so far", row => row.rivalsSoFar],
    ["Reward tier", row => row.rewardTier],
    ["Move power %", row => row.movePowerPct],
    ["Hell handicap", row => row.hellHandicap],
  ];
  return {
    lane: `${focus.mode}-${focus.difficulty}`,
    pacing: core.effectivePacing(focus.mode, focus.pacing),
    rows: metrics.map(([metric, pick]) => ({
      metric,
      cells: Object.fromEntries(before.map((row, i) => [row.label, [pick(row), pick(after[i])]])),
    })),
  };
}

const TL_MOVE_INTENT =
  /\b(move|moves|moving|shift|put|place|reschedule|reorder|swap|remove|delete|drop|skip|cut|earlier|later|sooner|change|set)\b|\b(at|to|on)\s+(w|wave\s*)?\d{1,3}\b/;

/** Deterministic refusal for asks that target locked structure (§7.2). Returns null when nothing locked is asked. */
export function timelineLockedRefusal(prompt) {
  const rawP = ` ${String(prompt || "").toLowerCase()} `;
  // Strip defensive clauses ("avoiding story/fixed battles", "collides with a story battle", "keep story rivals")
  // so mentioning locked fights to dodge them never triggers a false refusal.
  const p = rawP.replace(
    /\b(?:avoid(?:ing)?|skip(?:ping)?|dodg(?:e|ing)|collid(?:e|es|ing)\s+with|without\s+touching|keep(?:ing)?|preserve|preserving|outside|except)\b[^.,;\n]{0,65}/g,
    " ",
  );
  const locked = [];
  const alternatives = new Set();
  let lengthTarget = null;
  const lengthMatch =
    /\b(classic|sprint|normal|the run|runs?|game|mode|campaign)\s+(?:to\s+|be\s+|last\s+|into\s+|only\s+|at\s+)?(\d{2,3})[\s-]*waves?\b/.exec(
      p,
    ) || /\b(\d{2,3})[\s-]*waves?\s+(?:long\s+)?(run|classic|sprint|mode|game|campaign)\b/.exec(p);
  if (
    lengthMatch
    || /\b(final|last)\s+wave\s+(to|=|should be|becomes?|at)\b/.test(p)
    || /\b(move|change|set|shift)\s+(the\s+)?(final|last)\s+wave\b/.test(p)
    || /\bend\s+(the\s+run\s+)?(at|on)\s+(w|wave\s*)?\d{2,3}\b/.test(p)
    || /\brun\s+length\b|\blength\s+of\s+(the\s+|a\s+)?run\b|\b(shorter|longer|shorten|lengthen)\s+(the\s+)?runs?\b/.test(
      p,
    )
  ) {
    locked.push("the final wave / run length (W200 Normal, W100 Sprint)");
    const n = lengthMatch ? Number(lengthMatch[2]) || Number(lengthMatch[1]) : Number.NaN;
    if (Number.isFinite(n)) {
      lengthTarget = n;
    }
    for (const key of ["finale", "meMax", "density", "curve"]) {
      alternatives.add(TL_ALTERNATIVES[key]);
    }
  }
  if (
    /\b(champion|elite\s*four|e4|story\s+(battles?|beats?|fights?)|fixed\s+(battles?|fights?)|scripted\s+(battles?|fights?)|evil\s+(team|grunts?|admins?|boss(es)?)|team\s+(aqua|magma)|grunts?|admins?)\b/.test(
      p,
    )
    && TL_MOVE_INTENT.test(p)
  ) {
    locked.push("story beats and fixed battles (Champion, Elite Four, evil team, scripted fights)");
    for (const key of ["finale", "ghosts", "rivals", "density"]) {
      alternatives.add(TL_ALTERNATIVES[key]);
    }
  }
  if (
    (/\b(canonical|story|main|scripted)\s+rivals?\b/.test(p) || /\brival\s*[1-6]\b/.test(p))
    && TL_MOVE_INTENT.test(p)
  ) {
    locked.push("the canonical story rivals");
    alternatives.add(TL_ALTERNATIVES.rivals);
  }
  if (
    /\b(ace|youngster)\b/.test(p)
    && /\b(ghosts?|rivals?|schedules?|cadence|trainers?|gauntlet|density)\b/.test(p)
    && !/\binnates?\b/.test(p)
  ) {
    locked.push("Ace/Youngster schedules and trainer cadence (pure vanilla PokeRogue, #345)");
    alternatives.add(TL_ALTERNATIVES.ghosts);
    alternatives.add(TL_ALTERNATIVES.density);
    alternatives.add(TL_ALTERNATIVES.youngster);
  }
  if (
    /\bsuper\s*exp\b/.test(p)
    && /\b(move|cycle|every|interval|change|shift|align|sync|resync|earlier|later)\b/.test(p)
  ) {
    locked.push("the Super EXP Charm 30-wave cycle");
    alternatives.add(
      `${TL_ALTERNATIVES.gyms} — the charm keeps its 30-wave cycle and W_SUPER_EXP_DESYNC flags the drift`,
    );
  }
  if (
    /\bprogression\s+scale\b|\bcheckpoint\s+(interval|spacing)\b|\bchapters?\s+(length|of\s+\d+|every)\b|\bboss(es)?\s+(waves?\s+)?every\s+\d+|\bgym\s+offsets?\b|\bmystery\s+(gauntlet|ghosts?)\b/.test(
      p,
    )
  ) {
    locked.push("progression scale, checkpoint/boss spacing, gym offsets and the mystery ghost gauntlet");
    for (const key of ["gyms", "meMax", "density", "ghosts"]) {
      alternatives.add(TL_ALTERNATIVES[key]);
    }
  }
  if (locked.length === 0) {
    return null;
  }
  const out = [...alternatives];
  if (lengthTarget !== null) {
    const normal = lengthTarget > 100;
    const options = normal ? [150, 160, 170, 180] : [75, 80, 85, 90];
    const nearest = options.reduce((best, o) =>
      Math.abs(o - lengthTarget) < Math.abs(best - lengthTarget) ? o : best,
    );
    out.unshift(
      `Begin finale routing at W${nearest} (${normal ? "Normal" : "Sprint"}) so the endgame arrives sooner without changing the run length`,
    );
  }
  return {
    message: `That is locked in the Mode & Run Timeline Studio: ${locked.join("; ")}. I can reshape the run around it instead.`,
    alternatives: out,
  };
}

function validateGenerateTimelinePayload(raw) {
  if (!tlIsRecord(raw)) {
    const err = new Error("Request body must be a JSON object");
    err.status = 400;
    throw err;
  }
  const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
  if (!prompt || prompt.length > 4000) {
    const err = new Error("Prompt must be 1..4000 characters");
    err.status = 400;
    throw err;
  }
  const conversationHistory = Array.isArray(raw.conversationHistory)
    ? raw.conversationHistory
        .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .slice(-10)
        .map(m => ({ role: m.role, content: m.content.slice(0, 5000) }))
    : [];
  return { prompt, conversationHistory, context: normalizeTimelineAiContext(raw.context) };
}

function timelineModelPrompt(payload, catalog, core) {
  const { context } = payload;
  const focus = tlFocus(context, core);
  const pacing = core.effectivePacing(focus.mode, focus.pacing);
  const r = core.resolveTimeline(context.overrides);
  const sources = tlSourcesFromContext(context);
  const knobs = tlKnobs(core, sources, context);
  const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k]]));
  const lanes = list =>
    Object.fromEntries(
      core.TIMELINE_PACINGS.map(p => [
        p,
        Object.fromEntries(core.TIMELINE_EDITABLE_DIFFICULTIES.map(d => [d, r[list][p][d]])),
      ]),
    );
  const currentTimeline = {
    ghostWaves: lanes("ghostWaves"),
    extraRivals: lanes("extraRivals"),
    pacing: {
      normal: pick(r.pacing.normal, TL_PACING_FIELDS),
      sprint: { ...pick(r.pacing.sprint, TL_PACING_FIELDS), sprintVoucherCredit: r.pacing.sprintVoucherCredit },
      earlyMovePowerStartPct: r.pacing.earlyMovePowerStartPct,
    },
    difficulty: r.difficulty,
  };
  const fieldByKey = tlBalanceFieldByKey(core);
  const balanceCurrent = Object.fromEntries(
    core.TIMELINE_EDITABLE_BALANCE_KEYS.map(key => [
      key,
      tlBalanceCurrent(key, context, core) ?? knobs[fieldByKey[key]],
    ]),
  );
  const defaultsFreq = catalog.trainerFrequencyDefaults || {};
  const trainerCurrent = Object.fromEntries(
    ["elite", "hell"].map(d => [
      d,
      {
        trainerCadence: context.trainerFrequency?.[d]?.trainerCadence ?? null,
        factoryTeamPct: context.trainerFrequency?.[d]?.factoryTeamPct ?? null,
        shippedCadence: defaultsFreq.trainerCadence?.[d] ?? null,
        shippedFactoryTeamPct: defaultsFreq.factoryTeamPct ?? null,
      },
    ]),
  );
  const laneDiff = focus.difficulty === "elite" || focus.difficulty === "hell" ? focus.difficulty : "hell";
  const final = core.TIMELINE_DEFAULTS.locked.finalWave[pacing];
  const blocked = kind => {
    const out = [];
    for (let w = 1; w <= final; w++) {
      if (
        core
          .waveLegality(w, kind, pacing, laneDiff, r)
          .some(i => i.severity === "error" && i.code !== "E_GHOST_RIVAL_SAME")
      ) {
        out.push(w);
      }
    }
    return out;
  };
  const telemetry = context.telemetry ? JSON.stringify(context.telemetry).slice(0, 4000) : null;
  const lines = [
    "You are the Elite Redux **Mode & Run Timeline AI Forger**.",
    "You turn a staff request into a small set of precise edits (hunks) to the run timeline and difficulty knobs.",
    "",
    `FOCUS: mode=${focus.mode}, pacing=${pacing}, difficulty=${focus.difficulty}${focus.wave ? `, wave=W${focus.wave}` : ""}. When the request does not name a pacing or difficulty, edit this focus lane and say so in the rationale.`,
    "",
    "EDITABLE FILES (allowlist — anything else is dropped):",
    '- "mode-timeline-overrides": path under schedules / pacing / difficulty (never meta). Leaves:',
    "    schedules.ghostWaves.{normal,sprint}.{elite,hell} = number[] (full list, replaces wholesale)",
    '    schedules.extraRivals.{normal,sprint}.{elite,hell} = [{ "wave": n, "stage": "RIVAL".."RIVAL_6" }] (full list)',
    "    pacing.{normal,sprint}.{mysteryEncounterMaxWave, mysteryEncounterTarget, finaleRoutingStartWave, gymInterval, earlyMovePowerCapWave}",
    '    pacing.sprint.sprintVoucherCredit = { "mode": "off"|"additive", "rates": { youngster, ace, elite, hell: 0..5 step 0.25 } }',
    "    pacing.earlyMovePowerStartPct (10..100, 100 = off)",
    "    difficulty.hellLevelHandicap = [{ belowProgressionWave, levels }] (waves ascending, levels strictly descending, ≤6 rows)",
    "    difficulty.youngsterInnateUnlockLevels = { slot2, slot3 } (2 ≤ slot2 < slot3 ≤ 100)",
    `- "balance-tuning": path is ONE element (dotted key, never split): ${core.TIMELINE_EDITABLE_BALANCE_KEYS.join(", ")}`,
    '- "trainer-tuning": path ["frequency","elite"|"hell","trainerCadence"|"factoryTeamPct"] (cadence integer 1..50, Normal pacing only; factory 0..100)',
    '- "custom-trainers-config": path ["windowSize"] (1..100) or ["windowChancePct"] (0..100)',
    "An `after` of null resets that field to the shipped default.",
    "",
    `LOCKED (refuse and offer alternatives): ${(catalog.locked || []).join("; ")}.`,
    "",
    "PLACEMENT RULES for ghost / extra-rival waves (errors are rejected):",
    "- Never W1, the final wave, boss waves (Normal every 10, Sprint every 5), gym waves (Normal w%interval==20 Seed A or ==0 Seed B; Sprint w%interval==10), Normal x1 waves (11, 21, …), or a fixed story-battle wave.",
    "- Extra rivals keep 2 waves clear of every fixed battle. A ghost and a rival never share a wave. Ghost count ≤ 40 Normal / 20 Sprint; rivals ≤ 10 / 6.",
    "- Rival stages should not go down over the run (RIVAL < RIVAL_2 < … ). Sprint chapter-start waves (1, 6, 11, …) only warn.",
    `- Already-blocked waves in the focus lane (${pacing} ${laneDiff}): ghosts ${JSON.stringify(blocked("ghost"))}; rivals ${JSON.stringify(blocked("rival"))}.`,
    "OTHER RULES:",
    "- BST cap ladders are [[upToWave, cap], …]; BOTH columns must ascend. Keep rows the user did not ask to change.",
    "- A trainer cadence that is a multiple of 10 forces nothing (those are boss waves). Density per 10 waves: cadence 5 → 1.0, 4 → 2.0, 3 → 2.67, 2 → 4.0.",
    "- The Super EXP Charm keeps its fixed 30-wave cycle; changing gymInterval only raises W_SUPER_EXP_DESYNC.",
    "- Normal Mystery Encounter max wave stays 100..180.",
    "",
    "CATALOG:",
    JSON.stringify({
      ranges: catalog.ranges,
      fixedBattles: catalog.fixedBattles,
      canonicalRivals: catalog.canonicalRivals,
      rivalLadder: catalog.rivalLadder,
      milestoneWaves: catalog.milestoneWaves,
      editableKnobs: (catalog.editableKnobs || []).map(row =>
        pick(row, ["key", "label", "kind", "min", "max", "integer", "length", "default"]),
      ),
      issueDocs: catalog.issueDocs,
    }),
    "",
    "CURRENT STATE (editor draft, unsaved edits included):",
    `timeline: ${JSON.stringify(currentTimeline)}`,
    `overrides file draft: ${JSON.stringify(context.overrides)}`,
    `balance: ${JSON.stringify(balanceCurrent)}`,
    `trainer frequency: ${JSON.stringify(trainerCurrent)}`,
    `custom trainer windows: ${JSON.stringify({ windowSize: knobs.ctr.windowSize, windowChancePct: knobs.ctr.windowChancePct })}`,
    ...(telemetry ? [`live telemetry: ${telemetry}`] : []),
    "",
    `USER REQUEST: ${payload.prompt}`,
    "",
    "OUTPUT: exactly one JSON object:",
    '{ "title": "short card title", "rationale": "2-4 sentences: what and why", "hunks": [ { "id": "h1", "file": "<file>", "path": [..], "op": "set", "after": <full new value>, "why": "one line" } ], "dependsOn": { "h2": ["h1"] } }',
    'If the request targets something locked, return { "title": "", "rationale": "", "hunks": [], "refusal": { "message": "...", "alternatives": ["..."] } }.',
    'If the request is genuinely ambiguous, return { "title": "", "rationale": "", "hunks": [], "clarify": { "question": "...", "options": ["...", "..."] } }.',
    "IMPORTANT: Always prefer returning concrete best-effort legal `hunks` over `clarify` when a sensible legal schedule exists (for example, if a user asks for ghosts in every chapter after W50 in Sprint, place one legal ghost in each chapter that has a legal wave, skip fully-scripted E4/Champion chapter 91–95, and note the skipped chapter in `rationale`).",
    "Make the smallest set of hunks that satisfies the request. Never emit unchanged values.",
  ];
  return lines.join("\n");
}

// ---- Pipeline -------------------------------------------------------------------

function processTimelineDraft(draft, payload, core, catalog, attempt) {
  const d = tlIsRecord(draft) ? draft : {};
  const rawHunks = Array.isArray(d.hunks) ? d.hunks : [];
  if (tlIsRecord(d.refusal) && rawHunks.length === 0) {
    const alternatives = (Array.isArray(d.refusal.alternatives) ? d.refusal.alternatives : [])
      .filter(a => typeof a === "string" && a.trim())
      .map(a => a.slice(0, 300));
    return {
      type: "refusal",
      message: String(d.refusal.message || "That change is locked in the Timeline Studio.").slice(0, 1000),
      alternatives: alternatives.length > 0 ? alternatives : Object.values(TL_ALTERNATIVES).slice(0, 6),
    };
  }
  const result = repairTimelineProposal(rawHunks, payload.context, core, catalog, { attempt });
  const ids = new Set(result.hunks.map(h => h.id));
  const dependsOn = {};
  for (const [key, deps] of Object.entries(tlIsRecord(d.dependsOn) ? d.dependsOn : {})) {
    const list = (Array.isArray(deps) ? deps : []).filter(dep => ids.has(dep) && dep !== key);
    if (ids.has(key) && list.length > 0) {
      dependsOn[key] = list;
    }
  }
  const clarify =
    tlIsRecord(d.clarify)
    && typeof d.clarify.question === "string"
    && d.clarify.question.trim()
    && rawHunks.length === 0
      ? {
          type: "clarify",
          question: d.clarify.question.slice(0, 600),
          ...(Array.isArray(d.clarify.options)
            ? {
                options: d.clarify.options
                  .filter(o => typeof o === "string")
                  .slice(0, 6)
                  .map(o => o.slice(0, 200)),
              }
            : {}),
        }
      : null;
  const errors = clarify ? result.errors.filter(issue => issue.code !== "E_NO_CHANGES") : result.errors;
  const droppedWarnings = result.dropped.map(entry => ({
    code: "W_HUNK_DROPPED",
    severity: "warning",
    message: entry.reason,
    hunk: entry.hunk,
  }));
  return {
    type: "proposal",
    proposalId: `tl-${randomUUID().replace(/-/g, "").slice(0, 4)}`,
    title: clarify ? "Needs clarification" : String(d.title || "Timeline proposal").slice(0, 160),
    rationale: clarify ? clarify.question : String(d.rationale || "").slice(0, 2000),
    hunks: result.hunks.map(h => ({
      id: h.id,
      file: h.file,
      path: h.path,
      op: "set",
      before: h.before,
      after: h.after,
      why: h.why,
    })),
    dependsOn,
    validation: { errors, warnings: [...droppedWarnings, ...result.warnings], repairs: result.repairs },
    milestones: tlMilestoneTable(core, result),
    baseHashes: result.context.baseHashes,
    blocked: errors.length > 0,
    dropped: result.dropped,
    clarify,
  };
}

function tlFinalizeProposal(outcome, llmRepairs) {
  const { clarify: _clarify, ...proposal } = outcome;
  proposal.validation.repairs = [...llmRepairs, ...proposal.validation.repairs];
  if (proposal.hunks.length === 0 && proposal.dropped.length > 0) {
    return {
      type: "refusal",
      message: `None of the requested changes can be made here: ${[...new Set(proposal.dropped.map(d => d.reason))].join("; ")}.`,
      alternatives: Object.values(TL_ALTERNATIVES).slice(0, 6),
    };
  }
  return proposal;
}

async function runGenerateTimeline(payload, emit) {
  const locked = timelineLockedRefusal(payload.prompt);
  if (locked) {
    emit({ type: "status", message: "Request targets locked run structure" });
    return { type: "refusal", ...locked };
  }
  if (!openaiKey && !nimKey) {
    throw new Error("The Timeline AI Forger is temporarily unavailable");
  }
  const models = openaiKey ? [openaiModel] : [...new Set([nimModel, nimFallbackModel].filter(Boolean))];
  const [catalog, core] = await Promise.all([loadTimelineAiCatalog(), loadTimelineCore()]);
  if (!catalog || !core) {
    throw new Error("Timeline AI catalog or core is not available on the builder server");
  }
  const focus = tlFocus(payload.context, core);
  emit({
    type: "status",
    message: `Reading the ${focus.mode} ${core.effectivePacing(focus.mode, focus.pacing)} ${focus.difficulty} timeline, knobs and legality rules`,
  });
  const systemContent =
    "Return ONLY one valid JSON object with keys title, rationale, hunks (and optionally dependsOn, refusal, clarify). Never wrap in markdown code fences.";
  const historyMessages = payload.conversationHistory.map(m => ({ role: m.role, content: m.content }));
  const baseMessages = [
    { role: "system", content: systemContent },
    ...historyMessages,
    { role: "user", content: timelineModelPrompt(payload, catalog, core) },
  ];
  const timelineOpenSchema = {
    type: "object",
    properties: {
      title: { type: "string" },
      rationale: { type: "string" },
      hunks: { type: "array", items: { type: "object" } },
      dependsOn: { type: "object" },
      refusal: { type: "object" },
      clarify: { type: "object" },
    },
    required: ["title", "rationale", "hunks"],
  };

  let lastError = new Error("Timeline AI failed to generate a valid proposal");
  for (const [modelIndex, model] of models.entries()) {
    if (modelIndex > 0) {
      emit({ type: "status", message: "Trying the backup model" });
    }
    try {
      const messages = [...baseMessages];
      emit({ type: "status", message: "Drafting timeline changes" });
      let draft = await requestNimJson(
        model,
        { messages, temperature: 0.25, max_tokens: 4000, stream: false },
        timelineOpenSchema,
        "timeline model",
        60_000,
        false,
        true,
      );
      const llmRepairs = [];
      for (let attempt = 0; attempt <= 2; attempt++) {
        emit({ type: "status", message: "Checking wave legality, ladders and ranges" });
        const outcome = processTimelineDraft(draft, payload, core, catalog, attempt + 1);
        if (outcome.type !== "proposal") {
          return outcome;
        }
        if (outcome.validation.repairs.length > 0) {
          emit({ type: "status", message: `Applied ${outcome.validation.repairs.length} deterministic repair(s)` });
        }
        if (outcome.clarify) {
          emit(outcome.clarify);
          return tlFinalizeProposal(outcome, llmRepairs);
        }
        const errors = outcome.validation.errors;
        if (errors.length === 0 || attempt >= 2) {
          emit({ type: "status", message: "Computing milestone impact" });
          return tlFinalizeProposal(outcome, llmRepairs);
        }
        emit({
          type: "status",
          message: `Repairing timeline legality (${attempt + 1}/2): ${errors.length} error(s) left`,
        });
        llmRepairs.push({
          attempt: attempt + 1,
          code: "LLM_REPAIR",
          from: errors.length,
          to: null,
          hunk: null,
          note: `Model repair turn for ${[...new Set(errors.map(e => e.code))].join(", ")}`,
        });
        messages.push(
          { role: "assistant", content: JSON.stringify(draft) },
          {
            role: "user",
            content: [
              "Your proposal still fails validation after deterministic repair. Issues:",
              ...errors.map(
                e => `- ${e.code}${e.wave ? ` W${e.wave}` : ""}${e.hunk ? ` [${e.hunk}]` : ""}: ${e.message}`,
              ),
              ...(outcome.dropped.length > 0 ? ["Dropped hunks:", ...outcome.dropped.map(x => `- ${x.reason}`)] : []),
              `Repaired hunks so far: ${JSON.stringify(outcome.hunks.map(h => ({ id: h.id, file: h.file, path: h.path, after: h.after })))}`,
              "Return a corrected complete JSON object with keys title, rationale, hunks (and optionally dependsOn). Keep the user's intent; move waves to legal neighbours, keep both BST ladder columns ascending, keep values inside the allowed ranges.",
            ].join("\n"),
          },
        );
        try {
          draft = await requestNimJson(
            model,
            { messages, temperature: 0, max_tokens: 4000, stream: false },
            timelineOpenSchema,
            "timeline repair model",
            45_000,
            false,
            true,
          );
        } catch (error) {
          console.error(
            JSON.stringify({ event: "timeline-repair-failed", model, message: error.message || String(error) }),
          );
          emit({ type: "diagnostic", model, message: error.message || String(error) });
          return tlFinalizeProposal(outcome, llmRepairs);
        }
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "timeline-model-failed", model, message: error.message || String(error) }));
      emit({ type: "diagnostic", model, message: error.message || String(error) });
      lastError = error;
    }
  }
  throw lastError;
}

async function generateTimeline(request, response) {
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  const payload = validateGenerateTimelinePayload(JSON.parse(await readBody(request)));
  if (generationBusy) {
    return writeJson(response, { error: "Another generation is currently in progress" }, 409);
  }
  generationBusy = true;
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const emit = event => ndjson(response, event);
  try {
    emit({ type: "status", message: "Forging run timeline changes" });
    emit(await runGenerateTimeline(payload, emit));
  } catch (error) {
    emit({ type: "error", message: error.message || String(error) });
  } finally {
    generationBusy = false;
    response.end();
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  try {
    if (request.method === "GET" && url.pathname === "/internal/instance") {
      response.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      return response.end(instanceId);
    }
    if (request.method === "POST" && url.pathname === "/internal/auth/restore") {
      const auth = await readBody(request, 1_048_576);
      await mkdir(codexHome, { recursive: true });
      if (auth) {
        JSON.parse(auth);
        const temporaryPath = `${authPath}.${randomUUID()}.tmp`;
        await writeFile(temporaryPath, auth, { mode: 0o600 });
        await rename(temporaryPath, authPath);
      }
      return writeJson(response, { restored: Boolean(auth) });
    }
    if (request.method === "GET" && url.pathname === "/internal/auth/export") {
      try {
        const auth = await readFile(authPath, "utf8");
        response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        return response.end(auth);
      } catch (error) {
        if (error.code === "ENOENT") {
          response.writeHead(204, { "Cache-Control": "no-store" });
          return response.end();
        }
        throw error;
      }
    }
    if (request.method === "POST" && url.pathname === "/generate") {
      return await generate(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-item") {
      return await generateItem(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-move") {
      return await generateMove(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-encounter") {
      return await generateEncounter(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-condition") {
      return await generateCondition(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-biome") {
      return await generateBiome(request, response);
    }
    if (request.method === "POST" && url.pathname === "/generate-timeline") {
      return await generateTimeline(request, response);
    }
    if (request.method === "POST" && url.pathname === "/cancel") {
      const payload = JSON.parse((await readBody(request, 16_384)) || "{}");
      if (activeTurn && (!payload.requestId || payload.requestId === activeTurn.requestId)) {
        await rpc
          .request("turn/interrupt", { threadId: activeTurn.threadId, turnId: activeTurn.turnId })
          .catch(() => {});
      }
      return writeJson(response, { cancelled: true });
    }
    writeJson(response, { error: "Not found" }, 404);
  } catch (error) {
    writeJson(response, { error: error.message || String(error) }, error.status || 500);
  }
});

server.listen(port, "0.0.0.0");

process.on("SIGTERM", async () => {
  try {
    await unlink(`${authPath}.tmp`);
  } catch {}
  server.close(() => process.exit(0));
});
