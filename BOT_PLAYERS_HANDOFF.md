# Prompt: finish multiplayer bot players

Use this entire document as the prompt for a fresh AI coding session in the
PaxNonCerta / Chesssim repository. Implement and verify the feature; do not stop
at a plan or present the current prototype as complete.

## User's request and decisions

I want to add bot players to multiplayer games. Bots should behave as much as
practical like human players and continually pursue their missions and
objectives. I specifically chose **full game coverage**, including missions,
objectives, economy, diplomacy, battles and special actions.

The following decisions have already been made:

- Bots are built-in, rule-based opponents. Do not use an external AI service,
  require an API key, or send game information to a third party.
- Bots may use only information available to their own player, including the
  same fog, forest concealment, stack-inspection and private-information rules
  as humans. They must not inspect other players' private objectives, missions,
  plans, hidden resources, concealed units or other unavailable data.
- Bots make their own decisions based on missions, objectives and game state,
  including diplomacy, trades, auctions and shared battle rewards.
- Bots submit their plans after all surviving human players have committed, or
  when the planning timer expires. They must respond to requests and other
  blocking interactions earlier when needed so the game can progress.
- Bots do not read or send free-form private messages. Use the existing
  structured diplomacy, exchange and other game controls instead.
- Bots are a multiplayer feature. The room host controls the simulation, as
  with normal online play; preserve human-player behavior and rules.

If a genuinely important gameplay or UX decision remains undefined, ask me one
focused question rather than inventing a new game rule. For ordinary bot
heuristics, choose a reasonable, documented policy and continue. Bot decisions
are strategic choices within existing rules, not new game rules. Conflicting
missions, uncertainty, time/resource constraints, and impossible missions mean
a bot cannot guarantee completion of every objective; implement sensible
prioritization and explain unavoidable limitations honestly.

## Repository and current state

- Project: browser-based JavaScript prototype, `PaxNonCerta.html` and `js/`,
  with multiplayer backed by Supabase and tests in `tests/`.
- The host browser is authoritative for multiplayer state, plans, resolution,
  battle rolls and timers. Guests reconnect to that host; the game currently
  requires the host to remain open.
- At handoff creation, the latest commit was `b0b5c85 add bots v2` and the
  worktree was clean. **Verify the current worktree and commit yourself**:
  the repository may have changed since this handoff. Preserve all unrelated
  user changes; do not reset or discard work.
- `FEATURES_AND_CORNER_CASES.md` describes current game rules and corner cases
  and is the project's stated source of truth. Read it alongside `README.md`
  and the actual implementation; do not assume the bot prototype is correct
  merely because it is documented.
- `.github/agents/guarded-feature-agent.agent.md` describes a project-specific
  guarded feature workflow. If that agent is used, follow its instructions,
  including its requirement to ask before updating
  `FEATURES_AND_CORNER_CASES.md`. The user has not specifically approved a
  future update to that file.

## What already exists

The current implementation is a partial prototype, not full coverage:

- `js/bot-observation.js`: creates a detached per-player observation, including
  visible board, private missions/objectives, permitted resource balances and
  filtered siege participants. Check it against actual human UI visibility and
  inspect all bot decision paths for information leaks, including indirect
  queries of authoritative state.
- `js/bot-players.js`: heuristic target selection, route finding, basic
  unmerge/move/merge, some mission constraints, siege assault/cancel/sally,
  prisoner release, capture fate, alliance and trade decisions. It does not
  yet comprehensively pursue all missions and objectives.
- `js/multiplayer.js`: lobby add/remove controls; host-side starting province
  selection, bot lifecycle, planning and commitment, diplomacy and exchange
  responses/initiations, limited economy and Lucky Card use, mercenary auction
  handling, capture decisions, battle cards and allied-spoils decisions.
  Bot plans go through the existing `sanitizePlan` and normal resolution.
- `js/battle-rules.js` and `js/prisoner-rules.js`: host hooks for bot battle
  cards and newly captured units. `js/private-chat.js` hides chat for bots.
- `PaxNonCerta.html` loads the bot scripts. `README.md` and the bot section of
  `FEATURES_AND_CORNER_CASES.md` document the prototype and its limitations.
- `tests/bot-observation.js`, `tests/bot-players.js`,
  `tests/multiplayer-turns.js`, and `tests/private-chat.js` cover some bot
  behavior, but the existing tests are not evidence of full game coverage.
- Subsequent uncommitted work improved protected-unit retreat and stack
  splitting, multi-attacker siege cancellation, siege budgets, trade and
  mercenary reserves, Builder upgrades, resource raiding, and multi-bot auction
  handling. Bots now use eligible cards and prepare their economy once during
  planning, but still wait for humans or the deadline before submitting
  movement plans. Inspect the worktree and tests for the exact current state.
- The latest follow-up additionally considers mission points, route length and
  deadline urgency, retains only required castle garrisons when splitting,
  retreats threatened mobile royals, can end an alliance for Homewrecker or
  Plotter, and can attempt a trade without viewing the recipient's stockpile.
  Spoils votes now start with bot preferences and use a concession rule to
  resolve disagreements. These are incremental heuristics, not full coverage.
- A subsequent follow-up added observation-based battle-odds estimates,
  conservative handling of unknown castle garrisons, coordinated own siege
  attackers, Bishop scouting, mission-unit splits, capital and royal
  protection, goal-aware mercenary deployment, broader trade proposals,
  food reserves and explicit partial-plan recovery. The host still uses the
  normal authoritative validators and can report other action failures.
- A later follow-up reuses already-held units as castle garrisons, weighs
  Builder and Powerful against competing Richest points when spending gold,
  protects food reserves in incoming trades, and can oppose allied visitors
  who threaten a keep-enemies-out mission. Force March is saved unless it
  enables a planned move. These remain heuristic decisions.
- Prisoner choices compare conflicting mission values, keep a new capture long
  enough to trigger a capture mission, and account for Plotter when considering
  release. Longer-term prisoner retention and mission feasibility are still
  heuristic.
- Bot card use refreshes its observation after each effect, so duplicate cards
  can respond to earlier uses in the same round. Sabotage prefers low-food
  hostile provinces and avoids immediate rebellion at active raid and castle
  capture targets. Other card selection remains heuristic.
- The latest follow-up adds a Powerful-aware minimum estimated win probability
  for voluntary movement attacks and siege assaults. The normal threshold is
  55%; each Powerful point adds 0.6 percentage points, capped at an additional
  8 points. The same policy applies to route checks and the final check after
  selecting units for a split. It uses only the bot's own objectives, including
  a currently completed Powerful objective because its lead can be lost.
  A regression test verifies that a marginal mission attack remains acceptable
  without Powerful but is not taken directly with a high-value Powerful
  objective. The follow-up also increases visible-threat caution for ordinary
  stacks under Powerful: the threat penalty coefficient rises from 0.35 by
  0.025 per objective point, capped at 0.65; Royals and otherwise protected
  stacks retain their existing 0.65 coefficient. A test verifies the increased
  caution. These are conservative heuristics, not proof of improved win rates
  or comprehensive army preservation. README and feature documentation describe
  the policy.

## Remaining gaps identified in the latest audit

The following is an audit of the implementation at the time of this handoff,
not proof that every listed risk is a bug or that the list is exhaustive.
Verify the current code and rules before changing it:

- **Mission decisions:** Target selection uses heuristic weights and distance
  with limited points and deadline urgency, rather than systematically weighing
  feasibility, progress, risk and conflicts. Bots can pursue named enemy units
  only when their identity is visible. Bishops can approach uninspectable
  enemies to scout, but exploration is not comprehensive. Castle and province
  holding missions retain required units while allowing others to leave, and
  some competing unit-specific goals split their stack; conflicts still need
  broader evaluation and integration coverage.
- **Permanent objectives and penalties:** Expansionist, Monopolist, Richest,
  Builder, Defendor, Pacifist, Homewrecker and Plotter have partial heuristics,
  not comprehensive strategies. Powerful now influences purchases and voluntary
  combat risk, but still lacks a comprehensive strategy for gaining and retaining
  a unit-count lead. Clean Dynasty and loss penalties need more explicit
  strategic attention. Threatened mobile royals may retreat,
  but royal and capital safety are not comprehensively evaluated.
- **Movement and combat:** Bots replan one step at a time. They estimate
  visible battle strength through the normal battle calculator, approximate
  unknown unit types and hill defence conservatively, and account for their
  own joining siege attackers. This remains an estimate, not a prediction of
  hidden garrisons, allied orders, cards or simultaneous movement.
- **Diplomacy and rewards:** Bots propose simple one-for-one trades based on
  shortages and surpluses, including without seeing the recipient's balance,
  subject to normal trade validation. Bots may end an
  alliance for Homewrecker, Plotter or a visible keep-enemies-out intruder.
  Allied spoils voting now starts with
  the bot's own objectives and public scores, but its concession policy is
  deliberately simple: once all players have voted, bots follow the first
  human vote, or the first participant's vote in an all-bot disagreement.
  Capture and battle-card decisions also need more strategic evaluation.
- **Economy and special actions:** Purchase and card-target heuristics are
  limited; mercenary deployment favors visible threats and threatened castles,
  but is not a comprehensive strategic placement policy. Review actions against
  objectives and current needs. Not using the private-chat intercept card is
  intentional under the agreed no-private-chat constraint, not a feature gap.
- **Verification and integration:** Existing tests cover selected examples, not
  every mission, objective, conflicting priority, action or host lifecycle.
  A Firefox smoke test exercised one human and three bots through three rounds
  with a locally stubbed relay. The host tests mock substantial game systems,
  and real network/Supabase multiplayer end-to-end testing remains unverified.
  Extend hidden-information
  invariance checks beyond the movement planner to host-side bot decisions,
  and verify invalid-plan recovery and progress across complete games. Treat
  these as unverified areas until a reproducible issue is established.

Start by inspecting those files and tracing the existing APIs and rules. In
particular, review `js/game.js`, `js/game-state.js`, `js/mission-rules.js`,
`js/objective-rules.js`, `js/movement-rules.js`, `js/planning-rules.js`,
`js/path-planning.js`, `js/siege-rules.js`, `js/prisoner-rules.js`,
`js/diplomacy-rules.js`, `js/resource-purchases.js`, `js/province-food.js`,
`js/mercenaries.js`, `js/allied-resolution.js`, `js/battle-rules.js`,
`js/starting-position.js`, and the corresponding UI and tests. Verify the
current behavior and exact schemas directly rather than relying on this summary.

## Work to finish

1. **Audit current behavior and safety.** Identify incomplete strategies and
   correctness bugs in the existing bot code and its integration. Check that
   bots only decide from human-visible information even when helper functions
   internally query the full host state. Do not leak or use hidden information
   as a tactical advantage. Preserve the existing player-facing visibility
   model, including public towers/gates, allied vision, Bishop inspection,
   resource visibility settings, and permitted private intel.

2. **Cover every currently issued mission and permanent objective.** Derive
   the complete inventory from mission/objective generation and progress code,
   including any legacy states that can occur in existing snapshots. Ensure
   each category has an intentional, tested strategy, not just a switch case:
   attack/capture/kill, avoiding attack or loss, defending units/castles/sites,
   raiding, sieges and cancellation, holding and freeing prisoners, fallback,
   returning/entering/holding provinces, remaining stationary, castle-garrison
   missions and keeping enemies out. Account for Expansionist, Monopolist,
   Richest, Powerful, Builder, Clean Dynasty, Homewrecker, Plotter, Defendor,
   Pacifist and score penalties. Prefer goals by achievable value, urgency,
   risk, existing progress and conflicts; don't defeat long-term objectives
   accidentally for low-value short-term gains. Never imply success is
   guaranteed when a mission is impossible or information is unavailable.

3. **Make plans strategically useful and legally valid.** Handle single units,
   stacks, splits, transfers and merges; terrain, gates, shared allied squares,
   visible enemy forces, unseen threats, Pawn/prisoner rest, immobilization,
   force march, raids and siege resources/timers, sallies and simultaneous
   collisions. Avoid unsafe royal exposure, defend threatened assets, and
   support sensible multi-turn progress. Honor target-unit-specific and
   hold/streak constraints, and replan as the state changes. Run all actual
   actions through the same authoritative validation/rules as humans. Do not
   read hidden plans or predict opponent actions as facts.

4. **Finish economy and interaction behavior.** Evaluate recruitment,
   upgrades, resource production, food/rebellion prevention, saving for goals,
   mercenary purchase/auction/bidding/deployment, prisoner management, and
   useful Lucky Cards and battle cards. Review every available special action;
   make an intentional decision for each, without violating the no-private-chat
   requirement. Improve structured diplomacy, trades, alliances, war and
   allied-spoils choices so they respect the bot's own aims and the currently
   visible game state. Prevent deadlocks, repeated purchases/actions, invalid
   plans, stale actions and silent failures.

5. **Cover the whole multiplayer lifecycle.** Test one human plus bots and
   multiple humans plus bots, 2–4 total players, all starting-position modes,
   custom setups, both board sizes, agreement province claims, fog and resource
   settings, timer enabled/disabled, human commit/unlock and timer expiry,
   simultaneous proposals, auction pause/resume, pending placements, battle
   and spoils decisions, eliminated/spectating players, disconnect/reconnect,
   skipping disconnected humans, game over, restart and return to lobby. A bot
   must not block a match when its own input is needed, and no bot should
   acquire a human slot or interfere with human authority.

6. **Verify behavior, not just code paths.** Add deterministic unit tests for
   every mission/objective/action category and conflicting priorities; tests for
   observation isolation and hidden-information invariance; and host-level
   multiplayer integration tests using real bot logic and host validation.
   Include multi-round scenarios that demonstrate measurable progress or
   correct protective behavior, plus regression cases for the lifecycle and
   corner cases above. Where available, perform an actual browser/multiplayer
   smoke test rather than relying only on mocks. If a browser or Supabase setup
   is unavailable, state that explicitly instead of claiming end-to-end
   verification.

7. **Documentation and handoff.** Update directly affected user-facing
   documentation to describe actual capabilities, operation and limitations.
   Follow applicable project instructions for
   `FEATURES_AND_CORNER_CASES.md`. Finish with a truthful concise report of
   what is implemented, validation actually performed, and any remaining gaps.
   Do not commit unless I explicitly ask.

## Validation starting point

There is no package manifest at the repository root. Tests use Node.js and/or
GJS; check each test's first line for its intended command and required source
loading. These focused commands passed in the previous session:

```bash
node tests/bot-observation.js
node tests/bot-players.js
gjs tests/multiplayer-turns.js
node tests/private-chat.js
node tests/starting-position.js
node tests/battle-rules.js
node tests/automatic-battles.js
node tests/mercenaries.js
git --no-pager diff --check
```

In the previous session, the documented GJS command for
`tests/path-planning.js` failed its forest-concealment assertion on both the
working tree and an unmodified `HEAD` baseline. `node tests/objectives.js`,
`node tests/prisoners.js`, `node tests/diplomacy.js`, and
`node tests/resources.js` also failed on that baseline. Re-run and investigate
as relevant; do not assume these remain unchanged or blame new changes without
comparing against a clean baseline. Run broader existing tests when the
affected code requires them and report any failures accurately. A later
`node tests/board-recovery.js` run also failed on a missing recovery badge; the
test and every source file it loads were unchanged from `HEAD` in that run.

### Latest validation: Powerful-aware combat and threat policy

The following commands passed after the latest follow-up:

```bash
node tests/bot-players.js
node tests/bot-observation.js
node tests/battle-rules.js
git --no-pager diff --check
```

`gjs tests/multiplayer-turns.js` failed at line 1810 with
“Bots prepare once during planning without committing before humans”.
The same command failed at the same assertion in a clean detached worktree at
`1539c08a8b5b22cb1059ab92833ec2f5bb405565`, establishing that this failure
predates the Powerful-aware change. Its root cause remains unresolved; do not
treat the earlier historical pass above as current integration verification.
The temporary baseline worktree was removed. No browser or live multiplayer
verification was performed for this change.
