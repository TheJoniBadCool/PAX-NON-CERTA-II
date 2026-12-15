# Bot intelligence roadmap

This document tracks the remaining work to make the built-in multiplayer bots
more strategically capable. It is an implementation checklist, not a claim of
complete bot coverage. Update the checkboxes only when the behavior is
implemented and its acceptance checks pass. Keep gameplay rules authoritative
in the existing rules modules; bot strategy must not introduce new rules.

## Invariants

- Bots are local, rule-based opponents; do not add an external AI service or
  transmit game state to a third party.
- Decisions use only the bot's `getBotObservation()` view and information
  public to that player. Hidden state must not influence decisions, including
  indirectly through helper functions.
- Submit plans through the host's normal sanitization and validation. Preserve
  human authority, timing, multiplayer lifecycle, and existing game rules.
- Use sensible heuristics for ordinary decisions. Ask before making a genuinely
  important undefined gameplay or UX decision.
- Private chat, including intercepts, remains unused by bots.

## Status key

- `[x]` Implemented and verified for the stated scope.
- `[ ]` Not complete. A code path or a few examples alone do not count as
  coverage.

## 1. Shared strategic goal evaluation

- [x] Score movement goals using mission reward, deadline and progress,
  permanent-objective value, route length, visible danger, battle odds, and
  existing soft assignments.
- [x] Add deterministic tests for score factors and a two-army scenario that
  assigns armies to distinct viable targets.
- [x] Inventory every goal producer and record its eligibility rules,
  destination, score inputs, and whether it is a hard constraint or a
  preference (inventory below).
- [x] Give every goal producer an intentional value and feasibility check;
  remove or explain any path that bypasses the shared scorer.
- [x] Check that equivalent goals from missions, objectives, defense, and
  ordinary strategy use consistent score scales and tie-breaking.
- [x] Model the cost of diverting a unit from its current assignment, including
  travel already completed and the value of preserving useful progress.
- [x] Resolve conflicts among mission rewards, permanent objectives, penalties,
  immediate survival, and defense with a documented priority policy.
- [x] Add deterministic tests where an urgent feasible goal beats a valuable
  but infeasible one.
- [x] Add tests proving a weak short-term reward does not override a strong
  protective goal without a measurable reason.
- [x] Add tie and near-tie tests to ensure goal selection is stable and
  deterministic.
- [x] For named-unit `hold-nearby` and `hold-province` goals, discount an
  interrupted consecutive streak when estimating a multi-step route. Preserve
  raid turns and holds maintained by the first step. Strategy and mission
  progress tests cover the choice; movement in the progress test is simulated,
  not passed through multiplayer sanitization and resolution.
- [x] Give an expiring last named-unit `hold-nearby` or `hold-province` goal
  no score when its optimistic travel and remaining hold cannot finish before
  refresh. Retain carryover goals and streaks maintained on the first step.
  Strategy, observation isolation and real mission refresh tests cover this;
  movements in mission tests are simulated, not host-sanitized or resolved.
  Travel estimates do not account for all rest, river delays or future changes.

### Goal producer inventory

`targets()` is the shared movement-goal producer. Its candidates are preferences
unless a stated eligibility gate excludes them; routes, prohibited targets,
stale/completed objectives and missions, and the final positive-score check are
hard filters. An observed route must exist and its first step must pass board,
terrain, gate, reservation, and visible-combat checks before a movement order
is produced. Movement orders still pass through the host's normal validation.

| Producer | Eligibility and destination | Producer value and shared score inputs |
|---|---|---|
| Mission goals | Active, untriggered missions; membership, named target, ownership, garrison eligibility, visible threat, and deadline gates vary by kind. Destinations include the named square/province/castle, eligible visible hostile units, or visible threats to protected assets. Hidden named targets may produce a scout square, never an inferred target location. | Hold/return/enter/nearby 45; fallback 28; raid/capture-castle/hostile-unit 35; garrison/hold-castle 40; protect-resource threats 42 (site 30); protect-castle 42; keep-enemies-out 42; scouting 24. The shared scorer adds mission points, progress, expiry feasibility/urgency, route length, existing same-goal assignments, visible battle odds and threats, visibility, and protected-asset value. |
| Hostile castle goals | A mobile army with a non-prisoner Pawn may target a visible hostile Tower unless allied, prohibited by a mission, or subject to a no-siege restriction. Objective variants target relevant castles for active Expansionist, Homewrecker, Monopolist, Conquer, Defeat, or legacy Protector. Completed Homewrecker/Expansionist objectives do not modify ordinary castle value. | Ordinary castle base is 14 (22 for Rebels). Expansionist adds up to 2.4 based on public standings; active Homewrecker adds at least 8 or twice its points; objective-specific goals use the same point-reward multiplier as missions. Shared objective points, standings, threats, odds, route length and assignments then apply. |
| Defense and reinforcement goals | Threatened friendly castles or Royal stacks are destinations; visible attackers are also candidate destinations when hostile action is allowed. Royal and protected-unit restrictions constrain which goals their stacks may take. | Base 48 for critical castles, 40 for vulnerable Royals, and 32 for visible attackers. The shared scorer values visible danger and scored castle/Royal assets, and discounts exposure, route length and redundant assignments. |
| Resource-site goals | A Pawn or Horse may target a site not controlled by the bot or an ally. Richest adds gold-site preference; stock below three raises the ordinary resource preference. | Base 8 or 18, plus an 8-point Richest addition for gold. Shared objective points, threats, route length and assignments apply. |
| Opponent-objective goals | Visible targets for Defeat, Death, Protector, Executioner, and Plotter are eligible only while the objective is incomplete and hostile action is permitted; Death/Plotter can generate a scout square for an unavailable target. | Defeat/Death/Protector use base `24 + 2 * points` (default 4); Executioner uses `22 + 2 * points`; Plotter uses 32 and scouting 24. Shared objective points, attack odds, visible threats, route length and assignments apply. |

Awarded points use one shared multiplier for mission and permanent-objective
rewards (`0.75 + clamp(points, 1, 6)/8`). Goal-type base weights remain
intentionally different to express role and urgency, and mission expiry,
progress, objective standings and defensive value still adjust scores
separately. Cross-category point-scale regressions cover 0, 2, 4, 8, 12, and
16 points. Tie-breaking for all producers uses score, then fewer route steps,
destination row/column, and assignment key; a strictly higher score is never
rounded into a tie.

The host retains accepted bot goal assignments privately for the current match
and exposes each bot's own records only through its detached observation.
Rejected or non-movement orders do not create commitments; a move without a
valid attached goal clears that unit's previous commitment. When the prior
goal remains a feasible candidate, observed displacement since the last accepted
order increases its continuity value and creates a soft, current-value-weighted
diversion cost. Stale goals create no penalty, and substantially better goals
can override continuity. Assignment history resets with a new match and is
not serialized to clients; it does not survive a host restart. Deterministic
strategy checks cover retained progress, stale goals, and overriding higher
value; observation checks cover detached player isolation, and host tests cover
recording only assignments attached to validated movement orders.

Non-goal actions intentionally do not compete in this movement scorer: a
protective retreat is an immediate safety override; siege cancellation,
assault, and sally decisions use siege state and battle feasibility; retaining
a raider or required garrison is a role constraint; prisoner, purchase,
diplomacy, and card choices have separate action policies. Generic resource
raiding is a stationary role choice at a qualifying site, while moving toward
the site is still scored as a resource-site goal. These are documented
exceptions, not alternate movement-goal producers.

### Strategic conflict priority

1. Legal-action prohibitions and authoritative rules are hard constraints;
   strategy never overrides them.
2. A non-tower stack with a Royal and an observed hostile combat stack within
   territory distance two enters emergency handling before mission holds,
   objective rewards, or ordinary goals. The bot takes a legal adjacent move
   only when visible, proximity-weighted battle risk decreases; if no such
   escape is available, it does not divert that Royal into a reward-seeking
   goal. A stay-still mission cannot block this response. This is a conservative
   heuristic over observed threats, not a guarantee against hidden or
   simultaneous attacks.
3. If there is no immediate Royal emergency, missions and permanent-objective
   rewards share the awarded-point multiplier. Mission feasibility, deadlines,
   and accrued progress, plus public objective standings and goal-specific
   value, remain explicit adjustments rather than a blanket mission-first or
   objective-first rule.
4. Defense of non-Royal castles and assets competes through the shared score:
   visible threat, the value of scored holdings, capital-loss penalties,
   defensive missions, and the opportunity reward are all considered.
   Intentional loss may win only when its scored reward exceeds the currently
   modeled protection cost; Royal presence and explicit protected-unit
   constraints still prevent the intentional-loss shortcut.

Deterministic strategy tests cover emergency escape against high-value hold and
attack missions, an offensive objective, and a Royal-death penalty; they also
cover the case where terrain leaves no legal safe escape. Existing regressions
cover scored castle-loss tradeoffs and defense priorities.

## 2. Mission coverage

Derive current and legacy mission shapes from mission generation, progress
resolution, snapshots, and rules before changing behavior. For each mission,
identify who or what can satisfy it, its progress and completion rules, and
whether progress carries over. Add strategy-level tests for constraints,
conflicts, and unavailable information; use host sanitization and normal
resolution when validating movement.

- [x] Inventory current and legacy mission schemas, including target IDs,
  progress fields, refresh timing, carryover rules, and completion triggers.

### Current and legacy schema inventory

The current schemas below are generated in `issueMissionBatches()` and
resolved by `updateMissionProgress()` / event handlers in
`js/mission-rules.js`. Generated missions have `status: "active"` and `points`;
unit references are snapshots containing an ID, name, and type, while player
IDs are one-based. Fields named `display` are presentation metadata. Progress
fields are stored on the mission object, so they persist with carried missions.

| Kind | Generated target and progress fields | Completion and expiry semantics |
|---|---|---|
| `attack-player` | `targetPlayer`, event flag `triggered` | Completes when the bot attacks that named player in battle. |
| `attack-unit` | `targetPlayer`, `targetUnit`, event flag `triggered` | Completes when the bot attacks the named target unit in battle. |
| `kill-unit` | `targetPlayer`, `targetUnit` | Completes only when that ID is dead; capture, retreat, and temporary absence are not kills. |
| `capture-unit` | `targetPlayer`, `targetUnit`, event flag `triggered` | Completes on capture of the named unit from the named original player. |
| `kill-royal` | `targetPlayer`, `targetUnit` | Completes when the named Royal is no longer living on board, in retreat, or in custody. |
| `hold-prisoner` | `targetPlayer`, `targetUnit`, `streak: 0` | Completes after holding the named unit as a prisoner of the bot for eight consecutive completed rounds after its capture round; otherwise streak resets. |
| `release-prisoner` | `targetPlayer`, `targetUnit`, event flag `triggered` | Completes when the bot legally releases the named captive; fails if the unit dies first. |
| `free-prisoner` | `targetPlayer`, `targetUnit` | Completes when the named bot-origin captive is no longer a prisoner and is owned by the bot; fails if the unit dies first. |
| `no-attack-player` | `targetPlayer`, `required: 12`, `streak: 0` | Fails on an attack against the named player; otherwise streak advances per completed round and completes at the requirement. |
| `avoid-player` | `targetPlayer` | Fails if that opponent attacks the bot; if active at expiry, it is completed as a sustained mission. |
| `protect-unit` | `targetUnit` | Fails if the unit is attacked or is absent from board and retreat; if active at expiry, it is completed as sustained. |
| `avoid-capture` / `avoid-kill` | `targetUnit` | `avoid-capture` fails on death or capture by another player; `avoid-kill` fails on death. Active missions complete as sustained at expiry. |
| `protect-castle` | `castleId`, display `castleName` | Fails when no non-prisoner unit of that castle remains bot-owned; otherwise completes as sustained at expiry. |
| `protect-resource` | `province`, `resourceType`, `square`, `targetPlayer` (site owner) | Fails if the bot loses the province or an enemy raids the site; otherwise completes as sustained at expiry. |
| `keep-enemies-out` | `required: 12`, `streak: 0` | Fails if an active opponent occupies bot-owned territory; otherwise streak advances per completed round and completes at the requirement. |
| `capture-castle` | `targetPlayer`, `castleId`, `square`, display `castleName` | Completes when the named castle ID is owned by the bot. |
| `no-siege-castle` | `targetPlayer`, `castleId`, `square`, display `castleName` | Fails when the bot starts a siege of the named castle; otherwise completes as sustained at expiry. |
| `cancel-siege` | `siegeId`, `targetPlayer`, `castleId`, `square`, `pieceId`, display `castleName` | Completes when the named bot siege has been canceled and no bot attacker remains. |
| `raid-count` | `targetPlayer`, `province`, `resourceType`, `square`, `required: 4`, `turns: 0` | `turns` counts non-consecutive completed rounds with an eligible Pawn/Horse at the site while the target player owns the province; completes at `required`. |
| `hold-unit-group-castle` | `targetTypes` (currently `["q","k"]` or `["p","n"]`), `castleId`, display name, `required: 6`, `streak: 0` | Completes after the required consecutive progress rounds with an eligible non-prisoner group member at the named owned castle. |
| `hold-province` | `targetUnit`, `province`, `required: 4..8`, `streak: 0` | Completes after the required consecutive rounds with the named owned unit in the target province. |
| `fallback` | `units`, `all` | Completes when selected units (or all mobile units) are in bot-owned provinces; `all` also requires no retreating mobile units. |
| `return-unit` | `targetUnit`, `province` | Completes when the named owned unit is in the bot-owned destination province. |
| `enter-enemy-province` | `targetPlayer`, `targetUnit`, `province` | Completes when the named owned unit enters the province while it remains owned by the named opponent. |
| `hold-nearby` | `targetUnit`, `square`, `required: 4`, `streak: 0` | Completes after consecutive progress rounds with the named owned unit on the exact square. |
| `stay-still` | `targetUnit`, `lastSquare`, `required: 6`, `streak: 0` | Completes after consecutive progress rounds at `lastSquare`; missing unit fails. `lastSquare` is updated to the unit's current square on each progress check. |

Threat-triggered generated kinds are `avoid-player`, `protect-unit`,
`avoid-capture`, `avoid-kill`, `protect-resource`, `protect-castle`, and
`keep-enemies-out`; generation requires their corresponding opposing mission,
unit, site, castle, or territory threat. Current generation no longer issues
`raid`, `raid-three`, `hold-castle`, or `hold-unit-type-castle`, but resolution
still supports legacy snapshots: `raid` completes only on a matching resource
production event; `raid-three` counts three non-consecutive site rounds;
`hold-castle` requires its listed units together at the castle for a streak;
`hold-unit-type-castle` requires a matching eligible unit there for its
streak. These are distinct schemas and rules, not aliases.

Each batch stores `startRound`, `expiresRound`, `missions`,
`completedMissions`, `completedThisCycle`, `hadMissionsThisCycle`,
`nextMissionCount`, and progress/refresh guards as applicable. Ordinary batches
span 12 rounds; targeted refreshes expire at that player's next 12-round
boundary. Newly issued missions are prepended to unfinished older missions.
At refresh, completed/sustained entries are recorded; if work remains, the
oldest final entry is discarded. If no mission completed during a cycle that
had missions, the player receives the mission-failure penalty. Thus progress on
unfinished earlier entries carries over; the last unfinished entry is at risk
of removal.

Multiplayer sync includes only the recipient's mission batch and points.
Snapshots without mission fields default to empty batches and zero points.
There is no migration for removed names such as `avoid-attack-unit`,
`protect-king`, `defeat-player`, `protect-player`, or `take-castle`; these are
not supported aliases, and unknown kinds are rejected by mission labeling.

- [x] Hostile targets:
  - [x] `attack-player`: pursue only the named opponent and stop when stale,
    complete, allied, or not legally attackable.
    Strategy coverage checks named-target selection, triggered completion,
    alliance and elimination staleness, and conflict with a no-attack mission.
  - [x] `attack-unit`: use the specified visible target; do not infer a hidden
    target's position or state.
    Targeted-movement tests cover exact named targets, and a hidden-target
    regression confirms this mission does not generate a scouting destination.
  - [x] `kill-unit`: distinguish kill completion from capture, retreat, or
    temporary absence of the target.
    Movement pursues only the exact visible, non-prisoner target; absent or
    captured targets do not produce speculative scouting goals. Mission
    progress tests verify that temporary absence, retreat, and capture remain
    active and only a recorded death completes and scores the mission.
  - [x] `capture-unit`: prefer legal capture opportunities and account for
    prisoner capacity, release consequences, and mission expiry.
    Pursuit is limited to the exact visible, non-prisoner target still owned by
    the named player. Capture rewards compete with execution/hold value and are
    ignored for triggered or expired batches; existing-captive decisions retain
    their release and objective tradeoffs. There is no prisoner-capacity rule
    in the game rules, so the bot does not invent a cap. Strategy checks cover
    target legality and reward conflicts; the mission integration test verifies
    capture and later kill scoring through normal prisoner resolution.
  - [x] `kill-royal`: evaluate visible defenses and royal/capital risk before
    committing; do not assume hidden defenders are absent.
    Pursuit requires the named Royal to be visible and still associated with
    the mission's original player; a hidden target does not create a speculative
    scout goal. The shared battle threshold evaluates visible defenders, while
    Royal-stack emergency handling takes precedence over the kill reward.
    Strategy tests cover hidden targets, unfavorable and favorable visible
    fights, and declining a mission attack when an own Royal has no safe
    retreat. Hidden and simultaneous threats remain outside the observation.
  - [x] Cover legacy aliases and snapshots for each hostile-target mission.
    Repository history confirms `attack-player`, `attack-unit`, `kill-unit`,
    `capture-unit`, and `kill-royal` retained their target ID/player snapshot
    fields; no renamed aliases exist for these hostile-target kinds. An
    observation regression verifies all five old-format snapshots preserve
    player, target ID/name/type, status, and detached ownership. Removed
    `avoid-attack-unit` was a restraint mission, not an alias for `attack-unit`;
    other removed kinds remain unsupported rather than being guessed or
    silently reinterpreted.
- [x] Stop giving movement or diplomacy priority to already-triggered
  attack-player, attack-unit, capture-unit, and legacy raid events while they
  await mission processing. Continuing hold missions remain active. Scoring,
  alliance decisions, and the host's war decision have focused regressions.
- [x] Restraint and protection:
  - [x] `avoid-player` and `no-attack-player`: prevent prohibited attacks
    across ordinary attacks, retaliation, cards, and special actions. Planner
    tests cover prohibited and unrelated targets; host card-path tests verify
    the policy for targeted hostile cards.
  - [x] `protect-unit`: keep the named unit safe using safe retreats or a
    reachable non-royal escort when visible danger makes retreat unavailable.
    Visible-threat, siege, voluntary-attack, and escort-priority regressions
    cover these choices; hidden and simultaneous threats remain uncertain.
  - [x] `avoid-capture` and `avoid-kill`: retreat or reinforce when appropriate
    while preserving legal, useful alternatives. Safe retreats and visible-threat
    escort regressions cover both constraints without diverting Royals as escorts.
  - [x] `protect-castle` and `protect-resource`: identify the correct owned
    target and respond to visible threats without over-defending. Castle defense
    is tied to the owned `castleId`; resource defense validates the observed
    site, resource type, square, and province ownership before scoring threats.
    Tests cover castle-loss conflicts and stale/lost resource targets.
  - [x] `keep-enemies-out`: cover legally adjacent entry routes using visible
    active opponents and distinguish occupied intruders from unthreatened or
    completed restrictions. Route, strength, and information checks keep
    boundary guards conservative; deterministic tests cover entry, invasion,
    no-threat, and completion cases.
- [x] Province and positioning goals:
  - [x] `hold-province`: reach and retain the correct province; account for
    interruption, streak reset, carryover, and refresh. Strategy and multi-round
    mission-progress tests cover both 12x12 and 16x16 boards.
  - [x] `return-unit`: return the named unit to its required destination and
    handle missing, captured, or eliminated units. Strategy tests cover stale
    destinations and captured targets; multi-round mission scoring is exercised
    on 12x12 and 16x16 boards.
  - [x] `enter-enemy-province`: use current ownership and legal movement, and
    stop pursuing when the target or mission is stale. Strategy tests cover
    ownership changes, elimination, alliances, and missing/captured targets;
    multi-round scoring runs on 12x12 and 16x16 boards.
  - [x] `hold-nearby`: use the correct named unit and exact-square rule; cover
    interrupted streaks and multi-step travel feasibility. Deterministic
    strategy and multi-round progress tests cover the supported flow.
  - [x] `stay-still`: avoid unnecessary movement without trapping a threatened
    unit or a unit required for a higher-priority mission. Progress, expiry,
    Royal-escape, and competing-mission tests cover these constraints.
  - [x] `fallback`: identify the selected-unit/all-unit condition and only use
    currently bot-owned provinces as destinations. Shared danger scoring,
    destination staleness, completion, and multi-round scoring are covered by
    strategy and mission-progress tests; hidden or simultaneous threats cannot
    be guaranteed safe.
- [x] Castle and siege goals:
  - [x] `capture-castle`: distinguish ownership capture from occupation and
    avoid redundant attackers after the objective is secured. Target validity
    checks cover named castle ownership, alliance, and fog; mission scoring is
    tested across rounds on both supported test board sizes.
  - [x] `no-siege-castle`: avoid starting or prolonging a prohibited siege,
    including through indirect orders. Siege restrictions share one target
    check across direct, route, and rest-turn attacks; an existing prohibited
    siege is canceled, and capture goals cannot bypass the restriction.
  - [x] `cancel-siege`: select a legal cancellation action and account for
    resources, timers, and alternative defensive actions. Cancellation remains
    legal during immobilization, needs no siege resources or ready timer, takes
    priority over assault, and withdraws every friendly attacker before the
    named attacker to satisfy the mission.
  - [x] `hold-castle`: use eligible named non-prisoners and avoid diverting
    units when the hold is complete, stale, or cannot finish before expiry.
    Existing garrisons retain their named units; strategy regressions cover
    feasible pursuit, prisoners, completion, expiry, and current garrisoning.
  - [x] `hold-unit-group-castle` and `hold-unit-type-castle`: cover eligibility,
    prisoners, existing garrisons, carryover, and expiring streaks. Both
    schemas require a matching non-prisoner, avoid redundant garrisons, and
    gate travel against route length and the refresh deadline.
- [x] For current group and legacy type castle holds, seek an owned castle
  only when it lacks an eligible non-prisoner garrison; do not pursue a stale
  or already infeasible expiring hold. Royals assigned to an unfilled hold
  do not divert to unrelated goals. Strategy tests cover carryover and
  conflicts; mission scoring is verified across rounds with simulated
  movement, not multiplayer sanitization and resolution.
- [x] For those group and type holds, account for travel and the reset of an
  interrupted streak before pursuing an expiring last mission. An immediate
  arrival can maintain the streak; unreachable castles do not constrain
  Royal goal selection. Tests cover competing missions, carryover, completed
  holds, observation isolation and actual mission scoring with simulated
  movement. Estimates are optimistic about rest and future changes; host
  sanitization and movement resolution are not covered.
- [x] Raiding:
  - [x] `raid-count`: identify eligible resource sites and raider types; account
    for required turns, credited nonconsecutive turns, and refresh timing.
    Pursuit now requires the exact public site, resource, hostile owner, and
    eligible Pawn/Horse; tests cover stale targets, accumulated turns, expiry,
    and simulated multi-round scoring on both board sizes.
  - [x] Legacy `raid` and `raid-three`: preserve their distinct production,
    count, and streak semantics rather than treating them as aliases. Regression
    tests prove that `raid` needs its matching production event while
    `raid-three` counts qualifying rounds non-consecutively.
  - [x] Check site ownership, accessibility, current stock, resource reserves,
    and whether an ordinary raid would conflict with an objective. Allied sites
    are excluded, routes require legal access, stock changes site value and
    whether a raider stays, and stronger feasible missions can take precedence.
  - [x] Test carryover, completion, stale targets, impossible routes, and an
    expiring mission whose remaining turns cannot be completed. Coverage spans
    strategy, authoritative progress, and multi-round movement simulations.
- [x] For `raid-count` and legacy `raid-three`, stop retaining a raider or
  pursuing a route when the last mission cannot finish its remaining raid turns
  before refresh, even with one move per round; preserve carryover and credited
  nonconsecutive turns. Strategy tests cover both forms, and current raid
  scoring and a competing mission are tested across rounds with simulated
  movement, not host sanitization or resolution. Travel feasibility remains
  optimistic about rest, obstacles that change, and future conflicts.
- [x] For legacy single-production `raid` missions, keep one eligible raider
  on the matching hostile site until the production event, including when
  stock is plentiful. Ignore triggered or stale missions and a last mission
  that expires before the next production; allow carryover missions to wait.
  Tests use real production and mission scoring with a stationary raider, not
  host sanitization or movement resolution.
- [x] For an expiring last legacy `raid`, suppress the mission goal when the
  earliest production after the route's optimistic arrival is after refresh.
  Keep carryover raids eligible and allow arrival on a production round.
  Strategy and observation-isolation tests and actual production and mission
  scoring cover this, with simulated movement rather than host sanitization
  and resolution. Generic resource goals may still send a raider to the site;
  estimates do not account for rest, river delays, or future changes.
- [x] For `stay-still`, retain a unit for a feasible streak or a mission that
  currently carries over, but do not immobilize it for an infeasible last
  mission. If its observed position differs from `lastSquare`, account for the
  reset round before estimating completion. Tests cover competing missions,
  royal escape, castle garrisons, and hidden-state invariance; mission scoring
  is verified across rounds with simulated movement, not host sanitization or
  movement resolution. The estimate uses the current mission order and cannot
  predict future completions, threats, or interruptions.
- [x] Prisoner missions:
  - [x] `hold-prisoner`: retain only the required captive and weigh custody
    progress against release missions, objectives, and capacity. A hold counts
    only when its target player matches the captive's original owner; tests
    cover custody rounds, deadlines, release/kill conflicts, and Bounty.
  - [x] `release-prisoner`: identify the required captive and release only
    when the action is legal and consistent with higher-priority constraints.
    Release value now requires the mission's target player to match the
    captive's original owner; tests cover conflicting holds, executions,
    Plotter progress, capture timing, and stale ownership.
  - [x] `free-prisoner`: identify the intended ally/prisoner and choose a legal
    rescue route or action without assuming hidden custody information. A
    visible target must still be held by the named opponent and originate from
    the bot; otherwise only conservative scouting is possible. Tests cover
    valid, transferred, and released targets.
  - [x] Cover capture-mission triggers, including the round capture occurs and
    the effect of release, death, alliance, or elimination. Capture scores on
    the capture round and remains scored after later disposition; impossible
    pre-capture death and dead custody targets fail, while alliance release
    completes the free-prisoner goal.
  - [x] Test conflicting prisoner missions and objectives, deadlines,
    carryover, stale prisoner IDs, and impossible actions. Strategy tests cover
    hold/release/kill/Plotter conflicts and expiry; mission tests verify capture,
    release, death, and alliance transitions.
- [x] For every issued mission category, test impossible, stale, hidden-target,
  completed, expiring, and carryover cases without treating unavailable
  information as known. The schema-specific matrix in `tests/bot-players.js`
  covers all 31 current and legacy labeled kinds: blocked routes, stale unit,
  Castle, site, siege or player targets, lifecycle windows, last-mission
  arrival deadlines, and carryover. Anonymous hostile units cannot become
  named targets; eligible prisoner missions may scout, and recorded public
  Castle/site destinations remain public information. Own-unit and untargeted
  missions have no hidden target to discover. `tests/bot-missions.js` also
  mutates hidden composition, custody, stocks, missions and plans for every
  kind while requiring identical real observations and strategic decisions.
  - [x] Add a lifecycle matrix for all 31 current and legacy labeled mission
    kinds through actual planning, goal assignments, alliance/hostile-action
    decisions, and capture choices. Completed, failed, not-yet-started, and
    expired missions behave like no mission; the first batch round remains
    eligible, and carryover missions do not inherit the last mission's imminent
    removal. The shared scorer likewise rejects inactive batches and completed
    or failed missions. The matrix now uses each kind's actual schema fields
    and includes per-kind impossible, stale, concealed and expiring scenarios.
  - [x] Give an expiring last movement mission no value when even optimistic
    arrival is after refresh, including hostile targets, Castle capture,
    fallback and defensive goals. Named holds retain their existing
    first-step streak calculation, so entering a target province immediately
    can still maintain progress despite a farther chosen destination.
    Per-kind scorer and planner tests cover suppression and carryover.
    These remain optimistic estimates, not guarantees about rest, river
    phases, siege completion, battles or simultaneous changes.
  - [x] For `hold-prisoner` pursuit, discard a previous custody streak and
    require enough time for travel, capture, and eight full custody rounds
    before the last mission expires. Carryover missions remain eligible.
    Strategy tests cover exact deadlines and completed/hidden targets; real
    capture and refresh tests verify the boundary on both board sizes.
    Travel estimates remain optimistic and capture is not guaranteed.
  - [x] For named hostile-unit and prisoner missions, do not substitute an
    arbitrary opponent or Bishop scouting goal when a snapshot is missing
    the target unit ID. Strategy tests cover missing target objects and IDs;
    this does not change validation or repair malformed mission snapshots.
  - [x] For an expiring last `return-unit` or `enter-enemy-province` mission,
    give a route no movement-goal score when its optimistic arrival is after
    refresh. Arrival on the refresh round and carryover missions remain
    eligible. Scorer and planner tests cover both kinds and the exact boundary;
    estimates do not account for rest, river delays, or future conflicts.
    Other mission-related role restrictions may still affect the unit.
  - [x] For `return-unit` and `enter-enemy-province`, retain an eligible named
    unit already in the correctly owned province until round-end scoring.
    Other stack members can split away; stale ownership and completed missions
    do not retain the unit, and emergency Royal safety takes precedence.
    Strategy and host-sanitized two-round resolution tests cover a competing
    mission and subsequent progress. Simultaneous ownership changes and
    unseen threats can still prevent scoring.
- [x] For every issued mission category, run at least one multi-round
  progression test and one conflict test through the relevant decision path.
  `tests/bot-resolution.js` records coverage only after each scenario's
  assertions pass and compares both coverage sets against all 31 labeled
  mission kinds. Proposed moves pass through host sanitization; normal
  movement, battle, siege, prisoner, production and mission handlers resolve
  them. Deterministic battle fixtures control outcomes, not gameplay rules.
  This verifies representative per-kind acceptance cases on 12x12 boards,
  not every board size or possible composition.
  - [x] `attack-player` and `attack-unit` pursuit is accepted by the host and
    triggers only after an actual resolved battle; visible targets are reached
    through multiple host-sanitized planning and resolution rounds. An active
    `no-attack-player` mission blocks the same proposal. This covers the events
    and restraint conflict through host sanitization and normal resolution.
  - [x] A named `capture-unit` mission completes through a host-accepted attack
    and the normal capture choice; the same captive is retained for a
    compatible `kill-unit` mission and executed through a later validated
    prisoner action. The test verifies both mission scores and completed
    records. The capture target requires a first-round approach before the
    second-round attack; controlled battle rolls capture rather than route it.
  - [x] `kill-royal` completes through a host-sanitized attack, capture choice,
    custody progress, and validated execution. A compatible `hold-prisoner`
    mission delays execution until its custody score is earned;
    deterministic battle rolls cover the capture and the real mission handler
    records the Royal's death.
  - [x] `hold-nearby` and `hold-province` have multi-round regressions that use
    `BotPlayers.plan()`, host `sanitizePlan`, normal simultaneous movement
    resolution, and the real mission-progress rules. A host-resolved conflict
    case verifies a higher-value `hold-nearby` mission wins over a lower-value
    `hold-province` mission before either hold is established.
  - [x] `return-unit`, `enter-enemy-province`, and selected-unit and all-units
    `fallback` have host-sanitized multi-round resolution tests on a 12x12
    board. Each completes after a higher-value competing named-unit hold scores.
    Other board sizes and fallback retreat-state edge cases are not covered by
    these host-resolved tests.
  - [x] `raid-count` completes through host-sanitized movement and normal
    mission resolution on a 12x12 board after a higher-value named hold wins
    the initial conflict. The raid counts only once the eligible unit reaches
    the hostile resource site; no production event is assumed.
  - [x] Current group, legacy type, and named-unit Castle holds have
    host-sanitized multi-round conflicts with a higher-value nearby hold.
    After that hold scores, the eligible unit legally merges through an
    occupied friendly gate, enters the Castle, and completes its consecutive
    garrison requirement. The uninvolved escort remains present exactly once.
    These scenarios cover a 12x12 board, not all garrison compositions.
  - [x] `stay-still`, `hold-prisoner`, and `release-prisoner` have
    host-sanitized multi-round conflict scenarios. An attainable stationary
    streak delays a movement goal until it scores; a higher-value custody
    mission delays release until eight full rounds after capture have elapsed,
    then the normal release validator and resolver score the release and
    return the prisoner to its original owner's retreat queue.
  - [x] `free-prisoner` waits for a conflicting two-round no-attack streak,
    then pursues the inspectable bot-origin captive through accepted moves
    and normal unopposed recovery. Restraint and rescue both score; the freed
    unit remains alive and bot-owned.
  - [x] `avoid-player`, `protect-unit`, `avoid-capture`, and `avoid-kill`
    preserve a threatened Royal over a high-value attack goal and score
    through three normal protection rounds and expiry.
  - [x] `protect-castle` chooses a legal defensive sally over a conflicting
    loss objective and scores after three resolved rounds. `protect-resource`
    first reinforces its threatened site instead of taking a lesser attack
    reward, then scores through normal production and expiry.
  - [x] `capture-castle` starts, funds and resolves a real multi-round siege.
    A separate `no-siege-castle` conflict blocks that same target through
    three resolved rounds and scores restraint without capturing the Tower.
    `cancel-siege` waits while its batch is not yet active, then cancels a
    ready assault despite a higher-value capture mission and scores.
  - [x] `keep-enemies-out` patrols a threatened border before a lesser attack
    reward, rejects an intruder's alliance request through normal diplomacy,
    and removes the visible intruder through a resolved battle. Both cases
    earn consecutive progress and complete.
  - [x] Legacy `raid` and `raid-three` defer to a stronger named hold, then
    complete through real production and nonconsecutive site-round progress,
    respectively. Their distinct event/count completion semantics are tested.
  - [x] Repair the round-resolution fixture so unanswered battle/capture
    prompts cannot silently end the Node process before its assertions run.
    The fixture drives normal battle controls and validated bot capture
    choices, fails explicitly on an unfinished round, and checks attack
    completion in the real completed-mission list. Its raid scenario now has
    the required target square and an owned Royal for resource delivery.
- [x] Consider an active `bounty` objective when deciding whether to retain a
  newly captured enemy Royal; a completed Bounty no longer blocks Executioner.
- [x] For legacy `bounty`, account for the capture round and eight full
  custody rounds when comparing an expiring kill or release mission. Prefer
  earning both when the mission can wait; otherwise compare their points.
  Tests cover observation isolation, capture and prisoner decisions, and
  actual mission and objective scoring across rounds. They do not exercise
  host sanitization or account for future losses and changes to mission order.
- [x] Avoid proposing or accepting an alliance that would release the royal
  with the best custody progress for an incomplete legacy `bounty`, unless
  another captive is at least as far along. Include prisoners in the bot's
  retreating armies; a completed Bounty remains scored after release. Tests
  cover observation isolation, real diplomacy and prisoner release, and
  objective scoring across rounds. They do not exercise the host's automatic
  diplomacy loop or predict changes after an alliance request is sent.
- [x] Keep an active Richest raider on a needed gold site even when its current
  gold stock is already above the ordinary raiding threshold.
- [x] Pursue the named player for legacy `protector` objectives, with a
  strategy-level test. Broader objective conflict handling remains incomplete.

## 3. Permanent objectives and penalties

Use the objective generation and scoring logic as the inventory source. Dynamic
lead objectives need strategies that respond to public standings rather than
assuming a fixed target.

- [x] Lead objectives:
  - [x] `expansionist`: target useful expansion opportunities and recompute
    priorities as public standings change.
    Castle targets now share the value of the remaining hostile Towers in
    their province, so a one-capture province is preferred over an equally
    reachable province requiring multiple captures. Allied Towers make the
    objective target infeasible until control can change. Castle priorities
    continue to react to public province standings, favoring a tie-break
    opportunity over distant deficits and lowering attack priority while ahead.
  - [x] `richest`: balance gold-site control and production against reserves,
    safety, and the current leader's public score. Gold-site attraction reflects
    public production chance, upgrade level, and production interval; investment
    tapers with the bot's own observed Gold and increases by up to 50% when it
    trails the active public-score leader. Productive hostile Castles are also
    goals, while ordinary route and visible-combat safety checks remain in force.
    Tests cover public leads/deficits, own and hidden stocks, production yield,
    site access/safety, productive Castle control, and raider retention.
  - [x] `army` / Powerful: evaluate recruitable strength, upkeep, and public
    standings; avoid buying strength that creates a larger strategic loss.
    Recruitment value tapers with the last scored Powerful lead and public
    score position, rises when trailing, and uses only own observed combat and
    retreating units. No hidden opponent army counts are inferred. Food and
    planned-siege reserves remain purchase constraints; the game has no
    per-unit Food upkeep.
    Tests cover public leads and deficits, visible recruit limits, marginal
    strength, and preserving province-refill and siege Food reserves.
  - [x] `executioner`: pursue eligible captures and execution timing without
    violating Bounty, Pacifist, or prisoner-mission constraints. Pursuit is
    limited to inspectable combat stacks of active hostile players and uses
    the latest scored Executioner status, without inferring hidden execution
    counts. Pacifist and no-attack targets are excluded; matching mission
    rewards, feasibility, expiry, Bounty custody, Plotter, and Executioner
    value are compared before a prisoner action. Feasible custody can preserve
    both hold and kill value, while a sufficiently valuable expiring mission
    can outweigh an objective reward.
    Tests cover Pacifist, stale/ineligible targets, conflicting Bounty and
    prisoner missions, dynamic lead status, and real multi-round Bounty then
    prisoner-execution scoring.
- [x] Ownership and production objectives:
  - [x] `monopolist`: distinguish resource production from ownership/control
    and account for hostile Towers and site access. An ordinary raider can
    leave for a higher-value, reachable controlling Tower; an allied Tower in
    the province prevents treating a hostile Tower as an immediate control
    opportunity. Tests cover stale sites/ownership, allied and rebel Towers,
    gates, safety, observation isolation, production and a paid siege. The
    scoring test simulates the later Tower ownership change; it does not play
    a full siege to completion.
  - [x] `builder`: identify eligible construction and weigh cost, timing, and
    whether a build can score before the game or objective ends. Builder value
    applies only to uncredited Castle/site upgrades that can complete all
    remaining requirements using currently eligible targets; it weighs the
    configured purchase cost, stock scarcity, one economy purchase per round,
    and public score distance to the victory threshold. Multi-round Builder
    investments are deferred when any active player's current score is within
    one Builder award of victory. Host purchase validation remains authoritative.
    Tests cover target eligibility and prior credit, both construction costs and
    resource reserves, Builder completion timing, public-score timing, and
    once-per-round multiplayer purchase preparation.
  - [x] `defendor`: protect scored holdings and avoid leaving an uninvolved
    Castle without a combat garrison while the objective is active. Retain one
    non-Royal combat unit per Castle, except when it is mission-bound or an
    all-units mission applies; threatened Castle garrisons and ready defensive
    counterattacks continue to follow visible-safety and reward checks. Strategy
    tests cover retaining an uninvolved defender while a mission-bound unit
    moves, visible threat defense, and higher-priority safety.
    - [x] Raise the priority of visibly threatened castles when Defendor,
      capital-loss, or conquer points are at stake; reduce it when an active
      `lose` objective rewards surrendering that castle.
  - [x] `conquer`: choose the named hostile Castle through its legal Tower
    gate and stop assigning the objective when it is allied, captured, stale,
    or completed. Shared hostile-Castle scoring still determines tradeoffs
    against other goals. Strategy tests cover the named target, gate-directed
    movement, alliance changes, stale IDs, and captured/completed objectives;
    objective-scoring tests cover gaining and revoking the corresponding
    points.
  - [x] `lose`: for the named Castle, decline reinforcements and ready
    counterattacks when the active loss reward outweighs the matching
    capital-loss penalty. Preserve Royals, protected units, and higher-value
    Defendor, Conquer, or protect-Castle rewards; do not sacrifice unrelated
    armies to force a capture. Tests cover reward tradeoffs and withholding
    reinforcements.
  - [x] Cover known legacy objective snapshots and missing/renamed fields.
    Historical Monopolist snapshots use singular `resourceType`; both scoring
    and Bot target selection now accept it alongside `resourceTypes`. A
    snapshot missing both fields safely remains incomplete. Missing Death unit
    and Castle references cannot create speculative targets or false scores,
    and incomplete legacy labels are rendered safely. Strategy coverage also
    exercises legacy `death` and `protector` targets, while current
    `conquer`/`lose` snapshots retain their named Castle ID behavior.
- [x] On a ready siege, allow a named `lose` objective to outweigh the
  corresponding capital-loss penalty, but preserve royals and higher-value
  `Defendor`, `conquer`, and `protect-castle` rewards. The behavior remains
  passive: the bot does not provoke a siege or sacrifice unrelated units to
  force a Castle loss.
- [x] Pursue an incomplete Monopolist objective by targeting hostile Towers in
  provinces containing the assigned resource sites, rather than treating a
  raid on the resource square as site ownership.
- [x] Royal and opponent objectives:
  - [x] `clean-dynasty`: preserve eligible heirs and avoid preventable dynasty
    losses while responding to visible threats. Existing Royal-stack safety
    escapes threatened Kings and Queens before ordinary goals; tests now cover
    both named heirs and measure their safety on the territory graph.
  - [x] `plotter` and `homewrecker`: pursue named hostile Royals and the named
    player's Castles, scout only from visible uninspectable stacks, and account
    for third-party custody, completion, alliance, and prisoner-action tradeoffs.
    Tests cover visible and concealed Royals, a visible hostile captor,
    completed/allied targets, and alliance/release conflicts.
  - [x] `defeat` and `death`: distinguish the named player's elimination from
    the named Royal's death, use the relevant public target, and stop pursuing
    completed objectives rather than assuming elimination is guaranteed.
    Tests cover distinct visible targets, completed-target filtering, and
    authoritative objective scoring.
  - [x] `protector`: retain the legacy objective's actual scoring condition
    (the named player is defeated), pursue that player while hostile, and
    resolve shared mission/objective value through ordinary goal scoring.
    Tests cover legacy pursuit and elimination-scoring cascades.
  - [x] `bounty`: compare custody timing and completion against execution,
    release, and capture/hold missions; retain useful captives across rounds
    and avoid damaging alliance requests. Tests cover custody start, eight
    round progress, expiry, release, execution, and alliance conflicts.
- [x] `pacifist`: permanently fail only on an attack against a visible
  stationary player stack or the start of a siege against a player's Tower.
  Rebel fights, ambushes, simultaneous collisions/swaps, defensive sally,
  diplomacy, and special cards do not fail it. Bot policy still avoids
  initiating hostile actions while the objective is intact. Objective and
  integration tests cover visible attacks, sieges, concealed attacks, defense,
  simultaneous interactions, rebellion, and a hostile planning card.
- [x] Suppress hostile special actions (including Sabotage) while Pacifist is
  intact, and suppress hostile actions against a `no-attack-player` target.
  Unit and host-level card-path tests cover the decision policy.
- [x] Penalties:
  - [x] `royal-death-penalty`: detect visible threats to each Royal and prefer
    legal escape or protection over low-value gains. Existing Royal-stack
    safety applies even when no escape can be proven; tests cover both cases
    and higher-value conflicting goals.
  - [x] `capital-loss-penalty`: preserve one uninvolved non-Royal garrison in
    the named capital, reinforce visibly threatened capitals, and avoid weak or
    infeasible diversions. Tests cover garrison retention, reinforcement,
    threat removal, and beneficial intentional-loss tradeoffs.
  - [x] Include the value of threatened Royal objectives and death penalties in
    castle-defense scoring.
  - [x] Test competing penalty, mission, objective, and immediate-survival
    goals, including cases where full prevention is impossible.
- [x] When a Royal is explicitly assigned to an active movement mission,
  restrict that stack to its assigned mission goals rather than diverting to
  ordinary attacks.
- [x] Add deterministic tests for objective progress/completion, visible
  threats, competing goals, dynamic public standings, and impossible or stale
  targets across `tests/objectives.js`, `tests/bot-players.js`,
  `tests/bot-missions.js`, and `tests/bot-observation.js`.
- [x] Verify objectives use only public observation data, including after
  elimination, alliance changes, and round-to-round standings updates.
  Player-scoped observation isolation covers hidden holdings and orders;
  objective tests cover public leads, eliminated targets, and alliance changes.

## 4. Movement, coordination, and tactical safety

- [x] Allocate units/stacks to goals before producing orders:
  - [x] Give otherwise-unassigned goals a destination-based assignment key so
    the existing soft commitment penalty can discourage redundant generic
    castle and resource movements. An observation-only allocation pass now
    preselects one goal preference per viable stack before orders are produced,
    using score regret, remaining alternatives, and deterministic ties. The
    normal order-time safety and legality filters can reject a preference and
    fall back to another viable goal. A regression verifies a flexible army
    takes a shared castle target while a constrained named-unit stack pursues
    its mission instead.
  - [x] Define role and eligibility rules for mission, objective, defense,
    reinforcement, retreat, and ordinary attack assignments.
    - [x] Scope named-unit `hold-nearby`, `hold-province`, `return-unit`, and
      `enter-enemy-province` movement to the eligible named unit instead of
      automatically diverting its entire mixed stack. Other units remain
      available for their own roles; movement-rule restrictions still apply.
      Planner and host-sanitized split-resolution tests cover this behavior.
    - [x] Apply the same unit-scoped assignment to selected-unit `fallback`
      missions; `all: true` remains an all-mobile-unit goal. A mixed-stack
      fallback split is accepted and resolved through host sanitization.
    - [x] For `hold-castle` and group/type Castle garrisons, move only the
      named or eligible unit(s) needed for the hold when splitting is legal.
      A mixed-stack garrison enters through its configured gate in host
      resolution, leaving the unassigned unit outside.
  - [x] Account for route time, visible strength, urgency, required defenders,
    castle garrisons, and progress already made toward the goal.
    Shared scoring discounts route length and visible danger, models battle
    odds and mission deadlines/progress, and assignment rules retain required
    defenders and eligible castle garrisons. `tests/bot-players.js` covers the
    score factors and `tests/bot-resolution.js` covers host-accepted garrison
    assignments and multi-round progress.
  - [x] Avoid assigning redundant attackers while retaining enough force for
    uncertain battles and simultaneous threats.
    - [x] During one bot plan, suppress another pursuit of the same attack goal
      only when an already-ordered immediate attack against the visible,
      inspectable target clears the normal attack threshold by 20 percentage
      points. This preserves a reserve for marginal outcomes and simultaneous
      uncertainty. Distant approaches are not combined or assumed to arrive
      together, and separate named-unit missions remain eligible. Planner tests
      cover marginal and strong attacks, distinct missions, insufficient
      strength, and concealed targets; a host-sanitized simultaneous-resolution
      test verifies that a target can move away without falsely completing an
      attack mission. This remains a heuristic, not a guarantee that the
      immediate attack succeeds or its target stays put.
  - [x] Reassign units when a goal becomes stale, infeasible, completed, or
    lower priority than immediate safety.
    - [x] Recompute eligible goals and routes from the current observation
      before applying assignment continuity; stale, completed, unreachable,
      and infeasible expiring goals cannot retain a movement commitment.
      Emergency Royal safety runs before goal selection. Planner regressions
      cover stale/completed assignments and safety overrides; host assignment
      records are attached only to validated movement orders.
- [x] Test single units, mixed stacks, splits, transfers, merges, and castle
  garrisons against actual `sanitizePlan` and normal resolution:
  - [x] Allow a legal first-step merge into an own mobile army on the route
    to a goal, including an occupied Castle gate, then replan from the merged
    army next round. Friendly Towers still terminate routes; armies already
    reserved, transitioning across a river, or participating in a siege are
    not intermediate merge targets. Strategy tests cover a stationary gate
    holder; host-sanitized garrison scenarios verify progress and unit
    preservation through intermediate merging. Future composition, rest,
    and simultaneous changes are not assumed to be resolved in advance.
  - [x] Assert proposed orders are accepted or rejected for the expected
    authoritative rule, with no silent success-shaped fallback.
    A Pawn proposal accepted on an odd-round move turn is rejected when the
    same order becomes stale on an even-round rest turn; replanning yields an
    accepted stationary plan (`tests/bot-resolution.js`).
  - [x] Assert accepted orders preserve legal unit ownership and account for
    all units after split, merge, or transfer.
    - [x] Mixed-stack named-unit, selected-fallback, and Castle-garrison splits,
      plus transfers into stationary or moving friendly stacks, are accepted
      and resolved with
      assigned units moving, unassigned units retained once at their source,
      and no duplicated unit IDs. A single-unit merge into a friendly stack
      also completes its named mission through the host resolver; existing
      garrisons hold through normal resolution. The moving-target transfer
      regression verifies the transferred unit follows the target's accepted
      move and is not stranded at its source square; a deterministic battle
      verifies the transferred unit joins the target's battle candidate. A
      forced-defeat battle verifies a transferred unit and the source remainder
      remain accounted for when the moving target is destroyed. A two-round
      Castle-garrison case also merges into the friendly army occupying its
      gate, then transfers only the eligible unit into the Castle; both orders
      are host-accepted and resolved without duplicating either unit. These
      deterministic cases cover representative interactions, not every
      possible unit composition.
  - [x] Assert multi-round accepted plans make measurable mission or defensive
    progress instead of only producing plausible order shapes.
    - [x] Host-sanitized bot moves complete named holds and fallback missions,
      progress Castle garrisons, and resolve higher-value mission conflicts
      across planning rounds. Movement simulations use the normal resolver and
      mission progress handlers.
      The same suite verifies a host-accepted Royal retreat and its continued
      safety after the next round resolves.
- [x] Cover movement modifiers and uncertainty:
  - [x] Terrain, gates, forests, rivers, and board-edge/path constraints.
    A host-resolved edge-starting mission routes around a mountain and scores;
    existing regressions cover legal Castle gates, forest defense, and river
    transitions.
  - [x] Shared allied squares, allied stacks, and fog-of-war visibility.
  Host-resolved planning places a bot army on an occupied allied square
  without merging or losing either stack; strategy checks keep fogged
  mission targets at their recorded location rather than inferring hidden
  target positions.
  - [x] Unknown stacks and hidden units without inferring their composition.
    Battle odds add a bounded conservative uncertainty margin for uninspectable
    participants; the bot never reconstructs their hidden unit types. Planner and
    threat-scoring regressions cover the safety effect.
  - [x] Pawn/prisoner rest, immobilization, and Force March restrictions.
    Host-resolved tests cover an even-round Pawn waiting, a permitted Force
    March, an immobilized bot, and splitting a mobile Horse away from a held
    prisoner so the captive remains at its source.
  - [x] Embarkation, disembarkation, and arrival phases for river transitions.
    Host-resolved phase tests verify that transitioning stacks wait while
    unrelated plans proceed and are accepted.
- [x] Include the bot's own river-transition phase in its detached observation
  and avoid moving or splitting any stack during embarkation, disembarkation,
  or arrival. Prisoner actions remain available. Tests cover enemy transit
  isolation, independent orders, real transition helpers, host sanitization,
  full movement resolution, and mission scoring.
- [x] Evaluate attacks and retreats using visible battle rules:
  - [x] Reuse authoritative battle calculations for known participants and
    represent unknown participants as uncertainty, not zero strength. Known
    battle estimates still use `getBattleCandidateData`; uninspectable opponents
    add a bounded uncertainty margin without exposing or inferring their units.
    Planner and threat-scoring regressions cover the conservative effect.
  - [x] Account for visible modifiers, terrain, legal retreat routes, and the
    value of units at risk.
    Equipped-defender odds, forest/hill defense, passable escape choices, and
    Royal safety are covered in `tests/bot-players.js`; `tests/bot-resolution.js`
    validates that a terrain-aware Royal retreat is accepted and resolved.
  - [x] Never treat hidden units, simultaneous opponent plans, cards, or orders
    as facts; prefer conservative protection when evidence is incomplete.
    Hidden-state mutation leaves observations and decisions unchanged;
    concealed battle participants receive conservative estimates, and
    simultaneous escape tests confirm that movement into a vacated square
    does not count as a completed attack.
- [x] Rank protective retreats using proximity-weighted visible battle odds,
  including destination terrain and known stack strength. The focused strategy
  regression verifies that a threatened Royal prefers a safer forest square.
- [x] Use the forest defense bonus and grant exact hill defense only when the
  observation confirms the bot's retained defenders; assume enemy hill defense
  when its history is unavailable. Observation-isolation and retreat regressions
  cover the information boundary and tactical choice.
- [x] Include known friendly garrisons when estimating a merged retreat's
  defense. A deterministic regression confirms the Royal retreats into a
  stronger adjacent friendly stack rather than judging its own stack alone.
- [x] Cover tactical threats and siege interactions:
  - [x] Royal and capital exposure, threatened castles, and threatened sites.
    Strategy tests cover capital/Castle threat priorities; host resolution now
    verifies both an emergency Royal retreat and movement to a threatened
    resource site.
  - [x] Siege resources, progress, timers, cancellation, and legal sallies.
    Existing strategy checks cover siege eligibility, resources, timers, and
    sallies; a named cancellation mission is accepted and scored through the
    normal host resolver.
  - [x] Coordinated attackers and defenders without assuming allies will make
    a particular simultaneous move.
    A weak bot force will not attack on the assumption that an adjacent ally
    will join; host resolution also covers independent allied orders converging
    on one square without merging ownership.
  - [x] Simultaneous collisions and the result of competing movement orders.
    Host-resolved tests cover simultaneous allied convergence and an opponent
    leaving an attack target before the bot arrives; neither case grants
    mission credit based on an assumed outcome.
- [x] Verify multi-round progress and correct protective behavior, not just
  generated order shapes.
  Host-resolved tests verify multi-round mission scoring and that a threatened
  Royal retreats from a visible attacker despite a high-value attack mission,
  then remains on its safer square through the next planning and resolution.

## 5. Economy, cards, and interactions

- [x] Plan resource budgets:
  - [x] Reserve Food for threatened provinces before purchases, trades, and
    auction bids. The bot budgets one refill per owned province at Food 3 or
    less; tests cover preserving the budget and allowing resource-improving
    trades. Provinces can still rebel if later production or ownership changes
    invalidate the estimate; the game has no per-unit Food upkeep.
  - [x] Set aside resources for urgent defenses and known near-term obligations.
    - [x] Preserve the Food and Wood budget for each planned new siege when
      evaluating purchases.
    - [x] Apply those planned-siege reserves to bot trade proposals and
      acceptance as well, so trades cannot spend resources committed to a
      visible legal siege. Food-reserve behavior for endangered provinces
      remains unchanged; deterministic trade regressions cover spend and
      resource-improving cases.
    - [x] Reserve the available Food, Gold, and one Pawn material when a visible
      active threat is near a Royal/capital Castle with recruitment available.
      Preserve the reserve against other purchases, trades, and auction bids,
      but allow the threatened Castle to spend it on its defensive Pawn.
  - [x] Compare objective progress, recruitment, upgrades, and production by
    expected value, cost, and time to benefit. Purchase priorities account for
    objective progress, threat urgency, Builder completion timing and cost,
    resource yield cadence, and spending cost relative to available stock.
  - [x] Preserve configurable-in-code safety reserves where spending all
    resources would create a foreseeable risk. `RESOURCE_RESERVES` centralizes
    threatened-province Food, siege startup resources, trade buffers, Richest
    Gold, mercenary Food/Gold, and emergency defense reserves; regressions
    verify purchases, trades, and bids preserve those amounts.
  - [x] Test scarcity, surplus, changing prices, and competing purchases.
    Strategy regressions cover stock shortages and surpluses, relative purchase
    costs, delayed production, and competition among recruitment, upgrades, and
    defense priorities.
- [x] Improve mercenary lifecycle decisions:
  - [x] Compare mercenary cost and expected contribution with recruitment and
    other uses of the same resources. Bots resolve regular purchases first,
    require Gold beyond the contract cost and safety reserves, and now pay no
    auction premium without a visible threat, objective, or matching mission.
    Deployment scoring favors threatened or useful stacks and avoids slowing
    mobile stacks with Pawn companies.
  - [x] Make auction bids consistent with budget limits and current strategic
    value; avoid unsupported assumptions about opponents' bids. Bot bids use
    the observed next price, affordability, and the company-specific limit;
    regressions confirm no premium without observed strategic value.
  - [x] Handle wins, losses, ties, expired auctions, and unaffordable bids.
    Mercenary tests cover winners and losing bidders, stale competing bids,
    unaffordable offers, no-bid settlement, and both auction deadlines.
  - [x] Deploy won mercenaries to legal, useful destinations and recover from
    pending or rejected placements. Host tests cover invalid targets, useful
    reinforcement choice, cancellation of stale plans, and retreat routing
    when no merge target remains.
  - [x] Test multiple bots and competing bids/placements for progress and
    deadlock-free resolution. A host integration test verifies a second bot
    accepts a bot-initiated auction, both bots bid to their individual limits,
    the winner is deployed, the loser pays nothing, and normal round resolution
    proceeds. Bot-initiated invitations now receive immediate bot responses
    instead of waiting until the invitation deadline.
- [x] Evaluate every Lucky Card and battle card:
  - [x] Inventory cards and their authoritative effects and legal targets.
  - [x] Use only public/observed information when selecting a card or target.
  - [x] Save Stop Sign unless an observed hostile combat stack threatens a
    Castle, Royal, or protected unit; respect alliance and no-attack constraints.
  - [x] Harass prioritizes inspectable hostile combat stacks near protected
    assets, respects Pacifist and no-attack constraints, and is retained when
    no visible legal target exists. Unit, host-path, and observation-isolation
    regressions cover target selection.
  - [x] Rally Home prioritizes returned combat and mission value against the
    re-entry time saved; prisoner-only retreats remain eligible. Unit,
    host-path, and observation-isolation regressions cover target selection.
  - [x] Watchtower chooses an unseen hostile-province square with the greatest
    estimated newly visible area, using only public province ownership and the
    bot's own visibility. Unit and observation-isolation regressions cover
    target selection.
  - [x] Incite Rebellion prefers visible empty hostile gate squares and then
    squares next to visible hostile armies; Pacifist and no-attack restrictions
    are applied. Unit, host-path, and observation-isolation tests cover the
    targeting policy.
  - [x] Save Bishop's Veil unless an eligible Bishop can be protected from a
    visible active opponent combat stack; unit and host tests cover retaining
    the card without a threat and using it when a threat is visible.
  - [x] Ignore battle-card prompts whose battle ID no longer matches the
    pending battle; the host regression verifies the card remains in hand.
  - [x] For concealed battles, measure the card's marginal benefit against the
    same estimated baseline. Uncertainty no longer creates an artificial gain
    for a ward with no terrain effect or Inspiring Speech at capped odds;
    strategy regressions also preserve useful ward use near a Royal.
  - [x] Use a card only when its likely impact justifies its opportunity cost
    and it can legally affect the current outcome. Card-specific target and
    value policies gate regular cards; battle cards require a meaningful
    estimated improvement, and private-information cards remain unused.
  - [x] Test no-card, invalid-target, stale-state, and outcome-changing cases.
    Lucky Card rule tests cover invalid and newly stale targets; bot strategy
    and host tests cover empty hands, saved cards, consequential use, and stale
    battle IDs.

### Lucky Card policy inventory

The card names, effects, and target rules are defined by
`LUCKY_CARD_CATEGORIES`, `LUCKY_CARD_TYPES`, and `useLuckyCard()` in
`js/resource-purchases.js`; host selection runs through `botUseCards()` and
battle-card decisions through `useBotBattleCards()`.

| Card(s) | Legal effect/target | Bot policy |
|---|---|---|
| Stop Sign | Immobilize one other player for the normal duration | Use only against an observed hostile force threatening a Castle, Royal, or protected unit; respect alliance and no-attack rules. |
| Bishop's Veil | Conceal one owned Bishop stack | Prefer an eligible Bishop stack near visible threats. |
| Watchtower | Reveal an area around a chosen square | Choose an unseen square in hostile territory with maximum estimated new visibility, based on public ownership and own vision. |
| Force March | Give an eligible own stack one move on a Pawn-rest round | Use only when the normal plan contains a move that benefits from it. |
| Prisoner Release | Randomly free one of the bot's prisoners held by a hostile player | Use when a legal target exists; release is a useful recovery action, and it does not release captives the bot holds. |
| Rally Home | Accelerate one own retreating army | Choose by expected combat/mission value returned per round saved. |
| Harass | Remove one random eligible unit from a visible hostile stack into retreat | Target an inspectable combat stack, favoring visible threats to protected assets; do not guess at concealed composition. |
| Ambush Ward, High Ground Ward, Inspiring Speech | Modify the current battle before its roll | Use `useBattleCard()` only when the observed change is meaningful, with concealed participants treated conservatively. |
| Incite Rebellion | Place a Rebel Pawn on an empty passable non-Castle square | Prefer visible hostile gate squares, then squares adjacent to visible hostile armies; obey Pacifist/no-attack restrictions. |
| Sabotage | Reduce an active hostile province's food, possibly causing rebellion | Prefer low-food targets, but avoid immediate rebellion that defeats an active raid or Castle-capture goal. |
| General Taxes | Choose one resource stolen from every other player, including allies | Use only when every active opponent's balance is visible and no alliance, Pacifist, or no-attack constraint would be violated. |
| Resources Burglar | Steal all resources from one active player, including allies | Target only a non-allied opponent whose stockpile is visible and whose target is not prohibited by Pacifist or an active no-attack mission. |
| Good Harvest Season | Refill owned province food meters | Use only when at least one owned province needs food. |
| Blacksmith Gift, Builders Tax Cut | Upgrade eligible own armour/Castle targets | Choose the eligible target with the best existing purchase priority. |
| Expose Ambition, Steal Mission Plans, Spyglass | Reveal another player's private objectives or live plans | Intentionally unused: bots do not inspect other players' private objectives or plans. |
| Intercept Messenger | Copy another player's private messages | Intentionally unused: bots do not read or send private chat. |

These are selection policies, not guarantees that a card changes the eventual
outcome; host-side rules still validate targets and apply effects.

### Other special-action policy inventory

| Action | Bot policy |
|---|---|
| Capture fate and prisoner actions | Compare active capture, hold, release, and kill missions with Bounty custody progress, Executioner value, and the captive's owner. Keep a new capture when no supported objective justifies another fate. |
| Alliance requests and war | Accept only when `wantsAlliance` finds no conflicting hostile mission, objective, territory-protection goal, custody progress, or Plotter captive. Request alliances for Pacifist, avoidance, or rescue needs; end an existing alliance only for an active hostile goal or a visible Keep Enemies Out threat. |
| Resource trades | Propose one-for-one trades from surplus toward the bot's most urgent shortage, preserving food, siege, defense, and Richest reserves. Accept only if the resulting stock respects reserves and the marginal resource value is nonnegative. Hidden recipient stock is not inferred. |
| Allied spoils | Prefer the bot when the Castle or prisoners advance its active objectives or missions; otherwise choose the lowest public score. If votes conflict, bots concede to the human vote, or to the first participant in an all-bot disagreement. |
| Mercenary auctions and placements | Bid only when affordable within observed strategic value and safety reserves; place a won company on a legal useful stack, otherwise reconcile the pending placement rather than inventing a target. |

- [x] Review every special action and document an intentional policy for it;
  private-chat and intercept actions remain deliberately excluded.
- [x] Improve prisoner management, trades, diplomacy, alliances, war decisions,
  and allied-spoils voting:
  - [x] Compare each action with the bot's active missions, objectives,
    treaties, custody progress, and visible strategic state.
    - [x] Active Defeat, Death, Protector, Homewrecker, and Plotter objectives
      block alliances with their named target; an active Conquer objective
      blocks an alliance with the current owner of its named Castle. The host
      ends an existing alliance for an active hostile objective, while
      completed objectives and a Castle no longer owned by that player do not
      trigger a declaration of war. Strategy and host lifecycle tests cover
      these decisions. Prisoner, trade, and spoils policies are covered by
      deterministic strategy tests.
  - [x] Handle proposal, acceptance, rejection, expiry, and conflicting
    simultaneous proposals without assuming the other party's response.
    Host lifecycle tests cover bot responses before human commitment, repeated
    and stale replies, unanswered-request expiry, trade conflicts, and spoils
    disagreement without assuming a future human response.
  - [x] Test that choices do not violate Pacifist, protection, or Bounty
    constraints.
    Strategy tests cover Pacifist action limits, protected assets, and Bounty
    custody; host tests cover rejected and stale actions.
- [x] Test repeated, stale, invalid, unaffordable, conflicting, and unavailable
  actions; surface errors instead of silently reporting success.
  Diplomacy and resource-trade suites cover repeated, stale, invalid,
  unaffordable, conflicting, and expired requests. Bot action failures are
  logged, notified, or thrown by the host path; invalid movement orders are
  discarded with an explicit warning and notice.

## 6. Multiplayer lifecycle and information safety

- [x] Extend observation-isolation and hidden-information-invariance tests to
  host-side decisions:
  - [x] Economy, cards, auctions, and pending placements.
  - [x] Diplomacy, trades, alliances, capture, and prisoner release.
  - [x] Battle results and allied-spoils decisions.
    - [x] Battle-card selection uses the bot's own contents and inspectable
      participants from its observation; concealed opponents use an anonymous
      conservative estimate instead of authoritative composition or terrain
      bonuses. A regression mutates hidden composition and terrain metadata
      while holding the observation constant.
  - [x] Mutate hidden state while holding the observation constant and assert
    bot decisions remain unchanged.
    `tests/bot-observation.js` compares movement, prisoner, capture, alliance,
    trade, purchase, auction, placement, and special-action decisions after
    changing concealed opponent state; `tests/bot-players.js` covers hidden
    battle composition and hill history, and host tests cover battle cards and
    allied spoils.
- [x] Exercise multiplayer combinations:
  - [x] One human plus bots and multiple humans plus bots, with 2–4 total
    players.
  - [x] Standard/custom setups, supported board sizes, starting modes,
    agreement claims, and fog/resource settings.
  - [x] Timer enabled/disabled, commit/unlock/expiry, and simultaneous
    proposals.
  - [x] Auctions, placements, battle/spoils decisions, elimination, and
    spectating.
  - [x] Disconnect/reconnect, skipping disconnected humans, game over,
    restart, and lobby return.
  `tests/multiplayer-turns.js` exercises representative combinations across
  these cases, including two-human/two-bot agreement and competing bot
  auctions. It does not enumerate every possible cross-product of settings.
- [x] Confirm bots never take a human slot, commit before allowed, alter human
  authority, or block a match when bot input is required.
- [x] Verify partial-plan recovery with real bot proposals and authoritative
  validation:
  - [x] Recover from rejected, missing, stale, and partially accepted orders.
  - [x] Assert accepted plans make progress across rounds and do not duplicate
    already resolved actions.
- [ ] Run browser smoke tests where available. Record explicitly if real
  Supabase/network end-to-end testing is unavailable.
- [x] Restore the multiplayer turn-test fixture's pawn purchase options so
  the bot preparation and later host-level scenarios can execute.

## 7. Measurable strategy evaluation and documentation

- [x] Add an initial seeded, isolated hold-mission benchmark for Pawn and Horse
  planning on 12x12 and 16x16 boards. It records individual results and a code
  hash, summarizes per-case sample counts and Wilson intervals, and supports
  paired comparisons with a checked-in small baseline. Its moves are simulated,
  not host-sanitized or resolved; it is not a bot-vs-bot or win-rate benchmark.
  The four scenarios sharing a seed are correlated; do not interpret the
  aggregate completion rate as independent trials.
- [ ] Add reproducible seeded bot-vs-bot scenarios:
  - [ ] Record seed, setup, player count, board configuration, and bot version.
  - [ ] Track win rate, mission completion, objective points, avoidable
    unit/Royal losses, and invalid or discarded orders.
  - [ ] Include representative scenarios for defense, expansion, missions,
    resource scarcity, and diplomacy.
- [ ] Compare changes against a recorded baseline; avoid optimizing one metric
  at the cost of regressions in safety, legality, or mission progress.
- [ ] Define regression thresholds and report sample size and variance so
  small or noisy runs are not treated as conclusive.
- [x] Update user-facing documentation to describe only behavior that is
  implemented and tested, with limitations stated plainly.
  - [x] README describes the conservative same-turn attack-allocation rule and
    states that distant approaches and a target's continued presence are not
    assumed.
  - [x] README describes selected-unit fallback and Castle-garrison assignment
    behavior added here; it does not claim that all bot missions are covered.
  - [x] README now summarizes tested trade, allied-spoils, Lucky Card, and
    battle-card policies, including their information and outcome limitations.
- [ ] Keep `FEATURES_AND_CORNER_CASES.md` aligned with its project workflow:
  ask before editing it unless the user has approved that update.
- [x] Do not commit unless explicitly requested.

## Latest verification checkpoint

This checkpoint passed `node tests/bot-players.js`,
`node tests/bot-missions.js`, `node tests/bot-observation.js`,
`node tests/bot-resolution.js`, `node tests/bot-benchmark.js`,
`node tests/objectives.js`, `node tests/battle-rules.js`,
`node tests/lucky-cards.js`, `node tests/diplomacy.js`,
`node tests/resource-trades.js`, `node tests/mercenaries.js`,
`node tests/automatic-battles.js`, `node tests/private-chat.js`, and
`gjs tests/multiplayer-turns.js`. The multiplayer turn suite also verifies
that an empty bot card hand causes no card-use request.

`node tests/prisoners.js` fails at the unrelated UI assertion
`Outside click only dismisses the popup` (line 761). That fixture and the
sources it loads are unchanged from `HEAD`; it does not load bot strategy.
The earlier checkpoint also recorded an unchanged allied-square tooltip
fixture's missing `getBoundingClientRect`; neither unrelated UI issue was
repaired. `node tests/tutorial-ui.js` could not run because Playwright is not
installed. Firefox is present, but its headless screenshot did not complete
reliably; no browser smoke test or live Supabase multiplayer test was completed.

The seeded bot-vs-bot benchmark, baseline comparison and regression thresholds
remain incomplete. Multiplayer tests cover representative combinations, not
the full settings cross-product. `FEATURES_AND_CORNER_CASES.md` was not edited:
its workflow requires asking before that update. No commit was created.

## Suggested execution order

1. Audit schemas, human-visible information, and legal action paths; add tests
   for any confirmed bugs before broad strategy changes.
2. Finish the shared scorer and goal assignment, then complete mission and
   objective strategies with conflict tests.
3. Improve tactical planning and safety; validate proposed orders through the
   normal host validators.
4. Finish economy, interactions, and special actions.
5. Expand lifecycle, hidden-information, multi-round, and browser validation;
   use measured simulations to tune heuristics.
6. Update documentation and check off only verified work.
