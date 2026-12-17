function bindBoardInteractions() {
    let pressTimer = null;
    let press = null;
    let suppressClick = false;

    function cancelPress() {
        clearTimeout(pressTimer);
        pressTimer = null;
        press = null;
    }

    function getSquare(event) {
        if (event.target.closest('[data-province-food]')) return null;
        const square = event.target.closest('.square');
        return square && square.parentElement === boardEl ? square : null;
    }

    function openPopup(event, square) {
        if (isMercenaryActionBlocked(gameState.turnIndex + 1)) return;
        if (typeof pendingBoardLuckyCard !== 'undefined' && pendingBoardLuckyCard) return;
        const marker = event.target.closest('.province-resource');
        if (marker && typeof marker.showResourcePopup === 'function') {
            marker.showResourcePopup();
            return;
        }
        const [row, column] = getRenderedTerritoryReference(square);
        const army = event.target.closest('.territory-army');
        handleSquarePopup(row, column,
            army?.dataset.pieceId || null);
    }

    boardEl.addEventListener('click', event => {
        if (typeof handleMercenaryBoardClick === 'function' && handleMercenaryBoardClick(event)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
    boardEl.addEventListener('click', event => {
        if (event.target.closest('[data-province-food]')) return;
        if (suppressClick) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const square = getSquare(event);
        if (!square) return;
        const [row, column] = getRenderedTerritoryReference(square);
        const army = event.target.closest('.territory-army');
        handleSquareClick(row, column,
            army ? Number(army.dataset.player) : null, army?.dataset.pieceId || null);
    });
    boardEl.addEventListener('contextmenu', event => {
        event.preventDefault();
        const square = getSquare(event);
        if (!square || suppressClick) return;
        if (press) suppressClick = true;
        cancelPress();
        openPopup(event, square);
    });
    boardEl.addEventListener('pointerdown', event => {
        const alreadyPressing = press !== null;
        cancelPress();
        suppressClick = false;
        if (alreadyPressing || !event.isPrimary || event.button !== 0 ||
            !['touch', 'pen'].includes(event.pointerType)) return;
        const square = getSquare(event);
        if (!square) return;
        press = { id: event.pointerId, x: event.clientX, y: event.clientY };
        pressTimer = setTimeout(() => {
            suppressClick = true;
            openPopup(event, square);
        }, 500);
    });
    window.addEventListener('pointermove', event => {
        if (press && press.id === event.pointerId &&
            Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) {
            suppressClick = true;
            cancelPress();
        }
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => {
        window.addEventListener(type, cancelPress);
    });
}

function getRenderedTerritoryReference(square) {
    return [Number(square.dataset.row), Number(square.dataset.column)];
}

function getRenderedTerritorySquare(row, column, board = boardEl) {
    return board.querySelector(`.square[data-row="${row}"][data-column="${column}"]`);
}

function getRiverTransitionIcon(phase) {
    const icons = phase === 'embarking' ? [PIECE_SVGS.p, PIECE_SVGS.boat] :
        phase === 'disembarking' ? [PIECE_SVGS.boat, PIECE_SVGS.p] : null;
    if (!icons) return null;
    const placeIcon = (icon, x) => icon.replace('<svg class="piece-svg"',
        `<svg x="${x}" y="0" width="38" height="45"`);
    return `<svg class="piece-svg" viewBox="0 0 86 45" aria-hidden="true">` +
        `${placeIcon(icons[0], 0)}<polygon points="38,19 43,19 43,16 48,22.5 43,29 43,26 38,26" fill="white"/>` +
        `${placeIcon(icons[1], 48)}</svg>`;
}

function renderBoard() {
    if (gameState.phase === 'PLANNING' && !isMercenaryActionBlocked(gameState.turnIndex + 1) &&
        typeof refreshMovementPaths === 'function') {
        refreshMovementPaths(gameState.turnIndex + 1);
        if (gameState.tracingPathId) updatePathTraceSelection();
    }
    if (closeBoardResourcePopup) closeBoardResourcePopup();
    boardEl.innerHTML = '';
    const map = getRiverDisplayMap(getTerritoryMap(), gameState.biomes);
    const visibility = getFogVisibility();
    prepareTerritoryBoard(boardEl, map);
    const provinceOwners = getProvinceOwners(gameState.board);
    const highlightedPlayer = getHighlightedPlayer();
    const currentPlans = gameState.plans[gameState.turnIndex];
    const luckyTargets = typeof getPendingBoardLuckyCardTargets === 'function'
        ? getPendingBoardLuckyCardTargets() : [];
    const luckySquares = new Set(luckyTargets.map(({ row, column }) => `${row}:${column}`));

    for (const cell of map.cells) {
            const [r, c] = territoryIdToRef(cell.id, map);
            const isSea = r === map.size || cell.biome === 'sea';
            const square = document.createElement('div');
            const isLight = (r + c) % 2 === 0;
            const biome = getBiome(r, c);

            let sqClass = `square ${isLight ? 'sq-light' : 'sq-dark'} biome-${biome}`;
            if (!visibility[r]?.[c]) sqClass += ' sq-fog';

            const provinceOwner = isSea ? null : provinceOwners[getProvinceIndex(r, c, gameState.boardSize)];
            if (provinceOwner) sqClass += ` zone-p${provinceOwner}`;

            square.className = sqClass;
            if (highlightedPlayer && provinceOwner === highlightedPlayer) square.classList.add('sq-player-highlight');
            positionTerritorySquare(square, r, c, map);
            square.title = `${biome[0].toUpperCase()}${biome.slice(1)} · ${coordsToNotation(r, c)}`;
            if (!visibility[r]?.[c]) square.title += ' · Fog of war';
            if (!isSea) renderProvinceResource(square, r, c, gameState.provinceResources, gameState.boardSize, gameState.biomes, true);

            if (gameState.selectedSquare && gameState.selectedSquare[0] === r && gameState.selectedSquare[1] === c) {
                square.classList.add('sq-selected');
            }

            if (gameState.validMoves.some(m => m[0] === r && m[1] === c)) {
                square.classList.add('sq-valid');
            }
            if (luckySquares.has(`${r}:${c}`)) {
                square.classList.add('sq-lucky-target');
                square.title += ' · Eligible Lucky Card target';
            }

            const isPlannedFrom = currentPlans.some(p => p.from[0] === r && p.from[1] === c);
            const isPlannedTo = currentPlans.some(p => p.to[0] === r && p.to[1] === c);

            if (isPlannedFrom) {
                square.classList.add('sq-planned-from');
            }
            if (isPlannedTo) {
                const plannedBadge = document.createElement('div');
                plannedBadge.className = 'planned-badge';
                const prisonerPlans = currentPlans.filter(p => p.prisonerAction &&
                    p.from[0] === r && p.from[1] === c);
                plannedBadge.innerText = prisonerPlans.length
                    ? prisonerPlans.map(p => p.prisonerAction === 'execute' ? '💀' : '🏳️').join('') : '✓';
                if (prisonerPlans.length) plannedBadge.title = prisonerPlans.map(p =>
                    `${p.prisonerAction === 'execute' ? 'Execution' : 'Release'} planned before movement`).join('; ');
                square.appendChild(plannedBadge);
            }

            const piece = getVisiblePiece(r, c, null, visibility);
            const siegeAtSquare = getSiegeAtSquare([r, c]);
            const visibleSiege = siegeAtSquare && (piece?.player === gameState.turnIndex + 1 ||
                siegeAtSquare.attackers.some(attacker =>
                    getVisiblePiece(...attacker.sourceSquare, null, visibility)));
            if (visibleSiege) {
                const siegeMark = document.createElement('div');
                siegeMark.className = 'siege-mark';
                siegeMark.innerText = 'XXXX';
                square.appendChild(siegeMark);
                const towerTimer = document.createElement('div');
                towerTimer.className = 'siege-timer';
                towerTimer.innerText = siegeAtSquare.towerTimer;
                towerTimer.title = `Tower siege timer: ${siegeAtSquare.towerTimer}`;
                square.appendChild(towerTimer);
            }
            const visiblePieces = getVisiblePieces(r, c, null, visibility);
            visiblePieces.forEach((piece, pieceIndex) => {
                const pieceWrapper = document.createElement('div');
                pieceWrapper.style.width = '100%';
                pieceWrapper.style.height = '100%';
                pieceWrapper.style.position = 'relative';
                pieceWrapper.style.zIndex = '1';
                pieceWrapper.style.display = 'flex';
                pieceWrapper.style.alignItems = 'center';
                pieceWrapper.style.justifyContent = 'center';
                const pieceContainer = visiblePieces.length > 1 ? document.createElement('div') : square;
                if (visiblePieces.length > 1) {
                    pieceContainer.className = 'shared-army';
                    pieceContainer.style.width = `${visiblePieces.length > 2 ? 62 : 76}%`;
                    pieceContainer.style.height = `${visiblePieces.length > 2 ? 78 : 90}%`;
                    pieceContainer.style.left = `${pieceIndex * (visiblePieces.length > 2 ? 12 : 24)}%`;
                    pieceContainer.style.bottom = `${(visiblePieces.length - 1 - pieceIndex) * 5}%`;
                    pieceContainer.style.zIndex = String(pieceIndex + 1);
                    const spread = Math.min(30, (cell.unitSize / getTerritoryPieceSize(cell, map) - 1) * 100);
                    pieceContainer.style.setProperty('--army-offset',
                        `${(pieceIndex / (visiblePieces.length - 1) - 0.5) * spread}%`);
                    square.appendChild(pieceContainer);
                }
                const contents = getPieceContents(piece);
                const displayedUnit = contents.find(unit => unit.type === piece.type && !isPrisoner(unit)) ||
                    contents.find(unit => unit.type === piece.type) || contents[0];
                pieceWrapper.className = `${getUnitDisplayClass(displayedUnit, piece.player)} territory-army`;
                pieceWrapper.setAttribute('data-player', String(piece.player));
                pieceWrapper.setAttribute('data-piece-id', piece.id);
                if (piece.player === highlightedPlayer) pieceWrapper.classList.add('player-piece-highlight');
                const routedUnits = contents.filter(unit => getRoutedStacks(unit) > 0);
                const canViewContents = piece.player === gameState.turnIndex + 1 ||
                    gameState.phase === 'GAME_OVER' ||
                    (hasNearbyBishop(r, c, gameState.turnIndex + 1) &&
                        !isConcealedPiece(piece, r, c, null, visibility));
                pieceWrapper.title = canViewContents ? contents.map(unit => {
                    const routed = getRoutedStats(unit);
                    return `${unit.castleLabel || getUnitDisplayName(unit)}${isPrisoner(unit) ? ` · ${getUnitStats(unit)}` : routed ? ` · ${routed}` : ''}`;
                }).join(', ') : getPieceLabel(piece.type);
                const riverTransit = contents.find(isRiverTransitioning)?.riverTransit;
                if (riverTransit) pieceWrapper.title += ` · ${riverTransit.phase}: movement unavailable`;
                for (const resource of isSea ? [] : getProvinceResources(gameState.provinceResources,
                    getProvinceIndex(r, c, gameState.boardSize))) {
                    pieceWrapper.title += ` · ${getProvinceResourceTooltip(resource)}`;
                }
                const attackerSiege = getSiegeForAttacker(piece.id);
                const riverIcon = getRiverTransitionIcon(riverTransit?.phase);
                const usesBoatIcon = (isWaterBiome(biome) || riverTransit) && !isTowerPiece(piece);
                let pieceIcon = attackerSiege ? PIECE_SVGS.catapult : riverIcon ||
                    (usesBoatIcon ? PIECE_SVGS.boat : PIECE_SVGS[piece.type]);
                if (!attackerSiege && !riverIcon && !usesBoatIcon &&
                    visiblePieces.length === 1 && contents.length === 1 &&
                    getPawnWeaponName(displayedUnit)) {
                    pieceIcon = `<span class="pawn-weapon-piece">${PIECE_SVGS.p}${pawnWeaponBadge(displayedUnit)}</span>`;
                }
                pieceWrapper.innerHTML = pieceIcon;
                if (contents.some(isMercenary)) {
                    const badge = document.createElement('span');
                    badge.className = 'mercenary-board-badge';
                    badge.innerText = '$';
                    badge.title = canViewContents ? contents.filter(isMercenary).map(unit =>
                        `${getUnitName(unit)} · ${getUnitStats(unit)}`).join('; ') : 'Contains mercenaries';
                    badge.setAttribute('aria-label', badge.title);
                    pieceContainer.appendChild(badge);
                }
                const prisoners = contents.filter(isPrisoner);
                if (prisoners.length) {
                    const chains = document.createElement('div');
                    chains.className = 'prisoner-board-badge';
                    chains.style.color = getPlayerInfo(piece.player).color;
                    chains.innerHTML = `${PRISONER_CHAIN_SVG}${prisoners.length > 1 ? prisoners.length : ''}`;
                    chains.title = canViewContents
                        ? prisoners.map(unit => `${getUnitName(unit)} · ${getUnitStats(unit)}`).join('; ')
                        : 'Contains prisoners';
                    pieceContainer.appendChild(chains);
                }
                if (riverTransit || isPawnRestTurn() && !canMoveWholePiece(piece)) {
                    const pawnRestBadge = document.createElement('div');
                    pawnRestBadge.className = 'pawn-rest-badge';
                    pawnRestBadge.innerText = 'zzz';
                    pawnRestBadge.title = riverTransit
                        ? 'Boat is embarking, disembarking, or boarding after retreat.'
                        : 'Pawn or prisoner resting this round';
                    pieceContainer.appendChild(pawnRestBadge);
                }
                if (routedUnits.length) {
                    const recoveryBadge = document.createElement('div');
                    const roundsRemaining = Math.max(...routedUnits.map(unit =>
                        unit.routedUntilRound - gameState.round));
                    recoveryBadge.className = 'routed-recovery-badge';
                    recoveryBadge.innerHTML = `<span class="recovery-cross" aria-hidden="true">+</span><span aria-hidden="true">${roundsRemaining}</span>`;
                    recoveryBadge.title = `Routed recovery: ${roundsRemaining} rounds remaining (${routedUnits.length}/${contents.length} units affected).` +
                        (canViewContents ? ` ${routedUnits.map(unit => `${getUnitName(unit)} · ${getRoutedStats(unit)}`).join('; ')}` : '');
                    recoveryBadge.setAttribute('role', 'img');
                    recoveryBadge.setAttribute('aria-label', recoveryBadge.title);
                    pieceContainer.appendChild(recoveryBadge);
                }
                const pieceCount = contents.length;
                if ((pieceCount > 1 || isWaterBiome(biome) || riverTransit) && visiblePieces.length === 1) {
                    const countBadge = document.createElement('div');
                    const pendingCount = getPendingHeldIndices(piece, currentPlans).size;
                    countBadge.className = `held-count${pendingCount > 0 ? ' pending' : ''}`;
                    countBadge.innerText = `x${pieceCount}`;
                    pieceContainer.appendChild(countBadge);
                }
                pieceContainer.appendChild(pieceWrapper);
                if (!isSea && isTowerPiece(piece)) {
                    if (provinceOwner === piece.player &&
                        gameState.provinceFoodOwners[getProvinceIndex(r, c, gameState.boardSize)] === provinceOwner) {
                        const province = getProvinceIndex(r, c, gameState.boardSize);
                        const level = gameState.provinceFood[province];
                        const meter = document.createElement('button');
                        meter.type = 'button';
                        meter.className = 'province-food-meter';
                        meter.dataset.provinceFood = String(province);
                        meter.disabled = provinceOwner !== gameState.turnIndex + 1 ||
                            !canRefillProvinceFood(provinceOwner, province);
                        meter.title = `Province food: ${level}/6. Click to add 1 step for 1 Food. Decreases after rounds 4, 8, 12, etc.`;
                        meter.setAttribute('aria-label', meter.title);
                        for (let step = 6; step >= 1; step--) {
                            const segment = document.createElement('span');
                            segment.className = `province-food-segment${step <= level ? ' filled' : ''}`;
                            meter.appendChild(segment);
                        }
                        square.appendChild(meter);
                        if (level <= 2) {
                            const warning = document.createElement('span');
                            warning.className = 'province-food-warning';
                            warning.innerText = '!';
                            warning.title = 'Food shortage: this province will rebel when its food reaches zero.';
                            warning.setAttribute('aria-label', warning.title);
                            square.appendChild(warning);
                        }
                    }
                    const gate = getTowerGate(piece);
                    if (gate) {
                        const from = getTerritoryCenter([r, c]);
                        const to = getTerritoryCenter([r + gate[0], c + gate[1]]);
                        const dx = to.x - from.x, dy = to.y - from.y;
                        const length = Math.hypot(dx, dy);
                        const offset = Math.min(0.3, cell.clearance * 0.6);
                        const arrow = document.createElement('span');
                        arrow.className = 'tower-gate territory-gate';
                        arrow.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2L14 8 3 14Z" fill="currentColor" stroke="#263322" stroke-width="1.2" stroke-linejoin="round"/></svg>';
                        arrow.setAttribute('role', 'img');
                        arrow.style.left = `${(from.x - cell.left + dx / length * offset) / cell.width * 100}%`;
                        arrow.style.top = `${(from.y - cell.top + dy / length * offset) / cell.height * 100}%`;
                        arrow.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(dy, dx)}rad)`;
                        arrow.title = `Tower gate: ${coordsToNotation(r + gate[0], c + gate[1])}`;
                        arrow.setAttribute('aria-label', arrow.title);
                        square.appendChild(arrow);
                    }
                }
                if (!isSea && isCapitalTower(piece)) {
                    const capitalBadge = document.createElement('span');
                    capitalBadge.className = 'capital-board-badge';
                    capitalBadge.innerText = '★';
                    capitalBadge.title = `${getPlayerInfo(piece.player).name}'s capital`;
                    capitalBadge.setAttribute('role', 'img');
                    capitalBadge.setAttribute('aria-label', capitalBadge.title);
                    pieceContainer.appendChild(capitalBadge);
                }
                if (attackerSiege) {
                    const attacker = attackerSiege.attackers.find(entry => entry.pieceId === piece.id);
                    const attackerTimer = document.createElement('div');
                    attackerTimer.className = 'siege-timer';
                    attackerTimer.innerText = attacker.timer;
                    attackerTimer.title = `Catapult assault timer: ${attacker.timer}`;
                    square.appendChild(attackerTimer);
                }
            });

            if (visiblePieces.length > 1) {
                const countBadge = document.createElement('div');
                const totalCount = visiblePieces.reduce((total, army) => total + getPieceContents(army).length, 0);
                countBadge.className = 'held-count';
                countBadge.innerText = String(totalCount);
                countBadge.title = `${totalCount} total pieces`;
                square.appendChild(countBadge);
            }

            boardEl.appendChild(square);
    }
    if (typeof refreshMercenaryBoardTargets === 'function') refreshMercenaryBoardTargets();
    if (typeof refreshBlacksmithUnitPanel === 'function') refreshBlacksmithUnitPanel(luckyTargets);
    renderPlanArrows();
    renderRetreatTable();
    if (typeof Multiplayer !== 'undefined') Multiplayer.onBoardRendered();
}
