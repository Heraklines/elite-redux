import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dataDir = resolve(process.argv[2] ?? "editor/data");
const failures = [];

function readJson(name) {
  try {
    return JSON.parse(readFileSync(join(dataDir, name), "utf8"));
  } catch (error) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
}

function requireArray(name, minimum) {
  const value = readJson(name);
  if (!Array.isArray(value)) {
    failures.push(`${name}: expected an array`);
    return [];
  }
  if (value.length < minimum) {
    failures.push(`${name}: expected at least ${minimum} rows, found ${value.length}`);
  }
  return value;
}

function requireObject(name, minimum) {
  const value = readJson(name);
  if (!value || Array.isArray(value) || typeof value !== "object") {
    failures.push(`${name}: expected an object`);
    return {};
  }
  const count = Object.keys(value).length;
  if (count < minimum) {
    failures.push(`${name}: expected at least ${minimum} keys, found ${count}`);
  }
  return value;
}

function uniqueIndex(rows, field, name) {
  const index = new Map();
  for (const row of rows) {
    const value = row?.[field];
    if (value === undefined || value === null || value === "") {
      failures.push(`${name}: row is missing ${field}`);
      continue;
    }
    if (index.has(value)) {
      failures.push(`${name}: duplicate ${field} ${JSON.stringify(value)}`);
      continue;
    }
    index.set(value, row);
  }
  return index;
}

function assertKnownIds(ids, known, context, allowZero = false) {
  for (const rawId of ids) {
    const id = Number(rawId);
    if (allowZero && id === 0) {
      continue;
    }
    if (!Number.isInteger(id) || !known.has(id)) {
      failures.push(`${context}: unknown id ${JSON.stringify(rawId)}`);
    }
  }
}

const parameterControls = new Set([
  "fixed",
  "number",
  "number-list",
  "boolean",
  "ability",
  "move",
  "move-list",
  "select",
  "multi-select",
  "text",
]);

function validSemanticParameter(parameter) {
  if (
    !parameter
    || typeof parameter.key !== "string"
    || typeof parameter.path !== "string"
    || !/^[A-Za-z][A-Za-z0-9]*(?:\.(?:[A-Za-z][A-Za-z0-9]*|\d+)){0,5}$/.test(parameter.path)
    || typeof parameter.label !== "string"
    || typeof parameter.value !== "string"
    || !parameterControls.has(parameter.control)
    || typeof parameter.editable !== "boolean"
    || typeof parameter.optional !== "boolean"
    || parameter.path === "opts"
  ) {
    return false;
  }
  if (parameter.editable === (parameter.control === "fixed")) {
    return false;
  }
  if (
    ["select", "multi-select"].includes(parameter.control)
    && (!Array.isArray(parameter.options)
      || parameter.options.length === 0
      || parameter.options.some(option => !option?.label || !["string", "number"].includes(typeof option.value)))
  ) {
    return false;
  }
  return true;
}

function validateParameterValue(parameter, context, abilityIds, moveIds) {
  if (parameter.editable && !Object.hasOwn(parameter, "rawValue") && !parameter.optional) {
    failures.push(`${context}: required editable parameter ${parameter.path} has no source value`);
  }
  if (/^Custom .* from /i.test(String(parameter.value))) {
    failures.push(`${context}: callback implementation leaked into parameter ${parameter.path}`);
  }
  if (["outcomes", "hasTagOutcomes", "reductionAmount"].includes(parameter.path.split(".").at(-1))) {
    failures.push(`${context}: derived parameter ${parameter.path} must not be independently editable`);
  }
  if (!Object.hasOwn(parameter, "rawValue") || parameter.rawValue === null) {
    return;
  }
  const values = Array.isArray(parameter.rawValue) ? parameter.rawValue : [parameter.rawValue];
  if (
    ["select", "multi-select"].includes(parameter.control)
    && values.some(value => !parameter.options.some(option => option.value === value))
  ) {
    failures.push(`${context}: ${parameter.path} has a source value outside its options`);
  }
  if (
    ["number", "number-list"].includes(parameter.control)
    && values.some(
      value =>
        typeof value !== "number"
        || !Number.isFinite(value)
        || (parameter.min !== undefined && value < parameter.min)
        || (parameter.max !== undefined && value > parameter.max),
    )
  ) {
    failures.push(`${context}: ${parameter.path} has a source value outside its numeric range`);
  }
  if (parameter.control === "ability" && values.some(value => !abilityIds.has(Number(value)))) {
    failures.push(`${context}: ${parameter.path} references an unknown ability`);
  }
  if (
    ["move", "move-list"].includes(parameter.control)
    && values.some(value => Number(value) !== 0 && !moveIds.has(Number(value)))
  ) {
    failures.push(`${context}: ${parameter.path} references an unknown move`);
  }
}

const starters = requireArray("species.json", 600);
const allSpecies = requireArray("all-species.json", 1_500);
const forms = requireArray("species-forms.json", 1);
const moves = requireArray("moves-rich.json", 1_000);
const abilities = requireArray("abilities-rich.json", 1_000);
const abilityMechanics = requireArray("ability-mechanics.json", 800);
const abilityComponents = requireArray("ability-components.json", 800);
const learnsets = requireObject("learnsets.json", 1_500);
const tmLearnsets = requireObject("tm-learnsets.json", 1_500);
const speciesAbilities = requireObject("species-abilities.json", 1_500);
const evolutions = requireObject("evolutions.json", 500);
const formulaCatalog = requireObject("formulas.json", 3);
// The ability vocabulary catalog (test/tests/elite-redux/tools/catalog-writer.ts): the three files must come from
// the same vocabulary and the same blocks, or the editor and the AI would read a mixed state.
const vocabularyCatalog = requireObject("vocabulary.json", 5);
const blockCatalog = requireObject("blocks.json", 4);
const instanceCatalog = requireObject("instances.json", 4);
if (blockCatalog.vocabularyHash !== vocabularyCatalog.hash) {
  failures.push("blocks.json: generated from a different vocabulary than vocabulary.json");
}
if (instanceCatalog.vocabularyHash !== vocabularyCatalog.hash || instanceCatalog.blocksHash !== blockCatalog.hash) {
  failures.push("instances.json: generated from a different vocabulary or blocks than vocabulary.json and blocks.json");
}

const speciesById = uniqueIndex(allSpecies, "id", "all-species.json");
const speciesByConst = uniqueIndex(allSpecies, "const", "all-species.json");
const moveById = uniqueIndex(moves, "id", "moves-rich.json");
const abilityById = uniqueIndex(abilities, "id", "abilities-rich.json");
uniqueIndex(abilityMechanics, "id", "ability-mechanics.json");
uniqueIndex(abilityComponents, "id", "ability-components.json");
uniqueIndex(starters, "id", "species.json");
uniqueIndex(forms, "const", "species-forms.json");

if (!Array.isArray(formulaCatalog.operations) || !Array.isArray(formulaCatalog.functions)) {
  failures.push("formulas.json: operations and functions must be arrays");
}
if (!Array.isArray(formulaCatalog.formulas) || formulaCatalog.formulas.length < 15) {
  failures.push("formulas.json: expected at least 15 formulas");
} else {
  uniqueIndex(formulaCatalog.formulas, "id", "formulas.json");
  for (const formula of formulaCatalog.formulas) {
    if (!formula.label || !formula.group || !formula.expression || !formula.source) {
      failures.push(`formulas.json: incomplete formula ${JSON.stringify(formula.id)}`);
    }
  }
}

for (const starter of starters) {
  if (!speciesById.has(starter.id)) {
    failures.push(`species.json: starter ${starter.name} (${starter.id}) is absent from all-species.json`);
  }
}

for (const form of forms) {
  if (!speciesByConst.has(form.baseConst)) {
    failures.push(`species-forms.json: ${form.name} has unknown baseConst ${form.baseConst}`);
  }
  const slots = form.abilities
    ? [form.abilities.ability1, form.abilities.ability2, form.abilities.hidden, ...(form.abilities.innates ?? [])]
    : [];
  assertKnownIds(slots, abilityById, `species-forms.json: ${form.name}`, true);
}

for (const species of allSpecies) {
  const id = String(species.id);
  if (Array.isArray(learnsets[id])) {
    assertKnownIds(
      learnsets[id].map(entry => entry?.[1]),
      moveById,
      `learnsets.json: ${species.name}`,
    );
  } else {
    failures.push(`learnsets.json: missing species ${species.name} (${id})`);
  }
  if (Array.isArray(tmLearnsets[id])) {
    assertKnownIds(tmLearnsets[id], moveById, `tm-learnsets.json: ${species.name}`);
  } else {
    failures.push(`tm-learnsets.json: missing species ${species.name} (${id})`);
  }
  const slots = speciesAbilities[id];
  if (!slots || typeof slots !== "object") {
    failures.push(`species-abilities.json: missing species ${species.name} (${id})`);
  } else {
    assertKnownIds(
      [slots.ability1, slots.ability2, slots.hidden, ...(slots.innates ?? [])],
      abilityById,
      `species-abilities.json: ${species.name}`,
      true,
    );
  }
}

for (const [speciesId, links] of Object.entries(evolutions)) {
  assertKnownIds(
    [speciesId, ...(links?.to ?? []), ...(links?.from ?? [])],
    speciesById,
    `evolutions.json: ${speciesId}`,
  );
}

for (const ability of abilities) {
  if (!ability.name || /(?:^|\.)name$/i.test(ability.name) || /^[a-z_]+\.[a-z_]+$/i.test(ability.name)) {
    failures.push(
      `abilities-rich.json: unresolved display name for ability ${ability.id}: ${JSON.stringify(ability.name)}`,
    );
  }
  if (typeof ability.description !== "string") {
    failures.push(`abilities-rich.json: ability ${ability.id} has no description string`);
  }
}

let mechanicCount = 0;
for (const ability of abilityMechanics) {
  if (!ability.name || typeof ability.description !== "string") {
    failures.push(`ability-mechanics.json: incomplete ability ${ability.id}`);
  }
  if (!Array.isArray(ability.mechanics) || ability.mechanics.length === 0) {
    failures.push(`ability-mechanics.json: ${ability.name} has no mechanics`);
    continue;
  }
  mechanicCount += ability.mechanics.length;
  ability.mechanics.forEach((mechanic, index) => {
    if (
      mechanic.index !== index
      || typeof mechanic.type !== "string"
      || typeof mechanic.label !== "string"
      || typeof mechanic.summary !== "string"
      || !["primitive", "package"].includes(mechanic.scope)
      || !Array.isArray(mechanic.parameters)
      || mechanic.parameters.some(parameter => !validSemanticParameter(parameter))
      || typeof mechanic.trigger !== "string"
      || typeof mechanic.conditioned !== "boolean"
    ) {
      failures.push(`ability-mechanics.json: invalid mechanic for ${ability.name} at ${index}`);
    }
  });
}
if (mechanicCount < 1_000) {
  failures.push(`ability-mechanics.json: expected at least 1000 mechanics, found ${mechanicCount}`);
}

let componentRuleCount = 0;
let componentPackageCount = 0;
const componentsByAbility = new Map(abilityComponents.map(ability => [ability.id, ability]));
const parameterControlsBySourcePath = new Map();
for (const ability of abilityComponents) {
  if (!ability.name || typeof ability.description !== "string" || !Array.isArray(ability.rules)) {
    failures.push(`ability-components.json: incomplete ability ${ability.id}`);
    continue;
  }
  componentRuleCount += ability.rules.length;
  const mechanicAbility = abilityMechanics.find(candidate => candidate.id === ability.id);
  if (
    (mechanicAbility && ability.rules.length !== mechanicAbility.mechanics.length)
    || (!mechanicAbility && ability.rules.length > 0)
  ) {
    failures.push(`ability-components.json: rule coverage mismatch for ${ability.name}`);
  }
  for (const rule of ability.rules) {
    if (
      !rule.id
      || !rule.label
      || !rule.summary
      || !["primitive", "package"].includes(rule.scope)
      || !Array.isArray(rule.parameters)
      || rule.parameters.some(parameter => !validSemanticParameter(parameter))
      || !rule.source
      || !rule.hook?.id
      || !rule.hook?.label
      || rule.hook?.contract !== rule.hook?.id
      || !Array.isArray(rule.hook?.context)
      || !Array.isArray(rule.hook?.effectContext)
      || !["event", "calculation"].includes(rule.hook?.mode)
      || !Array.isArray(rule.conditions)
      || !Array.isArray(rule.effects)
      || rule.effects.length !== 1
      || rule.conditions.some(condition => !condition.label || !condition.summary || !condition.source)
      || rule.effects.some(
        effect =>
          !effect.label
          || !effect.summary
          || !["primitive", "package"].includes(effect.scope)
          || !Array.isArray(effect.parameters)
          || effect.parameters.some(parameter => !validSemanticParameter(parameter))
          || !effect.source,
      )
    ) {
      failures.push(`ability-components.json: invalid component rule for ${ability.name}`);
    }
    const parameterPaths = new Set();
    for (const parameter of rule.parameters) {
      const context = `ability-components.json: ${ability.name} ${rule.source.attrType}`;
      if (parameterPaths.has(parameter.path)) {
        failures.push(`${context}: duplicate parameter path ${parameter.path}`);
      }
      parameterPaths.add(parameter.path);
      validateParameterValue(parameter, context, abilityById, moveById);
      const controlKey = `${rule.source.attrType}|${parameter.path}`;
      const priorControl = parameterControlsBySourcePath.get(controlKey);
      if (priorControl !== undefined && priorControl !== parameter.control) {
        failures.push(`${context}: ${parameter.path} changes control from ${priorControl} to ${parameter.control}`);
      }
      parameterControlsBySourcePath.set(controlKey, parameter.control);
    }
    if (rule.effects.some(effect => typeof effect.sourceSpecific !== "boolean")) {
      failures.push(`ability-components.json: ${ability.name} has an effect without source-specific metadata`);
    }
    if (rule.scope === "package") {
      componentPackageCount++;
    }
  }
}
for (const ability of abilityMechanics) {
  if (!componentsByAbility.has(ability.id)) {
    failures.push(`ability-components.json: missing ${ability.name} (${ability.id})`);
  }
}
if (componentRuleCount !== mechanicCount) {
  failures.push(`ability-components.json: expected ${mechanicCount} rules, found ${componentRuleCount}`);
}
if (componentPackageCount < 1 || componentPackageCount > 100) {
  failures.push(`ability-components.json: unexpected direct-engine package count ${componentPackageCount}`);
}

if (existsSync(join(dataDir, "move-vocabulary.json")) && existsSync(join(dataDir, "move-mechanics.json"))) {
  const mvVocab = readJson("move-vocabulary.json");
  const mvMech = readJson("move-mechanics.json");
  if (!Array.isArray(mvVocab?.blocks) || mvVocab.blocks.length < 55) {
    failures.push("move-vocabulary.json: expected at least 55 move blocks");
  }
  if (!Array.isArray(mvMech?.moves) || mvMech.moves.length < 1050) {
    failures.push(
      `move-mechanics.json: expected at least 1050 deconstructed moves, found ${mvMech?.moves?.length ?? 0}`,
    );
  }
}

if (failures.length > 0) {
  console.error(`Editor catalog validation failed with ${failures.length} issue(s):`);
  for (const failure of failures.slice(0, 200)) {
    console.error(`- ${failure}`);
  }
  if (failures.length > 200) {
    console.error(`- ...and ${failures.length - 200} more`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `Editor catalogs valid: ${starters.length} starters, ${allSpecies.length} species, ${forms.length} forms, ${moves.length} moves, ${abilities.length} abilities.`,
  );
}
