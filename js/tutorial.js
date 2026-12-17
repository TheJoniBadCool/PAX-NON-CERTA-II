// Offline lessons use normal planning, purchases, diplomacy and resolution.
const Tutorial = (() => {
    const $ = id => document.getElementById(id);
    let active = false;
    let lessonIndex = 0;
    let stepIndex = 0;
    let steps = [];
    let scene = null;
    let timer = null;
    let scheduled = false;
    let entering = false;
    let completed = false;
    let lastEvent = null;
    let highlighted = [];
    let savedNames = [];
    let coachDrag = null;
    const square = ([r, c]) => `#board > .square:nth-child(${r * gameState.boardSize + c + 1})`;
    const at = (position, player = 1) => getPieceAt(...position, player);
    const planned = () => gameState.plans[0].length > 0;
    const isVisible = element => Boolean(element && element.getClientRects().length &&
        !element.closest('.hidden') && (!element.checkVisibility || element.checkVisibility()));
    const visible = selector => {
        const element = document.querySelector(selector);
        return isVisible(element);
    };
    const step = (cue, text, targets, done, enter = null) => ({ cue, text, targets, done, enter });
    const tap = (selector, cue, text) => step(cue, text, () => [selector],
        () => lastEvent?.type === 'click' && lastEvent.target.closest(selector));
    const inspect = (position, text = 'Right-click / hold: see units.') =>
        step('☝ ⏱ → ♟', text, () => [square(position)],
            () => visible('#piece-tooltip') && tooltipAnchor?.join() === position.join());
    const select = position => step('☝ → ♞', 'Tap your army.', () => [square(position)],
        () => gameState.selectedSquare?.join() === position.join());
    const move = (position, text = 'Tap the glowing neighbor: plan a move.') =>
        step('♞ → ◇', text, () => [square(position)], planned);
    const commit = (done = () => gameState.round > scene.round) =>
        step('✓ → ♞ ⇄ ♟', 'Commit: both sides resolve together.', () => [
            '#btn-finish-plan', '#btn-start-battle:not(.hidden)', '#btn-proceed-battle:not(.hidden)',
            '#capture-choices button', '#battle-lucky-cards button'
        ], done);
    const shop = () => step('🛒', 'Tap your shop.', () => ['#resource-purchases-p1 > summary'],
        () => $('resource-purchases-p1').open);
    const cards = () => step('🃏', 'Open your private cards.', () => ['#lucky-cards-p1 > summary'],
        () => $('lucky-cards-p1').open);
    const purchase = (action, done, text) => step('☝ → ＋', text,
        () => [`[data-purchase="${action}"]:not(:disabled)`], done);
    const handUsed = type => !gameState.luckyCards[0].some(card => card.type === type);
    const card = type => step('🃏 → ✨', `Tap ${LUCKY_CARD_TYPES[type].label}.`,
        () => ['[data-lucky-select]', '[data-lucky-use]'],
        () => handUsed(type) || pendingBoardLuckyCard?.type === type);
    const targetCard = (type, targets, text) => step('🃏 → ☝', text, () => {
        if (pendingBoardLuckyCard?.type === type) return targets();
        if (!$('lucky-cards-p1').open) return ['#lucky-cards-p1 > summary'];
        const held = gameState.luckyCards[0].find(entry => entry.type === type);
        return held ? [`[data-lucky-select="${held.id}"]`] : [];
    }, () => handUsed(type));

    function addArmy(position, player, types, id) {
        const contents = types.map((type, index) => createUnit(player, type, `${id}-${index}`));
        const piece = { id, player, type: getMergedPieceType(contents), contents };
        putPieceAt(...position, piece);
        return piece;
    }

    function giveCard(type) {
        gameState.luckyCards[0].push({ id: `practice-card-${gameState.nextLuckyCardId++}`, type });
    }

    function buildScene() {
        cancelBattleProgress();
        cancelBoardLuckyCardSelection();
        gameState.reset();
        gameState.seaEnabled = false;
        gameState.planningTimeSeconds = 0;
        gameState.multiplayer = true;
        gameState.victoryPoints = 999;
        gameState.defeatPoints = -999;
        startNewGame(PLAYERS.map((_, index) => index < 2), null, 12, 'pax-tutorial-v1');
        gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
        gameState.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
        gameState.provinceResources = Array(16).fill(null);
        const map = getTerritoryMap();
        const province = 5;
        const positionOf = cell => [Math.floor(cell.id / 12), cell.id % 12];
        const cells = map.cells.filter(cell => getProvinceIndex(...positionOf(cell), 12) === province);
        // Find a simple five-territory path in one province, independent of polygon shape.
        const findPath = path => {
            if (path.length === 5) return path;
            for (const next of getTerritoryNeighbors(...path[path.length - 1])) {
                if (getProvinceIndex(...next, 12) !== province ||
                    path.some(position => position.join() === next.join())) continue;
                const result = findPath([...path, next]);
                if (result) return result;
            }
            return null;
        };
        const path = cells.map(cell => findPath([positionOf(cell)])).find(Boolean);
        if (!path) throw new Error('Tutorial map has no connected practice route.');
        const [home, a, b, c, d] = path;
        for (let index = 0; index < 16; index++) {
            const position = index === province ? home :
                positionOf(map.cells.find(cell => getProvinceIndex(...positionOf(cell), 12) === index));
            const player = index === 15 ? 2 : 1;
            const tower = addArmy(position, player, ['r'], `practice-castle-${index}`);
            const gate = index === province ? a : getTerritoryNeighbors(...position)
                .find(next => getProvinceIndex(...next, 12) === index);
            if (!gate) throw new Error('Tutorial castle has no gate.');
            tower.contents[0].gate = [gate[0] - position[0], gate[1] - position[1]];
            tower.contents[0].resourceStockpile = Object.fromEntries(RESOURCE_TYPES.map(({ key }) => [key, 30]));
        }
        const castle = at(home);
        castle.contents.push(createUnit(1, 'k', 'practice-king'), createUnit(1, 'n', 'practice-horse'));
        const army = addArmy(a, 1, ['n'], 'practice-army');
        gameState.capitalTowerIds[0] = castle.contents[0].id;
        gameState.capitalTowerIds[1] = 'practice-castle-15-0';
        gameState.eliminated = PLAYERS.map((_, index) => index >= 2);
        gameState.provinceFood = Array(16).fill(6);
        gameState.provinceFoodOwners = getProvinceOwners(gameState.board);
        refreshResourceTotals();
        return { home, a, b, c, d, castle, army, province, round: 1 };
    }

    function enemyCastle() {
        const tower = addArmy(scene.b, 2, ['r', 'p'], 'practice-enemy-castle');
        tower.contents[0].gate = [scene.a[0] - scene.b[0], scene.a[1] - scene.b[1]];
        return tower;
    }

    function siege(timerValue = 0, defending = false) {
        if (defending) {
            removePieceAt(...scene.a, scene.army.id);
            addArmy(scene.a, 2, ['p'], 'practice-besieger');
            gameState.sieges = [{ id: 'practice-siege', towerSquare: scene.home, towerTimer: 6,
                startedRound: 1, attackers: [{ pieceId: 'practice-besieger', player: 2,
                    sourceSquare: scene.a, timer: timerValue }] }];
        } else {
            enemyCastle();
            scene.army.contents = [createUnit(1, 'p', 'practice-siege-pawn')];
            scene.army.type = 'p';
            gameState.sieges = [{ id: 'practice-siege', towerSquare: scene.b, towerTimer: 6,
                startedRound: 1, attackers: [{ pieceId: scene.army.id, player: 1,
                    sourceSquare: scene.a, timer: timerValue }] }];
        }
    }

    const lessons = [
        { title: '1 · Move & simultaneous turns', setup() {}, steps: () => [
            select(scene.a), move(scene.b), commit(),
            step('♞ ✓', 'Your move resolved. The bot held position.', () => [square(scene.b)],
                () => at(scene.b)?.id === scene.army.id)
        ] },
        { title: '2 · Routes & reset', setup() {}, steps: () => [
            select(scene.a), move(scene.b),
            step('◇ → ◇ → ◇', 'Tap again: trace a future round.', () => [square(scene.c)],
                () => gameState.movementPaths[0].some(path => path.steps.length >= 2)),
            step('✕ → ↶', 'Reset clears orders and future routes.', () => ['#btn-clear-plan'],
                () => !planned() && !gameState.movementPaths[0].length)
        ] },
        { title: '3 · Castle gates & split armies', setup() {
            removePieceAt(...scene.a, scene.army.id);
        }, steps: () => [
            inspect(scene.home),
            step('♜ → ♞', 'Tap the Horse inside your castle.', () => ['[data-held-index="2"]'],
                () => !btnChooseDestination.disabled),
            tap('#btn-choose-destination', '♞ → ◇', 'Choose a destination.'),
            move(scene.a, 'Exit through the glowing gate.'), commit(),
            step('♜ ↔ ♞', 'The castle stays. Selected units leave.', () => [square(scene.home), square(scene.a)],
                () => Boolean(at(scene.a)))
        ] },
        { title: '4 · Merge friendly armies', setup() {
            addArmy(scene.b, 1, ['b'], 'practice-friend');
        }, steps: () => [
            select(scene.a),
            step('♞ → ♝', 'Tap the friendly army.', () => [square(scene.b)],
                () => visible('#merge-prompt')),
            step('♞ ＋ ♝', 'Confirm the merge.', () => ['#btn-merge-confirm'], planned),
            commit(), step('♞♝ ✓', 'One stack, two units.', () => [square(scene.b)],
                () => getPieceContents(at(scene.b)).length === 2)
        ] },
        { title: '5 · Pawn rest & Force March', setup() {
            scene.army.type = 'p';
            scene.army.contents = [createUnit(1, 'p', 'practice-pawn')];
            gameState.round = 2;
            scene.round = 2;
            giveCard('force-march');
        }, steps: () => [
            cards(), card('force-march'),
            targetCard('force-march', () => [square(scene.a)], 'Even round: give this Pawn one move.'),
            select(scene.a), move(scene.b), commit()
        ] },
        { title: '6 · Terrain, scouting & inspection', setup() {
            scene.army.contents.push(createUnit(1, 'b', 'practice-scout'));
            addArmy(scene.b, 2, ['n', 'q'], 'practice-forest-enemy');
            gameState.biomes[scene.b[0]][scene.b[1]] = 'forest';
            gameState.biomes[scene.c[0]][scene.c[1]] = 'hill';
            gameState.biomes[scene.d[0]][scene.d[1]] = 'mountain';
        }, steps: () => [
            inspect(scene.b, 'Right-click / hold: your Bishop reveals forest units.'),
            tap('#btn-close-piece-tooltip', '♝ → 👁', 'Close the inspected army.'),
            select(scene.a),
            tap(square(scene.d), '⛰ → ⛔', 'Mountains block movement.'),
            tap(square(scene.c), '🌲 ⛰ → 🛡', 'Forest / settled hills give defenders +25%.')
        ] },
        { title: '7 · Rivers & boats', setup() {
            gameState.riversEnabled = true;
            gameState.biomes[scene.b[0]][scene.b[1]] = 'river';
        }, steps: () => [
            select(scene.a), move(scene.b, 'Tap the river: prepare a boat.'), commit(),
            step('♞ → ⛵ ⏳', 'Commit once more: the boat enters the river.',
                () => ['#btn-finish-plan'], () => Boolean(at(scene.b))),
            select(scene.b), move(scene.c, 'Tap land: prepare to disembark.'), commit(() => gameState.round >= 4),
            step('⛵ → ♞ ⏳', 'Commit again: disembarking takes one round.',
                () => ['#btn-finish-plan'], () => gameState.round >= 5)
        ] },
        { title: '8 · Battle, bonuses & dice', setup() {
            addArmy(scene.b, 2, ['n'], 'practice-defender');
            giveCard('inspiring-speech');
        }, steps: () => [
            select(scene.a), move(scene.b, 'Tap the enemy: plan an attack.'),
            step('✓ → ⚔', 'Commit to meet the rehearsed defender.', () => ['#btn-finish-plan'],
                () => visible('#clash-overlay')),
            step('🃏 → ＋10%', 'Play Inspiring Speech before rolling.',
                () => ['#battle-lucky-cards button'], () => handUsed('inspiring-speech')),
            step('⚔ → 🎲', 'Start: strength sets odds, dice decide.', () => ['#btn-start-battle'],
                () => visible('#btn-proceed-battle') || Boolean(gameState.pendingCapture)),
            step('⛓ / ☠ → →', 'Choose captives if shown, then Proceed.',
                () => ['#capture-choices button', '#btn-proceed-battle'], () => gameState.round > 1)
        ] },
        { title: '9 · Prisoners: release & execute', setup() {
            scene.army.contents.push({ ...createUnit(2, 'p', 'practice-captive'),
                originalPlayer: 2, prisonerOf: 1 });
        }, steps: () => [
            inspect(scene.a),
            step('⛓ → 🕊', 'Release the captive: a three-round return.',
                () => ['[data-prisoner-index][data-action="release"]'], planned),
            commit(), step('⛓ → ↩', 'Released units enter their owner’s retreat queue.',
                () => ['#retreat-p2'], () => gameState.retreating[1].some(entry => entry.released))
        ] },
        { title: '10 · Retreats & Routed', setup() {
            queueRetreat(1, [createUnit(1, 'n', 'practice-retreater')], scene.b);
            giveCard('rally-home');
        }, steps: () => [
            cards(), card('rally-home'),
            targetCard('rally-home', () => ['[data-lucky-retreat]'], 'Tap the retreating army: return sooner.'),
            commit(), step('↩ → ♞ 🛡↓', 'Back on the board; Routed weakens it for six rounds.',
                () => ['#card-p1'], () => !gameState.retreating[0].length)
        ] },
        { title: '11 · Resources & recruitment', setup() {}, steps: () => [
            shop(), purchase('pawn-spear', () => gameState.provinceRecruitmentUsed.some(Boolean),
                'Buy a Spear Pawn: resources become troops.'),
            step('♜ ＋ ♟', 'Recruits appear inside the selected castle.',
                () => ['#resources-p1'], () => gameState.resources[0].food < 450)
        ] },
        { title: '12 · Armour & castle upgrades', setup() {}, steps: () => [
            shop(), purchase('armour', () => getResourceBearingUnits(1).some(({ unit }) =>
                getUnitLevel(unit, 'armour') > 0), 'Buy armour: +5% strength per level.'),
            shop(),
            purchase('castle', () => gameState.builderProgress[0].castles.length > 0,
                'Upgrade a castle: stronger walls, longer sieges.')
        ] },
        { title: '13 · Resource sites & raiding', setup() {
            gameState.provinceResources[scene.province] = {
                type: 'gold', row: scene.b[0], column: scene.b[1], productionChance: 100,
                productionUpgraded: false
            };
        }, steps: () => [
            step('☝ ⏱ → ⛏', 'Right-click / hold the gold site.',
                () => [`${square(scene.b)} .province-resource`],
                () => visible('.board-resource-popup [data-purchase="resource"]')),
            purchase('resource', () => gameState.builderProgress[0].resources.length > 0,
                'Upgrade production: one becomes two.'),
            step('♞ → 💰', 'Close the popup; occupy sites to collect / raid.',
                () => ['.board-resource-popup button[aria-label="Close resource information"]', square(scene.a)],
                () => gameState.selectedSquare?.join() === scene.a.join()),
            move(scene.b), commit()
        ] },
        { title: '14 · Province food & rebellion', setup() {
            gameState.provinceFood[scene.province] = 2;
        }, steps: () => [
            inspect(scene.home),
            purchase('province-food', () => gameState.provinceFood[scene.province] === 3,
                'Spend Food: refill one step. Zero means rebellion.'),
            tap('#round-clock', '🌾 ↓ 4 · 8 · 12', 'Province food falls every four rounds.')
        ] },
        { title: '15 · Alliances & shared vision', setup() {}, steps: () => [
            tap('#diplomacy-actions-p2 summary', '🤝', 'Open the bot’s diplomacy.'),
            step('🤝 → ✓', 'Request an alliance. This bot accepts.',
                () => ['[data-diplomacy-action="request"]'], () => arePlayersAllied(1, 2)),
            tap('#diplomacy-p1', '🤝 → 👁 ＋ ⚔', 'Allies share sight and fight common enemies.')
        ] },
        { title: '16 · Resource exchanges', setup() {}, steps: () => [
            step('⇄', 'Open an exchange with the bot.',
                () => ['#diplomacy-actions-p2 [data-trade-action="propose"]'],
                () => visible('#resource-trade-modal')),
            step('💰 1 → 🌾 1', 'Set one Gold to give and one Food to receive.',
                () => ['[name="give-gold"]', '[name="receive-food"]'],
                () => document.querySelector('[name="give-gold"]')?.valueAsNumber === 1 &&
                    document.querySelector('[name="receive-food"]')?.valueAsNumber === 1),
            step('⇄ → ✓', 'Send: the bot accepts this exact exchange.',
                () => ['#resource-trade-form [type="submit"]'],
                () => gameState.resources[0].gold === 449 && gameState.resources[0].food === 451)
        ] },
        { title: '17 · Lucky Cards & targets', setup() { giveCard('immobilize'); }, steps: () => [
            cards(), card('immobilize'),
            targetCard('immobilize', () => ['#card-p2'], 'Tap the bot: stop movement for two rounds.'),
            cards(),
            purchase('lucky', () => gameState.luckyCards[0].length > 0,
                'Buy a random card from any category.'),
            cards(),
            tap('[data-lucky-help]', '🃏 ⚔ · 🤝 · 💰', 'Open the visual catalog: every card and its effect.')
        ] },
        { title: '18 · Prepare a siege', setup() {
            enemyCastle();
            scene.army.type = 'p';
            scene.army.contents = [createUnit(1, 'p', 'practice-siege-pawn')];
        }, steps: () => [
            select(scene.a),
            step('♟ → ♜', 'Tap the enemy castle through its gate.',
                () => [square(scene.b)], () => visible('#btn-prepare-siege')),
            step('🌾 ＋ 🪵 → 🏹', 'Prepare Siege: costs one Food and one Wood.',
                () => ['#btn-prepare-siege'], planned),
            commit(), step('🏹 ⏳', 'The catapult waits; stronger walls take longer.',
                () => [square(scene.a)], () => gameState.sieges.length > 0)
        ] },
        { title: '19 · Storm a castle', setup() { siege(); }, steps: () => [
            inspect(scene.a, 'Tap / hold your ready catapult.'),
            step('🏹 0 → ⚔', 'Storm Castle: queue an assault.',
                () => ['#btn-storm-castle'], planned), commit()
        ] },
        { title: '20 · Leave siege & Sally Out', setup() { siege(2); }, steps: () => [
            inspect(scene.a, 'Tap / hold your catapult.'),
            step('🏹 → ↶', 'Leave Siege consumes this round.',
                () => ['#btn-cancel-siege'], planned), commit(),
            step('♜ → ⚔', 'Now defend: open your besieged castle.', () => [square(scene.home)],
                () => visible('#btn-sally-out'), () => { siege(2, true); updatePlayerCards(); renderBoard(); }),
            step('♜ → ♟', 'Sally Out: attack the besieger from inside.',
                () => ['#btn-sally-out'], planned), commit(() => gameState.round > 2)
        ] },
        { title: '21 · Mercenary companies', setup() {
            gameState.round = 3;
            scene.round = 3;
        }, steps: () => [
            tap('#mercenaries-p1', '⚔ ＋ 💰', 'Open mercenaries on a purchase round.'),
            step('💰 → ⚔', 'Hire an available company. The bot declines the auction.',
                () => ['[data-mercenary-action="start"]:not(:disabled)',
                    '[data-mercenary-action="accept"]:not(:disabled)'],
                () => Boolean(gameState.mercenaryAuction) || gameState.mercenaryContracts.length > 0),
            step('⚔ ⏳ → ✓', 'The bot declines. Wait for the auction countdown.',
                () => ['#mercenary-overlay'],
                () => gameState.mercenaryContracts.some(contract => contract.player === 1)),
            step('⚔ → ♞', 'Tap a highlighted army to place the company.',
                () => ['#board .sq-mercenary-target', '[data-mercenary-action="place"]'],
                () => gameState.mercenaryContracts.some(contract => contract.player === 1 && !contract.pendingPlacement))
        ] },
        { title: '22 · Objectives, missions & clock', setup() {}, steps: () => [
            tap('#objectives-list', '🎯 → ★', 'Permanent objectives score victory points.'),
            tap('#temporary-objectives-list', '📜 → ★', 'Missions refresh every twelve rounds.'),
            tap('#round-clock', '◴ → 12 → ↻', 'The clock tracks food, mercenaries and missions.'),
            tap('#completed-goals > summary', '🏅', 'Completed goals are kept here.')
        ] },
        { title: '23 · Board & game controls', setup() {}, steps: () => [
            step('☝ ↕ → 🔍', 'Wheel / pinch to zoom the board.', () => ['#board'],
                () => $('board-map').style.transform !== scene.navigation),
            tap('#btn-toggle-combat-log', '📜', 'Show the combat log.'),
            tap('#btn-edit-names', '👤', 'Names can be edited during a match.'),
            tap('#btn-cancel-names', '✓', 'Close names.'),
            tap('#btn-rules', '📖', 'The full rules are always available.')
        ] },
        { title: '24 · Fog of war & watchtowers', setup() {
            gameState.board.forEach((row, r) => row.forEach((entry, c) => {
                if (getProvinceIndex(r, c, 12) !== scene.province &&
                    getPieceAt(r, c, 1)) setPiecesAt(r, c, []);
            }));
            const fog = getFogVisibility(1);
            scene.hidden = getTerritoryMap().cells.map(cell =>
                [Math.floor(cell.id / 12), cell.id % 12]).find(([r, c]) => !fog[r][c] && !gameState.board[r][c]);
            if (!scene.hidden) throw new Error('Tutorial has no fogged territory.');
            addArmy(scene.hidden, 2, ['q'], 'practice-hidden-enemy');
            giveCard('watchtower');
        }, steps: () => [
            cards(), card('watchtower'),
            targetCard('watchtower', () => [square(scene.hidden)], 'Tap the fog: a watchtower reveals nearby armies.'),
            step('👁 → ♛', 'Hidden enemy revealed. Vision is not ownership.',
                () => [square(scene.hidden)], () => getVisiblePieces(...scene.hidden, 1).length > 0)
        ] },
        { title: '25 · Execute prisoners', setup() {
            scene.army.contents.push({ ...createUnit(2, 'p', 'practice-captive'),
                originalPlayer: 2, prisonerOf: 1 });
        }, steps: () => [
            inspect(scene.a),
            step('⛓ → ☠', 'Execute: queue the captive’s death.',
                () => ['[data-prisoner-index][data-action="execute"]'], planned),
            commit(), step('☠ ✓', 'Executed prisoners leave play permanently.',
                () => ['#dead-p2'], () => gameState.deadPieces[1].some(unit => unit.id === 'practice-captive'))
        ] },
        { title: '26 · Incoming requests & war', setup() {
            const error = applyDiplomacyAction(1, 0, 'request');
            if (error) throw new Error(`Tutorial request: ${error}`);
        }, steps: () => [
            step('🤝 → ✓', 'Accept the bot’s incoming alliance.',
                () => ['#pending-alliance-list [data-diplomacy-action="accept"]'],
                () => arePlayersAllied(1, 2)),
            commit(),
            tap('#diplomacy-actions-p2 summary', '🤝 → ⚔', 'Next round: open diplomacy again.'),
            step('🤝 → ⚔', 'Declare War: the alliance ends immediately.',
                () => ['[data-diplomacy-action="war"]:not(:disabled)'], () => !arePlayersAllied(1, 2))
        ] },
        { title: '27 · Scoring & victory', setup() {
            gameState.objectives[0] = [{ kind: 'richest', points: 6, completed: false,
                label: 'Richest: hold the most Gold' }];
            gameState.scores[0] = 0;
            gameState.missionBatches = Array(PLAYERS.length).fill(null);
            gameState.victoryPoints = 6;
        }, steps: () => [
            tap('#objectives-list', '💰 → ★6', 'You hold the most Gold. Reach six points to win.'),
            step('✓ → 🏆', 'Commit: objectives are scored after resolution.',
                () => ['#btn-finish-plan'], () => gameState.phase === 'GAME_OVER'),
            step('★6 → 🏆', 'Victory! Your normal games use the lobby’s score limit.',
                () => ['#gameover-title'], () => visible('#gameover-modal'))
        ] },
        { title: '28 · Choose starting provinces', setup() {
            gameState.phase = 'STARTING_POSITION';
            gameState.startingPosition = 'agreement';
            gameState.board.forEach((row, r) => row.forEach((entry, c) => {
                const tower = getSquarePieces(entry).find(isTowerPiece);
                if (!tower) { setPiecesAt(r, c, []); return; }
                tower.player = REBEL_PLAYER_ID;
                tower.contents = getPieceContents(tower).filter(unit => unit.type === 'r')
                    .map(unit => ({ ...unit, player: REBEL_PLAYER_ID }));
                setPiecesAt(r, c, [tower]);
            }));
            const error = chooseStartingProvince(1, 15) || confirmStartingProvince(1);
            if (error) throw new Error(`Tutorial province choice: ${error}`);
        }, steps: () => [
            step('☝ → 🗺', 'Tap a province. The bot already chose its own.',
                () => [`#starting-position-board > .square:nth-child(${scene.home[0] * 12 + scene.home[1] + 1})`],
                () => gameState.startingProvinces[0] === scene.province),
            step('🗺 → ✓', 'Confirm: your first castle becomes your capital.',
                () => ['#btn-confirm-starting-position'], () => gameState.phase === 'PLANNING'),
            step('♜ ★', 'Ready! Provinces now control ownership and visibility.',
                () => [square(scene.home)], () => at(scene.home)?.player === 1)
        ] }
    ];

    const lessonGuidance = [
        {
            goal: 'Move an army and learn when planned actions actually happen.',
            steps: [
                'Selecting an army shows its legal destinations. You are choosing which force to command, not moving it yet.',
                'Armies move one territory across a shared edge. Queue this move to reposition your force; touching only at a corner does not count as adjacency.',
                'Commit locks your orders. In multiplayer, everyone plans privately and the whole round resolves together when all players are ready. This practice bot holds its position.',
                'Your army now occupies the destination. Use movement to reach resources, defend castles or approach enemies; movement alone does not claim a province.'
            ]
        },
        {
            goal: 'Plan a multi-round route, then learn how to change your mind.',
            steps: [
                'Select the army you want to send on a longer journey. Routes belong to that army and remain private to you.',
                'The first arrow is the move due this round. It still needs commitment before the army changes position.',
                'Each extra adjacent destination adds a later round to the route, not extra movement this round. Rest turns are inserted automatically; newly blocked steps turn yellow.',
                'Reset clears your queued orders and future routes so you can replan. It does not refund purchases or undo cards, diplomacy or completed exchanges.'
            ]
        },
        {
            goal: 'Send troops out of a castle while leaving its defence in place.',
            steps: [
                'A castle is a stationary Tower holding units. Its unit list lets you choose a detachment instead of ordering the whole garrison.',
                'Choose the Horse to send only that unit out. You can select several movable units together; Towers themselves cannot leave.',
                'Choose destination switches from selecting units to selecting where that detachment will go. The remaining units stay inside.',
                'Castles have only one passable gate, marked by an arrow. Exits, entries, merges and transfers must use that neighboring territory.',
                'Commit to carry out the split and exit. It consumes the selected units’ action for this round, so you cannot move them twice.',
                'You now have a field army and a separate castle garrison. Splitting lets you scout or reinforce elsewhere without abandoning every defender.'
            ]
        },
        {
            goal: 'Combine friendly units into one army for easier movement and stronger battles.',
            steps: [
                'Select your Horse army as the force that will join the nearby Bishop. Only units with the same owner merge.',
                'Moving onto a friendly army asks for confirmation rather than starting a battle. Allies with different owners share ordinary territories as separate armies.',
                'Confirm to queue the merge. The participating pieces are committed for the round; Cancel would let you choose another destination.',
                'The merge happens during resolution. Friendly arrivals combine before hostile armies fight, allowing reinforcements to contribute together.',
                'Both units are now in one stack. The Bishop adds scouting and battle support; open the unit list later to split them again. A Pawn or prisoner in a stack can impose rest-turn movement limits.'
            ]
        },
        {
            goal: 'Move a Pawn on an even round by spending a Force March card.',
            steps: [
                'This scenario starts on round 2. Pawns normally initiate moves only on odd rounds, so an ordinary move is unavailable; your card hand contains an exception.',
                'Force March grants one eligible Pawn- or prisoner-containing stack one move this even round. It is a single-use card, not a permanent movement upgrade.',
                'Target your Pawn stack to give it that one move. Force March cannot bypass Stop Sign or the waiting period when embarking or disembarking.',
                'Now select the affected Pawn to see its legal destinations. The exception applies only to the targeted stack.',
                'Queue one adjacent move. Normal adjacency and terrain restrictions still apply; Force March does not allow a jump across the map.',
                'Commit to use the move this round. The card is already spent and Reset Plans will not restore it; future even rounds need another exception.'
            ]
        },
        {
            goal: 'Recognize terrain restrictions and use a Bishop to inspect concealed enemies.',
            steps: [
                'Enemy forces in forests are hidden unless your non-prisoner Bishop is adjacent. This Bishop also lets you inspect the revealed army’s units before deciding whether to attack.',
                'Close the list to return to planning. Inspection gathers information without issuing an attack or using a unit’s move.',
                'Selecting your army shows where it can legally move. Terrain and shared edges matter more than how close two icons look.',
                'The mountain is impassable, including for returning retreaters. This tap demonstrates the obstacle; it does not queue a move there.',
                'A stationary forest defender gains +25% terrain strength. Hill defenders need to have held the territory throughout the previous round; arriving there alone does not immediately earn the bonus.'
            ]
        },
        {
            goal: 'Cross between land and river while accounting for boat waiting rounds.',
            steps: [
                'Choose the land army that will embark. Rivers require a transition into a boat rather than an ordinary land move.',
                'Target the adjacent river to prepare embarkation. The units initially wait on the bank instead of entering the river immediately.',
                'Resolve the preparation round. While transitioning, the boat cannot move, split or transfer, even with Force March.',
                'One more resolved round lets the boat enter the river automatically if the destination is available. If entry is blocked, it stays on the bank and retries.',
                'Select the boat once it has entered the river. Boats can move along adjacent river territories without Pawn or prisoner even-round rest.',
                'Choose adjacent land to disembark. Riverbank crossings end traced routes, so the next part of your journey must be planned separately.',
                'Resolve the landing move. The boat reaches land but the units are not yet ready to move as a normal land army.',
                'Resolve the waiting round to finish disembarking. A transitioning defending boat suffers a win-odds penalty; fighting entirely on a river uses equal win chances.'
            ]
        },
        {
            goal: 'Initiate a battle, improve your odds and understand the outcome.',
            steps: [
                'Select your attacking army. Compare its units with the defender before committing; a stronger army improves your chance but usually does not guarantee victory.',
                'Target the enemy territory to queue an attack. Battles can also result from opposing swaps or multiple hostile armies arriving together.',
                'Commit to resolve the encounter. The battle window pauses resolution so participants can review bonuses and use eligible battle cards.',
                'Inspiring Speech adds +10% morale to your side for this battle. Use it before the roll starts; it is consumed and cannot be recovered with Reset Plans.',
                'Start rolls the battle. Army size, royal support, weapon matchups, armour, experience and eligible defence affect the odds; casualties are determined separately.',
                'If you win custody of defeated casualties, choose Prisoner or Execute. Other defeated survivors retreat; winners can also lose units. Proceed finishes this battle and resumes resolution, regardless of which side won.'
            ]
        },
        {
            goal: 'Release a captured enemy rather than keeping it in your army.',
            steps: [
                'Open the stack to find the chained captive. Prisoners keep their original colors, do not fight and cannot provide combat bonuses.',
                'Release queues the captive’s return to its original owner. It is a planning order, so Reset Plans can cancel it before resolution.',
                'Commit to apply the release before movement. Your remaining army can still carry out a legal movement order in the same round.',
                'Released units wait three rounds in their owner’s retreat queue and return without Routed penalties. They may wait longer if there is no valid free re-entry territory.'
            ]
        },
        {
            goal: 'Bring a retreating army back sooner without mistaking it for a fully recovered force.',
            steps: [
                'The army in your player panel survived a defeat and is waiting off the board. Open your cards to find Rally Home.',
                'Rally Home sets one retreating army’s return timer to zero. It does not teleport the army immediately or remove its penalties.',
                'Choose the highlighted retreating army, not a field stack. It will attempt normal re-entry after this round resolves.',
                'Commit to process re-entry. The army needs a free passable territory near its battle location; if none is available, it continues waiting.',
                'Returned battle survivors remain Routed for six playable rounds. Each Routed stack reduces strength by 20% and adds 25 percentage points to casualty risk, up to three stacks; merging does not clear it.'
            ]
        },
        {
            goal: 'Spend stored resources to reinforce a castle.',
            steps: [
                'Your stockpile pays for recruitment, upgrades, cards and sieges. Practice gives you extra resources; normal games start with zero and require production, raids or exchanges.',
                'A Spear Pawn costs 2 Food, 1 Gold and 1 Stone. Choose an enabled castle-specific purchase; recruitment is limited to once per province per round. Spear Pawns counter Horses in battle.',
                'The recruit appears immediately inside the chosen castle and its cost leaves your stockpile. Use the gate to deploy it later; Reset Plans never undoes recruitment.'
            ]
        },
        {
            goal: 'Improve individual troops and castle defences using resources.',
            steps: [
                'Open the shop during unlocked planning. Disabled purchases show unmet requirements such as resources, unit eligibility or upgrade limits.',
                'Armour improves the selected unit: each level adds 5% strength and reduces its casualty risk by 5%, up to level 3. It does not upgrade every unit in the army.',
                'Return to the shop for a separate castle upgrade. Purchases take effect immediately and remain paid even if you reset your movement orders.',
                'Castle upgrades strengthen stationary garrison defence and lengthen siege timers: assault/garrison timers are 3/6 normally, 4/8 at level 1 and 6/12 at level 2. They can also advance a Builder objective.'
            ]
        },
        {
            goal: 'Improve a resource site and position an army to collect from it.',
            steps: [
                'The site popup shows production chance and output. This practice gold site succeeds at 100%; most normal sites can fail their independent production check.',
                'Spend 2 Stone, 2 Wood, 2 Food and 1 Gold to upgrade output from one to two per successful check. A site can be upgraded once; this increases quantity, not its chance.',
                'Select your field army after closing the popup. A non-prisoner Pawn or Horse occupying a site can collect it through raiding; merely being nearby is not enough.',
                'Move onto the site to be there at production time. This site is in your own province, so this lesson practices positioning; hostile-site raiding redirects new production without changing province ownership or stealing existing stores.',
                'Combat resolves before resource production, so you must still occupy the site when its check happens. Allies of a province owner never raid or block it; ordinary production goes to a castle in that province.'
            ]
        },
        {
            goal: 'Keep province food above zero to prevent losing castles to rebellion.',
            steps: [
                'Open the castle’s food control. Province food is a six-step meter shared by the province, distinct from the Food resource in your stockpile.',
                'Spend 1 stored Food to restore one meter step. At zero, the province’s Towers become rebel-owned, occupants retreat and prisoners are released; keeping a reserve prevents this loss.',
                'Food drops after production on rounds 4, 8 and 12, repeating each cycle. Low-food warnings appear at two steps or fewer, so plan refills before the next decrease.'
            ]
        },
        {
            goal: 'Make an ally for shared information and cooperation without sharing victory.',
            steps: [
                'Diplomacy controls belong to the other player’s panel. Everyone starts at war, and a relationship can normally change only once per pair per round.',
                'Request Allegiance asks the other player to accept an alliance. This rehearsed bot accepts; human opponents may decline. Diplomacy is immediate and Reset Plans cannot undo it.',
                'Direct allies share vision and can combine against common enemies, but keep separate armies, resources, objectives and scores. Only same-owner units merge; you cannot enter an allied Tower.'
            ]
        },
        {
            goal: 'Exchange surplus resources for something you need.',
            steps: [
                'You can propose an exchange to any active player, including an enemy. The terms are private to the participants and host; a pending individual exchange blocks round resolution.',
                'Enter whole-number amounts: give 1 Gold and ask for 1 Food. Either side can be zero, but not both; each player must already hold their outgoing resources.',
                'Send for the other player’s approval. This bot accepts your offer: both sides transfer immediately or neither does. Resources are not reserved while pending, and incoming resources cannot fund outgoing amounts.'
            ]
        },
        {
            goal: 'Use a targeted card and learn how to obtain more cards.',
            steps: [
                'Your Lucky Card hand is private. You can hold cards indefinitely and use each once when its rules permit.',
                'Stop Sign targets another player and blocks movement-related actions for this round and the next. Choose the card first, then its recipient.',
                'Target the bot’s player panel. Its queued movement and attacks are cancelled, but defence and passive siege timers continue; repeated Stop Signs refresh rather than stack duration.',
                'Reopen your hand to buy another card. Used cards are gone permanently; resetting plans cannot recover them.',
                'Choose Military, Diplomacy / Intrigue or Resources / Upgrades. Each category has its own cost and grants a random card with equal chances within that category; duplicates are possible.',
                'Open your hand again to inspect the purchase. Buying a card does not automatically play it, so you can save it for a useful later round.',
                'The catalog explains every card’s targets, timing and effect. Read the description before spending: some cards need a board territory, a player, a specific unit or a battle.'
            ]
        },
        {
            goal: 'Besiege a defended castle instead of trying to move directly inside.',
            steps: [
                'Select the army containing a non-prisoner Pawn. A Pawn enables siege deployment; the army must be at the enemy castle’s marked gate.',
                'Target the enemy Tower to open siege preparation. The castle is stationary, so its gate controls where an attack can be launched.',
                'Starting a new siege costs 1 Food and 1 Wood. Deployment is allowed even on Pawn rest rounds; additional stacks joining that siege do not pay the starting cost again.',
                'Commit to deploy the catapult. The army stays at its source territory and waits while the assault timer decreases instead of fighting immediately.',
                'At assault timer zero you may Storm Castle. A separate garrison timer eventually causes defender losses; upgrades lengthen both timers, and defenders may Sally Out before you are ready.'
            ]
        },
        {
            goal: 'Turn a ready siege into an assault that can conquer the castle.',
            steps: [
                'This scenario starts with an assault timer of zero. Open your catapult’s actions; the besieger still needs a non-prisoner Pawn at the gate.',
                'Storm Castle queues a battle against the garrison and is allowed on even rounds. Ready allied besiegers may support the assault under the normal siege rules.',
                'Commit, start the battle and finish any capture decisions before proceeding. Victory conquers the Tower, which can change province ownership; dice and casualties still use the normal rules.'
            ]
        },
        {
            goal: 'Learn when to withdraw a siege and how defenders can counterattack.',
            steps: [
                'Open the attacking catapult to choose withdrawal. Leaving can save an army that is exposed or needed elsewhere.',
                'Leave Siege uses the catapult’s action for this entire round. It is not an immediate extra move; a later route can begin in a future round.',
                'Commit to withdraw. If the defender also orders Sally Out this round, that counterattack can still fight the cancelling catapult.',
                'The scenario now switches to defence. Open your own besieged castle to command its non-Tower garrison; a besieged Tower cannot split or transfer units out normally.',
                'Sally Out sends eligible defenders to fight the besieger while the Tower itself stays behind. It can be ordered on an even round and may stop an assault before it happens.',
                'Commit and resolve the counterattack. Surviving defenders return inside if the catapult survives; defeated casualties may be captured, so leaving the protection of the walls carries risk.'
            ]
        },
        {
            goal: 'Hire a temporary mercenary and attach it to one of your forces.',
            steps: [
                'Mercenary companies open on specific rounds: A from 3, B from 6, C from 9 and D from 12, repeating every twelve rounds. Their availability and Gold requirements appear in the shop.',
                'Starting a hire is binding and costs at least 6 Gold. Other players may join and bid up the price; this practice bot declines so you can learn uncontested hiring.',
                'Wait for the invitation countdown to finish. A contested hire proceeds to bidding; an uncontested hire still waits for the response window rather than granting a unit immediately.',
                'Place the company in an eligible owned army or castle. Contracts last twelve rounds including the purchase round; mercenaries cannot gain armour or XP and rout instead of dying or being captured.'
            ]
        },
        {
            goal: 'Choose strategic priorities that earn points instead of fighting without a purpose.',
            steps: [
                'Your permanent objectives are private and vary by player. Each lists a condition and point value; many depend on maintaining a lead and can lose their points when that condition stops being true.',
                'Missions are smaller private tasks with permanent success points. The list refreshes every twelve rounds; a cycle with no successes can incur a penalty, so check targets and deadlines.',
                'The clock tracks the twelve-round cycle, food decreases and mercenary opportunities. Resource-production timing is configured separately; use the tooltip to plan purchases and travel.',
                'Completed goals are kept here so you can review progress. Reaching the victory score is the aim; being the last surviving player or killing a King is not automatically a win.'
            ]
        },
        {
            goal: 'Use interface tools to inspect the map and understand what happened.',
            steps: [
                'Zoom helps select small territories and inspect crowded armies. Mouse wheel or touch pinch changes only your local view; pan the board to look elsewhere without issuing orders.',
                'The combat log records movement, battles and other events. Showing or hiding it does not erase history or change the game.',
                'Names identify commanders throughout the match. During multiplayer each human may edit only their own name; it is shared with the room.',
                'Cancel closes the editor without saving a name change. Editing a name is separate from planning movement or changing player color.',
                'Open the rules when you need exact restrictions, costs or battle formulas. The tutorial demonstrates important actions, but the full guide covers additional cases.'
            ]
        },
        {
            goal: 'Reveal a distant enemy without confusing information with territorial control.',
            steps: [
                'Fog hides armies beyond your current sight. Open the Watchtower card supplied for this lesson to scout a place your troops cannot currently see.',
                'Watchtower places a hidden observation post on a chosen territory. It reveals the area within two graph steps for twelve rounds.',
                'Choose the highlighted fogged territory. The card can target anywhere on the board and does not require sending a unit there first.',
                'The enemy army is now visible, but you have not attacked it or captured its province. Ownership depends on Towers; extra sight provides information for later decisions.'
            ]
        },
        {
            goal: 'Remove a prisoner permanently and understand how execution differs from release.',
            steps: [
                'Open the stack containing the chained enemy Pawn. Prisoners cannot fight but count as alive for relevant objectives until they are executed.',
                'Execute queues a death for this existing captive. It can count toward an Executioner objective; unlike release, the unit will not return to its owner.',
                'Commit to perform the execution before movement. Reset Plans could cancel the queued choice beforehand, but resolution makes it permanent.',
                'The executed unit appears in its original owner’s dead list rather than a retreat queue. Removing prisoners may also remove movement restrictions they imposed on your stack.'
            ]
        },
        {
            goal: 'Respond to an incoming alliance, then learn how to end it legally.',
            steps: [
                'Incoming requests appear below the clock and can be accepted or declined even after committing. Accepting shares vision immediately and releases both sides’ prisoners belonging to the other.',
                'Resolve a round to pass the relationship lock. Each pair normally gets only one diplomacy action per round, even if a request was declined.',
                'Open diplomacy in the new round to change the relationship. An unlocked plan is required to initiate a request or declare war.',
                'Declare War ends the alliance immediately, removes shared sight and allows hostile encounters. Former allies still sharing a territory may fight during resolution unless they move apart; Reset Plans will not restore peace.'
            ]
        },
        {
            goal: 'Win by satisfying an objective and reaching the score threshold.',
            steps: [
                'This scenario sets victory to 6 points and gives you a 6-point Richest objective. You need a positive, untied Gold lead; ordinary games use the lobby’s threshold and several private objectives.',
                'Commit to complete the round. Scoring happens after movement, battles, retreats and resource production, so changing conditions during resolution can affect whether points count.',
                'You reached the threshold and won. Simultaneous winners share victory; many permanent-objective points can be revoked when conditions change. A dead King or being the last player alive is not an automatic game end.'
            ]
        },
        {
            goal: 'Choose a starting province and establish your capital before planning begins.',
            steps: [
                'Gentleman’s Agreement lets players choose unclaimed starting provinces. The bot already claimed a different one; your first choice determines where your main army starts.',
                'Confirm locks your choice. Play waits for everyone to confirm; your chosen province’s existing castle becomes yours and receives the starting army.',
                'Your capital is marked with a star. Province ownership requires all its Towers to belong to you and affects sight, food and production. Losing your capital replaces it with another owned Tower; with none, you become a Horde.'
            ]
        }
    ];

    lessons.forEach((lesson, index) => { lesson.guidance = lessonGuidance[index]; });

    const explain = (action, explanation) => ({ ...action, explanation });
    const review = (selector, cue, text, explanation) => explain(tap(selector, cue, text), explanation);
    function insertLessonsBefore(title, additions) {
        const index = lessons.findIndex(lesson => lesson.title === title);
        if (index < 0) throw new Error(`Missing tutorial insertion point: ${title}`);
        lessons.splice(index, 0, ...additions);
    }

    function rehearseBotMove(from, to) {
        const viewer = gameState.turnIndex;
        gameState.turnIndex = 1;
        selectBoardPiece(...from, at(from, 2));
        handleSquareClick(...to);
        scene.botPlans = gameState.plans[1].slice();
        if (!scene.botPlans.length) throw new Error('Tutorial bot could not rehearse its movement.');
        gameState.plans[1] = [];
        gameState.turnIndex = viewer;
        gameState.selectedSquare = null;
        gameState.selectedPieceId = null;
        gameState.validMoves = [];
        gameState.tracingPathId = null;
    }

    insertLessonsBefore('2 · Routes & reset', [
        {
            title: 'Private planning & simultaneous movement',
            goal: 'See two armies move in the same round rather than taking alternating turns.',
            setup() {
                addArmy(scene.c, 2, ['n'], 'practice-moving-bot');
                rehearseBotMove(scene.c, scene.d);
            },
            steps: () => [
                review(square(scene.c), '♞ ⇄ ♞', 'Tap the bot before planning.',
                    'Both players plan from the same current board. The bot has rehearsed a move to the next territory, but its orders are not displayed in your private plan arrows. Humans can change their orders until resolution starts.'),
                explain(select(scene.a), 'Select your own army. The opponent does not get a separate movement turn after yours; both sides will leave their starting positions during the same resolution.'),
                explain(move(scene.b), 'Queue your move while the bot is still shown at its starting territory. A planned arrow is an intention, not a moved piece; the opponent may also move elsewhere.'),
                explain(commit(), 'Commit your private orders to start resolution. All armies depart, friendly arrivals merge, and hostile encounters fight. The bot moves from its source to its rehearsed destination in this same round.'),
                explain(step('♞ ⇄ ♞ ✓', 'Both armies reached their destinations.',
                    () => [square(scene.b), square(scene.d)],
                    () => at(scene.b)?.id === scene.army.id && at(scene.d, 2)?.id === 'practice-moving-bot'),
                'You and the bot each moved one shared-edge step. You may order several different armies in a round, or commit no moves. In online play, commitment can be unlocked until resolution begins.')
            ]
        },
        {
            title: 'Simultaneous collisions & interceptions',
            goal: 'Understand why moving into an apparently empty territory can still cause a battle.',
            setup() {
                addArmy(scene.c, 2, ['n'], 'practice-colliding-bot');
                rehearseBotMove(scene.c, scene.b);
            },
            steps: () => [
                explain(select(scene.a), 'The middle territory starts empty, but the opponent can secretly aim for it too. You must think about where enemies can move, not only where they currently stand.'),
                explain(move(scene.b), 'Both armies will target this territory. Neither gets priority for clicking first: hostile arrivals collide after simultaneous movement.'),
                explain(commit(), 'Resolve the shared destination and fight the battle. Direct enemy swaps can also be intercepted; moving into a stationary enemy likewise causes a clash. Use Start, capture choices if shown, then Proceed.'),
                review('#round-clock', '⚔ → ◴', 'The clash is finished; check the new round.',
                    'One side may hold the destination while defeated survivors retreat. A planned attack is not guaranteed to meet its original target if that target moves away; friendly arrivals combine and allied armies stay separate.')
            ]
        }
    ]);

    const pieceRoles = [
        {
            type: 'p', title: 'Pawn: infantry, raids & sieges',
            goal: 'Use cheap infantry to occupy resource sites and threaten castle gates.',
            role: 'Pawns are counted fighting units and the only troops that enable starting a siege. They can raid resource sites, but ordinary movement, attacks and splits are restricted to odd rounds; a whole stack containing a Pawn normally rests on even rounds.',
            weakness: 'Sword, Spear and Archer Pawns keep the same one-edge movement and rest rules; their weapons change matchups, not movement range. An unarmed Pawn gets no weapon-counter bonus. Force March is an even-round exception, not a permanent upgrade.'
        },
        {
            type: 'n', title: 'Horse: mobile cavalry',
            goal: 'Use cavalry to move every round, raid resources and counter vulnerable infantry.',
            role: 'A Horse moves one shared-edge territory every round. It does not make an L-shaped chess jump. Horses count toward battle army size, can raid sites and are useful for scouting or fast reinforcement when not slowed by Pawns or prisoners.',
            weakness: 'Spear Pawns gain +20 percentage points per matched pair against Horses. Horses counter Archers by +20 and Sword Pawns by +10 per pair. A Horse alone cannot start a castle siege, and mountains still block it.'
        },
        {
            type: 'b', title: 'Bishop: scouting & support',
            goal: 'Use a Bishop to reveal enemy composition and support an infantry or cavalry army.',
            role: 'A Bishop moves one shared-edge territory each round, not diagonally across the map. It extends scouting, detects adjacent forest troops and enables inspection of eligible nearby enemy stacks, even when inside a castle or army.',
            weakness: 'Each Bishop adds +10% royal-support win bonus in ordinary mixed battles but does not count toward standard Pawn/Horse/Tower army size. In elite-only battles it counts normally and loses that royal bonus; escort it rather than assuming support equals infantry.'
        },
        {
            type: 'q', title: 'Queen: valuable army support',
            goal: 'Protect a valuable support unit while using it to strengthen a field army.',
            role: 'A Queen moves one shared-edge territory each round, not any distance as in chess. It adds +10% royal-support win bonus in standard mixed battles and may hold raid spoils when a player has no Tower and no King.',
            weakness: 'Queens do not count toward standard army size, but count in elite-only battles without the royal bonus. Starting royal survival and enemy royal capture can be objectives, so losing or surrendering one may matter more than losing ordinary infantry.'
        },
        {
            type: 'k', title: 'King: powerful support, not automatic victory',
            goal: 'Use the King’s battle support without treating its death as automatic elimination.',
            role: 'A King moves one shared-edge territory each round and adds +20% royal-support win bonus in standard mixed battles. It can hold raid spoils when you have no Tower. Keep it with counted troops to benefit from support without exposing it alone.',
            weakness: 'Kings do not count toward standard army size; elite-only battles count all elite units and omit royal bonuses. A King’s death can break a survival objective but does not automatically eliminate you. Victory and defeat depend on the score thresholds.'
        }
    ];
    insertLessonsBefore('3 · Castle gates & split armies', pieceRoles.map(role => ({
        title: role.title, goal: role.goal,
        setup() {
            scene.army.type = role.type;
            scene.army.contents = [createUnit(1, role.type, `practice-role-${role.type}`)];
        },
        steps: () => [
            explain(inspect(scene.a), role.role),
            review('#btn-close-piece-tooltip', '♟ → ◇', 'Close the list and prepare to move.', role.weakness),
            explain(select(scene.a), 'Select this unit to see its actual legal destinations. Every mobile piece uses the same shared-edge map movement; this is not standard chess movement, and touching only at a corner does not permit a move.'),
            explain(move(scene.b), 'Queue one adjacent move to reposition the unit. Mountains are impassable; Pawns and prisoner-containing stacks have rest restrictions, while a waiting river transition blocks all movement.'),
            explain(commit(), 'Commit to move the unit during simultaneous resolution. Pieces have strategic roles, not their own separate victory conditions: use them to meet your private objectives, protect provinces and obtain the resources your strategy needs.')
        ]
    })));
    insertLessonsBefore('3 · Castle gates & split armies', [{
        title: 'Tower: ownership, capital & garrison',
        goal: 'Understand why castles are the foundation of territory, resources and defence.',
        setup() {},
        steps: () => [
            explain(inspect(scene.home), 'Towers never move. A Tower-led stack is a castle that holds troops, recruits units and stores resources. Its arrow marks the only gate for entries, exits, transfers and sieges.'),
            review('#btn-close-piece-tooltip', '♜ ★', 'Close the list and inspect the capital marker.',
                'The starred Tower is your capital. If it is lost, another owned Tower becomes capital; with none you become a Horde. A King is not the capital, and losing a King does not automatically end the game.'),
            review(square(scene.home), '♜ → 🗺', 'Tap your castle’s province.',
                'A province belongs to you when all Towers in it are yours. This controls food, production and province sight. Occupying an empty territory alone does not claim the province; a defended Tower is strong but vulnerable to siege timers and food rebellion.'),
            review('#resources-p1', '♜ → 💰', 'Check the stores belonging to your castles.',
                'Your total resources combine eligible owned stores. Capturing a castle transfers its stored resources along with the Tower. Keep a combat garrison: stationary defended Towers gain +20% battle bonus, rising to +120% and +220% with wall upgrades.')
        ]
    }]);

    function battleExample(title, goal, setup, description) {
        return {
            title, goal, setup,
            steps: () => [
                explain(select(scene.a), description),
                explain(move(scene.b, 'Tap the enemy: compare a real battle.'), 'The highlighted target is an adjacent hostile army. Plan the attack, then inspect the actual battle window before starting the roll; the tutorial does not replace the normal odds calculations.'),
                explain(step('✓ → ⚔', 'Commit to open the battle comparison.',
                    () => ['#btn-finish-plan'], () => visible('#clash-overlay')),
                'Both sides resolve together. The battle window now shows the units and their real bonuses; reviewing it does not guarantee a favorable outcome.'),
                review('.battle-explanation > summary', '50% ＋ 🛡 − 🛡', 'Expand the battle odds and bonus rules.',
                    `${description} Two fighting sides normally start at 50% each: add your total bonus and subtract the enemy’s, capped at 1%–99%. A counted force facing only zero-count opponents can win at 100%. River fights instead use equal win chances.`),
                explain(step('⚔ → 🎲 → →', 'Start the battle, decide captures, then Proceed.',
                    () => ['#btn-start-battle', '#capture-choices button', '#btn-proceed-battle'],
                    () => gameState.round > 1),
                'Win odds choose the winner, not the exact survivors. Casualty rolls are separate; winners receive casualty protection and survivors gain experience up to level 3. At displayed win odds of at least 90%, winning Kings, Queens and Bishops gain extra casualty protection.')
            ]
        };
    }
    insertLessonsBefore('9 · Prisoners: release & execute', [
        battleExample('Battle odds: army size & royal support',
            'Read how counted army size and royal support change a real battle’s odds.',
            () => {
                scene.army.contents = ['n', 'n', 'k', 'q', 'b'].map((type, index) => createUnit(1, type, `practice-size-${index}`));
                addArmy(scene.b, 2, ['n'], 'practice-size-defender');
            },
            'Standard size counts Pawns, Horses and Towers, not Kings, Queens or Bishops. Here two Horses against one add +30% size, and King +20%, Queen +10% and Bishop +10% add +40% support: with no other bonus the attacker has 120% uncapped, displayed at 99%. Size examples: 3 vs 4 gives +5%; 2 vs 4 gives +35%; 1 vs 3 gives about +52%; 1 vs 4 gives +65%.'),
        battleExample('Battle bonuses: armour, XP, terrain & penalties',
            'Compare upgraded troops against a forest defender and identify the different bonuses.',
            () => {
                scene.army.contents[0].armour = 1;
                scene.army.contents[0].experience = 1;
                addArmy(scene.b, 2, ['n'], 'practice-terrain-defender');
                scene.army.contents.push(createUnit(1, 'b', 'practice-terrain-scout'));
                gameState.biomes[scene.b[0]][scene.b[1]] = 'forest';
            },
            'Each XP or armour level contributes +5% and reduces that unit’s casualty risk by 5%, up to level 3. The forest defender gains +25%; hills require holding the territory throughout the previous round. Inspiring Speech adds +10% morale. Routed subtracts average strength penalties, and defending boats in transition suffer a weighted 20-point penalty. Tower defence adds +20/+120/+220% with a stationary combat garrison.')
    ]);
    const counterExamples = [
        ['Spear Pawns counter Horses', 'p', 'spear', 'n', null,
            'Each Spear Pawn/Horse pair adds +20 percentage points to the Spear side. A Spear Pawn is a Lancer; all these units still count toward standard army size.'],
        ['Horses counter Archers', 'n', null, 'p', 'bow-and-arrow',
            'Each Horse/Archer pair adds +20 percentage points to the Horse side. Horses also gain +10 per pair against Sword Pawns; Archers gain +10 per pair against Spear and Sword Pawns.'],
        ['Sword Pawns counter Spears', 'p', 'sword', 'p', 'spear',
            'Each Sword Pawn/Spear Pawn pair adds +20 percentage points to the Sword side. The hard-counter triangle is Spears over Horses, Horses over Archers, and Swords over Spears.']
    ];
    insertLessonsBefore('9 · Prisoners: release & execute', counterExamples.map(([title, type, weapon, enemyType, enemyWeapon, description]) =>
        battleExample(title, 'Use weapon matchups to choose a favorable army instead of relying only on headcount.',
            () => {
                scene.army.type = type;
                scene.army.contents = [createUnit(1, type, 'practice-counter')];
                if (weapon) scene.army.contents[0].pawnWeapon = weapon;
                const enemy = addArmy(scene.b, 2, [enemyType], 'practice-counter-enemy');
                if (enemyWeapon) enemy.contents[0].pawnWeapon = enemyWeapon;
            },
            `${description} Every matching attacker/defender pair counts independently: two counters versus two targets apply four bonuses. Other unit types do not dilute this. Unarmed Pawns have no counter class, and river battles ignore matchup bonuses for winner selection.`)));

    insertLessonsBefore('11 · Resources & recruitment', [{
        title: 'Production: chances, timing & delivery',
        goal: 'Receive real production and understand why resource income is not guaranteed every round.',
        setup() {
            gameState.provinceResources[scene.province] = {
                type: 'gold', row: scene.b[0], column: scene.b[1], productionChance: 100
            };
            gameState.resourceProductionInterval = 2;
            scene.goldBefore = gameState.resources[0].gold;
        },
        steps: () => [
            review(`${square(scene.b)} .province-resource`, '💰 100%', 'Tap the gold site.',
                'Each site has its own production chance and checks independently. This practice site is 100% to make the demonstration repeatable; a 50% site can succeed or fail each check, not alternate reliably. Different sites can all succeed or all fail.'),
            explain(step('✓ → ◴1', 'Commit round 1: no production is due yet.',
                () => ['#btn-finish-plan'],
                () => gameState.round === 2 && gameState.resources[0].gold === scene.goldBefore),
            'This scenario produces every two rounds, so odd round 1 produces nothing. The lobby can choose every round, every two rounds or every four; this schedule is separate from the twelve-round mission clock.'),
            explain(step('✓ → 💰＋1', 'Commit round 2: collect the successful check.',
                () => ['#btn-finish-plan'], () => gameState.round === 3 && gameState.resources[0].gold === scene.goldBefore + 1),
            'Production runs after combat. An active owner receives successful ordinary production at the nearest castle in that province; an eligible hostile Pawn or Horse raider redirects new income to its own capital, or King/Queen if it has no Tower.'),
            review('#resources-p1', '💰 → 🛒', 'Check your increased Gold stockpile.',
                'Resources accumulate without a cap and pay for troops, upgrades, cards, food refills, sieges and mercenaries. Upgrading a site doubles successful output, not the chance. Rebel, empty or contested provinces do not produce ordinary owner income.')
        ]
    }]);

    function costPurchase(action, text) {
        return explain(step('💰 → ＋', text, () => $('resource-purchases-p1').open
            ? [`[data-purchase="${action}"]:not(:disabled)`] : ['#resource-purchases-p1 > summary'],
            () => RESOURCE_TYPES.every(({ key }) => gameState.resources[0][key] ===
                scene.costBefore[key] - (RESOURCE_PURCHASE_COSTS[action][key] || 0)),
            () => {
                $('resource-purchases-p1').open = true;
                scene.costBefore = { ...gameState.resources[0] };
            }),
        `${formatResourceCost(RESOURCE_PURCHASE_COSTS[action])} is deducted immediately for this purchase. You must hold the full cost; disabled actions expose missing requirements. The highlighted choice identifies which castle or unit receives it. Reset Plans does not refund purchases.`);
    }
    insertLessonsBefore('13 · Resource sites & raiding', [{
        title: 'Recruitment costs: infantry & cavalry',
        goal: 'Pay each troop’s actual resource cost and understand the recruitment limit.',
        setup() {},
        steps: () => [
            explain(shop(), 'Food, Gold, Wood, Metal, Stone and Horse resources have different uses. Practice supplies extra stores so you can compare actual recruitment deductions across different castles.'),
            costPurchase('pawn-spear', 'Recruit a Spear Pawn: 2 Food, 1 Gold, 1 Stone.'),
            costPurchase('pawn-sword', 'Recruit a Sword Pawn: 2 Food, 1 Gold, 1 Metal.'),
            costPurchase('pawn-archer', 'Recruit an Archer Pawn: 2 Food, 1 Gold, 1 Wood.'),
            costPurchase('horse', 'Recruit a Horse: 2 Horse, 1 Metal, 1 Gold.'),
            review('#resources-p1', '♟ ＋ ♞ → 💰↓', 'Check the total spent on your new troops.',
                'Each recruit appears in the chosen castle. Only one recruitment is allowed per province per round, so this exercise uses different provinces. Weapon badges affect battle matchups; all Pawns still follow ordinary Pawn rest rules.')
        ]
    }, {
        title: 'Upgrade costs: armour, walls & production',
        goal: 'Compare the actual resource payments for three different upgrades.',
        setup() {
            gameState.provinceResources[scene.province] = {
                type: 'gold', row: scene.b[0], column: scene.b[1], productionChance: 100
            };
        },
        steps: () => [
            explain(shop(), 'Choose upgrades based on what you need: armour protects a unit, walls protect a castle, and a production upgrade improves future income. Each has its own target and eligibility limits.'),
            costPurchase('armour', 'Buy armour: 1 Food, 2 Metal, 2 Wood, 1 Gold.'),
            costPurchase('castle', 'Upgrade walls: 3 Stone, 1 Food, 2 Wood, 1 Gold.'),
            costPurchase('resource', 'Upgrade a site: 2 Stone, 2 Wood, 2 Food, 1 Gold.'),
            review('#resources-p1', '🛡 ♜ ⛏ → 💰↓', 'Compare your remaining stores.',
                'Armour levels stop at 3, castle wall upgrades at 2, and each production site can be upgraded once. Refilling one province-food step costs 1 Food; starting a new siege costs 1 Food and 1 Wood. A mercenary hire starts at 6 Gold and contested bidding can increase it.')
        ]
    }]);
    insertLessonsBefore('18 · Prepare a siege', [{
        title: 'Lucky Card costs: three categories',
        goal: 'Buy a card from each category and compare their real stockpile deductions.',
        setup() {},
        steps: () => [
            explain(cards(), 'Cards are private, single-use tools that can be held indefinitely. A category purchase picks one random card with equal chances within that category; it does not let you choose a specific effect.'),
            ...Object.entries(LUCKY_CARD_CATEGORIES).map(([category, definition]) =>
                explain(step('🃏 → ＋', `Buy ${definition.label}: ${formatResourceCost(definition.cost)}.`,
                    () => $('lucky-cards-p1').open
                        ? [`[data-purchase="lucky"][data-target="${category}"]:not(:disabled)`]
                        : ['#lucky-cards-p1 > summary'],
                    () => RESOURCE_TYPES.every(({ key }) => gameState.resources[0][key] ===
                        scene.costBefore[key] - (definition.cost[key] || 0)),
                    () => {
                        $('lucky-cards-p1').open = true;
                        scene.costBefore = { ...gameState.resources[0] };
                    }),
                `${definition.label} costs ${formatResourceCost(definition.cost)}. The payment is immediate and buys one random card, not immediate use of that card. Military focuses on movement/combat; Intrigue on disruption/information; Resources / Upgrades on stores and improvements.`)),
            review('#resources-p1', '🃏🃏🃏 → 💰↓', 'Check the costs of all three cards.',
                'Military costs 1 Gold, 1 Metal and 1 Horse. Intrigue costs 1 Gold and 2 Food. Resources / Upgrades costs 1 Gold, 1 Wood and 1 Stone. Duplicates are possible, and Reset Plans never undoes card purchases or played effects.')
        ]
    }]);
    insertLessonsBefore('17 · Lucky Cards & targets', [{
        title: 'Broadcast exchange: trade with everyone',
        goal: 'Offer one exchange to all active opponents and let the first valid acceptance take it.',
        setup() {
            scene.goldBefore = gameState.resources[0].gold;
            scene.foodBefore = gameState.resources[0].food;
        },
        steps: () => [
            explain(step('⇄ → 👥', 'Open the exchange-with-all button.',
                () => ['#broadcast-trade-p1'], () => visible('#resource-trade-modal')),
            'The exchange button beside your own shop broadcasts one offer to all other active players, including enemies and allies. It is not a payment to every player, and only one broadcast from you may be pending.'),
            explain(step('💰1 → 🌾1', 'Set one Gold to give and one Food to receive.',
                () => ['[name="give-gold"]', '[name="receive-food"]'],
                () => document.querySelector('[name="give-gold"]')?.valueAsNumber === 1 &&
                    document.querySelector('[name="receive-food"]')?.valueAsNumber === 1),
            'The same terms go to everyone. You must already own the offered resources; recipients need their outgoing amount when accepting. The first valid acceptance wins the offer, not one acceptance per recipient.'),
            explain(step('⇄ → ✓', 'Send: the bot accepts this broadcast.',
                () => ['#resource-trade-form [type="submit"]'],
                () => gameState.resources[0].gold === scene.goldBefore - 1 &&
                    gameState.resources[0].food === scene.foodBefore + 1),
            'Acceptance transfers both sides atomically and closes the broadcast for everyone else. A decline rejects it only for that recipient; broadcasts are optional, do not block resolution, and unanswered offers expire when the round resolves.'),
            review('#broadcast-trade-p1', '👥 → ⇄', 'Reopen the exchange-with-all control.',
                'While a broadcast is still pending, this control lets you view and cancel it. Completed exchanges cannot be undone with Reset Plans. Unlike a broadcast, an unanswered individual exchange must be answered before normal resolution can proceed.')
        ]
    }]);
    lessons.forEach((lesson, index) => {
        const title = lesson.title.includes(' · ') ? lesson.title.split(' · ').slice(1).join(' · ') : lesson.title;
        lesson.title = `${index + 1} · ${title}`;
    });

    function clearHighlights() {
        highlighted.forEach(element => element.classList.remove('tutorial-target'));
        highlighted = [];
        $('tutorial-pointer').classList.add('hidden');
    }

    function showStep() {
        lastEvent = null;
        const current = steps[stepIndex];
        if (current.enter) current.enter();
        $('tutorial-title').textContent = `Tutorial · ${stepIndex + 1}/${steps.length}`;
        $('tutorial-cue').textContent = current.cue;
        $('tutorial-instruction').textContent = current.text;
        $('tutorial-explanation').textContent = current.explanation;
        $('tutorial-progress').max = steps.length;
        $('tutorial-progress').value = stepIndex;
        $('tutorial-next').disabled = true;
        $('tutorial-coach').scrollTop = 0;
        const bounds = $('tutorial-coach').getBoundingClientRect();
        positionCoach(bounds.left, bounds.top);
        updateTargets(true);
    }

    function updateTargets(scroll = false) {
        const current = steps[stepIndex];
        if (!current || completed) return;
        const next = current.targets().flatMap(selector => [...document.querySelectorAll(selector)])
            .filter(element => isVisible(element) && !element.disabled);
        highlighted.filter(element => !next.includes(element))
            .forEach(element => element.classList.remove('tutorial-target'));
        next.filter(element => !highlighted.includes(element))
            .forEach(element => element.classList.add('tutorial-target'));
        highlighted = next;
        const target = highlighted[0];
        if (!target) { $('tutorial-pointer').classList.add('hidden'); return; }
        if (scroll) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const bounds = target.getBoundingClientRect();
        const pointer = $('tutorial-pointer');
        pointer.style.left = `${Math.max(0, Math.min(window.innerWidth - 40, bounds.left + bounds.width / 2 - 16))}px`;
        pointer.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, bounds.bottom - 4))}px`;
        pointer.classList.remove('hidden');
    }

    function update() {
        if (!active || entering || completed) return;
        if (steps[stepIndex].done()) {
            if (stepIndex + 1 < steps.length) {
                stepIndex++;
                showStep();
            } else {
                completed = true;
                clearHighlights();
                $('tutorial-progress').value = steps.length;
                $('tutorial-cue').textContent = '✓ ★';
                $('tutorial-instruction').textContent = lessonIndex + 1 === lessons.length
                    ? 'Practice complete! Choose any lesson to replay.' : 'Well played! Next lesson →';
                $('tutorial-next').disabled = false;
                $('tutorial-next').textContent = lessonIndex + 1 === lessons.length ? 'Finish ✓' : 'Next →';
            }
        } else updateTargets();
    }

    function scheduleUpdate() {
        if (!active || scheduled || entering) return;
        scheduled = true;
        queueMicrotask(() => { scheduled = false; update(); });
    }

    function loadLesson(index) {
        if (gameState.phase === 'RESOLVING') {
            $('tutorial-instruction').textContent = 'Finish the battle before switching lessons.';
            $('tutorial-lesson').value = String(lessonIndex);
            return;
        }
        entering = true;
        clearHighlights();
        document.querySelectorAll('.modal-overlay').forEach(modal => modal.classList.add('hidden'));
        document.querySelectorAll('details[open]').forEach(details => { details.open = false; });
        if (closeBoardResourcePopup) closeBoardResourcePopup();
        pieceTooltip.classList.add('hidden');
        mercenaryShopOpen = false;
        scene = buildScene();
        lessonIndex = index;
        stepIndex = 0;
        completed = false;
        lessons[index].setup();
        refreshResourceTotals();
        reconcileCapitals();
        updatePlayerCards();
        renderBoard();
        renderStartingPositionSelection();
        boardEl.dispatchEvent(new Event('board-navigation-reset'));
        scene.navigation = $('board-map').style.transform;
        steps = lessons[index].steps();
        const guidance = lessons[index].guidance || {
            goal: lessons[index].goal,
            steps: steps.map(current => current.explanation)
        };
        if (!guidance || guidance.steps.length !== steps.length ||
            guidance.steps.some(explanation => !explanation?.trim())) {
            throw new Error(`Tutorial lesson ${index + 1} needs an explanation for every step.`);
        }
        steps.forEach((current, step) => { current.explanation = guidance.steps[step]; });
        $('tutorial-goal').textContent = guidance.goal;
        $('tutorial-lesson').value = String(index);
        $('tutorial-next').textContent = 'Next →';
        entering = false;
        showStep();
    }

    function start() {
        savedNames = PLAYERS.map(player => player.name);
        Multiplayer.startTutorialLocal();
        active = true;
        document.body.classList.add('tutorial-active');
        $('tutorial-coach').classList.remove('hidden');
        loadLesson(0);
        const coach = $('tutorial-coach');
        positionCoach((window.innerWidth - coach.offsetWidth) / 2,
            (window.innerHeight - coach.offsetHeight) / 2);
        timer = setInterval(update, 120);
    }

    function positionCoach(left, top) {
        const coach = $('tutorial-coach');
        coach.style.transform = 'none';
        coach.style.left = `${Math.max(12, Math.min(window.innerWidth - coach.offsetWidth - 12, left))}px`;
        coach.style.top = `${Math.max(12, Math.min(window.innerHeight - coach.offsetHeight - 12, top))}px`;
    }

    const dragHandle = $('tutorial-drag-handle');
    function stopCoachDrag() {
        if (coachDrag && dragHandle.hasPointerCapture(coachDrag.pointerId)) {
            dragHandle.releasePointerCapture(coachDrag.pointerId);
        }
        coachDrag = null;
        dragHandle.classList.remove('tutorial-dragging');
    }
    dragHandle.addEventListener('pointerdown', event => {
        if (!active || event.button !== 0 || event.target.closest('button')) return;
        const bounds = $('tutorial-coach').getBoundingClientRect();
        coachDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY,
            left: bounds.left, top: bounds.top };
        dragHandle.setPointerCapture(event.pointerId);
        dragHandle.classList.add('tutorial-dragging');
        event.preventDefault();
    });
    dragHandle.addEventListener('pointermove', event => {
        if (!coachDrag || event.pointerId !== coachDrag.pointerId) return;
        positionCoach(coachDrag.left + event.clientX - coachDrag.x,
            coachDrag.top + event.clientY - coachDrag.y);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type =>
        dragHandle.addEventListener(type, stopCoachDrag));
    dragHandle.addEventListener('keydown', event => {
        if (!active || event.target !== dragHandle) return;
        const offsets = { ArrowLeft: [-20, 0], ArrowRight: [20, 0],
            ArrowUp: [0, -20], ArrowDown: [0, 20] };
        const offset = offsets[event.key];
        if (!offset) return;
        event.preventDefault();
        const bounds = $('tutorial-coach').getBoundingClientRect();
        positionCoach(bounds.left + offset[0], bounds.top + offset[1]);
    });

    function exit() {
        if (gameState.phase === 'RESOLVING') {
            $('tutorial-instruction').textContent = 'Finish this battle, then exit.';
            return;
        }
        active = false;
        stopCoachDrag();
        clearInterval(timer);
        timer = null;
        clearHighlights();
        cancelBattleProgress();
        cancelBoardLuckyCardSelection();
        document.querySelectorAll('.modal-overlay').forEach(modal => modal.classList.add('hidden'));
        if (closeBoardResourcePopup) closeBoardResourcePopup();
        pieceTooltip.classList.add('hidden');
        mercenaryShopOpen = false;
        gameState.mercenaryAuction = null;
        gameState.mercenaryContracts = [];
        renderMercenaryPanel();
        $('tutorial-coach').classList.add('hidden');
        document.body.classList.remove('tutorial-active');
        PLAYERS.forEach((player, index) => { player.name = savedNames[index]; });
        Multiplayer.endTutorialLocal();
    }

    function runBots() {
        if (!active || entering) return true;
        for (const pair of getPendingAllianceRequests(1)) {
            const error = applyDiplomacyAction(1, pair.requestedBy, 'accept');
            if (error) throw new Error(`Tutorial alliance: ${error}`);
        }
        for (const trade of [...getPendingResourceTrades(1)]) {
            const error = applyResourceTradeAction(1, trade.from, 'accept', null, trade.id);
            if (error) throw new Error(`Tutorial exchange: ${error}`);
        }
        const auction = gameState.mercenaryAuction;
        if (auction && auction.responses[1] === 'pending') {
            const error = applyMercenaryAuctionAction(2, auction.id, 'decline');
            if (error) throw new Error(`Tutorial auction: ${error}`);
        }
        // Only explicit lesson orders move the bot; otherwise it holds position.
        if (gameState.committed[0]) {
            gameState.plans[1] = scene.botPlans || [];
            scene.botPlans = [];
            gameState.committed[1] = true;
        }
        return true;
    }

    function gate(event) {
        if (!active || entering || completed) return;
        if (event.target.closest('#tutorial-coach')) return;
        if (event.target.closest('#btn-menu, #btn-restart')) return;
        const allowed = steps[stepIndex].targets().some(selector => event.target.closest(selector) ||
            (event.type === 'submit' && event.target.querySelector(selector)));
        if (!allowed) {
            event.preventDefault();
            event.stopImmediatePropagation();
            updateTargets(true);
            return;
        }
        lastEvent = { type: event.type, target: event.target };
        scheduleUpdate();
    }

    ['click', 'contextmenu', 'input', 'change', 'submit'].forEach(type =>
        document.addEventListener(type, gate, true));
    // The actual board handles navigation and touch long-press before we observe completion.
    ['wheel', 'pointermove', 'pointerup'].forEach(type => document.addEventListener(type, event => {
        if (!active || !event.target.closest('#board')) return;
        lastEvent = { type: event.type, target: event.target };
        scheduleUpdate();
    }, { passive: true }));
    window.addEventListener('resize', () => {
        if (active) {
            const bounds = $('tutorial-coach').getBoundingClientRect();
            positionCoach(bounds.left, bounds.top);
        }
        scheduleUpdate();
    });
    window.addEventListener('scroll', scheduleUpdate, true);
    $('tutorial-lesson').innerHTML = lessons.map((lesson, index) =>
        `<option value="${index}">${lesson.title}</option>`).join('');
    $('btn-mp-tutorial').addEventListener('click', start);
    $('tutorial-exit').addEventListener('click', exit);
    $('tutorial-replay').addEventListener('click', () => loadLesson(lessonIndex));
    $('tutorial-lesson').addEventListener('change', event => loadLesson(Number(event.target.value)));
    $('tutorial-next').addEventListener('click', () => {
        if (!completed) return;
        if (lessonIndex + 1 === lessons.length) exit();
        else loadLesson(lessonIndex + 1);
    });

    return { get active() { return active; }, start, exit, replay: () => loadLesson(lessonIndex),
        runBots, scheduleUpdate };
})();
