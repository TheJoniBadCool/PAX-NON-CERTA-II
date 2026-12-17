function getAdjacentMoves(r, c) {
    return getTerritoryNeighbors(r, c);
}

function isPawnRestTurn() {
    return gameState.round % 2 === 0;
}

function pieceContainsPawn(piece) {
    return getPieceContents(piece).some(unit => getUnitType(unit) === 'p');
}

function findRiverStack(predicate) {
    return getBoardRows().some((row, r) => row.some((square, c) =>
        isWaterBiome(getBiome(r, c)) &&
        getSquarePieces(square).some(predicate)));
}

function isRiverEmbarkation(from, to) {
    return !isWaterBiome(getBiome(...from)) && isWaterBiome(getBiome(...to));
}

function isRiverDisembarkation(from, to) {
    return isWaterBiome(getBiome(...from)) && !isWaterBiome(getBiome(...to));
}

function startRiverTransition(contents, phase, boatId, destination = null) {
    contents.forEach(unit => {
        unit.riverTransit = {
            phase, boatId, readyRound: gameState.round + 1,
            ...(destination ? { destination: [...destination] } : {})
        };
    });
}

function getRiverDepartures() {
    const departures = [];
    getBoardRows().forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).forEach(piece => {
            const transit = getPieceContents(piece).find(isRiverTransitioning)?.riverTransit;
            if (!transit || transit.phase !== 'embarking' || transit.readyRound > gameState.round ||
                isPlayerImmobilized(piece.player) || isEliminatedPiece(piece)) return;
            const to = transit.destination;
            if (!Array.isArray(to) || !isValidTerritoryReference(to) || !isWaterBiome(getBiome(...to)) ||
                !getAdjacentMoves(r, c).some(([rr, cc]) => rr === to[0] && cc === to[1])) {
                logAction(`P${piece.player}'s boat cannot embark: its river destination is no longer reachable.`);
                return;
            }
            departures.push({
                player: piece.player, pieceId: piece.id, pieceType: piece.type,
                contents: getPieceContents(piece), from: [r, c], to: [...to],
                riverDeparture: true
            });
        })));
    return departures;
}

function finishRiverDisembarkations() {
    getBoardRows().forEach((row, r) => row.forEach((square, c) => {
        const pieces = getSquarePieces(square);
        pieces.forEach(piece => getPieceContents(piece).forEach(unit => {
            if (unit.riverTransit?.phase === 'arrival' &&
                unit.riverTransit.readyRound <= gameState.round) delete unit.riverTransit;
        }));
        const ready = pieces.filter(piece => getPieceContents(piece).some(unit =>
            unit.riverTransit?.phase === 'disembarking' && unit.riverTransit.readyRound <= gameState.round));
        ready.forEach(piece => {
            getPieceContents(piece).forEach(unit => {
                if (unit.riverTransit?.phase === 'disembarking' &&
                    unit.riverTransit.readyRound <= gameState.round) delete unit.riverTransit;
            });
            const existing = getPiecesAt(r, c).find(other => other.player === piece.player &&
                other.id !== piece.id && !getPieceContents(other).some(isRiverTransitioning));
            removePieceAt(r, c, piece.id);
            if (existing) removePieceAt(r, c, existing.id);
            const contents = [...(existing ? getPieceContents(existing) : []), ...getPieceContents(piece)];
            putPieceAt(r, c, { ...piece, id: existing?.id || piece.id,
                type: getMergedPieceType(contents), contents });
        });
    }));
}

function canMoveWholePiece(piece, plans = gameState.plans[piece.player - 1],
    forceMarch = hasForceMarchAllowance(piece, plans)) {
    if (piece.player === REBEL_PLAYER_ID || isEliminatedPiece(piece) ||
        isPlayerImmobilized(piece.player)) return false;
    const contents = getPlannedPieceContents(piece, plans);
    if (getPieceContents(piece).some(isRiverTransitioning)) return false;
    return contents.length > 0 && (!isPawnRestTurn() ||
        findRiverStack(other => other.id === piece.id && other.player === piece.player) ||
        !contents.some(unit => getUnitType(unit) === 'p' || isPrisoner(unit)) ||
        forceMarch);
}

function canMoveHeldUnit(unit, plans = gameState.plans.flat()) {
    return !isPlayerImmobilized(unit.prisonerOf ?? unit.player) &&
        !isRiverTransitioning(unit) &&
        !getBoardRows().some(row => row.some(square => getSquarePieces(square).some(piece => {
            const contents = getPieceContents(piece);
            return contents.some(other => other.id === unit.id) && contents.some(isRiverTransitioning);
        }))) &&
        !plans.some(plan => plan.prisonerAction && plan.unitId === unit.id) &&
        (!isPawnRestTurn() || (getUnitType(unit) !== 'p' && !isPrisoner(unit)) ||
            findRiverStack(piece => !getPieceContents(piece).some(isRiverTransitioning) &&
                getPieceContents(piece).some(other => other.id === unit.id)));
}

function canUnitsTarget(contents, target, player) {
    return !target || (arePlayersFriendly(target.player, player) &&
        (target.player === player || !isTowerPiece(target))) ||
        (!arePlayersAllied(target.player, player) && contents.some(unit => !isPrisoner(unit)));
}

function canUnitsEnterSquare(contents, square, player) {
    return getVisiblePieces(...square, player).every(target => canUnitsTarget(contents, target, player));
}

// Every mobile army moves across one shared territory edge.
function getValidMovesForPiece(r, c, pieceId = null) {
    const piece = pieceId ? getPieceByIdAt(r, c, pieceId) : getPieceAt(r, c, gameState.turnIndex + 1);
    if (!piece || isEliminatedPiece(piece) || isPlayerImmobilized(piece.player) ||
        gameState.lockedPieceIds.has(piece.id)) return [];
    if (getPieceContents(piece).some(isRiverTransitioning)) return [];
    if (getSiegeAtSquare([r, c])) return [];

    const attackerSiege = getSiegeForAttacker(piece.id);
    if (attackerSiege) {
        return getReadySiegeAssault(piece, [r, c], attackerSiege.towerSquare)
            ? [attackerSiege.towerSquare]
            : [];
    }
    if (!canMoveWholePiece(piece)) {
        if (!isPawnRestTurn() || piece.type === 'r' ||
            !getCombatContents(piece).some(unit => getUnitType(unit) === 'p')) return [];
        return getAdjacentMoves(r, c).filter(([tr, tc]) => {
            const targets = getPiecesAt(tr, tc);
            return isPassableSquare(tr, tc) &&
                isTowerGateMove([r, c], [tr, tc]) &&
                targets.some(target => target.player !== piece.player &&
                    !arePlayersFriendly(target.player, piece.player) && isTowerPiece(target)) &&
                canUnitsEnterSquare(getPlannedPieceContents(piece), [tr, tc], piece.player);
        });
    }
    if (piece.type === 'r') return []; // Towers and stacks led by Towers are immovable.

    const moves = [];
    const activePlayerId = gameState.turnIndex + 1;
    const currentPlans = gameState.plans[gameState.turnIndex];

    for (const [tr, tc] of getAdjacentMoves(r, c)) {
        if (isValidTerritoryReference([tr, tc])) {
            if (!isPassableSquare(tr, tc)) continue;
            if (!isTowerGateMove([r, c], [tr, tc])) continue;
            const targetPiece = getVisiblePiece(tr, tc, activePlayerId);
            if (!canUnitsEnterSquare(getPieceContents(piece), [tr, tc], activePlayerId)) continue;
            if (targetPiece && targetPiece.player !== activePlayerId &&
                isTowerPiece(targetPiece) &&
                !getCombatContents(piece).some(unit => getUnitType(unit) === 'p')) {
                continue;
            }

            if (targetPiece && targetPiece.player === activePlayerId) {
                const targetIsMovingAway = currentPlans.some(p => !p.prisonerAction && p.from[0] === tr && p.from[1] === tc);
                if (!targetIsMovingAway || targetPiece.type === 'r') {
                    moves.push([tr, tc]);
                    continue;
                }
            }
            moves.push([tr, tc]);
        }
    }
    return moves;
}

function rejectPrisonerMoveConflicts(moves) {
    let changed;
    do {
        changed = false;
        const active = moves.filter(move => !move.invalid && !move.siegeCancel && !move.sallyOut);
        const prisoners = active.filter(move => move.contents.every(isPrisoner));
        const reject = new Set();
        prisoners.forEach(move => {
            const target = getPiecesAt(...move.to).find(piece => !arePlayersFriendly(piece.player, move.player));
            const movingTarget = target && active.some(other => !other.isUnmerge && other.pieceId === target.id);
            const swaps = prisoners.filter(other => other !== move && !arePlayersFriendly(other.player, move.player) &&
                other.to[0] === move.from[0] && other.to[1] === move.from[1] &&
                move.to[0] === other.from[0] && move.to[1] === other.from[1]);
            swaps.forEach(other => { reject.add(move); reject.add(other); });
            const opponents = prisoners.filter(other => other !== move && !arePlayersFriendly(other.player, move.player) &&
                other.to[0] === move.to[0] && other.to[1] === move.to[1]);
            const combatArrival = active.some(other => other.to[0] === move.to[0] &&
                other.to[1] === move.to[1] && other.contents.some(unit => !isPrisoner(unit)));
            const stationaryCombat = target && !movingTarget && !isPrisonerOnly(target);
            if (!combatArrival && !stationaryCombat && (opponents.length ||
                target && !movingTarget && target.player !== move.player && isPrisonerOnly(target))) {
                reject.add(move);
                opponents.forEach(other => reject.add(other));
            }
        });
        reject.forEach(move => {
            move.invalid = true;
            changed = true;
            logAction(`Prisoner move by P${move.player} cancelled: prisoners cannot fight each other.`);
        });
    } while (changed);
}
