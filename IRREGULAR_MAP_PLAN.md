# Irregular Mainland Map Plan

## Goal

Add an opt-in map generation style with a naturally irregular, connected mainland and playable sea cells around its coastline. Use the reference images for the irregular Voronoi cell/coastline feel; do not copy or change province colors. Keep the existing square map as the default.

## Agreed behavior

- The map option replaces some of the existing square's land territories with playable sea territories, rather than adding islands.
- The generated landmass must be connected.
- Converted cells use the existing sea rules: no province ownership, castles, or resource sites; units can use them as water.
- Provinces are regenerated over the remaining land cells so their sizes and borders reflect the new coastline.
- Keep current square maps, existing sea layouts, and old saved games working as before.

## Current architecture and constraints

- `js/map-geometry.js` already makes seeded jittered-grid Voronoi polygons and Delaunay neighbors. Its land domain is currently the full `size × size` grid. `createProvinceCells` partitions every cell into 16 provinces; the realistic distribution has connectedness and size checks.
- `attachSeaTerritories` appends exterior sea cells, addressed as row `size`. `models.js` and `bot-observation.js` store that extra row separately as `seaBoard`. By contrast, the proposed interior sea cells retain their existing `[row, column]` references in the `size × size` board.
- Water movement and boat transitions already treat `river` and `sea` as water (`isWaterBiome` in `js/models.js`); `getBiome`, board rendering, setup editing, province lookup, generation, and snapshots currently assume every in-grid cell is land.
- `createStartingBoard` generates castles, rebels, biomes, resources, and gates using the whole square map. Province maps and their settings also flow through lobby previews, custom setup, saves, multiplayer snapshots, and bot observations.
- Map previews and the game render each territory polygon from the geometry map. Province ownership is layered on top, so sea cells must be excluded from that layer without changing the existing palette.
- The current sea option controls exterior sea generation and has its own `island`/`peninsula` coastline setting. Give the irregular mainland its own clear setting rather than overloading that meaning.

## Implementation plan

1. **Add seeded map-shape generation**
   - Add a map-shape setting with the existing square style as the backward-compatible default and a new irregular-mainland option.
   - For the new option, deterministically generate a connected land mask inside the existing Voronoi domain. Use the cell adjacency graph to verify connectivity; avoid fragile coordinate-only cutouts.
   - Mark cells outside the mask as sea and omit them from province membership. Keep cell IDs and board coordinates stable so current territory references remain valid.
   - Ensure the generated sea boundary is irregular at the cell scale, not a straight rectangular crop. Keep generation deterministic for the same seed and settings.
   - Pass the map-shape setting through `getTerritoryMap` and its cache key. Preserve the existing map output for square maps.

2. **Generate playable land and provinces safely**
   - Partition only land cells into 16 non-empty, connected provinces; adapt realistic size bounds/targets to the actual land-cell count and fail explicitly if a requested configuration cannot meet them.
   - For square maps, preserve the current province assignment and generation behavior. For irregular maps, verify every land cell belongs to exactly one province and every sea cell has province `-1`.
   - Ensure each province has enough land for castle/resource/gate placement. Place castles, rebels, gates, biomes, rivers, and resources only on legal land cells.
   - Keep playable land connected after generated mountain placement; verify paths use the full territory graph and do not make generation hang on impossible seeds.

3. **Wire settings through game setup**
   - Add matching square/irregular-mainland controls to multiplayer setup and custom setup.
   - Include the choice in preview invalidation/signatures, map generation calls, game state, custom-map previews, and saved setup data.
   - Treat absent shape metadata in old saves/snapshots as the square default. Validate explicit values and reject malformed maps using existing validation patterns.
   - Ensure custom setup prevents placing pieces, painting biomes, or assigning resources to generated sea cells, with clear user feedback.

4. **Integrate interior sea across game surfaces**
   - Make biome lookup return `sea` for generated interior-water cells and exclude those cells from province-owner overlays and province-dependent UI.
   - Update game and preview rendering so internal and exterior sea are both visibly water, while only land receives province ownership, resources, castles, or province-selection behavior.
   - Check starting-position selection, fog visibility, resource lookups, objectives, bots, and any code that equates `row === boardSize` with sea. Interior sea uses ordinary in-grid coordinates; exterior sea continues using `seaBoard`.
   - Preserve boat embark/disembark behavior across both river and interior/exterior sea boundaries. Do not allow towers on sea; ensure retreat, movement validation, and snapshot validation use the right water/land classification.

5. **Update documentation**
   - Explain the new optional map style, its connected-mainland constraint, sea-cell rules, seed reproducibility, and that square remains the default.
   - Update any setup/help text that currently describes all in-grid territories as land or sea only as exterior territory.

## Tests and acceptance criteria

- Add focused geometry tests covering every supported board size and multiple seeds: deterministic masks, non-square coastline, connected land, valid Voronoi cells/neighbors, no missing or overlapping territory coverage, and 16 connected non-empty land provinces.
- Test province sizes/counts against the scaled land area and ensure corner starting provinces remain available in the new style, or explicitly handle a generated landmass that cannot support the chosen starting mode.
- Test generated castles, gates, resources, biomes, rivers, and rebels never land on sea; verify mountain generation does not disconnect playable land.
- Test that interior sea has province `-1`, renders without province color/resource overlays, supports boat movement, and cannot be edited or used for starting-piece placement.
- Test legacy square maps remain identical for existing seeds/settings; old saves and multiplayer snapshots without the new field still load as square.
- Extend the relevant existing suites, particularly `tests/map-geometry.js`, `tests/province-distribution.js`, `tests/sea-geometry.js`, setup/starting-position tests, and multiplayer snapshot tests. Run focused tests first, then the complete repository test suite if available.

## Fresh-session implementation prompt

Implement the feature described in `IRREGULAR_MAP_PLAN.md` end to end. First inspect the current worktree and relevant code; preserve unrelated user changes. Add an opt-in irregular-mainland map style inspired by the attached Azgaar Fantasy Map Generator references: irregular Voronoi-cell coastlines, with provinces colors deliberately out of scope. The user agreed that some existing land-grid cells should become playable sea, that generated land must stay connected (no separate islands), that converted cells follow normal sea rules (unowned and without castles/resources), and that provinces should be resized/repartitioned over the remaining land. Keep the existing square style as the default and preserve old saves/seeds/settings behavior. Integrate the setting through lobby/custom setup, deterministic previews and generation, province/castle/resource/terrain placement, rendering, movement, bot observations, multiplayer snapshots, and saved-map validation. Add focused regression tests for geometry, land/province connectivity, sea behavior, and backward compatibility; update directly relevant documentation. Do not stop at a proposal: implement, run targeted tests, fix regressions, and report files changed and test results. Ask before making any major gameplay decision not settled in the plan.
