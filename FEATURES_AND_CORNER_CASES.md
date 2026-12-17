# PaxNonCerta

## Purpose

This document is the source of truth for the currently implemented game features
and the corner cases that must be considered before adding or changing features.
It describes the behavior in the current HTML/JavaScript prototype, not standard
chess rules.

## Current Features

### Game setup

- At game start, the host chooses a 12x12 (default), 16x16, 20x20, 24x24, 28x28, 32x32, or 36x36 board in the lobby.
- The page opens on the main menu; players create or join an online room.
- At least two of four players must be selected.
- With **Corner Position**, Red starts top-left, Blue top-right,
  Green bottom-right, and Yellow bottom-left. Each corner province scales from
  3x3 on a 12x12 board to 4x4, 5x5, or 6x6 on the larger boards.
- Each selected player receives one castle stack holding the selected roster:
  the 8-unit default or the 10-unit full army. Both contain one Sword Pawn, one
  Spear Pawn, and one Bow-and-arrow Pawn; the full army additionally has two
  Bishops and two Horses rather than one of each.
- Weapon badges appear beside the existing Pawn icons for these starting units.
  Weapon variants retain the existing Pawn movement and battle rules for now;
  other Pawn sources, including recruitment, rebels, custom setups, and food
  rebellions, remain unchanged.
- Unselected players have no pieces and are marked eliminated from the start.
- Generated rebel provinces have a Pawn inside their castle and another outside
  on the province resource square, or on a random free square if there is no
  resource. Resource sites in these provinces never occupy the castle square.
  Custom setups and Pawns spawned by food rebellions are unaffected.
- Starting-position options in the Multiplayer lobby are **Corner Position**,
  **Custom placement**, **Random**, and **Gentleman's Agreement**.
- Random assigns each active player a distinct province anywhere on the map;
  the seed reproduces provinces, armies, gates, terrain, and resources.
- Gentleman's Agreement is the default and generates an initially all-rebel map. After Start Game,
  players select/deselect unclaimed provinces on the complete, unfogged map.
  Online, each player selects only their own province and locks it with the green
  **Good luck, good Sirs!** button; play starts after all active players confirm.
  The host serializes competing claims and rejects duplicate, stale, invalid,
  or locked changes. Rejoining restores the selection and confirmation state;
  disconnected players are not automatically assigned or skipped.
- Agreement replaces each chosen province's rebel garrison with the normal
  player roster in its existing castle and removes its outside rebel Pawn.
  Castle squares, gates, terrain, resources, and unchosen rebels stay unchanged.
  Resources are generated while all 16 provinces are rebel-owned (12 sites in
  the 8-resource mode, 16 in the other modes); choosing a resource province
  keeps its resource even when capital resources were disabled. This is disclosed
  in the selection screen. Objectives are initialized for the final armies.
- Normal planning is blocked until agreement completes. Starting a new match
  clears all selections and confirmations; changing mode invalidates previews.
- Custom placement is performed by the host before the game starts:
  - The user selects a player and piece type, then clicks or taps board squares to place pieces.
  - Sandbox piece types and quantities are unrestricted, including multiple or no Kings, Queens, or Towers; rebels may also be placed.
  - Missions requiring missing starting units are omitted. Clean dynasty can still be assigned without a King or Queen, but then cannot be completed; some sandbox armies cannot reach the normal winning score.
  - Same-player pieces may intentionally start in stacks.
  - Different players may not share a starting square.
  - Custom pieces may be placed anywhere on the selected board.
  - The placement board keeps square, equally sized cells at either board size; scroll the modal to reach the full board on smaller screens.
  - Generate Map displays biomes, province ownership, and resources directly on the placement grid behind the pieces. Piece edits preserve the map.
  - Editor tools paint any biome, erase pieces, and add/update or erase resource sites anywhere, including mountains. Different resource types can share a square; each site has its own 0–100% production probability and produces independently for its province owner unless raided.
  - Every castle needs a cardinally adjacent non-mountain square in its own province for its gate. The editor identifies blocked castles and prevents confirming placement until the map or placement is changed.
  - Seed and generation-setting changes preserve manual edits. Generate Map explicitly replaces terrain/resources after confirmation.
  - Saved sandbox setups retain the complete map, probabilities, seed, and army; multiplayer uses the same edited map.
  - Reset clears pieces without changing terrain/resources; Confirm Placement can start any army composition, including an empty board. Without generation, the editor starts from blank plains.
  - Exit to Menu is available from custom placement.
- A new game resets the board, round, plans, overlays, selections, merge state,
  and combat log.
- The Multiplayer host configures the match in the room lobby before starting.

### Multiplayer bots

- The host may add or remove a bot in any open non-host lobby slot. Bots count
  toward the selected player count and remain in their slots when returning to
  the lobby. They run in the host browser and cannot use private chat.
- In Gentleman's Agreement with bots, all bots first pick a random unclaimed
  food province as their capital, or any random unclaimed province if no food
  province remains. Each human then chooses one province. For every remaining
  round, each bot picks randomly among the unclaimed provinces closest to any
  of its own provinces (including diagonal neighbors), then each human chooses
  one. The host serializes claims; completed rounds are locked, and disconnected
  humans must reconnect to choose. After the last round, humans confirm as usual.
  Without bots the existing selection and confirmation rules are unchanged.
  During planning bots consider cards, food refills and an economy
  purchase once per round before humans commit; they plan after every surviving human
  commits, or at the deadline. Disconnected humans are not silently skipped.
- Planning uses only the bot's own private data and player-visible board:
  unseen units, uninspectable stack contents, other players' plans and private
  objectives, and hidden stockpiles do not inform strategy. The bot uses
  rule-based heuristics rather than an external AI; it does not yet optimize
  every mission, objective, card, or player interaction.
- Bots respond to alliance and exchange requests even while waiting for humans,
  may initiate diplomacy and exchanges, and participate in mercenary auctions.
  Bot winners deploy mercenaries automatically. They choose prisoner fates and
  vote on allied spoils according to their objectives and public scores; after
  all participants vote, bots concede disagreements to the first human vote,
  or to the first participant's vote if all participants are bots. They use
  eligible battle wards and selected planning cards.
- Bot plans use the host's normal validation and resolution rules. Stop Sign,
  Pawn rest, gates, sieges, food, eliminated players, planning deadlines,
  auctions, and resource limits apply normally. If the host rejects a bot's
  plan, it reports discarded orders and attempts to commit the valid remainder.
  Other bot action failures are reported rather than silently ignored.
- Bots keep protected units and mission prisoners out of voluntary attacks
  and may move threatened protected mobile units and royals to safer visible squares,
  weigh conflicting prisoner missions by points while preserving compatible
  capture and Plotter progress, and send all
  their besiegers away before the named siege-cancellation unit. They can seek
  any reachable square in a mission province and raid without breaking
  Pacifist through a voluntary attack. Mission target weights consider points
  and urgency; units can split for conflicting personal goals or leave while
  another unit holds a province or castle. Bishops can approach uninspectable
  enemies to scout for a named mission target. Executioner bots pursue favorable
  visible battles against active players and execute held prisoners when that
  does not conflict with a higher-priority mission; rebel units do not count.
  Homewrecker bots prioritize castles held by their named opponent over
  opportunistic castle targets.
  Monopolist bots prioritize contested provinces containing their assigned
  resource types, including sites without a castle.
  Death and Defeat objectives direct attacks toward the named unit or opponent.
  Bots evaluate visible combat using the battle rules, conservatively estimating hidden units and hill
  defence, and avoid treating an uninspectable castle garrison as empty. Their
  own besiegers are considered together when evaluating a siege assault.
  Mercenaries favor threatened forces, including castle defenders.
  Bots can propose a trade without seeing the recipient's stockpile,
  subject to normal exchange validation, and may end alliances that obstruct
  Homewrecker, Plotter, or keeping other players out of owned territory.
  Builder bots prefer upgrades that add new progress; a higher-point Builder
  or Powerful objective can justify spending gold otherwise reserved for
  Richest. Powerful also raises the bot's minimum estimated odds for voluntary
  attacks and increases its caution around visible threats in proportion to the
  objective's points; hidden forces and future actions can still make an
  apparently favorable battle unsafe. Bots refill endangered provinces and
  reserve food in purchases and trades,
  retain Force March cards unless a planned move can use them, consider
  shortages and surpluses in trades and mercenary bids, split resting
  stacks and raid scarce resources. Bots refresh their visible state after
  each Lucky Card and favor vulnerable hostile provinces for sabotage while
  avoiding immediate rebellions that would invalidate their raid or castle
  capture targets.
  Horde bots favor non-allied raids based on shortages and expected production,
  especially missing Food and Wood for sieges. A free King or Queen, including
  one in retreat, is needed to store ordinary raid income. They can abandon
  raids for better sites, urgent missions, or affordable Tower recovery, subject
  to normal movement and combat restrictions.
  These are conservative heuristics, not guarantees of survival or mission
  completion.

### Capitals and hordes

- Each active player has one capital tower. Standard starts use the player's
  starting castle; custom setups randomly choose from that player's towers when
  the match starts. Active players with no towers are marked as hordes.
- The capital tower has a star marker on the board. A player card displays a
  camel icon and **Horde** while that player has no towers.
- When a capital is captured, its former owner randomly selects another tower
  they own. If they own none, they become a horde. A horde that later acquires
  a tower automatically gets a new capital.
- Capital selection is random each game start and is not reproduced by the map
  seed. Horde status also determines the Homewrecker objective.

### Alliances and war

- Every pair of selected players starts at war. Each player card publicly shows
  wars with crossed swords and alliances with a handshake, followed only by the
  other players' colored balls. The handshake remains visible with no allies;
  unselected and eliminated players are omitted.
- During planning, the button next to another player's name opens a popup with
  **Declare War** and **Request Allegiance**. The current relationship's option
  is grayed out and disabled; round and commitment locks disable both options.
  Handshakes are gray. Alliance and war lists are separated by a visible `|`.
  Incoming online requests show an amber highlighted, gently pulsing sender card
  and an explicit request label beside the response controls. Reduced-motion
  preferences replace the pulse with a static highlight.
  Requests leave the pair at war until the recipient accepts. Requests are public.
- Accepting immediately releases each new ally's prisoners belonging to the other,
  including captives in retreating armies. Released units enter the usual
  three-round retreat without routed penalties. Their queued prisoner actions,
  splits/transfers, and moves of emptied stacks are cancelled, even if committed.
  Other players' prisoners are unaffected.
- Each pair permits one initiation per round. Declaring war, requesting an
  alliance, accepting, or declining cannot be undone that round. A pending
  request can only be answered by its recipient. Declining leaves the pair at war;
  another request is possible next round. Actions do not propagate to third parties.
- Multiplayer actions are validated and serialized by the host using the sender's
  room slot and current match/round. Committed players must unlock to initiate,
  but may accept or decline while committed. Resolution waits for everyone to
  commit and for every request to be answered; requests do not expire silently.
  The host's Skip Disconnected Players action explicitly declines outstanding
  requests involving those players, including players who already committed.
- Reset Plans and multiplayer unlocks never undo diplomacy. Snapshots/rejoins retain
  relationships, pending requests, and round locks. New games reset all relationships
  to war and clear pending requests; diplomacy is unavailable during setup,
  resolution, or game over.
- Allies may occupy the same ordinary square without fighting or combining
  ownership. One stack per owner is retained; same-owner arrivals still merge.
  Two to four smaller, staggered icons show each visible army, with one yellow
  badge showing the total number of visible pieces on the square.
  Clicking/right-clicking/long-pressing the square selects only the current
  player's army, regardless of drawing order. Moves, group splits, prisoner
  decisions, and multiplayer plan validation use that owner's stack.
- Allied exchanges do not intercept. Allied Tower squares cannot be entered:
  no visiting garrisons, ownership transfer, or new allied sieges. Existing
  sieges against a newly allied player end at resolution and stale siege actions
  are cancelled. Armies may share a besieger's ordinary square without sharing
  ownership or its siege action.
- A ready siege assault automatically includes direct allies also besieging the
  same Tower, including stacks joining that round, regardless of their individual
  timers. A planned Leave Siege or Stop Sign immobilization prevents automatic
  participation. Other armies sharing the besieger's square do not join.
  If the Tower also sallies, resolve the sally first and continue the assault
  only with surviving participating stacks that still contain a combat Pawn.
- Direct allies share province and troop sight, including Bishop and sight-size
  effects. Allied troops are visible in forests; enemy forest concealment can
  be broken by the viewer's adjacent Bishop. Vision is not transitive, and ends when war is declared or an ally
  is eliminated. Private plans and objectives are not shared. Resource balance
  visibility is a host-selected setting; hidden balances are not sent to guests.
- Allies on one combat side combine strength against common enemies; each side
  must be mutually allied internally and hostile to every opposing member.
  An ally of both combatants stays out. Remaining hostile pairs fight afterward.
  Own survivors, casualties, experience, and routed retreats retain their owners.
  Joint strength and its normal bonuses are calculated as one combat side;
  stationary terrain defence is shared within that side.
- Declaring war while co-located causes a battle at resolution if both armies
  remain. Moving apart avoids it. Prisoner-only armies cannot fight one another
  and remain separate until a combat-capable enemy is present.
- Joint winners unanimously choose a castle owner, and separately a player to
  handle all captured prisoners through the normal keep/execute controls.
  Only victorious participants vote, not neutral bystanders.
  Votes belong to the authenticated room slot and survive guest reconnects.
  Resolution waits, including for disconnected participants to rejoin.
- Disagreement offers re-decision or unilateral war against another participant.
  This exceptional declaration bypasses the normal round lock and immediately
  starts another battle; castle/prisoner agreements are reconsidered afterward.
  Castles keep their identities; the eventual owner alone receives ownership.
  Other victorious armies stay on their original adjacent siege squares. An enemy
  occupying that square triggers an immediate battle, including any prisoners
  already assigned to the returning army. Sally Out keeps the castle in place
  and returns surviving besiegers to their original squares.
- Shared cells, per-owner hill history, and pending negotiations are included in
  multiplayer state. New games clear pending prisoner recipients and negotiations.
  Resources, objectives, and victory conditions remain per-player and unchanged.

### Mercenaries (Multiplayer only)

- One shared pool contains Company A (Sword Pawn, turns 3, 15, 27, ...), B
  (Spear Pawn, turns 6, 18, 30, ...), C (Archer Pawn, turns 9, 21, 33, ...),
  and D (Horse, turns 12, 24, 36, ...). Purchases are allowed only on these
  scheduled turns; hired companies are unavailable until returned. Missing a
  purchase turn or returning early does not change the schedule. All mercenary
  companies cost 6 Gold; each bid adds its Gold value. No other resources are
  required.
- The cart entry and the sword/plus/coin button beside Lucky Cards open the four
  purchase buttons. Unavailable companies show turns until their next scheduled
  availability after any contract expiry. The icon highlights when a scheduled company is in the pool
  during unlocked planning.
- An unlocked player with the base Gold and a non-besieged on-board merge target
  can initiate one binding purchase. The host serializes auctions. All active
  players receive ten-second invitations; only players with the Gold for the
  base price may accept, including players who already committed. Rejecting or
  timing out is final.
- If another player accepts, a 15-second auction follows. The initiator is
  the initial leader at zero extra Gold. Bids begin at +1 Gold, immediately take
  the lead, increment the next extra price by one, and add 3 seconds to the
  auction deadline. Rejected bids do not extend it. The bidder must afford
  the full base cost plus extra Gold. The current leader cannot leave or bid
  against themselves. Other participants can leave permanently; when only the
  leader remains, settlement is immediate. No bids means the initiator wins at
  base price. No accepters means settlement when invitations close.
- Invitations and bidding block all normal actions for all players, including
  commitment/unlocking, cards, purchases, and exchanges. Existing plans remain.
  An enabled planning countdown pauses immediately when the purchase starts and
  resumes when the auction settles, preserving the exact remaining time even if
  bids extend it or the auction ends early. Timers do not reset when a player
  rejoins. The host owns both auction deadlines,
  invitation decisions, participant departures, bidding, and atomic payment.
- The winner pays the complete price once and is unlocked to deploy/use the unit
  in the same planning phase. Only the winner remains blocked until selecting an
  owned on-board piece/stack, including Castles and besiegers but never besieged
  stacks. Deployment cancels that stack's affected orders and routes; stale
  incoming drafts cannot resurrect them. At planning expiry the host chooses an
  eligible target automatically, including for disconnected winners. If every
  eligible target disappears first, the paid mercenary enters the normal
  three-turn retreat from the last eligible target's location.
- Mercenaries behave as normal Pawns/Horses for movement, stacks, sight, sieges,
  and raids. Gold coin markers identify them. They cannot gain XP or armour,
  even through Lucky Card upgrades, and do not consume ordinary recruitment limits.
  Defeated mercenaries retreat rather than becoming prisoners; winning casualties
  and siege attrition also retreat rather than dying. Normal routed penalties,
  return delays, and blocked re-entry apply; contracts keep ticking while routed.
- Contracts last 12 global turns including hiring: hired on turn 3, expired at
  the start of turn 15. Expiry removes the unit from its stack or retreat queue,
  clears affected plans/routes and empty stacks/sieges, and returns it to the pool.
  Employer elimination returns it immediately. Snapshots retain contracts and
  pending placement; new games and lobby returns clear auctions and contracts.

### Resource exchanges

- During planning, the **⇄ Exchange resources** icon sits to the left of the
  other player's diplomacy button. Any active,
  non-eliminated players may trade, including enemies.
- Choose non-negative whole-number amounts of any resource on each side.
  Gifts and requests for gifts are allowed: either side may be zero, but not both.
  Both players must hold the full outgoing amounts at proposal and acceptance;
  resources are not reserved. Incoming resources cannot finance the outgoing side.
- Acceptance transfers both sides atomically, spending from existing unit stores.
  Received resources go to the recipient's capital Castle, or their King then
  Queen (including retreating royals). A recipient without an eligible holder
  cannot receive resources. Failed acceptance changes no balances and leaves
  the proposal available to decline or, after replenishment, accept.
- Only the recipient may accept or decline; the sender may cancel while planning.
  Online, committed recipients may reply, but senders must unlock to propose or
  cancel. One proposal may be pending per pair in either direction; multiple deals
  per round are allowed independently of the alliance/war round lock.
- Incoming requests highlight the sender's exchange icon; opening it shows the
  terms and reply buttons above the icon without expanding the player card. If
  there is insufficient room above, the popup stays within the window. Senders can open
  the same icon to view or cancel a pending proposal.
  In a separate panel below the clock, a compact list shows the sender, resources received
  and given, and accept/decline controls for each incoming exchange.
  Bold green upward arrows mark resources you receive; bold red downward arrows
  mark resources you give.
  All outstanding alliance and exchange requests must be answered before
  resolution. Online timer expiry declines unanswered exchanges; skipping
  disconnected players declines exchanges involving them.
- Reset Plans and unlocking do not undo exchanges or proposals. Reconnects retain
  pending proposals and their identities; stale/repeated replies cannot transfer
  twice. New games clear proposals. Online terms are visible only to participants
  (and the authoritative host); other guests see only who has a pending request.
- The **⇄** action beside the shop sends a broadcast to every other active,
  non-eliminated player, including players with a separate pending exchange.
  Each sender may have one broadcast pending and may reopen the button to cancel
  while unlocked. The sender must have the offered resources and any required
  storage at proposal; recipient stockpiles and storage are checked on acceptance.
  The host processes replies in order: the first valid acceptance transfers
  atomically and removes the entire offer. A decline removes only that recipient;
  the offer ends when all decline. Committed recipients and bots can respond.
  Broadcasts do not block resolution and expire when it begins or the planning
  timer expires; skipping a disconnected sender withdraws their offer. Reconnects
  restore outstanding offers. Recipients see their terms; other guests do not.

### Terrain

- Mainland style defaults to Square. The optional irregular mainland converts seeded
  in-grid Voronoi cells to sea along a rounded coastline with deep bays,
  keeps land connected, and repartitions the
  remaining land into 16 connected provinces. Sea cells are unowned and cannot
  hold starting pieces, castles, or resources; existing boat rules apply.
  Custom maps, previews, snapshots, and bots retain the shape, while missing
  metadata defaults to Square. Original corner cells can be sea; corner-start
  province IDs follow the mainland territories nearest those corners.
- Sea is enabled by default for new games. Island surrounds all four sides;
  Peninsula covers north and east. Exactly two navigable territory layers are
  added outside the NxN board. Sea has no owner, province,
  castle, or resource; province lookup returns -1.
- Coast edges are grouped in pairs. Typical sea areas are about 2 land-cell
  areas on 12/16 boards, 3 on 20/24, and 3.5 on 28/32. Regression tests allow
  a 40% tolerance in the non-corner mean and 1.7–2.2 coastal land neighbors
  per inner territory. Odd final groups and diagonal corner/endcap polygons
  may differ. Every sea territory is exactly one or two shared-edge steps
  from land; the outer layer never directly touches land.
- Sea uses the river boat rules: embark/disembark waits, boat movement and
  splitting/merging restrictions, equal fighting-side water battle odds, and
  unchanged casualty calculations. The weighted 20% transition penalty on
  land is unchanged. Adjacent river/sea cells connect without another transition.
- Army processing includes both land and sea: living units, prisoners,
  missions, objective scoring, shared-square conflicts, mercenary deployment
  and expiry, and retreat re-entry. Sea re-entry receives the boat arrival wait.
  Castles, resource sites, and province ownership remain land-only.
- Saved/custom maps preserve their own Sea settings; missing legacy metadata
  means Sea off, not the new-game default. Sandbox placement on sea is visibly
  disallowed rather than silently losing units.
- Each match generates multiple irregular terrain patches aiming for 10%
  mountains, 20% hills, 20% forest, and the remaining plains, rounded to whole
  squares. Patches aim to stay within six mountain or ten hill/forest squares,
  measured with eight-direction adjacency; crowded custom setups can exceed
  those limits. Hills tend to form near mountains. Castles and their gate cells start on plains;
  enabled rivers may cross gate cells. Starting pieces are never on mountains. Manually edited
  maps retain their terrain. Non-mountain, non-castle squares stay connected
  using eight-direction movement. Crowded custom setups can reduce the ratios.
- Mountains cannot be entered by whole stacks, unmerged units, or retreating
  units. The host rejects multiplayer plans targeting mountains.
- Enemy forest forces are hidden in the interface except when an owned
  non-prisoner Bishop is adjacent, in combat panels, and at game over.
  Hidden destinations look empty; movement animations and log entries
  do not reveal concealed forest coordinates. Forest defenders who remain in place gain
  25% strength when attacked. Hidden prisoner encounters use the normal
  prisoner rules. Concealment is visual, not network secrecy.
- A hill defender gains 25% strength if at least one of its combat units
  remained on the hill throughout the previous round and stays to defend.
  Reinforcements share the defender's bonus; arrivals alone and swap
  interceptions do not. Terrain adds +25% to the total winner bonus and
  multiplies casualty strength by 1.25.
- The authoritative multiplayer snapshot includes terrain and hill occupancy
  history, including when a guest rejoins.

### Resources

- The multiplayer host chooses whether to **Show resource balances to other
  players**, checked by default. When enabled, all active players' stockpiles
  are shown during planning; when disabled, each player sees only their own and
  multiplayer snapshots omit opponents' balances.
- The multiplayer host chooses **8 resources**,
  **12 resources**, or **16 resources** (default) before previewing their map. Changing this choice invalidates
  the preview; the seed and mode reproduce the same resource assignments.
- With 12 rebel provinces, the 8-resource mode covers eight randomly selected
  provinces with 1 horse, 2 food, 2 wood, 1 metal, 1 gold, and 1 stone.
- The 12-resource mode covers all 12 rebel provinces with 2 horses, 3 food,
  3 wood, 2 metal, 1 gold, and 1 stone.
- The 16-resource mode places one resource in every province, regardless of
  ownership, with 3 horses, 4 food, 4 wood, 3 metal, 1 gold, and 1 stone.
- Every board size has 16 provinces. If the rebel count differs, 8-resource mode
  places rebels minus four resources (minimum zero), 12-resource mode places the rebel count, and
  16-resource mode always covers all provinces. Resource counts use proportional
  largest-remainder rounding with random ties.
- The optional **Allow resources in player capitals** checkbox adds exclusively
  player-owned provinces to the random placement pool without increasing the
  resource count or guaranteeing resources in capitals. It defaults off for
  8/12 resources and is checked and locked for 16 resources. It works with
  quadrant balancing and is included in seeded previews and multiplayer state.
- Custom setups use their actual exclusively rebel-owned provinces to calculate
  the 8/12 resource count; no rebels are added. Capitals can join the pool when
  enabled, but empty and contested provinces cannot. The 16-resource mode still places
  one resource in every province, including empty and mixed-ownership provinces.
- The random-chance option gives each province's resource a uniformly random whole-number
  production chance from 5% through 95%, inclusive, at map generation. Optional
  balanced mode assigns whole-number chances of at least 5% that sum to exactly
  25% within each populated 2x2 corner quadrant. Empty quadrants are either
  allowed (and total 0%) or prohibited, according to the host's selection.
  When prohibited, eligible provinces are selected to cover all quadrants;
  an impossible custom map or resource count produces a preview error instead.
  Counts need not be equal across quadrants. The all-100% option gives every
  generated site a 100% chance. The default tiered unbalanced option assigns 100% to
  three sites, 50% to the next five, and 20% to all remaining sites; with fewer
  than eight sites, tiers fill in that order. Tier assignments are randomized
  among sites using the map seed. Changing balance invalidates previews.
  Resource icons are public even in fog and forests; tooltips show their chance.
  Resource types and chances are fixed to provinces, not castles, persist through
  conquest, and are reproduced by the map seed. There are no shared production-number rolls.
- Generated resources are placed on a randomly selected non-mountain square in
  their province, reproducible by the map seed and shared by the board and preview.
  Older unpositioned resources use the first non-mountain square as a fallback.
- At the selected production interval (every 1, 2, or 4 completed rounds), after combat, sieges,
  re-entry, and eliminations, each eligible resource site rolls independently against
  its fixed chance to produce one resource (two if upgraded) for its current active,
  non-eliminated owner. Every resource can succeed or fail.
  Without raiders, rebel, empty, contested, inactive, and eliminated provinces produce nothing. The public log announces
  production checks without revealing private results. Duplicate production is prevented.
- An active, non-eliminated player's stack containing at least one non-prisoner
  Pawn or Horse raids when standing on the resource's exact square at production
  time. Other unit types may accompany it; prisoners do not enable raiding.
  The raider receives production instead of the province owner, without changing
  ownership or production chances. Allies of the owner neither raid nor block
  production, including when sharing the square with the owner. Diplomacy is
  checked at production time; hostile occupants fight through normal resolution first.
- Eligible raiders can also collect from rebel, empty, contested, inactive, and
  eliminated-player provinces. Rebels, inactive players, and eliminated players
  cannot raid. If several eligible raiding players share a site, each successful
  check awards the site's output to a uniformly random raiding player.
- Raiding stops when the eligible army leaves or loses its last free Pawn/Horse.
  No resources are transferred between scheduled checks, and existing stockpiles
  are never stolen. Each custom site is checked separately: raiding one square
  takes every resource type there but not resources elsewhere in the province.
  Forest concealment does not prevent raiding, and stockpile results remain private.
- Players start with zero resources; stockpiles have no cap. Cards use
  icon-and-count rows visible only to their own player.
  Multiplayer snapshots/rejoins carry public assignments, chances, and the last production round but only the
  recipient's stockpile. The authoritative host retains all stockpiles.
- New games reset assignments, stockpiles, and production history.
- Each active player's exclusively owned province starts with six food steps;
  acquiring or reacquiring ownership resets it to six. Empty, contested, rebel,
  inactive, and eliminated-player provinces do not deplete. After each fourth
  completed round's resource production, the meter loses one step exactly once,
  on the global rounds 4, 8, 12, etc. A player may click their Tower's meter
  while planning and unlocked to spend one Food per step, up to six. Meters are
  visible on owned Towers, with a warning at two steps or fewer.
- When a meter reaches zero, every owned Tower in the province becomes a rebel
  Tower, retaining its stored resources. Non-Tower occupants, including allied
  armies on the Tower square, enter their owners' normal routed retreat queues;
  prisoners are released to their owners' release queues. A rebel Pawn appears
  on a random empty passable square in the province, or in a rebel Tower if none
  is available. Capital and siege state are reconciled, and objectives and
  missions see the changed ownership. Defeated non-Tower rebel troops are
  eliminated rather than joining their conqueror; surviving Sally Out defenders
  return to their Tower. Multiplayer refill requests are validated by
  the host, and meter state is included in snapshots and reconnects.
- Resource purchases are available during unlocked planning on every round;
  multiple affordable purchases are allowed. The shopping-cart
  dropdown in the current player's card heading lists Lucky Cards, recruitment,
  Castle upgrades, non-Tower armour purchases, and owned resource-site upgrades.
  Castle purchases also have controls in the Castle unit list; resource sites
  have separate controls in their right-click or long-press popup (also available by keyboard). Disabled actions show colored stockpile/required counts and eligibility
  conditions. Recruitment places the unit in the selected Castle, including when
  multiple Castles share a province. It offers a Spear Pawn for 2 Food, 1 Gold,
  and 1 Stone; a Sword Pawn
  for 2 Food, 1 Gold, and 1 Metal; an Archer Pawn for 2 Food, 1 Gold, and 1 Wood;
  and a Horse for 2 Horse, 1 Metal, and 1 Gold. Pawns retain the normal movement
  and battle rules. Each province can be used once total for any recruit type,
  and players may have at most six living Pawns and three living Horses at once.
  Units on the board, retreating units, and prisoners count toward those limits.
  The 12-slice round clock fills one slice per round independently of
  resource-production settings, then resets for the next cycle. Grain bags with
  downward arrows mark province food decreases after rounds 4, 8, and 12; a scroll
  marks the end of each mission cycle.
- Armour can be purchased for a unit in a Castle/Tower stack for 1 Food,
  2 Metal, 2 Wood, and 1 Gold. It is a one-time level 0-to-1 upgrade, available
  during unlocked planning on any round; Towers cannot buy armour, and the previous free armour
  upgrade is removed.
- Any owned Castle may be upgraded twice, each level costing 3 Stone, 1 Food,
  2 Wood, and 1 Gold. Level 1 changes stationary Tower win bonus from +20% to +120% (casualty defence ×1.2 to ×2.2),
  siege assault readiness from 3 to 4 rounds, and the garrison timer from 6 to
  8. Level 2 changes these to +220% (casualty defence ×3.2), 6 rounds, and 12 rounds respectively.
  A stationary Tower with a combat garrison counts as one unit for stack size
  advantage but contributes only 0.5 base strength to casualty calculations.
  Two unmodified Pawns attacking an unmodified Tower and Pawn have
  30% win odds against the defender's +20% Tower bonus.
- A site in an exclusively owned province may be upgraded once for 2 Stone,
  2 Wood, 2 Food, and 1 Gold during unlocked planning on any round. Its popup shows its probability
  and output out of two, with a disabled upgrade control when ineligible.
  Each successful production check then yields two resources to the normal
  owner or chosen raider. Upgrades belong to individual sites, persist through
  conquest, and synchronize in multiplayer snapshots.
- Lucky Cards are purchased during unlocked planning on any round. Military
  cards cost 2 Gold, 1 Metal, and 1 Horse; diplomacy/intrigue cards cost 3 Gold
  and 1 Food; resources/upgrades cards cost 2 Gold, 1 Wood, and 1 Stone. Each
  purchase draws independently with equal chances from the selected category;
  duplicates are allowed and cards never expire. Intercept Messenger requires
  at least three active players.
  The question-mark card button immediately left of the cart opens the private
  hand as three category rows with description tooltips; each row's card-plus
  icon buys another card from that category.
  Select a card, then its resource/player/stack target or action button to
  consume it immediately.
  Cards may currently be used only during the owner's unlocked planning turn,
  with no per-turn limit. General Taxes and Stop Sign may be used on any
  round; Force March may only be used on even-numbered rounds. Reset Plans does
  not undo card use or restore a spent Force March allowance.
- Bishop's Veil targets one non-prisoner Bishop in one of the owner's board
  stacks. The selected Bishop and its entire current stack are concealed from
  hostile players through the current round and next five rounds. If the stack
  splits, only the new stack containing that Bishop remains concealed; the effect
  follows the Bishop if it moves. Invalid targets do not consume the card.
- Watchtower lets its owner choose any board square, including occupied squares
  and mountains, without placing a visible piece or marker. It reveals a 5x5
  square area (up to two rows and columns in each direction) through the current
  round and next eleven rounds. Friendly players share the resulting visibility;
  invisible Bishops and forest concealment still apply. Invalid targets do not
  consume the card.
- Expose Ambition reveals one uniformly random main objective of another active,
  non-eliminated player, including allies. Completed main objectives remain in
  the pool, and repeated uses may reveal the same objective.
- Steal Mission Plans reveals all current temporary objectives of another active,
  non-eliminated player, including allies and failed missions still in their
  current list, but excludes completed mission history.
- Both objective cards save private description/points/status snapshots labeled
  with the target and round in the Lucky Cards menu's Private objective reports.
  Reports do not track later progress or mission replacements. Public logs never
  include the revealed contents. Online snapshots include only the recipient's
  reports and restore them on reconnect. New matches clear all reports. Missing objectives and invalid
  targets do not consume the card. Reset Plans does not erase reports.
- Blacksmith Gift applies only an eligible armour upgrade, and Builders Tax Cut
  applies only an eligible Castle upgrade. Both follow the normal
  ownership, location, and level restrictions; resource sites cannot be targeted.
  Castle upgrades adjust ongoing siege timers and count toward Builder progress.
  Invalid targets do not consume the card.
- Intercept Messenger secretly copies new private messages to and from any
  chosen other match player, including an eliminated player, for the current
  round and next two rounds. Earlier messages are not revealed. Copies are
  delivered only to the card user in a separate read-only inbox; conversations
  involving that user remain in normal chat. Overlapping interceptions of
  different players run independently; targeting the same player refreshes
  its duration. Elimination does not end an interception while the match
  continues. Room hosts authorize interceptions but the normal UI does not
  announce them. The inbox resets on reload or return to the lobby.
- General Taxes takes every other player's entire stock of the chosen resource,
  including allies and stores in retreating units, into the user's normal resource
  holder. Other resource types stay untouched. A capital Tower, King, or Queen
  is required to receive the resources; invalid targets never consume cards.
- Resources Burglar targets another active, non-eliminated player, including
  allies, and transfers all six resource types from that player's resource-bearing
  units, including retreating units, to the user's normal resource holder. It
  requires the user to have a capital Tower, King, or Queen; invalid targets
  never consume the card.
- Stop Sign targets another active, non-eliminated player. It blocks movement,
  splits/transfers, retreat re-entry, siege deployment, assaults, and Sally Out
  through the current round and the next. Queued movement/attack orders are
  cancelled immediately, even for committed players. Defence, passive siege
  timers, prisoner decisions, purchases, resources, and card use remain available.
  Reapplying refreshes the duration rather than adding rounds. Re-entry waits
  without losing units. Effects are public; hands remain private, including on
  reconnect. The host validates and serializes card use; new games reset hands
  and immobilization.
- Force March targets one of the owner's board stacks containing a Pawn or
  prisoner. It grants that stack one standard whole-stack move during the
  current even-numbered round, bypassing only the Pawn/prisoner rest restriction.
  Tower immobility, immobilization, siege restrictions, terrain, and destination
  legality still apply; split/transfer orders are not enabled by the card.
  The card is consumed when its stack is targeted. Its move allowance is spent
  when a move is queued and cannot be retried if that move is reset or invalidated;
  an unused allowance expires at round end. Force March permissions and plans
  remain private to their owner in multiplayer snapshots.
- Good Harvest Season fills the food meter to 6 in every province owned by the
  player using the card. Other players' provinces, unowned provinces, and
  contested provinces are unchanged.
- Sabotage Grain Storages targets another active, non-eliminated player's
  exclusively owned province, including an ally's, and reduces its food meter
  by two, clamped at zero. Reaching zero causes an immediate rebellion with
  the normal food-shortage consequences; invalid or stale targets do not consume
  the card.
- Incite Rebellion targets any empty, non-mountain square on the board except a Castle
  square, including squares in
  unowned, contested, and the card user's own provinces. The square must remain
  empty and eligible when used. It places one rebel Pawn there without changing
  province ownership or food. Invalid or stale targets do not consume the card.
- Prisoner Release randomly selects one of the card user's prisoners held by a
  hostile player, whether in a board stack or a retreating army. Allied-held
  prisoners are not eligible. The selected prisoner is removed from its captor,
  then enters the normal three-round release retreat without routed penalties.
  If no eligible prisoner exists, the card is not consumed.
- Rally Home targets one of the card user's own retreating armies and sets its
  return timer to zero. It attempts to re-enter after the current round resolves
  using normal retreat placement rules. If no eligible square is available, the
  army remains queued and retries after a later round resolves.
- Harrass targets a visible piece belonging to another active, non-eliminated
  player hostile to the card user. One eligible non-prisoner, non-Tower unit is
  chosen randomly from that piece, removed from its stack, and enters the normal
  three-round retreat with the usual routed penalty. Fog and forest concealment
  use the card user's current view; allied, rebel, eliminated, and hidden pieces
  are not eligible. If no eligible visible piece remains, the card is not
  consumed. Changes cancel routes and queued split orders involving the affected
  unit; a siege ends if its catapult Pawn is routed.
- Starting a new siege costs 1 Food and 1 Wood and is
  allowed on any round, including rounds when Pawns are inactive. Additional
  attacker stacks joining an existing Castle siege do not pay the cost again.
  Selecting an enemy Castle from its gate opens a preparation popup showing the
  cost; unaffordable siege orders are disabled.

### Fog of war

- Fog sight is selected before the match by the Multiplayer host;
  Small is the default, and snapshots and reconnects carry the selection.
- Medium and Large reveal owned provinces and all eight neighboring provinces,
  including diagonally touching ones. Small reveals owned provinces and only
  squares up to two steps from them in any direction, including diagonals.
  Sight does not chain through neighbors. Ownership uses the same castle-based
  rules as province coloring; empty, rebel, and contested provinces grant no
  ownership sight.
- On Small and Medium, every friendly piece reveals its square and the eight
  surrounding squares; a stack with a non-prisoner Bishop reveals a 5x5 area.
  On Large these areas become 5x5 and 7x7, respectively. All sight is clipped
  at the board edge.
- Fog hides enemy and rebel troops, but terrain, province ownership, Towers,
  and Tower gates remain visible. A concealed castle exposes only its Tower
  units, not its garrison, garrison count, prisoners, or recovery badges.
- Forest concealment remains independent: revealing a forest square does not
  reveal enemy troops or castle garrisons there unless the viewer has a
  non-prisoner Bishop on an adjacent square. The existing rebel exception
  to forest concealment applies only when their square is outside fog.
- During unlocked planning, right-click or long-press a visible other-player
  stack or castle to view its units read-only if an owned non-prisoner Bishop
  is adjacent, or two squares away in a horizontal, vertical, or diagonal line
  with an unoccupied intermediate square. A Bishop in a stack or castle counts;
  queued movement does not. Without an eligible Bishop, board hover and badge
  labels do not reveal other stacks' unit names. Own stacks take precedence on
  shared squares.
- Sight follows actual positions and castle ownership, not queued plans.
  Moving, merging, unmerging, captures, casualties, and re-entry recalculate
  sight; there is no remembered exploration.
- Multiplayer keeps the local player's sight during planning and resolution.
- Animations require both endpoints to be visible, including through any
  applicable Bishop forest detection.
  Siege markers require a friendly Tower or a visible besieger; hidden
  besiegers and garrisons are not exposed through siege announcements.
  The shared log omits non-battle coordinates concealed from any active player,
  so multiplayer guests cannot read hidden locations.
- Battles still reveal their participants, game over reveals the whole board,
  and setup previews remain unfogged. Movement and combat rules are unchanged.
- Fog is visual, not network secrecy; snapshots and reconnects carry the full
  authoritative board and each client derives its own view.

### Board and interface

- The board and custom placement grid use a uniform square color.
- Corner spawn zones are visually highlighted.
- Pieces use inline SVG artwork and player-specific colors.
- On even-numbered rounds, every piece containing a Pawn displays a `zzz` marker
  to indicate that the Pawn is resting.
- Pieces containing Routed units display a red health cross and a recovery
  round counter in the bottom-left corner. Mixed stacks show the longest active
  cooldown; tooltips list affected units, their penalties, and individual timers.
  The badge disappears when all units recover and does not intercept clicks.
- Pieces belonging to an eliminated player are rendered gray across the board,
  movement animations, and battle displays.
- The dashboard shows the private objective checklist and planning controls above
  the board, with all player status cards in a row below it. The current phase
  and player are shown beneath the cards.
- The center panel shows the board, planned-move arrows, movement animation,
  collision overlay, merge prompt, and piece tooltip.
- A collision overlay shows the involved candidate stacks visually.
- By default collision resolution requires **Start Battle** before the weighted
  roll and **Proceed** after the winner is shown. Optional automatic battles wait
  six seconds before starting and six seconds after all capture choices.
- The right panel shows the combat log and round number. Hiding the combat log
  removes its entire panel and gives the board more space; showing it again
  preserves all log entries.
- The Rules button opens the in-game rules modal.
- New Game and Play Again reopen player selection.
- During gameplay, clicking or tapping a friendly piece selects the whole stack.
- Clicking or tapping an adjacent valid destination performs the selected move,
  merge, transfer, or unmerge action, taking priority over selecting that piece.
- Right-clicking a friendly piece opens its unit list without queuing an action.
  On touchscreens, holding a piece for 500 ms opens the same popup. Clicking
  movable units toggles their selection, with highlights and a selected count.
  **Choose destination** closes the popup and selects that group for one order.
  Clicking outside, closing the popup, or pressing Escape dismisses it without
  issuing an order or retaining an unconfirmed selection.
- Long presses must not also trigger a tap action; dragging, scrolling, or
  cancelling the pointer cancels the pending long press.
- Custom setup uses click or tap for placement; right-click does not place pieces.

### Turn and planning model

- Multiplayer players plan privately and simultaneously in separate browsers.
- Each player may plan zero, one, or multiple moves.
- A player locks in their plan with **Commit Plans**.
- **Reset Plans** clears only that player's current plans, saved future routes,
  and planning selections.
- Once every non-eliminated player has committed, all plans resolve simultaneously.
- Planned moves are displayed with arrows:
  - Green: ordinary move, merge, transfer, or valid traced route.
  - Yellow: an invalid traced step and its dependent suffix.
  - Red: enemy collision, stationary enemy target, or enemy swap.
- Planned movement is animated before resolution.
- The round number increments after resolution.
- The pre-game planning timer accepts a whole-number duration in seconds
  or minutes, shared by every player each round; it defaults to 40 seconds and can be disabled.
- At zero, queued plans (including empty plans) commit automatically. Manual
  commitment stops that timer.
- Online timers share a host-authoritative deadline. Timed guests send private
  validated drafts to the host; expiry commits the latest received drafts even
  for disconnected players and declines unanswered alliance and exchange requests. Plans
  cannot be edited or unlocked after expiry. Rejoining preserves the deadline
  and the last draft received by the host; each new round gets a fresh limit.
- The objective checklist shows only the current player's objectives and score.

### Path tracing

- After queuing an ordinary move, group unmerge, castle exit, or **Leave Siege**,
  the player can keep selecting adjacent destinations from the projected
  endpoint to plan later rounds. Only movement-like actions extend tracing.
- A route may end with a legal attack, merge, castle entry, or siege; these
  terminal actions cannot be followed by further steps. Future merges require
  confirmation but do not lock their target until their execution round.
- Consecutive green arrows show the route. Each round automatically queues only
  its next due action. Pawns, stacks containing Pawns, and prisoners insert their
  normal even-round rests, shown by small `zzz` markers between arrows. Terminal
  siege deployment retains its normal even-round Pawn exception.
- Projection uses current terrain, gates, resources, alliances, and visible
  occupancy. It neither discovers concealed enemies nor predicts future scouting
  or enemy movement. This round's own known departures may vacate destinations.
- During planning, routes are revalidated against the owner's current view.
  A newly invalid step and every dependent later step turn yellow. The valid
  prefix remains green and may still execute; an invalid first step queues
  nothing. A formerly empty step does not silently turn into an attack or merge.
- On commitment, including timer expiry, only the yellow suffix is deleted;
  the valid prefix is retained. The player may instead select the source to
  cancel and replace the route. Left-clicking the routed piece/stack cancels its
  remaining route and automatic order before selecting it normally. As before,
  clicking another piece as a valid destination takes priority over selection.
- Battle participation cancels a route even if all its units survive. Changes to
  the routed group's unit composition or ownership also cancel it; routes do not
  follow captured, retreating, merged, or missing groups. A castle exit/unmerge
  tracks the detached group's identity, not the stationary source remainder.
- Routes are private to their owner during planning and commitment, hidden during
  resolution, and reset for a new match. Multiplayer sends private
  route drafts to the host even without a timer; snapshots/reconnects restore only
  the receiving player's routes and the next queued action, never opponents'
  routes. Unlocking alone does not erase a saved route.

### Movement rules

- Every movable piece moves exactly one square.
- Movement is allowed in all eight directions.
- Movement is bounded by the selected board.
- Current piece types are:
  - Pawn (`p`)
  - Tower/Rook (`r`)
  - Horse/Knight (`n`)
  - Bishop (`b`)
  - Queen (`q`)
  - King (`k`)
- Piece-specific chess movement, check, checkmate, castling, en passant, and
  promotion are not implemented.
- Pawns may move on odd-numbered rounds only, beginning with round 1.
  On even-numbered rounds, a Pawn cannot move, merge, unmerge, transfer, or
  initiate an ordinary attack; it may start a siege if the player can pay its
  Food and Wood cost, and a ready siege attacker may launch its assault.
- A stack containing any Pawn may move as a whole only on odd-numbered rounds.
  On even-numbered rounds, its non-Pawn units may still be unmerged and moved
  individually, including by transfer or attack; its Pawn units cannot be
  moved separately. Such a stack may receive non-Pawn units and remains a
  valid target for enemy attacks. A whole stack may also Sally Out from a
  besieged Tower on an even-numbered round.
- A new siege may start on any round, including even rounds when Pawns are
  otherwise inactive, but requires 1 Food and 1 Wood. The cost is paid once per
  Castle siege; later attacker stacks joining it are free.
- This rule applies to multiplayer games. Other non-Pawn
  pieces and stacks retain their normal movement on every round.
- Every unit has a stable human-readable name based on its player and type:
  - Player A: `Ap1`-`Ap4`, `Aq1`, `Ar1`-`Ar2`, `An1`-`An2`, `Ab1`-`Ab2`, `Ak1`.
  - Players B, C, and D use the same numbering with their player prefix.
- Unit names are preserved when pieces merge, unmerge, transfer, move, or
  participate in a battle.
- Towers are stationary obstacles/defenses:
  - They cannot be selected for ordinary movement.
  - At the start of each game, each Tower receives one random cardinal gate
    facing a non-mountain square in its own province, indicated by an arrow on
    the Tower. It keeps this gate when captured.
  - Enemy sieges and friendly merges, transfers, and unmerges must use the
    adjacent gate square. Diagonal and other adjacent squares cannot be used.
  - Generated Towers start with at least two intervening squares in every direction,
    including diagonals; sandbox placement and sandbox saves have no spacing restriction.
  - They cannot be selected as held pieces for unmerge or transfer.
- A friendly occupied adjacent square may be selected as a merge destination.
- A friendly piece that is already committed to a merge cannot be selected again
  during the same planning turn.
- A planned ordinary move from a piece can be replaced by selecting that piece
  and choosing another destination.
- On even-numbered rounds, reject ordinary whole-stack movement if the source
  stack contains a Pawn. A Pawn-containing stack may still deploy a new siege
  against an adjacent enemy Tower if the player can pay its siege cost. Reject
  any unmerge or transfer of a Pawn unit, but allow a non-Pawn unit inside a
  Pawn-containing stack to move independently.
- On even-numbered rounds, a Pawn or Pawn-containing stack may still be a
  stationary friendly merge/transfer target or an enemy attack target.
- On even-numbered rounds, allow an existing siege attacker to assault only
  when its timer is 0 and it targets the besieged Tower. Allow a valid Sally
  Out from a besieged Tower regardless of round parity.
- The multiplayer host must reject plans that violate the even-round pawn
  restrictions, while accepting only paid siege deployments, valid ready siege
  assaults, and Sally Outs as exceptions, even if a client submits them directly.
- Same-player pieces may pass through or otherwise plan around each other; paths
  are not blocked by friendly planned movement.
- A move into an enemy piece is allowed and becomes a collision/capture decision
  during simultaneous resolution.

### Merging and stacks

- A player may explicitly move onto a friendly adjacent piece and choose Merge.
- An accepted merge commits both involved pieces for the current planning turn.
- Two or more same-player moves targeting the same square merge automatically.
- Same-player moves may also merge with a stationary friendly target when an
  explicit merge/transfer is accepted.
- A merged stack stores all underlying unit records in `contents`, including
  each unit's stable ID, player, type, and human-readable name.
- The displayed stack type follows this precedence:
  1. Tower
  2. Pawn
  3. Horse
  4. Bishop
  5. King
  6. Queen
- A stack displays a count badge.
- A stack can contain multiple units, including multiple units of the same type.
- Towers retain precedence in the displayed type even though they remain
  unmovable.
- All pieces belonging to an eliminated player become stationary. They cannot
  be selected, moved, unmerged, or transferred, but they remain on the board
  and can participate in battles as stationary targets.

### Unmerge and held-piece transfer

- Right-clicking or long-pressing a friendly stack exposes its held pieces.
- Toggle one or more units, press **Choose destination**, then click an adjacent
  square to move, transfer, or attack with that group. Unselected units remain.
- Towers, resting Pawns/prisoners, units with existing split/prisoner orders, and
  garrisons under siege cannot be selected; disabled buttons explain why.
- A selected group can be transferred into an adjacent friendly stack after
  one confirmation. Gate, terrain, and prisoner targeting rules still apply.
- Each selected group is one movement intent and one combat participant,
  including during opposing swaps; it is not split into individual attacks.
- Selected units are removed atomically from their source before destinations
  resolve. Empty sources disappear; remaining stacks retain their units.
- Split groups cannot initiate Tower attacks; use a whole Pawn-containing stack.
- If an unmerge destination is contested, it participates in collision handling.

### Simultaneous resolution

- All active players' plans are collected and resolved in one simultaneous phase.
- Resolution follows this order:
  - Queued releases/executions of existing prisoners are announced and resolved
    before the movement steps below.
  1. Moving pieces leave their original squares and are considered at their planned destinations.
  2. Two-way opposing interceptions are resolved first. The loser disappears and the winner is placed at its own planned destination.
  3. All candidates belonging to the same player on each square merge into one stack.
  4. Every remaining opposing-player stack on the same square fights.
- Ordinary non-conflicting moves remove all sources before placing destinations,
  allowing safe same-player movement interactions.
- Three collision categories are recognized:
  - Target collision: multiple moves target one square, or one move targets a
    stationary occupant.
  - Swap interception: opposing pieces exchange source and destination squares.
  - Merge: same-player pieces combine at a destination.
- Same-player candidates merge before any battle, including when a destination
  contains both friendly and enemy candidates.
- An interception winner can be joined by other planned arrivals at its
  destination; those candidates merge by player before the resulting stacks
  battle. Captures from the interception join the winner even if another enemy
  still occupies the destination and must fight in that subsequent battle.
- A battle winner keeps its captures even when another enemy temporarily remains
  on the destination while its own movement or battle awaits resolution.
- Enemy collision groups show every involved candidate after same-player
  consolidation.
- Every involved fighting candidate participates; there is no flee choice.
  Prisoners do not fight or contribute to league/bonus calculations.
- The winner is selected randomly using the displayed win probabilities.
- Fighting sides start with equal shares (50/50 for two sides). Add each side's
  total bonus and subtract the average opposing total. A larger counted army's
  size bonus is `max(0, max(0, 1 - (smallerArmy / biggerArmy) - 0.25) +
  ((biggerArmy - smallerArmy) * 0.05))`; if all
  opponents have zero counted units, the counted army gets +100% and guaranteed
  victory, including multi-side battles. Bonuses are additive: size advantage, royal units, XP/armour (+5% per level summed across combat
  units), terrain, and garrisoned stationary Tower defence (+20%, upgraded
  +120%/+220%), minus the average Routed penalty. Two-side odds are capped at
  1%–99% except for the guaranteed zero-count-opponent case; equal forces with
  King/Queen/Bishop bonuses of +40% have 90% vs 10%.
  For three or more sides, shift uncapped shares equally until all shares total
  100%, keeping each fighting side at least 1% and at most 99% except for the
  guaranteed zero-count-opponent case.
  Prisoner-only sides have 0%, and an unopposed fighting side has 100%.
  Casualty strength calculations remain independent of winner odds. At displayed
  win odds of 90.0% or higher, winning Kings, Queens, and Bishops instead take
  only 10% of their final casualty chance, after Routed penalties and the 100%
  cap. This applies to normal, allied, and Sally Out battles, including siege
  assaults; defeated captures and passive siege attrition remain unchanged.
- If any candidate contains a Pawn, Tower, or Horse, the battle uses the
  standard league:
  - Base stack size counts only Pawns, Towers, and Horses.
  - A larger candidate receives the proportional size bonus above, comparing
    against the strongest opposing candidate's counted stack size. This adds directly to
    the total battle bonus; casualty odds retain a 1.35 strength curve.
  - Each King adds 20% and each Queen or Bishop adds 10% to the total battle
    bonus. Casualty strength retains its previous 10%/5% royal bonuses.
- If every candidate contains only Kings, Queens, and Bishops, the battle uses
  the elite league:
  - All units count toward stack size, including Kings.
  - The proportional stack-size advantage adds to the total battle bonus;
    casualty odds retain a 1.35 curve.
  - No King, Queen, or Bishop win bonuses apply.
- A King, Queen, or Bishop does not count toward standard-league stack size.
- The survivor is placed at its intended destination.
- Collision results and ordinary moves are written to the combat log.
- Battle formation panels show win odds, each percentage bonus, and unit
  casualty/capture odds in tooltips. After the battle, routed, captured, and dead
  units are marked directly on the formations. The result panel shows
  the winner-selection roll and every casualty roll as percentages.
- Defeated lone Queens/Kings use 60%/75% base casualty weights, before the usual
  win-probability, pursuit, experience, and siege modifiers. Winners and royals
  sharing their candidate with any other unit retain their normal base weights.
- Every fleeing survivor gains one Routed stack, capped at 3. Each stack gives
  -20% battle strength and +25 percentage points casualty risk, for winners and
  losers alike. A candidate's strength penalty is the average of its units'
  penalties, subtracted from the total winner bonus and also applied to casualty strength. The casualty
  penalty is added after other modifiers and capped at 100%; Towers stay immune.
- Routed persists throughout retreat and for 6 playable rounds after re-entry:
  the return round and the next five rounds. Another retreat before expiry adds
  a stack and refreshes this cooldown after the new return. A retreat after
  expiry starts again at one stack.
- If no eligible re-entry square is available when a retreat is due, the army
  remains queued and retries after the next round resolves; routed armies are not
  lost for lack of space.
- Routed stacks and expiry rounds belong to individual units, surviving merges,
  splits, transfers, and multiplayer snapshots. Unaffected allies do not inherit
  casualty penalties. Battle cards, unit lists, and retreat tooltips show the
  penalties and cooldown. Survivor experience gains are unchanged.

### Captures and prisoners

- Defeated non-Tower casualty rolls produce captures, not deaths; routing odds
  and routed penalties are unchanged. Winner casualties still die.
- Siege defenders previously forced to die are now captured. Tower conquest
  remains automatic and Towers remain ordinary stationary defenses.
- The battle winner chooses Execute or Prisoner per captured unit before Proceed.
  Choices in multiplayer belong to that player's authenticated connection; the
  host controls manual Start Battle and Proceed or runs the automatic countdown.
  Pending choices survive reconnect.
- Prisoners preserve unit IDs, names, artwork, and original colors, with chains
  in their current captor's color. The owning stack belongs to the captor.
- Prisoners only move, unmerge, and transfer on odd rounds. Mixed stacks carrying
  prisoners also rest on even rounds, with existing ready-assault/Sally exceptions.
  They can merge into friendly Towers through gates.
- Prisoners cannot initiate attacks, count toward any combat strength, bonus,
  league, royal escort protection, or experience gain. Mixed stacks can fight
  using only their normal units. Prisoners never suffer battle/siege casualties
  or route, and all prisoners from defeated stacks are captured by the winner.
- Prisoner-only stacks have zero win odds. A single fighting player captures
  them automatically without battle/casualty rolls or experience gains.
  Opposing prisoner-only destination
  conflicts without fighting units, and prisoner-only swaps, cancel their moves.
- Recapturing original friendly units automatically restores normal service.
- The owner can execute or release prisoners from the piece popup during
  planning, including on even rounds. These actions are private queued plans,
  not immediate changes. Reset Plans cancels them; changing the selected fate
  replaces the previous decision for that unit. Multiplayer locked-in players
  must unlock before editing their decisions.
- Existing prisoner releases/executions resolve first, before movement, sieges,
  or battles, with a combat-log announcement naming each player and unit.
  The remaining stack can also move that round; movement uses its updated
  contents and type. A prisoner cannot both leave custody and unmerge/transfer.
  Odd/even movement restrictions consider the remaining planned stack.
- Multiplayer submits prisoner actions with committed plans. The host checks
  ownership, unit identity, valid fate, duplicate actions, and conflicts with
  unmerge/transfer. No immediate prisoner-action messages are accepted.
- Release returns units through 3-round re-entry to the original owner without
  routed penalties. Any retreat that cannot re-enter because no eligible square
  is available waits another round rather than being lost.
  Released units of eliminated players remain stationary.
- Prisoners and released units awaiting re-entry count as alive for royal
  protection and elimination missions; only execution or actual winner/siege
  casualties remove those units.

### Elimination and victory

- Each active player receives three randomly assigned permanent
  objectives, drawn from Expansionist, Monopolist, Richest, Powerful, Builder,
  Homewrecker, Clean dynasty, Plotter, Defendor, and Pacifist. The three
  positive objectives are always distinct. Every main objective, including
  Defendor and Pacifist, is worth +6 to +12 points.
- Every active player also always has three permanent penalties: losing any
  starting King, losing any starting Queen, and losing their initially assigned
  capital each costs 6 points. These penalties apply once and remain after a
  royal is restored or a capital is recaptured, including if recapture happens
  in the same round. In custom setups, a missing
  starting royal or capital leaves that penalty present but impossible to trigger.
- Expansionist, Richest, and Powerful require a positive, unique lead over
  active non-eliminated players in provinces, gold, and living combat units.
  Army counts include retreating units but exclude prisoners and Towers. These
  objectives are stealable: ties or losing the lead revoke their points.
- Monopolist randomly assigns two distinct resource types and requires control
  of every province containing a site of either type. Different players can
  complete objectives for different resource pairs simultaneously. It may be
  assigned even when the map has no site of one or both assigned types, in
  which case it cannot be completed. Its points are revoked if its condition
  ceases to hold.
- Builder requires personally upgrading three Castles and three resource sites.
  Progress is shown as separate Castle and resource counters and remains
  credited if the player later loses them.
- Homewrecker names an active opponent at assignment and scores while that
  opponent is a Horde with no Towers, including if they start as a Horde or
  are eliminated. It does not matter who took their Towers. Regaining a Tower
  revokes the points at round-end scoring; losing all Towers again restores
  them. It is not assigned when no opponent is active.
- Clean dynasty scores while every King and Queen the player started with is
  alive. Duplicate royals must all survive; a custom setup without either type
  can still receive the objective, but cannot complete it. Captured and
  retreating royals count as alive; execution or casualties revoke its points.
- Plotter names an active opponent whose starting King and Queen must both be
  dead or held prisoner by the objective owner. Duplicate royals of either type
  must all meet that condition; a royal held by another player does not count.
  It is unavailable when no opponent starts with both royal types. Points are
  revoked if an applicable royal is released or held by another player.
- Defendor starts completed and contributes its assigned +6 to +12 points.
  Losing any Castle the player owns, including one acquired later, to another
  player or to hunger rebellion permanently fails it. Recapturing the Castle
  does not restore the points; losing one Castle is enough even if the player
  owns others.
- Pacifist is assigned to at most one player per game, never alongside
  Homewrecker. It starts completed and contributes its assigned +6 to +12
  points. Attacking another player, including starting a siege on their Tower,
  outside a province you own permanently fails it. Fighting rebels, defending
  (including a sally), simultaneous
  collisions and swaps, and encountering enemies concealed by fog or forest
  do not fail it. A Tower remains visible even if its garrison is concealed.
- Kings and Queens in stacks, prisoner custody, or retreat queues count as alive.
- Scores are recomputed after the entire round, including siege casualties,
  retreat re-entry, and resource production. All players at the configured defeat
  threshold or below (default -24) are
  permanently eliminated together; any resulting score changes are resolved
  until stable.
- King death alone does not eliminate a player.
- Every active player receives three private missions at game start. At each
  12-round refresh, remove the last unfinished mission and prepend one, two,
  or three new missions for zero, one, or at least two completions respectively;
  completing the entire list also grants three. Newly issued missions award
  permanent points by the table's difficulty: Low +1, Medium +2, High +3.
  Previously issued missions retain their assigned rewards. Successes move to
  the private completed list. No successes incur a
  permanent -2 penalty unless no mission was available throughout the cycle.
  Refresh scoring occurs before victory and defeat checks. The completed list
  also displays currently completed permanent objectives, which remain reversible.
- The table below lists every mission type currently generated by the mission
  pool. Difficulty is a fixed category (Low / Medium / High) determining the
  mission's reward, not a dynamic calculation or a playtest statistic. It is
  based on expected effort, exposure to opponent interference, and duration or
  number of steps:
  Low generally means a straightforward one-time action, Medium involves
  tactical positioning or a moderate constraint, and High generally requires
  a risky target or a prolonged/multi-step condition. Actual difficulty varies
  with board position, opponents, and available units. “Self-imposed” means
  completion is primarily driven by your own actions or restraint; “No” means
  it materially depends on an opponent's actions or inaction.
  “Harms another player” means the objective calls for aggression or intrusion;
  “protects another player” means it directly shields their unit/property or
  forbids attacking or besieging them. Releasing a prisoner benefits its owner,
  but is not counted as a protection mission. “Available to generate when”
  describes the board/state check that adds that mission type to the player's
  random pool; an eligible mission is not guaranteed to be selected, and
  missions may repeat.
- New missions use score-weighted randomness, both at game start and at each
  refresh. Compare each eligible opponent's current total points with the
  recipient's points: hostile targets gain weight linearly from 1 at an equal
  or lower score to 5 at a lead of 10 or more points. Helpful targets use the
  reverse gap, reaching weight 5 when the beneficiary trails the recipient by
  10 or more points. Negative scores work the same way. These are relative
  selection weights, not guaranteed outcomes or absolute probability multipliers.
  Attack-player/unit, eliminate/capture-unit, eliminate/hold-royal, raid,
  capture-Tower, and enter-enemy-province missions use hostile weights.
  No-attack-player, no-siege-Tower, cancel-siege, and release-prisoner missions
  use helpful weights; siege cancellation benefits the Tower owner, and
  prisoner release benefits the original owner, not the custodian.
  Other missions remain neutral, including avoiding attacks and getting your
  own prisoner released, which do not prescribe harming another player.
  Each mission-pool entry's weight is the average of its eligible targets'
  weights; after selecting that entry, select its target using those weights.
  This applies the bias once overall, preserves the existing odds when scores
  are equal, and does not inflate a mission type's odds merely because it has
  more eligible targets. Units, Towers, sites, and provinces use their relevant
  owner's score; equally weighted targets retain their existing relative odds.
  Opponent-filtered pools still exclude inactive/eliminated players; siege
  cancellations benefiting any non-opponent, including rebels, have neutral
  weight. Only newly issued missions use the latest score snapshot, after
  cycle scoring and elimination checks at refresh.
- Defensive missions also use a single snapshot of opponents' active,
  carried-over missions after completed missions and the last unfinished
  mission have been removed. Failed missions, eliminated or inactive players,
  and missions generated during the current refresh do not count. At game
  start the snapshot is empty, so these defenses cannot yet be issued.
  The qualifying hostile missions are attack-player/unit, eliminate/capture
  unit, eliminate/hold royal, raid, capture-Tower, and enter-enemy-province.
  Avoid-attacks can name only an opponent whose qualifying mission targets the
  recipient. Protect-unit, avoid-capture, avoid-elimination, protect-resource,
  protect-Tower, and keep-enemies-out require a relevant threat. An attack-player
  mission threatens all of that player's assets and provinces; a targeted
  unit, Tower, site, or province also threatens assets in its current province.
  A unit or Tower targeted directly remains a match even outside an owned
  province; keeping enemies out requires a threatened owned province.
  Each eligible defensive type has weight 2, regardless of how many threats
  match; its qualifying targets are chosen uniformly. Prisoner-release and
  voluntary-restraint missions retain their existing eligibility. Threats are
  checked only when missions are issued, not continuously; existing missions,
  rewards, durations, and refresh counts do not change.

| Mission | Scope | Difficulty | Self-imposed? | Harms another player? | Protects another player? | Resource-related? | Required condition | Available to generate when |
|---|---|---|---|---|---|---|---|---|
| Attack a player | Player | Medium | No | Yes | No | No | Start a battle against any unit belonging to the named opponent. | At least one active, non-eliminated opponent exists. |
| Avoid attacks by a player | Player | Medium | No | No | No | No | The named opponent must not attack you before the mission is removed. | An active opponent has a carried-over hostile mission targeting you. |
| Do not attack a player | Player | Low | Yes | No | Yes | No | Do not attack the named opponent for the full 12-round cycle. | At least one active, non-eliminated opponent exists. |
| Attack a named unit | Unit | Medium | No | Yes | No | No | Start a battle against the named enemy unit. | At least one opponent-owned, non-prisoner board unit exists. |
| Eliminate a named unit | Unit | High | No | Yes | No | No | The named enemy unit must appear in the dead-piece record. | At least one opponent-owned, non-prisoner board unit exists. |
| Capture a named unit | Unit | High | No | Yes | No | No | Capture the named enemy unit; continued custody is not required. | At least one opponent-owned, non-prisoner board unit exists. |
| Protect a named unit | Unit | Medium | No | No | No | No | Keep the named own unit from being attacked until the 12-round cycle ends. | You have a threatened non-Tower, non-prisoner unit on the board. |
| Avoid capture | Unit | High | No | No | No | No | Keep the named own unit uncaptured and alive through the cycle. | You have a threatened non-Tower, non-prisoner unit on the board. |
| Avoid elimination | Unit | Medium | No | No | No | No | Keep the named own unit alive through the cycle. | You have a threatened non-Tower, non-prisoner unit on the board. |
| Stay still | Unit | Medium | Yes | No | No | No | Do not move the named unit for 6 consecutive rounds. | You have at least one non-Tower, non-prisoner unit on the board. |
| Hold a nearby square | Unit / position | Medium | Yes | No | No | No | Move the named unit to a selected passable square within two squares of its starting point and hold it for 4 consecutive rounds. | You have a non-Tower, non-prisoner unit on the board, and at least one passable square is 1–2 squares away from it (including diagonals). |
| Eliminate an enemy King or Queen | Prisoner / royal | High | No | Yes | No | No | Eliminate the named enemy royal unit. | An active opponent has a living King or Queen, including one in custody or retreat. |
| Hold an enemy royal prisoner | Prisoner / royal | High | No | Yes | No | No | Keep the named enemy King or Queen captive for 8 consecutive completed rounds; the capture round does not count. | An active opponent has a living King or Queen, including one in custody or retreat. |
| Release an enemy prisoner | Prisoner | Low | Yes | No | No | No | Explicitly release the named enemy unit you hold; this benefits its owner. | You hold a living prisoner originally belonging to an active opponent. |
| Get your prisoner released | Prisoner | Medium | No | No | No | No | Have the named unit originally belonging to you leave captivity and return to your control. | An active opponent holds a living unit originally belonging to you. |
| Raid a resource site on four turns | Resource site | High | Yes | Yes | No | Yes | Occupy the named enemy resource site with a Pawn or Horse on 4 non-consecutive round-ends. | An active opponent owns at least one resource site. |
| Protect a resource site | Resource site | High | No | No | No | Yes | Keep the named site owned and unraided through the 12-round cycle. | You own a threatened resource site. |
| Protect your Tower | Tower / siege | Medium | No | No | No | No | Retain the named Tower through the 12-round cycle. | You own a threatened non-prisoner Tower on the board. |
| Capture an enemy Tower | Tower / siege | High | No | Yes | No | No | Take ownership of the named enemy Tower. | An active opponent owns at least one non-prisoner Tower on the board. |
| Do not besiege an enemy Tower | Tower / siege | Low | Yes | No | Yes | No | Do not start a siege against the named enemy Tower for 12 rounds. | An active opponent owns a non-prisoner Tower that you are not already besieging. |
| Cancel your siege | Tower / siege | Medium | Yes | No | Yes | No | Withdraw your last attacker from the named siege. | You are currently listed as an attacker in at least one siege. |
| Hold a Queen or King in your Tower | Tower / siege | Medium | Yes | No | No | No | Keep at least one Queen or King in a named Tower for 6 consecutive rounds. | You own a non-prisoner Tower and at least one non-Tower, non-prisoner Queen or King on the board. |
| Hold a Pawn or Horse in your Tower | Tower / siege | Medium | Yes | No | No | No | Keep at least one Pawn or Horse in a named Tower for 6 consecutive rounds. | You own a non-prisoner Tower and at least one non-Tower, non-prisoner Pawn or Horse on the board. |
| Fallback to your provinces | Province / territory | Medium | Yes | No | No | No | Move selected units, or all your mobile combat units, into provinces you own; retreating units prevent the all-units version. | You have at least one non-Tower, non-prisoner unit on the board. |
| Hold a province | Province / territory | Medium | Yes | No | No | No | Keep the named unit in the selected province for 4–8 consecutive rounds. | You have at least one non-Tower, non-prisoner unit on the board and at least one province other than the unit's current province. |
| Return a unit to your province | Province / territory | Low | Yes | No | No | No | Move the named unit to a different province you own. | You have a non-Tower, non-prisoner unit on the board and own a province other than the unit's current province. |
| Enter an enemy province | Province / territory | Medium | Yes | Yes | No | No | Move the named unit into a province currently owned by an opponent. | You have a non-Tower, non-prisoner unit on the board and an active opponent owns a province. |
| Keep enemies out | Province / territory | High | No | No | No | No | Keep active opponents’ non-prisoner combat units out of your provinces for 12 consecutive rounds. | You own a threatened province, and no unit in an active opponent-owned board piece is currently in one of your provinces; the availability check does not exclude prisoners. |

- Missions include attacking a player or named unit; killing or capturing a
  named enemy unit; eliminating a named enemy King or Queen; and holding a
  named enemy royal prisoner for eight consecutive full rounds. The capture
  round does not count; losing custody resets the streak. A capture mission
  succeeds when the named unit is kept as a prisoner by the mission owner;
  a kill mission requires it to appear in the dead-piece record.
- Missions can require keeping a named own unit alive or uncaptured, releasing
  a named enemy prisoner you hold, or getting your named captive released by
  any means. A release mission succeeds when you explicitly release the captive;
  execution or death fails release/rescue missions. A confirmed enemy capture
  fails the keep-uncaptured mission. No-attack-player missions fail on an attack
  against their named player and require 12 completed rounds without a breach.
- Missions can require capturing a named enemy Tower, keeping it from siege for
  12 rounds, or cancelling your siege of that Tower. A no-siege mission cannot
  be assigned against a Tower already under siege by the mission owner.
  Cancelling a siege succeeds only when the player's last besieger withdraws;
  simultaneous Sally Out combat still resolves normally.
- Resource missions can require raiding a named enemy site on four
  non-consecutive round-ends, or protecting an owned site for the full
  12-round cycle. Each occupied round-end counts toward the raid mission even
  when the resource production roll fails. Named units can be sent into an owned province or another
  player's province;
  fallback requires selected units or all owned mobile combat units in owned
  provinces, and retreating units prevent the all-unit fallback.
- Other unit missions require holding a named unit in a province for 4–8
  consecutive rounds, moving it to a selected square no more than two squares
  from its starting position and holding it there for four rounds, keeping a
  a Queen or King, or a Pawn or Horse, in one of your Towers for six
  consecutive rounds, or not moving a named unit for six rounds.
  Consecutive-round streaks reset when the condition is interrupted.
- A territory mission requires keeping other players' combat pieces out of
  your owned provinces for 12 consecutive rounds. Prisoners do not count as
  invading pieces; an enemy present at round end fails the mission.
- Protection missions for a named unit, resource site, King, or Tower succeed
  if their condition remains intact through the last round of the 12-round
  batch. Their points are awarded at refresh; failed missions do not award
  points. The cycle penalty remains -2 if no mission succeeds when missions
  were available.
- Battle and siege events satisfy attack missions and fail corresponding
  protection missions; unopposed prisoner captures do not count as battles.
- Mission magnifiers highlight targets without changing fog. Moving unit,
  resource, and castle locations follow current board positions; province
  missions also highlight the target unit and relevant province. Player-only
  missions point to the current capital. Highlights disappear on board redraw.
- Eliminated players are skipped during future planning.
- Remaining pieces owned by eliminated players are gray and stationary, but may
  still be attacked and included in collision battles.
- The multiplayer host chooses separate positive integer victory
  and negative integer defeat thresholds, defaulting to 24 and -24. These apply
  to every player for the entire match and are synchronized to online clients.
- The game enters `GAME_OVER` when a non-eliminated player reaches the victory
  threshold. Simultaneous winners share victory; a lone survivor must still reach it.
- If no active player remains, the UI shows a draw.
- The game-over modal lets the multiplayer host start another match in the room.

### Main menu and online multiplayer

- The page opens on a main menu offering online **Multiplayer** only.
- Multiplayer uses Supabase with the host-as-authority model. The room
  creator's browser runs all rules, dice, and resolution; other browsers plan
  their own colour and mirror the host's board, combat log, and battle window.
  The app is static and can be hosted on GitHub Pages.
- Lobby: the creator gets a 5-character room code and picks 2-4 players and the
  unit-progression mode. Joiners take the first free colour (creator is Red).
  The creator can start only when every chosen slot is filled and connected.
  Custom placement is not available in multiplayer; corners are random.
- Planning is simultaneous and private. Each player sees only their own plan and
  arrows; other players only see a "Locked in" status. A player can unlock a
  locked plan until the last non-eliminated player locks in, at which point the
  round resolves immediately in the usual order (move, merge, battles).
- Only the room creator can press Start Battle and Proceed in manual mode; the
  host runs automatic battle countdowns when enabled. The battle winner can
  decide captured units' fates from their own battle window.
- **Leave Siege** is a planned multiplayer action.
  It replaces any other plan for that catapult, so the besieging
  stack does nothing else that round, and is applied during the movement phase.
  A traced route may continue from its existing square on later rounds.
  If the defender plans **Sally Out** the same round, the sally battle still
  happens against the cancelling catapult.
- Resource purchases, including paid armour upgrades, are validated and
  applied by the host; clients send purchase requests during eligible planning.
- Eliminated players stay in the room as spectators and are not waited on.
- A disconnected player keeps their colour and can rejoin with the same room
  code from the same browser tab session; the round waits for them. The creator
  can use **Skip Disconnected Players** to give them an empty plan.
- If the creator closes the room, the match is lost. Only the creator can
  restart (returns everyone to the lobby); others can only leave.
- The host validates submitted plans (squares, ownership, adjacency) and
  rebuilds stack contents from the authoritative board.

## Corner Cases and Required Invariants

The feature agent must check these cases before implementing any new feature.
If the intended behavior is not already defined here, it must stop and ask for
clarification rather than guessing.

### Setup and player selection

- Fewer than two players selected must be rejected.
- Exactly two or three players must work without waiting for unselected players.
- A player selected after a previous game must receive a fresh random setup.
- An unselected player's corner must remain empty.
- The first active turn must be the lowest-numbered selected player.
- Every selected player's generated piece coordinates must be unique.
- Random generation must create one castle stack per selected player containing
  the chosen roster: 7 units for the default army or 11 for the full army. Each
  selected player has one Queen castle and one King castle as specified above.
- Every generated unit must have exactly one stable name, and names must be
  unique within each player and piece type.
- Custom setup must allow any army composition, including empty armies, duplicate Kings,
  rebels, and adjacent Towers, while preserving stable unit names.
- Custom setup must allow same-player stacks, reject cross-player overlap, and
  allow placements outside the default corner zones.
- Custom setup Reset must clear piece placements without changing the map. Confirm Placement
  must preserve edited terrain and resource sites/probabilities without requiring objective units.
- Restarting during a prior game must not retain old plans, stacks, overlays,
  eliminations, or log entries.

### Turn transitions

- A player may lock in with no moves.
- Eliminated players must be skipped when advancing.
- The final active player must resolve immediately rather than waiting for an
  eliminated player.
- The planning overlay must not allow clicks through to the board.
- Resetting a plan must not clear other players' plans.
- A player must not edit plans while the game is transitioning, resolving, or
  over.
- After resolution, the next planning turn must begin with a still-active player.

### Movement boundaries and occupancy

- A piece on every board edge and corner must expose only in-bounds neighbors.
- Towers must remain immovable through every UI path, including stacks,
  unmerge, transfer, and replacement of plans.
- A stack whose displayed type is Tower must not accidentally become movable.
- A friendly destination may be empty, occupied, already planned from, or a
  stationary target; each case must preserve the documented merge behavior.
- An enemy destination may be stationary, moving away, part of a swap, or also
  targeted by another move.
- Two plans must not silently reference a piece that no longer exists.
- A stale selection must be cleared if the selected source changes or disappears.
- Clicking or tapping a valid destination queues the selected action.
  Right-click and long press only open unit lists, never queue actions.
- A single-piece list must behave like a stack list: if no individual unit is
  selected, the whole piece remains selected.

### Planning conflicts

- Replanning one piece must remove only that piece's previous ordinary plan.
- Explicit merge commitments must remain locked until the plan is reset or
  resolved.
- A piece must not be used simultaneously in an ordinary move and an unmerge.
- A held index must be interpreted against the source stack consistently when
  multiple held units are unmerged in one turn.
- Multiple unmerge plans from one stack must not remove the wrong held units.
- Transferring a held unit into a friendly target must not duplicate it.
- Canceling a merge or transfer must leave the board and plans unchanged.
- Resetting a plan must clear pending merge/transfer UI state.

### Resolution and collisions

- A no-op move must not create an unintended collision or duplicate a piece.
- Two friendly moves to one destination must merge all candidates exactly once.
- An explicit merge and an automatic same-square merge must not double-count a
  candidate.
- In a mixed friendly/enemy target collision, all same-player candidates must
  merge before opposing stacks battle.
- A two-way interception must resolve before any merge or battle at either
  planned destination.
- An interception winner must be included in any later merge or battle at its
  planned destination, while the loser must not remain on the board.
- An enemy move into a stationary Tower must create a collision.
- A swap must be recognized only for opposing players; same-player swaps should
  not become battles.
- A move participating in a merge must not also participate in an enemy battle.
- A destination with multiple enemy movers and a stationary occupant must include
  all valid candidates exactly once.
- A source that was vacated by another move must not be incorrectly treated as
  stationary.
- Sequential collision groups must not overwrite results from earlier groups.
- If all candidates fight, exactly one candidate must survive when the group has
  at least one candidate.
- A survivor must retain its full `contents`, player, and identity.
- Weighted probabilities must remain valid when candidates have one unit,
  unequal stack sizes, or equal stack sizes.
- Random resolution must not produce an undefined survivor.
- The collision overlay remains active until Start Battle and Proceed are
  pressed, or the corresponding automatic countdowns expire. Capture choices
  must be completed before the result countdown begins.
- Every candidate in a collision group must participate in the fight, including
  collisions involving an unselected or already eliminated player only if such
  a candidate can actually exist.

### Stacks and King state

- A King can be moved, merged, unmerged, transferred, or survive a battle without
  losing King presence.
- A King inside a stack, prisoner custody, or retreat queue remains alive for
  royal-elimination missions.
- A player must be eliminated only after the complete resolution phase.
- Removing the last non-King unit from a stack must not eliminate its player.
- Losing the King must not eliminate the player unless the end-of-round score
  reaches the configured defeat threshold.
- A stack with no contents must never remain on the board.
- Eliminating a player must immediately gray all of that player's remaining
  pieces and prevent all movement, unmerge, and transfer interactions for them.
- The displayed type after unmerge must recalculate from the remaining contents.
- Merging stacks must preserve every underlying unit and the correct player.

### UI and lifecycle

- Modal overlays must not retain stale text, choices, or buttons between groups.
- Rules, privacy, merge, collision, and game-over modals must not overlap in a
  way that makes the game inaccessible.
- Right-click tooltip positioning must remain usable near board edges.
- A rapid restart or repeated confirmation must not start duplicate resolutions.
- Browser reload is not expected to restore an in-progress game.
- Randomness is intentionally non-deterministic; reproducible replays are not
  currently supported.
- The game has no dedicated game server, permanent accounts, or AI opponents.
  Multiplayer uses anonymous Supabase sessions and a database relay, while
  gameplay remains authoritative in the host browser.
- Multiplayer: a locked-in plan cannot be edited; unlock first. A reload of a
  client restores its locked plan and saved routes from the host. Timed drafts
  and current plans attached to saved routes also restore. An untimed unlocked
  plan without saved routes retains its existing non-restoration behavior.
- Multiplayer: a client that unlocks just as the last player locks in loses the
  race; the host ignores unlock once resolution has begun.
- Leave Siege against a Sally Out in the same round fights the
  catapult; if the catapult is destroyed earlier in the same round, no sally
  battle occurs.

## Feature-Change Protocol

Before implementing a requested feature, the feature agent must:

1. Read this document and inspect the affected code paths.
2. Enumerate normal behavior and all new interaction, state, resolution, and
   lifecycle corner cases introduced by the feature.
3. Report any corner case or requirement not defined here.
4. Ask the user for the missing decision/input and stop implementation until the
   answer is provided.
5. Implement only after the behavior is sufficiently specified.
6. Validate the implementation and report what was checked.
7. Ask whether this document should be updated with the feature and its new
   corner cases. The documentation update requires user approval.

No feature agent may silently choose behavior for an undocumented rule that can
change gameplay, player interaction, state transitions, or victory outcomes.
