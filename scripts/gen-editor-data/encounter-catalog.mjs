/**
 * Generates `editor/data/encounter-catalog.json` for Mystery Encounter Studio v1.
 *
 * Parses the live TypeScript enums (BiomeId, MysteryEncounterType, WeatherType,
 * TerrainType, TimeOfDay, Nature, StatusEffect, PokemonType, ArenaTagType) and
 * biome preset lists directly from `src/`, so the Studio dropdowns stay 100%
 * synchronized with the engine.
 */

import { readFileSync, writeFileSync } from "node:fs";

function parseNumericEnum(filePath) {
  const raw = readFileSync(filePath, "utf8");
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const bodyMatch =
    src.match(/export\s+enum\s+\w+\s*\{([\s\S]*?)\}/) || src.match(/export\s+const\s+\w+\s*=\s*\{([\s\S]*?)\}/);
  if (!bodyMatch) {
    return [];
  }
  const entries = [];
  let nextVal = 0;
  for (const rawLine of bodyMatch[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const m = line.match(/^([A-Z0-9_]+)\s*(?:[:=]\s*(-?\d+))?\s*,?$/);
    if (!m) {
      continue;
    }
    const key = m[1];
    const id = m[2] === undefined ? nextVal : Number(m[2]);
    nextVal = id + 1;
    entries.push({ id, key, label: humanize(key) });
  }
  return entries;
}

function humanize(key) {
  return key
    .replace(/^ER_/, "")
    .split("_")
    .filter(Boolean)
    .map(w => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

function parseBiomePreset(src, constName, biomeIdByKey) {
  const re = new RegExp(`export\\s+const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\];`);
  const m = src.match(re);
  if (!m) {
    return [];
  }
  const ids = [];
  for (const match of m[1].matchAll(/BiomeId\.([A-Z0-9_]+)/g)) {
    const id = biomeIdByKey.get(match[1]);
    if (id !== undefined && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

export function generateEncounterCatalog() {
  const rawBiomes = parseNumericEnum("src/enums/biome-id.ts").filter(
    b => b.id >= 0 && b.key !== "END" && b.key !== "UNKNOWN",
  );
  const biomeIdByKey = new Map(rawBiomes.map(b => [b.key, b.id]));
  const meSrc = readFileSync("src/data/mystery-encounters/mystery-encounters.ts", "utf8");

  const presets = {
    CIVILIZATION: parseBiomePreset(meSrc, "CIVILIZATION_ENCOUNTER_BIOMES", biomeIdByKey),
    HUMAN_TRANSITABLE: parseBiomePreset(meSrc, "HUMAN_TRANSITABLE_BIOMES", biomeIdByKey),
    EXTREME: parseBiomePreset(meSrc, "EXTREME_ENCOUNTER_BIOMES", biomeIdByKey),
    NON_EXTREME: parseBiomePreset(meSrc, "NON_EXTREME_ENCOUNTER_BIOMES", biomeIdByKey),
  };

  const biomes = rawBiomes.map(b => ({
    ...b,
    bgKey: b.key.toLowerCase(),
    groups: Object.entries(presets)
      .filter(([, ids]) => ids.includes(b.id))
      .map(([name]) => name),
  }));

  const builtInEncounters = parseNumericEnum("src/enums/mystery-encounter-type.ts")
    .filter(e => e.id >= 0 && e.key !== "LLM_DIRECTED")
    .map(e => ({
      id: e.id,
      key: e.key,
      label: e.label,
      isEr: e.key.startsWith("ER_"),
    }));

  const weathers = parseNumericEnum("src/enums/weather-type.ts");
  const terrains = parseNumericEnum("src/data/terrain.ts");
  const timesOfDay = parseNumericEnum("src/enums/time-of-day.ts").filter(t => t.key !== "ALL");
  const natures = parseNumericEnum("src/enums/nature.ts");
  const statuses = parseNumericEnum("src/enums/status-effect.ts").filter(s => s.key !== "NONE" && s.key !== "FAINT");
  const types = parseNumericEnum("src/enums/pokemon-type.ts").filter(
    t => t.id >= 0 && t.key !== "UNKNOWN" && t.key !== "STELLAR",
  );

  const moveGroups = [
    { key: "STEALING_MOVES", label: "Stealing Moves", desc: "Thief, Knock Off, Covet, Pluck, Trick, Switcheroo" },
    { key: "CHARMING_MOVES", label: "Charming Moves", desc: "Charm, Flatter, Attract, Sweet Scent, Captivate, etc." },
    {
      key: "DANCING_MOVES",
      label: "Dancing Moves",
      desc: "Dragon Dance, Swords Dance, Quiver Dance, Fiery Dance, etc.",
    },
    {
      key: "DISTRACTION_MOVES",
      label: "Distraction Moves",
      desc: "Follow Me, Fake Out, Spotlight, Encore, Taunt, etc.",
    },
    {
      key: "PROTECTING_MOVES",
      label: "Protecting Moves",
      desc: "Protect, Detect, Spiky Shield, King's Shield, Baneful Bunker, etc.",
    },
    {
      key: "EXTORTION_MOVES",
      label: "Intimidation / Extortion Moves",
      desc: "Scary Face, Glare, Leer, Roar, Torment, etc.",
    },
    {
      key: "EXTORTION_ABILITIES",
      label: "Intimidating Abilities",
      desc: "Intimidate, Pressure, Unnerve, Moxie, Dark Aura, etc.",
    },
    {
      key: "FIRE_RESISTANT_ABILITIES",
      label: "Fire-Resistant Abilities",
      desc: "Flash Fire, Heatproof, Thick Fat, Well-Baked Body, etc.",
    },
  ];

  const arenaTags = [
    { key: "TRICK_ROOM", label: "Trick Room", side: "BOTH", desc: "Slower Pokémon move first" },
    { key: "GRAVITY", label: "Gravity", side: "BOTH", desc: "Grounds all battlers & boosts accuracy" },
    { key: "MAGIC_ROOM", label: "Magic Room", side: "BOTH", desc: "Suppresses held items" },
    { key: "WONDER_ROOM", label: "Wonder Room", side: "BOTH", desc: "Swaps Defense & Sp. Defense" },
    { key: "TAILWIND", label: "Tailwind", side: "ENEMY", desc: "Doubles Speed for 4 turns" },
    { key: "STEALTH_ROCK", label: "Stealth Rock", side: "PLAYER", desc: "Rock-type entry hazard" },
    { key: "SPIKES", label: "Spikes", side: "PLAYER", desc: "Grounded entry hazard" },
    { key: "TOXIC_SPIKES", label: "Toxic Spikes", side: "PLAYER", desc: "Poison entry hazard" },
    { key: "STICKY_WEB", label: "Sticky Web", side: "PLAYER", desc: "-1 Speed on switch-in" },
    { key: "REFLECT", label: "Reflect", side: "ENEMY", desc: "Halves Physical damage" },
    { key: "LIGHT_SCREEN", label: "Light Screen", side: "ENEMY", desc: "Halves Special damage" },
    { key: "AURORA_VEIL", label: "Aurora Veil", side: "ENEMY", desc: "Reduces all damage" },
    { key: "MIST", label: "Mist", side: "ENEMY", desc: "Prevents stat drops" },
    { key: "SAFEGUARD", label: "Safeguard", side: "ENEMY", desc: "Prevents status conditions" },
  ];

  const catalog = {
    version: 1,
    idRange: { min: 40000, max: 49999 },
    tiers: [
      { key: "COMMON", label: "Common", weightHint: "High spawn rate — keep rewards modest or risky" },
      { key: "GREAT", label: "Great", weightHint: "Balanced mid-run encounter" },
      { key: "ULTRA", label: "Ultra", weightHint: "Rare high-impact event or tough trial" },
      { key: "ROGUE", label: "Rogue", weightHint: "Signature once-per-run mythic event" },
    ],
    biomeModes: [
      { key: "ANY", label: "Any Biome" },
      { key: "CIVILIZATION", label: "Civilization Biomes" },
      { key: "HUMAN_TRANSITABLE", label: "Human-Transitable Biomes" },
      { key: "NON_EXTREME", label: "Non-Extreme Biomes" },
      { key: "EXTREME", label: "Extreme Biomes" },
      { key: "CUSTOM", label: "Specific Biomes…" },
    ],
    presets,
    biomes,
    builtInEncounters,
    moveGroups,
    weathers,
    terrains,
    timesOfDay,
    natures,
    statuses,
    types,
    arenaTags,
    builtinTokens: [
      { token: "biomeName", desc: "Current biome name (e.g. Temple)" },
      { token: "wave", desc: "Current wave number" },
      { token: "leadMon", desc: "Lead party Pokémon's name" },
      { token: "chosenMon", desc: "Pokémon picked in Pre-Option Picker" },
      { token: "chosenItem", desc: "Held item picked in Pre-Option Picker" },
      { token: "chosenMove", desc: "Move picked in Pre-Option Picker" },
      { token: "playerMoney", desc: "Current formatted player money" },
    ],
    disallowedModes: ["CLASSIC", "ENDLESS", "SPLICED_ENDLESS", "DAILY", "CHALLENGE", "FRESH_START", "COOP"],
    disallowedChallenges: [
      "SINGLE_GENERATION",
      "SINGLE_TYPE",
      "LOWER_STARTER_MAX_COST",
      "FRESH_START",
      "INVERSE_BATTLE",
      "FLIP_STAT",
      "LIMITED_CATCH",
      "LIMITED_SUPPORT",
      "HARDCORE",
    ],
  };

  writeFileSync("editor/data/encounter-catalog.json", `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(
    `encounter-catalog: ${biomes.length} biomes, ${builtInEncounters.length} built-in encounters, ${types.length} types.`,
  );
}
