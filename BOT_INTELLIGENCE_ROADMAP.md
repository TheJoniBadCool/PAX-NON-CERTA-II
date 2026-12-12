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
- [ ] Inventory every goal producer and record its eligibility rules,
  destination, score inputs, and whether it is a hard constraint or a
  preference.
- [ ] Give every goal producer an intentional value and feasibility check;
  remove or explain any path that bypasses the shared scorer.
- [ ] Check that equivalent goals from missions, objectives, defense, and
  ordinary strategy use consistent score scales and tie-breaking.
- [ ] Model the cost of diverting a unit from its current assignment, including
  travel already completed and the value of preserving useful progress.
- [ ] Resolve conflicts among mission rewards, permanent objectives, penalties,
  immediate survival, and defense with a documented priority policy.
- [ ] Add deterministic tests where an urgent feasible goal beats a valuable
  but infeasible one.
- [ ] Add tests proving a weak short-term reward does not override a strong
  protective goal without a measurable reason.
- [ ] Add tie and near-tie tests to ensure goal selection is stable and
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

## 2. Mission coverage

Derive current and legacy mission shapes from mission generation, progress
resolution, snapshots, and rules before changing behavior. For each mission,
identify who or what can satisfy it, its progress and completion rules, and
whether progress carries over. Add strategy-level tests for constraints,
conflicts, and unavailable information; use host sanitization and normal
resolution when validating movement.

- [ ] Inventory current and legacy mission schemas, including target IDs,
  progress fields, refresh timing, carryover rules, and completion triggers.
- [ ] Hostile targets:
  - [ ] `attack-player`: pursue only the named opponent and stop when stale,
    complete, allied, or not legally attackable.
  - [ ] `attack-unit`: use the specified visible target; do not infer a hidden
    target's position or state.
  - [ ] `kill-unit`: distinguish kill completion from capture, retreat, or
    temporary absence of the target.
  - [ ] `capture-unit`: prefer legal capture opportunities and account for
    prisoner capacity, release consequences, and mission expiry.
  - [ ] `kill-royal`: evaluate visible defenses and royal/capital risk before
    committing; do not assume hidden defenders are absent.
  - [ ] Cover legacy aliases and snapshots for each hostile-target mission.
- [ ] Restraint and protection:
  - [ ] `avoid-player` and `no-attack-player`: prevent prohibited attacks
    across ordinary attacks, retaliation, cards, and special actions.
  - [ ] `protect-unit`: keep the named unit safe using reachable escorts or
    threat reduction without exposing a more valuable unit.
  - [ ] `avoid-capture` and `avoid-kill`: retreat or reinforce when appropriate
    while preserving legal, useful alternatives.
  - [ ] `protect-castle` and `protect-resource`: identify the correct owned
    target and respond to visible threats without over-defending.
  - [ ] `keep-enemies-out`: cover legal entry routes and distinguish occupied
    enemy territory from a completed or impossible restriction.
- [ ] Province and positioning goals:
  - [ ] `hold-province`: reach and retain the correct province; account for
    interruption, streak reset, carryover, and refresh.
  - [ ] `return-unit`: return the named unit to its required destination and
    handle missing, captured, or eliminated units.
  - [ ] `enter-enemy-province`: use current ownership and legal movement, and
    stop pursuing when the target or mission is stale.
  - [ ] `hold-nearby`: use the correct named unit and proximity rule; cover
    interrupted streaks and multi-step travel feasibility.
  - [ ] `stay-still`: avoid unnecessary movement without trapping a threatened
    unit or a unit required for a higher-priority mission.
  - [ ] `fallback`: identify the intended fallback condition and destination;
    do not retreat blindly when the mission is stale or unsafe.
- [ ] Castle and siege goals:
  - [ ] `capture-castle`: distinguish capture from occupation and avoid
    redundant attackers after the objective is secured.
  - [ ] `no-siege-castle`: avoid starting or prolonging a prohibited siege,
    including through indirect orders.
  - [ ] `cancel-siege`: select a legal cancellation action and account for
    resources, timers, and alternative defensive actions.
  - [ ] `hold-castle`: use an eligible garrison and avoid diverting units when
    the hold is complete or cannot finish in time.
  - [ ] `hold-unit-group-castle` and `hold-unit-type-castle`: cover eligibility,
    prisoners, existing garrisons, carryover, and expiring streaks.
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
- [ ] Raiding:
  - [ ] `raid-count`: identify eligible resource sites and raider types; account
    for required turns, credited nonconsecutive turns, and refresh timing.
  - [ ] Legacy `raid` and `raid-three`: preserve their distinct production,
    count, and streak semantics rather than treating them as aliases.
  - [ ] Check site ownership, accessibility, current stock, resource reserves,
    and whether an ordinary raid would conflict with an objective.
  - [ ] Test carryover, completion, stale targets, impossible routes, and an
    expiring mission whose remaining turns cannot be completed.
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
- [ ] Prisoner missions:
  - [ ] `hold-prisoner`: retain only the required captive and weigh custody
    progress against release missions, objectives, and capacity.
  - [ ] `release-prisoner`: identify the required captive and release only
    when the action is legal and consistent with higher-priority constraints.
  - [ ] `free-prisoner`: identify the intended ally/prisoner and choose a legal
    rescue route or action without assuming hidden custody information.
  - [ ] Cover capture-mission triggers, including the round capture occurs and
    the effect of release, death, alliance, or elimination.
  - [ ] Test conflicting prisoner missions and objectives, deadlines,
    carryover, stale prisoner IDs, and impossible actions.
- [ ] For every issued mission category, test impossible, stale, hidden-target,
  completed, expiring, and carryover cases without treating unavailable
  information as known.
- [ ] For every issued mission category, run at least one multi-round
  progression test and one conflict test through the relevant decision path.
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

- [ ] Lead objectives:
  - [ ] `expansionist`: target useful expansion opportunities and recompute
    priorities as public standings change.
  - [ ] `richest`: balance gold-site control and production against reserves,
    safety, and the current leader's public score.
  - [ ] `army` / Powerful: evaluate recruitable strength, upkeep, and public
    standings; avoid buying strength that creates a larger strategic loss.
  - [ ] `executioner`: pursue eligible captures and execution timing without
    violating Bounty, Pacifist, or prisoner-mission constraints.
- [ ] Ownership and production objectives:
  - [ ] `monopolist`: distinguish resource production from ownership/control
    and account for hostile Towers and site access.
  - [ ] `builder`: identify eligible construction and weigh cost, timing, and
    whether a build can score before the game or objective ends.
  - [ ] `defendor`: protect the scored holdings and avoid unnecessary
    expansion that leaves them exposed.
  - [ ] `conquer`: choose relevant hostile holdings and avoid redundant
    attacks once progress or completion is secured.
  - [ ] `lose`: handle the objective's intentional loss condition without
    sacrificing unrelated units or undermining higher-priority safety.
  - [ ] Cover legacy objective snapshots and missing/renamed fields.
- [x] Pursue an incomplete Monopolist objective by targeting hostile Towers in
  provinces containing the assigned resource sites, rather than treating a
  raid on the resource square as site ownership.
- [ ] Royal and opponent objectives:
  - [ ] `clean-dynasty`: preserve eligible heirs and avoid preventable dynasty
    losses while responding to visible threats.
  - [ ] `plotter` and `homewrecker`: identify valid targets and actions from
    public state; account for risk and objective completion.
  - [ ] `defeat` and `death`: distinguish opponent defeat from royal death and
    avoid treating elimination as guaranteed.
  - [ ] `protector`: defend the named player and resolve conflicts with
    hostile missions or objectives deliberately.
  - [ ] `bounty`: track eligible custody progress, execution timing, release,
    alliance, and objective completion.
- [ ] `pacifist`: preserve the objective across attacks, retaliation, defense,
  diplomacy, cards, and special actions; define when defensive actions remain
  allowed and test each action path.
- [x] Suppress hostile special actions (including Sabotage) while Pacifist is
  intact, and suppress hostile actions against a `no-attack-player` target.
  Unit tests cover the decision policy; host-level card-path tests remain.
- [ ] Penalties:
  - [ ] `royal-death-penalty`: detect visible threats to each Royal and prefer
    legal escape or protection over low-value gains.
  - [ ] `capital-loss-penalty`: recognize capital exposure and avoid leaving
    it undefended for weak or infeasible objectives.
  - [ ] Test competing penalty, mission, objective, and immediate-survival
    goals, including cases where full prevention is impossible.
- [x] When a Royal is explicitly assigned to an active movement mission,
  restrict that stack to its assigned mission goals rather than diverting to
  ordinary attacks.
- [ ] Add deterministic tests for each objective's progress and completion,
  visible threats, competing goals, dynamic public standings, and impossible
  or stale objectives.
- [ ] Verify objectives use only public observation data, including after
  elimination, alliance changes, and round-to-round standings updates.

## 4. Movement, coordination, and tactical safety

- [ ] Allocate units/stacks to goals before producing orders:
  - [ ] Define role and eligibility rules for mission, objective, defense,
    reinforcement, retreat, and ordinary attack assignments.
  - [ ] Account for route time, visible strength, urgency, required defenders,
    castle garrisons, and progress already made toward the goal.
  - [ ] Avoid assigning redundant attackers while retaining enough force for
    uncertain battles and simultaneous threats.
  - [ ] Reassign units when a goal becomes stale, infeasible, completed, or
    lower priority than immediate safety.
- [ ] Test single units, mixed stacks, splits, transfers, merges, and castle
  garrisons against actual `sanitizePlan` and normal resolution:
  - [ ] Assert proposed orders are accepted or rejected for the expected
    authoritative rule, with no silent success-shaped fallback.
  - [ ] Assert accepted orders preserve legal unit ownership and account for
    all units after split, merge, or transfer.
  - [ ] Assert multi-round accepted plans make measurable mission or defensive
    progress instead of only producing plausible order shapes.
- [ ] Cover movement modifiers and uncertainty:
  - [ ] Terrain, gates, forests, rivers, and board-edge/path constraints.
  - [ ] Shared allied squares, allied stacks, and fog-of-war visibility.
  - [ ] Unknown stacks and hidden units without inferring their composition.
  - [ ] Pawn/prisoner rest, immobilization, and Force March restrictions.
  - [ ] Embarkation, disembarkation, and arrival phases for river transitions.
- [x] Include the bot's own river-transition phase in its detached observation
  and avoid moving or splitting any stack during embarkation, disembarkation,
  or arrival. Prisoner actions remain available. Tests cover enemy transit
  isolation, independent orders, real transition helpers and mission scoring
  with simulated movement; host sanitization and full resolution are not covered.
- [ ] Evaluate attacks and retreats using visible battle rules:
  - [ ] Reuse authoritative battle calculations for known participants and
    represent unknown participants as uncertainty, not zero strength.
  - [ ] Account for visible modifiers, terrain, legal retreat routes, and the
    value of units at risk.
  - [ ] Never treat hidden units, simultaneous opponent plans, cards, or orders
    as facts; prefer conservative protection when evidence is incomplete.
- [ ] Cover tactical threats and siege interactions:
  - [ ] Royal and capital exposure, threatened castles, and threatened sites.
  - [ ] Siege resources, progress, timers, cancellation, and legal sallies.
  - [ ] Coordinated attackers and defenders without assuming allies will make
    a particular simultaneous move.
  - [ ] Simultaneous collisions and the result of competing movement orders.
- [ ] Verify multi-round progress and correct protective behavior, not just
  generated order shapes.

## 5. Economy, cards, and interactions

- [ ] Plan resource budgets:
  - [ ] Reserve food needed to prevent rebellion and other mandatory upkeep.
  - [ ] Set aside resources for urgent defenses and known near-term obligations.
  - [ ] Compare objective progress, recruitment, upgrades, and production by
    expected value, cost, and time to benefit.
  - [ ] Preserve configurable-in-code safety reserves where spending all
    resources would create a foreseeable risk.
  - [ ] Test scarcity, surplus, changing prices, and competing purchases.
- [ ] Improve mercenary lifecycle decisions:
  - [ ] Compare mercenary cost and expected contribution with recruitment and
    other uses of the same resources.
  - [ ] Make auction bids consistent with budget limits and current strategic
    value; avoid unsupported assumptions about opponents' bids.
  - [ ] Handle wins, losses, ties, expired auctions, and unaffordable bids.
  - [ ] Deploy won mercenaries to legal, useful destinations and recover from
    pending or rejected placements.
  - [ ] Test multiple bots and competing bids/placements for progress and
    deadlock-free resolution.
- [ ] Evaluate every Lucky Card and battle card:
  - [ ] Inventory cards and their authoritative effects and legal targets.
  - [ ] Use only public/observed information when selecting a card or target.
  - [ ] Use a card only when its likely impact justifies its opportunity cost
    and it can legally affect the current outcome.
  - [ ] Test no-card, invalid-target, stale-state, and outcome-changing cases.
- [ ] Review every special action and document an intentional policy for it;
  private-chat and intercept actions remain deliberately excluded.
- [ ] Improve prisoner management, trades, diplomacy, alliances, war decisions,
  and allied-spoils voting:
  - [ ] Compare each action with the bot's active missions, objectives,
    treaties, custody progress, and visible strategic state.
  - [ ] Handle proposal, acceptance, rejection, expiry, and conflicting
    simultaneous proposals without assuming the other party's response.
  - [ ] Test that choices do not violate Pacifist, protection, or Bounty
    constraints.
- [ ] Test repeated, stale, invalid, unaffordable, conflicting, and unavailable
  actions; surface errors instead of silently reporting success.

## 6. Multiplayer lifecycle and information safety

- [ ] Extend observation-isolation and hidden-information-invariance tests to
  host-side decisions:
  - [ ] Economy, cards, auctions, and pending placements.
  - [ ] Diplomacy, trades, alliances, capture, and prisoner release.
  - [ ] Battle-card selection, battle results, and allied-spoils decisions.
  - [ ] Mutate hidden state while holding the observation constant and assert
    bot decisions remain unchanged.
- [ ] Exercise multiplayer combinations:
  - [ ] One human plus bots and multiple humans plus bots, with 2–4 total
    players.
  - [ ] Standard/custom setups, supported board sizes, starting modes,
    agreement claims, and fog/resource settings.
  - [ ] Timer enabled/disabled, commit/unlock/expiry, and simultaneous
    proposals.
  - [ ] Auctions, placements, battle/spoils decisions, elimination, and
    spectating.
  - [ ] Disconnect/reconnect, skipping disconnected humans, game over,
    restart, and lobby return.
- [ ] Confirm bots never take a human slot, commit before allowed, alter human
  authority, or block a match when bot input is required.
- [ ] Verify partial-plan recovery with real bot proposals and authoritative
  validation:
  - [ ] Recover from rejected, missing, stale, and partially accepted orders.
  - [ ] Assert accepted plans make progress across rounds and do not duplicate
    already resolved actions.
- [ ] Run browser smoke tests where available. Record explicitly if real
  Supabase/network end-to-end testing is unavailable.

## 7. Measurable strategy evaluation and documentation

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
- [ ] Update user-facing documentation to describe only behavior that is
  implemented and tested, with limitations stated plainly.
- [ ] Keep `FEATURES_AND_CORNER_CASES.md` aligned with its project workflow:
  ask before editing it unless the user has approved that update.
- [ ] Do not commit unless explicitly requested.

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
