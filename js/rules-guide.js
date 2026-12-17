(() => {
    const guide = {
        en: {
            title: '📖 How to play',
            subtitle: 'Quick start and complete rules for every game feature.',
            basic: 'Quick guide',
            detailed: 'Detailed rules',
            close: 'Got it',
            chaptersLabel: 'Rules chapters',
            page: (number, total) => `Chapter ${number} of ${total}`,
            chapters: [
                {
                    title: '1. The goal',
                    art: 'board',
                    basic: [
                        'Choose 2–16 players, subject to the starting-province limit. Each player commands a color. Gentleman\'s Agreement is the default and lets players choose provinces before play; Random assigns distinct provinces anywhere.',
                        'Plan in secret. When everyone is ready, all moves resolve together.',
                        'Your starting castle is your capital. If it is captured, you get another random tower you own; with no towers, you are marked as a Horde.',
                        'Complete objectives to score. By default, reach 24 points to win; a score of −24 eliminates you. The game setup can change both thresholds.'
                    ],
                    detailed: [
                        'Choose 2–16 players and a 12×12 (144-territory, default), 16×16, 20×20, 24×24, 28×28, 32×32, or 36×36 map. Corner Position supports up to four players: P1 starts top-left, P2 top-right, P3 bottom-right, and P4 bottom-left. Colors are randomly assigned from the 16-color palette; each human can change their own color in the lobby before starting. Other human colors are unavailable; choosing a bot color randomly reassigns that bot. Rebels stay gray.',
                        'Choose the default starting army or the expanded current army. Both contain a King, Queen, Tower, one Horse, one Bishop, and one each of a Sword Pawn, Spear Pawn, and Bow-and-arrow Pawn; the expanded army has two Horses and two Bishops. Weapon badges distinguish the three starting Pawns; weaponed Pawns keep normal Pawn movement and gain the battle matchups described below. Each selected player starts with one Tower castle holding that roster. Every other province has a stationary rebel Tower with a Pawn inside and one rebel Pawn outside, on its resource square if it has one or on a random square otherwise; rebels do not take turns.',
                        'The land board is divided into 16 provinces. A province belongs to a player when all Towers in it belong to that player; its tint changes with castle ownership. Empty, rebel, or contested provinces are neutral. Defeated non-Tower rebels are eliminated rather than recruited; surviving Sally Out defenders return to their Tower.',
                        'Sea is on by default for new games, outside the unchanged land board. Island surrounds all four sides; Peninsula covers north and east. Exactly two layers of larger sea territories are navigable. Sea has no ownership, provinces, Towers, or resources. Saved/custom maps retain their Sea settings; old maps without metadata keep Sea off. Direct sandbox placement on sea is visibly disallowed.',
                        'Owned provinces start with six food steps and lose one after production on rounds 4, 8, 12, and so on. Click a Tower’s food meter during your unlocked planning turn to spend 1 Food for one step. A warning appears at two or fewer. At zero, the Towers become rebel-owned, occupants retreat, prisoners are released, and a rebel Pawn appears on a random empty passable square or inside a Tower if none is available. Stored Tower resources remain there. Newly acquired provinces start full.',
                        'Your starting castle is your capital; custom setups randomly choose a starting capital from your Towers. A captured capital is replaced by a random Tower you still own. If you have no Towers, your card shows 🐪 Horde; gaining a Tower later gives you a new capital. A star marks the capital on the board. Horde status also affects the Homewrecker objective. Capital choices are random each game rather than determined by the map seed.',
                        'Choose 8 resources (rebel provinces minus four), 12 resources (all rebel provinces), or 16 resources (default: one in every province). With 12 rebel provinces, the 8-resource list is 1 Horse, 2 Food, 2 Wood, 1 Metal, 1 Gold, and 1 Stone; the 12-resource list is 2 Horse, 3 Food, 3 Wood, 2 Metal, 1 Gold, and 1 Stone. The 16-resource list is 3 Horse, 4 Food, 4 Wood, 3 Metal, 1 Gold, and 1 Stone. Stone replaces one Food site. Other rebel counts scale the proportions for the 8- and 12-resource modes; custom maps use their existing rebel provinces in those modes.',
                        'By default three resource sites have a 100% production chance, five have 50%, and the rest have 20%; sites are assigned randomly using the map seed. Another option gives each site a random 5%–95% chance. Optional resource balance makes the chances in each populated 2×2 corner quadrant total 25%, with a minimum of 5% each. You can allow empty quadrants or require at least one resource in each; the latter needs enough eligible provinces. There are no shared production-number rolls. Choose resource production every turn (default), every 2 turns on even-numbered turns, or every 4 turns. At each selected interval, each eligible resource site rolls independently to give its current owner one resource (two if upgraded) unless raided; every resource can succeed or fail. Without raiders, rebel, empty, contested, inactive, and eliminated provinces produce nothing. Ordinary production is stored on the nearest Tower in that province by graph distance; ties go to the first Tower in game order. Resource icons avoid mountains and remain visible through fog. Chances persist through conquest. Resources stay with their Tower when it is captured; player totals combine resources on owned Towers and on the King or Queen holding raid spoils. Stockpiles start at zero, accumulate without a cap, and are shown to other players by default. Each 8/12/16-resource map includes one Stone site, replacing one Food site.',
                        'Raid by occupying a resource square with a stack containing a non-prisoner Pawn or Horse. At production time, an active, non-eliminated raider receives the resource instead of the province owner; mixed stacks qualify, but prisoners alone do not. Raids go to the raider’s capital Tower; a player with no Tower stores raids on the first King in game order, or the first Queen if no King exists. Allies of the owner never raid or block production. Raiders can also collect from rebel, empty, contested, inactive, or eliminated-player provinces, but rebels cannot raid. If several eligible raiding players share a site, each successful check gives the site’s output to a randomly chosen raider. Each custom site is checked separately. Raiding changes neither ownership nor production chances, stops when no eligible raider remains, and never steals existing stockpiles. Resources on a captured King or Queen go to the capturer’s capital Tower, or their King then Queen if they have no Tower; resources held by a King or Queen killed in battle go to the winning player or players. Shared spoils are split evenly, with leftover resources awarded by larger winning army first and then player order. Combat resolves before production, and fog or forest concealment does not prevent raiding.',
                        'Allow resources in player capitals optionally adds player-owned provinces to the random placement pool without increasing the resource count or guaranteeing capitals a resource. It is always enabled for 16 resources and works with quadrant balancing. In custom maps, empty and contested provinces remain ineligible for 8/12 resources, and the resource count still uses exclusively rebel-owned provinces.',
                        'Each player has a private checklist of randomly chosen objectives. For standard generated setups, a seed recreates starting positions, Tower gates, initial levels, terrain, and resource positions. Generated resources are placed on random non-mountain squares within their provinces. Sandbox saves also preserve manually edited terrain, resources, and unit placement. A seed alone cannot recreate manual edits. Objectives and combat rolls remain random.',
                        'Scores are checked after the whole round, including siege casualties and retreat re-entry. Players at the defeat threshold or below are eliminated together. Reach the victory threshold to win. The defaults are −24 and 24. Ties share victory; if everyone is eliminated, the game is a draw.',
                        'A dead King does not by itself eliminate a player, and being the last player alive is not an automatic win.'
                    ]
                },
                {
                    title: '2. Plan a turn',
                    art: 'plans',
                    basic: [
                        'On your turn, select any number of your pieces and queue their moves.',
                        'Click or tap one of your pieces, then an adjacent square, to choose where it goes.',
                        'After moving or splitting, keep choosing destinations to trace a route for later rounds. Click the routed piece to cancel it.',
                        'Your moves stay hidden from opponents until everyone commits their plans.',
                        'Use Reset Plans to clear your queued actions; Commit Plans to lock them in.'
                    ],
                    detailed: [
                        'You may move zero, one, or multiple surviving pieces in a round. Each player plans on their own device.',
                        'Plans are hidden from other players. In Multiplayer, the host can inspect submitted plans; guests see only their own. A player can unlock a committed plan until resolution begins. The host resolves the round once everyone commits and all alliance and exchange requests are answered.',
                        'The planning timer defaults to 40 seconds and can be disabled or changed to a duration in seconds or minutes before the game. Every player gets the same limit each round. At zero, queued plans commit automatically, even if empty. The host sets one shared deadline and receives private drafts; expiry commits the latest received drafts, including disconnected players, and declines unanswered alliance and exchange requests. Unlocking is allowed only before expiry. Rejoining does not reset the timer. In multiplayer, every active human player gets Start Battle and Proceed buttons; all connected humans must press the current button to skip its automatic battle countdown, or all must press when automatic battle timers are off.',
                        'Everyone starts at war. Player cards show public wars (crossed swords) and alliances (gray handshake) using colored player balls, separated by | when wars are present. The handshake remains visible even with no allies. The button next to another player’s name opens Declare War and Request Allegiance; the current relationship is grayed out and unselectable. Each pair can take only one diplomacy action per round, even if a request is declined. Reset Plans and unlocking do not undo diplomacy. Incoming requests highlight and gently pulse the sender’s card (static with reduced motion); accept or decline them in the alliance requests panel beside the resource requests below the round clock, even while committed. Unanswered requests block resolution. Skipping a disconnected player declines requests involving them.',
                        'Accepting an alliance immediately releases both players’ prisoners belonging to the other, including captives in retreating armies. They return through the usual released-prisoner retreat after three rounds, without routed penalties. Queued actions involving released prisoners are cancelled, even if committed; other prisoners stay held.',
                        'The ⇄ Exchange resources icon is to the left of another player’s diplomacy button. Trade any combination of resources with any active player, including enemies. Enter whole-number amounts to give and request; either side may be zero, but not both. Both players must hold the full outgoing amounts when an individual proposal is sent and accepted; resources are not reserved, and incoming resources cannot finance outgoing amounts. Acceptance transfers both sides immediately or nothing, with receipts stored on the capital Castle or King then Queen. Recipients accept or decline like alliance requests, including while committed. Senders must unlock to propose or cancel. One individual exchange may be pending per pair; these block resolution. The ⇄ button beside the shop broadcasts an independent offer to all other active players. One broadcast per sender may be pending; the sender must hold the offered resources when proposing, and recipients are checked when accepting. The first valid acceptance wins; each decline affects only that recipient. Broadcasts are optional and expire at resolution. Reopen the broadcast button to cancel. Pending requests survive reconnects and expire with the planning timer. Reset Plans never undoes exchanges; new games clear proposals. Terms are private to participants and the host.',
                        'Allies share ordinary squares peacefully as separate, smaller overlapping armies. Select the square to control only your own stack. Only same-owner units merge or transfer; allied Tower squares cannot be entered. Direct allies share vision and see allied forest troops, but enemies in forests remain concealed. Sight does not chain through an ally of an ally. Resources, objectives, and victory remain individual.',
                        'Allies combine against common enemies while keeping their own survivors and experience. A player allied with both sides stays neutral; remaining hostile pairs fight afterward. Former allies still sharing a square fight during resolution unless they move apart. Prisoner-only stacks do not fight each other.',
                        'After a joint victory, allies unanimously choose who gets a captured castle and separately who handles prisoners. Each player votes on their own device. If votes disagree, re-decide or Declare War: this overrides the round lock and immediately resumes fighting for the spoils. The agreed custodian uses normal prisoner controls. Non-owners of the castle remain on their original siege squares and fight immediately if an enemy has taken that square. Resolution waits for the decisions, including reconnects.',
                        'Existing prisoner release and execution decisions resolve first. Then pieces leave their starting squares, opposing swaps resolve, friendly arrivals merge, and remaining enemy stacks fight.',
                        'Moves into the same square, crossing enemy moves, and moving onto a stationary enemy can all cause a battle. Friendly paths do not intercept each other.',
                        'Use the colored arrows to review planned moves: green for movement, merges, and transfers, and red for likely battles. Reset Plans clears only your own plans; Commit Plans locks them.',
                        'After a move, unmerge, castle exit, or Leave Siege, choose further adjacent destinations to trace future rounds. Green route arrows include zzz markers for Pawn/prisoner rest turns; only the next due action queues each round. You may finish with an attack, merge, castle entry, or siege. Routes use current sight, ignoring concealed enemies and future scouting. A blocked step and its dependent suffix turn yellow and are removed on commitment, keeping any valid prefix. Left-click the routed piece to cancel its route and automatic order; Reset Plans clears all your routes. Any battle or stack-composition change cancels that stack’s route. Online routes are private and restored on reconnect.',
                        'The battle window pauses resolution: press Start Battle to roll, then Proceed after reviewing the result. Alternatively, enable automatic battles in setup for a six-second countdown before the battle and another after the result, once capture choices are complete. Expand Rolls or tap ⓘ for dice and rules; hover or tap unit and stat details for odds, casualty chances, and bonuses. The combat log can be hidden or shown without clearing it.'
                    ]
                },
                {
                    title: '3. Movement & stacks',
                    art: 'movement',
                    basic: [
                        'Most pieces move to one neighboring Voronoi territory sharing an edge.',
                        'Pawns normally move or act only on odd-numbered rounds: 1, 3, 5, and so on.',
                        'Towers do not move. Use the marked gate to enter or leave them.'
                    ],
                    detailed: [
                        'Pawn, Horse (Knight), Bishop, Queen, and King move across one shared territory edge along the Delaunay graph. Touching only at a corner does not permit movement. Mountains cannot be entered.',
                        'Pawns cannot initiate ordinary movement, attacks, merging, unmerging, or transfers on even rounds. A stack containing a Pawn cannot move as a whole on even rounds, but its non-Pawn units may be separated, moved, or transferred. Non-Pawns may join the stack.',
                        'A paid siege deployment, ready siege assault, and Sally Out can happen on even rounds. Starting a new siege costs 1 Food + 1 Wood.',
                        'Towers (Rooks) and stacks led by a Tower are stationary. Each Tower has one randomly chosen neighboring gate territory in its province, marked by an arrow. Merges, transfers, splitting units out, and sieges must use that gate. Sandbox placement has no spacing restriction.'
                    ]
                },
                {
                    title: '4. Join forces',
                    art: 'merge',
                    basic: [
                        'Move onto a friendly piece to merge, or choose two friendly pieces moving to the same square and they merge automatically.',
                        'A stack moves together as one piece, or you can select several units inside it to split off as a group.',
                        'Friendly pieces never fight each other.'
                    ],
                    detailed: [
                        'Moving onto a friendly piece asks whether to merge or cancel. An accepted merge commits the involved pieces for the round. Friendly pieces planned to the same square merge automatically.',
                        'Same-player pieces arriving together form one stack before combat. The resulting piece type is chosen by priority: Tower, Pawn, Horse, Bishop, King, then Queen.',
                        'Select a piece to plan for its whole stack. Right-click or long-press to open its unit list; toggle one or more movable units, press Choose destination, then choose an adjacent square to move or attack as one group. A friendly transfer requires one confirmation. Clicking outside or pressing Escape closes the list without issuing an order.',
                        'Towers can only receive or release units through their marked gate. Pawns and prisoners follow the odd-round restriction.'
                    ]
                },
                {
                    title: '5. Battles & retreats',
                    art: 'battle',
                    basic: [
                        'When enemies meet, the game compares their strength and rolls for the outcome.',
                        'The winner may lose units. Defeated units can be captured, while other survivors retreat.',
                        'Retreating units return after three rounds, but become Routed and fight less effectively.'
                    ],
                    detailed: [
                        'Battles can start when enemies target the same square, cross paths, or one moves onto a stationary enemy. Friendly arrivals combine before opponents fight.',
                        'Counted units provide strength. A larger counted army gains a size bonus of 1 minus the smaller opposing army divided by the larger army, minus 25%, with this proportional part clamped at zero, plus 5% for every extra counted unit; for example, 3 vs 4 gives +5%, 1 vs 2 gives +30%, 2 vs 4 gives +35%, 1 vs 3 gives about +52%, and 1 vs 4 gives +65%. A counted army facing only opponents with zero counted units gets +100% and guaranteed victory. King, Queen/Bishop win bonuses, experience, armour, terrain, stationary Tower defence, and weapon matchups can also change the odds. Every attacking unit/defending unit pair that matches a counter adds its bonus independently, so 2 Horses against 2 Sword Pawns add +10% four times (+40%). Hard counters give +20% per pair: Lancers (Spear Pawns) over Cavalry (Horses), Cavalry over Archers, and Sword Pawns over Lancers. Soft counters give +10% per pair: Cavalry over Sword Pawns, and Archers over Lancers and Sword Pawns. Other units in the battle do not reduce these bonuses. Unarmed Pawns have no matchup bonus. Matchup bonuses add to the favored side’s win odds; river battles remain even. Bonuses affecting win odds can also trigger elite winner protection.',
                        'If any fighting candidate has a Pawn, Tower, or Horse, only those types count toward standard-league stack size. Size advantage is max(0, max(0, 1 − (smaller/larger) − 25%) + ((larger − smaller) × 5%)); opponents with zero counted units give the larger army +100% and guarantee its victory. Each King adds 20% win strength and each Queen or Bishop adds 10%. The increase from the previous 10%/5% bonuses applies only to winner selection; casualty odds retain the previous bonuses. If every candidate contains only Kings, Queens, and Bishops, all units count toward stack size and those bonuses do not apply.',
                        'Experience and armour each add 5% strength and reduce that unit’s casualty risk by 5% per level (maximum level 3). A stationary Tower with a combat garrison counts fully for stack size but contributes 0.5 base strength; it multiplies battle weight by 1.2, or 2.2/3.2 for an upgraded Castle. Casualty odds use a 1.35 strength curve. A lone losing Queen or King has a 60% or 75% base casualty risk before modifiers; winners get 50% casualty protection. At displayed win odds of 90.0% or higher, a winning King, Queen, or Bishop has 90% lower final casualty risk, including Routed penalties; defeated capture odds are unchanged.',
                        'Surviving combat units gain one experience level after each battle, up to level 3. Defeated player casualties are captured and the winner chooses Prisoner or Execute. Defeated non-Tower rebels are eliminated, not recruited; surviving Sally Out defenders return to their Tower. Winner casualties die. Other defeated survivors retreat for three rounds. Each retreat adds Routed (up to three): −20% strength and +25 percentage points casualty risk per stack. Routed lasts through the re-entry round and the next five rounds. Merging or splitting does not clear it.'
                    ]
                },
                {
                    title: '6. Prisoners',
                    art: 'prisoners',
                    basic: [
                        'Captured units become prisoners unless their captor chooses to execute them.',
                        'Prisoners cannot fight. You can move them with your forces or release them.',
                        'A released unit returns to its original player after a three-round re-entry.'
                    ],
                    detailed: [
                        'Prisoners keep their original color and artwork and show chains in their captor’s color. They belong to the captor, cannot attack, and provide no combat bonuses.',
                        'Prisoners may move, split, or transfer only on odd rounds, and can merge into friendly stacks or a Tower through its gate. Prisoner-only stacks always lose when attacked; their units are captured, never killed or routed by battle. In a mixed stack, prisoners take no casualties and follow the winner’s custody.',
                        'Right-click or long-press a prisoner-containing piece to open its unit list. Queue Execute or Release for an existing prisoner; Reset Plans cancels that choice. Decisions happen before movement, so the remaining stack may still move.',
                        'Released units return to their original player through three-round re-entry without Routed penalties. They wait if no square is free; released units of eliminated players stay still. Prisoners count as alive for objectives until executed. Recapturing your own units returns them to normal service.'
                    ]
                },
                {
                    title: '7. Terrain & visibility',
                    art: 'terrain',
                    basic: [
                        'Mountains block movement. Forests hide troops; forests and hills can protect defenders.',
                        'You do not see every enemy. Your provinces and nearby pieces reveal parts of the map.',
                        'Fog and forest hiding conceal information on screen; they do not hide the board from the Multiplayer host.'
                    ],
                    detailed: [
                        'Maps contain roughly 50% plains, 20% forests, 20% hills, and 10% mountains. Castles start on plains. Mountains are impassable and cannot be used for retreat re-entry. Optional rivers run from beside mountains to the map edge; 12×12 maps have 1–3 and larger maps 2–4 where routes are available. Rivers can join and cannot hold Towers.',
                        'River and sea use the same boat rules. Embarking units wait on land for their planned round, then enter water automatically at the end of the next round. Disembarking units move to land immediately and wait the next round. While waiting, boats remain separate from friendly land stacks, cannot move or split, and their share of a defending land side incurs a 20% win-odds penalty. Boat Pawns and prisoners do not rest on even rounds. River and sea battles give fighting sides equal win chances; casualty rules stay unchanged. Adjacent rivers connect directly to sea without another transition. Water crossings end traced paths. Retreating armies can return at sea with the normal boat arrival wait.',
                        'A force that stays in a forest and is attacked gains +25% strength. A force gets the same hill bonus only if it held that square throughout the previous round. Arriving forces and opposing swaps do not receive terrain defence. Plains have no effect.',
                        'Choose fog sight before starting: Medium reveals owned provinces and provinces sharing territory edges, plus one graph step around friendly pieces (two with a non-prisoner Bishop). Small reveals up to two steps from owned territories with the same piece sight. Large keeps Medium province sight and reveals two steps around pieces, or three with a Bishop. Sight follows current positions and castle ownership, not planned moves.',
                        'Enemy and rebel troops outside sight are hidden; Towers and gates remain visible, but hidden garrisons do not. Your non-prisoner Bishops detect forest troops in neighboring territories sharing an edge. Battles reveal participants; game over reveals the board. Fog is visual, not network secrecy. Province tints and terrain stay visible under fog.',
                        'During unlocked planning, right-click or long-press another player’s visible stack or Castle to inspect its units if your non-prisoner Bishop is one graph step away, or two steps away through an empty territory. Bishops inside stacks and Castles qualify. Forest-hidden targets must be direct neighbors. Without an eligible Bishop, hover labels do not list unit names. Your own stack takes precedence on shared territories.',
                        'The map preview shows the starting castles and terrain. A seed reproduces the generated starting positions, Tower gates, initial levels, and terrain; it does not fix objectives or battle rolls. Map generation aims to keep passable terrain connected, though crowded custom placements can affect terrain ratios.'
                    ]
                },
                {
                    title: '8. Sieges',
                    art: 'siege',
                    basic: [
                        'A Pawn can attack an enemy Tower by starting a siege instead of fighting right away.',
                        'The catapult waits while its assault timer counts down. Defenders can Sally Out to fight.',
                        'If the Tower timer runs out, its garrison is lost piece by piece.'
                    ],
                    detailed: [
                        'Attacking a Tower with at least one non-prisoner Pawn starts a siege instead of a normal battle and costs 1 Food + 1 Wood. It may start on any round, even when Pawns are inactive. Additional attacker stacks joining the same siege do not pay again. The Pawn stays at its starting square as a catapult.',
                        'An ordinary Castle has a three-round assault timer and a six-round garrison timer; after the latter reaches zero, one random non-prisoner, non-Tower unit is lost each round. Castle upgrades change assault/garrison timers to 4/8 at level 1 and 6/12 at level 2, and raise stationary Tower defence from ×1.2 to ×2.2 or ×3.2.',
                        'When a ready besieger storms, direct allies also besieging the Castle join automatically, even if their timers are not ready or they started that round. A planned Leave Siege or Stop Sign prevents joining. If the defender also orders Sally Out, it resolves first and eligible surviving besiegers then storm.',
                        'A besieged Tower cannot move, merge, transfer, or split units out. Non-Tower defenders may Sally Out if at least one can fight, even on an even round. Survivors return inside if the catapult survives; defeated casualties are captured.',
                        'A successful siege automatically conquers the Tower. Counterattacks exclude the Tower itself.',
                        'Use Leave Siege on your catapult to withdraw it. This is a planned action that uses up that catapult’s action for the round; traced movement begins on a later round. If the defender also queues Sally Out, they still fight the cancelling catapult.'
                    ]
                },
                {
                    title: '9. Objectives & victory',
                    art: 'score',
                    basic: [
                        'Check your private objective list to see how to gain or lose points.',
                        'By default, reach 24 points to win or −24 to be eliminated. Both thresholds can be changed in game setup.',
                        'Objectives and their point values vary by player. Your King’s death does not automatically end your game.'
                    ],
                    detailed: [
                        'Each player receives three distinct random permanent objectives from Expansionist, Monopolist, Richest, Powerful, Executioner, Builder, Homewrecker, Clean dynasty, Plotter, Defendor and Pacifist. Each is worth a rounded 15%–25% of the victory threshold, with a minimum of 1 point; the three together are assigned 60% before rounding. Pacifist belongs to at most one player.',
                        'Expansionist, Richest, Powerful and Executioner require a positive, untied lead in provinces, gold, living combat units or executed pieces; another player can steal the lead and revoke the points. Only executions of captured prisoners count for Executioner. Armies include retreating units but exclude prisoners and Towers. Monopolist randomly assigns two distinct resource types and requires control of every province containing a site of either type. Different players can complete different resource-pair monopolies simultaneously; if either assigned type has no sites, the objective cannot be completed.',
                        'Builder requires personally upgrading three Castles and three resource sites. Separate Castle and resource counters show progress; upgrades remain credited if you later lose them.',
                        'Homewrecker scores while its named opponent is a Horde with no Towers, regardless of who took them or whether the opponent is eliminated. Regaining a Tower revokes the points at round-end scoring. It is not assigned without an active opponent.',
                        'Clean dynasty scores while every King and Queen you started with is alive. All duplicates must survive; missing royal types in custom setups make the objective impossible. Captured and retreating royals still count as alive.',
                        'Plotter names an active opponent whose starting King and Queen must both be dead or held prisoner by you. All duplicate royals of either type must meet that condition; a royal held by someone else does not count. It is not assigned if no opponent starts with both a King and a Queen.',
                        'Defendor starts completed. Losing any Castle you own, including one acquired later, to another player or to rebellion permanently removes its points; recapturing it does not restore them.',
                        'Pacifist starts completed and cannot be assigned alongside Homewrecker. Attacking another player, including starting a siege on their Tower, outside a province you own permanently removes its points. Fighting rebels, defending, simultaneous collisions, and encountering concealed enemies do not.',
                        'Three private missions appear at game start. Every 12 rounds, the last unfinished mission is removed and 1, 2 or 3 new missions are added at the top for 0, 1 or at least 2 completions. Completing the entire list also grants 3. Each mission success gives 5% of the victory threshold, rounded to the nearest whole point with a minimum of 1; no successes incur a penalty of 10% of the victory threshold, rounded to the nearest whole point with a minimum of 2, unless no mission was available. Missions can repeat or become impossible. The badge shows completed missions and currently completed objectives.',
                        'Missions can target a specific enemy unit: attack it, eliminate it, or capture it; protecting one of your own units from capture or death is also possible. Other missions involve releasing or recovering prisoners, capturing or protecting a Tower, cancelling a siege, or avoiding attacks and sieges. Breaking a “do not” mission fails it; the ordinary cycle penalty applies if no mission succeeds.',
                        'Other missions include raiding a named resource site on four non-consecutive round-ends, protecting a site from raids for the full 12-round cycle, returning a unit to your province, entering an enemy province, fallback, keeping other players’ pieces out of your territory, and staying still. You may also hold a named unit in a province or at a position no more than two squares from its starting point for four rounds, keep a Queen or King in a Tower for six consecutive rounds, keep a Pawn or Horse there for six consecutive rounds, or avoid moving a named unit for six rounds. Consecutive-round counters reset when their condition is interrupted. Raid turns count when a Pawn or Horse occupies the named site at round-end. Use a mission’s magnifying glass to highlight its targets without changing fog; a player target points to their current capital.',
                        'Scores update after the whole round, including siege losses, returning units and resource production. Players at the defeat threshold or below are permanently eliminated together. Objective points reverse when their conditions change. Prisoners and retreating units remain alive for royal-elimination missions.',
                        'Players reaching the victory threshold win; simultaneous winners share victory. The last player standing must still reach the threshold. If all active players are eliminated, the game is a draw.'
                    ]
                },
                {
                    title: '10. Game modes & setup',
                    art: 'modes',
                    basic: [
                        'Each player uses a browser; the host creates a room and shares its code.',
                        'You can preview a map or place pieces in a custom setup before play.'
                    ],
                    detailed: [
                        'Each player uses one browser; the host creates a room, chooses 2–16 players within the starting-position limit, and shares the five-letter code.',
                        'The host’s browser runs the authoritative game and should stay open. Players lock in plans; after resolution, the next round begins. Guests may reconnect with the room code from the same browser tab session.',
                        'A new human may join an ongoing game with the room code if a player slot and a province with only rebel castles remain. They enter at the next planning phase in a random eligible province, with a King, Queen, Bishop, Horse and two Pawns in one castle. Rebel troops there disappear; other players’ troops and sieges remain. The player gets private objectives and missions, which follow the shared mission refresh. If no eligible province remains or the game ends while they wait, the join is rejected.',
                        'Online-only Spyglass Lucky Cards privately reveal another active player’s movement and route arrows live until that player commits or the round resolves. Their draft is not shared with other players.',
                        'Before starting, choose the board size, player names, and starting position: Corner Position, Custom placement, Random, or Gentleman\'s Agreement (default). Generate a map preview to see its seed; for a generated setup, entering it recreates starting positions, Tower gates, levels, and terrain. Custom placement keeps the generated map while you edit; saved sandbox maps preserve manual changes as well.',
                        'In Gentleman\'s Agreement, Start Game opens an unfogged province-selection map. Select or deselect an unclaimed province. Each player locks their own province with Good luck, good Sirs!; play waits for all confirmations, including disconnected players. Chosen provinces replace rebels with the normal army in the existing castle and remove the outside rebel Pawn. Terrain, gates, resources, and unchosen rebels stay unchanged. Resources are generated with all 16 provinces rebel-owned, and chosen capitals keep any resources even if capital resources were disabled.',
                        'With bots, each selection round begins with the bots, followed by one choice from each human. Bots choose a random food province first, or any unclaimed province if none remain. Later they choose among the nearest unclaimed provinces using shared-edge province connections. Completed rounds are locked; disconnected humans must reconnect to choose, and everyone confirms after the final round.',
                        'Choose unit progression: all units start at level 0, or each unit gets a random experience and armour level from 1 to 3. Custom placement is an unrestricted sandbox: place or erase any armies, including rebels, paint biomes, and place resources with individual 0–100% production probabilities. Multiple resource types may share a square. No King/Queen/Tower requirements or tower-spacing checks apply. Objectives for absent units are omitted, so normal victory may be unattainable. Save/Load preserves the edited map; Reset clears only pieces. Generate Map replaces terrain/resources after confirmation. Exit to Menu leaves setup.',
                        'In Multiplayer, the host chooses the board, player count, progression, map seed, and starting position. For custom placement, use Place Pieces / Load Setup, then Use Placement to return to the lobby; the saved setup must match the room’s players. Everyone must be connected before the host can start.',
                        'During a game, use Names to edit your player name. Player cards show status, retreating units, losses, and prisoners held, including prisoners in retreating armies; the private objective panel shows only your objectives and score. Menu returns to the main menu; New Game/Play Again starts another setup, but only the host can restart the room. The host can skip disconnected players; eliminated players become spectators and are not asked to plan.'
                    ]
                },
                {
                    title: '11. Progression & controls',
                    art: 'battle',
                    basic: [
                        'Harrass can force one random troop from a visible enemy piece to retreat for three rounds.',
                        'Online only: use the sword/plus/coin beside Lucky Cards to hire a mercenary through a timed auction. Contracts last 12 turns.',
                        'Units gain experience by surviving battles. Buy level 1 armour for an unarmoured unit in a Tower stack.',
                        'Use a piece’s unit list to manage individual units, prisoner actions, siege actions, and upgrades.',
                        'Check the player cards, private objectives, map seed, and combat log for match status.'
                    ],
                    detailed: [
                        'Watchtower can be placed on any board square and reveals a 5x5 area to its owner and allies through the current round and next eleven rounds. It has no board marker; forest concealment and Bishop invisibility still apply.',
                        'Lucky Card targets are highlighted on the board or player panels. Choose a retreating army in your own panel for Rally Home. When multiple targets share a square, choose an icon in the unit panel; Blacksmith Gift always asks for a unit after choosing a Castle. Click the card again or press Escape to cancel. General Taxes uses resource buttons.',
                        'Mercenaries are Multiplayer-only. The sword/plus/coin beside Lucky Cards and the cart open a shared pool: Company A (Sword Pawn) can be purchased only on turns 3, 15, 27, ..., B (Spear Pawn) on 6, 18, 30, ..., C (Archer Pawn) on 9, 21, 33, ..., and D (Horse) on 12, 24, 36, ..., if not hired. Missing a turn or returning early means waiting for the next scheduled purchase turn. All companies cost 6 Gold; each auction bid adds its Gold value, and no other resources are required. Starting a purchase is final. All players get a ten-second invitation; accepting requires the base Gold and an owned non-besieged merge target. If anyone joins, a 15-second auction follows. The initiator leads at base price. Each Bid takes the lead at the displayed extra Gold, starting at 1, raises the next bid by 1, and adds 3 seconds to the auction. You must afford the full Gold cost. The leader cannot leave; leaving or declining is permanent. No bids means the initiator pays the base price. Everyone waits through invitations and bidding; the planning countdown pauses when the auction starts and resumes with the same time remaining when it ends. The winner pays once and chooses an owned on-board stack, including Castles and besiegers but never besieged stacks; its affected orders/routes are cancelled. Others resume immediately. At planning expiry, the host chooses a target automatically. If no target remains, the mercenary enters the normal three-turn retreat from the last eligible location. Gold-marked mercenaries follow normal movement rules but gain no XP or armour, do not consume normal recruitment limits, and route instead of dying or being captured, including siege losses. Contracts count the hiring turn: hired on 3, removed at the start of 15, even while retreating. Expiry or employer elimination returns the company to the pool. Rejoining restores auction decisions, deadlines, and contracts.',
                        'Experience increases by one level for each non-prisoner survivor after a battle, up to level 3. Each experience level adds 5% strength and reduces that unit’s casualty risk by 5%. The setup option can instead start units at random experience and armour levels 1–3.',
                        'During unlocked planning on any round, buy level 1 armour using the shield under an unarmoured non-Tower unit in a Castle for 1 Food, 2 Metal, 2 Wood, and 1 Gold. A unit can only receive this paid upgrade once.',
                        'During unlocked planning on any round, use the plus beside the Tower in an owned Castle unit list to recruit a Spear Pawn for 2 Food, 1 Gold, and 1 Stone; a Sword Pawn for 2 Food, 1 Gold, and 1 Metal; an Archer Pawn for 2 Food, 1 Gold, and 1 Wood; or a Horse for 2 Horse, 1 Metal, and 1 Gold. Each province may recruit once total, with living limits of six Pawns and three Horses. The wall beneath the Tower upgrades the Castle twice for 3 Stone, 1 Food, 2 Wood, and 1 Gold per level. Right-click or long-press a resource in an owned province to upgrade its production once from 1 to 2 for 2 Stone, 2 Wood, 2 Food, and 1 Gold. Its chance is unchanged; the upgrade stays through conquest and also doubles raids. These purchases and armour are also available in the player-card shop. Lucky Cards are bought by category: Military costs 1 Gold, 1 Metal, and 1 Horse; Diplomacy / Intrigue costs 1 Gold and 2 Food; Resources / Upgrades costs 1 Gold, 1 Wood, and 1 Stone. The question-mark card left of the cart opens your private hand; each category row has a card-plus icon that buys from that category. Cards are equally random within their category, may repeat, and never expire. Select a card and its target or action during unlocked planning: General Taxes steals all of one chosen resource from every other player, including allies; Resources Burglar steals all resource types from one other active player, including allies and stores in retreating units; Stop Sign immobilizes another player this round and next, cancelling queued movement and blocking splits, transfers, retreat re-entry, siege deployment, assaults, and Sally Out; the Veil card hides the selected Bishop and its whole stack from hostile players for six rounds, following the Bishop if the stack splits; Force March lets one Pawn- or prisoner-containing stack make one move on an even-numbered round, without bypassing other movement rules; Good Harvest Season refills the food meter to full in every province owned by the player using it; Prisoner Release randomly frees one of your prisoners held by a hostile player, including prisoners in their retreating armies, and returns it through the normal three-round release retreat. Incite Rebellion places one rebel Pawn on any empty, non-mountain square except a Castle square, without changing province ownership or food. Blacksmith Gift grants one eligible unit an armour upgrade for free, while Builders Tax Cut grants one eligible Castle an upgrade; normal restrictions apply. Expose Ambition reveals one random main objective; Steal Mission Plans reveals all current temporary objectives, not completed history. Both target another active, non-eliminated player, including allies, and save fixed private snapshots in the Lucky Cards menu under Private objective reports. Repeated reveals may show the same main objective; reports do not update or reveal replacement missions. Empty objective lists do not consume the card. Intercept Messenger, available online with at least three players, secretly copies new private messages to and from one chosen player this round and the next two; the copies appear in a separate inbox. Repeated interceptions of the same player refresh their duration. Force March is usable only during even-round planning. Defence and passive siege timers continue. Repeated Stop Signs refresh rather than stack. Cards cannot yet be used during battles. Click an enemy Castle from its gate to prepare a siege. Hover, focus, or tap a purchase to see its requirements. Reset Plans cancels queued moves, siege actions, and prisoner decisions, but does not undo purchases or used cards.',
                        'Harrass targets a visible piece belonging to a hostile, active player. If it is a stack, one random non-prisoner, non-Tower unit is removed and enters the normal three-round retreat with the usual routed penalty. Normal fog and forest concealment apply; allies, rebels, eliminated players, and hidden pieces cannot be targeted.',
                        'The objective checklist is private. Edit your name with Names above the board. The combat log can be collapsed; its entries remain available when reopened. Battle cards show odds, bonus sources, casualties, capture choices, and rolls.'
                    ]
                }
            ],
        },
        pt: {
            title: '📖 Como jogar',
            subtitle: 'Guia rápido e regras completas para todas as funcionalidades.',
            basic: 'Guia rápido',
            detailed: 'Regras detalhadas',
            close: 'Fechar',
            chaptersLabel: 'Capítulos das regras',
            page: (number, total) => `Capítulo ${number} de ${total}`,
            chapters: [
                {
                    title: '1. Objetivo do jogo',
                    art: 'board',
                    basic: [
                        'Joguem 2 a 16 pessoas, conforme o limite de províncias iniciais. Cada jogador comanda uma cor.',
                        'Planeie em segredo. Quando todos confirmarem os planos, as jogadas são resolvidas em simultâneo.',
                        'O castelo inicial é a sua capital. Se for conquistado, recebe outra Torre aleatória; sem Torres, fica marcado como Horda.',
                        'Cumpra objetivos para ganhar pontos. Por defeito, chegue aos 24 pontos para vencer; com −24 pontos, é eliminado. Ambos os limites podem ser alterados na configuração.'
                    ],
                    detailed: [
                        'Joguem 2 a 16 pessoas num tabuleiro de 12×12 ou 16×16. A posição nos cantos permite até quatro jogadores: P1 no canto superior esquerdo, P2 no superior direito, P3 no inferior direito e P4 no inferior esquerdo. As cores são atribuídas aleatoriamente entre 16 opções; cada humano pode mudar a sua no lobby antes de começar. As cores de outros humanos estão indisponíveis; escolher a cor de um bot atribui-lhe outra aleatoriamente. Os rebeldes ficam cinzentos.',
                        'Na configuração normal, cada jogador selecionado começa com um castelo-Torre que contém 12 unidades: um Rei, uma Dama, duas Torres, dois Bispos, dois Cavalos e quatro Peões. Cada outra província tem uma Torre rebelde imóvel com um Peão na guarnição e outro Peão rebelde no exterior. Os rebeldes não jogam turnos.',
                        'O tabuleiro está dividido em 16 províncias. Uma província pertence a um jogador quando todas as Torres nela pertencem a esse jogador; a cor muda com a posse dos castelos. Províncias vazias, rebeldes ou disputadas são neutras. Os rebeldes derrotados que não sejam Torres são eliminados, não recrutados; os defensores sobreviventes de uma saída regressam à Torre.',
                        'As províncias controladas começam com seis níveis de alimentos e perdem um após a produção nas rondas 4, 8, 12, etc. Clique no medidor de uma Torre durante o planeamento desbloqueado para gastar 1 Alimento e repor um nível. Um aviso aparece com dois níveis ou menos. Ao chegar a zero, as Torres tornam-se rebeldes, os ocupantes retiram-se, os prisioneiros são libertados e surge um Peão rebelde numa casa livre e transitável aleatória, ou numa Torre se não houver nenhuma. Os recursos armazenados permanecem nas Torres. As províncias recém-conquistadas começam cheias.',
                        'O castelo inicial é a sua capital; nas configurações personalizadas, a capital inicial é escolhida aleatoriamente entre as suas Torres. Quando a capital é conquistada, escolhe-se outra Torre aleatória ainda controlada pelo antigo proprietário. Sem Torres, o cartão mostra 🐪 Horda; ao conquistar uma Torre depois, recebe uma nova capital. Uma estrela assinala a capital no tabuleiro. O estado de Horda é apenas informativo e a capital é escolhida aleatoriamente em cada partida, sem depender da semente do mapa.',
                        'Escolha 8 recursos (padrão: províncias rebeldes menos quatro, no mínimo zero), 12 recursos (todas as províncias rebeldes) ou 16 recursos (um em cada província). Com 12 províncias rebeldes, as listas são 1 cavalo, 2 alimentos, 2 madeiras, 1 metal, 1 ouro e 1 pedra; 2 cavalos, 3 alimentos, 3 madeiras, 2 metais, 1 ouro e 1 pedra; ou 3 cavalos, 4 alimentos, 4 madeiras, 3 metais, 1 ouro e 1 pedra. A pedra substitui um recurso de alimentos. Com outro número de províncias, as proporções são ajustadas. Os mapas personalizados usam as suas províncias rebeldes existentes.',
                        'A opção de permitir recursos nas capitais inclui províncias dos jogadores no sorteio, sem aumentar o total nem garantir recursos nas capitais. Está sempre ativa com 16 recursos e funciona com o equilíbrio por quadrante. Em mapas personalizados, as províncias vazias ou disputadas continuam excluídas nos modos 8/12; o total continua a depender das províncias exclusivamente rebeldes.',
                        'Por padrão, cada recurso provincial recebe uma probabilidade aleatória fixa de produção entre 5% e 95%, indicada na descrição ao passar o cursor. O equilíbrio opcional faz com que as probabilidades em cada quadrante de canto ocupado (2×2 províncias) somem 25%, com um mínimo de 5% por recurso. Pode permitir quadrantes vazios ou exigir pelo menos um recurso em cada quadrante; esta última opção requer províncias elegíveis suficientes. Não há números de produção. A produção pode ocorrer em cada ronda, a cada 2 ou a cada 4 rondas. Cada província elegível faz um sorteio independente para dar um recurso ao proprietário atual; todos os recursos podem produzir ou falhar. Províncias rebeldes, vazias, disputadas ou de jogadores inativos ou eliminados não produzem. Os ícones evitam montanhas e continuam visíveis sob a neblina. As probabilidades mantêm-se após conquistas. As reservas começam a zero, acumulam sem limite e aparecem em privado como ícones e quantidades no cartão do jogador. Cada mapa com 8/12/16 recursos inclui uma Pedra, substituindo um recurso de Alimentos.',
                        'Cada jogador tem uma lista privada de objetivos escolhidos aleatoriamente. Nas configurações normais geradas, a semente recria as posições iniciais, os portões das Torres, os níveis iniciais e o terreno. Nas configurações personalizadas, o posicionamento e os níveis escolhidos mantêm-se; a semente gera o terreno e os portões. Os objetivos e os resultados dos combates continuam aleatórios.',
                        'A pontuação é verificada no fim de cada ronda, incluindo as baixas dos cercos e o regresso das unidades. Os jogadores no limite de derrota ou abaixo são eliminados em simultâneo; só depois são atribuídos os pontos por derrotar inimigos. Alcance o limite de vitória para vencer. Por defeito, os limites são −24 e 24. Se houver vários vencedores na mesma ronda, partilham a vitória. Se todos forem eliminados, há empate.',
                        'A morte do Rei não elimina automaticamente o jogador. Ser o último sobrevivente também não garante a vitória.'
                    ]
                },
                {
                    title: '2. Planeie a ronda',
                    art: 'plans',
                    basic: [
                        'Na sua vez, escolha as peças que quer mover e planeie as jogadas.',
                        'Clique ou toque numa das suas peças e depois numa casa adjacente para escolher o destino.',
                        'Depois de mover ou separar unidades, continue a escolher destinos para traçar um percurso para rondas futuras. Clique na peça com percurso para o cancelar.',
                        'As jogadas ficam ocultas dos adversários até todos confirmarem os planos.',
                        'Use «Reiniciar planos» para os apagar e «Confirmar planos» para os bloquear.'
                    ],
                    detailed: [
                        'Em cada ronda, pode mover nenhuma, uma ou várias peças sobreviventes. Cada pessoa planeia no seu próprio dispositivo.',
                        'Os planos ficam ocultos dos outros jogadores. No modo Multijogador, o anfitrião pode consultar os planos enviados; os convidados só veem os seus. Cada jogador pode desbloquear o próprio plano confirmado até o último jogador confirmar. O anfitrião resolve a ronda.',
                        'Antes do jogo, pode ativar um temporizador de planeamento em segundos ou minutos, com o mesmo limite por jogador em cada ronda. Ao chegar a zero, os planos são confirmados automaticamente, mesmo vazios. O prazo é definido pelo anfitrião, que recebe rascunhos privados: ao terminar, confirma os últimos planos recebidos, mesmo de jogadores desligados, e recusa pedidos de aliança sem resposta. Não pode desbloquear planos após o prazo; voltar a ligar não reinicia o tempo. Os combates não têm temporizador.',
                        'Primeiro são resolvidas as decisões já planeadas de libertar ou executar prisioneiros. Em seguida, as peças saem das casas de origem, resolvem-se as trocas entre inimigos, juntam-se as peças aliadas que chegam à mesma casa e combatem os grupos inimigos restantes.',
                        'Pode haver combate quando inimigos se dirigem para a mesma casa, cruzam caminhos ou atacam um inimigo que ficou parado. As peças aliadas não se interceptam.',
                        'Use as setas coloridas para rever os planos: verde para movimento, amarelo para junções, vermelho para possíveis combates e azul para transferências. «Reiniciar planos» apaga apenas os seus planos; «Confirmar planos» bloqueia-os.',
                        'Depois de mover, separar unidades, sair de um castelo ou abandonar um cerco, escolha casas adjacentes para traçar rondas futuras. As setas verdes incluem zzz nas pausas dos Peões e prisioneiros; só a próxima ação devida é planeada automaticamente. Pode terminar com ataque, junção, entrada num castelo ou cerco. O percurso usa apenas a visão atual, sem tropas ocultas nem reconhecimento futuro. Uma etapa bloqueada e as etapas posteriores dependentes ficam amarelas e são apagadas ao confirmar, mantendo a parte válida. Clique na peça para cancelar o percurso e a ação automática; «Reiniciar planos» apaga todos os seus percursos. Qualquer combate ou alteração das unidades do grupo cancela o respetivo percurso. Online, os percursos são privados e recuperados ao voltar a ligar.',
                        'A janela de combate pausa a resolução: prima «Iniciar combate» para lançar os dados e «Prosseguir» depois de consultar o resultado. Em alternativa, ative os combates automáticos na configuração para aguardar seis segundos antes do combate e outros seis após o resultado, depois de decidir o destino dos capturados. Expanda «Lançamentos» ou toque em ⓘ para ver os dados e as regras; passe o cursor ou toque nas unidades e estatísticas para consultar probabilidades, baixas e bónus. Pode ocultar e voltar a mostrar o registo de combate sem apagar entradas.'
                    ]
                },
                {
                    title: '3. Movimento e grupos',
                    art: 'movement',
                    basic: [
                        'A maioria das peças avança para um território Voronoi vizinho com uma fronteira comum.',
                        'Em geral, os Peões só podem mover-se ou agir nas rondas ímpares: 1, 3, 5 e assim sucessivamente.',
                        'As Torres não se movem. Use a entrada assinalada pela seta para entrar ou sair.'
                    ],
                    detailed: [
                        'Peões, Cavalos, Bispos, Damas e Reis avançam um passo na rede Delaunay, atravessando uma fronteira comum. Um contacto apenas num vértice não permite movimento. Não é possível entrar em montanhas.',
                        'Nas rondas pares, os Peões não podem iniciar movimentos, ataques normais, junções, separações ou transferências. Um grupo com um Peão não pode mover-se em conjunto numa ronda par, mas as unidades que não são Peões podem separar-se, mover-se ou ser transferidas. Também podem juntar-se ao grupo.',
                        'Um novo cerco pago, um assalto de cerco já preparado e uma saída da Torre para combater podem ocorrer numa ronda par. Iniciar um cerco custa 2 Alimentos e 2 Madeiras.',
                        'As Torres e os grupos liderados por uma Torre não se movem. Cada Torre tem uma única entrada num território vizinho transitável da mesma província, escolhida aleatoriamente e assinalada por uma seta. As junções, transferências, separações e os cercos têm de usar esse território. O posicionamento personalizado não exige afastamento entre Torres.'
                    ]
                },
                {
                    title: '4. Junte forças',
                    art: 'merge',
                    basic: [
                        'Mova uma peça para junto de outra aliada para juntar os grupos. As peças aliadas que planearem a mesma casa juntam-se automaticamente.',
                        'Um grupo pode mover-se em conjunto; também pode selecionar várias unidades para as separar como um novo grupo.',
                        'As peças aliadas nunca combatem entre si.'
                    ],
                    detailed: [
                        'Ao mover uma peça para junto de outra aliada, escolha «Juntar» ou «Cancelar». Depois de confirmada a junção, as peças envolvidas ficam comprometidas nessa ronda. As peças aliadas planeadas para a mesma casa juntam-se automaticamente.',
                        'As peças aliadas que chegam juntas formam um grupo antes do combate. O tipo da peça resultante segue esta prioridade: Torre, Peão, Cavalo, Bispo, Rei e, por fim, Dama.',
                        'Selecione uma peça para planear os movimentos de todo o grupo. Clique com o botão direito do rato ou mantenha a peça premida para abrir a lista de unidades. Selecione ou desselecione unidades, prima Choose destination e escolha uma casa adjacente para mover ou atacar como um grupo. Uma transferência aliada requer uma confirmação. Clicar fora ou premir Escape fecha a lista sem dar uma ordem.',
                        'As Torres só recebem ou libertam unidades pela entrada assinalada. Os Peões e os prisioneiros estão sujeitos à regra das rondas ímpares.'
                    ]
                },
                {
                    title: '5. Combates e retiradas',
                    art: 'battle',
                    basic: [
                        'Quando os inimigos se encontram, o jogo compara as forças e determina o resultado com uma rolagem.',
                        'O vencedor também pode sofrer baixas. As unidades derrotadas podem ser capturadas; os restantes sobreviventes retiram-se.',
                        'As unidades retiradas regressam após três rondas, mas ficam Desorganizadas e combatem pior.'
                    ],
                    detailed: [
                        'O combate pode começar quando inimigos avançam para a mesma casa, cruzam caminhos ou atacam um inimigo que ficou parado. As peças aliadas que chegam juntas formam um grupo antes da luta.',
                        'Se algum grupo combatente tiver Peões, Torres ou Cavalos, apenas essas peças contam para o tamanho do grupo no escalão normal. Cada unidade contabilizada acima do maior grupo adversário acrescenta 20%; cada Rei dá +10% de moral e cada Dama ou Bispo +5%. Se todos os grupos tiverem apenas Reis, Damas e Bispos, todas as unidades contam para o tamanho e não se aplicam esses bónus de moral. A força é elevada à potência 1,35 antes da seleção ponderada.',
                        'A experiência e a armadura acrescentam cada uma 5% de força e reduzem em 5% por nível o risco de baixa da unidade (máximo de nível 3). Uma Torre imóvel com guarnição combatente conta por inteiro para o tamanho do grupo, mas contribui 0,5 de força base; multiplica o peso de combate por 1,2, ou por 2,2/3,2 com um castelo melhorado. Dois Peões sem melhorias contra uma Torre e um Peão sem melhorias têm cerca de 55% de probabilidade de vencer. Uma Dama ou um Rei isolado que perca tem um risco base de baixa de 60% ou 75%, respetivamente, antes dos modificadores; o vencedor tem 50% de proteção contra baixas.',
                        'As unidades combatentes sobreviventes ganham um nível de experiência após cada combate, até ao nível 3. As baixas dos jogadores derrotados são capturadas e o vencedor escolhe «Prisioneiro» ou «Executar». Os rebeldes derrotados que não sejam Torres são eliminados, não recrutados; os defensores sobreviventes de uma saída regressam à Torre. As baixas do vencedor morrem. Os outros sobreviventes derrotados retiram-se durante três rondas. Cada retirada acrescenta um nível de Desorganização (até três): −20% de força e +25 pontos percentuais de risco de baixa por nível. O efeito dura até ao fim da ronda de regresso e das cinco rondas seguintes. Juntar ou separar unidades não o remove.'
                    ]
                },
                {
                    title: '6. Prisioneiros',
                    art: 'prisoners',
                    basic: [
                        'As unidades capturadas tornam-se prisioneiras, a menos que o captor decida executá-las.',
                        'Os prisioneiros não combatem. Pode movê-los com as suas forças ou libertá-los.',
                        'Uma unidade libertada regressa ao jogador original após três rondas de reentrada.'
                    ],
                    detailed: [
                        'Os prisioneiros mantêm a cor e a aparência originais, com correntes da cor do captor. Pertencem ao captor, não podem atacar e não dão bónus de combate.',
                        'Os prisioneiros só podem mover-se, separar-se ou ser transferidos nas rondas ímpares. Podem juntar-se a grupos aliados ou a uma Torre pela entrada. Os grupos constituídos apenas por prisioneiros perdem sempre que são atacados; os seus membros são capturados, mas nunca mortos nem desorganizados em combate. Num grupo misto, os prisioneiros não sofrem baixas e ficam sob a custódia do vencedor.',
                        'Clique numa peça com prisioneiros, clique com o botão direito do rato ou mantenha-a premida para abrir a lista de unidades. Planeie «Executar» ou «Libertar» para um prisioneiro; «Reiniciar planos» anula essa decisão. As decisões são aplicadas antes dos movimentos, pelo que o resto do grupo ainda se pode mover.',
                        'As unidades libertadas regressam ao jogador original pelo sistema de reentrada de três rondas, sem penalização de Desorganização. Se não houver uma casa livre, aguardam; as unidades libertadas de jogadores eliminados ficam paradas. Os prisioneiros contam como vivos para os objetivos até serem executados. Se recuperar as suas unidades, estas voltam ao serviço normal.'
                    ]
                },
                {
                    title: '7. Terreno e visibilidade',
                    art: 'terrain',
                    basic: [
                        'As montanhas bloqueiam a passagem. As florestas escondem tropas; as florestas e colinas podem proteger quem defende.',
                        'Não consegue ver todos os inimigos. As suas províncias e as peças próximas revelam partes do mapa.',
                        'A neblina e as florestas ocultam informação no ecrã, mas não do anfitrião no modo Multijogador.'
                    ],
                    detailed: [
                        'Os mapas têm aproximadamente 50% de planícies, 20% de florestas, 20% de colinas e 10% de montanhas. Os castelos começam em planícies. As montanhas são intransponíveis e não podem ser usadas na reentrada de unidades retiradas.',
                        'Uma força que permanece numa floresta e é atacada recebe +25% de força. O mesmo bónus aplica-se a uma força que tenha permanecido na colina durante toda a ronda anterior. As forças que chegam nessa ronda e as trocas entre inimigos não recebem defesa do terreno. As planícies não têm efeito.',
                        'A visão Média abrange as suas províncias e as províncias com fronteiras comuns. Cada peça aliada revela um passo na rede de territórios, ou dois com um Bispo que não seja prisioneiro. A visão Pequena revela até dois passos a partir dos territórios próprios. A visão Grande mantém a visão das províncias e revela dois passos por peça, ou três com um Bispo. A visão depende das posições e do controlo atuais, não dos planos.',
                        'As tropas inimigas e rebeldes fora da sua área de visão ficam ocultas. As Torres e as entradas continuam visíveis, mas as guarnições escondidas não. Um Bispo que não seja prisioneiro deteta tropas inimigas na floresta apenas num território vizinho. Pode inspecionar tropas visíveis até dois passos de distância através de um território vazio. Os combates revelam os participantes; o fim da partida revela o mapa. A neblina é apenas visual, não garante sigilo na rede. As cores das províncias e o terreno continuam visíveis sob a neblina.',
                        'A pré-visualização mostra os castelos iniciais e o terreno. Numa configuração gerada, a semente recria as posições iniciais, os portões das Torres, os níveis iniciais e o terreno, mas não os objetivos nem os resultados dos combates. A geração tenta manter o terreno transitável ligado; configurações personalizadas muito ocupadas podem alterar as proporções.'
                    ]
                },
                {
                    title: '8. Cercos',
                    art: 'siege',
                    basic: [
                        'Um Peão pode iniciar um cerco a uma Torre inimiga em vez de combater de imediato.',
                        'A catapulta aguarda enquanto o contador do assalto diminui. Os defensores podem sair da Torre para combater.',
                        'Quando o contador da Torre chega a zero, a guarnição perde unidades uma a uma.'
                    ],
                    detailed: [
                        'Atacar uma Torre com pelo menos um Peão que não seja prisioneiro inicia um cerco em vez de um combate normal e custa 2 Alimentos + 2 Madeiras. Pode começar em qualquer ronda, mesmo quando os Peões estão inativos. Os atacantes adicionais que se juntem ao mesmo cerco não voltam a pagar. O Peão permanece na casa de origem como catapulta.',
                        'Um castelo normal tem um contador de assalto de três rondas e um contador de guarnição de seis rondas. Quando o segundo chega a zero, perde uma unidade aleatória por ronda, exceto prisioneiros e Torres. As melhorias de castelo alteram os contadores de assalto/guarnição para 4/8 no nível 1 e 6/12 no nível 2, e aumentam a defesa imóvel de ×1,2 para ×2,2 ou ×3,2.',
                        'Uma Torre cercada não pode mover-se, juntar-se a outras peças, transferir unidades nem separar unidades para o exterior. Os defensores que não são Torres podem sair para combater se pelo menos um deles puder lutar, mesmo numa ronda par. Se a catapulta sobreviver, os defensores sobreviventes regressam à Torre; os derrotados são capturados.',
                        'Um cerco bem-sucedido conquista automaticamente a Torre. A própria Torre não participa nos contra-ataques.',
                        'Use «Abandonar cerco» (Leave Siege) na catapulta para a retirar. É uma ação planeada que ocupa a catapulta nessa ronda; o percurso traçado começa numa ronda posterior. Se os defensores também planearem «Sair para combater», lutam na mesma contra a catapulta que está a abandonar o cerco.'
                    ]
                },
                {
                    title: '9. Objetivos e vitória',
                    art: 'score',
                    basic: [
                        'Consulte a sua lista privada de objetivos para saber como ganhar ou perder pontos.',
                        'Por defeito, chegue aos 24 pontos para vencer ou aos −24 para ser eliminado. Ambos os limites podem ser alterados na configuração.',
                        'A morte do seu Rei afeta a pontuação, mas não termina automaticamente a partida.'
                    ],
                    detailed: [
                        'No início, são atribuídos objetivos aleatórios: +4 pela eliminação de um inimigo-alvo, +3 pela morte do Rei de um inimigo-alvo, +2 pela morte de uma Dama inimiga específica e +1 por controlar uma Torre ou castelo inimigo específico.',
                        'Penalizações: −4 se o seu Rei morrer e −3 por cada castelo inicial perdido. Os pontos do castelo são recuperados se voltar a controlá-lo. As unidades em retirada continuam vivas; os prisioneiros contam como vivos até serem executados.',
                        'A pontuação é atualizada no fim da ronda, incluindo as baixas dos cercos e as unidades que regressam. Os jogadores no limite de derrota ou abaixo são eliminados permanentemente em simultâneo. Depois, são atribuídos os pontos por derrotar inimigos.',
                        'Vencem os jogadores que alcançam o limite de vitória. Se houver vários vencedores na mesma ronda, partilham a vitória. Mesmo o último jogador tem de alcançar o limite. Se todos os jogadores ativos forem eliminados, há empate.'
                    ]
                },
                {
                    title: '10. Modos de jogo e preparação',
                    art: 'modes',
                    basic: [
                        'Cada pessoa usa um navegador. O anfitrião cria uma sala e partilha o código.',
                        'Pode pré-visualizar o mapa ou posicionar as peças numa configuração personalizada.'
                    ],
                    detailed: [
                        'Cada jogador usa um navegador; o anfitrião cria a sala, escolhe 2 a 16 jogadores conforme o limite da posição inicial e partilha o código de cinco letras.',
                        'O navegador do anfitrião mantém o estado oficial da partida e deve permanecer aberto. Os jogadores confirmam os planos e, depois da resolução, começa a ronda seguinte. Os convidados podem voltar a entrar com o código da sala no mesmo separador do navegador.',
                        'Uma nova pessoa pode entrar numa partida em curso com o código da sala se houver uma vaga e uma província com apenas castelos rebeldes. Entra na fase de planeamento seguinte numa província elegível aleatória, com um Rei, uma Dama, um Bispo, um Cavalo e dois Peões num castelo. As tropas rebeldes dessa província desaparecem; as tropas e os cercos dos outros jogadores permanecem. Recebe objetivos e missões privadas, que seguem a renovação comum. Se não restar nenhuma província elegível ou a partida terminar enquanto aguarda, a entrada é recusada.',
                        'Antes de começar, escolha o tamanho do tabuleiro e os nomes dos jogadores. Gere uma pré-visualização para consultar a semente; numa configuração gerada, a semente recria as posições iniciais, os portões das Torres, os níveis e o terreno. No posicionamento personalizado, a semente controla o terreno e os portões, enquanto as posições e os níveis vêm da configuração escolhida.',
                        'Escolha a progressão das unidades: todas começam no nível 0 ou cada uma recebe níveis aleatórios de experiência e armadura entre 1 e 3. O posicionamento personalizado substitui as forças geradas e os rebeldes: posicione peças em qualquer território, junte peças do mesmo jogador, guarde/carregue configurações ou reinicie. Cada jogador selecionado precisa de exatamente um Rei, pelo menos uma Dama e uma Torre. Cada Torre precisa de um território vizinho transitável na mesma província para a entrada.',
                        'O anfitrião escolhe o tabuleiro, o número de jogadores, a progressão, a semente e as posições iniciais. Para uma configuração personalizada, use «Posicionar peças / Carregar configuração» e depois «Usar posicionamento» para voltar à sala; a configuração tem de corresponder aos jogadores da sala. Todos têm de estar ligados para o anfitrião iniciar a partida.',
                        'Durante a partida, use «Nomes» para alterar o seu nome. Os cartões mostram o estado, as unidades em retirada e as baixas; o painel privado mostra apenas os seus objetivos e pontuação. «Menu» volta ao menu principal; «Novo jogo»/«Jogar novamente» inicia outra preparação, mas só o anfitrião pode reiniciar a sala. O anfitrião pode ignorar jogadores desligados; os jogadores eliminados tornam-se espetadores e deixam de ter de planear.'
                    ]
                },
                {
                    title: '11. Progressão e controlos',
                    art: 'battle',
                    basic: [
                        'Só online: o botão com espada, mais e moeda junto das Cartas da Sorte permite contratar mercenários num leilão. Os contratos duram 12 rondas.',
                        'As unidades ganham experiência ao sobreviverem a combates. Compre armadura de nível 1 para uma unidade sem armadura num grupo com Torre.',
                        'Use a lista de unidades para gerir unidades individuais, prisioneiros, cercos e melhorias.',
                        'Consulte os cartões dos jogadores, os objetivos privados, a semente do mapa e o registo de combate.'
                    ],
                    detailed: [
                        'Os mercenários existem apenas no Multijogador. O botão de espada/mais/moeda junto das Cartas da Sorte e a loja abrem uma reserva partilhada: Companhia A (Peão) apenas nas rondas 3, 15, 27, ..., B (Cavalo) nas 6, 18, 30, ..., C (Peão) nas 9, 21, 33, ... e D (Cavalo) nas 12, 24, 36, ..., se não estiver contratada. Perder uma ronda de compra ou regressar mais cedo exige esperar pela próxima ronda prevista. Cada Peão custa 6 Ouros, 1 Metal e 2 Alimentos; cada Cavalo custa também 2 Cavalos. Iniciar a compra é irreversível. Todos recebem um convite de 10 segundos; aceitar exige os recursos base e um grupo próprio no tabuleiro que não esteja cercado. Havendo concorrentes, segue-se um leilão de 15 segundos. O iniciador lidera pelo preço base; cada licitação assume a liderança pelo Ouro extra indicado, começando em 1, aumenta a próxima em 1 e acrescenta 3 segundos ao leilão. É necessário poder pagar o total. O líder não pode sair; recusar ou sair é definitivo. Sem licitações, o iniciador paga o preço base. Todos aguardam durante os convites e o leilão; o temporizador de planeamento pausa no início e retoma com o mesmo tempo restante quando o leilão termina. O vencedor paga uma vez e escolhe um grupo próprio, incluindo Castelos e sitiantes, mas nunca grupos cercados; os planos e percursos afetados são cancelados. Os outros retomam logo o planeamento. Ao terminar o tempo, o anfitrião escolhe um destino elegível automaticamente. Sem destinos, o mercenário entra na retirada normal de três rondas a partir do último local elegível. Os mercenários têm uma moeda dourada, seguem as regras normais de movimento, não ganham experiência ou armadura, não contam para os limites normais de recrutamento e retiram-se em vez de morrerem ou serem capturados, incluindo perdas de cerco. As 12 rondas incluem a contratação: contratado na 3, desaparece no início da 15, mesmo em retirada. O fim do contrato ou a eliminação do empregador devolve a companhia à reserva. Voltar à sala preserva decisões, prazos e contratos.',
                        'Cada unidade não prisioneira que sobreviva a um combate ganha um nível de experiência, até ao nível 3. Cada nível acrescenta 5% de força e reduz em 5% o risco de baixa da unidade. Nas opções de preparação, também pode escolher níveis iniciais aleatórios de experiência e armadura entre 1 e 3.',
                        'Durante o planeamento nas rondas 4, 8, 12, etc., compre armadura de nível 1 para uma unidade sem armadura num grupo com Torre por 1 Alimento, 2 Metais, 2 Madeiras e 1 Ouro. Cada unidade só pode receber esta melhoria uma vez.',
                        'Compre Peões ou Cavalos nas rondas 4, 8, 12, etc., num castelo seu numa província ortogonalmente adjacente à capital; cada província só permite uma compra total, com limites de seis Peões e três Cavalos vivos. Cada castelo pode ser melhorado duas vezes por 3 Pedras, 1 Alimento, 2 Madeiras e 1 Ouro por nível. Cartas da Sorte custam 1 Ouro, 1 Cavalo, 1 Metal, 1 Alimento e 1 Madeira e podem ser usadas durante o planeamento desbloqueado. Peão Rebelde coloca um Peão rebelde em qualquer casa vazia sem montanha, exceto uma casa de Castelo, sem alterar o dono da província nem o nível de alimentos. Clique ou toque numa peça aliada e depois numa casa adjacente para agir. Selecione uma unidade da lista para a mover separadamente ou transferi-la. As peças com prisioneiros mostram as ações «Executar» e «Libertar»; catapultas e Torres cercadas mostram as ações de cerco. «Reiniciar planos» anula movimentos, ações de cerco e decisões sobre prisioneiros, mas não anula compras já aplicadas.',
                        'A lista de objetivos é privada. Altere o seu nome em «Nomes», acima do tabuleiro. O registo de combate pode ser recolhido sem perder entradas. Os cartões de combate mostram probabilidades, origem dos bónus, baixas, escolhas sobre capturas e lançamentos.'
                    ]
                }
            ],
        }
    };

    let language = 'en';
    let level = 'basic';
    let activeChapter = 0;
    const chapterNav = document.getElementById('rules-chapters');
    const content = document.getElementById('rules-content');

    function illustration(art, lang) {
        const pt = lang === 'pt';
        const labels = pt ? {
            board: ['Quatro cantos de início', 'Objetivo padrão: 24 pontos'],
            plans: ['Cada jogador planeia', 'Planos secretos', 'Todos confirmam', 'Resolução simultânea'],
            movement: ['1 casa por jogada', 'Oito direções', 'Peões: rondas ímpares', 'Torre: imóvel'],
            merge: ['Peça aliada', 'Movimento planeado', 'Um grupo', 'Juntam-se antes do combate'],
            battle: ['Forças inimigas', 'Combate', 'Vencedor', 'Baixas capturadas', 'Outros derrotados retiram-se'],
            prisoners: ['Capturado', 'Sob custódia', 'Libertar', 'Executar'],
            terrain: ['Planície: sem bónus', 'Floresta: defesa +25%', 'Colina: defesa +25% se já ocupada', 'Montanha: intransponível'],
            siege: ['Peão inicia o cerco', 'Assalto pronto em 3 rondas', 'Torre: contador 6', 'Sem guarnição: conquista'],
            score: ['−24: eliminado por defeito', 'Objetivos alteram a pontuação', '+24: vitória por defeito'],
            modes: ['Multijogador: um dispositivo por jogador', 'Configuração: posicione as peças']
        } : {
            board: ['Choose starting provinces', 'Default goal: 24 points'],
            plans: ['Each player plans', 'Plans stay secret', 'Everyone commits', 'Resolve simultaneously'],
            movement: ['1 square per move', 'Eight directions', 'Pawns: odd rounds', 'Tower: stationary'],
            merge: ['Friendly piece', 'Planned move', 'One stack', 'Join before combat'],
            battle: ['Enemy forces', 'Battle', 'Winner', 'Casualties captured', 'Other defeated units retreat'],
            prisoners: ['Captured', 'Held by captor', 'Release', 'Execute'],
            terrain: ['Plains: no bonus', 'Forest: +25% defence', 'Hill: +25% if held last round', 'Mountain: impassable'],
            siege: ['Pawn starts siege', 'Assault ready in 3 rounds', 'Tower: 6-count timer', 'No garrison: conquered'],
            score: ['−24: eliminated by default', 'Objectives change score', '+24: victory by default'],
            modes: ['Multiplayer: one device each', 'Setup: place your pieces']
        };
        const colors = { red: '#ef4444', blue: '#3b82f6', green: '#10b981', yellow: '#facc15' };
        const title = (text, x, y) =>
            `<text x="${x}" y="${y}" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="700">${text}</text>`;
        const note = (text, x, y, anchor = 'middle', size = 11) =>
            `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="#cbd5e1" font-size="${size}">${text}</text>`;
        const arrow = (x1, y1, x2, y2, color = '#cbd5e1') =>
            `<path d="M${x1} ${y1} L${x2} ${y2}" fill="none" stroke="${color}" stroke-width="2" marker-end="url(#guide-arrow)"/>`;
        const node = (x, y, label, fill = '#334155', width = 110) =>
            `<rect x="${x}" y="${y}" width="${width}" height="38" rx="7" fill="${fill}"/>
             <text x="${x + width / 2}" y="${y + 24}" text-anchor="middle" fill="white" font-size="11" font-weight="700">${label}</text>`;
        let label;
        let drawing;
        switch (art) {
            case 'board': {
                label = labels.board.join('. ');
                const cells = Array.from({ length: 16 }, (_, i) =>
                    `<rect x="${20 + (i % 4) * 30}" y="${16 + Math.floor(i / 4) * 30}" width="30" height="30"
                        fill="${(i + Math.floor(i / 4)) % 2 ? '#475569' : '#1e293b'}"/>`).join('');
                drawing = `<rect x="19" y="15" width="122" height="122" fill="#0f172a"/>${cells}
                    <circle cx="29" cy="25" r="7" fill="${colors.red}"/><circle cx="131" cy="25" r="7" fill="${colors.blue}"/>
                    <circle cx="29" cy="127" r="7" fill="${colors.yellow}"/><circle cx="131" cy="127" r="7" fill="${colors.green}"/>
                    ${note(pt ? 'Vermelho' : 'Red', 175, 39, 'start')}${note(pt ? 'Azul' : 'Blue', 175, 62, 'start')}
                    ${note(pt ? 'Amarelo' : 'Yellow', 175, 85, 'start')}${note(pt ? 'Verde' : 'Green', 175, 108, 'start')}
                    ${title(pt ? 'Objetivo padrão' : 'Default score objective', 345, 45)}<text x="345" y="94" text-anchor="middle" fill="#34d399" font-size="42" font-weight="800">24</text>
                    ${note(pt ? 'pontos para vencer' : 'points to win', 345, 117)}`;
                break;
            }
            case 'plans': {
                label = labels.plans.join('. ');
                const rows = [
                    { y: 34, color: colors.red, name: pt ? 'Vermelho' : 'Red' },
                    { y: 70, color: colors.blue, name: pt ? 'Azul' : 'Blue' },
                    { y: 106, color: colors.green, name: pt ? 'Verde' : 'Green' }
                ].map(row => `<circle cx="34" cy="${row.y + 10}" r="8" fill="${row.color}"/>
                    ${note(row.name, 50, row.y + 14, 'start')}${arrow(105, row.y + 10, 139, row.y + 10, row.color)}
                    ${node(145, row.y - 7, pt ? 'Plano secreto' : 'Secret plan', '#334155', 100)}
                    ${arrow(250, row.y + 10, 303, 70)}`
                ).join('');
                drawing = `${rows}${node(310, 51, pt ? 'Resolver' : 'Resolve', '#4f46e5', 105)}
                    ${note(pt ? 'Todos ao mesmo tempo' : 'Everyone at once', 362, 111)}`;
                break;
            }
            case 'movement': {
                label = labels.movement.join('. ');
                const directions = [[84, 36], [126, 36], [168, 36], [84, 78], [168, 78], [84, 120], [126, 120], [168, 120]];
                const cells = Array.from({ length: 9 }, (_, i) =>
                    `<rect x="${64 + (i % 3) * 42}" y="${30 + Math.floor(i / 3) * 42}" width="40" height="40"
                        fill="${(i + Math.floor(i / 3)) % 2 ? '#475569' : '#1e293b'}"/>`).join('');
                const moves = directions.map(([x, y]) => arrow(126, 78, x, y, '#34d399')).join('');
                drawing = `<rect x="63" y="29" width="126" height="126" fill="#0f172a"/>${cells}${moves}
                    <circle cx="126" cy="78" r="12" fill="${colors.yellow}"/><text x="126" y="83" text-anchor="middle" fill="#111827" font-size="14">P</text>
                    ${note(labels.movement[0], 290, 47, 'start')}${note(labels.movement[1], 290, 68, 'start')}
                    ${note(labels.movement[2], 290, 102, 'start')}${note(labels.movement[3], 290, 123, 'start')}`;
                break;
            }
            case 'merge':
                label = labels.merge.join('. ');
                drawing = `<circle cx="63" cy="66" r="19" fill="${colors.red}"/><text x="63" y="71" text-anchor="middle" fill="white" font-size="13">P</text>
                    <circle cx="63" cy="112" r="19" fill="${colors.red}"/><text x="63" y="117" text-anchor="middle" fill="white" font-size="13">H</text>
                    ${note(labels.merge[0], 63, 26)}${arrow(88, 66, 151, 87, colors.red)}${arrow(88, 112, 151, 91, colors.red)}
                    <rect x="158" y="57" width="76" height="66" rx="9" fill="#7f1d1d" stroke="${colors.red}" stroke-width="2"/>
                    <text x="196" y="84" text-anchor="middle" fill="white" font-size="14">P + H</text>
                    ${note(labels.merge[2], 196, 103)}${arrow(246, 90, 290, 90)}
                    ${node(300, 71, pt ? 'Um grupo' : 'One stack', '#334155', 120)}
                    ${note(labels.merge[3], 365, 132)}`;
                break;
            case 'battle':
                label = labels.battle.join('. ');
                drawing = `<rect x="22" y="52" width="82" height="56" rx="8" fill="#7f1d1d" stroke="${colors.red}"/>
                    <text x="63" y="76" text-anchor="middle" fill="white" font-size="12">P + H</text>${note(pt ? 'Força 2' : 'Strength 2', 63, 96)}
                    <rect x="376" y="52" width="82" height="56" rx="8" fill="#1e3a8a" stroke="${colors.blue}"/>
                    <text x="417" y="76" text-anchor="middle" fill="white" font-size="12">P</text>${note(pt ? 'Força 1' : 'Strength 1', 417, 96)}
                    ${arrow(111, 80, 183, 80, colors.red)}${arrow(369, 80, 297, 80, colors.blue)}
                    <circle cx="240" cy="80" r="31" fill="#92400e" stroke="#f59e0b" stroke-width="2"/>
                    <text x="240" y="86" text-anchor="middle" fill="white" font-size="20">⚔</text>
                    ${note(labels.battle[2], 240, 29)}${arrow(240, 114, 139, 137, '#f59e0b')}${arrow(240, 114, 341, 137, '#64748b')}
                    ${note(labels.battle[3], 123, 145)}${note(pt ? 'Outros derrotados' : 'Other defeated', 358, 145)}
                    ${note(pt ? 'retiram-se' : 'retreat', 358, 158)}`;
                break;
            case 'prisoners':
                label = labels.prisoners.join('. ');
                drawing = `<circle cx="65" cy="75" r="25" fill="#7f1d1d" stroke="${colors.red}" stroke-width="2"/>
                    <text x="65" y="81" text-anchor="middle" fill="white" font-size="20">P</text>
                    ${note(labels.prisoners[0], 65, 119)}${arrow(94, 75, 156, 75)}
                    <rect x="162" y="48" width="115" height="54" rx="9" fill="#334155" stroke="#94a3b8"/>
                    <text x="219" y="70" text-anchor="middle" fill="white" font-size="18">⛓ P</text>
                    ${note(labels.prisoners[1], 219, 91)}${arrow(283, 75, 330, 47, '#34d399')}${arrow(283, 75, 330, 105, '#ef4444')}
                    ${node(337, 25, labels.prisoners[2], '#065f46', 110)}${node(337, 88, labels.prisoners[3], '#7f1d1d', 110)}`;
                break;
            case 'terrain': {
                label = labels.terrain.join('. ');
                const terrains = [
                    { x: 17, symbol: '·', color: '#a3a3a3', name: pt ? 'Planície' : 'Plains', effect: pt ? 'sem bónus' : 'no bonus' },
                    { x: 135, symbol: '♣', color: '#22c55e', name: pt ? 'Floresta' : 'Forest', effect: pt ? 'defesa +25%' : '+25% defence' },
                    { x: 253, symbol: '▲', color: '#f59e0b', name: pt ? 'Colina' : 'Hill', effect: pt ? 'defesa +25%' : '+25% defence',
                        condition: pt ? 'na ronda anterior' : 'held last round' },
                    { x: 371, symbol: '■', color: '#cbd5e1', name: pt ? 'Montanha' : 'Mountain', effect: pt ? 'intransponível' : 'impassable' }
                ];
                drawing = terrains.map((item, i) => `<rect x="${item.x}" y="31" width="92" height="54" rx="7" fill="#1e293b" stroke="${item.color}"/>
                    <text x="${item.x + 46}" y="67" text-anchor="middle" fill="${item.color}" font-size="25">${item.symbol}</text>
                    ${note(item.name, item.x + 46, 100)}${note(item.effect, item.x + 46, 117)}
                    ${item.condition ? note(item.condition, item.x + 46, 132, 'middle', 9) : ''}`).join('');
                break;
            }
            case 'siege':
                label = labels.siege.join('. ');
                drawing = `<circle cx="50" cy="80" r="23" fill="#7f1d1d" stroke="${colors.red}" stroke-width="2"/>
                    <text x="50" y="86" text-anchor="middle" fill="white" font-size="17">P</text>
                    ${note(labels.siege[0], 50, 124)}${arrow(78, 80, 137, 80, '#f59e0b')}
                    <rect x="144" y="55" width="72" height="50" rx="8" fill="#78350f" stroke="#f59e0b"/>
                    <text x="180" y="85" text-anchor="middle" fill="white" font-size="23">✹</text>
                    ${note(labels.siege[1], 180, 124)}${arrow(222, 80, 280, 80, '#f59e0b')}
                    <rect x="289" y="37" width="78" height="85" rx="8" fill="#334155" stroke="#94a3b8" stroke-width="2"/>
                    <path d="M300 37 V24 H356 V37 M315 122 V91 H341 V122" fill="none" stroke="#94a3b8" stroke-width="4"/>
                    <text x="328" y="75" text-anchor="middle" fill="#f8fafc" font-size="17">6 → 0</text>
                    ${note(labels.siege[2], 328, 142)}${arrow(373, 80, 408, 80, '#ef4444')}
                    ${node(408, 61, pt ? 'Conquista' : 'Conquered', '#065f46', 65)}`;
                break;
            case 'score':
                label = labels.score.join('. ');
                drawing = `<rect x="28" y="41" width="110" height="54" rx="8" fill="#7f1d1d"/>
                    <text x="83" y="76" text-anchor="middle" fill="white" font-size="22" font-weight="700">−24</text>
                    ${note(labels.score[0], 83, 119)}${arrow(145, 68, 194, 68, '#cbd5e1')}
                    <rect x="201" y="41" width="110" height="54" rx="8" fill="#334155"/>
                    <text x="256" y="76" text-anchor="middle" fill="white" font-size="22">+ / −</text>
                    ${note(labels.score[1], 256, 119)}${arrow(318, 68, 366, 68, '#34d399')}
                    <rect x="373" y="41" width="78" height="54" rx="8" fill="#065f46"/>
                    <text x="412" y="76" text-anchor="middle" fill="white" font-size="22" font-weight="700">+24</text>
                    ${note(labels.score[2], 412, 119)}`;
                break;
            case 'modes':
                label = labels.modes.join('. ');
                drawing = `<rect x="25" y="28" width="112" height="74" rx="9" fill="#1e293b" stroke="#6366f1" stroke-width="2"/>
                    <rect x="35" y="38" width="92" height="48" rx="4" fill="#0f172a"/>
                    <circle cx="64" cy="61" r="9" fill="${colors.red}"/><circle cx="98" cy="61" r="9" fill="${colors.blue}"/>
                    ${note(labels.modes[0], 81, 124)}${arrow(143, 65, 179, 65)}
                    <rect x="187" y="30" width="55" height="64" rx="5" fill="#1e293b" stroke="${colors.green}" stroke-width="2"/>
                    <rect x="253" y="30" width="55" height="64" rx="5" fill="#1e293b" stroke="${colors.blue}" stroke-width="2"/>
                    <rect x="198" y="40" width="33" height="39" fill="#0f172a"/><rect x="264" y="40" width="33" height="39" fill="#0f172a"/>
                    ${note(labels.modes[1], 247, 124)}${arrow(314, 65, 348, 65)}
                    <rect x="359" y="35" width="82" height="60" fill="#0f172a" stroke="#94a3b8"/>
                    <path d="M379 35 V95 M400 35 V95 M421 35 V95 M359 55 H441 M359 75 H441" stroke="#475569"/>
                    <circle cx="369" cy="45" r="5" fill="${colors.red}"/><circle cx="431" cy="85" r="5" fill="${colors.blue}"/>
                    ${note(labels.modes[2], 400, 124)}`;
                break;
            default:
                return '';
        }
        return `<svg class="rules-illustration" viewBox="0 0 480 160" role="img" aria-label="${label}">
            <title>${label}</title>
            <defs><marker id="guide-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                <path d="M0,0 L0,6 L6,3 z" fill="#cbd5e1"/>
            </marker></defs>${drawing}</svg>`;
    }

    function render() {
        const text = guide[language];
        const chapters = text.chapters;
        activeChapter = Math.min(activeChapter, chapters.length - 1);
        document.getElementById('rules-modal').lang = language === 'pt' ? 'pt-PT' : 'en';
        document.getElementById('rules-title').textContent = text.title;
        document.getElementById('rules-subtitle').textContent = text.subtitle;
        document.getElementById('btn-ack-rules').textContent = text.close;
        document.getElementById('btn-close-rules').setAttribute('aria-label',
            language === 'pt' ? 'Fechar as regras' : 'Close rules');
        document.getElementById('rules-page-hint').textContent =
            text.page(activeChapter + 1, chapters.length);
        document.querySelector('[data-rules-level="basic"]').textContent = text.basic;
        document.querySelector('[data-rules-level="detailed"]').textContent = text.detailed;
        document.querySelector('#rules-chapters').setAttribute('aria-label', text.chaptersLabel);
        document.querySelectorAll('[data-rules-language]').forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.rulesLanguage === language));
        });
        document.querySelectorAll('[data-rules-level]').forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.rulesLevel === level));
        });

        chapterNav.innerHTML = chapters.map((chapter, index) =>
            `<button class="rules-chapter" type="button" data-chapter="${index}" aria-current="${index === activeChapter}">
                ${chapter.title}
            </button>`
        ).join('');
        const chapter = chapters[activeChapter];
        const bullets = chapter[level].map(item => `<li>${item}</li>`).join('');
        const takeAway = language === 'pt' ? 'Em resumo' : 'Remember';
        content.innerHTML = `<h4>${chapter.title}</h4>
            ${illustration(chapter.art, language)}
            <ul>${bullets}</ul>
            <p class="rules-callout"><strong>${takeAway}:</strong> ${chapter.basic[chapter.basic.length - 1]}</p>`;
    }

    document.querySelectorAll('[data-rules-language]').forEach(button => {
        button.addEventListener('click', () => {
            language = button.dataset.rulesLanguage;
            render();
        });
    });
    document.querySelectorAll('[data-rules-level]').forEach(button => {
        button.addEventListener('click', () => {
            level = button.dataset.rulesLevel;
            activeChapter = 0;
            render();
        });
    });
    chapterNav.addEventListener('click', event => {
        const button = event.target.closest('[data-chapter]');
        if (!button) return;
        activeChapter = Number(button.dataset.chapter);
        render();
        content.focus();
    });
    render();
})();
