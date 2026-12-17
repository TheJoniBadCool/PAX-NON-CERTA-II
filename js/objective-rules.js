function getPermanentObjectivePoints(random = Math.random) {
    const allocations = [];
    for (let first = 15; first <= 25; first++) {
        for (let second = 15; second <= 25; second++) {
            const third = 60 - first - second;
            if (third >= 15 && third <= 25) allocations.push([first, second, third]);
        }
    }
    const allocation = allocations[Math.floor(random() * allocations.length)];
    return allocation.map(percentage =>
        Math.max(1, Math.round(gameState.victoryPoints * percentage / 100)));
}

function initializeObjectives(playerIndex = null) {
    const castlesByPlayer = PLAYERS.map(() => []);
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        getSquarePieces(square).forEach(piece => {
            if (piece.player === REBEL_PLAYER_ID) return;
            if (playerIndex !== null && piece.player !== playerIndex + 1) return;
            const contents = getPieceContents(piece);
            piece.contents = contents;
            contents.filter(unit => getUnitType(unit) === 'r').forEach(castle => {
                const castles = castlesByPlayer[piece.player - 1];
                if (playerIndex === null) castle.castleId = castle.id;
                else castle.castleId ||= castle.id;
                castle.castleSquare = [r, c];
                castle.castleLetter = String.fromCharCode(65 + castles.length);
                castle.castleLabel = `${PLAYERS[piece.player - 1].name} castle ${castle.castleLetter} (${coordsToNotation(r, c)})`;
                castles.push(castle);
            });
        });
    }));
    const choose = items => items[Math.floor(Math.random() * items.length)];
    const getRoyalUnits = playerId => {
        const royals = new Map();
        const add = unit => {
            const owner = isPrisoner(unit) ? unit.originalPlayer : unit.player;
            if (owner === playerId && ['k', 'q'].includes(getUnitType(unit))) {
                royals.set(unit.id, { id: unit.id, type: getUnitType(unit) });
            }
        };
        getBoardRows().flat().flatMap(getSquarePieces).forEach(piece =>
            getPieceContents(piece).forEach(add));
        gameState.retreating.forEach((entries, index) => entries.forEach(entry =>
            getPieceContents({ player: entry.player || index + 1, contents: entry.contents }).forEach(add)));
        return [...royals.values()];
    };
    if (playerIndex === null) gameState.scores = Array(PLAYERS.length).fill(0);
    let pacifistAssigned = playerIndex !== null && gameState.objectives.some((objectives, index) =>
        index !== playerIndex && objectives.some(objective => objective.kind === 'pacifist'));
    const assigned = PLAYERS.map((_, index) => {
        if (playerIndex !== null && index !== playerIndex) return gameState.objectives[index];
        if (!gameState.activePlayers[index]) return [];
        const royalUnits = getRoyalUnits(index + 1);
        const opponents = PLAYERS.filter(player =>
            player.id !== index + 1 && gameState.activePlayers[player.id - 1]);
        const opponentRoyals = new Map(opponents.map(player => [player.id, getRoyalUnits(player.id)]));
        const plotterTargets = opponents.filter(player => {
            const types = new Set(opponentRoyals.get(player.id).map(unit => unit.type));
            return types.has('k') && types.has('q');
        });
        const homewreckerChoice = () => ({ kind: 'homewrecker', targetPlayer: choose(opponents).id });
        const pacifistChoice = () => ({
            kind: 'pacifist',
            label: 'Pacifist: never attack another player outside provinces you own'
        });
        const choices = [
            () => ({ kind: 'expansionist', label: 'Expansionist: hold more provinces than any other player' }),
            () => {
                const resourceTypes = [choose(RESOURCE_TYPES)];
                resourceTypes.push(choose(RESOURCE_TYPES.filter(resource =>
                    resource.key !== resourceTypes[0].key)));
                const labels = resourceTypes.map(type =>
                    RESOURCE_TYPES.find(resource => resource.key === type.key).label);
                return { kind: 'monopolist', resourceTypes: resourceTypes.map(type => type.key),
                    label: `Monopolist: control all ${labels.join(' and ')} production sites` };
            },
            () => ({ kind: 'richest', label: 'Richest: have the largest gold stockpile' }),
            () => ({ kind: 'army', label: 'Powerful: have the most living combat units' }),
            () => ({ kind: 'executioner', label: 'Executioner: execute more pieces than any other player' }),
            () => ({ kind: 'builder', label: 'Builder: upgrade 3 castles and 3 resources' }),
            () => ({ kind: 'clean-dynasty', royalUnits, label: "Clean dynasty: don't let your King and Queen die" }),
            ...(opponents.length ? [homewreckerChoice] : []),
            ...(plotterTargets.length ? [() => {
                const target = choose(plotterTargets);
                return { kind: 'plotter', targetPlayer: target.id, royalUnits: opponentRoyals.get(target.id) };
            }] : []),
            () => ({ kind: 'defendor', label: 'Defendor: never lose an owned Castle to capture or rebellion' }),
            ...(!pacifistAssigned ? [pacifistChoice] : [])
        ];
        const objectives = [];
        const objectivePoints = getPermanentObjectivePoints();
        while (objectives.length < 3) {
            const choice = choose(choices);
            const objective = choice();
            const points = objectivePoints[objectives.length];
            objectives.push({ ...objective, points,
                completed: objective.kind === 'defendor' || objective.kind === 'pacifist' });
            choices.splice(choices.indexOf(choice), 1);
            if (objective.kind === 'pacifist') {
                pacifistAssigned = true;
                const homewrecker = choices.indexOf(homewreckerChoice);
                if (homewrecker >= 0) choices.splice(homewrecker, 1);
            }
            if (objective.kind === 'homewrecker') {
                const pacifist = choices.indexOf(pacifistChoice);
                if (pacifist >= 0) choices.splice(pacifist, 1);
            }
        }
        objectives.push(
            {
                kind: 'royal-death-penalty',
                royalType: 'k',
                unitIds: royalUnits.filter(unit => unit.type === 'k').map(unit => unit.id),
                label: 'Your King dies',
                points: -6,
                completed: false
            },
            {
                kind: 'royal-death-penalty',
                royalType: 'q',
                unitIds: royalUnits.filter(unit => unit.type === 'q').map(unit => unit.id),
                label: 'Your Queen dies',
                points: -6,
                completed: false
            },
            {
                kind: 'capital-loss-penalty',
                castleId: castlesByPlayer[index].find(castle =>
                    castle.id === gameState.capitalTowerIds[index])?.castleId ?? gameState.capitalTowerIds[index],
                label: 'You lose your capital',
                points: -6,
                completed: false
            }
        );
        return objectives;
    });
    gameState.objectives = assigned;
    gameState.scores = gameState.objectives.map((objectives, index) =>
        playerIndex !== null && index !== playerIndex ? gameState.scores[index] :
            objectives.reduce((score, objective) => score + (objective.completed ? objective.points : 0), 0));
}

function recordPacifistAttack(attacker, defender, square) {
    if (attacker < 1 || attacker > PLAYERS.length || defender < 1 || defender > PLAYERS.length ||
        arePlayersFriendly(attacker, defender)) return;
    if (!Array.isArray(square) || square.length !== 2 ||
        !square.every(Number.isInteger) || getBoardSquare(...square) === undefined) return;
    const province = getProvinceIndex(square[0], square[1], gameState.boardSize);
    if (getProvinceOwners(gameState.board)[province] === attacker) return;
    gameState.objectives[attacker - 1].forEach(objective => {
        if (objective.kind === 'pacifist') objective.attackedPlayer = true;
    });
}

function recordPacifistBattle(group) {
    if (group.type !== 'TARGET') return;
    group.candidates.filter(candidate => !candidate.isStationary && getCombatContents(candidate).length)
        .forEach(attacker => group.candidates.filter(defender => defender.isStationary &&
            attacker.visibleTargetIds?.includes(defender.pieceId))
            .forEach(defender => recordPacifistAttack(
                attacker.player, defender.player, group.targetSquare)));
}

function recordDefendorCastleLoss(player, castleId = null) {
    if (player < 1 || player > PLAYERS.length) return;
    gameState.objectives[player - 1].forEach(objective => {
        if (objective.kind === 'defendor') objective.castleLost = true;
    });
    if (castleId !== null) {
        gameState.objectives.forEach(objectives => objectives.forEach(objective => {
            if (objective.kind === 'capital-loss-penalty' && objective.castleId === castleId) {
                objective.completed = true;
            }
        }));
    }
}

function getBuilderProgress(playerId) {
    const progress = gameState.builderProgress?.[playerId - 1] || { castles: [], resources: [] };
    return {
        castles: Math.min(3, new Set(progress.castles || []).size),
        resources: Math.min(3, new Set(progress.resources || []).size)
    };
}

function getObjectiveLabel(objective, playerId = null) {
    const playerName = id => Number.isInteger(id) && id >= 1 && id <= PLAYERS.length
        ? PLAYERS[id - 1].name : 'an unknown player';
    if ((objective.kind === 'defendor' && objective.castleLost) ||
        (objective.kind === 'pacifist' && objective.attackedPlayer)) {
        return `${objective.label} (failed permanently)`;
    }
    if (objective.kind === 'plotter') {
        return objective.targetPlayer
            ? `Plotter: ${playerName(objective.targetPlayer)}'s King and Queen are dead or your prisoners`
            : objective.label || 'Plotter: capture the named King and Queen';
    }
    if (objective.kind === 'builder') {
        const progress = getBuilderProgress(playerId || gameState.turnIndex + 1);
        return `Builder: upgrade Castles ${progress.castles}/3 and resources ${progress.resources}/3`;
    }
    if (objective.kind === 'executioner') {
        const executions = gameState.executionCounts[playerId ? playerId - 1 : gameState.turnIndex] || 0;
        return `Executioner: execute more pieces than any other player (${executions})`;
    }
    if (objective.kind === 'homewrecker') {
        return objective.targetPlayer
            ? `Homewrecker: ${playerName(objective.targetPlayer)} is a Horde`
            : objective.label || 'Homewrecker: target player unavailable';
    }
    if (objective.kind === 'defeat') return `${playerName(objective.targetPlayer)} is defeated`;
    if (objective.kind === 'protector') return `Protector: ${playerName(objective.targetPlayer)} is defeated`;
    if (objective.kind === 'death' && !objective.self) {
        if (!Number.isInteger(objective.targetPlayer)) {
            return objective.label || 'Death: target player unavailable';
        }
        const subject = objective.unitType === 'queen' ? `queen ${objective.unitName}` : 'king';
        return `${playerName(objective.targetPlayer)} ${subject} is dead`;
    }
    if (objective.kind === 'conquer' || objective.kind === 'lose') {
        const validSquare = Array.isArray(objective.castleSquare) &&
            objective.castleSquare.length === 2 && objective.castleSquare.every(Number.isInteger);
        const castle = objective.castleId && validSquare
            ? `${playerName(objective.castlePlayer)} castle ${objective.castleLetter || ''} (${coordsToNotation(...objective.castleSquare)})`
            : objective.label || 'the named Castle';
        return objective.kind === 'conquer' ? `Control ${castle}` : `You lost ${castle}`;
    }
    return objective.label;
}

function updateObjectiveScores() {
    const livingUnitIds = new Set();
    const livingUnits = new Map();
    const castleOwners = new Map();
    const armies = Array(PLAYERS.length).fill(0);
    const executions = gameState.executionCounts || Array(PLAYERS.length).fill(0);
    const royalPrisoners = Array.from({ length: PLAYERS.length }, () => []);
    const visit = (piece, onBoard) => {
        getPieceContents(piece).forEach(unit => {
            livingUnitIds.add(unit.id);
            livingUnits.set(unit.id, unit);
            if (onBoard && unit.castleId) castleOwners.set(unit.castleId, piece.player);
            if (piece.player < 1 || piece.player > PLAYERS.length) return;
            if (isPrisoner(unit)) {
                if (unit.prisonerOf === piece.player && unit.originalPlayer >= 1 &&
                    unit.originalPlayer <= PLAYERS.length && unit.originalPlayer !== piece.player &&
                    ['k', 'q'].includes(getUnitType(unit))) royalPrisoners[piece.player - 1].push(unit);
            } else if (getUnitType(unit) !== 'r') {
                armies[piece.player - 1]++;
            }
        });
    };
    getBoardRows().flat().flatMap(getSquarePieces).forEach(piece => visit(piece, true));
    gameState.retreating.forEach((entries, index) => entries.forEach(entry =>
        visit({ player: entry.player || index + 1, contents: entry.contents }, false)));
    const provinceOwners = getProvinceOwners(gameState.board);
    const provinces = PLAYERS.map(player => provinceOwners.filter(owner => owner === player.id).length);
    const gold = PLAYERS.map((_, index) => gameState.resources[index]?.gold || 0);
    const leads = (values, index) => values[index] > 0 && gameState.activePlayers.every((active, other) =>
        !active || gameState.eliminated[other] || other === index || values[index] > values[other]);
    gameState.scores = gameState.objectives.map((objectives, index) =>
        objectives.reduce((score, objective) => {
            switch (objective.kind) {
                case 'defeat':
                case 'protector':
                    objective.completed = gameState.eliminated[objective.targetPlayer - 1];
                    break;
                case 'death':
                    objective.completed = typeof objective.unitId === 'string' &&
                        objective.unitId.length > 0 && !livingUnitIds.has(objective.unitId);
                    break;
                case 'royal-death-penalty':
                    objective.completed ||= (objective.unitIds || []).some(unitId =>
                        !livingUnitIds.has(unitId));
                    break;
                case 'capital-loss-penalty':
                    objective.completed ||= Boolean(objective.castleId &&
                        castleOwners.get(objective.castleId) !== index + 1);
                    break;
                case 'clean-dynasty': {
                    const royals = objective.royalUnits || [];
                    objective.completed = royals.some(unit => unit.type === 'k') &&
                        royals.some(unit => unit.type === 'q') &&
                        royals.every(unit => livingUnitIds.has(unit.id));
                    break;
                }
                case 'plotter': {
                    const royals = objective.royalUnits || [];
                    objective.completed = royals.some(unit => unit.type === 'k') &&
                        royals.some(unit => unit.type === 'q') &&
                        royals.every(unit => {
                            const living = livingUnits.get(unit.id);
                            return !living || (isPrisoner(living) && living.prisonerOf === index + 1);
                        });
                    break;
                }
                case 'conquer':
                    objective.completed = Boolean(objective.castleId) &&
                        castleOwners.get(objective.castleId) === index + 1;
                    break;
                case 'lose':
                    objective.completed = Boolean(objective.castleId) &&
                        castleOwners.get(objective.castleId) !== index + 1;
                    break;
                case 'expansionist':
                    objective.completed = leads(provinces, index);
                    break;
                case 'richest':
                    objective.completed = leads(gold, index);
                    break;
                case 'army':
                    objective.completed = leads(armies, index);
                    break;
                case 'executioner':
                    objective.completed = leads(executions, index);
                    break;
                case 'builder':
                    const progress = getBuilderProgress(index + 1);
                    objective.completed = progress.castles >= 3 && progress.resources >= 3;
                    break;
                case 'defendor':
                    objective.completed = !objective.castleLost;
                    break;
                case 'pacifist':
                    objective.completed = !objective.attackedPlayer;
                    break;
                case 'homewrecker':
                    objective.completed = gameState.horde[objective.targetPlayer - 1];
                    break;
                case 'monopolist': {
                    const resourceTypes = Array.isArray(objective.resourceTypes)
                        ? objective.resourceTypes
                        : typeof objective.resourceType === 'string'
                            ? [objective.resourceType] : [];
                    const sites = gameState.provinceResources.flatMap((_, province) =>
                        getProvinceResources(gameState.provinceResources, province)
                            .filter(resource => resourceTypes.includes(resource.type))
                            .map(resource => ({ type: resource.type, owner: provinceOwners[province] })));
                    objective.completed = resourceTypes.length > 0 &&
                        resourceTypes.every(type =>
                        sites.some(site => site.type === type)) &&
                        sites.every(site => site.owner === index + 1);
                    break;
                }
                case 'bounty':
                    objective.completed ||= royalPrisoners[index].some(unit =>
                        Number.isInteger(unit.prisonerSinceRound) &&
                        gameState.round - 1 - unit.prisonerSinceRound >= 8);
                    break;
            }
            return score + (objective.completed ? objective.points : 0);
        }, gameState.missionPoints?.[index] || 0));
}

function resolveObjectiveRound() {
    let defeated;
    do {
        updateObjectiveScores();
        defeated = [];
        gameState.scores.forEach((score, index) => {
            if (gameState.activePlayers[index] && !gameState.eliminated[index] && score <= gameState.defeatPoints) {
                defeated.push(index);
            }
        });
        defeated.forEach(index => {
            gameState.eliminated[index] = true;
            logAction(`<b>PLAYER DEFEATED!</b> ${PLAYERS[index].name} reached ${gameState.scores[index]} points.`);
        });
    } while (defeated.length);
    const winners = gameState.scores.map((score, index) =>
        gameState.activePlayers[index] && !gameState.eliminated[index] && score >= gameState.victoryPoints ? index : null
    ).filter(index => index !== null);
    const draw = gameState.activePlayers.every((active, index) => !active || gameState.eliminated[index]);
    return { winners, draw };
}
