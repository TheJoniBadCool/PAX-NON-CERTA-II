// Bot strategy operates on the same board and private information visible to its player.
const BotPlayers = (() => {
    const RESOURCE_RESERVES = Object.freeze({
        endangeredFoodThreshold: 3,
        tradeFoodBuffer: 2,
        siegeFood: 1,
        siegeWood: 1,
        richestGold: 10,
        mercenaryGold: 3,
        mercenaryContractGold: 6,
        mercenaryFoodBuffer: 2,
        emergencyPawnFood: 2,
        emergencyPawnGold: 1,
        emergencyPawnMaterial: 1
    });
    const territoryMap = view => getTerritoryMap(view.boardSize, view.mapSeed,
        view.provinceDistribution || 'legacy', view.provinceSizeVariety || 'same',
        view.seaEnabled === true, view.seaShape || 'island', view.mapShape || 'square');
    const squareContents = (view, square) => (square[0] === view.boardSize
        ? view.seaBoard?.[square[1]] : view.board[square[0]]?.[square[1]]) || [];
    const biomeAt = (view, square) => square[0] === view.boardSize && view.seaEnabled
        ? 'sea' : view.biomes?.[square[0]]?.[square[1]];
    const waterAt = (view, square) => ['river', 'sea'].includes(biomeAt(view, square));
    const distance = (view, a, b) =>
        getTerritoryDistance(a, b, territoryMap(view));
    const unitMatches = (piece, id) => piece.contents.some(unit => unit.id === id);
    const isTower = piece => piece.contents.some(unit => unit.type === 'r');
    const friendly = (view, player) => player === view.player || view.diplomacy.some(pair =>
        pair.status === 'allied' && pair.players.includes(view.player - 1) && pair.players.includes(player - 1));
    const combat = piece => piece.contents.filter(unit => unit.prisonerOf == null && unit.type !== 'r');
    const pieces = view => (view.seaEnabled ? view.board.concat([view.seaBoard || []]) : view.board)
        .flatMap((row, r) => row.flatMap((square, c) =>
        square.map(piece => ({ piece, square: [r, c] }))));
    const province = (view, square) => square[0] === view.boardSize ? undefined : view.provinceCells
        ? view.provinceCells[square[0] * view.boardSize + square[1]]
        : territoryMap(view).provinceCells[square[0] * view.boardSize + square[1]];
    const provinceSquares = (view, index) => view.board.flatMap((row, r) =>
        row.flatMap((_, c) => province(view, [r, c]) === index &&
            view.biomes[r][c] !== 'mountain' ? [[r, c]] : []));
    const provinceFoodReserve = view => view.provinceFood.reduce((total, food, index) =>
        total + (view.provinceFoodOwners[index] === view.player && Number.isFinite(food) &&
            food <= RESOURCE_RESERVES.endangeredFoodThreshold ? Math.max(1, 3 - food) : 0), 0);
    const missionBatchActive = view =>
        (!Number.isFinite(view.missions?.startRound) || view.round >= view.missions.startRound) &&
        (!Number.isFinite(view.missions?.expiresRound) || view.round <= view.missions.expiresRound);
    const missions = view => missionBatchActive(view)
        ? (view.missions?.missions || []).filter(mission => mission.status === 'active') : [];
    const prohibitsSiege = (view, square, tower) => missions(view).some(mission =>
        mission.kind === 'no-siege-castle' &&
        (mission.square && distance(view, square, mission.square) === 0 ||
            tower?.contents.some(unit => unit.castleId === mission.castleId)));
    const missionEventSatisfied = mission => Boolean(mission.triggered &&
        ['attack-player', 'attack-unit', 'capture-unit', 'raid'].includes(mission.kind));
    const garrisonMission = mission =>
        ['hold-unit-group-castle', 'hold-unit-type-castle'].includes(mission.kind);
    const requiresHostility = (view, targetPlayer) => view.objectives.some(objective => {
        if (objective.completed) return false;
        if (['defeat', 'death', 'protector', 'homewrecker', 'plotter'].includes(objective.kind)) {
            return objective.targetPlayer === targetPlayer;
        }
        return objective.kind === 'conquer' && Boolean(objective.castleId) &&
            pieces(view).some(({ piece }) => piece.player === targetPlayer &&
                piece.contents.some(unit => unit.type === 'r' &&
                    unit.castleId === objective.castleId));
    });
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
    const viableHoldCastle = (view, mission, steps) => Array.isArray(mission.units) &&
        mission.units.length > 0 && mission.units.every(target => pieces(view).some(({ piece }) =>
            piece.player === view.player && piece.contents.some(unit =>
                unit.id === target.id && unit.prisonerOf == null))) &&
        viableGarrison(view, mission, steps);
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
    const validCountRaidSite = (view, mission) => Array.isArray(mission.square) &&
        Number.isInteger(mission.province) &&
        view.provinceOwners[mission.province] === mission.targetPlayer &&
        !friendly(view, mission.targetPlayer) &&
        (view.resourceSites || []).some(site => site.province === mission.province &&
            site.type === mission.resourceType && site.square?.[0] === mission.square[0] &&
            site.square?.[1] === mission.square[1]);
    const viableCountRaid = (view, mission, steps = 0) => {
        if (!validCountRaidSite(view, mission)) return false;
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
    const viablePrisonerPursuit = (view, mission, steps) => {
        const batch = view.missions?.missions || [];
        if (batch[batch.length - 1] !== mission || !Number.isFinite(view.missions?.expiresRound)) return true;
        const remaining = view.missions.expiresRound - view.round + 1;
        return Math.max(1, steps) + 8 <= remaining;
    };
    const goalRewardMultiplier = points =>
        0.75 + Math.min(6, Math.max(1, points)) / 8;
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
        const points = Number.isFinite(mission.points) ? mission.points : 2;
        const remaining = view.missions?.expiresRound - view.round + 1;
        const namedHold = ['hold-nearby', 'hold-province'].includes(mission.kind)
            ? holdTiming(view, mission, steps, firstSquare) : null;
        const progress = mission.kind === 'hold-prisoner' ? 0 : namedHold ? namedHold.progress :
            steps > 1 && garrisonMission(mission) ? 0 : Math.max(0, mission.streak || mission.turns || 0);
        const needed = mission.kind === 'hold-prisoner' ? 9 :
            Math.max(1, (mission.required || 1) - progress);
        const minimumRounds = namedHold ? namedHold.minimumRounds : steps + needed - 1;
        // Only the last unfinished mission is discarded at refresh; the others carry over.
        const batch = view.missions?.missions || [];
        const expires = batch[batch.length - 1] === mission;
        const urgency = !expires || !Number.isFinite(remaining) ? 1 :
            remaining < minimumRounds ? 0.05 : remaining <= minimumRounds + 1 ? 1.25 : 1;
        const progressBonus = Math.min(0.25, progress / Math.max(1, mission.required || 1) * 0.25);
        return base * goalRewardMultiplier(points) * urgency * (1 + progressBonus);
    };
    const protectedUnit = (view, unit) => missions(view).some(mission =>
        ['stay-still', 'protect-unit', 'avoid-capture', 'avoid-kill', 'hold-prisoner']
            .includes(mission.kind) && mission.targetUnit?.id === unit.id &&
        (mission.kind !== 'hold-prisoner' ||
            unit.prisonerOf === view.player && mission.targetPlayer === (unit.originalPlayer ?? unit.player)) &&
        (mission.kind !== 'stay-still' || viableStayStill(view, mission)));
    const shouldYieldCastle = (view, castleId) => {
        if (!castleId) return false;
        const points = (objective, fallback = 4) =>
            Number.isFinite(objective.points) ? objective.points : fallback;
        const reward = view.objectives.filter(objective =>
            objective.kind === 'lose' && objective.castleId === castleId && !objective.completed)
            .reduce((sum, objective) => sum + Math.max(0, points(objective)), 0);
        if (!reward) return false;
        const cost = view.objectives.reduce((sum, objective) => {
            if (objective.kind === 'defendor' && !objective.castleLost) {
                return sum + Math.max(0, points(objective));
            }
            if (objective.kind === 'conquer' && objective.castleId === castleId &&
                objective.completed) return sum + Math.max(0, points(objective));
            if (objective.kind === 'capital-loss-penalty' && objective.castleId === castleId &&
                !objective.completed) return sum + Math.max(0, -points(objective, -6));
            return sum;
        }, 0) + missions(view).filter(mission =>
            mission.kind === 'protect-castle' && mission.castleId === castleId)
            .reduce((sum, mission) => sum + Math.max(0, points(mission, 3)), 0);
        return reward > cost;
    };
    const threats = (view, square, locations, radius = 2) => locations.filter(({ piece, square: other }) =>
        !friendly(view, piece.player) && !isTower(piece) && combat(piece).length &&
        distance(view, square, other) <= radius);
    const urgentDefenseCastle = view => {
        const locations = pieces(view);
        const candidates = locations.flatMap(({ piece, square }) => {
            if (piece.player !== view.player || !isTower(piece)) return [];
            const provinceIndex = province(view, square);
            if (view.provinceOwners[provinceIndex] !== view.player ||
                view.provinceRecruitmentUsed?.[provinceIndex]) return [];
            const towers = piece.contents.filter(unit => unit.type === 'r' && unit.prisonerOf == null);
            const hasRoyal = piece.contents.some(unit =>
                ['k', 'q'].includes(unit.type) && unit.prisonerOf == null);
            const hasCapital = towers.some(tower => view.objectives?.some(objective =>
                objective.kind === 'capital-loss-penalty' && !objective.completed &&
                objective.castleId === (tower.castleId || tower.id)));
            if (!hasRoyal && !hasCapital) return [];
            const visibleThreats = threats(view, square, locations)
                .filter(({ piece: enemy }) => activeOpponent(view, enemy.player));
            if (!visibleThreats.length) return [];
            return towers.map(tower => ({
                id: tower.id,
                square,
                royal: hasRoyal,
                capital: hasCapital,
                pressure: visibleThreats.length
            }));
        });
        candidates.sort((a, b) => Number(b.royal) - Number(a.royal) ||
            Number(b.capital) - Number(a.capital) || b.pressure - a.pressure ||
            a.id.localeCompare(b.id));
        return candidates[0] || null;
    };
    const urgentDefenseReserve = view => {
        const castle = urgentDefenseCastle(view);
        if (!castle) return {};
        const knownUnits = pieces(view).flatMap(({ piece }) =>
            piece.contents.map(unit => ({ unit, owner: piece.player })))
            .concat((view.retreating || []).flatMap(entry =>
                (entry.contents || []).map(unit => ({ unit, owner: unit.player }))));
        if (knownUnits.filter(({ unit, owner }) =>
            (unit.originalPlayer ?? unit.player ?? owner) === view.player &&
            unit.type === 'p' && !unit.mercenaryCompany).length >= 6) return {};
        const stock = view.resources?.[view.player - 1] || {};
        const reserve = {
            food: Math.min(RESOURCE_RESERVES.emergencyPawnFood, Math.max(0, stock.food || 0)),
            gold: Math.min(RESOURCE_RESERVES.emergencyPawnGold, Math.max(0, stock.gold || 0))
        };
        const material = ['stone', 'metal', 'wood']
            .filter(resource => (stock[resource] || 0) >= RESOURCE_RESERVES.emergencyPawnMaterial)
            .sort((a, b) => (stock[b] || 0) - (stock[a] || 0) || a.localeCompare(b))[0];
        if (material) reserve[material] = RESOURCE_RESERVES.emergencyPawnMaterial;
        return reserve;
    };
    const isUrgentDefenseRecruit = (view, action, target) =>
        typeof action === 'string' && action.startsWith('pawn-') &&
        urgentDefenseCastle(view)?.id === String(target).replace(/^castle:/, '');
    const banned = (view, target) => target >= 1 && target <= PLAYERS.length && (view.objectives.some(objective =>
        objective.kind === 'pacifist' && !objective.attackedPlayer) ||
        missions(view).some(mission => ['no-attack-player', 'avoid-player'].includes(mission.kind) &&
            mission.targetPlayer === target));
    const activeOpponent = (view, target) => Number.isInteger(target) &&
        target >= 1 && target <= PLAYERS.length && target !== view.player &&
        view.activePlayers?.[target - 1] !== false && !view.eliminated?.[target - 1] &&
        !friendly(view, target);
    const activeHostilePlayer = (view, target) => activeOpponent(view, target) && !banned(view, target);
    const mayUseHostileAction = (view, target) => !banned(view, target);
    const mayUseGlobalHostileAction = view => PLAYERS.every(other =>
        other.id === view.player || !view.activePlayers?.[other.id - 1] ||
        view.eliminated?.[other.id - 1] || !banned(view, other.id));
    const defensiveAssetValue = (view, piece) => {
        const points = (objective, fallback = 4) =>
            Number.isFinite(objective.points) ? Math.max(0, objective.points) : fallback;
        const castleId = isTower(piece)
            ? piece.contents.find(unit => unit.type === 'r')?.castleId : null;
        const castleValue = castleId ? view.objectives.reduce((value, objective) => {
            if (objective.kind === 'defendor' && !objective.castleLost) {
                return value + points(objective);
            }
            if (objective.castleId !== castleId) return value;
            if (objective.kind === 'capital-loss-penalty' && !objective.completed) {
                return value + Math.abs(objective.points || -6);
            }
            if (objective.kind === 'conquer' && objective.completed) return value + points(objective);
            if (objective.kind === 'lose' && !objective.completed) return value - points(objective);
            return value;
        }, 0) : 0;
        const royalValue = piece.contents.reduce((value, unit) => {
            if (unit.prisonerOf != null || !['k', 'q'].includes(unit.type)) return value;
            return value + view.objectives.reduce((royalValue, objective) => {
                if (objective.kind === 'clean-dynasty' &&
                    objective.royalUnits?.some(royal => royal.id === unit.id)) {
                    return royalValue + points(objective);
                }
                if (objective.kind === 'royal-death-penalty' && !objective.completed &&
                    objective.unitIds?.includes(unit.id)) {
                    return royalValue + Math.abs(objective.points || -6);
                }
                return royalValue;
            }, 0);
        }, 0);
        return castleValue + royalValue;
    };

    const expansionistPriority = view => {
        const opponents = PLAYERS.map((_, index) => index)
            .filter(index => index !== view.player - 1 &&
                view.activePlayers?.[index] !== false && !view.eliminated?.[index]);
        if (!opponents.length) return 1;
        const provinceCount = player => view.provinceOwners
            .filter(owner => owner === player + 1).length;
        const ownProvinces = provinceCount(view.player - 1);
        const leadingOpponent = Math.max(...opponents.map(provinceCount));
        if (ownProvinces > leadingOpponent) return 0.75;
        const provincesToLead = Math.max(1, leadingOpponent - ownProvinces + 1);
        return Math.max(0.75, 1.3 - provincesToLead * 0.1);
    };
    const expansionistCastlePriority = (view, square, castles) => {
        const targetProvince = province(view, square);
        if (view.provinceOwners[targetProvince] === view.player ||
            castles.some(entry => entry.piece.player !== view.player &&
                friendly(view, entry.piece.player) &&
                province(view, entry.square) === targetProvince)) return 0;
        const remainingCastles = castles.filter(entry =>
            province(view, entry.square) === targetProvince && entry.piece.player !== view.player);
        return remainingCastles.length ? 1 / remainingCastles.length : 0;
    };

    const richestObjective = view => view.objectives.find(objective =>
        objective.kind === 'richest' && !objective.completed);
    const monopolistResourceTypes = objective => Array.isArray(objective.resourceTypes)
        ? objective.resourceTypes
        : typeof objective.resourceType === 'string' ? [objective.resourceType] : [];
    const richestGoldSiteFactor = view => {
        if (!richestObjective(view)) return 0;
        const gold = Math.max(0, Number(view.resources?.[view.player - 1]?.gold) || 0);
        const ownScore = Number(view.scores?.[view.player - 1]) || 0;
        const leadingScore = PLAYERS.reduce((best, player) => {
            const index = player.id - 1;
            if (index === view.player - 1 || view.activePlayers?.[index] === false ||
                view.eliminated?.[index]) return best;
            return Math.max(best, Number(view.scores?.[index]) || 0);
        }, ownScore);
        // Ten Gold is the existing Richest purchase reserve. Further site
        // investment tapers to a quarter by 15 Gold; public score deficit can
        // restore up to a 50% urgency bonus without inspecting enemy stocks.
        const reserveNeed = Math.max(0.25, 1 - gold / (RESOURCE_RESERVES.richestGold * 2));
        const scoreUrgency = 1 + Math.min(12, Math.max(0, leadingScore - ownScore)) / 24;
        return reserveNeed * scoreUrgency;
    };
    const goldSiteYield = (view, site) => {
        const provinceResources = view.provinceResources?.[site.province];
        const resources = Array.isArray(provinceResources)
            ? provinceResources
            : provinceResources ? [provinceResources] : [];
        const resource = resources.find(entry => entry?.type === 'gold');
        const interval = getResourceProductionInterval(view.resourceProductionInterval ?? 1);
        if (!resource) return 1 / interval;
        const chance = Number.isFinite(resource.productionChance)
            ? Math.max(0, Math.min(100, resource.productionChance)) / 100 : 1;
        return chance * (resource.productionUpgraded ? 2 : 1) / interval;
    };
    const hordeHasResourceHolder = (view, locations) =>
        locations.some(({ piece }) => piece.player === view.player && piece.contents.some(unit =>
            unit.player === view.player && unit.prisonerOf == null && ['k', 'q'].includes(unit.type))) ||
        (view.retreating || []).some(entry => (entry.contents || []).some(unit =>
            unit.player === view.player && unit.prisonerOf == null && ['k', 'q'].includes(unit.type)));
    const hordeRaidValue = (view, square) => (view.resourceSites || [])
        .filter(site => site.square?.[0] === square[0] && site.square?.[1] === square[1] &&
            (!view.provinceOwners[site.province] || !friendly(view, view.provinceOwners[site.province])))
        .reduce((total, site) => {
            const stock = view.resources[view.player - 1][site.type] || 0;
            const need = stock < 1 && ['food', 'wood'].includes(site.type) ? 50 :
                stock < 3 ? 38 : 14;
            const chance = Number.isFinite(site.productionChance)
                ? Math.max(0, Math.min(100, site.productionChance)) / 100 : 0;
            return total + need * chance * (site.productionUpgraded ? 2 : 1) /
                getResourceProductionInterval(view.resourceProductionInterval ?? 1);
        }, 0);

    function scoreGoal(view, goal, steps, attackOdds, locations = [], commitments = 0,
        firstSquare = goal.square, army = null) {
        if (goal.mission && (!missionBatchActive(view) ||
            (goal.mission.status && goal.mission.status !== 'active') ||
            missionEventSatisfied(goal.mission))) return 0;
        if (goal.mission && !['hold-nearby', 'hold-province'].includes(goal.mission.kind)) {
            const batch = view.missions?.missions || [];
            const remaining = view.missions?.expiresRound - view.round + 1;
            if (batch[batch.length - 1] === goal.mission && Number.isFinite(remaining) &&
                Math.max(1, steps) > remaining) return 0;
        }
        if (goal.mission && countRaid(goal.mission) &&
            !viableCountRaid(view, goal.mission, steps)) return 0;
        if (goal.mission?.kind === 'raid' && !viableLegacyRaid(view, goal.mission, steps)) return 0;
        if (goal.mission && garrisonMission(goal.mission) &&
            !viableGarrison(view, goal.mission, steps)) return 0;
        if (goal.mission?.kind === 'hold-castle' &&
            !viableHoldCastle(view, goal.mission, steps)) return 0;
        if (goal.mission?.kind === 'hold-prisoner' &&
            !viablePrisonerPursuit(view, goal.mission, steps)) return 0;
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
            value *= goalRewardMultiplier(points);
            if (goal.objective.kind === 'expansionist' && !goal.objective.completed) {
                value *= expansionistPriority(view);
            }
        }
        if (attackOdds !== null) value *= 0.85 + 0.3 * attackOdds;

        const nearbyThreats = threats(view, firstSquare, locations, 1)
            .filter(entry => distance(view, firstSquare, entry.square) > 0);
        const threatPressure = army
            ? nearbyThreats.reduce((sum, entry) =>
                sum + attackProbability(view, entry.piece, army, firstSquare), 0)
            : nearbyThreats.length;
        const criticalArmy = army?.contents.some(unit => unit.prisonerOf == null &&
            (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)));
        const powerfulRiskWeight = 0.35 + Math.min(0.3, powerfulObjectivePoints(view) * 0.025);
        value /= 1 + threatPressure * (criticalArmy ? 0.65 : powerfulRiskWeight);
        if (view.visibility?.[firstSquare[0]]?.[firstSquare[1]] === false) value *= 0.85;
        const protectedAsset = locations.find(({ piece, square }) =>
            goal.square && piece.player === view.player && square[0] === goal.square[0] &&
            square[1] === goal.square[1] &&
            (isTower(piece) || piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type))));
        if (protectedAsset && threats(view, protectedAsset.square, locations, 3).length) {
            const assetValue = defensiveAssetValue(view, protectedAsset.piece);
            value *= Math.max(0.7, 1 + Math.max(-8, Math.min(18, assetValue)) / 24);
        }

        return value / (1 + Math.max(0, steps) * 0.65) / (1 + Math.max(0, commitments) * 0.75);
    }

    function attackProbability(view, attacker, defender, square) {
        if (!combat(defender).length) return 1;
        const normalized = piece => piece.contents.map(unit =>
            unit.type === '?' ? { ...unit, type: 'p' } : unit);
        const uncertainty = piece => Math.min(0.3, 0.1 * Math.max(
            piece.contents.filter(unit => unit.type === '?').length,
            piece.inspectable === false ? 1 : 0));
        const biome = biomeAt(view, square);
        const held = view.hillHeld?.[square[0]]?.[square[1]] || [];
        const knownHillDefense = held.some(entry => entry.player === defender.player &&
            entry.unitIds.some(id => defender.contents.some(unit => unit.id === id)));
        const unknownEnemyHillDefense = biome === 'hill' && defender.player !== view.player;
        const terrain = biome === 'forest' || biome === 'hill' &&
            (knownHillDefense || unknownEnemyHillDefense) ? 0.25 : 0;
        const candidates = [
            { player: attacker.player, pieceId: attacker.id, contents: normalized(attacker) },
            { player: defender.player, pieceId: defender.id, contents: normalized(defender),
                isStationary: true, terrainBonus: terrain }
        ];
        const probability = waterAt(view, square)
            ? 0.5 : getBattleCandidateData({ candidates })[0].probability;
        return Math.max(0.01, Math.min(0.99,
            probability + uncertainty(attacker) - uncertainty(defender)));
    }

    const powerfulObjectivePoints = view => (view.objectives || [])
        .filter(objective => objective.kind === 'army')
        .reduce((sum, objective) =>
            sum + Math.max(0, Number.isFinite(objective.points) ? objective.points : 4), 0);
    const minimumAttackProbability = view =>
        0.55 + Math.min(0.08, powerfulObjectivePoints(view) * 0.006);
    const redundantAttackProbability = view =>
        Math.min(0.9, minimumAttackProbability(view) + 0.2);

    function visibleResourceRaiders(view, locations) {
        return (view.resourceSites || []).flatMap(site => {
            if (view.provinceOwners[site.province] !== view.player || !site.square) return [];
            return locations.filter(({ piece, square }) =>
                square[0] === site.square[0] && square[1] === site.square[1] &&
                activeHostilePlayer(view, piece.player) && !isTower(piece) &&
                combat(piece).length && (piece.inspectable === false ||
                    combat(piece).some(unit => ['p', 'n'].includes(unit.type))))
                .map(entry => ({ ...entry, site }));
        });
    }

    function targets(view, army, locations) {
        const goals = [];
        const add = (square, weight, mission = null, objective = null, response = null) => {
            if (!square) return;
            const missionIndex = mission ? (view.missions?.missions || []).indexOf(mission) : -1;
            const objectiveIndex = objective ? (view.objectives || []).indexOf(objective) : -1;
            const signature = values => JSON.stringify(values.map(value => value ?? null));
            const missionSignature = mission && signature([
                mission.kind, mission.targetUnit?.id, mission.targetPlayer, mission.province,
                mission.castleId, mission.resourceType, mission.square?.join(',')
            ]);
            const objectiveSignature = objective && signature([
                objective.kind, objective.targetPlayer, objective.unitId, objective.castleId,
                objective.resourceTypes?.slice().sort().join(',')
            ]);
            goals.push({
                square, weight, mission, objective, response,
                assignmentKey: missionIndex >= 0 ? `mission:${missionIndex}` :
                    objectiveIndex >= 0 ? `objective:${objectiveIndex}` :
                        `square:${square[0]}:${square[1]}`,
                continuityKey: missionIndex >= 0 ? `mission:${missionIndex}:${missionSignature}` :
                    objectiveIndex >= 0 ? `objective:${objectiveIndex}:${objectiveSignature}` :
                        `square:${square[0]}:${square[1]}`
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
                    const range = biomeAt(view, square) === 'forest' ? 1 : 2;
                    getTerritoriesInRange(square, range,
                        territoryMap(view),
                        next => !squareContents(view, next).length)
                        .filter(({ square: next, distance }) => distance > 0 &&
                            !squareContents(view, next).some(piece => piece.player !== view.player))
                        .forEach(({ square: next }) => add(next, weight, mission, objective));
                });
        };
        for (const mission of missions(view)) {
            if (missionEventSatisfied(mission)) continue;
            if (mission.kind === 'attack-player' &&
                !activeHostilePlayer(view, mission.targetPlayer)) continue;
            const addMission = (square, weight) => add(square, weight, mission);
            if (['stay-still', 'protect-unit', 'avoid-capture', 'avoid-kill'].includes(mission.kind) &&
                ownMission(mission)) continue;
            if (['protect-unit', 'avoid-capture', 'avoid-kill'].includes(mission.kind) &&
                !isTower(army) &&
                !army.contents.some(unit => unit.prisonerOf == null &&
                    (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)))) {
                const protectedTarget = locations.find(({ piece }) =>
                    piece.player === view.player && piece.contents.some(unit =>
                        unit.id === mission.targetUnit?.id && unit.prisonerOf == null));
                const danger = protectedTarget
                    ? threats(view, protectedTarget.square, locations, 2) : [];
                if (danger.length && !protectiveMove(view, protectedTarget.piece,
                    protectedTarget.square, locations, new Set(), new Set())) {
                    addMission(protectedTarget.square, 42);
                    danger.forEach(entry => addMission(entry.square, 32));
                }
            }
            if (['hold-province', 'return-unit', 'enter-enemy-province'].includes(mission.kind) &&
                ownMission(mission) &&
                (mission.kind !== 'return-unit' || view.provinceOwners[mission.province] === view.player) &&
                (mission.kind !== 'enter-enemy-province' ||
                    view.provinceOwners[mission.province] === mission.targetPlayer &&
                    activeOpponent(view, mission.targetPlayer))) {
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
            if (mission.kind === 'capture-castle' && activeHostilePlayer(view, mission.targetPlayer) &&
                army.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null)) {
                const targetCastle = locations.find(({ piece, square }) => isTower(piece) &&
                    (mission.castleId
                        ? piece.contents.some(unit => unit.castleId === mission.castleId)
                        : square[0] === mission.square?.[0] && square[1] === mission.square?.[1]));
                const targetStillOwned = targetCastle
                    ? targetCastle.piece.player === mission.targetPlayer
                    : view.visibility?.[mission.square?.[0]]?.[mission.square?.[1]] !== true;
                if (targetStillOwned) addMission(mission.square, 35);
            }
            if (garrisonMission(mission) &&
                army.contents.some(unit => eligibleGarrison(mission, unit)) &&
                needsGarrison(view, mission, locations)) {
                const castle = missionCastle(view, mission, locations);
                const source = locations.find(entry => entry.piece.id === army.id);
                if (source && viableGarrison(view, mission, distance(view, source.square, castle.square))) {
                    addMission(castle.square, 40);
                }
            }
            if (mission.kind === 'hold-castle' && ownMission(mission) &&
                army.contents.some(unit => unit.prisonerOf == null &&
                    mission.units?.some(target => target.id === unit.id)) &&
                viableHoldCastle(view, mission, 1)) {
                const castle = missionCastle(view, mission, locations);
                if (castle) addMission(castle.square, 40);
            }
            if (['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
                'hold-prisoner', 'free-prisoner'].includes(mission.kind)) {
                if (mission.kind !== 'attack-player' && !mission.targetUnit?.id) continue;
                const matchesMissionTarget = ({ piece }) => {
                    if (friendly(view, piece.player) || banned(view, piece.player)) return false;
                    if (mission.kind === 'attack-player') return piece.player === mission.targetPlayer;
                    const target = piece.contents.find(unit => unit.id === mission.targetUnit.id);
                    if (!target) return false;
                    if (mission.kind === 'attack-unit') return piece.inspectable !== false &&
                        (mission.targetPlayer == null || piece.player === mission.targetPlayer) &&
                        target.prisonerOf == null;
                    if (mission.kind === 'kill-unit') {
                        return piece.inspectable !== false && target.prisonerOf == null;
                    }
                    if (mission.kind === 'capture-unit') {
                        return piece.inspectable !== false && piece.player === mission.targetPlayer &&
                            target.prisonerOf == null;
                    }
                    if (mission.kind === 'free-prisoner') {
                        return piece.player === mission.targetPlayer &&
                            target.prisonerOf === mission.targetPlayer &&
                            (target.originalPlayer ?? target.player) === view.player;
                    }
                    if (mission.kind === 'hold-prisoner') {
                        return piece.inspectable !== false &&
                            (target.originalPlayer ?? target.player) === mission.targetPlayer;
                    }
                    if (mission.kind === 'kill-royal') {
                        return piece.player === mission.targetPlayer && target.prisonerOf == null &&
                            ['k', 'q'].includes(target.type) &&
                            (target.originalPlayer ?? target.player) === mission.targetPlayer;
                    }
                    return true;
                };
                locations.filter(matchesMissionTarget)
                    .forEach(entry => addMission(entry.square, 35));
                if (!['attack-unit', 'kill-unit', 'kill-royal'].includes(mission.kind) &&
                    mission.targetUnit && mission.targetPlayer &&
                    !locations.some(({ piece }) => unitMatches(piece, mission.targetUnit.id))) {
                    scout(mission.targetPlayer, 24, mission);
                }
            }
            if (mission.kind === 'protect-resource') {
                const siteExists = (view.resourceSites || []).some(site =>
                    site.province === mission.province && site.type === mission.resourceType &&
                    site.square?.[0] === mission.square?.[0] &&
                    site.square?.[1] === mission.square?.[1]);
                if (siteExists && view.provinceOwners[mission.province] === view.player) {
                    const danger = threats(view, mission.square, locations, 3);
                    danger.forEach(entry => addMission(entry.square, 42));
                    if (danger.length) addMission(mission.square, 30);
                }
            }
            if (mission.kind === 'protect-castle') {
                const castle = castles.find(({ piece }) => piece.player === view.player &&
                    piece.contents.some(unit => unit.castleId === mission.castleId));
                if (castle && threats(view, castle.square, locations, 3).length) addMission(castle.square, 42);
            }
            if (mission.kind === 'keep-enemies-out') {
                const intruders = locations.filter(({ piece, square }) =>
                    !friendly(view, piece.player) && piece.player >= 1 &&
                    piece.player <= PLAYERS.length && view.activePlayers?.[piece.player - 1] &&
                    !view.eliminated?.[piece.player - 1] &&
                    view.provinceOwners[province(view, square)] === view.player);
                if (intruders.length) {
                    intruders.forEach(entry => addMission(entry.square, 42));
                } else if (!isTower(army) && !army.contents.some(unit => unit.prisonerOf == null &&
                    (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)))) {
                    const borderSquares = view.provinceOwners.flatMap((owner, index) =>
                        owner === view.player ? provinceSquares(view, index) : []);
                    for (const square of borderSquares) {
                        if (squareContents(view, square).some(piece => friendly(view, piece.player))) continue;
                        const neighbors = getTerritoryNeighbors(...square, territoryMap(view));
                        const reachableEntry = neighbors.some(next => {
                            if (biomeAt(view, next) === 'mountain' ||
                                view.provinceOwners[province(view, next)] === view.player) return false;
                            const enemy = locations.find(entry =>
                                entry.square[0] === next[0] && entry.square[1] === next[1] &&
                                entry.piece.player >= 1 && entry.piece.player <= PLAYERS.length &&
                                view.activePlayers?.[entry.piece.player - 1] &&
                                !view.eliminated?.[entry.piece.player - 1] &&
                                !friendly(view, entry.piece.player) && combat(entry.piece).length &&
                                entry.piece.inspectable !== false);
                            return Boolean(enemy) && threats(view, square, locations, 1)
                                .filter(entry => entry.piece.inspectable !== false)
                                .every(entry => attackProbability(view, entry.piece, army, square) <
                                    minimumAttackProbability(view));
                        });
                        if (reachableEntry) addMission(square, 28);
                    }
                }
            }
        }
        for (const { piece, square } of castles) {
            if (piece.player === view.player || friendly(view, piece.player) || banned(view, piece.player)) continue;
            if (!army.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null)) continue;
            if (prohibitsSiege(view, square, piece)) continue;
            let weight = piece.player === REBEL_PLAYER_ID ? 22 : 14;
            const hasExpansionist = view.objectives.some(objective =>
                objective.kind === 'expansionist' && !objective.completed);
            const expansionistTargetWeight = hasExpansionist
                ? expansionistCastlePriority(view, square, castles) : 1;
            if (hasExpansionist) {
                weight += 8 * Math.max(0, expansionistPriority(view) - 1);
                if (expansionistTargetWeight > 0) weight *= expansionistTargetWeight;
            }
            const homewrecker = view.objectives.filter(objective =>
                objective.kind === 'homewrecker' && !objective.completed &&
                objective.targetPlayer === piece.player);
            if (homewrecker.length) weight += Math.max(8, ...homewrecker.map(objective =>
                (Number.isFinite(objective.points) ? objective.points : 4) * 2));
            const canAffordSiege = (view.resources[view.player - 1].food || 0) >= 1 &&
                (view.resources[view.player - 1].wood || 0) >= 1;
            if (!view.horde || canAffordSiege) add(square, weight);
            if (view.horde && canAffordSiege && (!combat(piece).length ||
                attackProbability(view, army, piece, square) >= minimumAttackProbability(view))) {
                add(square, 95, null, null, 'horde-recovery');
            }
            for (const objective of view.objectives) {
                if (objective.completed) continue;
                const objectiveExpansionistWeight = objective.kind === 'expansionist'
                    ? expansionistCastlePriority(view, square, castles) : 1;
                const provinceHasMonopolySite = (view.resourceSites || []).some(site =>
                    site.province === province(view, square) &&
                    monopolistResourceTypes(objective).includes(site.type));
                const alliedTowerBlocksControl = castles.some(entry =>
                    entry.piece.player !== view.player && friendly(view, entry.piece.player) &&
                    province(view, entry.square) === province(view, square));
                const targetsCastle = objective.kind === 'expansionist' && objectiveExpansionistWeight > 0 ||
                    objective.kind === 'homewrecker' &&
                        activeHostilePlayer(view, objective.targetPlayer) &&
                        objective.targetPlayer === piece.player ||
                    objective.kind === 'monopolist' && provinceHasMonopolySite &&
                        view.provinceOwners[province(view, square)] !== view.player &&
                        !alliedTowerBlocksControl ||
                    objective.kind === 'conquer' && activeHostilePlayer(view, piece.player) &&
                        objective.castleId &&
                        piece.contents.some(unit =>
                        unit.castleId === objective.castleId) ||
                    ['defeat', 'protector'].includes(objective.kind) &&
                        activeHostilePlayer(view, objective.targetPlayer) &&
                        objective.targetPlayer === piece.player;
                if (!targetsCastle) continue;
                const points = Number.isFinite(objective.points) ? Math.max(0, objective.points) : 4;
                const objectiveWeight = objective.kind === 'monopolist' ? 1 + points / 12 :
                    (0.25 + Math.min(points, 12) / 24) *
                    (objective.kind === 'expansionist' ? objectiveExpansionistWeight : 1);
                add(square, weight * objectiveWeight, null, objective);
            }
            const richest = richestObjective(view);
            if (richest && !friendly(view, view.provinceOwners[province(view, square)])) {
                for (const site of view.resourceSites || []) {
                    if (site.type !== 'gold' || site.province !== province(view, square)) continue;
                    const value = goldSiteYield(view, site) * richestGoldSiteFactor(view);
                    if (value > 0) add(square, 24 * value, null, richest);
                }
            }
        }
        for (const { piece, square } of locations) {
            if (piece.player !== view.player || piece.id === army.id) continue;
            const siege = isTower(piece) && view.sieges?.find(entry =>
                distance(view, entry.towerSquare, square) === 0);
            const castleId = piece.contents.find(unit => unit.type === 'r')?.castleId;
            const hasRoyal = piece.contents.some(unit => unit.prisonerOf == null &&
                ['k', 'q'].includes(unit.type));
            if (siege && (hasRoyal || !shouldYieldCastle(view, castleId))) {
                for (const attacker of siege.attackers) {
                    const enemy = locations.find(entry => entry.piece.id === attacker.pieceId &&
                        distance(view, entry.square, attacker.sourceSquare) === 0 &&
                        !friendly(view, entry.piece.player));
                    if (enemy && !banned(view, enemy.piece.player)) {
                        add(enemy.square, 240);
                    }
                }
            }
            const criticalCastle = isTower(piece) && (piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) ||
                view.objectives.some(objective =>
                    objective.kind === 'defendor' && !objective.castleLost ||
                    objective.kind === 'capital-loss-penalty' && !objective.completed &&
                        objective.castleId && piece.contents.some(unit =>
                            unit.castleId === objective.castleId) &&
                        !shouldYieldCastle(view, objective.castleId)) ||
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
        for (const { piece, square } of locations) {
            if (!activeHostilePlayer(view, piece.player) || !combat(piece).length) continue;
            const provinceIndex = province(view, square);
            const owner = view.provinceOwners[provinceIndex];
            const ownerIndex = Number.isInteger(owner) ? owner - 1 : -1;
            if (owner === view.player || !friendly(view, owner) ||
                ownerIndex < 0 || view.activePlayers?.[ownerIndex] === false ||
                view.eliminated?.[ownerIndex]) continue;
            const threatensCastle = locations.some(({ piece: ally, square: castleSquare }) =>
                ally.player === owner && isTower(ally) &&
                distance(view, castleSquare, square) <= 2);
            const occupiesResourceSite = (view.resourceSites || []).some(site =>
                site.square?.[0] === square[0] && site.square?.[1] === square[1]);
            add(square, 72 + (threatensCastle ? 48 : 0) +
                (occupiesResourceSite ? 35 : 0));
        }
        for (const { square, site } of visibleResourceRaiders(view, locations)) {
            const foodShortage = site.type === 'food' &&
                ((view.resources[view.player - 1].food || 0) < provinceFoodReserve(view) + 2 ||
                    Number.isFinite(view.provinceFood[site.province]) &&
                        view.provinceFood[site.province] <= 2);
            add(square, foodShortage ? 160 : 90, null, null, 'resource-raid');
        }
        if (army.contents.some(unit => unit.prisonerOf == null && ['p', 'n'].includes(unit.type))) {
            for (const site of view.resourceSites || []) {
                const owner = view.provinceOwners[site.province];
                if (owner && friendly(view, owner)) continue;
                if (view.horde) {
                    if (!hordeHasResourceHolder(view, locations) || !site.square ||
                        locations.some(({ piece, square }) => piece.player === view.player &&
                            piece.id !== army.id && square[0] === site.square[0] &&
                            square[1] === site.square[1] && piece.contents.some(unit =>
                                unit.prisonerOf == null && ['p', 'n'].includes(unit.type)))) continue;
                    const value = hordeRaidValue(view, site.square);
                    if (value > 0) add(site.square, value, null, null, 'horde-raid');
                    continue;
                }
                const stock = view.resources[view.player - 1][site.type] || 0;
                let weight = stock < 3 ? 18 : 8;
                const richest = richestObjective(view);
                if (site.type === 'gold' && richest) {
                    weight += 8 * goldSiteYield(view, site) * richestGoldSiteFactor(view);
                }
                add(site.square, weight, null, site.type === 'gold' ? richest || null : null);
            }
        }
        for (const objective of view.objectives) {
            if (['defeat', 'death', 'protector'].includes(objective.kind) && !objective.completed &&
                activeHostilePlayer(view, objective.targetPlayer) &&
                (objective.kind !== 'death' || typeof objective.unitId === 'string' &&
                    objective.unitId.length > 0)) {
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
                // Executioner only advances when a captured prisoner is
                // executed. Pursue visible, inspectable combatants belonging
                // to an active hostile player; hidden contents, rebels,
                // prisoners, inactive players, and Pacifist/no-attack targets
                // cannot establish an eligible capture from this observation.
                locations.filter(({ piece }) => activeHostilePlayer(view, piece.player) &&
                    piece.inspectable !== false && combat(piece).length)
                    .forEach(({ square }) => add(square, weight, null, objective));
            }
            if (objective.kind !== 'plotter' || objective.completed ||
                !activeHostilePlayer(view, objective.targetPlayer)) continue;
            const royals = objective.royalUnits || [];
            const targetsRoyal = unit => royals.length
                ? royals.some(royal => royal.id === unit.id) : ['k', 'q'].includes(unit.type);
            const visible = locations.filter(({ piece }) => activeHostilePlayer(view, piece.player) &&
                (royals.length || piece.player === objective.targetPlayer) &&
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
        const queue = [{ square: from, first: null, steps: 0, travelRounds: 0 }];
        const seen = new Set([key(from)]);
        const reachable = new Map();
        const gateAllows = (tower, square, other) => {
            const gate = tower.contents.find(unit => unit.type === 'r')?.gate;
            return gate && square[0] + gate[0] === other[0] && square[1] + gate[1] === other[1];
        };
        for (let cursor = 0; cursor < queue.length; cursor++) {
            const current = queue[cursor];
            const [r, c] = current.square;
            if (current.first && squareContents(view, current.square).some(isTower)) continue;
            for (const next of getTerritoryNeighbors(r, c, territoryMap(view))) {
                if (!isValidTerritoryReference(next, territoryMap(view)) ||
                    biomeAt(view, next) === 'mountain' || seen.has(key(next))) continue;
                const sourceTower = squareContents(view, current.square).find(isTower);
                const targetTower = squareContents(view, next).find(isTower);
                if (sourceTower && !gateAllows(sourceTower, current.square, next) ||
                    targetTower && !gateAllows(targetTower, next, current.square)) continue;
                const occupants = squareContents(view, next);
                if (occupants.some(piece => !friendly(view, piece.player) && banned(view, piece.player)) ||
                    occupants.some(piece => piece.player === view.player &&
                        (piece.contents.some(isRiverTransitioning) ||
                            view.sieges?.some(siege => siege.attackers.some(attacker =>
                                attacker.pieceId === piece.id)))) ||
                    occupants.some(piece => piece.player !== view.player &&
                        friendly(view, piece.player) && isTower(piece)) ||
                    current.first === null && (reserved.has(key(next)) ||
                        blockedFirst(next, occupants))) continue;
                seen.add(key(next));
                const crossing = waterAt(view, current.square) !== waterAt(view, next);
                const entry = { square: next, first: current.first || next,
                    steps: current.steps + 1,
                    travelRounds: current.travelRounds + 1 + Number(crossing) };
                reachable.set(key(next), entry);
                queue.push(entry);
            }
        }
        return reachable;
    }

    function protectiveMove(view, piece, square, locations, reserved, reservedPieces) {
        if (piece.contents.some(isRiverTransitioning)) return null;
        const royalStack = piece.contents.some(unit =>
            unit.prisonerOf == null && ['k', 'q'].includes(unit.type));
        if (!royalStack && missions(view).some(mission => mission.kind === 'stay-still' &&
            unitMatches(piece, mission.targetUnit?.id) && viableStayStill(view, mission))) return null;
        const enemies = threats(view, square, locations, 2);
        if (!enemies.length) return null;
        const resting = piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null);
        const forced = view.round % 2 === 0 && resting && view.forceMarch.some(token =>
            token.pieceId === piece.id && !token.used);
        if (view.round % 2 === 0 && resting && !forced &&
            !waterAt(view, square)) return null;
        const risk = (position, defenders = piece) => locations.reduce((sum, entry) => {
            if (friendly(view, entry.piece.player) || isTower(entry.piece) ||
                !combat(entry.piece).length) return sum;
            const separation = distance(view, position, entry.square);
            if (separation >= 3) return sum;
            const attackOdds = attackProbability(view, entry.piece, defenders, position);
            return sum + attackOdds * (3 - separation);
        }, 0);
        const currentRisk = risk(square);
        const options = [...routes(view, square, reserved).values()].filter(path => {
            if (path.steps !== 1 || view.visibility?.[path.square[0]]?.[path.square[1]] === false) return false;
            const occupants = squareContents(view, path.square);
            const friendlyStack = occupants.find(other => other.player === view.player);
            const defenders = friendlyStack
                ? { ...piece, contents: [...piece.contents, ...friendlyStack.contents] } : piece;
            return occupants.every(other => friendly(view, other.player)) &&
                !occupants.some(other => other.player === view.player && reservedPieces.has(other.id)) &&
                risk(path.square, defenders) < currentRisk;
        }).sort((a, b) => risk(a.square) - risk(b.square) ||
            Number(squareContents(view, b.square).some(isTower)) -
            Number(squareContents(view, a.square).some(isTower)));
        if (!options.length) return null;
        const destination = options[0].square;
        const target = squareContents(view, destination)
            .find(other => other.player === view.player);
        return {
            pieceId: piece.id, from: square, to: destination,
            pieceType: piece.type, contents: piece.contents,
            ...(forced ? { forceMarch: true } : {}),
            ...(target ? { mergeAccepted: true, mergeWithPieceId: target.id } : {})
        };
    }

    function allocateGoalPreferences(view, armies, locations) {
        const options = armies.flatMap(({ piece, square }) => {
            if (view.immobilized || piece.contents.some(isRiverTransitioning) ||
                view.sieges?.some(siege => siege.attackers.some(attacker => attacker.pieceId === piece.id)) ||
                view.sieges?.some(siege => distance(view, siege.towerSquare, square) === 0) ||
                piece.contents.some(unit => unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) &&
                    threats(view, square, locations, 2).length) return [];
            const units = piece.contents.filter(unit => unit.type !== 'r' && unit.prisonerOf == null);
            if (!units.length) return [];
            const reachable = routes(view, square, new Set(), (step, occupants) => {
                const target = occupants.find(other => !friendly(view, other.player));
                if (!target) return false;
                if (isTower(target)) return !units.some(unit => unit.type === 'p') ||
                    view.resources[view.player - 1].food < 1 ||
                    view.resources[view.player - 1].wood < 1 ||
                    prohibitsSiege(view, step, target);
                return attackProbability(view, piece, target, step) < minimumAttackProbability(view);
            });
            const bestByKey = new Map();
            for (const goal of targets(view, piece, locations)) {
                const path = reachable.get(goal.square.join(':'));
                if (!path) continue;
                const target = path.steps === 1
                    ? squareContents(view, path.first)
                        .find(other => !friendly(view, other.player) && !isTower(other))
                    : null;
                const attackOdds = target ? attackProbability(view, piece, target, path.first) : null;
                const score = scoreGoal(view, goal, path.travelRounds, attackOdds,
                    locations, 0, path.first, piece);
                if (score <= 0) continue;
                const candidate = { key: goal.assignmentKey, goal, score, attackOdds,
                    steps: path.steps, first: path.first, square: goal.square };
                const previous = bestByKey.get(candidate.key);
                if (!previous || candidate.score > previous.score ||
                    candidate.score === previous.score && candidate.steps < previous.steps ||
                    candidate.score === previous.score && candidate.steps === previous.steps &&
                        (candidate.square[0] < previous.square[0] ||
                            candidate.square[0] === previous.square[0] &&
                                    candidate.square[1] < previous.square[1])) {
                    bestByKey.set(candidate.key, candidate);
                }
            }
            if (!bestByKey.size) return [];
            const goals = [...bestByKey.values()];
            const priorAssignments = (view.goalAssignments || []).filter(record =>
                piece.contents.some(unit => unit.id === record.unitId) &&
                goals.some(goal => goal.goal.continuityKey === record.continuityKey))
                .map(record => ({ ...record,
                    progress: Math.max(0, record.completedSteps || 0) +
                            (record.lastSquare ? distance(view, record.lastSquare, square) : 0)
                }));
            const previous = priorAssignments.sort((a, b) => b.progress - a.progress ||
                (a.continuityKey < b.continuityKey ? -1 :
                    a.continuityKey > b.continuityKey ? 1 : 0))[0];
            const previousGoal = previous && goals.find(goal =>
                goal.goal.continuityKey === previous.continuityKey);
            const scored = goals.map(goal => {
                if (!previousGoal) return goal;
                if (goal.goal.continuityKey === previous.continuityKey) {
                    return { ...goal,
                            score: goal.score * (1 + Math.min(0.5, previous.progress * 0.08)) };
                }
                const investment = Math.min(1, previous.progress * 0.12);
                const relativeValue = previousGoal.score /
                    Math.max(1, previousGoal.score + goal.score);
                return { ...goal, score: goal.score / (1 + investment * relativeValue) };
            }).filter(goal => goal.score > 0)
                .sort((a, b) => b.score - a.score || a.steps - b.steps ||
                    a.square[0] - b.square[0] || a.square[1] - b.square[1] ||
                    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
            const best = scored[0];
            return best ? [{ piece, square, goals: scored, bestKey: best.key,
                bestScore: best.score, regret: best.score - (scored[1]?.score || 0) }] : [];
        });

        options.sort((a, b) => b.regret - a.regret ||
            a.goals.length - b.goals.length || b.bestScore - a.bestScore ||
            a.piece.id.localeCompare(b.piece.id));
        return {
            preferences: new Map(options.map(option => [option.piece.id, option.bestKey])),
            ordered: options
        };
    }

    function plan(view) {
        const locations = pieces(view);
        const orders = [];
        const goalAssignments = [];
        const reserved = new Set();
        const reservedPieces = new Set();
        const committedAttackers = new Map();
        const ownByStrength = locations.filter(entry => entry.piece.player === view.player)
            .sort((a, b) => combat(b.piece).length - combat(a.piece).length ||
                a.piece.id.localeCompare(b.piece.id));
        const urgentRoyals = ownByStrength.filter(({ piece, square }) =>
            !isTower(piece) && piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) &&
            threats(view, square, locations, 2).length > 0);
        const allocation = allocateGoalPreferences(view,
            ownByStrength.filter(entry => !urgentRoyals.includes(entry)), locations);
        const allocatedIds = new Set(allocation.ordered.map(entry => entry.piece.id));
        const own = [
            ...urgentRoyals,
            ...allocation.ordered,
            ...ownByStrength.filter(entry => !allocatedIds.has(entry.piece.id) &&
                !urgentRoyals.includes(entry))
        ];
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
                const tower = squareContents(view, existingSiege.towerSquare)
                    .find(isTower);
                if (tower && prohibitsSiege(view, existingSiege.towerSquare, tower)) cancel = true;
                if (tower && banned(view, tower.player) ||
                    piece.contents.some(unit => protectedUnit(view, unit))) cancel = true;
                const joining = existingSiege.attackers.filter(entry => entry.player === view.player)
                    .flatMap(entry => squareContents(view, entry.sourceSquare)
                        .filter(other => other.id === entry.pieceId &&
                            other.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null) &&
                            !other.contents.some(unit => protectedUnit(view, unit))));
                const coordinated = { ...piece, contents: joining.flatMap(other => other.contents) };
                const canAssault = !view.immobilized && attacker.timer === 0 && tower &&
                    !friendly(view, tower.player) &&
                    (tower.inspectable !== false || existingSiege.towerTimer <= -2) &&
                    attackProbability(view, coordinated, tower, existingSiege.towerSquare) >=
                        minimumAttackProbability(view) &&
                    piece.contents.some(unit => unit.type === 'p' && unit.prisonerOf == null);
                if (cancel || canAssault) orders.push({
                    pieceId: piece.id, from: square, to: cancel ? square : existingSiege.towerSquare,
                    pieceType: piece.type, contents: piece.contents,
                    siegeId: existingSiege.id, ...(cancel ? { siegeCancel: true } : { siegeAssault: true })
                });
                continue;
            }
            if (view.immobilized) continue;
            const exposedRoyal = !isTower(piece) && piece.contents.some(unit =>
                unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) &&
                threats(view, square, locations, 2).length > 0;
            if (exposedRoyal) {
                const escape = protectiveMove(view, piece, square, locations, reserved, reservedPieces);
                if (escape) {
                    orders.push(escape);
                    reserved.add(escape.to.join(':'));
                    reservedPieces.add(piece.id);
                    if (escape.mergeWithPieceId) reservedPieces.add(escape.mergeWithPieceId);
                }
                continue;
            }
            const defendingSiege = view.sieges?.find(siege => distance(view, siege.towerSquare, square) === 0);
            if (defendingSiege) {
                const defenders = combat(piece);
                const gate = piece.contents.find(unit => unit.type === 'r')?.gate;
                const entrance = gate && [square[0] + gate[0], square[1] + gate[1]];
                const entranceVisible = entrance && isValidTerritoryReference(entrance, territoryMap(view)) &&
                    view.visibility?.[entrance[0]]?.[entrance[1]] === true &&
                    (biomeAt(view, entrance) !== 'forest' ||
                        locations.some(entry => entry.piece.player === view.player &&
                            distance(view, entry.square, entrance) === 1 &&
                            combat(entry.piece).some(unit => unit.type === 'b')));
                const attackers = defendingSiege.attackers.flatMap(attacker =>
                    squareContents(view, attacker.sourceSquare)
                        .filter(other => other.id === attacker.pieceId));
                const hasProtectedUnit = piece.contents.some(unit => protectedUnit(view, unit));
                const hasRoyal = piece.contents.some(unit =>
                    unit.prisonerOf == null && ['k', 'q'].includes(unit.type));
                const yieldForObjective = !hasRoyal && shouldYieldCastle(view,
                    piece.contents.find(unit => unit.type === 'r')?.castleId);
                if (!hasProtectedUnit && !yieldForObjective && entranceVisible &&
                    defendingSiege.towerTimer <= 1 &&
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
                if (['return-unit', 'enter-enemy-province'].includes(mission.kind) &&
                    units.some(unit => unit.id === mission.targetUnit?.id) &&
                    province(view, square) === mission.province &&
                    view.provinceOwners[mission.province] ===
                        (mission.kind === 'return-unit' ? view.player : mission.targetPlayer)) {
                    heldUnits.add(mission.targetUnit.id);
                }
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
                (view.horde ? hordeHasResourceHolder(view, locations) && hordeRaidValue(view, square) > 0 :
                (view.resources[view.player - 1][site.type] || 0) < 3 ||
                site.type === 'gold' &&
                    goldSiteYield(view, site) * richestGoldSiteFactor(view) >= 0.5));
            const personalMove = missions(view).some(mission =>
                ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province', 'fallback',
                    'hold-unit-group-castle', 'hold-unit-type-castle', 'hold-castle'].includes(mission.kind) &&
                (mission.kind !== 'hold-castle' || viableHoldCastle(view, mission, 1)) &&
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
                        attackProbability(view, piece, enemy, step) < minimumAttackProbability(view)));
                });
                const raidValue = view.horde ? hordeRaidValue(view, square) * 0.6 :
                    18 + (raidingSite.type === 'gold'
                        ? 8 * goldSiteYield(view, raidingSite) * richestGoldSiteFactor(view) : 0);
                const canSiegeWhole = view.objectives.some(objective =>
                    objective.kind === 'monopolist' && !objective.completed) || view.horde;
                const canLeaveForSiege = canSiegeWhole && !isTower(piece) &&
                    !piece.contents.some(unit => protectedUnit(view, unit) ||
                        unit.prisonerOf == null && ['k', 'q'].includes(unit.type)) &&
                    units.some(unit => unit.type === 'p') &&
                    siegeBudget.food >= 1 && siegeBudget.wood >= 1;
                const controlRoutes = canLeaveForSiege ? routes(view, square, reserved, (step, occupants) => {
                    const enemy = occupants.find(other => !friendly(view, other.player));
                    return Boolean(enemy && (isTower(enemy)
                        ? prohibitsSiege(view, step, enemy)
                        : attackProbability(view, piece, enemy, step) < minimumAttackProbability(view)));
                }) : null;
                const betterGoal = targets(view, piece, locations).some(goal => {
                    if (!goal.mission && goal.response !== 'resource-raid' &&
                        goal.response !== 'horde-raid' &&
                        !(canLeaveForSiege && (goal.objective?.kind === 'monopolist' ||
                            goal.response === 'horde-recovery'))) {
                        return false;
                    }
                    const path = (goal.mission || goal.response === 'resource-raid' ||
                        goal.response === 'horde-raid'
                        ? reachable : controlRoutes).get(goal.square.join(':'));
                    return path && scoreGoal(view, goal, path.travelRounds, null, locations,
                        goalCommitments.get(goal.assignmentKey) || 0, path.first, piece) > raidValue;
                });
                if (!betterGoal) continue;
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
                    !prohibitsSiege(view, entry.square, entry.piece) &&
                    reachable.get(entry.square.join(':'))?.steps === 1);
                const goals = targets(view, piece, locations).flatMap(goal => {
                    const path = reachable.get(goal.square.join(':'));
                    return path ? [{ ...goal, path, value: scoreGoal(view, goal, path.travelRounds,
                        null, locations, goalCommitments.get(goal.assignmentKey) || 0,
                        path.first, piece) }] : [];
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
            let counterRaidOnly = false;
            if (tower) {
                const retained = new Set();
                for (const mission of missions(view)) {
                    if (!piece.contents.some(unit => unit.castleId === mission.castleId)) continue;
                    if (mission.kind === 'hold-castle'
                        ? !viableHoldCastle(view, mission, 1)
                        : !canFinishHoldingMission(view, mission)) continue;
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
                const hasRoyal = piece.contents.some(unit =>
                    unit.prisonerOf == null && ['k', 'q'].includes(unit.type));
                const defendCastle = hasRoyal || piece.contents.some(unit => protectedUnit(view, unit)) ||
                    missions(view).some(mission => mission.kind === 'protect-castle' &&
                        piece.contents.some(unit => unit.castleId === mission.castleId)) ||
                    view.objectives.some(objective =>
                        objective.kind === 'defendor' && !objective.castleLost ||
                        objective.kind === 'capital-loss-penalty' && !objective.completed &&
                            objective.castleId && piece.contents.some(unit =>
                                unit.castleId === objective.castleId));
                const nearbyEnemies = threats(view, square, locations, 2);
                counterRaidOnly = Boolean(defendCastle && nearbyEnemies.length);
                if (counterRaidOnly && !visibleResourceRaiders(view, locations).length) continue;
                const protectGarrison = counterRaidOnly && hasRoyal || view.objectives.some(objective =>
                    objective.kind === 'defendor' && !objective.castleLost ||
                    objective.kind === 'capital-loss-penalty' && !objective.completed &&
                        objective.castleId && piece.contents.some(unit =>
                            unit.castleId === objective.castleId));
                if (protectGarrison &&
                    !missions(view).some(mission => mission.all)) {
                    const missionUnits = new Set(missions(view).flatMap(mission => [
                        mission.targetUnit?.id,
                        ...(mission.units || []).map(unit => unit.id)
                    ]).filter(Boolean));
                    const alreadyGuarded = counterRaidOnly && piece.contents.some(unit =>
                        unit.prisonerOf == null && !['r', 'k', 'q'].includes(unit.type) &&
                        (heldUnits.has(unit.id) || retained.has(unit.id) || protectedUnit(view, unit) ||
                            view.round % 2 === 0 && unit.type === 'p'));
                    const available = units.filter(unit => !['k', 'q'].includes(unit.type) &&
                        !protectedUnit(view, unit) && !missionUnits.has(unit.id));
                    const keeper = alreadyGuarded ? null : counterRaidOnly && view.round % 2 === 0
                        ? available.find(unit => unit.type === 'p') || available[0] : available[0];
                    if (keeper) retained.add(keeper.id);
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
                    (mission.kind !== 'hold-castle' || viableHoldCastle(view, mission, 1)) &&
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
                !waterAt(view, square)) {
                if (!splitting && piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null)) {
                    splitting = true;
                }
                if (splitting) units = units.filter(unit => unit.type !== 'p');
            }
            if (!units.length) continue;
            if (counterRaidOnly) {
                const movingIds = new Set(units.map(unit => unit.id));
                const garrison = { ...piece, contents: piece.contents.filter(unit => !movingIds.has(unit.id)) };
                if (!combat(garrison).length || threats(view, square, locations, 2).some(enemy =>
                    attackProbability(view, enemy.piece, garrison, square) >= minimumAttackProbability(view))) {
                    continue;
                }
            }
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
                        prohibitsSiege(view, step, target);
                }
                return attackProbability(view, army, target, step) < minimumAttackProbability(view);
            });
            const royalMissionIds = new Set(missions(view)
                .filter(mission => ['hold-province', 'hold-nearby', 'return-unit',
                    'enter-enemy-province', 'fallback', 'hold-unit-group-castle',
                    'hold-unit-type-castle', 'hold-castle'].includes(mission.kind) &&
                    (mission.kind !== 'hold-castle' || viableHoldCastle(view, mission, 1)))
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
            const candidateGoals = targets(view, army, locations)
                .filter(goal => !counterRaidOnly || goal.response === 'resource-raid')
                .filter(goal => !royalMissionIds.size && !royalGarrisonMissions.length || goal.mission &&
                    (goal.mission.all || royalMissionIds.has(goal.mission.targetUnit?.id) ||
                        goal.mission.units?.some(unit => royalMissionIds.has(unit.id)) ||
                        royalGarrisonMissions.includes(goal.mission)))
                .map(goal => {
                    const path = reachable.get(goal.square.join(':'));
                    const target = path && path.steps === 1
                        ? squareContents(view, path.first)
                            .find(other => !friendly(view, other.player) && !isTower(other))
                        : null;
                    const attackOdds = target ? attackProbability(view, army, target, path.first) : null;
                    return { ...goal, step: path?.first, steps: path?.steps,
                        score: path ? scoreGoal(view, goal, path.travelRounds, attackOdds, locations,
                            goalCommitments.get(goal.assignmentKey) || 0, path.first, army) : 0,
                        attackOdds };
                })
                .filter(goal => goal.step && goal.score > 0);
            const priorAssignments = (view.goalAssignments || []).filter(record =>
                army.contents.some(unit => unit.id === record.unitId) &&
                candidateGoals.some(goal => goal.continuityKey === record.continuityKey))
                .map(record => {
                    const progress = Math.max(0, record.completedSteps || 0) +
                        (record.lastSquare ? distance(view, record.lastSquare, square) : 0);
                    return { ...record, progress };
                });
            const previous = priorAssignments.sort((a, b) => b.progress - a.progress ||
                (a.continuityKey < b.continuityKey ? -1 :
                    a.continuityKey > b.continuityKey ? 1 : 0))[0];
            const previousGoal = previous && candidateGoals.find(goal =>
                goal.continuityKey === previous.continuityKey);
            if (previousGoal) {
                const previousScore = previousGoal.score;
                for (const goal of candidateGoals) {
                    if (goal.continuityKey === previous.continuityKey) {
                        goal.score *= 1 + Math.min(0.5, previous.progress * 0.08);
                    } else {
                        const investment = Math.min(1, previous.progress * 0.12);
                        const relativeValue = previousScore /
                            Math.max(1, previousScore + goal.score);
                        goal.score /= 1 + investment * relativeValue;
                    }
                }
            }
            const choices = candidateGoals
                .filter(goal => goal.score > 0)
                .sort((a, b) => b.score - a.score || a.steps - b.steps ||
                    Number(b.assignmentKey === allocation.preferences.get(piece.id)) -
                        Number(a.assignmentKey === allocation.preferences.get(piece.id)) ||
                    a.square[0] - b.square[0] || a.square[1] - b.square[1] ||
                    (a.assignmentKey < b.assignmentKey ? -1 :
                        a.assignmentKey > b.assignmentKey ? 1 : 0));
            const personalKinds = ['hold-province', 'hold-nearby', 'return-unit', 'enter-enemy-province'];
            for (const choice of choices) {
                const targetAtGoal = squareContents(view, choice.square)
                    .find(other => !friendly(view, other.player) && !isTower(other));
                const priorAttack = committedAttackers.get(choice.square.join(':'));
                if (targetAtGoal?.inspectable === true && combat(targetAtGoal).length &&
                    priorAttack?.assignmentKey === choice.assignmentKey &&
                    !personalKinds.includes(choice.mission?.kind) &&
                    attackProbability(view, { ...army, contents: priorAttack.contents },
                        targetAtGoal, choice.square) >= redundantAttackProbability(view)) {
                    continue;
                }
                const destination = squareContents(view, choice.step);
                const target = destination.find(other => !friendly(view, other.player));
                const ownTarget = destination.find(other => other.player === view.player);
                const fallbackUnits = choice.mission?.kind === 'fallback' && !choice.mission.all
                    ? (choice.mission.units || []).map(unit => unit.id).filter(Boolean) : [];
                const garrisonUnit = choice.mission && garrisonMission(choice.mission) &&
                    needsGarrison(view, choice.mission, locations)
                    ? units.filter(unit => eligibleGarrison(choice.mission, unit))
                        .sort((a, b) => Number(protectedUnit(view, a) || ['k', 'q'].includes(a.type)) -
                            Number(protectedUnit(view, b) || ['k', 'q'].includes(b.type)) ||
                            a.id.localeCompare(b.id))[0]
                    : null;
                const castleHoldUnits = choice.mission?.kind === 'hold-castle'
                    ? (choice.mission.units || []).map(unit => unit.id).filter(Boolean) : [];
                const targetIds = personalKinds.includes(choice.mission?.kind)
                    ? [choice.mission.targetUnit?.id].filter(Boolean)
                    : fallbackUnits.length ? fallbackUnits
                        : castleHoldUnits.length ? castleHoldUnits
                            : garrisonUnit ? [garrisonUnit.id] : [];
                const assignedUnits = targetIds.length
                    ? units.filter(unit => targetIds.includes(unit.id)) : [];
                const canSeparateTarget = view.round % 2 !== 0 ||
                    waterAt(view, square) ||
                    !assignedUnits.some(unit => unit.type === 'p');
                const separateTarget = canSeparateTarget && assignedUnits.length > 0 &&
                    assignedUnits.length < units.length;
                const movingUnits = separateTarget ? assignedUnits : units;
                const separate = splitting || movingUnits.length < units.length;
                if (target && (banned(view, target.player) || separate && isTower(target))) continue;
                if (target && isTower(target) && prohibitsSiege(view, choice.step, target)) continue;
                if (ownTarget && ((isTower(ownTarget) &&
                    distance(view, choice.step, choice.square) !== 0) ||
                    reservedPieces.has(ownTarget.id)) ||
                    destination.some(other => other.player !== view.player &&
                        friendly(view, other.player) && isTower(other)) ||
                    reserved.has(choice.step.join(':'))) continue;
                if (target && isTower(target) && (!movingUnits.some(unit => unit.type === 'p') ||
                    siegeBudget.food < 1 || siegeBudget.wood < 1)) continue;
                if (target && !isTower(target) && attackProbability(view,
                    { ...army, contents: movingUnits }, target, choice.step) <
                    minimumAttackProbability(view)) continue;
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
                const retainedProgress = previous?.continuityKey === choice.continuityKey
                    ? previous.progress : 0;
                goalAssignments.push(...movingUnits.map(unit => ({
                    unitId: unit.id, pieceId: piece.id,
                    assignmentKey: choice.assignmentKey,
                    continuityKey: choice.continuityKey,
                    square: choice.square, lastSquare: square,
                    completedSteps: retainedProgress,
                    orderFrom: square, orderTo: choice.step
                })));
                if (choice.assignmentKey) {
                    goalCommitments.set(choice.assignmentKey,
                        (goalCommitments.get(choice.assignmentKey) || 0) + 1);
                }
                if (choice.steps === 1 && targetAtGoal?.inspectable === true &&
                    combat(targetAtGoal).length) {
                    committedAttackers.set(choice.square.join(':'), {
                        assignmentKey: choice.assignmentKey, contents: movingUnits
                    });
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
        const selectedOrders = new Set(selected.map(order =>
            `${order.pieceId}:${order.from.join(':')}:${order.to.join(':')}`));
        // Keep private continuity data off the validated and transmitted orders.
        Object.defineProperty(selected, 'goalAssignments', {
            value: goalAssignments.filter(assignment => selectedOrders.has(
                `${assignment.pieceId}:${assignment.orderFrom.join(':')}:${assignment.orderTo.join(':')}`))
        });
        return selected;
    }

    function prisonerDecision(view, unit, newlyCaptured) {
        const relevant = missions(view).filter(mission => mission.targetUnit?.id === unit.id);
        const originalPlayer = unit.originalPlayer ?? unit.player;
        const matchingOwner = mission => mission.targetPlayer == null ||
            mission.targetPlayer === originalPlayer;
        const captureMissions = newlyCaptured
            ? relevant.filter(mission => mission.kind === 'capture-unit' && !mission.triggered &&
                mission.targetPlayer === originalPlayer)
            : [];
        const releaseMissions = relevant.filter(mission => mission.kind === 'release-prisoner' &&
            mission.targetPlayer === originalPlayer);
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
            mission.targetPlayer === originalPlayer &&
            (newlyCaptured || unit.prisonerOf === view.player) &&
            (!expires(mission) || holdRounds(mission) <= remaining));
        const hold = points(['hold-prisoner'], mission => viableHolds.includes(mission)) + bounty;
        const capture = points(['capture-unit'], mission => captureMissions.includes(mission));
        // Only a currently unscored Executioner lead can add objective value
        // to an execution. The bot intentionally does not infer hidden
        // execution counts or award itself points for another capture.
        const executioner = view.objectives.filter(objective =>
            objective.kind === 'executioner' && !objective.completed)
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points)
                ? Math.max(0, objective.points) : 4), 0);
        const execute = points(['kill-unit', 'kill-royal'], mission =>
            matchingOwner(mission) && (mission.kind !== 'kill-royal' || isEnemyRoyal)) +
            executioner;
        const release = newlyCaptured ? 0 :
            points(['release-prisoner'], mission => releaseMissions.includes(mission));
        const plotter = view.objectives.filter(objective => objective.kind === 'plotter' &&
            objective.royalUnits?.some(royal => royal.id === unit.id))
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points)
                ? Math.max(0, objective.points) : 4), 0);
        const delay = viableHolds.reduce((max, mission) => Math.max(max, holdRounds(mission)),
            bounty ? bountyRounds : 0);
        const expiringExecute = points(['kill-unit', 'kill-royal'], mission =>
            matchingOwner(mission) && (mission.kind !== 'kill-royal' || isEnemyRoyal) &&
            expires(mission) && delay >= remaining);
        const expiringRelease = newlyCaptured ? 0 :
            points(['release-prisoner'], mission => releaseMissions.includes(mission) &&
                expires(mission) && delay >= remaining);
        if (newlyCaptured && capture > 0 && hold + capture >= execute) return 'keep';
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
        const losesReleaseMission = missions(view).some(mission =>
            mission.kind === 'release-prisoner' && !mission.triggered &&
            mission.targetPlayer === other && held.some(unit =>
                unit.id === mission.targetUnit?.id && unit.prisonerOf === view.player &&
                unit.originalPlayer === other));
        return !losesBountyProgress && !losesReleaseMission && !keepEnemiesOutThreat(view, other) &&
            !missions(view).some(mission => mission.targetPlayer === other &&
            !missionEventSatisfied(mission) &&
            ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
                'hold-prisoner', 'capture-castle', 'raid', 'raid-three', 'raid-count'].includes(mission.kind)) &&
            !requiresHostility(view, other) &&
            !view.objectives.some(objective =>
                objective.kind === 'plotter' && objective.completed && objective.targetPlayer === other &&
                held.some(unit =>
                    unit.prisonerOf === view.player && unit.originalPlayer === other &&
                    objective.royalUnits?.some(royal => royal.id === unit.id)));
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

    function mercenaryTarget(view, eligible, company = null) {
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
            const slowsMobileStack = company?.type === 'p' && !isTower(entry.piece) &&
                !entry.piece.contents.some(unit => unit.type === 'p' || unit.prisonerOf != null);
            return (defending ? 12 : 0) + (threatened ? 5 : 0) +
                Math.max(0, 5 - nearest) + Math.min(combat(entry.piece).length, 4) -
                (slowsMobileStack ? 5 : 0);
        };
        own.sort((a, b) => score(b) - score(a) || a.piece.id.localeCompare(b.piece.id));
        return own[0]?.piece.id || null;
    }

    function acceptsTrade(view, trade) {
        const stock = view.resources[view.player - 1];
        if (Object.entries(trade.receive).some(([type, amount]) => (stock[type] || 0) < amount)) return false;
        const foodReserve = provinceFoodReserve(view);
        const siegeReserve = planResourceReserve(view);
        const food = stock.food || 0;
        const defenseReserve = urgentDefenseReserve(view);
        if (food + (trade.give.food || 0) - (trade.receive.food || 0) <
            Math.min(food, foodReserve + siegeReserve.food + (defenseReserve.food || 0))) return false;
        if ((stock.wood || 0) + (trade.give.wood || 0) - (trade.receive.wood || 0) <
            Math.min(stock.wood || 0, siegeReserve.wood + (defenseReserve.wood || 0))) return false;
        for (const [resource, amount] of Object.entries(defenseReserve)) {
            if (['food', 'wood', 'gold'].includes(resource)) continue;
            if ((stock[resource] || 0) + (trade.give[resource] || 0) -
                (trade.receive[resource] || 0) < Math.min(stock[resource] || 0, amount)) return false;
        }
        const gold = stock.gold || 0;
        const goldReserve = (view.objectives || []).some(objective => objective.kind === 'richest')
            ? RESOURCE_RESERVES.richestGold : 0;
        if (gold + (trade.give.gold || 0) - (trade.receive.gold || 0) <
            Math.min(gold, Math.max(goldReserve, defenseReserve.gold || 0))) {
            return false;
        }
        const types = new Set([...Object.keys(trade.give), ...Object.keys(trade.receive)]);
        let value = 0;
        for (const type of types) {
            const initial = stock[type] || 0;
            const final = initial + (trade.give[type] || 0) - (trade.receive[type] || 0);
            const change = final - initial;
            value += change + 2 * (Math.log(4 + final) - Math.log(4 + initial));
            if (type === 'gold' && view.objectives.some(objective => objective.kind === 'richest')) {
                value += change * 0.25;
            }
            if (type === 'food') {
                value += 0.3 * (Math.min(final, foodReserve) - Math.min(initial, foodReserve));
            }
        }
        return value >= -1e-9;
    }

    function burglarTarget(view) {
        return PLAYERS.filter(other => other.id !== view.player &&
            view.activePlayers?.[other.id - 1] && !view.eliminated?.[other.id - 1] &&
            !friendly(view, other.id) && !banned(view, other.id) &&
            view.resources?.[other.id - 1] !== null &&
            view.resources?.[other.id - 1] !== undefined)
            .map(other => ({
                player: other.id,
                total: Object.values(view.resources[other.id - 1])
                    .reduce((sum, amount) => sum + Math.max(0, Number(amount) || 0), 0)
            }))
            .filter(target => target.total > 0)
            .sort((a, b) => b.total - a.total ||
                (view.scores?.[b.player - 1] || 0) - (view.scores?.[a.player - 1] || 0) ||
                a.player - b.player)[0]?.player ?? null;
    }

    function stealResourceTarget(view) {
        if (!mayUseGlobalHostileAction(view) ||
            view.diplomacy.some(pair => pair.status === 'allied' &&
                pair.players.includes(view.player - 1))) return null;
        const opponents = PLAYERS.filter(other => other.id !== view.player &&
            view.activePlayers?.[other.id - 1] && !view.eliminated?.[other.id - 1]);
        if (!opponents.length || opponents.some(other =>
            view.resources?.[other.id - 1] === null ||
            view.resources?.[other.id - 1] === undefined)) return null;
        const stock = view.resources[view.player - 1] || {};
        return RESOURCE_TYPES.map(({ key }) => ({
            resource: key,
            total: opponents.reduce((sum, other) =>
                sum + Math.max(0, Number(view.resources[other.id - 1][key]) || 0), 0),
            own: Math.max(0, Number(stock[key]) || 0)
        })).filter(entry => entry.total > 0)
            .sort((a, b) => b.total / (1 + b.own) - a.total / (1 + a.own) ||
                b.total - a.total || a.resource.localeCompare(b.resource))[0]?.resource ?? null;
    }

    function tradeProposal(view) {
        const stock = view.resources[view.player - 1];
        const keys = ['food', 'wood', 'metal', 'stone', 'horse', 'gold'];
        const neededFood = provinceFoodReserve(view);
        const siegeReserve = planResourceReserve(view);
        const defenseReserve = urgentDefenseReserve(view);
        const foodShortage = (stock.food || 0) < neededFood;
        const shortage = foodShortage ? 'food' : keys.filter(key => (stock[key] || 0) <= 1)
            .sort((a, b) => (a === 'food' ? -1 : stock[a] || 0) -
                (b === 'food' ? -1 : stock[b] || 0))[0];
        const surplus = keys.filter(key => key !== shortage && (stock[key] || 0) >= (foodShortage ? 2 : 4) &&
            (key !== 'food' || stock.food > neededFood +
                RESOURCE_RESERVES.tradeFoodBuffer + siegeReserve.food + (defenseReserve.food || 0)) &&
            (key !== 'wood' || stock.wood - 1 >= siegeReserve.wood + (defenseReserve.wood || 0)) &&
            (key !== 'gold' || stock.gold > Math.max(
                (view.objectives || []).some(objective => objective.kind === 'richest')
                    ? RESOURCE_RESERVES.richestGold : 0,
                defenseReserve.gold || 0)) &&
            (!Object.hasOwn(defenseReserve, key) || key === 'food' || key === 'wood' ||
                key === 'gold' || stock[key] - 1 >= defenseReserve[key]))
            .sort((a, b) => (stock[b] || 0) - (stock[a] || 0))[0];
        return shortage && surplus ? { give: { [surplus]: 1 }, receive: { [shortage]: 1 } } : null;
    }

    function planResourceReserve(view, planOrders = null) {
        const newSiegeTargets = new Set();
        const existingSieges = new Set((view.sieges || []).map(siege =>
            siege.towerSquare.join(':')));
        for (const order of planOrders || plan(view)) {
            if (!order.from || !order.to || order.isUnmerge ||
                order.from[0] === order.to[0] && order.from[1] === order.to[1] ||
                existingSieges.has(order.to.join(':')) ||
                !(order.contents || []).some(unit => unit.type === 'p' && unit.prisonerOf == null)) {
                continue;
            }
            const target = squareContents(view, order.to).find(piece =>
                isTower(piece) && !friendly(view, piece.player));
            if (target) newSiegeTargets.add(order.to.join(':'));
        }
        const reserve = {
            food: newSiegeTargets.size * RESOURCE_RESERVES.siegeFood,
            wood: newSiegeTargets.size * RESOURCE_RESERVES.siegeWood
        };
        const defense = urgentDefenseReserve(view);
        if (Object.values(defense).some(amount => amount > 0)) reserve.urgentDefense = defense;
        return reserve;
    }

    function purchaseAllowed(view, cost, action, reservePlan = {}, target = null) {
        const stock = view.resources[view.player - 1];
        const defenseReserve = reservePlan.urgentDefense &&
            !isUrgentDefenseRecruit(view, action, target) ? reservePlan.urgentDefense : {};
        const foodReserve = provinceFoodReserve(view);
        const food = stock.food || 0;
        if ((cost.food || 0) > 0 &&
            food - cost.food < Math.min(food, foodReserve + Math.max(0, reservePlan.food || 0) +
                (defenseReserve.food || 0))) {
            return false;
        }
        if ((cost.wood || 0) > 0 &&
            (stock.wood || 0) - cost.wood <
                Math.max(0, reservePlan.wood || 0) + (defenseReserve.wood || 0)) {
            return false;
        }
        for (const [resource, amount] of Object.entries(defenseReserve)) {
            if (['food', 'wood'].includes(resource)) continue;
            if ((stock[resource] || 0) - (cost[resource] || 0) < amount) return false;
        }
        if (!(cost.gold > 0)) return true;
        const value = kind => view.objectives.filter(objective =>
            objective.kind === kind && (kind !== 'builder' || !objective.completed))
            .reduce((sum, objective) => sum + (Number.isFinite(objective.points) ? objective.points : 4), 0);
        const richest = value('richest');
        if (!richest || isUrgentDefenseRecruit(view, action, target)) return true;
        if ((stock.gold || 0) - cost.gold >= RESOURCE_RESERVES.richestGold) return true;
        return (['castle', 'resource'].includes(action) && value('builder') > richest &&
                builderConstructionBonus(view, action, target, cost) > 0) ||
            (((typeof action === 'string' && action.startsWith('pawn-')) || action === 'horse') &&
                value('army') > richest);
    }

    function armyRecruitmentValue(view, action) {
        const objective = view.objectives.find(entry => entry.kind === 'army');
        if (!objective || !['pawn-spear', 'pawn-sword', 'pawn-archer', 'horse'].includes(action)) return 0;
        const unitType = action === 'horse' ? 'n' : 'p';
        const limit = unitType === 'n' ? 3 : 6;
        const knownUnits = pieces(view).flatMap(({ piece }) => piece.contents)
            .concat((view.retreating || []).flatMap(entry => entry.contents || []));
        const recruitCount = knownUnits.filter(unit =>
            (unit.originalPlayer ?? unit.player) === view.player &&
            unit.type === unitType && !unit.mercenaryCompany).length;
        // The host enforces the exact recruitment cap, including units held in
        // places outside this observation. Do not assign value to a recruit
        // that is already at its visible cap.
        if (recruitCount >= limit) return 0;

        const ownCombat = knownUnits.filter(unit =>
            unit.player === view.player && unit.prisonerOf == null && unit.type !== 'r').length;
        const ownScore = Number(view.scores?.[view.player - 1]) || 0;
        const leadingScore = PLAYERS.reduce((best, player) => {
            const index = player.id - 1;
            if (index === view.player - 1 || view.activePlayers?.[index] === false ||
                   view.eliminated?.[index]) return best;
            return Math.max(best, Number(view.scores?.[index]) || 0);
        }, ownScore);
        const scoreGap = leadingScore - ownScore;
        // Army standings are not exposed in a bot observation. Use only the
        // last scored Powerful status and public scores; never infer hidden
        // opponent strength from partial board visibility.
        const publicUrgency = scoreGap > 0
            ? 1 + Math.min(12, scoreGap) / 24
            : scoreGap < 0 ? 0.75 : 1;
        const currentLead = objective.completed ? 0.8 : 1;
        const marginalStrength = 1 + Math.max(0, 8 - ownCombat) / 16;
        const points = Number.isFinite(objective.points) ? Math.max(0, objective.points) : 4;
        return points * publicUrgency * currentLead * marginalStrength;
    }

    function builderConstructionPlan(view) {
        const objective = view.objectives.find(entry =>
            entry.kind === 'builder' && !entry.completed);
        const progress = view.builderProgress || {};
        const creditedCastles = new Set(progress.castles || []);
        const creditedResources = new Set(progress.resources || []);
        const castleCount = Math.min(3, creditedCastles.size);
        const resourceCount = Math.min(3, creditedResources.size);
        const castleTargets = pieces(view).flatMap(({ piece, square }) => {
            if (piece.player !== view.player ||
                province(view, square) === undefined ||
                view.provinceOwners[province(view, square)] !== view.player) return [];
            return piece.contents.filter(unit => unit.type === 'r' && unit.prisonerOf == null &&
                Math.floor(Number(unit.castleUpgradeLevel) || 0) < 2 &&
                !creditedCastles.has(unit.castleId || unit.id))
                .map(unit => unit.id);
        });
        const resourceTargets = [];
        (view.provinceResources || []).forEach((_, provinceIndex) => {
            if (view.provinceOwners[provinceIndex] !== view.player) return;
            const provinceResources = view.provinceResources[provinceIndex];
            (Array.isArray(provinceResources) ? provinceResources :
                provinceResources ? [provinceResources] : []).forEach((resource, index) => {
                const target = `${provinceIndex}:${index}`;
                if (!resource.productionUpgraded && !creditedResources.has(target)) {
                    resourceTargets.push(target);
                }
            });
        });
        const castlesNeeded = Math.max(0, 3 - castleCount);
        const resourcesNeeded = Math.max(0, 3 - resourceCount);
        const actionsRemaining = castlesNeeded + resourcesNeeded;
        const canComplete = Boolean(objective) &&
            castleTargets.length >= castlesNeeded && resourceTargets.length >= resourcesNeeded;
        const victoryDistance = Number.isFinite(view.victoryPoints)
            ? PLAYERS.reduce((closest, player) => {
                const index = player.id - 1;
                if (view.activePlayers?.[index] === false || view.eliminated?.[index]) return closest;
                const score = Number(view.scores?.[index]) || 0;
                return Math.min(closest, Math.max(0, view.victoryPoints - score));
            }, Infinity)
            : Infinity;
        const points = objective && Number.isFinite(objective.points)
            ? Math.max(0, objective.points) : objective ? 4 : 0;
        // The bot can make only one economy purchase per planning round. When
        // any active player's public score is already within one Builder award
        // of victory, defer multi-round construction rather than assuming the
        // game will last long enough for an incomplete objective to score.
        const tooLateForMultiRoundBuild = canComplete && actionsRemaining > 1 &&
            victoryDistance <= points;
        return {
            objective, points, castleTargets, resourceTargets, castlesNeeded, resourcesNeeded,
            actionsRemaining, canComplete, victoryDistance, tooLateForMultiRoundBuild
        };
    }

    function builderConstructionBonus(view, action, target, cost = null) {
        const plan = builderConstructionPlan(view);
        if (!plan.canComplete || plan.tooLateForMultiRoundBuild) return 0;
        const targets = action === 'castle' ? plan.castleTargets :
            action === 'resource' ? plan.resourceTargets : [];
        if (!targets.includes(String(target))) return 0;
        const stock = view.resources?.[view.player - 1] || {};
        const buildCost = cost || (action === 'castle'
            ? { stone: 3, food: 1, wood: 2, gold: 1 }
            : { stone: 2, wood: 2, food: 2, gold: 1 });
        const scarcityCost = Object.entries(buildCost).reduce((sum, [resource, amount]) =>
            sum + Math.max(0, Number(amount) || 0) / Math.max(1, Number(stock[resource]) || 0), 0);
        const completionUrgency = plan.actionsRemaining === 1 ? 1.5 : 1;
        return Math.max(0, plan.points * 6 / Math.max(1, plan.actionsRemaining) *
            completionUrgency - scarcityCost * 0.5);
    }

    function purchasePriority(view, action, target, cost = null) {
        const locations = pieces(view);
        const entry = locations.find(({ piece }) => piece.player === view.player &&
            piece.contents.some(unit => unit.id === target || `castle:${unit.id}` === target));
        const unit = entry?.piece.contents.find(item => item.id === target || `castle:${item.id}` === target);
        const nearby = entry ? threats(view, entry.square, locations, 2).length : 0;
        const stock = view.resources?.[view.player - 1] || {};
        const costPenalty = Object.entries(cost || {}).reduce((total, [resource, amount]) => {
            const quantity = Number(amount);
            if (!Number.isFinite(quantity) || quantity <= 0) return total;
            return total + quantity / Math.max(1, Number(stock[resource]) || 0) * 0.5;
        }, 0);
        let priority;
        if (action === 'castle') {
            const critical = view.objectives.some(objective =>
                objective.kind === 'capital-loss-penalty' && !objective.completed &&
                    unit?.castleId && objective.castleId === unit.castleId ||
                objective.kind === 'defendor' && !objective.castleLost);
            priority = 5 + (nearby ? 9 + (critical ? 5 : 0) : 0) +
                builderConstructionBonus(view, action, target, cost);
        } else if (action === 'resource') {
            const [provinceIndex, siteIndex] = target.split(':').map(Number);
            const resources = view.provinceResources?.[provinceIndex];
            const site = Array.isArray(resources) ? resources[siteIndex] : siteIndex === 0 ? resources : null;
            const interval = getResourceProductionInterval(view.resourceProductionInterval ?? 1);
            const chance = Number.isFinite(site?.productionChance) ? site.productionChance : 60;
            const production = 5 + chance / 20 / interval;
            const scarcity = site?.type && (stock[site.type] || 0) <= 1 ? 2 : 0;
            priority = production + scarcity +
                builderConstructionBonus(view, action, target, cost);
        } else if (action === 'armour') {
            priority = 5 + (nearby ? 6 : 0) + (['k', 'q'].includes(unit?.type) ? 5 : 0);
        } else if ((typeof action === 'string' && action.startsWith('pawn-')) || action === 'horse') {
            priority = 7 + armyRecruitmentValue(view, action) +
                (nearby ? 7 : 0) + (action === 'horse' ? 1 : 0);
        } else {
            priority = action === 'lucky' ? 4 : 0;
        }
        return Math.max(0, priority - costPenalty);
    }

    function useBattleCard(view, group, cardType) {
        if (!group || !Array.isArray(group.candidates)) return false;
        const players = candidate => candidate.members?.length
            ? candidate.members.map(member => member.player) : [candidate.player];
        const own = candidate => players(candidate).includes(view.player);
        if (!group.candidates.some(own)) return false;
        const locations = pieces(view);
        let unknownCandidates = 0;
        const observedContents = member => {
            if (member.player === view.player) return member.contents || [];
            const observed = locations.find(entry => entry.piece.id === member.pieceId);
            if (observed?.piece.inspectable === true) return observed.piece.contents;
            unknownCandidates++;
            return Array.from({ length: Math.max(1, observed?.piece.contents.length || 1) },
                (_, index) => ({ id: `unknown:${member.pieceId}:${index}`,
                    player: member.player, type: 'p' }));
        };
        const observedGroup = {
            ...group,
            candidates: group.candidates.map(candidate => {
                const members = candidate.members?.length ? candidate.members : [candidate];
                const observedMembers = members.map(member => ({
                    ...member, contents: observedContents(member)
                }));
                const contents = observedMembers.flatMap(member => member.contents);
                const square = group.targetSquare || candidate.to;
                const biome = square && biomeAt(view, square);
                const stationary = observedMembers.some(member => member.isStationary) ||
                    candidate.isStationary;
                const hostile = observedMembers.some(member => !friendly(view, member.player));
                const knownHillDefense = square && view.hillHeld?.[square[0]]?.[square[1]]
                    ?.some(held => held.player === view.player && held.unitIds.some(id =>
                        contents.some(unit => unit.id === id)));
                const terrainBonus = stationary && biome === 'forest' ? 0.25 :
                    stationary && biome === 'hill' && (hostile || knownHillDefense) ? 0.25 : 0;
                return {
                    ...candidate,
                    contents,
                    ...(candidate.members?.length ? { members: observedMembers } : {}),
                    terrainBonus,
                    moralBonus: hostile ? 0 : candidate.moralBonus
                };
            })
        };
        const altered = { ...observedGroup, candidates: observedGroup.candidates.map(candidate => ({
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
        const estimatedBefore = chance(observedGroup);
        // Concealment lowers confidence, but must not manufacture a card benefit.
        const before = Math.max(0, estimatedBefore - Math.min(0.3, unknownCandidates * 0.1));
        const improvement = chance(altered) - estimatedBefore;
        const units = observedGroup.candidates.filter(own)
            .flatMap(candidate => candidate.contents || []);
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

    function bishopVeilTarget(view) {
        const locations = pieces(view);
        const candidates = locations.filter(({ piece }) => piece.player === view.player)
            .flatMap(entry => entry.piece.contents
                .filter(unit => unit.type === 'b' &&
                    (unit.invisibleUntilRound || 0) < view.round + 5)
                .map(unit => ({
                    id: unit.id,
                    threat: threats(view, entry.square, locations, 2)
                        .filter(({ piece }) => activeOpponent(view, piece.player)).length
                })))
            .filter(candidate => candidate.threat > 0);
        candidates.sort((a, b) => b.threat - a.threat || a.id.localeCompare(b.id));
        return candidates[0]?.id || null;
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

    function stopSignTarget(view, eligiblePlayers) {
        const eligible = new Set(eligiblePlayers);
        const locations = pieces(view);
        const assets = locations.filter(({ piece }) => piece.player === view.player &&
            (isTower(piece) || piece.contents.some(unit => unit.prisonerOf == null &&
                (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)))));
        const threatsByPlayer = new Map();
        for (const { piece, square } of locations) {
            if (!eligible.has(piece.player) || !activeHostilePlayer(view, piece.player) ||
                isTower(piece) || !combat(piece).length) continue;
            const threatenedAssets = assets.flatMap(asset => {
                const separation = distance(view, square, asset.square);
                if (separation > 2 || isTower(asset.piece) &&
                    shouldYieldCastle(view, asset.piece.contents.find(unit =>
                        unit.type === 'r')?.castleId)) return [];
                const value = Math.max(1, 1 + defensiveAssetValue(view, asset.piece));
                return [{ separation, value }];
            });
            if (!threatenedAssets.length) continue;
            const pressure = threatenedAssets.reduce((sum, asset) =>
                sum + asset.value / (1 + asset.separation), 0);
            threatsByPlayer.set(piece.player, (threatsByPlayer.get(piece.player) || 0) + pressure);
        }
        return [...threatsByPlayer].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
    }

    function harassTarget(view, eligiblePlayers) {
        const eligible = new Set(eligiblePlayers);
        const locations = pieces(view);
        const assets = locations.filter(({ piece }) => piece.player === view.player &&
            (isTower(piece) || piece.contents.some(unit => unit.prisonerOf == null &&
                (['k', 'q'].includes(unit.type) || protectedUnit(view, unit)))));
        const value = unit => ({ p: 1, b: 3, n: 3, q: 5, k: 6 })[unit.type] || 0;
        const candidates = locations.filter(({ piece }) =>
            eligible.has(piece.player) && activeHostilePlayer(view, piece.player) &&
            piece.inspectable === true && combat(piece).length);
        candidates.sort((a, b) => {
            const score = ({ piece, square }) => {
                const exposedAssetValue = assets.reduce((sum, asset) => {
                    const separation = distance(view, square, asset.square);
                    return separation <= 2
                        ? sum + (1 + Math.max(0, defensiveAssetValue(view, asset.piece))) /
                            (1 + separation)
                        : sum;
                }, 0);
                const units = combat(piece);
                return exposedAssetValue * 6 +
                    units.reduce((sum, unit) => sum + value(unit), 0) / units.length;
            };
            return score(b) - score(a) || a.square[0] - b.square[0] ||
                a.square[1] - b.square[1] || a.piece.id.localeCompare(b.piece.id);
        });
        return candidates[0]?.piece.id || null;
    }

    function rallyHomeTarget(view) {
        const material = { p: 1, b: 3, n: 3, q: 5, k: 6, r: 0 };
        const relevantMissions = missions(view).filter(mission =>
            mission.targetUnit?.id || mission.units?.length || mission.all);
        const relevantObjectives = view.objectives.filter(objective =>
            ['clean-dynasty', 'royal-death-penalty'].includes(objective.kind) &&
            !objective.completed);
        const candidates = (view.retreating || []).filter(entry =>
            entry.id && entry.reentryRound > view.round);
        candidates.sort((a, b) => {
            const score = entry => {
                const units = entry.contents || [];
                const value = units.reduce((sum, unit) => {
                    if (unit.prisonerOf != null) return sum;
                    const missionValue = relevantMissions.filter(mission =>
                        mission.targetUnit?.id === unit.id ||
                        mission.units?.some(target => target.id === unit.id) ||
                        mission.all).length * 6;
                    const objectiveValue = relevantObjectives.some(objective =>
                        objective.royalUnits?.some(target => target.id === unit.id) ||
                        objective.unitIds?.includes(unit.id)) ? 6 : 0;
                    return sum + (material[unit.type] || 0) + missionValue + objectiveValue;
                }, 0);
                return value * (entry.reentryRound - view.round);
            };
            return score(b) - score(a) || b.reentryRound - a.reentryRound ||
                a.id.localeCompare(b.id);
        });
        return candidates[0]?.id || null;
    }

    function watchtowerTarget(view) {
        const map = territoryMap(view);
        const ownerAt = square => view.provinceOwners[province(view, square)];
        const visibleHostileOwner = owner => owner >= 1 && owner !== view.player &&
            activeHostilePlayer(view, owner);
        const candidates = view.board.flatMap((row, r) => row.flatMap((_, c) => {
            const square = [r, c];
            if (view.visibility?.[r]?.[c] !== false || !visibleHostileOwner(ownerAt(square))) return [];
            const coverage = getTerritoriesInRange(square, 2, map).reduce((score, entry) => {
                if (view.visibility?.[entry.square[0]]?.[entry.square[1]] !== false) return score;
                const owner = ownerAt(entry.square);
                return score + 1 + Number(visibleHostileOwner(owner)) * 2;
            }, 0);
            return [{ square, coverage }];
        }));
        candidates.sort((a, b) => b.coverage - a.coverage ||
            a.square[0] - b.square[0] || a.square[1] - b.square[1]);
        const target = candidates[0]?.square;
        return target ? `${target[0]}:${target[1]}` : null;
    }

    function rebelPawnTarget(view, eligiblePlayers) {
        const eligible = new Set(eligiblePlayers);
        const locations = pieces(view);
        const map = territoryMap(view);
        const gateSquares = new Set(locations.flatMap(({ piece, square }) => {
            if (!eligible.has(piece.player) || !activeHostilePlayer(view, piece.player)) return [];
            const tower = piece.contents.find(unit => unit.type === 'r');
            if (!tower?.gate) return [];
            const gate = [square[0] + tower.gate[0], square[1] + tower.gate[1]];
            return gate.every(value => value >= 0 && value < view.boardSize) ? [gate.join(':')] : [];
        }));
        const candidates = view.board.flatMap((row, r) => row.flatMap((square, c) => {
            const provinceOwner = view.provinceOwners[province(view, [r, c])];
            if (square.length || view.visibility?.[r]?.[c] !== true ||
                ['forest', 'mountain'].includes(view.biomes[r][c]) ||
                !eligible.has(provinceOwner) || !activeHostilePlayer(view, provinceOwner)) return [];
            const neighbors = getTerritoryNeighbors(r, c, map);
            const adjacentForces = locations.filter(({ piece, square: other }) =>
                activeHostilePlayer(view, piece.player) && !isTower(piece) &&
                combat(piece).length && neighbors.some(next =>
                    next[0] === other[0] && next[1] === other[1])).length;
            const gateValue = gateSquares.has(`${r}:${c}`) ? 8 : 0;
            return [{ square: [r, c], score: gateValue + adjacentForces * 2 }];
        }));
        candidates.sort((a, b) => b.score - a.score ||
            a.square[0] - b.square[0] || a.square[1] - b.square[1]);
        const target = candidates[0]?.square;
        return target ? `${target[0]}:${target[1]}` : null;
    }

    function mercenaryBidLimit(view, company = null) {
        const stock = view.resources[view.player - 1];
        const defenseReserve = urgentDefenseReserve(view);
        const neededFood = provinceFoodReserve(view);
        if ((stock.food || 0) < neededFood + RESOURCE_RESERVES.mercenaryFoodBuffer +
            (defenseReserve.food || 0)) return -1;
        const reserve = view.objectives.some(objective => objective.kind === 'richest')
            ? RESOURCE_RESERVES.richestGold : RESOURCE_RESERVES.mercenaryGold;
        const locations = pieces(view);
        const danger = locations.some(({ piece, square }) => piece.player === view.player &&
            (isTower(piece) || piece.contents.some(unit => unit.prisonerOf == null && ['k', 'q'].includes(unit.type))) &&
            threats(view, square, locations, 2).length);
        const strategic = view.objectives.some(objective => objective.kind === 'army') ||
            missions(view).some(mission => company?.type === 'p'
                ? mission.kind === 'capture-castle'
                : company?.type === 'n' && ['raid', 'raid-three', 'raid-count'].includes(mission.kind));
        const contribution = Number(danger) + Number(strategic);
        const bidPremiumLimit = contribution ? 1 + contribution : 0;
        return Math.min(bidPremiumLimit,
            (stock.gold || 0) - RESOURCE_RESERVES.mercenaryContractGold -
                Math.max(reserve, defenseReserve.gold || 0));
    }

    return { plan, scoreGoal, missionEventSatisfied, captureFate, wantsAlliance, keepEnemiesOutThreat, mayUseHostileAction,
        mayUseGlobalHostileAction, requiresHostility, spoilsChoice, mercenaryTarget, acceptsTrade,
        burglarTarget, stealResourceTarget,
        tradeProposal, purchaseAllowed, planResourceReserve, builderConstructionPlan,
        builderConstructionBonus, purchasePriority, useBattleCard, forceMarchTarget,
        bishopVeilTarget, sabotageTarget, stopSignTarget, harassTarget, rallyHomeTarget, watchtowerTarget,
        rebelPawnTarget,
        mercenaryBidLimit, richestGoldSiteFactor, goldSiteYield, armyRecruitmentValue };
})();
