# PaxNonCerta

PaxNonCerta is a simultaneous chess battlefield for 2–16 players.

## Territory map

The board uses seeded, clipped Voronoi polygons, with their dual Delaunay edges
defining neighbors. The map can be 12×12 (144 territories, default), 16×16,
20×20, 24×24, 28×28, 32×32, or 36×36, grouped into 16 provinces with irregular borders.
Territories are labeled T1, T2, etc.;
touching at a vertex alone does not make two territories neighbors.
Before generating the lobby preview, choose **Province distribution**:
**Legacy (grid)** preserves the existing 4-by-4 province layout; **Realistic
(procedural)** creates 16 connected, seed-reproducible provinces with irregular
shapes. **Province size variety** applies only to Realistic. On a 24-by-24 board,
Same size gives every province 36 cells; Small allows 32-40, Medium 26-44, and
Large 20-50. Bounds scale by the board's cell count divided by 576, rounding
the minimum up and maximum down to whole cells on square maps. Every land cell
belongs to exactly one province. The lobby displays the square-map limits for the selected board.
Preview, custom editing, saved maps, bots, and online reconnects retain the
selected layout. Changing province settings clears existing custom placement.
Square-map corner starts still use the actual map corners; additional starting provinces
are selected along shared borders, or nearest to the player's provinces when
no unclaimed neighbor remains. Balanced resource quadrants use each Realistic
province's geographic center rather than its ID.
Piece sizes grow in larger territories, up to 50% beyond the size fitted to
the smallest territory, including pieces in shared armies. Piece badges are anchored inside each
polygon's fitted interior. Resource sites
sit at its bottom-left and use scalable vector symbols so their appearance does
not depend on emoji fonts.

Piece icons fill a fitted square at each polygon's center; terrain symbols and
resource markers are kept smaller so armies remain easy to distinguish. Territory
background colors indicate province ownership, with a neutral color for provinces
without a player owner; terrain is identified by its symbol and tooltip instead.

All mobile armies move one shared-edge step. Scouting, Bishop inspection,
watchtowers, nearby missions, retreat re-entry, and nearest-castle resource
delivery use graph distance. A castle's arrow points to its one passable
neighboring gate territory in the same province. Terrain generation preserves
passable graph connectivity and protects castles and their gates. Preview,
custom editing, agreement selection, bots, and online players use the same
seeded geometry. Existing saved placements retain their territory IDs, terrain,
and resources, but old seeds produce the new geometry and gates are regenerated.

### Sea

**Mainland style** defaults to **Square**. The optional **Irregular mainland** forms a rounded, seeded coastline with deep bays and peninsulas by converting original Voronoi territories into playable sea, leaving one connected landmass without islands. The remaining land is repartitioned into 16 connected provinces, with size targets scaled to its area. Corner starts use the mainland territories nearest the four original corners, which may now be sea. The map seed and settings reproduce the same coastline, provinces, and placements. The setting is independent of the exterior Sea option and is also available in custom setup. Changing it replaces custom terrain and resources after confirmation; pieces cannot be left on the resulting sea.

**Sea** is on by default for new games. **Island** (default) surrounds all four sides; **Peninsula** covers the north and east. Exactly two layers of larger, navigable sea territories sit outside the NxN board. Exterior sea and irregular-mainland sea are unowned and have no provinces, castles, or resources.

River and sea share boat movement, embarkation/disembarkation waits, splitting/merging restrictions, and combat rules. Adjacent river mouths connect directly to sea without another transition. Water battles have equal fighting-side win odds and unchanged casualty calculations; the existing weighted 20% boat-transition penalty still applies on land. Retreats may return to sea with the normal arrival wait. Armies and prisoners at sea count for survival, missions, objectives, and contract expiry.

Saved/custom maps retain their own mainland and Sea settings; older maps without mainland metadata load as Square, and those without Sea metadata load with Sea off. Sandbox pieces, terrain, and resources cannot be placed on sea; deploy armies on land and embark during play.

## Run

Open `PaxNonCerta.html` directly in a modern browser. No installation, server, or build step is required.

### Interactive tutorial

Choose **Multiplayer → Interactive tutorial** to practice offline against a
scripted bot, without creating a room. The 46 short, replayable scenarios use the real
board and controls: a glowing outline and pointing hand show where to tap,
right-click, or hold. Each lesson states its goal, and every step explains the
action's purpose, expected outcome and important restrictions alongside its
visual cue. Steps advance only
after the required action succeeds. The planning timer is disabled, and the bot
holds position except in rehearsed simultaneous-movement lessons, accepts
tutorial alliances and exchanges, and declines mercenary
auctions. Combat still uses the normal dice and casualty rules.

The tutorial popup opens in the center. Drag its heading with a mouse or touch
to move it out of the way, or focus the heading and use the arrow keys.
It stays where you put it between steps and remains inside the viewport.

Use **Practice** to jump between lessons, **Replay** to reset a scenario, and
**Next** after completing it. Lessons cover movement, routes, castle gates,
splitting and merging, Pawn rest, terrain and scouting, boats, battles, prisoners,
retreats, resources, purchases and upgrades, food, diplomacy, exchanges, Lucky
Cards, sieges, mercenaries, objectives, missions, fog of war, victory, starting
province selection, and interface controls. The Lucky
Card catalog shows the complete card set. Finish an active battle before switching
or exiting; **×** returns to multiplayer choices. Practice never changes an online
room or its saved setup.

Additional lessons are interleaved with the related basics: private simultaneous
movement and collisions, all six piece roles, real battle comparisons for army
size, royal support, terrain, armour, experience and weapon counters, production
timing and delivery, broadcast exchanges, and the exact costs of recruitment,
upgrades and each Lucky Card category. Purchase exercises check actual stockpile
deductions; battle examples retain normal dice and casualty resolution.

Use **Hide Header** to remove the top bar and move the game up; **Show Header** restores it.

The default layout places the board in the center, objectives and missions on the left, and the round clock, planning timer, and plan controls on the right. Each side has eight player panels below its controls, arranged in four rows of two: players 1–8 on the left and 9–16 on the right, numbered left-to-right within each row, from bottom to top. All sixteen panels remain visible; empty slots are darkened and non-interactive. The board grows up to the viewport height when space permits. Use the **Board layout** selector in the header to choose the stacked dashboard, board-left layout, or centered board. Narrow screens retain the stacked layout; the choice is local to the current page and does not affect other players. If the header is hidden, use **Show Header** to access the layout selector.

Player panels have a fixed height and scroll when their information does not fit. Their widths adapt to the available space. In the board-left and centered layouts, panels have equal row heights and align with the board's bottom edge. Space is reserved beside the board for wider controls, so the board can be smaller on narrower screens; the objectives and planning controls can also scroll on shorter screens.

Click or tap to select pieces and their destinations, or to place pieces in custom setup. Right-click a piece to open its unit list; on mobile, hold it for half a second instead. Clicking your catapult or besieged tower also opens that list, with its siege action alongside. When the catapult's assault timer reaches 0, choose **Storm Castle** in its unit list to queue an assault, including on even-numbered rounds.

Click another player's visible piece, Tower, province, or player panel to highlight their provinces, visible pieces, and panel. Fog and forest concealment remain unchanged. Click another board area to clear the highlight, or another player to switch it. A valid move or attack destination keeps its normal action instead.

On the game board, use the mouse wheel or a trackpad pinch to zoom around the pointer. Pan with the middle mouse button, a two-finger trackpad scroll, or by clicking and then clicking again and dragging; on a touchscreen, pinch or move with two fingers. The area beyond the map is black, and a small part of the map always remains visible. Navigation also works from the black area. Scroll-device detection is approximate: Ctrl+scroll always zooms if a mouse wheel or trackpad is misidentified. Navigation affects only your local board, not the page or other players.

**Path tracing:** After a move, group unmerge, castle exit, or **Leave Siege**, keep choosing adjacent destinations to plan later rounds. Green arrows show the route, with small `zzz` markers for automatic Pawn/prisoner rest turns. A route can finish with an attack, merge, castle entry, or siege. Only its next due action queues each round. Routes use what you can currently see, never concealed troops or predicted future sight. A newly blocked step and its dependent suffix turn yellow; committing removes that suffix while keeping the valid prefix. Left-click the routed piece/stack to cancel its route and automatic order before replanning. **Reset Plans** also clears your future routes. Battles and changes to a routed stack's composition cancel its route. Leaving a siege consumes one full round. Online routes are private and retained by the host for reconnecting players.

Each tower has one randomly chosen neighboring gate, shown by an arrow, facing a non-mountain territory in the same province. Merges, transfers, unmerges, and sieges must use that territory. In custom maps, edit the terrain or move the castle if no such territory is available before starting; sandbox placement has no spacing restriction.

Each match generates several irregular forests, hill regions and mountain ranges: approximately 50% plains, 20% forests, 20% hills and 10% mountains (rounded to whole squares). Mountains are impassable, including for retreat re-entry; castle squares and their gate cells are plains, and starting pieces never occupy mountains. Rivers may cross gate cells when enabled. Generation keeps passable squares connected. Crowded custom setups may prevent the requested ratios or require larger patches. Manually edited maps retain their terrain.

Enable **Generate rivers** in the lobby before generating the map preview. A 12×12 map generates 1–3 rivers; larger maps generate 2–4 where routes are available. Each begins next to a mountain and follows adjacent cells to the map edge; rivers may join. River cells are drawn narrower across the flow, with adjoining borders adjusted to fit; their movement connections remain unchanged. Saved and edited maps retain their terrain, and the sandbox can paint rivers. Towers cannot be placed on rivers.

To embark, select a land army or a group of held units and choose an adjacent river. The units wait in a boat on the bank for the planning round, then automatically enter the river at the end of the following round. If they cannot enter, they remain on the bank and retry. Boats move between adjacent river cells without the even-round Pawn or prisoner rest restriction. To disembark, move onto adjacent land; the boat waits there for the next round before becoming a land stack. While waiting, a boat cannot move, split or transfer, even with Force March; it remains separate from friendly land armies on the same cell. A defending boat incurs a 20-percentage-point win-odds penalty, weighted by its share of the defending combat units. Survivors continue embarking, and disembarked units merge with friendly land units after the wait. River battles have equal win chances for all fighting sides; casualty rules remain unchanged. A retreat returning directly to a river must wait its return round before moving. Riverbank crossings end a traced route and must be planned separately.

Enemy forces in forests are visually hidden unless one of your non-prisoner Bishops is adjacent across a shared territory edge, and a stationary forest defender gains +25% battle bonus when attacked. A stationary hill defender gains the same bonus only after at least one of its combat units held that square throughout the previous round. Friendly reinforcements share the defender's bonus; arrivals alone and swap interceptions do not receive it. Terrain adds to the total winner bonus and multiplies casualty strength by 1.25. Hidden forces are revealed in battle; attempting to enter their square follows the normal collision and prisoner rules. Forest concealment is interface-only in multiplayer: the host and guest network snapshots contain the full board.

During planning, right-click or long-press another player's visible stack or castle to inspect its units when one of your non-prisoner Bishops is a neighbor, or two graph steps away through an empty territory. Bishops inside your stacks or castles qualify. Forest-hidden forces can only be detected and inspected from a neighboring territory. Without an eligible Bishop, hover labels and badges do not list the other stack's unit names. Your own stack takes precedence on a shared territory.

The multiplayer lobby configures a 12×12 (144-territory, default), 16×16, 20×20, 24×24, 28×28, 32×32, or 36×36 map, player slots and names, and the **Default** starting army or **Current** expanded army. Both rosters contain a King, Queen, Tower, one Horse, one Bishop, and one each of a Sword Pawn, Spear Pawn, and Bow-and-arrow Pawn; the expanded army has two Horses and two Bishops. Weapon badges appear beside these Pawns; weaponed Pawns keep normal Pawn movement and gain the battle matchups described below. Generate a map preview before starting; its seed is shown, can be entered manually or changed with **Random Seed**, and recreates the generated starting positions, army, gates, levels, and terrain. Custom setups can preview terrain after placing their pieces. Seeds control map generation only; objectives and combat rolls remain random. Each selected player starts with one castle holding the chosen army; in Corner Position, that castle is in their corner province. Custom setups can use any square on the selected board. Every other province contains one grey, stationary rebel Tower with a Pawn inside, plus one rebel Pawn outside on the province's resource square, or on a random free square if it has no resource. Generated resources in rebel provinces cannot occupy their castle square. Player starting provinces have no outside rebel Pawn. Rebels can be attacked and their Towers conquered, but they do not take turns; custom setups remain unchanged. The board is visually divided into 16 provinces with irregular Voronoi borders; province ownership determines fog-of-war visibility. Use **Names** above the board to edit names during a game; the active map seed is also shown above the board. Each player can edit only their own name; the updated name is shared with the room. The player cards show each player's status, retreating units, dead pieces, and prisoners held, including those in retreating armies. Prisoners retain their original player colors. The private objective panel sits to the left of the round clock, with the round count and **Commit Plans** and **Reset Plans** controls stacked to its right. The current player's permanent objectives and missions appear side by side when space allows.

**Player colors:** New rooms randomly assign unique colors from the 16-color palette, which includes magenta instead of white. Before the game starts, each human can use the color swatches on their own lobby row to change color. Colors assigned to other humans are unavailable; taking a bot's color randomly swaps that bot with an available color, without changing another human's color. Default bot names follow their reassigned colors, including in mission labels. Choices are shared with the room and retained on reconnect and room restart. Colors lock when the match starts and do not depend on the map seed. Rebels always use gray.

**Joining an ongoing game:** The room code is shown at the bottom of the game for players to consult or share. A human can use it to join while at least one province contains only rebel-owned castles and a player slot remains (the 16-player limit includes eliminated players). The player waits until the next planning phase, then receives a randomly selected eligible province and its castles. One castle becomes their capital and receives a King, Queen, Bishop, Horse, and two Pawns, regardless of the starting-army setting. Rebel troops in the province are removed; existing castle gates, upgrades and stored resources, other players' troops, and sieges remain. Other players' prisoners held by rebels are released into their normal retreat queues. The new province starts with full food. The player receives normal private objectives and three missions without changing other players' objectives or missions; their first missions refresh at the next shared 12-round refresh. The existing match progression setting applies to their new units. If no eligible province remains by the time they enter, or the game ends, the host rejects the join. Reconnecting while waiting retains their place. After returning to the lobby, the host may need to change starting settings to accommodate the larger roster.

Starting positions offer **Corner Position**, **Custom placement**, **Random** (distinct randomly assigned provinces anywhere), and **Gentleman's Agreement** (default). After generating a map and starting an agreement match, each online player selects/deselects the configured number of unclaimed provinces and locks their choices with the green **Good luck, good Sirs!** button. Play begins only when everyone confirms; rejoining retains choices and confirmations. The first chosen province's existing castle receives that player's normal army; additional provinces receive a Tower with one random Horse or Pawn inside. All chosen provinces lose their outside rebel Pawn; gates, terrain, and resources stay unchanged. Agreement maps start with all 16 provinces rebel-owned, so the 8-resource mode places 12 sites and the other modes place 16. Chosen capitals keep any generated resources regardless of the capital-resource checkbox. The full map is visible while choosing, and normal fog and private objectives apply when play starts.

With multiplayer bots, agreement proceeds one province per player per round. Bots first choose random unclaimed food provinces for their capitals, falling back to any unclaimed province if none remain; then each human chooses. In later rounds, each bot randomly selects an unclaimed province connected to its territory by shared edges, or as close as possible, before humans choose. Bot choices are not determined by the map seed. Completed rounds are locked; all humans must choose before the next bot round, and confirm after the final round. Disconnected players must reconnect to make their choices.

The clock beside **Commit Plans** shows the current round in the 12-round mission cycle, from 1/12 to 12/12. It fills one slice each round (not each player's commitment), regardless of the resource-production interval, then clears for the next cycle. Grain bags with downward arrows mark the rounds after which province food decreases, and the scroll marks the mission refresh after round 12. Small sword-and-coin icons mark multiplayer mercenary purchase opportunities on slices 3, 6, 9, and 12. Its tooltip also reports resource-production timing. New games reset it. Incoming resource exchanges and alliance requests appear in separate side-by-side panels beneath the clock; these panels remain visible when empty and scroll when their contents exceed their fixed height. Requests can be accepted or declined there, including after committing plans.

During unlocked planning on any round, open an owned Castle's unit list to recruit a Spear Pawn (2 Food, 1 Gold, 1 Stone), Sword Pawn (2 Food, 1 Gold, 1 Metal), Archer Pawn (2 Food, 1 Gold, 1 Wood), or Horse using the plus beside the Tower; upgrade the Castle with the wall beneath it, or buy armour using the shield beneath a non-Tower unit. The selected Castle receives recruits, subject to the once-per-province limit. Right-click or long-press a resource site in an owned province to upgrade its production once for 2 Stone, 2 Wood, 2 Food, and 1 Gold; its popup shows its chance and current output of 1/2 or 2/2. These purchases are also available in the shopping-cart dropdown beside your player-card diplomacy controls, along with Lucky Cards. Unavailable actions are disabled; hover, focus, or tap their requirements to see colored stockpile/required counts and eligibility conditions. The cart is highlighted during unlocked planning; online, the highlight disappears when you commit and returns if you unlock.

The question-mark card icon immediately left of your shopping cart opens your private **Lucky Cards** hand. The hand is divided into Military, Diplomacy / Intrigue, and Resources / Upgrades rows; the card-plus icon in each row buys a random card from that category during unlocked planning on any round. Military costs 1 Gold, 1 Metal, and 1 Horse; Diplomacy / Intrigue costs 1 Gold and 2 Food; Resources / Upgrades costs 1 Gold, 1 Wood, and 1 Stone. Cards in each category have equal chances, duplicates are possible, and you can keep them indefinitely. Hover or focus a card for its description, then use it once when its description allows; choose a target when prompted. **General Taxes** (hands passing bags) steals all of your chosen resource from every other player, including allies. **Resources Burglar** steals all six resource types from one chosen active player, including allies and resources stored in retreating units. **Stop Sign** blocks another player's movement, splits/transfers, retreat re-entry, siege deployment, assaults, and Sally Out for this round and next, cancelling already queued movement/attack orders. Defence and passive siege timers are unchanged. Repeated Stop Signs refresh rather than stack duration. **Incite Rebellion** places a rebel Pawn on any empty, non-mountain square except a Castle square; it does not change province ownership or food. **Blacksmith Gift** upgrades only eligible unit armour, and **Builders Tax Cut** upgrades only an eligible Castle. For Builders Tax Cut, select a highlighted Castle on the board; press Escape to cancel. Both use normal upgrade restrictions, and resource sites are excluded. **Inspiring Speech** can be played by a participant before a battle roll to give their side a +10% moral battle bonus for that battle. **Ambush Ward** and **High Ground Ward** can be played by an attacker before a battle roll to cancel hostile forest or hill defenders' +25% terrain strength bonus for that battle; forest concealment is unaffected. They also work in allied battles. Reset Plans does not undo cards or purchases.

Lucky Card targets are highlighted: select a piece, stack, square, or province on the board, or select an eligible player's panel. For Rally Home, select a highlighted retreating army in your player panel. When several eligible targets share a square, select the desired icon in the unit panel; Blacksmith Gift always asks you to select an eligible unit after selecting its Castle. Watchtower highlights every square; Incite Rebellion highlights eligible empty squares. Click the card again or press Escape to cancel a selection. General Taxes keeps its resource buttons; cards with no target are used directly.

**Expose Ambition** reveals one randomly chosen main objective of another active, non-eliminated player, including allies. Repeated uses may reveal the same objective. **Steal Mission Plans** reveals all of that player's current temporary objectives, excluding completed mission history. Both save private snapshots (description, points, and status at the time played) under **Private objective reports** in your Lucky Cards menu. The colored eye beside another player's name shows your reports about that player, or an empty message if you have none. Reports do not update as progress changes or reveal future mission replacements; they remain for the match and are restored when an online guest reconnects. A target with no objectives of the relevant kind cannot be revealed, and the card is not consumed.

Battle participants can play **Inspiring Speech** on their side in any battle, including Sally Out and allied battles. The battle panel shows Inspiring Speech and both terrain wards before the roll; cards not in your hand or inapplicable to that battle are disabled. Use them before **Start** or the automatic start countdown ends. The bonus applies only to that battle, stacks with additional speeches, and can trigger elite winner protection by raising win odds. Online, each player sees only their own card controls.

**Intercept Messenger** appears only in online games with at least three players. Choose any other player, including an eliminated player, to secretly receive copies of their new private messages with other players for the current round and the next two rounds. Earlier messages are not revealed; messages involving you already appear in your normal chat. Interceptions of different players run independently, and targeting the same player again refreshes the duration. Elimination does not end an interception while the match continues. Received copies appear in a separate read-only inbox and, like normal chat history, are cleared on reload or return to the lobby.

To prepare a siege, select a Pawn-containing stack at an enemy Castle's gate and click the Castle. The popup shows the cost and disables **Prepare Siege** when resources are missing; joining an existing siege is free. The order can be queued even on an inactive-Pawn round, and resources are spent when the siege starts during resolution.

When a ready besieger storms a Castle, allied stacks also besieging it automatically join, even if their own timers have not reached zero or they joined that round. A stack ordered to **Leave Siege** or immobilized by a Stop Sign does not join. If the defender also orders **Sally Out**, that battle resolves first; eligible surviving besiegers then storm.

The planning countdown appears in large digits beneath the round count when enabled.

**Mercenaries (Multiplayer only):** The sword/plus/coin button beside Lucky Cards
opens a compact popup beside the button. The mercenary, Lucky Card, and shopping-cart
popups adjust to the available window space and scroll when needed. Close the mercenary
shop by clicking outside it or pressing Escape. Its vertical Pawn/Horse + coin +
company-letter buttons show resource costs and turns until availability alongside;
a player-colored dot marks the current employer. Unavailable or unaffordable
buttons are grayed out. The player-panel button highlights only when a company
is available and the player can afford and hire it. The top-right **?** reveals
the rules. Company A (Sword Pawn) is purchasable only on turns 3, 15, 27, ...,
B (Spear Pawn) on 6, 18, 30, ..., C (Archer Pawn) on 9, 21, 33, ..., and
D (Horse) on 12, 24, 36, ..., if not hired.
Missing a purchase turn or returning early means waiting for the next scheduled
turn. Each mercenary costs 6 Gold, with each auction bid adding its Gold value.
No other resources are required. Unavailable companies show turns until their
next scheduled purchase opportunity after any contract expiry.

Starting a purchase is binding. Everyone receives a ten-second invitation;
accepting requires the base Gold and an owned, non-besieged on-board merge
target. The centered invitation names the company and initiating player, with
**Enter Auction** and **Leave Auction** buttons. Rejecting is permanent. If anyone joins, a
15-second auction follows. The initiator leads
at the base price; each **Bid** takes the lead at the displayed extra Gold and
raises the next bid by one and adds 3 seconds to the auction deadline. Bidding
requires the entire cost. The leader cannot leave; others may leave permanently.
No bids means the initiator buys at base
cost. The host charges the winner once, including all extra Gold. Everyone is
blocked during invitations and bidding. The shared planning countdown pauses
when the auction starts and resumes when it ends, with the same time remaining.
Rejoining preserves decisions and deadlines.

After payment, others resume planning while the winner chooses an owned on-board
piece/stack to receive the mercenary. Castles and besiegers qualify, but besieged
stacks do not. Each option's magnifying-glass button highlights its board square
without deploying the mercenary or changing visibility. The chosen stack's existing orders/routes are cancelled; the winner
can replan and use the mercenary immediately, subject to normal movement rules.
If the planning deadline expires first, the host chooses an eligible stack.
If all eligible targets disappear before deployment, the mercenary enters the
normal three-turn retreat from the last eligible location.

Gold coin markers identify mercenaries. They cannot gain XP or armour, do not
count against ordinary recruitment limits, and route instead
of dying or becoming prisoners, including siege losses. Contracts include the
hiring turn: hiring on turn 3 means removal at the start of turn 15, including
while retreating. Expiry returns the company to the pool; employer elimination
returns it immediately. New games clear contracts and auctions.

The **planning timer** defaults to 40 seconds and can be disabled or changed to a whole-number duration in seconds or minutes in the multiplayer lobby. Every player receives the same limit each round; the countdown automatically commits queued plans (including an empty plan) at zero. Everyone shares the host's deadline; committing early still allows unlocking before expiry. At expiry, the host commits each player's latest received draft, including disconnected players, and declines unanswered alliance and exchange requests. Reconnecting does not reset the deadline. The host must keep the game open for online timing and resolution.

The optional **automatic battles** setting in the multiplayer lobby replaces Start and Proceed with a six-second countdown before each battle and another six-second countdown after its result. Players can use eligible battle cards before the first countdown ends. Capture choices must be completed before the result countdown starts; allied spoils decisions still require player agreement. Even unopposed captures use the automatic countdown. The host runs the countdowns and must keep the game open.

Provinces are tinted in their castle owner's color, including starting provinces, and change color when their castle is conquered. Rebel provinces have no tint. In custom setups, empty provinces and provinces with castles belonging to different owners remain uncolored until one player owns all their castles. Map previews use the same coloring. Province dividers follow the board's tile edges, including when resized on mobile.

Player-owned provinces have a six-step food meter beside their Towers. It starts full when a province is acquired and loses one step after resource production on rounds 4, 8, 12, and so on. During your unlocked planning turn, click the meter or use the refill button in the Tower's unit list to spend 1 Food and add one step, up to six; a warning appears at two steps or fewer. At zero, all Towers in the province become rebel-owned, their occupants enter their owners' normal retreat queues, and prisoners are released into their owners' queues. One rebel Pawn appears on a random empty passable square in the province, or inside a rebel Tower if none is available. Resources stored in a rebelling Tower stay there. Empty, rebel, contested, inactive, and eliminated-player provinces do not consume food; a newly acquired province starts full.

**Starting provinces per player** offers 1–6. In Random and Gentleman's Agreement, the respective player limits are **16, 8, 5, 4, 3, and 2**. Corner Position permits at most four players and four provinces per player; custom placement permits up to 16 players regardless of the province setting. Changing settings that would exclude an occupied slot is rejected until that player or bot leaves. The capital keeps the selected starting army. Each additional province has an owned Tower containing one randomly chosen Horse or Pawn, with no outside rebel Pawn. In **Gentleman's Agreement**, select the required number of unclaimed provinces for each player, capital first; deselecting the capital promotes the next selected province. All required choices must be made before confirming. In **Corner Position**, the corner remains the capital and extra provinces are randomly selected from its three neighbors (horizontal, vertical, and diagonal). In **Random**, all starting provinces and which one holds the capital are random. Generated positions and extra troops reproduce from the map seed. The existing resource-generation settings still apply; smaller resource modes may produce fewer or no resources when fewer rebel provinces remain.

Each active player's capital is marked with a star on the board. Custom setups with multiple towers choose a random starting capital each game, independent of the map seed. If a capital is captured, its former owner gets a random tower they still own as their new capital. Players with no towers are marked as a **🐪 Horde** in their panel; regaining a tower automatically establishes a capital.

The custom-placement editor keeps generated terrain and resources while you add or erase pieces, including rebels. Use **Editor tool** to paint any biome, add/update resources with individual 0–100% production chances, or erase resources on a square. Different resource types can share a square and a province can hold any number of resource sites; each produces independently for the province owner unless raided. Painting may intentionally override terrain connectivity, mountain-placement, resource-count, and balance rules. Resource icons copy their type/chance into the editor when clicked with the piece tool selected; erase and repaint to move them. Save/Load preserves edited maps, probabilities, and armies; **Reset** clears only pieces. **Generate Map** replaces terrain/resources after confirmation. Without generation, editing or starting uses a blank plains map. Generation settings leave terrain and resources intact until you regenerate; changing the seed updates territory geometry while preserving edited terrain and resource IDs; a seed alone does not recreate manual edits. **Exit to Menu** is available in both setup screens.

Choose **8 resources**, **12 resources**, or **16 resources** (default) before generating the map preview in the multiplayer lobby. With 12 rebel provinces, the smaller mode assigns one resource to eight randomly chosen rebel provinces: 1 horse, 2 food, 2 wood, 1 metal, 1 gold, and 1 stone. The 12-resource mode covers all rebel provinces: 2 horses, 3 food, 3 wood, 2 metal, 1 gold, and 1 stone. The 16-resource mode places one resource in every province, including player-owned provinces, with 3 horses, 4 food, 4 wood, 3 metal, 1 gold, and 1 stone. The random-chance option assigns each resource a uniformly random whole-number production chance from **5% to 95%**, inclusive, shown in its tooltip. Right-click or long-press a resource icon on the board to open its production details beside the square without selecting a piece or issuing a move. Keyboard users can activate the icon with Enter or Space. In map previews, tap or click the icon to inspect it. Close the popup with its close button, Escape, or a tap outside it. The custom-placement editor retains its resource-copy controls. There are no shared production-number rolls.

The optional **Resource balance** setting can make the production chances in each populated corner quadrant (a 2×2 group of provinces) sum to exactly **25%**, with whole-number chances of at least 5%. A lone resource receives 25%; resource counts and types need not match between quadrants. Choose either **allow empty quadrants**, which leaves empty quadrants at 0%, or **at least one resource per quadrant**, which selects eligible provinces to cover all four. If the latter is impossible, the preview explains that the placement or settings must change. You can instead set every resource to **100%**, or choose the default **Unbalanced: 3 at 100%, 5 at 50%, rest at 20%**; sites are assigned the chances randomly from the map seed, with fewer than eight sites filling the tiers in order. Custom placement also allows changing resource settings in the editor.

Enable **Allow resources in player capitals** to include player-owned provinces in the random placement pool for 8/12 resources, without changing the total resource count or guaranteeing capitals a resource. It defaults off and is always checked and locked for 16 resources. It works with every resource chance option. Custom maps still calculate their resource count from exclusively rebel-owned provinces; enabling capitals expands only the eligible pool, excluding empty and contested provinces.

All board sizes use the same 16-province grouping. With a different rebel count, the 8-resource mode places the rebel count minus four resources (minimum zero), and the 12-resource mode places the rebel count; the 16-resource mode always covers every province. Resource proportions scale to the number placed. By default, custom maps use exclusively rebel-owned provinces for the 8- and 12-resource modes, without adding rebels. Generated resources are placed on a random non-mountain square in their province. Resource assignments, positions, and chances are reproduced by the map seed and selected settings, appear in previews, stay fixed through conquest, and remain visible through fog and forests. All resource icons avoid mountains. Choose resource production every turn (default), every 2 turns on even-numbered turns, or every 4 turns. Each eligible resource site independently checks its chance to give its current owner one unit of its resource (two if upgraded) at the selected interval unless raided; every resource can succeed or fail. Empty, rebel, contested, inactive, or eliminated owners receive nothing. Stockpiles start at zero and accumulate without a cap; resources can be spent in the shop or exchanged with other players. By default, players see all active players' resource balances. When **Show resource balances to other players** is disabled, players see only their own balances and multiplayer snapshots omit opponents' stockpiles.

**Raiding:** Stand on a resource's exact square with a stack containing at least one non-prisoner **Pawn or Horse** to take its production instead of the province owner. Other units may accompany it. Allies of the owner neither take nor block production. Active, non-eliminated raiders can also collect from rebel, empty, contested, inactive, or eliminated-player provinces; rebels cannot raid. Multiple eligible raiding players share no extra output: each successful check awards the site's output to a randomly chosen raider. An upgraded site produces two resources per successful check for either its owner or a raider, and keeps its upgrade through conquest. Combat resolves first, and current occupancy and alliances determine who collects at each scheduled check. Leaving restores normal production; existing stockpiles, ownership, and production chances never change. All resource types on the occupied square are affected, but other sites in the province are not. Fog and forests do not prevent raiding.

Raid output is stored on the raider's capital Tower, or their King then Queen, including retreating royals. If the chosen raider has none (for example, after their last province rebels), that check's output is lost and logged. The raid still blocks owner production, and the game continues normally.

**Fog of war** sight is chosen by the Multiplayer host before starting. **Medium** reveals your owned provinces and provinces sharing territory edges; friendly pieces reveal one graph step, or two for a stack containing a non-prisoner Bishop. **Small** (default) limits province sight to two graph steps beyond owned territories, with the same piece sight. **Large** keeps Medium province sight and increases piece sight to two graph steps, or three with a Bishop. Sight updates with actual positions and castle ownership, not queued plans, and is not remembered after it is lost. Terrain and province colors stay visible under fog. Towers and their gates remain visible everywhere, but concealed garrisons, their counts, prisoners, and recovery badges do not. Forest concealment hides enemy troops and garrisons even inside revealed areas unless your non-prisoner Bishop is adjacent. Each player uses their own sight, including during resolution. Battles reveal their participants and game over reveals the whole board; setup previews remain unfogged. Hidden movements are not animated, and the shared log omits non-battle coordinates concealed from any active player. Like forest concealment, fog is interface-only: multiplayer snapshots still contain the full board.

The compact battle panel shows players side by side, with win odds and small unit icons. Two fighting sides start at 50/50, then add their own total bonus and subtract the opposing total, normally capped at 99%/1%. A larger counted army gains a proportional size bonus of `max(0, max(0, 1 - (smallerArmy / biggerArmy) - 0.25) + ((biggerArmy - smallerArmy) * 0.05))` (3 vs 4: +5%; 1 vs 2: +30%; 2 vs 4: +35%; 1 vs 3: about +52%; 1 vs 4: +65%); if its opponents have zero counted units, it gets +100% and wins with 100% odds. Standard stack size counts Pawns, Horses, and Towers; elite-only battles count all units and omit royal bonuses. Kings (+20%), Queens/Bishops (+10%), XP/armour (+5% per level), terrain, stationary garrisoned Tower defence (+20%, upgraded +120%/+220%), and unit matchups also add to the total bonus, minus average Routed penalties. Every attacking unit/defending unit pair that matches a counter adds its bonus independently, so 2 Horses against 2 Sword Pawns add +10% four times (+40%). Hard counters give +20% per pair: Lancers (Spear Pawns) over Cavalry (Horses), Cavalry over Archers, and Sword Pawns over Lancers. Soft counters give +10% per pair: Cavalry over Sword Pawns, and Archers over Lancers and Sword Pawns. Other units in the battle do not reduce these bonuses. Unarmed Pawns have no matchup bonus. Matchup bonuses add to the favored side only and do not apply in river battles. Equal forces with a King, Queen, and Bishop therefore have 90% vs 10% odds against an unmodified enemy. Three or more fighting sides start with equal shares, subtract the average opposing bonus, and redistribute capped shares equally until they total 100%. A sole counted side against zero-count opponents still wins with 100% odds. Prisoner-only sides have 0%; an unopposed fighting side has 100%. Size-adjusted strength continues to affect casualty odds. At displayed win odds of 90.0% or higher, a winning King, Queen, or Bishop has 90% lower final casualty risk, including Routed penalties; defeated capture odds are unchanged. Hover over units and stat badges for names, casualty chances, and bonus details; zero bonuses are omitted. Tap **ⓘ** for battle rules or expand **Rolls** after fighting to inspect the dice results.

Defeated player units either route as before or are captured. The battle winner chooses **Prisoner** or **Execute** for each capture; winner casualties and automatic Tower conquest are unchanged. Defeated non-Tower rebel troops are eliminated instead of joining the winner; surviving rebel defenders in a Sally Out return to their Tower. Prisoners keep their original color and artwork, with captor-colored chains. They move, unmerge, or transfer only on odd rounds and may merge into friendly stacks (including Towers through their gates). They cannot attack, contribute no combat bonuses, and never die or route in battle: an attacking winner captures them, including prisoners held in a defeated mixed stack. Recapturing your own original units restores them to normal service.

The prisoner chain badge appears at the top-right of the board square. Click a prisoner-containing piece to select it for normal movement. Right-click or long-press for icon-only **Execute** (skull) and **Release** (white flag) controls; hover for labels. These queue private decisions, including on even rounds, and **Reset Plans** cancels them. Once plans resolve, releases and executions are announced in the combat log and applied **before movement**. The remaining stack may still move that round; the scheduled prisoner cannot also unmerge or transfer. Release returns units to their original player through 3-round re-entry without routed penalties, waiting if no square is free; an eliminated original player's units stay stationary. Prisoners remain alive for death objectives until executed. In multiplayer these decisions are submitted with the owner's committed plan. Choices for newly captured units still belong to the battle winner and resolution waits for their decisions.

## Alliances and war

Everyone starts at war. Each player card shows public ⚔️ wars and 🤝 alliances
with colored player balls, separated by `|` when wars are present. The gray
handshake remains visible even when there are no allies. During planning,
the button next to another player's name opens **Declare War** / **Request Allegiance**;
the current relationship is grayed out and unselectable. Incoming requests highlight
the sender's diplomacy button; click it to accept or decline in the adjacent popup.
Each pair allows only one initiation per round,
including declined requests; Reset Plans and unlocking do not undo diplomacy.

Committed players can still answer requests, and resolution waits until
all requests are answered and everyone has committed. The host can skip disconnected
players, declining pending requests involving them. New games reset relationships;
reconnecting preserves them.

Allies can share ordinary squares without fighting or merging across owners.
Their smaller, overlapping icons remain separate armies: click or long-press the
square to control only your own stack. Same-player arrivals still merge normally.
Allies cannot enter each other's Tower squares. Direct allies share fog vision
and can see each other's forest troops; vision does not chain through friends
of friends; an adjacent Bishop can also detect enemies in forests.

Accepting an alliance immediately releases both players' prisoners belonging to
the other, including captives in retreating armies. They use the normal released
prisoner retreat process and return after three rounds without routed penalties.
Queued actions involving those prisoners are cancelled; other prisoners stay held.

Allies fight together against common enemies, keeping their own survivors and
experience. A player allied with both opponents stays neutral; complex encounters
resolve compatible allied sides and then any remaining hostile pairs. Former allies
still on the same square fight during resolution unless they move apart.

Joint winners unanimously choose the castle owner and separately choose who
handles prisoners. Each ally votes on their own device. Disagreement offers **Re-decide** or **Declare War**, which overrides the
round lock and immediately resumes fighting for the spoils. The agreed prisoner
custodian then uses the normal Prisoner/Execute controls. Non-owners of a captured
castle stay on their original siege squares, fighting immediately if an enemy has
taken that square. Votes survive online reconnects; resolution waits for agreement
or war. Resource ownership, objectives, and victory conditions are not shared.

## Resource exchanges

Click the **⇄ Exchange resources** icon to the left of another player's diplomacy
button. Set how many of each resource you give
and request. You may trade with enemies as well as allies, and either side may
give nothing (but the entire proposal cannot be empty).
Each amount is shown beside the owner's available stock, with insufficient amounts
highlighted in red. A private stockpile is shown as `?` instead.
The compact proposal form starts directly with the table: a red down arrow marks
**You give**, and a green up arrow marks **They give**. Type amounts into the small
number fields or use the larger **−** and **+** buttons to adjust them by one.

Both players must hold the full outgoing amounts when the proposal is sent and
accepted. Resources stay spendable while waiting; an unaffordable acceptance
transfers nothing and leaves the proposal available to decline. Accepted exchanges
are immediate and cannot be undone by Reset Plans. Received resources go to the
capital Castle, or the player's King then Queen if there is no capital.

The sender's exchange icon is highlighted for incoming requests; click it to
view the proposal below the icon and accept or decline, even while committed.
Exchange forms and requests stay below the button; the page scrolls to make room
when needed, and the popup itself scrolls if its contents are too tall. Click outside
or press Escape to dismiss an exchange without sending or responding. Senders can open
their pending exchange from the same icon and cancel it, but must unlock to propose or cancel. Unanswered exchanges
block resolution; timer expiry and skipping disconnected participants decline
them. Each pair can have one pending exchange, with multiple completed deals per
round independently of alliance/war locks. Reconnecting preserves requests; new
games clear them. In a separate panel below the clock, incoming exchanges show the sender's
color, resources received (↓) and given (↑), and accept/decline buttons.
Terms stay private to participants and the authoritative host.

The **⇄** button beside Lucky Cards, mercenaries, and the shop sends one
broadcast exchange to every other active, non-eliminated player. It is
independent of individual exchanges; a player can have one broadcast pending
at a time and can reopen the button to cancel it. The sender must hold the
offered resources when proposing; recipients need not be able to afford the
request until they accept. The first valid acceptance completes the exchange
and withdraws the offer from everyone else. A decline affects only that
recipient. Broadcasts are optional, do not block resolution, and expire when
the round resolves or the planning timer expires. Bots may respond as usual.

## Objectives

Each active player receives **three randomly assigned permanent objectives** from eleven types; all three positive objectives are distinct. Every main objective, including Defendor and Pacifist, is worth +6 to +12 points. **Expansionist** requires a sole lead in provinces, **Richest** a sole lead in gold, **Powerful** a sole lead in living combat units, and **Executioner** a sole lead in pieces executed. These lead objectives are stealable: ties or losing the lead revoke their points. Only executions of captured prisoners count for Executioner. Eliminated players do not compete; armies include retreating units but exclude Towers and prisoners. **Monopolist** randomly assigns two distinct resource types and requires control of every province containing a site of either type. If either assigned type has no sites, the objective cannot be completed. Different players can complete monopolies for different resource pairs at the same time. **Builder** requires personally upgrading three Castles and three resource sites. Progress is shown as separate Castle and resource counters and remains credited even if you later lose them. **Homewrecker** scores while its named opponent is a Horde with no Towers, regardless of who took them or whether the opponent is eliminated; regaining a Tower revokes the reward. It is not assigned without an active opponent. **Plotter** names an active opponent whose starting King and Queen must both be dead or held prisoner by you; all duplicate royals of either type must meet that condition, and a royal held by someone else does not count. It is not assigned if no opponent starts with both a King and Queen. Objective points update at round end with their conditions rather than accumulating repeatedly. Losing a starting King, starting Queen, or capital applies a permanent −6-point penalty each.

**Pacifist** is assigned to at most one player and is never paired with Homewrecker. It starts completed and is worth its assigned +6 to +12 points. Attacking another player, including starting a siege on their Tower, outside a province you own permanently removes the points. Fighting rebels, defending (including a sally), simultaneous collisions and swaps, and encountering enemies concealed by fog or forest do not fail it. Towers remain visible even when their garrisons are concealed.

In the multiplayer host's lobby, set the points to win and points for defeat independently (positive and negative whole numbers respectively). The defaults are 24 and −24. Players at or below the defeat threshold are permanently defeated together. Reaching the victory threshold wins; simultaneous winners share victory. King death alone does not eliminate a player, and the last remaining player must still reach the victory threshold. If everyone is defeated, the match is a draw. Resource production for the completed round happens before score-based elimination.

Custom setups are unrestricted sandboxes: no King/Queen/Tower requirements or tower-spacing checks apply. Missions requiring absent units are omitted; Monopolist may be assigned even when either assigned resource type has no sites. Random assignments may make the normal winning score unattainable. Multiplayer guests receive only their own objective list; the authoritative host holds all lists, just as it holds all plans.

### Missions

Each active player privately receives three random missions at the start. Newly issued missions award permanent points by difficulty: **Low +1, Medium +2, High +3**, using the categories in the mission table. Previously issued missions retain their assigned rewards. At round resolution, completed missions earn their points and move to the badge's completed list. Every 12 rounds, the last unfinished mission is removed and new missions are added to the top: one for no completions, two for one, and three for two or more, or whenever the entire list was completed. If no mission was completed during a cycle, a permanent −2 penalty applies, unless no missions were available that entire cycle. Failed missions remain on the list until removed; other unfinished missions carry over. Missions may repeat, and targets selected from the current map can become impossible. The badge also shows currently completed permanent objectives, whose points can still be revoked.

Mission types and targets use score-weighted randomness to help balance the game. Hostile missions favor higher-scoring opponents and their units, Towers, resource sites, and provinces; restraint, siege-cancellation, and prisoner-release missions favor helping lower-scoring opponents. Relative to the mission recipient, the relevant target's selection weight rises linearly from 1 at equal scores to 5 at a 10-point gap, capped there. Each score-weighted mission-pool entry uses its targets' average weight, then selects its target by weight, so the bias is not multiplied twice. Weights use current total points only when new missions are issued, without changing existing missions, rewards, or refresh timing.

Defensive missions are available only when an opponent has a relevant active hostile mission carried over from the previous cycle. This includes direct targets, player-wide attacks, and threats to assets in the same province. Qualifying defenses have twice the normal selection weight. At game start there are no previous missions, so these defenses are unavailable. Completed, failed, removed, and newly generated missions do not create threats in the same refresh. See the mission table in [Features and corner cases](FEATURES_AND_CORNER_CASES.md) for eligibility and the full weighting rules.

Missions can require fighting a named player or unit, eliminating a named enemy King or Queen, protecting your King or a castle, holding a named enemy King or Queen prisoner for eight consecutive rounds, raiding a specified player's resource site on four non-consecutive round-ends, moving selected units or all mobile units into provinces you own, holding a Queen or King in a specified Tower for six consecutive rounds, or holding a Pawn or Horse there for six consecutive rounds, or holding a named unit in a specified province. The capture round does not count for prisoner holds; losing custody resets the streak. Hold missions require 4–8 consecutive completed rounds unless otherwise specified; leaving resets the streak. Fallback of all units includes units recruited later and requires no mobile combat units to be retreating. Protection missions also include avoiding attacks by a named player or raids on a specified owned site. They succeed if still intact when they reach the last position at refresh; the next unfinished mission is then removed. The relevant attack, raid, unit loss, or loss of the site fails the mission. Hostile battles, simultaneous collisions, and starting a siege count as attacks; an unopposed prisoner capture does not. A raid turn counts when an eligible Pawn or Horse occupies the site at round-end, even if resource production fails. Resource-gifting missions are not currently offered.

Use the magnifying glass on a mission to highlight its current target square(s) without removing fog or revealing their contents. Unit and Tower targets are tracked as they move; a player-only target points to that player's current capital, if any. Province targets highlight the province, and a fallback-all mission highlights your current mobile units. The highlight disappears on board redraw.

## Game modes

The main menu offers:

- **Multiplayer** – one browser per player. One player creates a room and shares the 5-letter code; others join, the creator picks 2–16 players subject to the starting-position limits and starts. Everyone plans in secret and locks in (a locked plan can be unlocked until the last player locks in); then the round resolves: move, merge, battles. Cancel Siege is a planned action resolved with movement, and a simultaneous Sally Out then fights the cancelling catapult.

  The host can fill any open non-host slot with **Add bot**, or remove it again before starting. Bots run in the host's browser; no external AI service is used. They automatically choose agreement provinces, respond to alliance and exchange requests and auctions, and make capture and allied-spoils decisions. They plan after all surviving human players commit, or at the planning deadline, using their own missions, objectives, resources and player-visible board. Movement goals are scored together by reward, mission deadline and progress, route length, visible enemy strength and estimated battle odds; risk is weighted more heavily for royal or otherwise protected stacks, and armies make soft commitments to goals to reduce redundant pursuit. A Powerful objective raises the bot's minimum estimated odds for voluntary attacks and increases its caution around visible threats in proportion to its points, helping it preserve its lead objective. Expansionist castle goals adapt to public province standings, favoring a near-term lead over distant deficits and reducing their priority while already ahead. Visible threats to castles and Royals gain priority when Defendor, capital-loss, Clean Dynasty, or Royal-death points are at stake; active `lose` goals temper castle defense. While Defendor or capital-loss penalties are active, bots also keep one uninvolved non-Royal combat unit in each relevant Castle while other units pursue objectives. Named-unit holds and selected-unit fallback missions move only their assigned units from mixed stacks; Castle-hold missions likewise send only named or eligible garrison units when splitting is legal. For named-unit province and nearby holds, the estimate discounts a streak that would be interrupted on the first step; raid turns accumulate separately. For legacy single-production raid missions, bots keep an eligible raider on the target site until production when the mission can still be scored. For castle garrison missions, bots retain an eligible defender and stop pursuing that mission when one is already present; a Royal heading to an unfilled garrison does not divert to unrelated goals. Bots also weigh purchase priorities, mercenary bids and battle-card opportunities. They avoid sallies when the castle entrance or attacker strength cannot be observed. Bots weigh prisoner missions and Bounty before deciding whether to keep or execute a capture, use Bishops to scout for Plotter targets, and reinforce visibly threatened royals or important castles. An intact Pacifist objective or no-attack mission also suppresses hostile special actions against its targets. Their rule-based strategy is approximate, not a human-level opponent, and does not cover every mission or action. Bots do not participate in private chat. The host must remain connected while they play.
  Attack coordination keeps a reserve for uncertain outcomes: it suppresses another pursuit of the same goal only after an immediate, fully observed attack clears the bot's normal battle threshold by 20 percentage points. It does not combine distant approaches or assume an opponent will stay put.
  Units already satisfying a return or enemy-province entry mission wait for round-end scoring, unless emergency Royal safety takes precedence; other stack members can still split away.
  An expiring last movement mission contributes no goal value when optimistic arrival would be after refresh; carryover missions remain eligible. Named hold goals still account for progress maintained by the first step. Travel estimates do not guarantee completion through rest, rivers, sieges, battles, or simultaneous changes. Representative multi-round progression and conflict scenarios for all 31 current and legacy mission kinds are checked through host sanitization and normal resolution on 12x12 boards; this is not exhaustive coverage of every setup.
  Bots ignore completed or failed missions and missions in expired or not-yet-started batches when choosing movement, diplomacy, or prisoner actions. Active carryover missions remain eligible. An own mobile army on a route can be an intermediate merge step, including at an occupied castle gate; bots replan from the merged army next round rather than treating friendly armies as permanent obstacles. They do not use river-transitioning armies or siege participants as intermediate merge targets.
  Production upgrade priorities include both yield and current shortages. Bots evaluate trade amounts with diminishing returns and reserve gold for Richest, food needed by vulnerable provinces, and Food and Wood required for each planned new siege. They save Stop Sign unless an observed hostile combat stack threatens a Castle, Royal, or protected unit, and respect no-attack constraints when choosing a target. Already-triggered attack, capture, and legacy raid missions no longer direct movement or alone justify breaking or refusing an alliance; bots avoid alliances that would bypass an unscored manual prisoner release. Pawn mercenaries favor placements that do not slow a mobile stack, while still reinforcing urgent defenses.

  Bots seek Food when their stocks cannot cover vulnerable provinces, and may offer a modest material surplus in exchange. They make at most one offer during their planning preparation, decline exchanges that deplete protected reserves or offer insufficient value, and refill the hungriest provinces again when Food arrives. A bot waits for its outstanding direct offer to be answered before committing; the normal planning deadline still clears unanswered offers. Visible besiegers of friendly Castles are high-priority targets for relief armies, subject to normal movement restrictions, mission constraints, and estimated combat odds. Bots also send eligible armies against visible hostile combat stacks occupying a directly allied player's province, with higher priority near an allied Castle or resource site. They do not rely on allied orders or hidden forces, and normal mission restrictions and combat-odds checks still apply; unfavorable fights can prevent a successful defense.

  Bots also respond to visible hostile raiders on their own resource sites, especially Food sites when supplies are low. Field armies may abandon a less important raid to recover production; a threatened Castle may send troops through its gate while retaining a garrison if the remaining defenders can withstand observed nearby threats. Uninspectable hostile occupants are treated as possible raiders, but concealed units are not detected. Normal mission restrictions, Pawn rest, gates, sieges and combat-risk estimates still apply.

  Horde bots prioritize raiding productive non-allied sites, weighing travel, production chance and upgrades, and shortages of Food and Wood for sieges. They keep collecting when useful but can pursue urgent missions, better sites, or an affordable opportunity to recover a Tower. They do not seek ordinary raid income without a free King or Queen to store it, including one in retreat. Decisions use visible information and do not guarantee a safe siege.
  Developers can run `node scripts/bot-benchmark.js --seed baseline-v1 --samples 4 --size 12 --baseline tests/bot-benchmark-baseline.json` to compare seeded isolated hold missions against a small recorded baseline. Results report per-case sample sizes and intervals, completion timing, and paired changes; four scenarios share each seed, so the aggregate cases are not independent. Movement is simulated rather than host-validated or resolved, with no opponent, battles, economy, diplomacy, or win rate. This is a regression aid, not a measure of overall bot strength.
  For multi-turn raid missions, bots consider credited raid turns and minimum travel time before pursuing a mission that would be removed at the next refresh. For legacy production raids, they also consider whether production can occur after arrival and before removal; they may still raid the site for ordinary resource needs. They also stop scoring named-unit province and nearby hold destinations when an expiring last mission cannot finish after travel and any streak reset; missions that carry over remain eligible. A prisoner-holding mission similarly needs time to capture its target and hold it for eight full rounds, and an earlier custody streak does not survive recapture. For stay-still missions, they keep the unit stationary when the streak can still finish or the mission currently carries over; an interrupted streak needs a reset round. These estimates are not guarantees of completion and can change as mission order and circumstances change.

  For castle garrison missions, travel that takes more than one round resets an existing hold streak. Bots account for that reset and the route length before pursuing a last mission that would expire at refresh. An arrival this round can preserve the streak. Estimates remain optimistic about rest and future changes.
  Richest bots weigh gold-site production probability, upgrades, and interval against their own Gold reserves and public-score deficit; productive hostile Castles may be targeted for control. Existing route and visible-combat safety checks still apply.
  Powerful recruitment value reflects the bot's own observed combat and retreating units, the last scored Powerful status, and public score standings; hidden opponent army counts are never inferred. Food reserved for vulnerable-province refills and planned sieges is not spent on recruitment. Units have no separate Food upkeep.
  Harass targets a visibly inspectable hostile combat stack, preferring visible threats to friendly Castles, Royals, and protected units. If no such legal target is visible, the bot keeps the card rather than guessing at concealed contents. Rally Home prioritizes the expected combat and mission value returned per round saved, including named protection goals. Watchtower favors unseen squares that reveal more hostile-province territory, based only on public ownership and the bot's own vision. Incite Rebellion prefers visible empty hostile gate squares, otherwise favoring squares next to visible hostile armies; Pacifist and no-attack constraints still apply.

  Bots keep their own embarking, disembarking, and arriving stacks stationary while the river transition is in progress; prisoner actions remain available. Route and deadline estimates do not yet account for all river delays.

  For legacy Bounty objectives, bots estimate the remaining royal custody time before choosing between that objective and an expiring kill or release mission. When the mission can wait, they prefer to score Bounty first; the estimate does not anticipate future losses or changes to mission order.

  Bots also avoid proposing or accepting an alliance that would release their best-progressing Bounty royal before the objective scores, unless another held royal has at least as much custody time. They consider their own retreating armies as well as the board; an already completed Bounty does not prevent an alliance.

  Bots propose one-for-one trades from surplus resources toward an observed shortage, while reserving food for vulnerable provinces, Food and Wood for planned sieges, and resources needed for urgent defense. They accept only trades that preserve those reserves and do not reduce their estimated resource value. For allied spoils, they favor a result that advances their active Castle or prisoner objectives; otherwise they choose the lowest public scorer. When votes conflict, they concede to a human choice, or to the first participant in an all-bot disagreement.

  Card use follows the bot's available information: Burglar targets only a non-allied opponent whose stockpile is visible, and General Taxes is saved unless all active opponents' balances are visible and no alliance with the bot or active no-attack constraint would be affected. Information-only cards that the bot does not use to plan (Spyglass, Expose Ambition, and Steal Mission Plans) are retained; Intercept Messenger remains excluded.

  Other Lucky Cards are used only when their tested target policy finds a legal use: Good Harvest Season needs a hungry owned province, Force March needs a useful planned move, Prisoner Release needs an eligible captive, and Rally Home or Bishop's Veil needs a strategically useful retreating army or threatened Bishop. Battle cards are saved unless visible battle information predicts a meaningful improvement; concealed opponents are not read from host battle state and are treated as uncertain.

  - The creator's browser is the authority (dice, resolution, and manual or automatic battle progression) and must stay open. Each winner controls their own capture choices. Others can reload and rejoin with the same code.
  - Uses the Supabase project configured below as a relay. Pending plans are visible to their player and the host, not other guests.
  - During a match, use the envelope on another player's card to open a private chat. The envelope highlights for unread messages; history is kept only in the current page session and is cleared when returning to the lobby or reloading. Both players must be connected to send.
  - For custom starting positions, the host selects **Custom placement → Place Pieces / Load Setup**, places all players' pieces or loads a saved setup, then clicks **Use Placement** to return to the lobby and **Start Game** when everyone is connected. Saved setups must use the same players as the room; changing the player count clears the selected placement. **Back to Lobby** discards unconfirmed edits. Guests receive the host's starting board, including stacks and unit levels; the room stays open during editing.

## Free hosting (GitHub Pages)

Push the repository to GitHub, then **Settings → Pages → Deploy from branch → `main` / root**. Share `https://<user>.github.io/<repo>/` (`index.html` redirects to the game). Netlify Drop or Cloudflare Pages work the same way: upload the folder as-is.

## Supabase multiplayer setup

The Supabase client is included via a pinned CDN script; no npm installation or
build step is needed.

1. Create a project at [Supabase](https://supabase.com/dashboard) and wait for it
   to finish provisioning.
2. In the project dashboard, enable anonymous sign-ins under **Authentication →
   Sign In / Providers → Anonymous**. Anonymous users do not need an email or
   password.
3. Copy the project URL and **publishable** API key from the project's Connect
   dialog or API settings into `js/supabase-config.js`. A legacy `anon` key also
   works. These values are public in a GitHub Pages app; **never use a secret
   key, `service_role` key, database password, or personal access token** there.
4. Open **SQL Editor → New query** in the project dashboard. Copy the complete
   contents of `supabase/multiplayer.sql` into the editor and click **Run**.
   The script creates the room, connection, mailbox, and turn tables, their
   row-level security policies and functions, and adds the two notification
   tables to the `supabase_realtime` publication. Run it once in a new project;
   it is not an upgrade script for pre-existing tables of the same name.
   Then run `supabase/private-messaging.sql` and `supabase/intercept-messenger.sql`
   in that order. Existing projects with private messaging already installed
   only need to run `supabase/intercept-messenger.sql` once if not already installed.
   Existing projects must also run `supabase/16-player-connections.sql` to allow
   up to 15 guests; new projects already get that limit from `multiplayer.sql`.
5. Serve the site over HTTPS (for example via GitHub Pages). Guest sessions are
   stored per browser tab, so reloading the same tab keeps its session while
   clearing tab storage or closing the tab can lose it.
6. Open the hosted game on separate devices or in separate browser sessions.
   The host selects **Multiplayer → Create Room** and shares the code; other
   players use **Join Room**. The host picks the player count and starts the game.

Supabase recommends CAPTCHA and rate limits to mitigate anonymous sign-in abuse.
This application does not yet include a CAPTCHA widget; enabling CAPTCHA
before adding a widget and passing its token to `signInAnonymously` will cause
guest sign-in to fail. See the [anonymous sign-in documentation](https://supabase.com/docs/guides/auth/auth-anonymous)
and [CAPTCHA guide](https://supabase.com/docs/guides/auth/auth-captcha).

The host maintains the authoritative game state, checks the submitted plans,
and resolves the turn when all active players are locked in. The database stores
submitted plans and relays host snapshots; it does not run or recover the game
if the host closes the tab. Realtime notifications trigger mailbox checks, with
polling as a fallback. A connection is marked disconnected after its heartbeat
expires (about 45 seconds); suspended mobile tabs can therefore disconnect.

The room code is an invitation, not a strong password. Anyone who knows it can
try to join an open slot, and the host can inspect pending plans. The host can
also modify game state, so this is not an anti-cheat system. Keep the Supabase
project's security policies and quotas under review before opening it publicly:
anonymous sign-in and database traffic can be abused and can incur costs.
Messages are deleted once delivered; turn records are removed when the room
closes. Abandoned rooms are cleaned up opportunistically when a new room is
created, after 24 hours. Supabase anonymous user accounts are not automatically
deleted; follow Supabase's guidance for cleaning up old anonymous users.
Private chat is delivered directly to its recipient rather than through the host's
browser, and its mailbox is readable only by its recipient under the database
policies. Intercept Messenger additionally delivers copies to the card user while
active; the host authorizes card use and can technically inspect activations.
It is not end-to-end encrypted; the Supabase project operator can
access stored messages. Pending messages are removed after delivery or when the
room closes.

## Structure

- `PaxNonCerta.html` - page structure and game controls
- `styles.css` - all presentation styles
- `js/game-state.js` - centralized mutable game state
- `js/map-geometry.js` - seeded Voronoi polygons, Delaunay neighbors, and graph distances
- `js/allied-resolution.js` - allied combat sides and castle/prisoner agreements
- `js/objective-rules.js` - permanent objectives, reversible scoring, and score-based outcomes
- `js/game.js` - game rules, rendering, input handling, and collision resolution

The project intentionally uses classic scripts instead of a bundler so the existing double-click workflow remains unchanged. New features should add state to `GameState`, keep DOM-independent rules in the corresponding rule scripts, and integrate UI and round flow through `status-ui.js` and `game.js` rather than adding more mutable global variables.
