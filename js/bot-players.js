// Bot strategy operates on the same board and private information visible to its player.
const BotPlayers = (() => {
    const territoryMap = view => getTerritoryMap(view.boardSize, view.mapSeed,
        view.provinceDistribution || 'legacy', view.provinceSizeVariety || 'same');
    const distance = (view, a, b) =>
        getTerritoryDistance(a, b, territoryMap(view));
    const unitMatches = (piece, id) => piece.contents.some(unit => unit.id === id);
    const isTower = piece => piece.contents.some(unit => unit.type === 'r');
    const friendly = (view, player) => player === view.player || view.diplomacy.some(pair =>
        pair.status === 'allied' && pair.players.includes(view.player - 1) && pair.players.includes(player - 1));
    const combat = piece => piece.contents.filter(unit => unit.prisonerOf == null && unit.type !== 'r');
    const pieces = view => view.board.flatMap((row, r) => row.flatMap((square, c) =>
        square.map(piece => ({ piece, square: [r, c] }))));
    const province = (view, square) => view.provinceCells
        ? view.provinceCells[square[0] * view.boardSize + square[1]]
        : territoryMap(view).provinceCells[square[0] * view.boardSize + square[1]];
    const provinceSquares = (view, index) => view.board.flatMap((row, r) =>
        row.flatMap((_, c) => province(view, [r, c]) === index &&
            view.biomes[r][c] !== 'mountain' ? [[r, c]] : []));
    const missions = view => (view.missions?.missions || []).filter(mission => mission.status === 'active');
    const garrisonMission = mission =>
        ['hold-unit-group-castle', 'hold-unit-type-castle'].includes(mission.kind);
    const eligibleGarrison = (mission, unit) => unit.prisonerOf == null && unit.type !== 'r' &&
        (mission.kind === 'hold-unit-group-castle'
            ? mission.targetTypes?.includes(unit.type) : unit.type === mission.targetType);
    const missionCastle = (view, mission, locations) => locations.find(({ piece }) =>
        piece.player === view.player && piece.contents.some(unit =>
            unit.type === 'r' && unit.prisonerOf == null && unit.castleId === mission.castleId));
    const needsGarrison = (view, mission, locations) => {
        const castle = missionCastle(view, mission, locations);
        return castle && !castle.piece.contents.some(unit => eligibleGarrison(mission, unit));
    };
    const canFinishHoldingMission = (view, mission) => {
        const batch = view.missions?.missions || [];
        const remaining = view.missions?.expiresRound - view.round + 1;
        if (batch[batch.length - 1] !== mission || !Number.isFinite(remaining)) return true;
        const required = mission.required || (mission.kind === 'raid-three' ? 3 : 1);
        return required - (mission.streak || mission.turns || 0) <= remaining;
    };
    const viableGarrison = (view, mission, steps) => {
        const batch = view.missions?.missions || [];
        if (batch[batch.length - 1] !== mission || !Number.isFinite(view.missions?.expiresRound)) return true;
        const remaining = view.missions.expiresRound - view.round + 1;
        const progress = steps > 1 ? 0 : mission.streak || 0;
        const needed = Math.max(1, (mission.required || 1) - progress);
        return Math.max(1, steps) + needed - 1 <= remaining;
    };
    const viableStayStill = (view, mission) => {
        const batch = view.missions?.missions || [];
        const remaining = view.missions?.expiresRound - view.round + 1;
        if (batch[batch.length - 1] !== mission || !Number.isFinite(remaining)) return true;
        const target = pieces(view).find(({ piece }) => piece.player === view.player &&
            piece.contents.some(unit => unit.id === mission.targetUnit?.id && unit.prisonerOf == null));
        if (!target) return canFinishHoldingMission(view, mission);
        const displaced = mission.lastSquare &&
            (target.square[0] !== mission.lastSquare[0] || target.square[1] !== mission.lastSquare[1]);
        const needed = displaced ? (mission.required || 1) + 1 :
            (mission.required || 1) - (mission.streak || 0);
        return needed <= remaining;
    };
    const countRaid = mission => ['raid-three', 'raid-count'].includes(mission.kind);
    const viableCountRaid = (view, mission, steps = 0) => {
        const required = mission.required || (mission.kind === 'raid-three' ? 3 : 1);
        const needed = required - (mission.turns || 0);
        if (needed <= 0) return false;
        const batch = view.missions?.missions || [];
        if (batch[batch.length - 1] !== mission || !Number.isFinite(view.missions?.expiresRound)) return true;
        const remaining = view.missions.expiresRound - view.round + 1;
        return Math.max(1, steps) + needed - 1 <= remaining;
    };
    const viableLegacyRaid = (view, mission, steps = 0) => {
        if (mission.triggered || !mission.square ||
            view.provinceOwners[mission.province] !== mission.targetPlayer ||
            friendly(view, mission.targetPlayer) ||
            !(view.resourceSites || []).some(site => site.province === mission.province &&
                site.type === mission.resourceType && site.square[0] === mission.square[0] &&
                site.square[1] === mission.square[1])) return false;
        const batch = view.missions?.missions || [];
        if (batch[batch.length - 1] !== mission || !Number.isFinite(view.missions?.expiresRound)) return true;
        const interval = getResourceProductionInterval(view.resourceProductionInterval ?? 1);
        const arrival = view.round + Math.max(1, steps) - 1;
        const nextProduction = Math.ceil(arrival / interval) * interval;
        return nextProduction <= view.missions.expiresRound;
    };
    const holdTiming = (view, mission, steps, firstSquare) => {
        const holdingFirstStep = mission.kind === 'hold-nearby'
            ? distance(view, firstSquare, mission.square) === 0
            : province(view, firstSquare) === mission.province;
        const interrupted = steps > 1 && !holdingFirstStep;
        const progress = interrupted ? 0 : Math.max(0, mission.streak || 0);
        const arrival = holdingFirstStep ? Math.min(steps, 1) : steps;
        return { progress, minimumRounds: Math.max(1, arrival) +
            Math.max(1, (mission.required || 1) - progress) - 1 };
    };
    const missionWeight = (view, mission, base, steps, firstSquare) => {
        const points = Number.isFinite(mission.points) ? Math.max(1, mission.points) : 2;
        const remaining = view.missions?.expiresRound - view.round + 1;
        const namedHold = ['hold-nearby', 'hold-province'].includes(mission.kind)
            ? holdTiming(view, mission, steps, firstSquare) : null;
        const progress = namedHold ? namedHold.progress :
            steps > 1 && garrisonMission(mission) ? 0 : Math.max(0, mission.streak || mission.turns || 0);
        const needed = Math.max(1, (mission.required || 1) - progress);
        const minimumRounds = namedHold ? namedHold.minimumRounds : steps + needed - 1;
        // Only the last unfinished mission is discarded at refresh; the others carry over.
        const batch = view.missions?.missions || [];
        const expires = batch[batch.length - 1] === mission;
        const urgency = !expires || !Number.isFinite(remaining) ? 1 :
            remaining < minimumRounds ? 0.05 : remaining <= minimumRounds + 1 ? 1.25 : 1;
        const progressBonus = Math.min(0.25, progress / Math.max(1, mission.required || 1) * 0.25);
        return base * (0.75 + Math.min(points, 6) / 8) * urgency * (1 + progressBonus);
    };
    const protectedUnit = (view, unit) => missions(view).some(mission =>
        ['stay-still', 'protect-unit', 'avoid-capture', 'avoid-kill', 'hold-prisoner']
            .includes(mission.kind) && mission.targetUnit?.id === unit.id &&
        (mission.kind !== 'stay-still' || viableStayStill(view, mission)));
    const threats = (view, square, locations, radius = 2) => locations.filter(({ piece, square: other }) =>
        !friendly(view, piece.player) && !isTower(piece) && combat(piece).length &&
        distance(view, square, other) <= radius);
    const banned = (view, target) => target >= 1 && target <= PLAYERS.length && (view.objectives.some(objective =>
        objective.kind === 'pacifist' && !objective.attackedPlayer) ||
        missions(view).some(mission => ['no-attack-player', 'avoid-player'].includes(mission.kind) &&
            mission.targetPlayer === target));
    const mayUseHostileAction = (view, target) => !banned(view, target);

    function scoreGoal(view, goal, steps, attackOdds, locations = [], commitments = 0, firstSquare = goal.square) {
        if (goal.mission && countRaid(goal.mission) &&
            !viableCountRaid(view, goal.mission, steps)) return 0;
        if (goal.mission?.kind === 'raid' && !viableLegacyRaid(view, goal.mission, steps)) return 0;
        if (goal.mission && garrisonMission(goal.mission) &&
            !viableGarrison(view, goal.mission, steps)) return 0;
        if (goal.mission && ['hold-nearby', 'hold-province'].includes(goal.mission.kind)) {
            const batch = view.missions?.missions || [];
            const remaining = view.missions?.expiresRound - view.round + 1;
            if (batch[batch.length - 1] === goal.mission && Number.isFinite(remaining) &&
                holdTiming(view, goal.mission, steps, firstSquare).minimumRounds > remaining) return 0;
        }
        let value = goal.mission
            ? missionWeight(view, goal.mission, goal.weight, steps, firstSquare)
            : goal.weight;
        if (goal.objective) {
            const points = Number.isFinite(goal.objective.points) ? Math.max(0, goal.objective.points) : 4;
            value *= 0.8 + Math.min(points, 12) / 20;
        }
        if (attackOdds !== null) value *= 0.85 + 0.3 * attackOdds;

        const nearbyThreats = threats(view, firstSquare, locations, 1)
            .filter(entry => distance(view, firstSquare, entry.square) > 0).length;
        value /= 1 + nearbyThreats * 0.35;
        if (view.visibility?.[firstSquare[0]]?.[firstSquare[1]] === false) value *= 0.85;

        return value / (1 + Math.max(0, steps) * 0.65) / (1 + Math.max(0, commitments) * 0.75);
    }

    function attackProbability(view, attacker, defender, square) {
        if (!combat(defender).length) return 1;
        if (view.biomes[square[0]][square[1]] === 'river') return 0.5;
        const normalized = piece => piece.contents.map(unit =>
            unit.type === '?' ? { ...unit, type: 'p' } : unit);
        const terrain = ['forest', 'hill'].includes(view.biomes[square[0]][square[1]]) ? 0.25 : 0;
        const candidates = [
            { player: attacker.player, pieceId: attacker.id, contents: normalized(attacker) },
            { player: defender.player, pieceId: defender.id, contents: normalized(defender),
                isStationary: true, terrainBonus: terrain }
        ];
        return getBattleCandidateData({ candidates })[0].probability;
    }

    function targets(view, army, locations) {
        const goals = [];
        const add = (square, weight, mission = null, objective = null) => {
            if (!square) return;
            const missionIndex = mission ? (view.missions?.missions || []).indexOf(mission) : -1;
            const objectiveIndex = objective ? (view.objectives || []).indexOf(objective) : -1;
            goals.push({
                square, weight, mission, objective,
                assignmentKey: missionIndex >= 0 ? `mission:${missionIndex}` :
                    objectiveIndex >= 0 ? `objective:${objectiveIndex}` : null
            });
        };
        const ownIds = new Set(army.contents.map(unit => unit.id));
        const ownMission = mission => ownIds.has(mission.targetUnit?.id) ||
            mission.units?.some(unit => ownIds.has(unit.id)) || mission.all;
        const castles = locations.filter(({ piece }) => isTower(piece));
        const scout = (player, weight, mission = null, objective = null) => {
            if (!army.contents.some(unit => unit.type === 'b' && unit.prisonerOf == null) ||
                friendly(view, player) || banned(view, player)) return;
            locations.filter(({ piece }) => piece.player === player && piece.inspectable === false)
                .forEach(({ square }) => {
                    const range = view.biomes[square[0]][square[1]] === 'forest' ? 1 : 2;
                    getTerritoriesInRange(square, range,
                        territoryMap(view),
                        next => !view.board[next[0]][next[1]].length)
                        .filter(({ square: next, distance }) => distance > 0 &&
                            !view.board[next[0]][next[1]].some(piece => piece.player !== view.player))
                        .forEach(({ square: next }) => add(next, weight, mission, objective));
                });
        };
        for (const mission of missions(view)) {
            const addMission = (square, weight) => add(square, weight, mission);
            if (['stay-still', 'protect-unit', 'avoid-capture', 'avoid-kill'].includes(mission.kind) &&
                ownMission(mission)) continue;
            if (['hold-province', 'return-unit', 'enter-enemy-province'].includes(mission.kind) &&
                ownMission(mission) &&
                (mission.kind !== 'return-unit' || view.provinceOwners[mission.province] === view.player) &&
                (mission.kind !== 'enter-enemy-province' ||
                    view.provinceOwners[mission.province] === mission.targetPlayer)) {
                provinceSquares(view, mission.province).forEach(square => addMission(square, 45));
            }
            if (mission.kind === 'hold-nearby' && ownMission(mission)) addMission(mission.square, 45);
            if (mission.kind === 'fallback' && ownMission(mission)) {
                view.provinceOwners.forEach((owner, index) => {
                    if (owner === view.player) {
                        provinceSquares(view, index).forEach(square => addMission(square, 28));
                    }
                });
            }
            if (['raid', 'raid-three', 'raid-count'].includes(mission.kind) &&
                army.contents.some(unit => unit.prisonerOf == null && ['p', 'n'].includes(unit.type)) &&
                view.provinceOwners[mission.province] === mission.targetPlayer &&
                !friendly(view, mission.targetPlayer) &&
                (!countRaid(mission) || viableCountRaid(view, mission)) &&
                (mission.kind !== 'raid' || viableLegacyRaid(view, mission))) addMission(mission.square, 35);
            if (mission.kind === 'capture-castle' && !banned(view, mission.targetPlayer) &&
                army.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null)) addMission(mission.square, 35);
            if (garrisonMission(mission) &&
                army.contents.some(unit => eligibleGarrison(mission, unit)) &&
                needsGarrison(view, mission, locations)) {
                const castle = missionCastle(view, mission, locations);
                const source = locations.find(entry => entry.piece.id === army.id);
                if (source && viableGarrison(view, mission, distance(view, source.square, castle.square))) {
                    addMission(castle.square, 40);
                }
            }
            if (mission.kind === 'hold-castle' && ownMission(mission)) {
                const castle = missionCastle(view, mission, locations);
                if (castle) addMission(castle.square, 40);
            }
            if (['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
                'hold-prisoner', 'free-prisoner'].includes(mission.kind)) {
                locations.filter(({ piece }) => !friendly(view, piece.player) &&
                    !banned(view, piece.player) && (mission.targetUnit
                        ? unitMatches(piece, mission.targetUnit.id)
                        : piece.player === mission.targetPlayer))
                    .forEach(entry => addMission(entry.square, 35));
                if (mission.targetUnit && mission.targetPlayer &&
                    !locations.some(({ piece }) => unitMatches(piece, mission.targetUnit.id))) {
                    scout(mission.targetPlayer, 24, mission);
                }
            }
            if (mission.kind === 'protect-resource') {
                threats(view, mission.square, locations, 3).forEach(entry => addMission(entry.square, 42));
                if (threats(view, mission.square, locations, 3).length) addMission(mission.square, 30);
            }
            if (mission.kind === 'protect-castle') {
                const castle = castles.find(({ piece }) => piece.player === view.player &&
                    piece.contents.some(unit => unit.castleId === mission.castleId));
                if (castle && threats(view, castle.square, locations, 3).length) addMission(castle.square, 42);
            }
            if (mission.kind === 'keep-enemies-out') {
                locations.filter(({ piece, square }) => !friendly(view, piece.player) &&
                    piece.player >= 1 && piece.player <= PLAYERS.length && view.provinceOwners[province(view, square)] === view.player)
                    .forEach(entry => addMission(entry.square, 42));
            }
        }
        for (const { piece, square } of castles) {
            if (piece.player === view.player || friendly(view, piece.player) || banned(view, piece.player)) continue;
            if (!army.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null)) continue;
            if (missions(view).some(mission => mission.kind === 'no-siege-castle' &&
                (distance(view, square, mission.square) === 0 ||
                    piece.contents.some(unit => unit.castleId === mission.castleId)))) continue;
            let weight = piece.player === REBEL_PLAYER_ID ? 22 : 14;
            if (view.objectives.some(objective => objective.kind === 'expansionist')) weight += 8;
            const homewrecker = view.objectives.filter(objective =>
                objective.kind === 'homewrecker' && objective.targetPlayer === piece.player);
            if (homewrecker.length) weight += Math.max(8, ...homewrecker.map(objective =>
                (Number.isFinite(objective.points) ? objective.points : 4) * 2));
            add(square, weight);
            for (const objective of view.objectives) {
                if (objective.completed) continue;
                const provinceHasMonopolySite = (view.resourceSites || []).some(site =>
                    site.province === province(view, square) &&
                    objective.resourceTypes?.includes(site.type));
                const targetsCastle = objective.kind === 'expansionist' ||
                    objective.kind === 'homewrecker' && objective.targetPlayer === piece.player ||
                    objective.kind === 'monopolist' && provinceHasMonopolySite ||
                    objective.kind === 'conquer' && piece.contents.some(unit =>
                        unit.castleId === objective.castleId) ||
                    ['defeat', 'protector'].includes(objective.kind) &&
                        objective.targetPlayer === piece.player;
                if (!targetsCastle) continue;
                const points = Number.isFinite(objective.points) ? Math.max(0, objective.points) : 4;
                const objectiveWeight = objective.kind === 'monopolist' ? 1 + points / 12 :
                    0.25 + Math.min(points, 12) / 24;
                add(square, weight * objectiveWeight, null, objective);
            }
        }
        for (const { piece, square } of locations) {
            if (piece.player !== view.player || piece.id === army.id) continue;
            const criticalCastle = isTower(piece) && (piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) ||
                view.objectives.some(objective =>
                    objective.kind === 'defendor' && !objective.castleLost ||
                    objective.kind === 'capital-loss-penalty' && !objective.completed &&
                        piece.contents.some(unit => unit.castleId === objective.castleId)) ||
                missions(view).some(mission => mission.kind === 'protect-castle' &&
                    piece.contents.some(unit => unit.castleId === mission.castleId)));
            const vulnerableRoyal = !isTower(piece) && piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type));
            if (!criticalCastle && !vulnerableRoyal) continue;
            const danger = threats(view, square, locations, 3);
            if (!danger.length) continue;
            add(square, criticalCastle ? 48 : 40);
            danger.filter(entry => !banned(view, entry.piece.player))
                .forEach(entry => add(entry.square, 32));
        }
        if (army.contents.some(unit => unit.prisonerOf == null && ['p', 'n'].includes(unit.type))) {
            for (const site of view.resourceSites || []) {
                const owner = view.provinceOwners[site.province];
                if (owner && friendly(view, owner)) continue;
                const stock = view.resources[view.player - 1][site.type] || 0;
                let weight = stock < 3 ? 18 : 8;
                const richest = view.objectives.find(objective => objective.kind === 'richest' &&
                    !objective.completed);
                if (site.type === 'gold' && richest) {
                    weight += 8;
                }
                add(site.square, weight, null, site.type === 'gold' ? richest || null : null);
            }
        }
        for (const objective of view.objectives) {
            if (['defeat', 'death', 'protector'].includes(objective.kind) && !objective.completed &&
                objective.targetPlayer !== view.player && !banned(view, objective.targetPlayer)) {
                const weight = 24 + Math.max(0, objective.points || 4) * 2;
                const targets = locations.filter(({ piece }) => piece.player === objective.targetPlayer &&
                    (objective.kind === 'defeat'
                        || objective.kind === 'protector'
                        ? combat(piece).length > 0
                        : piece.contents.some(unit => unit.id === objective.unitId && unit.prisonerOf == null)));
                targets.forEach(({ square }) => add(square, weight, null, objective));
                if (objective.kind === 'death' && !targets.length) {
                    scout(objective.targetPlayer, weight, null, objective);
                }
            }
            if (objective.kind === 'executioner' && !objective.completed) {
                const weight = 22 + Math.max(0, objective.points || 4) * 2;
                locations.filter(({ piece }) => piece.player !== view.player &&
                    piece.player >= 1 && piece.player <= PLAYERS.length &&
                    view.activePlayers?.[piece.player - 1] !== false &&
                    !view.eliminated?.[piece.player - 1] &&
                    !friendly(view, piece.player) && combat(piece).length)
                    .forEach(({ square }) => add(square, weight, null, objective));
            }
            if (objective.kind !== 'plotter' || objective.completed || banned(view, objective.targetPlayer)) continue;
            const royals = objective.royalUnits || [];
            const targetsRoyal = unit => royals.length
                ? royals.some(royal => royal.id === unit.id) : ['k', 'q'].includes(unit.type);
            const visible = locations.filter(({ piece }) => !friendly(view, piece.player) &&
                !banned(view, piece.player) && (royals.length || piece.player === objective.targetPlayer) &&
                piece.contents.some(unit =>
                    targetsRoyal(unit) && (unit.prisonerOf == null || unit.prisonerOf !== view.player)));
            visible
                .forEach(entry => add(entry.square, 32, null, objective));
            if (!visible.length && royals.some(royal => !locations.some(({ piece }) =>
                piece.player === view.player && unitMatches(piece, royal.id)))) {
                scout(objective.targetPlayer, 24, null, objective);
            }
        }
        return goals;
    }

    function routes(view, from, reserved, blockedFirst = () => false) {
        const key = square => `${square[0]}:${square[1]}`;
        const queue = [{ square: from, first: null, steps: 0 }];
        const seen = new Set([key(from)]);
        const reachable = new Map();
        const gateAllows = (tower, square, other) => {
            const gate = tower.contents.find(unit => unit.type === 'r')?.gate;
            return gate && square[0] + gate[0] === other[0] && square[1] + gate[1] === other[1];
        };
        for (let cursor = 0; cursor < queue.length; cursor++) {
            const current = queue[cursor];
            const [r, c] = current.square;
            if (current.first && view.board[r][c].some(piece =>
                piece.player === view.player || isTower(piece))) continue;
            for (const next of getTerritoryNeighbors(r, c, territoryMap(view))) {
                if (next.some(value => value < 0 || value >= view.boardSize) ||
                    view.biomes[next[0]][next[1]] === 'mountain' || seen.has(key(next))) continue;
                const sourceTower = view.board[r][c].find(isTower);
                const targetTower = view.board[next[0]][next[1]].find(isTower);
                if (sourceTower && !gateAllows(sourceTower, current.square, next) ||
                    targetTower && !gateAllows(targetTower, next, current.square)) continue;
                const occupants = view.board[next[0]][next[1]];
                if (occupants.some(piece => !friendly(view, piece.player) && banned(view, piece.player)) ||
                    occupants.some(piece => piece.player !== view.player &&
                        friendly(view, piece.player) && isTower(piece)) ||
                    current.first === null && (reserved.has(key(next)) ||
                        blockedFirst(next, occupants))) continue;
                seen.add(key(next));
                const entry = { square: next, first: current.first || next, steps: current.steps + 1 };
                reachable.set(key(next), entry);
                queue.push(entry);
            }
        }
        return reachable;
    }

    function protectiveMove(view, piece, square, locations, reserved, reservedPieces) {
        if (piece.contents.some(isRiverTransitioning)) return null;
        if (missions(view).some(mission => mission.kind === 'stay-still' &&
            unitMatches(piece, mission.targetUnit?.id) && viableStayStill(view, mission))) return null;
        const enemies = threats(view, square, locations, 2);
        if (!enemies.length) return null;
        const resting = piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null);
        const forced = view.round % 2 === 0 && resting && view.forceMarch.some(token =>
            token.pieceId === piece.id && !token.used);
        if (view.round % 2 === 0 && resting && !forced &&
            view.biomes[square[0]][square[1]] !== 'river') return null;
        const risk = position => locations.reduce((sum, entry) => {
            if (friendly(view, entry.piece.player) || isTower(entry.piece) ||
                !combat(entry.piece).length) return sum;
            return sum + Math.max(0, 3 - distance(view, position, entry.square));
        }, 0);
        const currentRisk = risk(square);
        const options = [...routes(view, square, reserved).values()].filter(path => {
            if (path.steps !== 1 || view.visibility?.[path.square[0]]?.[path.square[1]] === false ||
                view.biomes[path.square[0]][path.square[1]] === 'forest') return false;
            const occupants = view.board[path.square[0]][path.square[1]];
            return occupants.every(other => friendly(view, other.player)) &&
                !occupants.some(other => other.player === view.player && reservedPieces.has(other.id)) &&
                risk(path.square) < currentRisk;
        }).sort((a, b) => risk(a.square) - risk(b.square) ||
            Number(view.board[b.square[0]][b.square[1]].some(isTower)) -
            Number(view.board[a.square[0]][a.square[1]].some(isTower)));
        if (!options.length) return null;
        const destination = options[0].square;
        const target = view.board[destination[0]][destination[1]]
            .find(other => other.player === view.player);
        return {
            pieceId: piece.id, from: square, to: destination,
            pieceType: piece.type, contents: piece.contents,
            ...(forced ? { forceMarch: true } : {}),
            ...(target ? { mergeAccepted: true, mergeWithPieceId: target.id } : {})
        };
    }

    function plan(view) {
        const locations = pieces(view);
        const orders = [];
        const reserved = new Set();
        const reservedPieces = new Set();
        const own = locations.filter(entry => entry.piece.player === view.player)
            .sort((a, b) => combat(b.piece).length - combat(a.piece).length ||
                a.piece.id.localeCompare(b.piece.id));
        const goalCommitments = new Map();
        const siegeBudget = {
            food: view.resources[view.player - 1].food || 0,
            wood: view.resources[view.player - 1].wood || 0
        };
        for (const { piece, square } of own) {
            if (reservedPieces.has(piece.id)) continue;
            if (piece.contents.some(isRiverTransitioning)) continue;
            const existingSiege = view.sieges?.find(siege =>
                siege.attackers.some(attacker => attacker.pieceId === piece.id));
            let cancel = existingSiege && missions(view).some(mission =>
                mission.kind === 'cancel-siege' && mission.siegeId === existingSiege.id);
            if (existingSiege) {
                const attacker = existingSiege.attackers.find(entry => entry.pieceId === piece.id);
                const tower = view.board[existingSiege.towerSquare[0]][existingSiege.towerSquare[1]]
                    .find(isTower);
                if (tower && banned(view, tower.player) ||
                    piece.contents.some(unit => protectedUnit(view, unit))) cancel = true;
                const joining = existingSiege.attackers.filter(entry => entry.player === view.player)
                    .flatMap(entry => view.board[entry.sourceSquare[0]][entry.sourceSquare[1]]
                        .filter(other => other.id === entry.pieceId &&
                            other.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null) &&
                            !other.contents.some(unit => protectedUnit(view, unit))));
                const coordinated = { ...piece, contents: joining.flatMap(other => other.contents) };
                const canAssault = !view.immobilized && attacker.timer === 0 && tower &&
                    !friendly(view, tower.player) &&
                    (tower.inspectable !== false || existingSiege.towerTimer <= -2) &&
                    attackProbability(view, coordinated, tower, existingSiege.towerSquare) >= 0.55 &&
                    piece.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null);
                if (cancel || canAssault) orders.push({
                    pieceId: piece.id, from: square, to: cancel ? square : existingSiege.towerSquare,
                    pieceType: piece.type, contents: piece.contents,
                    siegeId: existingSiege.id, ...(cancel ? { siegeCancel: true } : { siegeAssault: true })
                });
                continue;
            }
            if (view.immobilized) continue;
            const defendingSiege = view.sieges?.find(siege => distance(view, siege.towerSquare, square) === 0);
            if (defendingSiege) {
                const defenders = combat(piece);
                const gate = piece.contents.find(unit => unit.type === 'r')?.gate;
                const entrance = gate && [square[0] + gate[0], square[1] + gate[1]];
                const entranceVisible = entrance && entrance.every(value => value >= 0 && value < view.boardSize) &&
                    view.visibility?.[entrance[0]]?.[entrance[1]] === true &&
                    (view.biomes[entrance[0]][entrance[1]] !== 'forest' ||
                        locations.some(entry => entry.piece.player === view.player &&
                            distance(view, entry.square, entrance) === 1 &&
                            combat(entry.piece).some(unit => unit.type === 'b')));
                const attackers = defendingSiege.attackers.flatMap(attacker =>
                    view.board[attacker.sourceSquare[0]][attacker.sourceSquare[1]]
                        .filter(other => other.id === attacker.pieceId));
                const hasProtectedUnit = piece.contents.some(unit => protectedUnit(view, unit));
                if (!hasProtectedUnit && entranceVisible && defendingSiege.towerTimer <= 1 &&
                    attackers.length > 0 && defendingSiege.attackers.every(attacker =>
                        distance(view, attacker.sourceSquare, entrance) === 0) &&
                    attackers.length === defendingSiege.attackers.length &&
                    attackers.every(attacker => attacker.inspectable === true) &&
                    attackers.every(attacker => !banned(view, attacker.player)) &&
                    defenders.length >= 2 * attackers.reduce((sum, attacker) => sum + combat(attacker).length, 0) &&
                    defenders.length) {
                    orders.push({ pieceId: piece.id, from: square, to: square, pieceType: piece.type,
                        contents: piece.contents, sallyOut: true, siegeId: defendingSiege.id });
                }
                continue;
            }
            let units = piece.contents.filter(unit => unit.type !== 'r' && unit.prisonerOf == null);
            if (!units.length) continue;
            const heldUnits = new Set();
            for (const mission of missions(view)) {
                if (!canFinishHoldingMission(view, mission)) continue;
                if (mission.kind === 'hold-province' && unitMatches(piece, mission.targetUnit?.id) &&
                    province(view, square) === mission.province) heldUnits.add(mission.targetUnit.id);
                if (mission.kind === 'hold-nearby' && unitMatches(piece, mission.targetUnit?.id) &&
                    distance(view, square, mission.square) === 0) heldUnits.add(mission.targetUnit.id);
                if ((countRaid(mission) && viableCountRaid(view, mission) ||
                    mission.kind === 'raid' && viableLegacyRaid(view, mission)) &&
                    view.provinceOwners[mission.province] === mission.targetPlayer &&
                    distance(view, square, mission.square) === 0) {
                    const raiders = units.filter(unit => ['p', 'n'].includes(unit.type));
                    const keeper = raiders.find(unit => heldUnits.has(unit.id)) || raiders[0];
                    if (keeper) heldUnits.add(keeper.id);
                }
                if (mission.kind === 'fallback' && view.provinceOwners[province(view, square)] === view.player) {
                    units.filter(unit => mission.all || mission.units?.some(target => target.id === unit.id))
                        .forEach(unit => heldUnits.add(unit.id));
                }
            }
            units = units.filter(unit => !heldUnits.has(unit.id));
            if (!units.length) continue;
            const avoiding = missions(view).filter(mission => mission.kind === 'avoid-player')
                .map(mission => mission.targetPlayer);
            if (!heldUnits.size && !isTower(piece) && threats(view, square, locations, 2).some(entry =>
                avoiding.includes(entry.piece.player))) {
                const escape = protectiveMove(view, piece, square, locations, reserved, reservedPieces);
                if (escape) {
                    orders.push(escape);
                    reserved.add(escape.to.join(':'));
                    reservedPieces.add(piece.id);
                    if (escape.mergeWithPieceId) reservedPieces.add(escape.mergeWithPieceId);
                }
                continue;
            }
            const raidingSite = (view.resourceSites || []).find(site =>
                distance(view, square, site.square) === 0 &&
                (!view.provinceOwners[site.province] || !friendly(view, view.provinceOwners[site.province])) &&
                units.some(unit => ['p', 'n'].includes(unit.type)) &&
                ((view.resources[view.player - 1][site.type] || 0) < 3 ||
                    site.type === 'gold' && view.objectives.some(objective =>
                        objective.kind === 'richest' && !objective.completed)));
            const personalMove = missions(view).some(mission =>
                ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province', 'fallback',
                    'hold-unit-group-castle', 'hold-unit-type-castle', 'hold-castle'].includes(mission.kind) &&
                (mission.all || unitMatches(piece, mission.targetUnit?.id) ||
                    mission.units?.some(unit => unitMatches(piece, unit.id)) ||
                    garrisonMission(mission) && needsGarrison(view, mission, locations) &&
                        units.some(unit => eligibleGarrison(mission, unit)) &&
                        viableGarrison(view, mission,
                            distance(view, square, missionCastle(view, mission, locations).square))));
            if (!heldUnits.size && raidingSite && !personalMove && !threats(view, square, locations, 1).length) {
                const reachable = routes(view, square, reserved, (step, occupants) => {
                    const enemy = occupants.find(other => !friendly(view, other.player));
                    return Boolean(enemy && (isTower(enemy) ||
                        attackProbability(view, piece, enemy, step) < 0.55));
                });
                const raidValue = 18 + (raidingSite.type === 'gold' &&
                    view.objectives.some(objective => objective.kind === 'richest') ? 8 : 0);
                const betterMission = targets(view, piece, locations).some(goal => {
                    if (!goal.mission) return false;
                    const path = reachable.get(goal.square.join(':'));
                    return path && scoreGoal(view, goal, path.steps, null, locations,
                        goalCommitments.get(goal.assignmentKey) || 0, path.first) > raidValue;
                });
                if (!betterMission) continue;
            }
            const tower = isTower(piece);
            if (!heldUnits.size && !tower && view.round % 2 === 0 && !personalMove &&
                piece.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null) &&
                !piece.contents.some(unit => unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) &&
                !piece.contents.some(unit => protectedUnit(view, unit)) &&
                siegeBudget.food >= 1 && siegeBudget.wood >= 1) {
                const reachable = routes(view, square, reserved);
                const target = locations.find(entry => isTower(entry.piece) &&
                    !friendly(view, entry.piece.player) && !banned(view, entry.piece.player) &&
                    !missions(view).some(mission => mission.kind === 'no-siege-castle' &&
                        (distance(view, entry.square, mission.square) === 0 ||
                            entry.piece.contents.some(unit => unit.castleId === mission.castleId))) &&
                    reachable.get(entry.square.join(':'))?.steps === 1);
                const goals = targets(view, piece, locations).flatMap(goal => {
                    const path = reachable.get(goal.square.join(':'));
                    return path ? [{ ...goal, path, value: scoreGoal(view, goal, path.steps,
                        null, locations, goalCommitments.get(goal.assignmentKey) || 0, path.first) }] : [];
                });
                const siegeValue = target ? Math.max(0, ...goals.filter(goal =>
                    distance(view, goal.square, target.square) === 0).map(goal => goal.value)) : 0;
                const betterMission = goals.some(goal => goal.mission &&
                    distance(view, goal.square, target?.square || square) !== 0 && goal.value > siegeValue);
                if (target && !betterMission) {
                    orders.push({ pieceId: piece.id, from: square, to: target.square,
                        pieceType: piece.type, contents: piece.contents });
                    siegeBudget.food--;
                    siegeBudget.wood--;
                    reserved.add(target.square.join(':'));
                    reservedPieces.add(piece.id);
                    continue;
                }
            }
            let splitting = tower || heldUnits.size > 0;
            if (tower) {
                const retained = new Set();
                for (const mission of missions(view)) {
                    if (!piece.contents.some(unit => unit.castleId === mission.castleId)) continue;
                    if (!canFinishHoldingMission(view, mission)) continue;
                    if (mission.kind === 'hold-castle') {
                        mission.units?.forEach(unit => retained.add(unit.id));
                    } else if (['hold-unit-group-castle', 'hold-unit-type-castle'].includes(mission.kind)) {
                        const eligible = piece.contents.filter(unit => eligibleGarrison(mission, unit));
                        const keeper = eligible.find(unit => retained.has(unit.id)) ||
                            eligible.find(unit => heldUnits.has(unit.id)) ||
                            eligible.find(unit => protectedUnit(view, unit) || ['k', 'q'].includes(unit.type)) ||
                            eligible[0];
                        if (keeper) retained.add(keeper.id);
                    }
                }
                units = units.filter(unit => {
                    if (retained.has(unit.id) || protectedUnit(view, unit)) return false;
                    if (!['k', 'q'].includes(unit.type)) return true;
                    return missions(view).some(mission =>
                        ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province']
                            .includes(mission.kind) && mission.targetUnit?.id === unit.id ||
                        mission.kind === 'fallback' && (mission.all ||
                            mission.units?.some(target => target.id === unit.id)) ||
                        garrisonMission(mission) && eligibleGarrison(mission, unit) &&
                            needsGarrison(view, mission, locations) &&
                            viableGarrison(view, mission,
                                distance(view, square, missionCastle(view, mission, locations).square)));
                });
                const defendCastle = piece.contents.some(unit =>
                    ['k', 'q'].includes(unit.type) && unit.prisonerOf == null || protectedUnit(view, unit)) ||
                    missions(view).some(mission => mission.kind === 'protect-castle' &&
                        piece.contents.some(unit => unit.castleId === mission.castleId)) ||
                    view.objectives.some(objective =>
                        objective.kind === 'defendor' && !objective.castleLost ||
                        objective.kind === 'capital-loss-penalty' && !objective.completed &&
                            piece.contents.some(unit => unit.castleId === objective.castleId));
                if (defendCastle && threats(view, square, locations, 2).length) continue;
                if (!units.length) continue;
            } else if (piece.contents.some(unit => protectedUnit(view, unit) ||
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type))) {
                if (!heldUnits.size && threats(view, square, locations, 2).length) {
                    const escape = protectiveMove(view, piece, square, locations, reserved, reservedPieces);
                    if (escape) {
                        orders.push(escape);
                        reserved.add(escape.to.join(':'));
                        reservedPieces.add(piece.id);
                        if (escape.mergeWithPieceId) reservedPieces.add(escape.mergeWithPieceId);
                    }
                    continue;
                }
                if (piece.contents.some(unit => protectedUnit(view, unit))) {
                    if (piece.contents.some(unit => unit.prisonerOf != null && protectedUnit(view, unit))) continue;
                    units = units.filter(unit => !protectedUnit(view, unit));
                    splitting = true;
                }
                const royalMission = missions(view).some(mission =>
                    ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province', 'fallback',
                        'hold-unit-group-castle', 'hold-unit-type-castle', 'hold-castle'].includes(mission.kind) &&
                    units.some(unit => ['k', 'q'].includes(unit.type) &&
                        (mission.all || mission.targetUnit?.id === unit.id ||
                            mission.units?.some(target => target.id === unit.id) ||
                            garrisonMission(mission) && eligibleGarrison(mission, unit) &&
                                needsGarrison(view, mission, locations) &&
                                viableGarrison(view, mission,
                                    distance(view, square, missionCastle(view, mission, locations).square)))));
                if (!royalMission && units.some(unit => ['k', 'q'].includes(unit.type))) {
                    units = units.filter(unit => !['k', 'q'].includes(unit.type));
                    splitting = true;
                }
            }
            let forceMarch = !splitting && view.forceMarch.some(token => token.pieceId === piece.id && !token.used);
            if (view.round % 2 === 0 && !forceMarch &&
                view.biomes[square[0]][square[1]] !== 'river') {
                if (!splitting && piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null)) {
                    splitting = true;
                }
                if (splitting) units = units.filter(unit => unit.type !== 'p');
            }
            if (!units.length) continue;
            if (splitting) forceMarch = false;
            const army = splitting ? { ...piece, contents: units } : piece;
            const reachable = routes(view, square, reserved, (step, occupants) => {
                const target = occupants.find(other => !friendly(view, other.player));
                const ownTarget = occupants.find(other => other.player === view.player);
                if (ownTarget && reservedPieces.has(ownTarget.id)) return true;
                if (!target) return false;
                if (isTower(target)) {
                    return splitting || !units.some(unit => unit.type === 'p') ||
                        siegeBudget.food < 1 || siegeBudget.wood < 1 ||
                        missions(view).some(mission => mission.kind === 'no-siege-castle' &&
                            (distance(view, step, mission.square) === 0 ||
                                target.contents.some(unit => unit.castleId === mission.castleId)));
                }
                return attackProbability(view, army, target, step) < 0.55;
            });
            const royalMissionIds = new Set(missions(view)
                .filter(mission => ['hold-province', 'hold-nearby', 'return-unit',
                    'enter-enemy-province', 'fallback', 'hold-unit-group-castle',
                    'hold-unit-type-castle', 'hold-castle'].includes(mission.kind))
                .flatMap(mission => [
                    mission.targetUnit?.id,
                    ...(mission.units || []).map(unit => unit.id)
                ])
                .filter(id => units.some(unit => unit.id === id && ['k', 'q'].includes(unit.type))));
            const royalGarrisonMissions = missions(view).filter(mission => {
                if (!garrisonMission(mission) || !needsGarrison(view, mission, locations) ||
                    !units.some(unit => ['k', 'q'].includes(unit.type) && eligibleGarrison(mission, unit))) {
                    return false;
                }
                const path = reachable.get(missionCastle(view, mission, locations).square.join(':'));
                return path && viableGarrison(view, mission, path.steps);
            });
            const choices = targets(view, army, locations)
                .filter(goal => !royalMissionIds.size && !royalGarrisonMissions.length || goal.mission &&
                    (goal.mission.all || royalMissionIds.has(goal.mission.targetUnit?.id) ||
                        goal.mission.units?.some(unit => royalMissionIds.has(unit.id)) ||
                        royalGarrisonMissions.includes(goal.mission)))
                .map(goal => {
                    const path = reachable.get(goal.square.join(':'));
                    const target = path && path.steps === 1
                        ? view.board[path.first[0]][path.first[1]]
                            .find(other => !friendly(view, other.player) && !isTower(other))
                        : null;
                    const attackOdds = target ? attackProbability(view, army, target, path.first) : null;
                    return { ...goal, step: path?.first, steps: path?.steps,
                        score: path ? scoreGoal(view, goal, path.steps, attackOdds, locations,
                            goalCommitments.get(goal.assignmentKey) || 0, path.first) : 0,
                        attackOdds };
                })
                .filter(goal => goal.step && goal.score > 0)
                .sort((a, b) => b.score - a.score);
            for (const choice of choices) {
                const destination = view.board[choice.step[0]][choice.step[1]];
                const target = destination.find(other => !friendly(view, other.player));
                const ownTarget = destination.find(other => other.player === view.player);
                const personalKinds = ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province'];
                const targetId = personalKinds.includes(choice.mission?.kind) && choice.mission.targetUnit?.id;
                const competing = targetId && missions(view).some(mission =>
                    personalKinds.includes(mission.kind) && mission.targetUnit?.id !== targetId &&
                    units.some(unit => unit.id === mission.targetUnit?.id)) &&
                    (view.round % 2 !== 0 || view.biomes[square[0]][square[1]] === 'river' ||
                        !units.some(unit => unit.id === targetId && unit.type === 'p'));
                const movingUnits = competing ? units.filter(unit => unit.id === targetId) : units;
                const separate = splitting || movingUnits.length < units.length;
                if (target && (banned(view, target.player) || separate && isTower(target))) continue;
                if (target && isTower(target) && missions(view).some(mission =>
                    mission.kind === 'no-siege-castle' && (distance(view, choice.step, mission.square) === 0 ||
                        target.contents.some(unit => unit.castleId === mission.castleId)))) continue;
                if (ownTarget && (distance(view, choice.step, choice.square) !== 0 ||
                    reservedPieces.has(ownTarget.id)) ||
                    destination.some(other => other.player !== view.player &&
                        friendly(view, other.player) && isTower(other)) ||
                    reserved.has(choice.step.join(':'))) continue;
                if (target && isTower(target) && (!movingUnits.some(unit => unit.type === 'p') ||
                    siegeBudget.food < 1 || siegeBudget.wood < 1)) continue;
                if (target && !isTower(target) && attackProbability(view,
                    { ...army, contents: movingUnits }, target, choice.step) < 0.55) continue;
                const order = { pieceId: piece.id, from: square, to: choice.step,
                    pieceType: piece.type, contents: separate ? movingUnits : army.contents };
                if (!separate && forceMarch && piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null)) {
                    order.forceMarch = true;
                }
                if (separate) Object.assign(order, {
                    isUnmerge: true, sourcePieceId: piece.id, unitIds: movingUnits.map(unit => unit.id)
                });
                if (ownTarget) Object.assign(order, {
                    mergeAccepted: true, mergeWithPieceId: ownTarget.id, ...(separate ? { transfer: true } : {})
                });
                orders.push(order);
                if (choice.assignmentKey) {
                    goalCommitments.set(choice.assignmentKey,
                        (goalCommitments.get(choice.assignmentKey) || 0) + 1);
                }
                if (target && isTower(target)) {
                    siegeBudget.food--;
                    siegeBudget.wood--;
                }
                reserved.add(choice.step.join(':'));
                reservedPieces.add(piece.id);
                if (ownTarget) reservedPieces.add(ownTarget.id);
                break;
            }
        }
        for (const { piece, square } of own) {
            for (const unit of piece.contents.filter(entry => entry.prisonerOf === view.player)) {
                const action = prisonerDecision(view, unit, false);
                if (action) orders.push({
                    pieceId: piece.id, unitId: unit.id, prisonerAction: action,
                    from: square, to: square
                });
            }
        }
        orders.sort((a, b) => {
            const priority = order => !order.siegeCancel ? 2 : Number(missions(view).some(mission =>
                mission.kind === 'cancel-siege' && mission.siegeId === order.siegeId &&
                mission.pieceId === order.pieceId));
            return priority(a) - priority(b);
        });
        const selected = orders.slice(0, 64);
        for (const order of selected.filter(entry => entry.forceMarch)) {
            const source = own.find(entry => entry.piece.id === order.pieceId).piece;
            const removed = new Set(selected.filter(entry =>
                entry.prisonerAction && entry.pieceId === order.pieceId).map(entry => entry.unitId));
            if (!source.contents.some(unit => !removed.has(unit.id) &&
                (unit.type === 'p' || unit.prisonerOf != null))) delete order.forceMarch;
        }
        return selected;
    }

    function prisonerDecision(view, unit, newlyCaptured) {
        const relevant = missions(view).filter(mission => mission.targetUnit?.id === unit.id);
        if (newlyCaptured && relevant.some(mission => mission.kind === 'capture-unit' && !mission.triggered)) {
            return 'keep';
        }
        const originalPlayer = unit.originalPlayer ?? unit.player;
        const isEnemyRoyal = ['k', 'q'].includes(unit.type) &&
            originalPlayer >= 1 && originalPlayer <= PLAYERS.length && originalPlayer !== view.player;
        // Scoring follows round advancement; capture itself is not a full custody round.
        const bountyRounds = newlyCaptured ? 9 : Number.isInteger(unit.prisonerSinceRound)
            ? Math.max(1, unit.prisonerSinceRound + 9 - view.round) : 0;
        const bounty = isEnemyRoyal && bountyRounds ? view.objectives.filter(objective =>
            objective.kind === 'bounty' && !objective.completed)
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points)
                ? Math.max(0, objective.points) : 4), 0) : 0;
        const batch = view.missions?.missions || [];
        const remaining = view.missions?.expiresRound - view.round + 1;
        const expires = mission => Number.isFinite(remaining) && batch[batch.length - 1] === mission;
        const points = (kinds, filter = () => true) => relevant.filter(mission =>
            kinds.includes(mission.kind) && filter(mission))
            .reduce((sum, mission) => sum + (Number.isFinite(mission.points)
                ? Math.max(0, mission.points) : mission.kind === 'release-prisoner' ? 1 : 3), 0);
        const holdRounds = mission => Math.max(0, 8 - (mission.streak || 0)) +
            Number(newlyCaptured || unit.prisonerSinceRound >= view.round);
        const viableHolds = relevant.filter(mission => mission.kind === 'hold-prisoner' &&
            (!expires(mission) || holdRounds(mission) <= remaining));
        const hold = points(['hold-prisoner'], mission => viableHolds.includes(mission)) + bounty;
        const executioner = view.objectives.filter(objective => objective.kind === 'executioner')
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points)
                ? Math.max(0, objective.points) : 4), 0);
        const execute = points(['kill-unit', 'kill-royal']) + executioner;
        const release = newlyCaptured ? 0 : points(['release-prisoner']);
        const plotter = view.objectives.filter(objective => objective.kind === 'plotter' &&
            objective.royalUnits?.some(royal => royal.id === unit.id))
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points)
                ? Math.max(0, objective.points) : 4), 0);
        const delay = viableHolds.reduce((max, mission) => Math.max(max, holdRounds(mission)),
            bounty ? bountyRounds : 0);
        const expiringExecute = points(['kill-unit', 'kill-royal'], mission =>
            expires(mission) && delay >= remaining);
        const expiringRelease = newlyCaptured ? 0 : points(['release-prisoner'], mission =>
            expires(mission) && delay >= remaining);
        if (hold && hold >= Math.max(expiringExecute, expiringRelease - plotter)) {
            return newlyCaptured ? 'keep' : null;
        }
        if (execute > 0 && execute >= release - plotter) return 'execute';
        if (release > plotter && release > execute) return 'release';
        return newlyCaptured ? 'keep' : null;
    }

    function captureFate(view, unit) {
        return prisonerDecision(view, unit, true);
    }

    function wantsAlliance(view, other) {
        const held = pieces(view).filter(({ piece }) => piece.player === view.player)
            .flatMap(({ piece }) => piece.contents)
            .concat((view.retreating || []).flatMap(entry => entry.contents || []));
        const bountyRoyals = held.filter(unit => unit.prisonerOf === view.player &&
            unit.originalPlayer >= 1 && unit.originalPlayer <= PLAYERS.length &&
            unit.originalPlayer !== view.player && ['k', 'q'].includes(unit.type) &&
            Number.isInteger(unit.prisonerSinceRound));
        const releasedRoyals = bountyRoyals.filter(unit => unit.originalPlayer === other);
        const otherRoyals = bountyRoyals.filter(unit => unit.originalPlayer !== other);
        const losesBountyProgress = view.objectives.some(objective =>
            objective.kind === 'bounty' && !objective.completed) &&
            releasedRoyals.some(unit => !otherRoyals.some(alternative =>
                alternative.prisonerSinceRound <= unit.prisonerSinceRound));
        return !losesBountyProgress && !keepEnemiesOutThreat(view, other) &&
            !missions(view).some(mission => mission.targetPlayer === other &&
            ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
                'hold-prisoner', 'capture-castle', 'raid', 'raid-three', 'raid-count'].includes(mission.kind)) &&
            !view.objectives.some(objective =>
                ['homewrecker', 'plotter'].includes(objective.kind) && objective.targetPlayer === other &&
                (!objective.completed || objective.kind === 'plotter' && held.some(unit =>
                    unit.prisonerOf === view.player && unit.originalPlayer === other &&
                    objective.royalUnits?.some(royal => royal.id === unit.id))));
    }

    function keepEnemiesOutThreat(view, other) {
        return missions(view).some(mission => mission.kind === 'keep-enemies-out') &&
            pieces(view).some(({ piece, square }) => piece.player === other &&
                piece.contents.some(unit => unit.prisonerOf == null) &&
                view.provinceOwners[province(view, square)] === view.player);
    }

    function spoilsChoice(view, pending) {
        const valuesCastle = pending.kind === 'castle' &&
            (view.objectives.some(objective =>
                ['expansionist', 'monopolist', 'homewrecker'].includes(objective.kind) &&
                !objective.completed) ||
                missions(view).some(mission => mission.kind === 'capture-castle'));
        const valuesPrisoners = pending.kind !== 'castle' &&
            (view.objectives.some(objective => objective.kind === 'plotter' && !objective.completed) ||
                missions(view).some(mission => ['hold-prisoner', 'capture-unit'].includes(mission.kind)));
        if (valuesCastle || valuesPrisoners) return view.player;
        return [...pending.participants].sort((a, b) =>
            (view.scores[a - 1] || 0) - (view.scores[b - 1] || 0) || a - b)[0];
    }

    function mercenaryTarget(view, eligible) {
        const locations = pieces(view);
        const own = locations.filter(entry => entry.piece.player === view.player &&
            eligible.includes(entry.piece.id));
        const hostile = locations.filter(entry => !friendly(view, entry.piece.player) &&
            !isTower(entry.piece) && combat(entry.piece).length);
        const score = entry => {
            const nearest = hostile.reduce((best, enemy) =>
                Math.min(best, distance(view, entry.square, enemy.square)), view.boardSize);
            const threatened = nearest <= 2;
            const defending = isTower(entry.piece) && threatened;
            return (defending ? 12 : 0) + (threatened ? 5 : 0) +
                Math.max(0, 5 - nearest) + Math.min(combat(entry.piece).length, 4);
        };
        own.sort((a, b) => score(b) - score(a) || a.piece.id.localeCompare(b.piece.id));
        return own[0]?.piece.id || null;
    }

    function acceptsTrade(view, trade) {
        const stock = view.resources[view.player - 1];
        if (Object.entries(trade.receive).some(([type, amount]) => (stock[type] || 0) < amount)) return false;
        const foodReserve = view.provinceFood.filter((food, province) =>
            view.provinceFoodOwners[province] === view.player && food <= 3).length;
        const food = stock.food || 0;
        if (food + (trade.give.food || 0) - (trade.receive.food || 0) < Math.min(food, foodReserve)) return false;
        const weight = type => 1 + 2 / (4 + (stock[type] || 0)) +
            (type === 'gold' && view.objectives.some(objective => objective.kind === 'richest') ? 0.25 : 0);
        const value = amounts => Object.entries(amounts)
            .reduce((sum, [type, amount]) => sum + amount * weight(type), 0);
        return value(trade.give) >= value(trade.receive);
    }

    function tradeProposal(view) {
        const stock = view.resources[view.player - 1];
        const keys = ['food', 'wood', 'metal', 'stone', 'horse', 'gold'];
        const neededFood = view.provinceFood.filter((food, province) =>
            view.provinceFoodOwners[province] === view.player && food <= 3).length;
        const shortage = keys.filter(key => (stock[key] || 0) <= 1)
            .sort((a, b) => (a === 'food' ? -1 : stock[a] || 0) -
                (b === 'food' ? -1 : stock[b] || 0))[0];
        const surplus = keys.filter(key => key !== shortage && (stock[key] || 0) >= 4 &&
            (key !== 'food' || stock.food > neededFood + 2) &&
            (key !== 'gold' || !view.objectives.some(objective => objective.kind === 'richest') ||
                stock.gold > 10))
            .sort((a, b) => (stock[b] || 0) - (stock[a] || 0))[0];
        return shortage && surplus ? { give: { [surplus]: 1 }, receive: { [shortage]: 1 } } : null;
    }

    function purchaseAllowed(view, cost, action) {
        const stock = view.resources[view.player - 1];
        const reserve = view.provinceFood.filter((food, province) =>
            view.provinceFoodOwners[province] === view.player && food <= 3).length;
        const food = stock.food || 0;
        if (food - (cost.food || 0) < Math.min(food, reserve)) return false;
        if (!(cost.gold > 0) || (stock.gold || 0) >= 10) return true;
        const value = kind => view.objectives.filter(objective =>
            objective.kind === kind && (kind !== 'builder' || !objective.completed))
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points) ? objective.points : 4), 0);
        const richest = value('richest');
        if (!richest) return true;
        return (['castle', 'resource'].includes(action) && value('builder') > richest) ||
            (((typeof action === 'string' && action.startsWith('pawn-')) || action === 'horse') &&
                value('army') > richest);
    }

    function purchasePriority(view, action, target) {
        const locations = pieces(view);
        const entry = locations.find(({ piece }) => piece.player === view.player &&
            piece.contents.some(unit => unit.id === target || `castle:${unit.id}` === target));
        const unit = entry?.piece.contents.find(item => item.id === target || `castle:${item.id}` === target);
        const nearby = entry ? threats(view, entry.square, locations, 2).length : 0;
        const builder = view.objectives.filter(objective => objective.kind === 'builder' && !objective.completed)
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points) ? objective.points : 4), 0);
        if (action === 'castle') {
            const credited = view.builderProgress?.castles.includes(unit?.castleId || unit?.id);
            const critical = view.objectives.some(objective =>
                objective.kind === 'capital-loss-penalty' && !objective.completed &&
                    objective.castleId === unit?.castleId ||
                objective.kind === 'defendor' && !objective.castleLost);
            return 5 + (nearby ? 9 + (critical ? 5 : 0) : 0) +
                (!credited && (view.builderProgress?.castles.length || 0) < 3 ? builder * 3 : 0);
        }
        if (action === 'resource') {
            const credited = view.builderProgress?.resources.includes(target);
            const [provinceIndex, siteIndex] = target.split(':').map(Number);
            const resources = view.provinceResources?.[provinceIndex];
            const site = Array.isArray(resources) ? resources[siteIndex] : siteIndex === 0 ? resources : null;
            const production = Number.isFinite(site?.productionChance)
                ? 5 + site.productionChance / 20 : 8;
            return production +
                (!credited && (view.builderProgress?.resources.length || 0) < 3 ? builder * 3 : 0);
        }
        if (action === 'armour') return 5 + (nearby ? 6 : 0) + (['k', 'q'].includes(unit?.type) ? 5 : 0);
        if ((typeof action === 'string' && action.startsWith('pawn-')) || action === 'horse') {
            const army = view.objectives.filter(objective => objective.kind === 'army')
                .reduce((sum, objective) => sum + (Number.isFinite(objective.points) ? objective.points : 4), 0);
            return 7 + army + (nearby ? 7 : 0) + (action === 'horse' ? 1 : 0);
        }
        return action === 'lucky' ? 4 : 0;
    }

    function useBattleCard(view, group, cardType) {
        if (!group || !Array.isArray(group.candidates)) return false;
        const players = candidate => candidate.members?.length
            ? candidate.members.map(member => member.player) : [candidate.player];
        const own = candidate => players(candidate).includes(view.player);
        if (!group.candidates.some(own)) return false;
        const altered = { ...group, candidates: group.candidates.map(candidate => ({
            ...candidate,
            ...(cardType === 'inspiring-speech'
                ? own(candidate) ? { moralBonus: (Number(candidate.moralBonus) || 0) + 0.10 } : {}
                : {
                    terrainBonus: players(candidate).some(player => !friendly(view, player))
                        ? 0 : candidate.terrainBonus
                })
        })) };
        const chance = battle => getBattleCandidateData(battle)
            .filter(entry => own(entry.candidate))
            .reduce((sum, entry) => sum + entry.probability, 0);
        const before = chance(group);
        const improvement = chance(altered) - before;
        const units = group.candidates.filter(own).flatMap(candidate => candidate.contents || []);
        const important = units.some(unit => unit.prisonerOf == null &&
            (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)));
        return improvement >= 0.025 && (important || units.length >= 4 || before >= 0.25 && before <= 0.8);
    }

    function forceMarchTarget(view, eligible) {
        return eligible.find(pieceId => {
            const trial = { ...view, forceMarch: [...view.forceMarch, { pieceId, used: false }] };
            return plan(trial).some(order => order.pieceId === pieceId && order.forceMarch);
        }) || null;
    }

    function sabotageTarget(view) {
        if (view.objectives.some(objective =>
            objective.kind === 'pacifist' && !objective.attackedPlayer)) return null;
        return view.provinceFood.flatMap((food, index) => {
            const owner = view.provinceFoodOwners[index];
            if (!Number.isInteger(food) || food <= 0 || !owner || owner === view.player ||
                view.provinceOwners[index] !== owner || !view.activePlayers[owner - 1] ||
                view.eliminated[owner - 1] || friendly(view, owner) || banned(view, owner)) return [];
            const conflicts = food <= 2 && missions(view).some(mission =>
                mission.targetPlayer === owner &&
                (['raid', 'raid-three', 'raid-count'].includes(mission.kind) && mission.province === index ||
                    mission.kind === 'capture-castle' && mission.square &&
                    province(view, mission.square) === index));
            return conflicts ? [] : [index];
        }).sort((a, b) => view.provinceFood[a] - view.provinceFood[b] ||
            (view.scores[view.provinceFoodOwners[b] - 1] || 0) -
                (view.scores[view.provinceFoodOwners[a] - 1] || 0) || a - b)[0] ?? null;
    }

    function mercenaryBidLimit(view, company = null) {
        const stock = view.resources[view.player - 1];
        const neededFood = view.provinceFood.filter((food, province) =>
            view.provinceFoodOwners[province] === view.player && food <= 2).length;
        if ((stock.food || 0) < neededFood + 2) return -1;
        const reserve = view.objectives.some(objective => objective.kind === 'richest') ? 10 : 3;
        const locations = pieces(view);
        const danger = locations.some(({ piece, square }) => piece.player === view.player &&
            (isTower(piece) || piece.contents.some(unit => unit.prisonerOf == null && ['k', 'q'].includes(unit.type))) &&
            threats(view, square, locations, 2).length);
        const strategic = view.objectives.some(objective => objective.kind === 'army') ||
            missions(view).some(mission => company?.type === 'p'
                ? mission.kind === 'capture-castle'
                : company?.type === 'n' && ['raid', 'raid-three', 'raid-count'].includes(mission.kind));
        return Math.min(1 + Number(danger) + Number(strategic), (stock.gold || 0) - 6 - reserve);
    }

    return { plan, scoreGoal, captureFate, wantsAlliance, keepEnemiesOutThreat, mayUseHostileAction,
        spoilsChoice, mercenaryTarget, acceptsTrade,
        tradeProposal, purchaseAllowed, purchasePriority, useBattleCard, forceMarchTarget, sabotageTarget,
        mercenaryBidLimit };
})();
