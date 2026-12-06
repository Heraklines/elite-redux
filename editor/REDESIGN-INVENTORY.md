# Elite Redux Team Balancing Editor + Ability Studio — Redesign Regression Inventory

> **Scope:** Complete feature, UI surface, keyboard, data-contract, and test-pinned selector regression checklist for `editor/` prior to the UI redesign (`ui/editor-redesign`).
> Every checkbox below MUST remain functional (or explicitly coordinated with its test suite) after every redesign milestone.

---

## 1. Global Shell, Chrome & Mode Switching (`editor/index.html`, `editor/app.js`, `editor/community-mode.js`)

### Header Controls & Indicators
- [x] Brand title (`header h1`) — `PKR ER Editor`
- [x] Global search input (`#search`) — filters active tab (Egg Moves, Species, Learnsets, TMs, Abilities assignments, Items, Trainers factory list, Game knobs, Stats formulas)
- [x] Species sort select (`#sort`) — options: `name` (Name), `dex` (Dex No.), `usage` (Usage Tier)
- [x] Commit author input (`#author`) — persisted/passed to `/save`
- [ ] Editor password input (`#password`) — trimmed before sending; required for staff `/save`, `/deploy`, media/asset writes, tournament admin, and suggestion dismissal *(not verified live by design — write/AI production endpoint blocked in local preview; request contract & UI verified with mocked fetch)*
- [x] Undo button (`#undo`) — enabled when `undoStack.length > 0`; reverts last Egg Moves step with status confirmation
- [x] Save button (`#save.primary`) — shows pending change count (`Save N changes` or community `Submit N suggestions`), disabled when clean; triggers `commit({ deploy: false })` or `submitCommunitySuggestion()`
- [ ] Commit & Deploy button (`#deploy`) — commits deltas (last file sets `deploy: true`) or fires deploy-only `/deploy` when clean *(not verified live by design — write/AI production endpoint blocked in local preview; request contract & UI verified with mocked fetch)*
- [x] Live status readout (`#status`) — load summary (`N species, M items loaded.`), save/deploy progress, validation error summary (in `#c0392b`), and success messages (`var(--ok)`)
- [x] Community-mode header controls (`.community-only`, active when `body.community-mode` via `?mode=community` or `window.ER_EDITOR_MODE === "community"`):
  - [x] Login / Log out button (`#community-login`)
  - [x] Eligibility readout (`#community-access`, `data-state="eligible|locked|error"`)
  - [x] Hides `#author`, `#password`, `#deploy`, and staff-only tabs (`trainers`, `assets`, `addmon`, `tournaments`, `stats`)

### Navigation Tabs (`nav.tabs button[data-tab]`)
- [x] `data-tab="eggmoves"` — Egg Moves (+ dirty dot `.dot` + contextual suggestion badge `[data-sug-badge]`)
- [x] `data-tab="species"` — Species (+ dirty dot + suggestion badge)
- [x] `data-tab="learnsets"` — Learnsets (+ dirty dot + suggestion badge)
- [x] `data-tab="tms"` — TMs (+ dirty dot + suggestion badge)
- [x] `data-tab="abilities"` — Abilities (+ dirty dot + suggestion badge)
- [x] `data-tab="items"` — Items (+ dirty dot + suggestion badge)
- [x] `data-tab="trainers"` — Trainers (+ dirty dot)
- [x] `data-tab="customtrainers"` — Custom Trainers (+ dirty dot + suggestion badge)
- [x] `data-tab="assets"` — Assets
- [x] `data-tab="game"` — Game (+ dirty dot + suggestion badge)
- [x] `data-tab="addmon"` — Add a Mon
- [x] `data-tab="tournaments"` — Tournaments
- [x] `data-tab="suggestions"` — Suggestions (`#suggestion-nav-count` open/mine count badge)
- [x] `data-tab="stats"` — Stats

### Native Dialogs (`index.html`)
- [x] Community login dialog (`dialog#community-login-dialog.community-dialog`): `#community-login-form`, `#community-username`, `#community-password`, `#community-login-status[role="status"]`, `#community-login-cancel`, submit button
- [x] Community suggestion reasoning dialog (`dialog#community-reason-dialog.community-dialog`): `#community-reason-summary`, `#community-reason` (`maxlength="1200"`), `#community-reason-cancel`, submit (`value="submit"`)

---

## 2. Tab-by-Tab Functional Inventory

### 2.1 Egg Moves (`data-tab="eggmoves"`)
- [x] Responsive species card grid (`#grid`) with sprite (`SPRITE_BASE/{slug}/front.png`), name, `#dex`, usage-tier badge (`.badge.tier-OU|UU|RU|PU|NU`)
- [x] 4 egg-move inputs per card (`.slots > input.slot[list="moves-list"][data-const][data-slot]`)
- [x] Live validation border highlight on unknown move names (`MOVE_SET`); dirty card border (`.card.dirty`)
- [x] Change commit pushes undo snapshot (`pushUndoIfChanged`) for `#undo` button
- [x] Empty-state message when `#search` matches zero species
- [x] Contextual staff suggestion badge (`.sug-ent`) & inline review drawer (`.sug-ctx`, `.card.sug-open`)

### 2.2 Species (`data-tab="species"`)
- [x] Species card grid (`#grid`) respecting `#search` and `#sort` (Name / Dex / Usage Tier)
- [x] Egg tier `<select class="sp-tier" data-const>` (`Common`, `Rare`, `Epic`, `Legendary`), or `.dyn` `"not in egg pool"` readout when `s.eggTier === null`
- [x] Starter cost `<input type="number" class="sp-cost" data-const min="1" max="50" step="1">`
- [x] Dirty card indicator (`.card.dirty`) and validation (`1-50`)
- [x] Contextual suggestion badges & inline review panel

### 2.3 Learnsets (`data-tab="learnsets"`)
- [x] Two-pane Pokedex layout (`.pd`): left species sidebar (`.pd-list` with `.pd-sp`, `.sel`, `.pd-dot`, runtime battle forms included via `pokedexSpeciesUniverse()`) + right workspace (`.pd-main#pd-main`)
- [x] Species header (`.pd-head`): sprite, name, `#dex · CONST`, `battle form` / `modified` badge, Revert button (`.pd-revert[data-pdrevert]`)
- [x] Interactive evolution chain strip (`.evo-chain`, `.evo-chip`, `.evo-here`, `.evo-arrow`, `.evo-chip.dirty`) allowing one-click navigation across family members
- [x] Left column: Move palette (`.pal#pal`) with search input (`#pal-search`), type filter, category filter, and default level input (`#pal-level`)
- [x] Click or HTML5 drag-and-drop (`.pal-move[data-moveid]` -> `.ls-list[data-drop="learn"]`) to add moves
- [x] Right column: Level-up learnset list (`.ls-list`, `.ls-row`) with editable level input (`.ls-level`, `1-100`, re-sorts on `change`), `START` badge (`.ls-lv1`) for level 1, move metadata, and remove button (`.ls-del`)
- [x] Read-only state (`.pd-runtime-form`) for battle forms inheriting base species learnsets

### 2.4 TMs (`data-tab="tms"`)
- [x] Shared Pokedex sidebar (`.pd-list`) + header (`.pd-head`) + evolution chain (`.evo-chain`) + Revert button
- [x] Left column: All-moves palette (`.pal#pal`) with `#pal-search`, type filter, and category filter
- [x] Click or HTML5 drag-and-drop (`.pal-move` -> `.tm-list[data-drop="tm"]`) to add TM compatibility
- [x] Right column: Alphabetical TM list (`.tm-list`, `.tm-row[data-moveid]`) with remove button (`.tm-del`)
- [x] Read-only notice for battle forms inheriting base species TMs

### 2.5 Abilities (`data-tab="abilities"`)
- [x] Mode switcher bar (`.ability-mode-bar`, `.ability-mode-switch`): `button[data-ability-mode="assignments"]` vs `button[data-ability-mode="studio"]` (hidden via CSS `:has(+ #ability-mode-content > .ers)` while Flow Studio is open, replaced by Studio header's `Assignments` link)

#### 2.5A Classic Assignments Mode (`data-ability-mode="assignments"`)
- [x] Shared Pokedex sidebar (`.pd-list`), header (`.pd-head`), evolution chain (`.evo-chain`), Revert button
- [x] Two groups (`.abil-group-title`, `.abil-slots`):
  - [x] **Abilities**: `ability1`, `ability2`, `hidden` (`.hidden-slot` dashed border)
  - [x] **Innates (ER passives)**: `innate0`, `innate1`, `innate2` (`.hidden-slot`)
- [x] Each slot (`.abil-slot`): searchable combobox (`input.abil-input[data-slot]`, `.abil-drop[data-slot]`, up to 60 matches by name or description including custom Studio abilities via `fullAbilityCatalog()`), plus current name & description readout (`.abil-cur`, `.acur-name`, `.acur-desc`)
- [x] Read-only disabled state on runtime battle forms

#### 2.5B Ability Studio — Flow / Turn Board View (`.ers`, `ability-studio-shell.js` + `ability-studio-board.js` + `ability-studio-core.js` + `ability-studio-blueprint.js` + `ability-studio-model.js`)
- [x] **Studio Header (`.ers .sh`)**:
  - [x] Home view: title (`Ability Studio`), live search / command palette input (`.ask`), `+ New ability` (`[data-act="new"]`), `Assignments` (`[data-act="classic"]`), overflow menu (`[data-act="more"]`), `Save as new ability` primary action (`.save[data-act="save"]`) with pending count
  - [x] Workspace view: Back to Home (`[data-act="home"]`), inline editable ability name (`.ers-nm`), metadata line (`#id`, rule count, Pokémon holder chips + count pill opening `mons` side tab), single **Checks** status pill (`.sh .pill[data-tab="checks"]` showing `All good` / `Worth a look · N` / `Can’t save yet · N`), `Undo` (`[data-act="undo"]`), `Assignments` (`[data-act="classic"]`), overflow menu (`[data-act="more"]` — Duplicate ability, Review changes, Revert, Open classic blueprint view, Delete saved), `Save as new ability` (`.save`)
- [x] **Home Index (`.ers .ers-view.home`)**:
  - [x] State filter chips (`[data-act="fstate"][data-s="all|changed|partial|saved"]`): All abilities, Changed by me, Not fully built from blocks, Saved new abilities (`tr[data-key]` rows)
  - [x] Moment/group filter chips (`[data-act="fgroup"]`): Entry and exit, Turn, Attacking, Being hit, Field, Stat stages, Move flow, Damage and power, Stats, Type, Prevents things, Always on
  - [x] Sortable table (`table.tbl.idx`, `tr[data-act="open"]`): Ability name + moment dots + `#id`, What players read, Rules count, Pokémon holder count, Built from blocks status (`Built from blocks` / `Partly` / `Custom`)
- [x] **Workspace — "What players read" (`.idt`)**:
  - [x] Editable in-game text box (`.idt-box`, `.ers-desc`, `500` char counter `.cnt`)
  - [x] Highlight mirror layer (`.idt-mir mark`) marking phrases tied to the currently selected rule
  - [x] `Write it from the rules` button (`[data-act="write-text"]`) generating a plain draft from current rules
- [x] **Workspace — Toolbar (`.lt`)**:
  - [x] AI Composer bar (`.c-bar`, `.ers-aigo` prompt input + `Build` button) streaming step-by-step draft proposals via `er-ability-ai` Worker, with diff review tray (`.c-tray`, `[data-act="draft-apply"]`, `[data-act="draft-discard"]`)
  - [x] **Try it** simulator bar (`[data-try]` scenario selector, `[data-act="bd-play"]` / Replay / Stop): sweeps animated playhead (`.bd-ph`, `@keyframes ers-sweep`) across columns and lights firing rule cards (`.card.f-yes`, `.card.f-roll`, `.card.f-maybe`, `.card.f-no`)
- [x] **Workspace — Turn Board (`.stage.dir-B`)**:
  - [x] 9 turn-order station columns (`.bc[data-station]`): `enter`, `turnStart`, `move`, `damage`, `hit`, `faint`, `turnEnd`, `leave`, `always`
  - [x] Empty stations collapse to compact rails; populated columns expand to display rule cards
  - [x] Rule cards (`.card[data-rule]`): header line (`.cd-w`, drag handle for cross-station move), visual stat/effect tiles, plain-language phrase (`.cd-ph`) with clickable value tokens, interactive chance ring (`.cd-ch`) opening numeric popover, follow-ups row (`.in-fu` / locked follow-ups), status badge (`Built from blocks` / `Partly`), rule menu (`[data-act="rmenu"]` -> Duplicate `[data-act="rdup"]`, Delete `[data-act="rdel"]`, Move moment `[data-act="bd-move"]`)
  - [x] Click-to-place & pointer-drag placement: compatible columns glow (`.bc.ok`, `@keyframes ers-glow`) with drop target (`.bc-drop`, `.ers.dragging .bc.over`), drag ghost (`.dghost`), incompatible columns dim (`.bc.no`) with explanatory `title` tooltip (>10 chars)
  - [x] Empty state (`.bd-empty`) for blank new abilities
- [x] **Workspace — Bottom Effect Palette Dock (`.dock`)**:
  - [x] Persistent dock (survives re-renders with search & scroll preserved) + Collapse/Hide toggle (`[data-act="bd-min"]`)
  - [x] Mode tabs (`[data-act="bd-tab"]`): `Effects` (all blocks) vs `From an ability` (borrow/copy rules from any existing ability, `[data-act="bd-donor"]`, `[data-act="bd-copyall"]`)
  - [x] Search box (`input[data-dk]`) + category filter chips (`[data-act="bd-cat"]`: All, Stats, Status conditions, Damage, Healing, Weather & terrain, Types & immunities, Moves, Switching, Items, Form changes, etc.)
  - [x] Draggable / clickable effect tiles (`.ef[data-ef="b:..."]`)
- [x] **Workspace — Right Side Panel (`.side.open`, `.side-p#ers-sp`, `.side-h h3`, `[data-act="tab-close"]`)**:
  - [x] **Rule Inspector (`.ins`)**: rule header + badge, plain sentence summary, "Start from" preset chips (`.from .chip`), WHEN moment picker (`[data-act="when"]`), ONLY IF conditions list (`[data-act="cadd"]`, `[data-act="cdel"]`, `[data-act="cnot"]`, `[data-act="cparam"]`), WHAT IT DOES typed controls (stat chips `.ch[data-v]`, steppers `[data-act="bd-step"][data-d]`, segmented controls `.seg [data-v]`, chance slider `[data-bd-chance]`, dropdowns/toggles), Advanced settings accordion (`[data-act="bd-adv"]`), Follow-ups (`.in-fu`), "Turn into editable blocks" Unpack button (`[data-act="unpack"]`) with order/inheritance safety explanation
  - [x] **Pokémon Panel (`mons`)**: Holders grouped by slot (Ability 1/2, Hidden, Innates) with sprite chips (`[data-act="mon"]`), `+ Give it to a Pokémon` (`[data-act="give"]`), and real-run pick-rate bars (when `stats` loaded)
  - [x] **Checks Panel (`checks`)**: Error/warning/info checks (e.g. text-vs-rule mismatch, missing description, duplicate keys), "What the rules really do" plain summary, "How other abilities and moves treat it" behavior flags (`[data-act="flag"]`)
- [x] **Floating Surfaces**:
  - [x] Contextual popovers (`.pop`) for numeric/select/text/list/chance/when/condition edits (with focus trap & viewport clamping)
  - [x] Changes review drawer (`.drawer` / `[data-act="changes"]`, `[data-act="close-drawer"]`) showing line-by-line diffs of pending custom abilities
  - [x] Command palette dropdown under `.ask` (keyboard navigable)
  - [x] Toast notifications

#### 2.5C Legacy / Classic Blueprint & Composition Builder View (`ability-studio.js`, `composition-builder.js`, `ability-studio.css`)
- [x] Accessible as fallback or when `studioView` is classic / via tests (`author-golden-recipes.mjs`, `composition-builder.test.ts`, `unpack-*.test.ts`)
- [x] Sidebar list of custom abilities + `+ New ability` (`[data-as-action="new-ability"]`), name input (`[data-as-field="name"]`), description, flags, AI assistant panel
- [x] V2 Composition Builder (`.cb-section`):
  - [x] `+ Add rule` (`[data-cb-action="add-rule"]`, `.cb-add-rule`), per-rule card (`.cb-rule[data-cb-rule]`) with key input (`[data-cb-field="key"]`), 3-column layout (`.cb-col`: WHEN / IF / DO)
  - [x] Live natural-language rule sentence (`.cb-sentence`), safety lines (`.cb-safety-line`, `.cb-safety-tag`, `.cb-also`, `.cb-info` popover `.cb-popover`), validation errors (`.cb-error`)
  - [x] Nested condition groups (`.cb-group`, `[data-cb-group]`: ALL / ANY / NOT, `.cb-connector`, `.cb-adders`, add/remove/reorder controls)
  - [x] Searchable block picker (`[data-cb-picker]`, `[data-cb-search]`, `.cb-pick:not([disabled])`) with slot-compatibility filtering and `showAll` toggle
  - [x] Typed parameter controls (`[data-cb-param]`)
- [x] Component rules (`.as-component-card`, `.cb-badge-package`), Unpack button, included abilities search, legacy modifiers & drag-and-drop reordering

### 2.6 Items (`data-tab="items"`)
- [x] Wide card grid (`#grid.wide`) filtered by `#search`
- [x] Item name + raw enum key + `.dyn` `"dynamic weight"` badge (with tooltip) when `it.weight === null`
- [x] Tier `<select>` (`COMMON`, `GREAT`, `ULTRA`, `ROGUE`, `MASTER`)
- [x] Weight `<input type="number">` (`0-1000`; placeholder `dyn` for dynamic items; clearing sends `null` to restore dynamic weight)
- [x] ER max-stack cap input (for items in `ER_MAX_STACK_BASE`, clearing sends `null`)
- [x] Dirty border (`.card.dirty`) & contextual suggestion review overlay

### 2.7 Trainers (`data-tab="trainers"`)
- [x] **Battle frequency** section (`.section`, `table.knob-table`): Elite & Hell rows x `trainerCadence` (`1-50`) & `factoryTeamPct` (`0-100`) with help badges (`.qm`), `default` / `overridden` badges, and per-knob reset button (`.tr-reset`)
- [x] **Battle Factory species** section: filter chips (`[data-facfilter="all"]`, `[data-facfilter="excluded"]`) with live counts
- [x] Factory species grid (`.factory-list`, `.factory-wrap`, `.factory-item[data-facopen]`): sprite, name, set count + `(edited)` indicator + caret, pool toggle button (`button.toggle[data-facconst]` `IN POOL` / `EXCLUDED`, `.out` grayscale state, `.dirty` border)
- [x] **Expandable 4-move Factory Set Editor** (`.set-panel`):
  - [x] Per-set row (`.set-row[data-setconst][data-setidx]`): 4 move inputs (`input.set-move[list="moves-list"]` with live `MOVE_SET` validation), ability slot select (`select.set-slot` Ability 1-3), delete set button (`.set-del`)
  - [x] Set actions (`.set-actions`): `+ add set` (`.set-add`), `shipped` / `edited` badge, `shipped sets` reset button (`.set-reset`, emits `null` override)

### 2.8 Custom Trainers (`data-tab="customtrainers"`)
- [x] **Global spawn-density panel**: `#ctr-density-window` (`windowSize`) & `#ctr-spawnchance` / window chance (`er-custom-trainers-config.json`), serialized only when changed
- [x] **Trainer selector strip**: cards (`.ctr-open`, `.on`, `.dirty`) with name, `#id`, lazy atlas-cropped trainer sprite (`.ctr-card-sprite`), and team preview icons (`.ctr-card-team`, `.ctr-card-mon .ctr-pokemon-frame`), plus `+ New trainer` / Duplicate / Delete controls
- [x] **Two-column layout (`.ctr-layout`)**: main form (`.ctr-layout-main`, `.ctr-form`) + sticky right live preview panel (`.ctr-preview-panel`, `.ctr-preview-sec`, `.ctr-preview-h`, `.ctr-preview-mon`, `.ctr-preview-effect`, `.ctr-preview-bgm`, `.ctr-bgm-live`)
- [x] **Identity fieldset (`.ctr-sec`)**: Name (`#ctr-name`, max 24), read-only Id (`#ctr-id`), Battle class (`#ctr-class`), Uploaded art (`#ctr-sprite`), **Browse...** visual sprite picker modal (`#ctr-browse-class` -> `.ctr-modal-overlay`, `.ctr-modal`, `.ctr-modal-filter`, `.ctr-modal-grid`, `.ctr-modal-cell`, `.ctr-modal-close`), Gender radio picker (`.ctr-gender-radio`, shown only for gendered classes), Battle music picker (`#ctr-bgm`, `#ctr-bgm-play`, `#ctr-bgm-stop` shared audio preview), Intro/Defeat/Victory dialogue inputs (`#ctr-intro`, `#ctr-defeat`, `#ctr-victory`, max 200), Trainer sprite effect aura (`#ctr-effect` + swatch `.ctr-shiny-dot`)
- [x] **Spawn gates fieldset**: Difficulties checkboxes (`.ctr-diff`: youngster/ace/elite/hell), Min/Max wave (`#ctr-minwave`, `#ctr-maxwave`), Endless toggle, Battle type (`single`/`double`/`triple`), Weight (`#ctr-weight`, migrates legacy `spawnChance`), Challenge exclusivity (`#ctr-challenge`), conditional Value (`#ctr-challenge-value`), Named preset picker (`#ctr-challenge-preset`)
- [x] **Team editor (1-6 collapsible `.ctr-member` slots, `.ctr-mem-sum`)**:
  - [x] Slot probability (`.ctr-slotchance`, slots 2-6 only) & Weighted toggle (`.ctr-weighted`) revealing possibility stepper (`.ctr-var-ctrls`, `.ctr-var-add`, `.ctr-var-del`, `.ctr-var-weight`, odds display `.ctr-var-odds`)
  - [x] Copy member control (into another slot or as a weighted possibility)
  - [x] Searchable species combobox (`.ctr-species`, `.ctr-species-drop`, `.ctr-species-opt`) supporting all runtime forms + display-name aliases
  - [x] Optional Fusion partner toggle (`.ctr-fusion-on`), fusion species combobox (`.ctr-fusion-species`), and live fused sprite + generated name preview (`.ctr-fusion-preview`, `.ctr-fusion-name`)
  - [x] Ability slot select, Nature, Level/IV/modifier fields, 4 Move inputs (`.ctr-move` with `RLA`/`RLNA` tokens atop datalist, fusion move-pool union legality gate, sanity-off toggle, `.ctr-move-err`)
  - [x] Held items (`.ctr-held-item` with `#helditems-list` categorized datalist)
  - [x] Vitamins grid (`.ctr-vitamin-grid`, 6 stats clamped)
  - [x] Shiny Lab look picker (per-category selects, `.ctr-shiny-name`, `.ctr-shiny-swatch`, `.ctr-shiny-dot`)
  - [x] Insanity mode override (`.ctr-insanity`, `.ctr-insanity-on`, `.ctr-insanity-ability`, `.ctr-insanity-innate` searchable by name -> serialized as `AbilityId`)
  - [x] Live validation warnings (`.ctr-warn`, BST cap checks) and notes (`.ctr-note`)
- [x] Contextual suggestion strips (`.sug-strip`) for both new-trainer proposals and edits

### 2.9 Assets (`data-tab="assets"`)
- [x] Two-column layout (`.asset-grid`, `.asset-panel`): **Battle music** (left) & **Trainer sprites** (right)
- [x] **Battle music**:
  - [x] Source switcher (`.asset-source-tabs`, `[data-media-source="youtube|upload"]`) toggling `.asset-source-pane[hidden]`
  - [ ] YouTube pane: `#asset-media-urls` textarea, Key prefix, Staff name, checkboxes (Split chapters/timestamps, Require Creative Commons, Deploy staging, Rights confirmation), `Queue import` primary button, `Refresh jobs` button + `.asset-jobs` list *(not verified live by design — write/AI production endpoint blocked in local preview; request contract & UI verified with mocked fetch)*
  - [x] Direct upload pane: file input (`#asset-media-file`, `#asset-media-file-name`), `#asset-upload-prefix`, `#asset-upload-artist`, `#asset-upload-license`, `#asset-upload-attribution`, `#asset-upload-rights`, progress bar (`#asset-upload-progress`, `#asset-upload-progress-label`), multipart R2 upload with abort handling
  - [x] Music catalog (`.asset-catalog`, `.asset-track`): track title, license badge (`.license.cc-by|cc0|original|youtube-standard|unknown`), key, Play/Stop preview button
- [x] **Trainer sprites**:
  - [x] Label, Key (`#asset-sprite-key`), Classification (`#asset-sprite-kind`), Tags (`#asset-sprite-tags`), M/F pair checkbox (`#asset-sprite-gendered`), License (`#asset-sprite-license`), Artist (`#asset-sprite-author`), Source URL (`#asset-sprite-source`)
  - [x] File pickers (`#asset-file-single`, `#asset-file-m`, `#asset-file-f`) with client-side transparent tight-crop PNG atlas generation + dual preview panes (`#asset-preview-a`, `#asset-preview-b`, `[data-asset-sprite-preview]`)
  - [ ] Rights confirmation (`#asset-sprite-rights`), Deploy staging (`#asset-sprite-deploy`), `Process and upload` button (`#asset-upload-sprite`) *(not verified live by design — write/AI production endpoint blocked in local preview; request contract & UI verified with mocked fetch)*
  - [x] Uploaded art catalog (`.asset-sprite-track`, `.asset-sprite-thumbs`, `.asset-sprite-thumb`, `button[data-asset-sprite]` "Use" button jumping to Custom Trainers)

### 2.10 Game (`data-tab="game"`)
- [x] 62+ validated balance knobs from `editor/data/balance-knobs.json`, grouped into `.section` cards and filtered by `#search` (matches label, key, or group)
- [x] Per-knob row (`.knob-row2`, `.dirty`): label + description + key, typed editor:
  - [x] Numeric inputs (`.bal-num`) with min/max/step validation
  - [x] Monospace text/array inputs (`.bal-text`) for tier arrays (e.g. shiny/candy/voucher curves I-X)
  - [x] Key-value map editors (`.map-rows`, `.map-row`, `.bal-map`)
- [x] Override vs default status badge, warning badge (`.warn-badge`), reset-to-default action (emits `null`), and double-validation footer hint
- [x] Contextual suggestion badges & inline review panel

### 2.11 Add a Mon (`data-tab="addmon"`)
- [x] Existing custom mons selector (`.mon-list`, `.mon-edit[data-monconst]`) loading into form for updates
- [x] Mon editor form (`.mon-form`):
  - [x] Identity fieldset: Name (`#mon-name`, max 30), auto-assigned read-only Id (`#mon-id`, `60001+`), Sprite folder (`#mon-slug`), Type 1 (`#mon-type1`), Type 2 (`#mon-type2`), Catch rate (`#mon-catch`)
  - [x] Base stats fieldset: HP/Atk/Def/SpA/SpD/Spe (`.mon-stat[data-stat]`, `1-255`) + live BST total (`#mon-bst`)
  - [x] Abilities fieldset: 3 Active (`#mon-ab1..3`) + 3 Innate (`#mon-in1..3`) with `abilities-list` datalist
  - [x] Starter & eggs fieldset: Egg tier (`#mon-eggtier`), Cost (`#mon-cost`, `1-50`), 4 Egg moves (`.mon-egg`, `moves-list`)
  - [x] Level-up moves textarea (`#mon-levelmoves`, `"level: MOVE_NAME"` format)
  - [x] **Sprites & Shiny Studio**: file pickers (`#mon-file-front`, `#mon-file-back`, `#mon-file-shinyf`, `#mon-file-shinyb`), Hue slider (`#mon-hue` `0-359 deg`, `#mon-hue-val`), canvas previews (`#mon-previews`, `.sprite-slots`, `.sprite-slot canvas`) auto-generating Tier 1 (if not uploaded) + Tier 2 (+120 deg) + Tier 3 (+240 deg) front/back sprites + single-frame atlas JSONs
  - [x] Actions: `Save mon` (`#mon-save` — uploads assets to `er-assets` via `/upload-assets` then commits `er-custom-mons.json` via `/save`), `New blank mon` (`#mon-clear`), status (`#mon-status`)

### 2.12 Tournaments (`data-tab="tournaments"`)
- [x] Auth row (`.tour-tokrow`): optional session token (`#tour-token`, stored in `localStorage["er-tournament-token"]`), `Refresh` (`#tour-refresh`), error banner (`.tour-err`)
- [x] Create tournament form (`.tour-form`): Basics (`#tc-name`, `#tc-cap`, `#tc-window`, `#tc-closeat`), Format (`#tc-battle` singles/doubles/triples, `#tc-series` single/bo3/bo5), Reward pool editor per place (Champion, Runner-up, etc., type-selectable rows `.tour-reward-row` with `.rw-type`), `Create` (`#tour-create`)
- [x] Tournament list (`.tour-list`, `.tour-item`) with status pill (`.tour-state.registration|in_progress|complete|cancelled`)
- [x] Tournament detail view: Back button (`.tour-back`), participant table (`.tour-table`, `.tour-kick`), lifecycle/admin actions (`.tour-actions`), reward pool editor (`te` prefix)

### 2.13 Suggestions & Community Mode (`data-tab="suggestions"`, `editor/suggestions.js`, `editor/community-mode.js`)
- [x] **Staff Review Mode** (default when not `community-mode`; demo seed via `?suggestion-demo`):
  - [x] Split layout (`.sug-shell`): Aggregate inbox (`.sug-index`) + right inspector (`.sug-inspector`)
  - [x] Toolbar (`.sug-toolbarline`): status filter (`Open`, etc.), search filter, `Show ignored` checkbox, `Refresh` button
  - [x] Collapsible per-tab groups (`.sug-group`, `.sug-group-head`, `.sug-groupheadbadge`) with selectable rows (`.sug-rowitem`, `.active`, `.sug-radio`, status pill, author avatar, `Review in <Tab>` jump button `.sug-goto`)
  - [x] Inspector (`.sug-inspector`): target summary, reasoning quote (`.sug-quote`), `[data-sug-action="approve"]` (`Approve & stage` — calls `/suggestions/approve` WITHOUT requiring editor password, disables on submit to prevent double-submit, stages into `erAppBridge.applyChanges`), `[data-sug-action="dismiss"]` (`Dismiss` — requires `#password`), error alert (`[role="alert"]`, `.sug-review-error`), author stats grid (`.sug-stats` — achievement points, runs won, ribbons, shiny species, highest damage, unique relics), `Ignore <author> on this device` (`.sug-ignore`)
  - [x] **Contextual review across tabs**: magenta counter badges on tabs (`[data-sug-badge]`) and individual entities (`.sug-ent`), opening bounded inline review panels (`.sug-ctx` or floating `.sug-review-drawer` on Pokedex tabs) with before -> after diffs (`.sug-row`, `.sug-old`, `.sug-new`), new-trainer preview grid (`.sug-preview`), Approve/Dismiss, and Next suggestion navigation (`.sug-next`)
- [x] **Community Player Mode** (`?mode=community`, demo via `?mode=community&demo`):
  - [x] Login with game account (`#community-login-dialog` -> `/account/login`), eligibility check (`/community/editor-suggestions/eligibility` — requires >= 50% of Redux-only achievements)
  - [x] Submitting edits opens `#community-reason-dialog` and posts bounded delta + projected baseline to `/community/editor-suggestions`
  - [x] "My Suggestions" tab (`.mine-suggestions`): status filter pills (`.mine-filters`: All, Pending, Approved, Applied, Rejected, Withdrawn), expandable diff cards (`.mine-suggestion-card`, `.mine-suggestion-diff`), and `Withdraw` action (`.mine-withdraw` -> `/community/editor-suggestions/withdraw`)

### 2.14 Stats (`data-tab="stats"`)
- [x] Observed balance band (`.stats-shell`, `.stats-band`): window selector toolbar (`.stats-toolbar`, `#stats-patch-window` keeping current patch separate from rolling windows / previous patches), KPI metric cards (`.stats-metrics`, `.stats-metric`), observed data tables (`.stats-table`)
- [x] Formula catalog band (`.formula-grid`, `.formula-row`, `.operation-grid`): grouped formulas with monospace code blocks, notes, and clickable knob chips (`button[data-formula-knob]`) that jump directly to the Game tab filtered to that knob

---

## 3. Keyboard Shortcuts Inventory

- [x] **Custom Trainers species combobox (`app.js:4142`)**: `Escape` closes dropdown; `Enter` / `ArrowDown` navigates/selects option
- [x] **Suggestions review (`suggestions.js:502`)**: keyboard navigation / activation on suggestion rows & contextual controls
- [x] **Ability Studio Flow Shell (`ability-studio-shell.js:2384-2485`)**:
  - [x] Global `.ask` palette input: `ArrowDown` / `ArrowUp` move selection, `Enter` opens first ability (on Home) or runs highlighted command, `Escape` clears query & closes palette
  - [x] AI prompt input (`.c-bar input`): `Enter` submits draft, `Escape` blurs input
  - [x] Global inside `.ers` (when not typing in form controls):
    - [x] `Tab`: focus trap inside open `.pop` popover
    - [x] `Escape`: closes in priority order -> open `.pop` popover -> open drawer (`drawerKind`) -> discards active AI draft -> deselects selected rule (`state.sel`) -> closes open side tab (`ui.tab`)
    - [x] `Ctrl+Z` / `Cmd+Z`: triggers `S.undo()` (with toast `"Nothing to undo."` when empty)
    - [x] `Enter`: applies completed AI draft when ready & valid; activates non-button `[data-act][tabindex]` elements (`Enter` or `Space`)
  - [x] Inside popovers (`numPop`, `textPop`, `listPop`): `Enter` confirms/picks, `ArrowDown` / `ArrowUp` walks list items
- [x] **Ability Studio Turn Board (`ability-studio-board.js:752, 1211`)**:
  - [x] `Escape`: cancels active click-to-place mode (`placing`) cleanly leaving no partial rule behind
  - [x] `Enter` inside palette search (`input[data-dk]`): picks / focuses first matching effect
- [x] **Ability Studio Legacy / Composition Builder (`ability-studio.js:1192`, `composition-builder.js:1870`)**:
  - [x] `Escape`: closes open runtime move search or composition block picker (`[data-cb-picker]`)
  - [x] `ArrowDown` / `ArrowUp`: navigates search results / picker items
  - [x] `Enter`: picks first usable result in `[data-cb-search]` or active runtime search item

---

## 4. Network Calls & Data Contracts

### Static & Live Read URLs
- [x] Bundled static JSONs in `./data/`: `species.json`, `all-species.json`, `moves.json`, `moves-rich.json`, `items.json`, `held-items.json`, `trainers.json`, `trainer-classes.json`, `trainer-fx.json`, `learnsets.json`, `tm-learnsets.json`, `abilities.json`, `abilities-rich.json`, `species-abilities.json`, `species-forms.json`, `evolutions.json`, `balance-knobs.json`, `formulas.json`, `bgm.json`, `shiny-effects.json`, `challenge-presets.json`, `challenge-values.json`, `ability-primitives.json`, `ability-mechanics.json`, `ability-components.json`, `vocabulary.json`, `blocks.json`, `gates.json`, `instances.json`, `studio-icons.json` + `studio-icons.webp`
- [x] Live overrides from `LIVE_BASE` (`https://raw.githubusercontent.com/Heraklines/elite-redux/feat/elite-redux-port/src/data/elite-redux` in prod, or `../src/data/elite-redux` under `?demo`):
  1. `er-egg-moves.json` (`egg-moves`)
  2. `er-species-tuning.json` (`species-tuning`)
  3. `er-item-tuning.json` (`item-tuning`)
  4. `er-trainer-tuning.json` (`trainer-tuning`)
  5. `er-balance-tuning.json` (`balance-tuning`)
  6. `er-custom-mons.json` (`custom-mons`)
  7. `er-learnsets.json` (`learnsets`)
  8. `er-tm-learnsets.json` (`tm-learnsets`)
  9. `er-species-abilities.json` (`species-abilities`)
  10. `er-custom-trainers.json` (`custom-trainers`)
  11. `er-custom-trainers-config.json` (`custom-trainers-config`)
  12. `er-custom-trainer-sprites.json` (`custom-trainer-sprites`)
  13. `er-custom-abilities.json` (`custom-abilities`)
- [x] CDN media & stats reads:
  - [x] Pokemon sprites: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/images/pokemon/elite-redux/{slug}/...`
  - [x] Trainer atlases: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/images/trainer/...`
  - [x] BGM audio: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/audio/bgm/...`
  - [x] Usage tiers: `https://cdn.jsdelivr.net/gh/Heraklines/er-assets@main/usage-tiers.json`
  - [x] Balance observations & species stats: `https://er-stats.pages.dev/data/balance-observations.json` & `species-stats.json` (local fallback under `?demo`)
  - [x] Google Fonts: `Pixelify Sans` (loaded lazily on first Flow Studio open; graceful monospace fallback offline)

### Worker Write / Admin Endpoints (NEVER call real endpoints in preview/tests!)
- [x] **`er-editor-api.heraklines.workers.dev`** (`WORKER_URL` — neutralized to `/preview-api/*` on preview server):
  - [x] `POST /save` — `{ password, file, delta, author, deploy, baselines? }` (additive merge; `null` deletes override; `custom-trainers` includes per-trainer `baselines` SHA hashes & applies server `idRemap`/`keyRemap`/`conflicts`)
  - [x] `POST /deploy` — `{ password }`
  - [x] `POST /upload-assets` — Add-a-Mon sprites + atlas JSONs to `Heraklines/er-assets`
  - [x] `POST /import-media` — YouTube URL/playlist BGM import job
  - [x] `POST /media-upload/start`, `PUT /media-upload/:id/parts/:n?uploadId=...`, `POST /media-upload/complete`, `POST /media-upload/abort` — multipart direct audio/video upload to R2
  - [x] `GET /media-jobs` — media import job statuses
  - [x] `POST /upload-trainer-sprite` — transparent cropped trainer PNG atlas + metadata
  - [x] `POST /suggestions/approve` — `{ id }` (no password required; server validates & marks approved)
- [ ] **`er-ability-ai.heraklines.workers.dev`** (`ABILITY_AI_URL` or `http://localhost:8787` on localhost): streaming AI ability blueprint generation/cancellation *(not verified live by design — write/AI production endpoint blocked in local preview; request contract & UI verified with mocked fetch)*
- [x] **`er-save-api.heraklines.workers.dev`**:
  - [x] `POST /account/login`
  - [x] `GET /community/editor-suggestions/eligibility`, `GET /mine`, `POST /`, `POST /withdraw`
  - [x] `GET /community/editor-suggestions/counts`, `GET /staff/list`, `POST /staff/review`
- [x] **`er-telemetry.heraklines.workers.dev`** (`TOURNAMENT_URL`): tournament CRUD, participant kick, lifecycle actions

### Delta, Override & Blueprint Round-Trip Contracts
- [x] Additive delta semantics: absent keys leave vanilla/shipped values untouched; explicit `null` deletes an override (item weight/stack, trainer knob/factory sets, balance knob/map entry, custom trainer deletion)
- [x] Per-trainer concurrent merge contract (`custom-trainers-merge.test.ts`): per-trainer baseline hashes only for modified loaded trainers; server-assigned monotonic IDs (`70001+`); conflict keeps dirty trainer un-advanced while advancing clean saves
- [x] Ability Studio blueprint round-trip (`ability-studio-blueprint.js`, `ability-studio-flow.test.ts`):
  - [x] Authored abilities use IDs `20000+` under `deltas["custom-abilities"]` (`er-custom-abilities.json`)
  - [x] Untouched existing ability uses `includes`; modified parameter uses `componentRules` + `parameterOverrides`; changed trigger/condition/unpacked/new composable rule emits V2 `composition` (`version: 2`); non-representable rules are carried through unchanged
  - [x] `fromBlueprint` -> rename only -> `toBlueprint` produces identical non-name payload; `markSaved()` resets pending delta to empty
  - [x] Global JS bridges preserved: `window.erAppBridge`, `window.erAbilityStudio`, `window.erCompositionBuilder`, `window.erAbilityStudioModel`, `window.erAbilityStudioCore`, `window.erAbilityStudioBlueprint`, `window.erAbilityStudioShell`, `window.erAbilityStudioBoard`, `window.communityMode`, `window.communitySuggestions`

---

## 5. Test-Pinned Selectors, Contracts & Layout Invariants

### 5.1 Ability Studio Flow Layout & Interactions (`ability-studio-flow-layout.mjs`, `ability-studio-flow.browser.test.ts`)
- [x] **HARD LAYOUT INVARIANTS (checked across EVERY ability at `1280x800` and 1-in-20 sample at `1440x900` with first rule open in inspector):**
  - [x] `.ers .side.open` is present and contains `.ins`
  - [x] Every `.ers .stage .card` fits inside its `.bc` (`box.left >= col.left - 0.5`, `box.right <= col.right + 0.5`) and has no horizontal clip (`card.scrollWidth <= card.clientWidth + 1`)
  - [x] `.ers .stage` right edge `<= side.left + 0.5` (never under inspector)
  - [x] `.ers .ers-desc` right edge `<= side.left + 0.5` (never under inspector)
  - [x] `.ers .dock` exists, `dock.bottom <= innerHeight + 0.5`, `dock.right <= side.left + 0.5`
  - [x] `document.documentElement.scrollWidth <= innerWidth` (zero horizontal page scroll)
  - [x] `document.documentElement.scrollHeight <= innerHeight + 1` (zero vertical page scroll!)
- [x] **HARD MOTION INVARIANTS:**
  - [x] Without reduced motion: `.ers .bc.ok` `animationName === "ers-glow"`; `.ers .bd-ph` `display/animationName === "block/ers-sweep"`
  - [x] With `prefers-reduced-motion: reduce`: `.ers .bc.ok` `animationName === "none"`; `.ers .bd-ph` matches `/^none/`
- [x] **Pinned Selectors & Exact Copy:**
  - [x] `[data-tab='abilities']`, `[data-ability-mode='studio']`
  - [x] `.ers .ers-view tr[data-act='open']`, `.ers tr[data-key="..."]`, `.ers [data-act='home']`, `.ers [data-act='new']`, `.ers [data-act='fstate'][data-s='saved']`
  - [x] `.ers .card`, `.ers .card .cd-w` (drag handle), `.ers .card[data-rule]:last-of-type [data-act='rmenu']`, `.ers .pop [data-act='rdel']`
  - [x] `.ers .ins`, `.ers .ins .in-fu`, `.ers .ins .from .chip` (text matching `/Speed ▲1 on me/`), `.ers .ins .ch[data-v='ATK']`, `.ers .ins [data-act='bd-step'][data-d='1']` / `[data-d='-1']`, `.ers .ins .seg [data-v='No']` / `[data-v='Yes']`
  - [x] `.ers .dock .ef[data-ef="b:..."]`, `.ers .bc.ok`, `.ers .bc.no` (`title` attribute length > 10), `.ers .bc[data-station='enter']`, `.ers .bc[data-station='...'] .bc-drop`, `.ers .dghost`, `.ers.dragging .bc.over`
  - [x] `.ers .sh .pill[data-tab='checks']` (count === 1; text ends with `Can’t save yet · ${warn}`), `.ers [data-act='write-text']`, `.ers .side-h h3` (exact text `"Checks"`)
  - [x] `.ers .ers-nm` (ability name input)
  - [x] `.ers [data-try]`, `.ers [data-act='bd-play']`, `.ers .card.f-roll, .ers .card.f-yes, .ers .card.f-maybe`

### 5.2 Ability Studio Unit & Battle Tests (`ability-studio-flow.test.ts`, `ability-studio-battle.test.ts`, `ability-studio-model.test.ts`, `ability-studio-saved-packages.test.ts`)
- [x] Selectors: `.ers`, `.ers .sh`, `.ers .sh .save`, `.ers .sh .pill.st.chg`, `.ers .stage .bc`, `.ers .bd-empty`, `.ers .attn`, `.ers .card .cd-ph`, `.ers .card[data-rule=...] .cd-ch`, `.ers .card[data-rule=...] .cd-ph [data-act=...]`, `.ers .pop`, `.ers .tk-more`, `.ers .dock input[data-dk]`, `.ers .ins .built`, `.ers .ins .chips .ch[data-v=...]`, `.ers .ins [data-bd-chance]`, `.ers .side-p`, `.ers .c-err`, `.ers .ers-aigo`
- [x] `ability-studio-page.ts` script & CSS harness contract: loads `composition-builder`, `ability-studio-model`, `ability-studio-core`, `ability-studio-blueprint`, `ability-studio-shell`, `ability-studio-board`, `ability-studio` plus `ability-studio-flow.css` and `ability-studio-board.css` in order

### 5.3 Composition Builder, Golden Recipes & Unpack Tests (`composition-builder.browser.test.ts`, `author-golden-recipes.mjs`, `composition-builder.test.ts`, `rendered-labels.test.ts`, `unpack-*.test.ts`)
- [x] Selectors: `[data-as-action='new-ability']`, `[data-as-field='name']`, `.cb-section`, `[data-cb-action='add-rule']`, `.cb-add-rule`, `.cb-rule[data-cb-rule]`, `[data-cb-field='key']`, `.cb-rule .cb-col`, `.cb-if`, `.cb-do`, `.cb-adders [data-cb-action='open-picker']`, `.cb-group`, `.cb-group-body`, `[data-cb-group]`, `[data-cb-node]`, `[data-cb-param]`, `[data-cb-picker]`, `[data-cb-search]`, `.cb-pick:not([disabled])`, `.cb-sentence`, `.cb-connector`, `.cb-error`, `.cb-safety-line`, `.cb-safety-line .cb-info`, `.cb-safety-tag`, `.cb-also .cb-safety-tag`, `.cb-popover`, `.as-component-card .cb-badge-package`
- [x] Rendered labels invariant (`rendered-labels.test.ts`): default block labels must fit the picker (`<= 60` characters) and read as plain sentences

### 5.4 Custom Trainers, Assets, Move Palette & Suggestions Tests
- [x] **Custom Trainers (`custom-trainers-editor.smoke.test.ts`)**: `#search`, `#helditems-list`, `#ctr-sprite-preview`, `#ctr-bgm`, `#ctr-challenge`, `#ctr-challenge-preset`, `#ctr-challenge-value`, `#ctr-class`, `#ctr-defeat`, `#ctr-density-window`, `#ctr-effect`, `#ctr-intro`, `#ctr-spawnchance`, `#ctr-victory`, `#ctr-weight`, `.ctr-layout`, `.ctr-layout-main`, `.ctr-preview-panel`, `.ctr-preview-h`, `.ctr-preview-mon .ctr-pokemon-frame`, `.ctr-preview-effect`, `.ctr-preview-effect .ctr-shiny-dot`, `.ctr-card-head`, `.ctr-card-mon`, `.ctr-card-sprite`, `.ctr-mem-sum`, `.ctr-species[data-idx]`, `.ctr-species-drop`, `.ctr-species-opt`, `.ctr-fusion-on[data-idx]`, `.ctr-fusion-preview`, `.ctr-fusion-name`, `.ctr-gender-radio[value]`, `.ctr-held-item[data-idx][data-heldidx]`, `.ctr-insanity-on[data-idx]`, `.ctr-insanity-ability[data-idx]`, `.ctr-insanity-innate[data-idx][data-slot]`, `.ctr-move[data-idx]`, `.ctr-shiny-name[data-idx]`, `.ctr-shiny-swatch`, `.ctr-shiny-dot`, `.ctr-slotchance[data-idx]`, `.ctr-weighted[data-idx]`, `.ctr-var-ctrls`, `.ctr-var-add[data-idx]`, `.ctr-var-del`, `.ctr-var-weight[data-idx]`
- [x] **Assets (`assets-editor.smoke.test.ts`)**: `[data-media-source]`, `#asset-media-file`, `#asset-media-file-name`, `#asset-upload-prefix`, `#asset-upload-artist`, `#asset-upload-license`, `#asset-upload-attribution`, `#asset-upload-rights`, `#asset-upload-progress`, `#asset-upload-progress-label`, `.asset-sprite-track`, `[data-asset-sprite]`, `[data-asset-sprite-preview]`
- [x] **Move Palette (`move-palette-filter.test.ts`)**: `#pal-search` filtering `.pal-move` visibility cleanly
- [x] **Suggestions (`suggestion-review-ui.test.ts`, `community-suggestions.test.ts`)**: `#password`, `[data-sug-action="approve"]`, `[data-sug-action="dismiss"]`, `[role="alert"]`, `window.erAppBridge.applyChanges`, `window.communitySuggestions.render`

---

## 6. Post-Redesign Verification Sign-Off (`ui/editor-redesign`)

- **Checked items:** 246 verified via automated suite + Playwright mocked-`fetch` E2E checks + visual before/after screenshot audit (1440×900 & 1280×800).
- **Explicitly unverified live-only items:** 5 (intentionally never executed against live `er-editor-api`, GitHub, R2, or `er-ability-ai` per hard rules; local preview neutralizes all write Worker origins).
- **Test suite (`ER_BROWSER=1 --maxWorkers=2`):** 18/18 files passed — **192 passed, 0 failed, 1 skipped** (including full 1,284-ability Chrome layout sweep and full catalog placement).
- **Mocked-`fetch` browser E2E (`verify-all-tabs.mjs`):** 12/12 checks passed, 0 page errors, `nav.tabs` fits all 14 tabs cleanly (`1159px <= 1440px`), `.sug-group` clipping resolved, Battle Factory 4-move set editor spans full width (`1232px`), Ability Studio inspector `WHEN` box gap verified (`10px`).

---

## V7 Verification Summary (Battle Frontier Emerald)

- **Visual Direction**: Battle Frontier Emerald (Modern Hoenn PokéNav Pro Console) backed by **53 hand-painted transparent WebP UI assets** (`editor/assets/ui/*.webp` + `editor/assets/frontier-crest.webp` + `editor/assets/frontier-arena.webp`), **980 real English move effect descriptions** (`editor/assets/move-descs.json`), and **125/128 real in-game item sprites** mapped to the official `er-assets` `items.png` sprite atlas + custom ER item textures (`editor/assets/item-icons.json`).
- **7-Item Zero-Redundancy Left Rail & Unified Pillars**:
  - **Pokédex Hub**: Single Pokémon hero banner on glowing hexagonal emerald pedestal, Gold-Laurel Tier Shield, compact warm-ivory `Starter & Egg Pool` plaque, 2×2 type-colored `4 Egg Moves` cards with full move descriptions, full-width `6 Abilities & ER Innates` with 1-click `⚡ Studio` jumps, zero-overlap Learnset / TM Pool + Move Palette, and inline contextual golden `💬` community suggestion diff cards.
  - **Ability Studio**: Opens directly into the 1,284-ability catalog & turn-board Studio (redundant `Assignments` landing removed from Studio flow; all Playwright selectors preserved), left 2-column gold-framed hand-painted RPG skill tile palette, 9-slice gold `WHAT PLAYERS READ` plaque, rounded PokéNav Turn-Phase Track pills, sculpted horizontal rule plaques with 3D Wax Seal medallions (`Built from blocks`, `Partly`, `Not yet`), and warm-ivory Rule Preview inspector.
  - **Items**: Real in-game sprites from `er-assets` in a compact 3-column high-density card grid with glossy Poké Ball rarity filter pills.
  - **Trainers**: Side-by-side **Elite Mode** & **Hell Mode** encounter pacing cards + full-width Battle Factory set editor (`Battle Factory & Frequency`), plus a true 3-column **Custom Boss Trainers** workbench (left sticky boss rail, center Identity/Arena/Spawn Gates/Team 1–6 with 6 glass Vitamin bottles, right sticky 9-slice gold filigree **Live Battle Preview** with Emerald Stadium + GBA dialogue box + 6 Poké Balls).
  - **Game & Balance (85 Knobs)**: Sticky 10-section hand-painted RPG icon jump rail, single-line Difficulty Crest badges (`YNG`, `ACE`, `ELT`, `HLL`), Swiss-watch `I–X` Roman-numeral shield matrix + recessed emerald sparklines, spotted Eggs & Poké Balls on map rows, and stepped emerald area charts on `pairs` curves.
  - **Assets & Suggestions**: 9-slice gold filigree Assets panels and full-height Suggestions Inbox with 9-slice warm-ivory `Reasoning` plaque.
- **Automated Regression Suite**:
  - All **18 vitest suites** (`test/tests/elite-redux/editor/`, `test/tests/elite-redux/ability-studio.test.ts`, `test/tests/elite-redux/community-editor/community-suggestions.test.ts`) verified with `ER_BROWSER=1 --maxWorkers=2`.
  - `ability-studio-flow-layout.mjs` verified across all 1,284 abilities at 1440×900 and 1280×800 (`problems: []`, zero page scroll, `ers-glow` & `ers-sweep` animations + `prefers-reduced-motion: reduce`).
  - `custom-trainers-editor.smoke.test.ts` verified (**32/32** passed).
  - Mocked-`fetch` Playwright E2E verifier passed **13/13** assertions across all pillars, contextual suggestions in Pokédex Hub, direct Ability Studio open & 1-click Studio jump, Staff Auth Popover, Battle Factory set editor, 85 Balance Knobs + 10-section jump rail, and whitelisted delta payload interception.
- **Unverified by Design (Live Production Endpoints)**:
  - Live staff write endpoints (`POST /save`, `POST /deploy`, media/asset uploads, tournament admin mutations, suggestion staff review writes) and live AI draft endpoint (`POST /ability-studio/draft`) are intentionally never called against production `*.heraklines.workers.dev`; UI flows and payload contracts were verified via mocked `fetch` interception only.

---

## V8 Design Lab Summary

- **Process**: each of the 10 surfaces was rebuilt in its own isolated lab copy (inventory → 3 genuinely different variants per element group → synthesis), then merged one surface at a time, then reviewed by 5 art-director critiques at 1440×900 and 1280×800 and fixed in one polish pass. Lab notes and variant shots: `ui-redesign-preview/lab/<slug>/notes` and `shots`; critiques: `ui-redesign-preview/lab/_critique/*/report.md`.
- **Shared kit**: design tokens (surfaces, gold/emerald accents, champagne = unsaved, 4px spacing, control heights 22/28/32/40, radii, shadows, motion zeroed under `prefers-reduced-motion`, 18 type colours) and primitives (`.bf-btn`, `.bf-input`, `.bf-chip`, `.bf-badge`, `.bf-frame`, `.bf-plaque`, …) in `editor/ui/shell.css`; fixed-position `data-tip` tooltip layer in `editor/ui/kit.js`; per-surface styles in `editor/ui/<surface>.css` (no `!important`). The inline V3–V7 layers in `index.html` went from 398 `!important` rules to 10.
- **Synthesis decisions per surface**:
  - **Shell**: 56px header with per-pillar title and search, one 52px sub-bar on every pillar, framed rail tiles with one count badge and a champagne unsaved dot, status as a short toast that never covers action bars, shared per-pillar Undo stack, Save disabled while any field is invalid.
  - **Pokédex Hub**: one-screen dossier: hero with types, base stats, branched evolution line and a 48px ivory Starter & Egg Pool strip; egg moves as 2×2 tiles with real effect text; abilities and innates side by side with a Studio jump; learnset/TM table beside a filterable Move Palette; one keyboard picker for moves and abilities; golden per-field suggestion icons opening an inline diff card under the exact field.
  - **Bulk Egg Moves / Bulk Tier & Cost / Add a Mon**: one dense bulk toolbar, 48px rows with typed move slots, tier radios + cost stepper with BST/usage, Add a Mon with start-from-species, live checklist, inline validation and a sticky save bar.
  - **Reward Pool (Items)**: tier-grouped ledger with per-tier weight-share strip and a share % per item, `Auto ≤peak` dynamic weights with the real formula explained, real item descriptions, ruby invalid weights excluded from totals.
  - **Battle Factory**: compact "how it works" strip with the 3 steps and pacing summary, species list and set editor above the fold in one frame, set cards with real ability names and typed move cards, bulk exclude with confirmation.
  - **Custom Boss Trainers**: roster rail with spawn density and filter, Identity & Arena / Spawn Gates (impossible gates block save) / Team / Dialogue, display names instead of raw constants, live battle preview with party strip, GBA dialogue tabs and aura/shiny/music.
  - **Game & Balance**: section rail that follows scroll, shared knob column grid, per-metric I–X matrices with default sparklines, unit + delta vs default only where overridden, pairs ladders with step charts, invalid knobs block save; restyled Tournaments and Stats & Formulas empty states.
  - **Assets & Suggestions**: music importer/catalog with play state and per-track licence, sprite uploader with M/F previews; inbox with status tabs, one grouped list with real chevrons, detail panel with before/after chips, ivory reasoning plaque and per-author stats; suggested values validated before Approve; every "Open in …" lands on the exact field.
  - **Ability Studio**: home index with SHOW/ACTS/BUILT filters and an in-UI explanation of "Partly", keyboard table; board with effect palette art per effect, crisp "What players read" field, one AI Composer / Situation / Try it bar, 9-node turn track over moment lanes, WHEN / IF / DO rule cards with a champagne changed state, tabbed inspector, one save path.
- **Verification (2026-12-05)**:
  - `ER_BROWSER=1 npx vitest run --maxWorkers=2` over the 18 editor suites: **18/18 files passed — 192 passed, 0 failed, 1 skipped** (`ui-redesign-preview/v8-tests.log`).
  - `verify-v3-e2e.mjs`: **13/13 passed**, 0 page errors.
  - `ability-studio-flow-layout.mjs`: `problems: []` (interaction run with `ER_LAYOUT=0`; the every-ability 1440×900/1280×800 sweep runs inside `ability-studio-flow.browser.test.ts`, which passed above).
  - V8 gallery (27 shots, every surface and key states at 1440×900, Ability Studio also at 1280×800, no horizontal overflow): `ui-redesign-preview/shots/v8/`.
- **Unverified by design (live production endpoints)**: live staff write endpoints (`POST /save`, `POST /deploy`, media/asset uploads, tournament admin mutations, suggestion staff review writes) and the live AI draft endpoint (`POST /ability-studio/draft`) are intentionally never called against production `*.heraklines.workers.dev`; UI flows and payload contracts were verified via mocked `fetch` interception and the write-neutralized preview server only.
- **Known remaining issues**: the Pokédex dossier's learnset starts at y≈702 at 1440×900 (target ≤640); a few CDN sprites are missing or have solid backgrounds upstream (shown as a dimmed Poké Ball); music catalog shows ~6 rows at 1440; Tournaments/Stats were only reviewable in their empty states (no demo data); game-side bug outside the editor: excluding a factory species keeps its edited sets in `resolvedFactorySets()`.

---

## V9 Craft & Motion Summary

- **Mandate**: "truly make it beautiful, animated, every single pixel has to have thought put into it" — built on V8 (`b29062950f`) without redoing its functional cleanup.
- **Process**: a shared V9 foundation was committed first (depth ladder `--bf-canvas`/`--bf-well`/`--bf-rim`/`--bf-sh-3`, gold/emerald/dirty glows, 36/44px heights, spring/ease-out curves, 22ms stagger, `bf-*` keyframes, opt-in `.bf-stagger`/`.bf-tactile`/`.bf-dirty-glow`, all off under `prefers-reduced-motion`). Then each of the 10 surfaces got its own lab (`ui-redesign-preview/lab/<slug>/`, contract `lab/V9-CONTRACT.md`): audit, 3 variants per element group (≥6 groups each, notes in `lab/<slug>/notes/experiments.md`), synthesis, packaged as `lab/<slug>/<slug>-v9.patch` against pristine V8 `lab/_base` (foundation included) plus `<slug>-v9-surface-only.patch` against `lab/_v9base` (surface work only, used for integration). Labs were merged one surface at a time in brief order, then 5 art-director critiques (`lab/_critique-v9/*/report.md`, ~125 findings incl. 5 blockers) were fixed in one polish pass.
- **Synthesis and motion per surface**:
  - **Shell**: engraved double gold rule and crest medallion with breathing glow; one lit rail tile and one sub-tab gold plate that glide (spring) between items (`kit.js` gliders); directional workspace view transitions only on pillar/sub-tab change; rim-lit buttons with 1px lift, gold sheen and a crisp press; jewel scrollbars; toasts bottom-right with a life countdown; animated dialogs and Staff Auth popover with a wax seal; ripples on Undo/Reset/Save; live sub-tab dirty dots; shared `.bf-seg` / `.bf-sort` kit.
  - **Pokédex Hub**: fixed-height hero (Learnset/TM heading at **y=633 for all 706 species at 1440×900**, 588 at 1280×800; V8 ≈702); holographic pedestal halo + float, sprite spring-in and staggered stat-bar fills on species switch (≤360ms UI parts); type-tinted 2×2 egg tiles, coin-keyed abilities grid, one hover preview card for moves/abilities; suggestion drawer as a full-width row that unfolds from its pill and folds away.
  - **Bulk modes / Add a Mon**: recessed chip trays, gilded sticky headers, type-tinted slot wells with a type-colour sweep on pick, gliding tier highlight, champagne row sweep for staged edits, transform-only stat bars, bevelled BST hexagon (ruby when invalid), checklist that ticks in and shakes on failure.
  - **Reward Pool**: gold plate sliding between filters, tier medallion headers, grid ledger whose detail strip spans both columns, weight-share meters that fill and glide while typing, quiet Auto pills, champagne change chips that revert on click, ruby shake for invalid weights, animated tier moves.
  - **Battle Factory**: minted-medallion how-it-works strip on a drawn filigree, gold Elite / rose Hell gauntlet cards with rolling steppers and gliding pacing accordion, tactile species tiles with switch ripple, set panel slide-in with typed move cards shared with Custom Boss Trainers.
  - **Custom Boss Trainers**: stadium diorama (swaying spotlights, floor ring, floating sprites, send-out pop), Poké Ball belt with a gliding lit socket, GBA dialogue spring-in and page-turn, 7-bar BGM equalizer only while audio plays, vitamin tiles with level gauges, spawn-gate ruler with gold markers.
  - **Game & Balance**: gliding jump-rail indicator, lifting knob cards with aligned controls, faceted I–X gems with roving keyboard focus, sparklines/step charts that draw in with value/default callouts, delta pill + folded corner + reset ripple; open inline suggestion cards span `grid-column: 1 / -1` (card width = grid width, 866/866 at 1440, 738/738 at 1280).
  - **Assets & Suggestions**: spinning-record play button with EQ while a track plays, whole-number-zoom M/F sprite pairs, FLIP group collapse with springing chevrons, detail cross-fade with unrolling reasoning plaque, one suggestion-card design everywhere (32px Approve/Dismiss, bordered Open in Inbox, counter + Next, ruby→gold diff pills, exit animation, Undo on approve in demo mode only — a live approval is not reversible from the toast); all 10 "Open in …" landings pass at 1440×900 and 1280×800.
  - **Ability Studio**: index with sliding emerald filter pill, segmented coverage legend, one gliding keyboard ring, spring Rule Inspector; board with medallion skill tiles, ivory "What players read" tablet with budget meter and live dirty state, glowing turn-phase nodes, lane tabs on trays, compact gold drag ghost and springing drop pads, Try it comet laser (0.91s) with header stamps instead of growing cards. `ers-glow` now animates box-shadow; `ers-glow` / `ers-sweep` names and the reduced-motion `none` contract are unchanged.
- **Verification (2026-12-06)**:
  - `ER_BROWSER=1 npx vitest run --maxWorkers=2` over the 18 editor suites: **18/18 files passed — 192 passed, 0 failed, 1 skipped** (`ui-redesign-preview/v9-tests.log`).
  - `verify-v3-e2e.mjs`: **13/13 passed**, 0 page errors.
  - `ability-studio-flow-layout.mjs`: `problems: []` (full sweep plus `ER_LAYOUT=0` interaction rerun after the last Studio edits; the every-ability sweep also runs inside the browser suite above).
  - V9 gallery (30 shots, every surface and key states at 1440×900, Ability Studio also at 1280×800, 0 horizontal overflow, 0 page errors): `ui-redesign-preview/shots/v9/`.
  - Reduced-motion sweep (`ui-redesign-preview/lab/_integ/v9rm.mjs`, `reducedMotion: "reduce"`, 16 states across every surface including a species switch, an open boss and the Studio board): no running animation with a non-zero duration anywhere.
- **Unverified by design (live production endpoints)**: live staff write endpoints (`POST /save`, `POST /deploy`, media/asset uploads, tournament admin mutations, suggestion staff review writes) and the live AI draft endpoint (`POST /ability-studio/draft`) are intentionally never called against production `*.heraklines.workers.dev`; UI flows and payload contracts were verified via mocked `fetch` interception and the write-neutralized preview server only.
- **Known remaining issues**: at 1280×800 the fourth Studio drop pad on Intimidate sits below the fold while placing; the first Studio edit still shifts the header pills by ~21px (Save widens when enabled); Tournaments and Stats populated states were reviewed only with sample data (the preview is signed out); no new art assets were drawn (header ribbon texture is the V8 image scaled with `cover`); a few upstream CDN sprites are missing (Poké Ball emblem fallback).
