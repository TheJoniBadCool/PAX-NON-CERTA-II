function getStartingProvinceChoices(index) {
    const capital = gameState.startingProvinces[index];
    return capital === null ? [] : [capital, ...gameState.startingProvinceExtras[index]];
}

function hasRequiredStartingProvinces(index) {
    return getStartingProvinceChoices(index).length === gameState.startingProvinceCount;
}

function pickBotStartingProvince(index, random = Math.random) {
    const choices = getStartingProvinceChoices(index);
    const claimed = gameState.activePlayers.flatMap((active, player) =>
        active ? getStartingProvinceChoices(player) : []);
    let available = Array.from({ length: 16 }, (_, province) => province)
        .filter(province => !claimed.includes(province));
    if (!available.length) throw new Error('No unclaimed starting province remains for a bot.');
    if (!choices.length) {
        const food = available.filter(province =>
            getProvinceResources(gameState.provinceResources, province).some(site => site.type === 'food'));
        if (food.length) available = food;
    } else {
        const distance = (a, b) => getProvinceDistance(a, b);
        const nearest = province => Math.min(...choices.map(choice => distance(province, choice)));
        const minimum = Math.min(...available.map(nearest));
        available = available.filter(province => nearest(province) === minimum);
    }
    return available[Math.floor(random() * available.length)];
}

function chooseStartingProvince(index, province) {
    if (gameState.phase !== 'STARTING_POSITION' || !gameState.activePlayers[index] ||
        gameState.startingConfirmed[index]) return 'Your starting position is already locked or unavailable.';
    if (province !== null && (!Number.isInteger(province) || province < 0 || province >= 16)) {
        return 'Choose a valid province.';
    }
    if (province !== null && gameState.activePlayers.some((active, player) =>
        active && player !== index && getStartingProvinceChoices(player).includes(province))) {
        return 'That province is already claimed.';
    }
    const choices = getStartingProvinceChoices(index);
    if (gameState.startingProvinceCount === 1) {
        gameState.startingProvinces[index] = province;
        gameState.startingProvinceExtras[index] = [];
        return '';
    }
    if (province === null) choices.pop();
    else if (choices.includes(province)) choices.splice(choices.indexOf(province), 1);
    else {
        if (choices.length >= gameState.startingProvinceCount) {
            return `Choose exactly ${gameState.startingProvinceCount} provinces. Deselect one before choosing another.`;
        }
        choices.push(province);
    }
    gameState.startingProvinces[index] = choices[0] ?? null;
    gameState.startingProvinceExtras[index] = choices.slice(1);
    return '';
}

function confirmStartingProvince(index) {
    if (gameState.phase !== 'STARTING_POSITION' || !gameState.activePlayers[index] ||
        !hasRequiredStartingProvinces(index)) {
        return `Choose ${gameState.startingProvinceCount} starting province(s) before confirming.`;
    }
    gameState.startingConfirmed[index] = true;
    return '';
}

function allStartingProvincesConfirmed() {
    return gameState.activePlayers.every((active, index) => !active || gameState.startingConfirmed[index]);
}

function getRebelJoinProvinces() {
    const owners = Array.from({ length: 16 }, () => new Set());
    gameState.board.forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).forEach(piece => {
            if (isTowerPiece(piece)) owners[getProvinceIndex(r, c, gameState.boardSize)].add(piece.player);
        })));
    return owners.flatMap((players, province) =>
        players.size === 1 && players.has(REBEL_PLAYER_ID) ? [province] : []);
}

function settleLatePlayer(index, province) {
    if (gameState.activePlayers[index] || !getRebelJoinProvinces().includes(province)) {
        throw new Error('The player slot or rebel province is no longer available.');
    }
    const army = createPlayerCastle(index, Math.random, gameState.progressionMode, LATE_JOIN_ARMY);
    const troops = getPieceContents(army).filter(unit => getUnitType(unit) !== 'r');
    let capital = null;
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        if (getProvinceIndex(r, c, gameState.boardSize) !== province) return;
        const pieces = getSquarePieces(square).flatMap(piece => {
            if (piece.player !== REBEL_PLAYER_ID) return [piece];
            const contents = getPieceContents(piece);
            const towers = contents.filter(unit => getUnitType(unit) === 'r' && !isPrisoner(unit));
            const occupants = contents.filter(unit => !towers.includes(unit));
            occupants.filter(isPrisoner).forEach(unit => {
                const owner = unit.originalPlayer ?? unit.player;
                if (owner !== REBEL_PLAYER_ID) queueRetreat(owner, [restorePrisoner(unit)], [r, c], true);
            });
            occupants.filter(unit => !isPrisoner(unit) && unit.player !== REBEL_PLAYER_ID)
                .forEach(unit => queueRetreat(unit.player, [unit], [r, c]));
            if (!towers.length) return [];
            piece.player = index + 1;
            piece.contents = towers.map(unit => ({ ...unit, player: index + 1 }));
            piece.type = 'r';
            delete piece.isGray;
            if (!capital) {
                capital = piece.contents[0];
                piece.contents.push(...troops);
            }
            return [piece];
        });
        setPiecesAt(r, c, pieces);
    }));
    if (!capital) throw new Error('The rebel province has no castle.');
    gameState.activePlayers[index] = true;
    gameState.eliminated[index] = false;
    gameState.capitalTowerIds[index] = capital.id;
    gameState.horde[index] = false;
    gameState.startingProvinces[index] = province;
    gameState.startingProvinceExtras[index] = [];
    gameState.startingConfirmed[index] = true;
    reconcileProvinceFood();
    refreshResourceTotals();
    initializeObjectives(index);
    issueMissionBatches(gameState.round, Math.random, index);
    logAction(`${PLAYERS[index].name} joined in province ${province + 1}.`);
}

function applyStartingProvinces() {
    const provinces = gameState.activePlayers.flatMap((active, index) =>
        active ? getStartingProvinceChoices(index) : []);
    if (!allStartingProvincesConfirmed() ||
        gameState.activePlayers.some((active, index) => active && !hasRequiredStartingProvinces(index)) ||
        provinces.some(value =>
        !Number.isInteger(value) || value < 0 || value >= 16) || new Set(provinces).size !== provinces.length) {
        throw new Error('All players must confirm distinct starting provinces.');
    }
    const random = createSeededRandom(`${gameState.mapSeed}:starting-armies`);
    gameState.activePlayers.forEach((active, index) => {
        if (!active) return;
        getStartingProvinceChoices(index).forEach((province, choice) => {
            gameState.board.forEach((row, r) => row.forEach((piece, c) => {
                if (!piece || getProvinceIndex(r, c, gameState.boardSize) !== province) return;
                if (!isTowerPiece(piece)) {
                    row[c] = null;
                    return;
                }
                const gate = getTowerGate(piece);
                const castle = choice === 0
                    ? createPlayerCastle(index, random, gameState.progressionMode, gameState.startingArmy)
                    : createStartingProvinceCastle(index, province, random, gameState.progressionMode);
                getPieceContents(castle).filter(unit => unit.type === 'r')
                    .forEach(unit => { unit.gate = [...gate]; });
                row[c] = castle;
            }));
        });
    });
    gameState.phase = 'PLANNING';
    initializeCapitals();
    reconcileProvinceFood();
}

let startingPositionPlayer = 0;

function renderStartingPositionSelection() {
    const modal = document.getElementById('starting-position-modal');
    const choosing = gameState.phase === 'STARTING_POSITION';
    modal.classList.toggle('hidden', !choosing);
    if (!choosing) return;
    startingPositionPlayer = Multiplayer.getMyIndex();
    const players = document.getElementById('starting-position-players');
    players.innerHTML = '';
    gameState.activePlayers.forEach((active, index) => {
        if (!active) return;
        const button = document.createElement('button');
        button.className = `btn btn-secondary${index === startingPositionPlayer ? ' starting-position-active' : ''}`;
        button.style.borderColor = PLAYERS[index].color;
        button.setAttribute('aria-pressed', String(index === startingPositionPlayer));
        const choices = getStartingProvinceChoices(index);
        const description = choices.map((province, choice) =>
            `${province + 1}${choice === 0 ? ' (capital)' : ''}`).join(', ');
        button.innerText = `${PLAYERS[index].name}: ${description || 'choose provinces'} [${choices.length}/${gameState.startingProvinceCount}]${gameState.startingConfirmed[index] ? ' (confirmed)' : ''}`;
        button.disabled = true;
        button.addEventListener('click', () => {
            startingPositionPlayer = index;
            renderStartingPositionSelection();
        });
        players.appendChild(button);
    });
    const board = document.getElementById('starting-position-board');
    renderMapPreview(board, gameState, gameState.boardSize);
    const round = Multiplayer.getStartingSelectionRound();
    const choices = getStartingProvinceChoices(startingPositionPlayer);
    const lockedCount = round ? (round.complete ? round.number : round.number - 1) : 0;
    Array.from(board.children).forEach((square, cell) => {
        const [r, c] = territoryIdToRef(cell);
        if (getBiome(r, c) === 'sea') {
            square.classList.add('starting-province-unavailable');
            square.onclick = null;
            return;
        }
        const province = getProvinceIndex(r, c, gameState.boardSize);
        const owner = gameState.activePlayers.findIndex((active, index) =>
            active && getStartingProvinceChoices(index).includes(province));
        const unavailable = gameState.startingConfirmed[startingPositionPlayer] ||
            (owner !== -1 && owner !== startingPositionPlayer) ||
            Boolean(round && (choices.indexOf(province) >= 0 && choices.indexOf(province) < lockedCount ||
                round.complete || (owner === -1 && choices.length >= round.number &&
                    gameState.startingProvinceCount > 1)));
        if (owner !== -1) {
            square.classList.add(`zone-p${owner + 1}`, 'starting-province-selected');
            square.style.color = PLAYERS[owner].color;
            square.style.boxShadow = `inset 0 0 0 100px ${PLAYERS[owner].color}33`;
        }
        square.classList.toggle('starting-province-unavailable', unavailable);
        const provinceSize = gameState.boardSize / 4;
        square.classList.toggle('province-top', r % provinceSize === 0);
        square.classList.toggle('province-left', c % provinceSize === 0);
        square.title += ` · Province ${province + 1}${owner === -1 ? '' : ` · ${PLAYERS[owner].name}`}`;
        if (owner !== -1 && gameState.startingProvinces[owner] === province) square.title += ' · Capital';
        square.setAttribute('role', 'button');
        square.setAttribute('aria-label', square.title);
        square.setAttribute('aria-disabled', String(unavailable));
        square.setAttribute('aria-pressed', String(owner === startingPositionPlayer));
        square.tabIndex = unavailable ? -1 : 0;
        const choose = () => {
            const value = gameState.startingProvinceCount === 1 &&
                gameState.startingProvinces[startingPositionPlayer] === province ? null : province;
            Multiplayer.requestStartingProvince(value);
        };
        square.addEventListener('click', choose);
        square.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            choose();
        });
    });
    const confirmed = gameState.startingConfirmed[startingPositionPlayer];
    document.getElementById('starting-position-status').innerText = confirmed
        ? 'Confirmed. Waiting for the other players.'
        : round ? (round.complete ? 'All rounds complete. Confirm your starting provinces.'
            : choices.length >= round.number
                ? `Round ${round.number}: waiting for the other players.`
                : `Round ${round.number} of ${gameState.startingProvinceCount}: choose one province${round.number === 1 ? ' for your capital' : ''}.`)
            : `Choose ${gameState.startingProvinceCount} province(s), capital first, then confirm to lock them.`;
    document.getElementById('btn-confirm-starting-position').disabled =
        confirmed || !hasRequiredStartingProvinces(startingPositionPlayer) || Boolean(round && !round.complete);
}

function finishStartingPositionSelection() {
    applyStartingProvinces();
    initializeObjectives();
    if (typeof initializeMissions === 'function') initializeMissions();
    if (gameState.multiplayer && Multiplayer.isHost()) Multiplayer.admitWaitingPlayers();
    PlanningTimer.start();
    renderStartingPositionSelection();
    updatePlayerCards();
    renderBoard();
}

document.getElementById('btn-confirm-starting-position').addEventListener('click', () => {
    Multiplayer.requestStartingConfirmation();
});

document.getElementById('btn-exit-starting-position').addEventListener('click', () => {
    Multiplayer.onNewGameRequested();
});
