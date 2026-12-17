# Sea feature: implementation handoff

## Status and next-session instruction

Sea has **not been implemented**. Previous sessions inspected the repository
and clarified requirements, but made no implementation changes. This document
is a plan, not evidence that any feature or validation already exists.

Repository: `/home/ctw02422/Projects/Chesssim`.
Baseline when this plan was written: `0392f3d` (`bot improv x1`).
The application is browser JavaScript without an installation or build step;
open `PaxNonCerta.html`. Tests are standalone Node.js and Python scripts.

**Instruction for the next chat:** implement this feature end-to-end, including
tests and related documentation. Start with the representation/accessor milestone
below. Do not implement only a visual coastline, replace existing land cells,
or ask the user again about decisions already confirmed here. Inspect the actual
working tree first; do not revert unrelated changes.

## 1. Confirmed requirements

| Topic | User-confirmed behavior |
| --- | --- |
| Enable/disable | Add a Sea option; **on by default for new games**. |
| Coastline selector | Offer **Island** and **Peninsula**; default **Island**. |
| Island | Sea surrounds all four sides of the existing map. |
| Peninsula | Sea covers the entire **north and east** sides, which are adjacent. No orientation selector is required. |
| Location | Add sea territories **outside** the existing land map. Preserve existing land territories, IDs, provinces, and placement. |
| Offshore extent | Sea extends **exactly two layers of sea territories** outward from the coast. Depth is measured in sea territories, not normal land-cell widths. This is the user's latest confirmed extent. |
| Territory size | Approximately two normal land-cell areas on small boards; approximately three on 20x20 and 24x24; approximately three to four on 28x28 and 32x32. |
| Coastal contacts | An innermost, coast-facing sea territory should touch approximately two coastal land territories, with variation allowed for coastline shape and larger sea territories. This is not an exact adjacency constraint; the outer layer touches sea, not land. |
| Ownership | Sea is outside all provinces, unowned, and has no resources or castles. |
| Boats | Use the existing river embarkation, disembarkation, boat movement, waiting, and splitting/merging rules. |
| River mouths | Boats move directly between adjacent river and sea cells, without another embark/disembark transition. |
| Battles | Apply the existing river battle rules to sea, including existing equal-odds and boat-transition penalty calculations. Do not invent a separate sea combat system. |
| Saved/custom maps | Retain each map's own Sea settings rather than silently replacing them with the current lobby choice. |

The initial suggestion of "2/9 of a province" was superseded: **do not scale
sea-cell area proportionally to province area**. On a 32x32 board, a sea cell
should not become approximately fourteen land cells.

The user described "very few" sea cells, but did not approve an exact total.
Use larger coastal segments instead of one sea territory per land tile.
The two-layer requirement expands the sea beyond a single coastal strip;
both layers must contain real, navigable sea territories.

### Technical recommendations, not additional user decisions

- Old saved maps/snapshots with no Sea metadata should load with Sea **off**,
  preserving their historical topology. Distinguish this migration default
  from the confirmed **on** default for newly created maps.
- Sea terrain is public map geometry, but enemy armies on it obey the existing
  graph-based sight and concealment rules. Unowned does not mean globally visible.
- Keep territory labels unique; continuing `T` numbering after the land IDs is
  simplest. A separate `S` label is acceptable if every lookup remains consistent.
- Treat 16x16 as approximately two land-cell areas per sea cell, and use a
  deterministic target within three to four for 28x28/32x32.
- Corner/endcap geometry may deviate from the normal area/contact targets.
  Document numerical tolerances rather than pretending those approximations
  are exact user requirements.
- Define the two layers by the shortest shared-edge graph distance from
  coastal land: layer 1 is adjacent to land, and layer 2 is one sea step farther.
  Keep the layers connected and prevent corner/endcap links from accidentally
  creating additional layers. Physical band
  width follows the generated sea-cell dimensions, not a fixed land-cell width.
- Whether the sandbox may place non-castle armies directly on sea was not
  explicitly decided. Either support it consistently with river placement,
  or visibly disallow it and document the limitation; do not silently drop units.

## 2. Why this is a cross-cutting change

The territory graph is already irregular, but most state and UI still assume
every territory has an in-bounds numeric `[row, column]` on an `N x N` land grid.

| Area | Relevant current code |
| --- | --- |
| Geometry and coordinate conversion | `js/map-geometry.js`: `createTerritoryMap`, `getTerritoryMap`, `getRiverDisplayMap`, neighbor/range/distance/center helpers |
| Land/army storage | `js/game-state.js`; `js/models.js`: `getPiecesAt`, `setPiecesAt`, `putPieceAt`, `removePieceAt` |
| Generation and preview | `js/board-setup.js`: `createStartingBoard`, `initBoard`, `renderMapPreview`, river generation |
| Fog, provinces, resources | `js/board-utils.js`, `js/province-food.js`, `js/resource-purchases.js` |
| Water transitions and routing | `js/movement-rules.js`, `js/planning-rules.js`, `js/path-planning.js`, `js/retreat-rules.js` |
| Round resolution and interactions | `js/game.js`: `resolveAllMoves`, square selection, custom setup, game startup |
| Battles and prisoners | `js/battle-rules.js`, `js/battle-ui.js`, `js/prisoner-rules.js`, `js/allied-resolution.js` |
| Board and overlays | `js/board-renderer.js`, `js/plan-renderer.js`, `js/board-navigation.js`, `styles.css` |
| Setup and saved maps | `js/setup-utils.js`, `js/setup-actions.js`, `js/setup-renderer.js`, `PaxNonCerta.html` |
| Online state | `js/multiplayer.js`: lobby signature, preview/start, snapshot construction, snapshot application, plan/path validation |
| Bots and other army consumers | `js/bot-observation.js`, `js/bot-players.js`, `js/mission-rules.js`, `js/objective-rules.js`, `js/status-ui.js`, `js/mercenaries.js`, `js/capital-rules.js` |

Specific hazards verified in the current source:

- Geometry helpers derive a cell index using `r * map.size + c` and convert
  every ID back with division/modulo. This only works for land.
- `getPiecesAt` and `setPiecesAt` directly access `gameState.board[r][c]`.
- Many army scans iterate only `gameState.board`, so separate sea armies would
  otherwise disappear from turn processing, scoring, status, or elimination.
- `getValidMovesForPiece` rejects destinations outside `gameState.boardSize`.
- Path validation and bot code contain similar hard-coded bounds.
- `getFogVisibility` allocates only a land-sized visibility matrix.
- Board click/popup handlers derive coordinates from DOM child position.
- Rendering loops only over the land grid; plan arrows use a land-only SVG
  `viewBox`; positioning normalizes every polygon by `map.size`.
- The river display shaper moves shared coastal vertices along the boundary.
  Attaching sea to stale, unshaped coastline coordinates can create mismatches.
- Saved setup/custom terrain validators require square land arrays and accept
  only the existing terrain types.
- Multiplayer snapshots enumerate properties explicitly. New GameState fields
  do not automatically reach guests.
- Existing river rules compare terrain to the literal string `'river'` in
  models, movement, paths, battles, retreat, rendering, and bot calculations.

## 3. Recommended representation

Preserve the existing land matrix and add explicit external territories.
Avoid padding/translating the land grid, array proxies, negative array indices,
or hiding sea entries in overlong land rows. Those approaches obscure storage
invariants and break saved placements.

A practical compatibility design:

```text
gameState.board          existing N x N land square contents
gameState.biomes         existing N x N land biomes
gameState.seaEnabled     boolean
gameState.seaShape       "island" | "peninsula"
gameState.seaBoard       sea square contents, indexed by stable sea index

map.size                land grid width N, unchanged
map.cells               land cells first, then generated sea cells
map.bounds              { left, top, width, height } for the full drawable map
map lookup              territory reference <-> cell ID
```

Keep existing land references `[r, c]`. One proposed sea reference is
`[N, seaIndex]`, reserving row `N` as a **logical handle**, not a geometric
location or a real board row. Sea cell centers and polygons determine where
they appear. This encoding is a recommendation, not a requirement; an
alternative is acceptable if land identity and all consumers remain correct.

Centralize and test:

- Territory-reference validation and reference-to-cell-ID conversion.
- Cell-ID-to-reference conversion.
- Square read/write and piece access, for land and sea.
- Iteration over all square contents, plus explicit land-only iteration.
- Biome lookup, `isWaterBiome`/`isWaterSquare`, and visibility lookup.
- Province lookup with an explicit no-province result for sea.

Use these helpers for runtime state and explicit preview/bot/snapshot state,
not just the global GameState. Otherwise bots and previews can accidentally
use the host's current map or wrong settings.

Reserve land-only scans for province partitioning, castle/gate placement,
resource generation, and land terrain generation. Use all-territory scans for
armies, transitions, deaths, prisoners, recovery, and player elimination.

Do not globally replace every `boardSize` bound: castles and resource sites
must remain land-only. Classify each use.

## 4. Implementation sequence

### Step 1: Establish regression fixtures and an accessor boundary

- Record deterministic starting-map output for Sea-off fixtures across supported
  sizes and both province distributions.
- Introduce the representation and helpers from section 3.
- Extend piece accessors and all-territory iteration without generating sea yet.
- Add unit tests for empty/occupied sea squares, shared armies, removal, merges,
  valid/invalid references, and stable land IDs.
- Replace direct matrix accesses in gameplay consumers where a sea reference
  can reach them. Keep clearly land-only generation/editor paths explicit.
- Preserve existing error/logging behavior; invalid sea references must not
  turn into a successful move or a default plains square.
- Check browser script ordering and standalone VM test contexts when adding
  helpers. Several tests use tiny manually constructed boards.

**Exit criterion:** Sea off preserves current behavior, and the shared army
access/iteration layer can process a synthetic external square.

### Step 2: Generate deterministic coastal geometry and graph connections

- Preserve the existing seeded land Voronoi map and land-land adjacency.
  Do not regenerate all sites in an enlarged bounding box; new sites would
  reshape existing land territories.
- Use a separate versioned seed stream, e.g. `seed + ":sea-v1"`, without
  consuming the land terrain/army/resource random stream.
- Build an exterior sea band using grouped coastal boundary segments and
  **exactly two navigable sea-territory layers**. Island uses all four sides;
  Peninsula uses north/east only. Do not implement one coastal strip or replace
  the requirement with a fixed land-cell-width band.
- Partition it into a small number of larger, preferably convex polygons.
  Target approximately 2/3/3-4 land-cell areas as described above.
- Connect neighboring territories along each layer and across consecutive
  layers. Only layer 1 directly touches coastal land; apply the approximate
  two-coast-cell contact target there. Layer 2 contains open-water territories.
- Handle corners and peninsula endcaps explicitly so sea has no overlaps,
  holes, accidental disconnected segments, or unintended coastline coverage.
- Add symmetric sea-sea and sea-land edges for positive-length shared borders.
  Vertex-only contact must not create movement adjacency.
- Link river mouths through their existing coastal land cell to adjacent sea.
  Sea is also accessible from non-river coastal land.
- Keep the sixteen province memberships and province-neighbor graph land-only.
  Sea must not index province arrays or connect provinces as if it belonged to one.
- Separate actual land coast edges from the outer sea boundary; river generation
  still routes over land to the land edge, not through generated sea.
- Add full drawable bounds and include Sea settings/version in geometry cache
  keys. Never mutate a cached land-only map when attaching sea.

**Exit criterion:** Deterministic, connected water geometry for both shapes,
exactly two offshore layers, stable land geometry/IDs/adjacency, and usable
polygon/icon measurements.

### Step 3: Compose river shaping and sea geometry correctly

- Establish one consistent map composition path used by preview and gameplay:
  base land geometry, land river shaping, and exterior sea attachment.
- Sea coastline borders must match the displayed land coastline after shaping.
  Either build the sea band against the shaped boundary or make both share the
  same boundary vertices; do not leave gaps or overlapping borders.
- Keep logical topology stable even if display-only river shaping runs.
- Keep sea out of river-axis narrowing calculations.
- Verify combined polygon area and shared borders, not only a screenshot.

### Step 4: Generalize water rules without changing river behavior

- Introduce a shared water predicate recognizing `'river'` and `'sea'`.
- Reuse the existing `riverTransit` state machine and serialized field name
  unless a migration is genuinely needed. Avoid duplicating it as `seaTransit`.
- Land -> river/sea starts existing embarkation waiting and automatic departure.
- River/sea -> land starts existing disembarkation waiting.
- River -> sea, sea -> river, and sea -> sea are ordinary adjacent boat moves.
- Extend departure scanning, completion/arrival scanning, Pawn/prisoner rest
  exceptions, held-unit restrictions, merges, and retreat-arrival handling to sea.
- Preserve bank retry behavior, Force March restrictions, transition boats
  remaining separate from friendly land armies, and survivor transition state.
- Generalize river battle detection, including water-water swaps. Reuse the
  existing battle calculation; the transition penalty is not a blanket penalty
  on every sea unit or every sea battle.
- Review `js/game.js` resolution, prisoner conflicts, allied encounters,
  simultaneous swaps, multi-side collisions, and source/destination bookkeeping.

**Exit criterion:** River regression tests still pass; actual sea movement and
round-resolution tests verify waits, arrivals, captures, battles, and survivors.

### Step 5: Extend planning and graph-based gameplay

- Validate destinations by territory existence rather than the land grid limit.
- Update route scheduling, rest calculations, invalidation, cancellation,
  selected-held-unit moves, and online route validation.
- Keep existing behavior that land/water crossings end a traced route and
  must be planned separately. River/sea boundaries do not end a water route.
- Make range/distance/center helpers work for sea references.
- Audit castle gate math: a gate remains a passable land neighbor in the same
  province. Do not let a no-province sea tile become a castle/gate location.
- Preserve land-only building, resource, province-food, recruitment,
  starting-agreement, and province-ownership behavior.
- Ensure all-territory army scans keep sea armies in scores, objectives,
  missions, status panels, prisoners, recovery, and elimination accounting.
- Check resource raiding/delivery, Lucky Card targeting, inspections,
  watchtowers, and retreat for accidental province indexing on sea.

### Step 6: Add fog and visibility for unowned sea

- Add explicit sea visibility storage/access instead of indexing a land matrix
  with an external reference.
- Graph sight/scouting from coastal land or boats should reach sea normally.
- Sea grants no province ownership or province-wide visibility.
- Preserve the current small/medium/large sight semantics for land; define
  how owned coastal provinces expose adjacent sea through existing graph sight.
- Keep concealed enemy contents hidden from UI and bot observations. Do not
  add new information leaks while adapting the existing network model.
- Verify boats can scout/discover sea opponents and coastal land according to
  their existing unit-dependent sight radius.

### Step 7: Render and interact with the complete map

- Render territory cells rather than assuming an `N x N` DOM child layout.
- Store explicit territory references/IDs on square elements; use them for
  click, right-click, long-press, selection, and custom editor interaction.
- Use `map.bounds` consistently for polygon percentages, border SVGs, plan
  arrows, animations, tooltips, and hit targets.
- Give sea a recognizable water appearance and reuse boat/transition icons.
  Avoid terrain decoration hiding troops or tiny unusable boat icons.
- Render Sea in lobby preview, custom preview, starting-agreement display,
  and the actual game with matching geometry.
- Preserve black space outside the entire map, zoom/pan behavior, pointer
  anchoring, and touch navigation. Check peninsula bounds/aspect handling.
- Do not show province owner/resource/food badges on sea.
- Ensure valid move/attack markers and shared-army selection work on sea.

### Step 8: Wire settings, generation, and custom/saved maps

- Add checked Sea toggle and Island/Peninsula selector to `PaxNonCerta.html`.
  Disable the selector when Sea is off.
- Add/reset GameState fields with new-map defaults on/Island.
- Thread settings through every `createStartingBoard`/`initBoard` call:
  lobby preview, startup, custom editor generation, loaded maps, and other
  call sites. Avoid silently mismatched previews and started games.
- Preserve the generated land terrain, starting pieces, resources, gates,
  and provinces when toggling Sea for the same seed.
- Add Sea settings to lobby preview signatures; invalidate stale previews
  on changes and require a fresh matching preview before starting.
- Persist Sea settings with custom/saved map metadata and use them on load,
  edit, confirm, preview, and start.
- Validate the Sea metadata and separate sea army storage, if supported in
  sandbox setups. Do not relax land resource/castle validation.
- Migrate missing metadata deliberately as described in section 1.
- Check tutorial scene setup/reset: existing river and non-sea lessons should
  not inadvertently gain an exterior sea or inconsistent state.

### Step 9: Serialize and validate multiplayer state

- Inspect `js/multiplayer.js` snapshot construction and application around
  the current `board`, `biomes`, `boardSize`, and province-setting fields.
- Send/apply Sea settings and sea square contents, including transit state,
  prisoners, mixed stacks, and unit IDs.
- Apply the same resource-store stripping/privacy rules to sea army contents
  as to land armies; do not accidentally broadcast private stockpiles.
- Reconstruct identical topology from size/seed/layout/Sea metadata, or
  explicitly serialize geometry if deterministic reconstruction is insufficient.
- Validate external references in plans, paths, automatic departures, and
  reconnect state. Reject nonexistent sea IDs and malformed settings.
- Test late join, host/guest state sync, disconnect/reconnect, round resolution,
  restart-to-lobby, and custom map transfer.
- Keep private future paths private; do not reveal other players' orders by
  adding a public sea-specific queue.

**Exit criterion:** Host and guest have the same map and army state before and
after sea embarkation, movement, combat, reconnect, and restart.

### Step 10: Update bot observation and planning

- Expose the same Sea topology/settings and permitted sea observations to bots.
- Extend bot piece iteration, biome/province/visibility lookup, valid-square
  checks, graph routing, and water battle estimates.
- Preserve existing hidden-information boundaries and opponent anonymity.
- Boats remain valid bot-controlled armies; do not drop them from planning.
- Account for the existing transition wait when planning coast crossings,
  and allow uninterrupted river/sea travel.
- Keep economy/castle/province targets land-only and prevent `-1`/null
  province lookups from selecting invalid goals.
- Add a small resolved bot sea scenario, not just a topology lookup test.

### Step 11: Complete validation and documentation

- Run the focused tests below as each milestone becomes executable.
- Expand to the repository's standalone test suites after targeted checks pass.
  Do not install new tooling unless a necessary validation has missing tools.
- Update `README.md`, `FEATURES_AND_CORNER_CASES.md`, and relevant
  `js/rules-guide.js` content with the actual final behavior.
- Check relevant tutorial text for misleading river-only boat wording.
- Verify the browser UI manually at small and large sizes, including zoom,
  touch/click targets, water routes, and host/guest play.
- Do not declare completion until the feature is playable and persistent.

## 5. Test plan and acceptance criteria

### New coverage to add

Suggested standalone test files, adapting the existing VM/assert patterns:

- `tests/sea-geometry.js`: repeatable generation, all supported sizes, both
  shapes, both land layouts, coastline coverage, two-layer offshore extent,
  polygon validity, shared-edge adjacency, area/contact statistics, unchanged
  land, rivers on/off.
- `tests/sea-rules.js`: actual land/sea and river/sea movements, transition
  timing, even-round Pawn/prisoner mobility, splitting/merging, retries, and retreat.
- `tests/sea-rendering.js`: bounds, IDs/hit targets, water/transition icons,
  move markers, arrow positioning, and preview/game agreement.
- Extend existing saved-setup, multiplayer, fog, path, battle, bot observation,
  and bot resolution tests rather than duplicating their fixtures unnecessarily.

### Mandatory scenarios

- Sea off retains existing land layout, terrain, pieces, resources, and gates.
- New maps start with Sea on and Island selected.
- Island has connected sea on every side; Peninsula has connected sea on
  north/east only, with a usable northeast turn.
- Both shapes have exactly two navigable sea layers. A shared-edge breadth-first
  search from coastal land assigns sea cells distances 1 or 2; both layers
  are present, and no sea cell is farther than 2. Verify coverage along each
  required side, not just two cells somewhere near one coast.
- Land territory IDs, memberships, and land-land adjacency do not change
  when sea is attached.
- Sea polygons remain outside land, do not overlap, and meet their neighbors
  along real shared edges. Corner-only contact is not a move.
- Measured sea territory sizes and innermost-layer coastal contact counts
  approximate the requirements across map sizes; document tolerances and corner
  exceptions. Outer-layer cells are not required to touch land.
- A coastal army embarks, waits, automatically reaches sea, sails, lands,
  waits, then becomes/merges into a land army at the correct rounds.
- A boat can sail from the coastal layer into layer 2 and return;
  crossing between sea layers never adds embark/disembark waits.
- A boat moves river -> sea -> river without additional transition waits.
- Blocked embarkation retries without losing or duplicating units.
- Waiting cannot be bypassed by Force March or group splitting/transfers.
- Water routes do not add land Pawn/prisoner rest turns.
- Sea target and water-water swap battles match existing river calculations;
  coast battles preserve existing stationary/transition penalty semantics.
- Survivors, prisoners, retreat queues, and allied/shared stacks persist.
- Unowned sea neither generates province income nor permits castles/resources.
- Sea armies remain visible in their own player panel and count for normal
  survival, recovery, missions, and objectives where applicable.
- Hidden sea opponents do not leak into bot-visible contents or UI tooltips.
- Saved custom maps retain Sea settings; old maps load without inventing sea.
- Host/guest previews, started state, round resolution, and reconnect match.

### Existing focused regression commands

Run from the repository root. These are existing test commands, not checks
that have already been performed for this feature.

```bash
for test in \
  map-geometry river-paths river-transition-rules river-transition-rendering \
  river-battles biomes board-sizes province-distribution \
  path-planning path-planning-ui fog-of-war automatic-battles \
  bot-observation bot-players bot-resolution multiplayer-turns \
  board-navigation starting-position provinces resources \
  prisoners objectives province-food capitals
do
  node "tests/$test.js" || exit 1
done
python3 tests/setup-defaults.py
```

Run newly added Sea tests alongside the appropriate group. Follow each remaining
test's documented command when expanding to broader validation; this repository
does not have an npm test/build pipeline. Existing tests may need explicit
Sea-off fixture settings where they assert historical map counts.

## 6. Definition of done

The feature is complete only when Sea can be toggled, both shapes generate
correctly with exactly two offshore sea-territory layers, sea cells are genuinely
playable, all river boat behavior works
on sea and across river mouths, no land identities change, previews and
online games match, saved settings survive reload, and regression coverage
verifies the behavior rather than just the presence of new controls.

Start with **Step 1**, then a minimal **geometry -> embark -> sea move ->
disembark** vertical slice before expanding to all UI/network/bot consumers.
That slice is an internal milestone, not a finished user-facing feature.
