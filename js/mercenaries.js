const MERCENARY_COMPANIES = [
    { id: 'A', type: 'p', pawnWeapon: 'sword', unitName: 'Sword Pawn', firstRound: 3 },
    { id: 'B', type: 'p', pawnWeapon: 'spear', unitName: 'Spear Pawn', firstRound: 6 },
    { id: 'C', type: 'p', pawnWeapon: 'bow-and-arrow', unitName: 'Archer Pawn', firstRound: 9 },
    { id: 'D', type: 'n', unitName: 'Horse', firstRound: 12 }
];

function getNextMercenaryPurchaseRound(company) {
    const contract = gameState.mercenaryContracts.find(entry => entry.companyId === company.id);
    const earliest = Math.max(gameState.round, company.firstRound, contract?.expiresRound || 0);
    return company.firstRound + Math.ceil((earliest - company.firstRound) / 12) * 12;
}

function getMercenaryCost(company, extraGold = 0) {
    return { gold: 6 + extraGold };
}

function getMercenaryTargets(player) {
    const targets = [];
    getBoardRows().forEach((row, r) => row.forEach((square, c) => {
        if (getSiegeAtSquare([r, c])) return;
        getSquarePieces(square).filter(piece => piece.player === player)
            .forEach(piece => targets.push({ piece, row: r, column: c }));
    }));
    return targets;
}

function canEmployMercenary(player, company, extraGold = 0) {
    return Boolean(company && Number.isInteger(player) && player >= 1 && player <= PLAYERS.length &&
        gameState.activePlayers[player - 1] && !gameState.eliminated[player - 1] &&
        !gameState.mercenaryContracts.some(contract => contract.player === player && contract.pendingPlacement) &&
        getMercenaryTargets(player).length && hasPlayerResources(player, getMercenaryCost(company, extraGold)));
}

function canStartMercenaryPurchase(player, company) {
    return Boolean(gameState.multiplayer && company &&
        ['PLANNING', 'COMMITTED'].includes(gameState.phase) &&
        !gameState.committed[player - 1] && !PlanningTimer.expired() &&
        !isMercenaryActionBlocked(player) && getNextMercenaryPurchaseRound(company) === gameState.round &&
        !gameState.mercenaryContracts.some(contract => contract.companyId === company.id) &&
        canEmployMercenary(player, company));
}

function startMercenaryPurchase(player, companyId, now = Date.now()) {
    const company = MERCENARY_COMPANIES.find(entry => entry.id === companyId);
    if (!canStartMercenaryPurchase(player, company)) {
        return 'Mercenary purchase rejected. Check availability, resources, your unlocked plan, and a non-besieged merge target.';
    }
    gameState.mercenaryAuction = {
        id: gameState.nextMercenaryAuctionId++,
        companyId, initiator: player, stage: 'invitation', startedAt: now, deadline: now + 10000,
        responses: gameState.activePlayers.map((active, index) =>
            !active || gameState.eliminated[index] ? 'excluded' : index + 1 === player ? 'accepted' : 'pending'),
        leader: player, extraGold: 0, nextBid: 1
    };
    logAction(`P${player} requested Mercenary Company ${companyId}. Invitations close in 10 seconds.`);
    return null;
}

function finishMercenaryAuction(now) {
    const auction = gameState.mercenaryAuction;
    const company = MERCENARY_COMPANIES.find(entry => entry.id === auction.companyId);
    const player = auction.leader;
    // Nothing may change stockpiles during the auction; payment must be atomic.
    if (!spendPlayerResources(player, getMercenaryCost(company, auction.extraGold))) {
        throw new Error('Mercenary auction payment failed: the winning resources changed during the auction.');
    }
    const target = getMercenaryTargets(player)[0];
    gameState.mercenaryContracts.push({
        companyId: company.id, player, expiresRound: gameState.round + 12,
        unitId: `mercenary_${company.id}_${auction.id}`, pendingPlacement: true,
        lastTargetSquare: [target.row, target.column]
    });
    gameState.committed[player - 1] = false;
    if (gameState.planningDeadline != null) gameState.planningDeadline += now - auction.startedAt;
    gameState.mercenaryAuction = null;
    logAction(`P${player} hired Mercenary Company ${company.id} for ${6 + auction.extraGold} Gold. Contract expires at the start of turn ${gameState.round + 12}.`);
}

function advanceMercenaryAuction(now = Date.now()) {
    const auction = gameState.mercenaryAuction;
    if (!auction || now < auction.deadline) return false;
    if (auction.stage === 'invitation') {
        auction.responses = auction.responses.map(response => response === 'pending' ? 'declined' : response);
        if (auction.responses.filter(response => response === 'accepted').length === 1) {
            finishMercenaryAuction(now);
        } else {
            auction.stage = 'bidding';
            auction.deadline += 15000;
            if (now >= auction.deadline) finishMercenaryAuction(now);
        }
    } else {
        finishMercenaryAuction(now);
    }
    return true;
}

function applyMercenaryAuctionAction(player, id, action, now = Date.now(), bidGold = null) {
    advanceMercenaryAuction(now);
    const auction = gameState.mercenaryAuction;
    if (!auction || auction.id !== id || !Number.isInteger(player) || player < 1 || player > PLAYERS.length) {
        return 'This mercenary auction is no longer available.';
    }
    const company = MERCENARY_COMPANIES.find(entry => entry.id === auction.companyId);
    const response = auction.responses[player - 1];
    if (auction.stage === 'invitation') {
        if (response !== 'pending' || !['accept', 'decline'].includes(action)) {
            return 'Your auction invitation has already been answered.';
        }
        if (action === 'accept' && !canEmployMercenary(player, company)) {
            return 'You need the base Gold and a non-besieged merge target to join.';
        }
        auction.responses[player - 1] = action === 'accept' ? 'accepted' : 'declined';
        return null;
    }
    if (response !== 'accepted') return 'You cannot re-enter this auction.';
    if (action === 'leave') {
        if (auction.leader === player) return 'The winning bidder cannot leave the auction.';
        auction.responses[player - 1] = 'left';
        if (auction.responses.filter(entry => entry === 'accepted').length === 1) finishMercenaryAuction(now);
        return null;
    }
    if (action !== 'bid' || auction.leader === player) return 'You are already winning or that bid is invalid.';
    if (bidGold !== auction.nextBid) return 'The bid price changed. Review the current extra Gold and bid again.';
    if (!canEmployMercenary(player, company, auction.nextBid)) return 'You cannot afford the Gold cost of this bid.';
    auction.leader = player;
    auction.extraGold = auction.nextBid++;
    auction.deadline += 3000;
    return null;
}

function createMercenaryUnit(contract) {
    const company = MERCENARY_COMPANIES.find(entry => entry.id === contract.companyId);
    return {
        ...createUnit(contract.player, company.type, contract.unitId, `Mercenary Company ${company.id}`),
        ...(company.pawnWeapon ? { pawnWeapon: company.pawnWeapon } : {}),
        mercenaryCompany: company.id, mercenaryExpiresRound: contract.expiresRound
    };
}

function reconcileMercenaryPlacements() {
    for (const contract of gameState.mercenaryContracts || []) {
        if (!contract.pendingPlacement) continue;
        const target = getMercenaryTargets(contract.player)[0];
        if (target) {
            contract.lastTargetSquare = [target.row, target.column];
        } else {
            queueRetreat(contract.player, [createMercenaryUnit(contract)], contract.lastTargetSquare);
            contract.pendingPlacement = false;
            logAction(`Mercenary Company ${contract.companyId} entered the normal retreat queue because no eligible merge target remains.`);
        }
    }
}

function placeMercenary(player, companyId, targetId) {
    if (!gameState.multiplayer || gameState.mercenaryAuction ||
        !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return 'Mercenary placement is not available now.';
    const contract = gameState.mercenaryContracts.find(entry =>
        entry.companyId === companyId && entry.player === player && entry.pendingPlacement);
    const target = getMercenaryTargets(player).find(entry => entry.piece.id === targetId);
    if (!contract || !target || gameState.eliminated[player - 1]) {
        return 'Choose one of your non-besieged pieces or stacks.';
    }
    const unit = createMercenaryUnit(contract);
    const piece = target.piece;
    const transit = getPieceContents(piece).find(isRiverTransitioning)?.riverTransit;
    if (transit) unit.riverTransit = { ...transit };
    cancelMercenaryCompositionPlans(piece);
    piece.contents = [...getPieceContents(piece), unit];
    piece.type = getMergedPieceType(piece.contents);
    contract.pendingPlacement = false;
    logAction(`P${player} deployed Mercenary Company ${companyId}.`);
    return null;
}

function cancelMercenaryCompositionPlans(piece) {
    const index = piece.player - 1;
    gameState.mercenaryPlanRevisions[index]++;
    const removed = new Set(gameState.plans[index].filter(plan =>
        plan.pieceId === piece.id || plan.sourcePieceId === piece.id ||
        plan.mergeWithPieceId === piece.id).map(plan => plan.pieceId));
    const removedPaths = new Set(gameState.movementPaths[index].filter(path =>
        path.pieceId === piece.id || removed.has(path.pieceId) ||
        path.steps.some(step => step.sourcePieceId === piece.id || step.targetId === piece.id))
        .map(path => path.pieceId));
    gameState.plans[index] = gameState.plans[index].filter(plan =>
        !removed.has(plan.pieceId) && !removedPaths.has(plan.pathId));
    gameState.movementPaths[index] = gameState.movementPaths[index].filter(path =>
        !removedPaths.has(path.pieceId));
    rebuildMercenaryPlanLocks(piece.player);
}

function rebuildMercenaryPlanLocks(player) {
    if (gameState.turnIndex !== player - 1) return;
    gameState.lockedPieceIds = new Set(gameState.plans[player - 1]
        .filter(plan => plan.mergeAccepted)
        .flatMap(plan => [plan.pieceId, plan.mergeWithPieceId]));
}

function expireMercenaryContracts() {
    const expired = gameState.mercenaryContracts.filter(contract =>
        contract.expiresRound <= gameState.round || gameState.eliminated[contract.player - 1]);
    if (!expired.length) return;
    const ids = new Set(expired.map(contract => contract.unitId));
    getBoardRows().forEach((row, r) => row.forEach((square, c) => {
        getSquarePieces(square).forEach(piece => {
            const contents = getPieceContents(piece);
            if (!contents.some(unit => ids.has(unit.id))) return;
            cancelMercenaryCompositionPlans(piece);
            piece.contents = contents.filter(unit => !ids.has(unit.id));
            if (piece.contents.length) piece.type = getMergedPieceType(piece.contents);
            else removePieceAt(r, c, piece.id);
        });
    }));
    gameState.retreating = gameState.retreating.map(entries => entries.map(entry => ({
        ...entry, contents: entry.contents.filter(unit => !ids.has(unit.id))
    })).filter(entry => entry.contents.length));
    gameState.mercenaryContracts = gameState.mercenaryContracts.filter(contract => !expired.includes(contract));
    syncSieges();
    expired.forEach(contract => logAction(`Mercenary Company ${contract.companyId} returned to the pool.`));
}
