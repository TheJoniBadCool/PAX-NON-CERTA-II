// Online multiplayer over Supabase. The room creator's browser is the authority:
// it runs the normal game logic and dice, clients only plan their own colour and mirror
// the host's board, battle window and log.
const Multiplayer = (() => {
    const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const ICONS = Array(PLAYERS.length).fill('●');
    const SYNC_DELAY_MS = 20;

    const m = {
        role: null,          // 'host' | 'client' | null
        peer: null,
        conn: null,          // client -> host connection
        slots: Array(PLAYERS.length).fill(null), // host only: { name, token, conn, connected }
        roster: Array(PLAYERS.length).fill(null), // what the UI shows: { name, connected } | null
        code: '',
        name: '',
        myIndex: 0,
        count: 2,
        setupMode: 'agreement',
        startingProvinceCount: 1,
        boardSize: 12,
        mapSeed: '',
        mapPreviewSignature: null,
        setupBoard: null,
        setupMap: null,
        editingSetup: false,
        started: false,
        gameId: 0,
        joined: false,
        syncTimer: null,
        battleTimer: null,
        logTimer: null,
        retryTimer: null,
        pendingCommit: null,
        pendingTimer: null,
        draftSignature: null,
        battleProgress: null,
        interceptPending: false,
        mercenaryTimer: null,
        interceptUntilRound: 0,
        runningBots: false,
        botPrepared: Array(PLAYERS.length).fill(null)
    };

    const $ = id => document.getElementById(id);
    const mainMenuModal = $('main-menu-modal');
    const mpModal = $('mp-modal');
    const connectView = $('mp-connect-view');
    const lobbyView = $('mp-lobby-view');
    const statusEl = $('mp-status');
    const gameOverModal = $('gameover-modal');
    const playerNamesModal = $('player-names-modal');
    const btnForceSkip = $('btn-force-skip');
    const btnGameOverRestart = $('btn-gameover-restart');

    function isHost() { return m.role === 'host'; }

    function setStatus(text, isError = false) {
        statusEl.innerText = text;
        statusEl.style.color = isError ? '#f87171' : 'var(--text-muted)';
    }

    function lobbyProgression() {
        let selected = document.querySelector('input[name="mp-progression"]:checked');
        if (!selected) {
            selected = document.querySelector('input[name="mp-progression"][value="zero"]');
            if (!selected) {
                setStatus('Unit progression options are unavailable. Reload the page before generating a map.', true);
                return null;
            }
            selected.checked = true;
            setStatus('Unit progression was reset to the default: All level 0.');
        }
        return selected.value;
    }

    function lobbyMapSignature(seed) {
        return JSON.stringify({
            count: m.count,
            boardSize: m.boardSize,
            riversEnabled: $('mp-rivers').checked,
            seaEnabled: $('mp-sea-enabled')?.checked ?? true,
            seaShape: $('mp-sea-shape')?.value || 'island',
            mapShape: $('mp-map-shape')?.value || 'square',
            provinceDistribution: $('mp-province-distribution').value,
            provinceSizeVariety: $('mp-province-size-variety').value,
            progression: lobbyProgression(),
            resources: $('mp-resource-mode').value,
            resourceBalance: $('mp-resource-balance').value,
            resourceCapitals: $('mp-resource-capitals').checked,
            setupMode: $('mp-setup-mode').value,
            startingArmy: $('mp-starting-army').value,
            startingProvinceCount: Number($('mp-starting-province-count').value),
            setupBoard: m.setupBoard,
            setupMap: m.setupMap,
            seed
        });
    }

    function invalidateLobbyMapPreview(message = 'Settings changed. Generate a new map preview before starting.') {
        m.mapPreviewSignature = null;
        $('mp-map-preview').innerHTML = '';
        $('mp-map-preview-status').innerText = message;
        renderLobby();
    }

    function generateLobbyMapPreview() {
        if (m.count > getStartingPlayerLimit($('mp-setup-mode').value,
            Number($('mp-starting-province-count').value))) {
            setStatus('Change the starting settings to accommodate all players before generating a map.', true);
            return;
        }
        const custom = $('mp-setup-mode').value === 'custom';
        if (custom && !m.setupBoard) {
            $('mp-map-preview-status').innerText = 'Configure and confirm custom placement before previewing its map.';
            return;
        }
        const progression = lobbyProgression();
        if (progression === null) return;
        const seedInput = $('mp-map-seed');
        const seed = seedInput.value.trim() || createRandomMapSeed();
        seedInput.value = seed;
        const activePlayers = PLAYERS.map((_, index) => index < m.count);
        let starting;
        try {
            starting = createStartingBoard(
                activePlayers, m.boardSize, seed, custom ? m.setupBoard : null, progression,
                $('mp-resource-mode').value, $('mp-resource-balance').value,
                $('mp-resource-capitals').checked, custom ? m.setupMap : null, $('mp-setup-mode').value,
                $('mp-starting-army').value, Number($('mp-starting-province-count').value),
                $('mp-province-distribution').value, $('mp-province-size-variety').value,
                $('mp-rivers').checked, $('mp-sea-enabled')?.checked ?? true,
                $('mp-sea-shape')?.value || 'island', $('mp-map-shape')?.value || 'square');
        } catch (error) {
            if (!(error instanceof ResourceBalanceError || error instanceof ProvinceGenerationError)) throw error;
            invalidateLobbyMapPreview(error.message);
            return;
        }
        renderMapPreview($('mp-map-preview'), starting, m.boardSize);
        m.mapSeed = seed;
        m.mapPreviewSignature = lobbyMapSignature(seed);
        $('mp-map-preview-status').innerText =
            'Preview ready. Starting the game will use this exact map and seed.';
        renderLobby();
    }

    function toast(text) {
        const el = document.createElement('div');
        el.className = 'mp-toast';
        el.innerText = text;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 4000);
    }

    function randomToken() {
        const bytes = new Uint8Array(12);
        crypto.getRandomValues(bytes);
        return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    }

    function randomCode() {
        let code = '';
        for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
        return code;
    }

    function cleanName(value, fallback) {
        const name = String(value || '').replace(/[<>]/g, '').trim().slice(0, 16);
        return name || fallback;
    }

    function hideAllModals() {
        [mainMenuModal, mpModal, gameOverModal, $('custom-setup-modal'), playerNamesModal,
            $('starting-position-modal'), $('allied-spoils-modal'), $('resource-trade-modal'),
            $('resource-trade-request-modal')]
            .forEach(modal => modal.classList.add('hidden'));
    }

    // ---------- Menu ----------
    function showMainMenu() {
        hideAllModals();
        mainMenuModal.classList.remove('hidden');
    }

    function showConnectView() {
        hideAllModals();
        connectView.classList.remove('hidden');
        lobbyView.classList.add('hidden');
        mpModal.classList.remove('hidden');
        setStatus('');
    }

    function showGameRoomCode() {
        $('game-room-code-value').innerText = m.code;
        $('game-room-code').classList.remove('hidden');
    }

    function showLobby() {
        hideAllModals();
        $('game-room-code').classList.add('hidden');
        connectView.classList.add('hidden');
        lobbyView.classList.remove('hidden');
        mpModal.classList.remove('hidden');
        renderLobby();
    }

    function renderLobby() {
        $('mp-room-code').innerText = m.code;
        const rosterEl = $('mp-roster');
        rosterEl.innerHTML = '';
        for (let i = 0; i < PLAYERS.length; i++) {
            const entry = m.roster[i];
            const row = document.createElement('div');
            row.className = 'mp-roster-row';
            row.style.borderColor = PLAYERS[i].color;
            const label = document.createElement('span');
            label.style.color = PLAYERS[i].color;
            label.innerText = `${ICONS[i]} P${i + 1} ${PLAYERS[i].colorName}`;
            const who = document.createElement('span');
            if (i >= m.count) {
                who.innerText = 'not in this match';
                row.style.opacity = '0.4';
            } else if (!entry) {
                who.innerText = 'waiting for player…';
            } else {
                who.innerText = entry.name + (i === 0 ? ' (host)' : entry.bot ? ' (bot)' : '') +
                    (entry.connected ? '' : ' — disconnected');
            }
            row.append(label, who);
            if (isHost() && !m.started && i > 0 && i < m.count && (!entry || entry.bot)) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-secondary';
                button.innerText = entry ? 'Remove bot' : 'Add bot';
                button.addEventListener('click', () => {
                    if (m.started || !isHost() || m.slots[i] && !m.slots[i].bot) return;
                    m.slots[i] = m.slots[i] ? null : {
                        name: `${PLAYERS[i].colorName} Bot`, bot: true, connected: true, conn: null
                    };
                    m.roster = rosterFromSlots();
                    renderLobby();
                    broadcastSync();
                });
                row.appendChild(button);
            }
            if (!m.started && i === m.myIndex && i < m.count && entry && !entry.bot) {
                const picker = document.createElement('div');
                picker.className = 'player-color-picker';
                picker.setAttribute('role', 'group');
                picker.setAttribute('aria-label', 'Choose your player color');
                PLAYER_COLORS.forEach((color, colorIndex) => {
                    const owner = PLAYERS.findIndex(player => player.color === color);
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'player-color-option';
                    button.style.backgroundColor = color;
                    button.title = `${PLAYER_COLOR_NAMES[colorIndex]} (${color})`;
                    button.setAttribute('aria-label', button.title);
                    button.setAttribute('aria-pressed', String(PLAYERS[i].color === color));
                    button.disabled = owner !== i && owner < m.count &&
                        Boolean(m.roster[owner] && !m.roster[owner].bot);
                    button.addEventListener('click', () => {
                        if (isHost()) changePlayerColor(i, color);
                        else if (!m.conn?.open) toast('Reconnect to the host before changing your color.');
                        else send(m.conn, { type: 'color', color });
                    });
                    picker.appendChild(button);
                });
                row.appendChild(picker);
            }
            rosterEl.appendChild(row);
        }
        $('mp-host-options').classList.toggle('hidden', !isHost());
        $('mp-guest-wait').classList.toggle('hidden', isHost());
        if (isHost()) {
            updateCapitalResourceOption('mp-');
            $('mp-count').value = String(m.count);
            const maxPlayers = getStartingPlayerLimit($('mp-setup-mode').value,
                Number($('mp-starting-province-count').value));
            Array.from($('mp-count').options || []).forEach(option => {
                option.disabled = Number(option.value) > maxPlayers;
            });
            $('mp-board-size').value = String(m.boardSize);
            $('mp-custom-options').classList.toggle('hidden', $('mp-setup-mode').value !== 'custom');
            $('mp-setup-status').innerText = m.setupBoard
                ? 'Custom placement ready. You can edit it before starting.'
                : 'Place pieces or load a saved setup before starting.';
            const ready = m.roster.slice(0, m.count).every(entry => entry && entry.connected);
            const seed = $('mp-map-seed').value.trim();
            const previewReady = seed && m.mapPreviewSignature === lobbyMapSignature(seed);
            const needsCustomSetup = $('mp-setup-mode').value === 'custom' && !m.setupBoard;
            $('btn-mp-start').disabled = m.count > maxPlayers || !ready || (!previewReady && !needsCustomSetup);
            if (needsCustomSetup) {
                $('btn-mp-generate-map').disabled = true;
                $('mp-map-preview-status').innerText = 'Configure custom placement before previewing its map.';
            } else {
                $('btn-mp-generate-map').disabled = false;
            }
        }
    }

    function changePlayerColor(index, color) {
        const previousColorNames = PLAYERS.map(player => player.colorName);
        const error = m.started ? 'Colors cannot be changed after the game starts.' :
            choosePlayerColor(index, color, m.roster, m.count);
        if (error) {
            if (index === m.myIndex) toast(error);
            else send(m.slots[index]?.conn, { type: 'notice', text: error });
            return;
        }
        m.slots.forEach((slot, other) => {
            if (slot?.bot && slot.name === `${previousColorNames[other]} Bot`) {
                slot.name = `${PLAYERS[other].colorName} Bot`;
                PLAYERS[other].name = slot.name;
            }
        });
        m.roster = rosterFromSlots();
        if (m.editingSetup) renderCustomSetupPlayers();
        renderLobby();
        broadcastSync();
    }

    function setupMatchesRoom(activePlayers) {
        return Array.isArray(activePlayers) && activePlayers.length === PLAYERS.length &&
            activePlayers.every((selected, index) => selected === (index < m.count));
    }

    function editCustomSetup() {
        if (!isHost() || m.started) return;
        const progression = lobbyProgression();
        if (progression === null) return;
        m.editingSetup = true;
        gameState.boardSize = m.boardSize;
        gameState.riversEnabled = $('mp-rivers').checked;
        gameState.seaEnabled = $('mp-sea-enabled')?.checked ?? true;
        gameState.seaShape = $('mp-sea-shape')?.value || 'island';
        gameState.mapShape = $('mp-map-shape')?.value || 'square';
        gameState.provinceDistribution = $('mp-province-distribution').value;
        gameState.provinceSizeVariety = $('mp-province-size-variety').value;
        gameState.progressionMode = progression;
        mpModal.classList.add('hidden');
        showCustomSetup(PLAYERS.map((_, i) => i < m.count),
            m.setupBoard ? cloneSetupBoard(m.setupBoard) : null, m.setupMap);
    }

    function confirmSetup() {
        if (!isHost() || m.started || !m.editingSetup) return;
        const setup = {
            activePlayers: gameState.activePlayers,
            boardSize: gameState.boardSize,
            board: gameState.customSetupBoard,
            sandbox: true,
            map: customMapPreview?.starting || null
        };
        if (!setupMatchesRoom(setup.activePlayers) || !isValidSavedSetup(setup)) {
            customSetupStatusEl.innerText = 'Invalid sandbox data or player selection does not match the room.';
            return;
        }
        m.setupBoard = cloneSetupBoard(setup.board);
        m.setupMap = setup.map ? cloneSetupBoard(setup.map) : null;
        if (customMapPreview) {
            m.mapSeed = customMapPreview.seed;
            $('mp-map-seed').value = m.mapSeed;
        }
        m.boardSize = setup.board.length;
        $('mp-province-distribution').value = gameState.provinceDistribution;
        $('mp-province-size-variety').value = gameState.provinceSizeVariety;
        if ($('mp-sea-enabled')) $('mp-sea-enabled').checked = gameState.seaEnabled === true;
        if ($('mp-map-shape')) $('mp-map-shape').value = gameState.mapShape || 'square';
        if ($('mp-sea-shape')) {
            $('mp-sea-shape').value = gameState.seaShape || 'island';
            $('mp-sea-shape').disabled = !gameState.seaEnabled;
        }
        updateProvinceSizeOption();
        m.mapPreviewSignature = null;
        $('mp-map-preview').innerHTML = '';
        $('mp-map-preview-status').innerText = 'Placement changed. Generate a new map preview before starting.';
        $('mp-board-size').value = String(m.boardSize);
        m.editingSetup = false;
        showLobby();
    }

    function cancelSetup() {
        if (!m.editingSetup) return;
        m.editingSetup = false;
        showLobby();
    }

    // ---------- Host ----------
    function createRoom() {
        m.name = cleanName($('mp-name').value, 'Host');
        m.role = 'host';
        $('btn-mp-create').disabled = true;
        setStatus('Creating room…');
        openHostPeer(0);
    }

    function openHostPeer(attempt) {
        m.code = randomCode();
        const peer = new PaxRelay(m.code);
        m.peer = peer;
        peer.on('privateMessage', onPrivateMessage);
        peer.on('open', () => {
            m.myIndex = 0;
            m.count = 2;
            randomizePlayerColors();
            m.slots = Array(PLAYERS.length).fill(null);
            m.slots[0] = { name: m.name, token: randomToken(), conn: null, connected: true };
            m.roster = rosterFromSlots();
            showLobby();
        });
        peer.on('connection', onHostConnection);
        peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
        peer.on('error', error => {
            if (error.type === 'unavailable-id' && attempt < 5) {
                peer.destroy();
                openHostPeer(attempt + 1);
                return;
            }
            if (!m.started && connectView.classList.contains('hidden') === false) {
                peer.destroy();
                $('btn-mp-create').disabled = false;
                m.role = null;
                setStatus(`Could not create room: ${error.message || error.type}`, true);
            } else {
                toast(`Network problem: ${error.type}`);
            }
        });
    }

    function rosterFromSlots() {
        return m.slots.map((slot, index) => slot && !slot.pending ? {
            name: slot.name, connected: slot.connected,
            bot: Boolean(slot.bot), userId: index === 0 ? m.peer.userId : slot.token || null
        } : null);
    }

    function onPrivateMessage(row) {
        if (row.game_id > m.gameId) return false;
        if (!m.started || row.game_id !== m.gameId) return true;
        const index = m.roster.findIndex(entry => entry && entry.userId === row.sender_id);
        if (row.original_recipient_id) {
            const recipient = m.roster.findIndex(entry => entry && entry.userId === row.original_recipient_id);
            if (index >= 0 && recipient >= 0 && index !== m.myIndex && recipient !== m.myIndex &&
                typeof row.body === 'string' && row.body.trim() && row.body.length <= 1000 &&
                typeof PrivateChat !== 'undefined') PrivateChat.receiveIntercept(index, recipient, row.body);
            return true;
        }
        if (index < 0 || index === m.myIndex || typeof row.body !== 'string' ||
            !row.body.trim() || row.body.length > 1000) return true;
        if (typeof PrivateChat !== 'undefined') PrivateChat.receive(index, row.body);
        return true;
    }

    async function sendPrivateMessage(index, body) {
        if (isMercenaryActionBlocked(m.myIndex + 1)) {
            throw new Error('Finish the mercenary auction or placement first.');
        }
        const target = m.roster[index];
        if (!m.started || !m.peer || m.peer.destroyed || !target || !target.userId ||
            index === m.myIndex || !target.connected ||
            (m.role === 'client' && (!m.conn || !m.conn.open))) {
            throw new Error('Player is not connected.');
        }
        await m.peer.rpc('pax_send_private', {
            p_code: m.code, p_connection_id: m.role === 'client' ? m.conn.id : null,
            p_recipient: target.userId, p_game: m.gameId, p_body: body
        });
    }

    function onHostConnection(conn) {
        conn.on('data', message => onHostMessage(conn, message));
        conn.on('close', () => onHostConnectionClosed(conn));
        conn.on('error', () => onHostConnectionClosed(conn));
    }

    function rejectConnection(conn, reason) {
        conn.send({ type: 'reject', reason }).then(() => conn.close());
    }

    function onHostMessage(conn, message) {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'join') {
            handleJoin(conn, message);
            return;
        }
        const index = conn._slot;
        if (index === undefined || !m.slots[index] || m.slots[index].conn !== conn) return;
        if (m.slots[index].pending) return;
        if (message.type === 'color') {
            changePlayerColor(index, message.color);
            return;
        }
        if (message.type === 'mercenary') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            handleMercenaryAction(index, message.action, message.companyId, message.auctionId, message.targetId, message.bidGold);
            return;
        }
        if (['draft', 'commit', 'unlock', 'diplomacy', 'resource-trade', 'armour', 'purchase', 'lucky-card'].includes(message.type) &&
            isMercenaryActionBlocked(index + 1)) {
            send(conn, { type: 'notice', text: 'Finish the mercenary auction or placement first.' });
            syncTo(index);
            return;
        }
        if (['draft', 'commit', 'unlock', 'diplomacy', 'resource-trade', 'armour', 'purchase', 'lucky-card'].includes(message.type) &&
            PlanningTimer.expired()) {
            expirePlanning();
            syncTo(index);
            return;
        }
        if (message.type === 'draft' || message.type === 'commit') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            if ((message.mercenaryPlanRevision || 0) !== (gameState.mercenaryPlanRevisions?.[index] || 0)) {
                send(conn, { type: 'notice', text: 'Your stack composition changed. Review your updated plans.' });
                syncTo(index);
                return;
            }
            if (message.type === 'draft' && (!(gameState.planningTimeSeconds > 0) && !message.paths ||
                gameState.committed[index])) return;
            const plan = sanitizePlan(index, message.plan);
            const paths = message.paths === undefined ? null :
                sanitizeMovementPaths(index + 1, message.paths, plan || []);
            if (!plan || message.paths !== undefined && !paths) {
                conn.send({ type: 'notice', text: 'Your plan was rejected by the host. Please re-plan.' });
                syncTo(index);
                return;
            }
            if (paths) gameState.movementPaths[index] = paths;
            if (plan.some(entry => entry.forceMarch)) spendForceMarchPlan(index + 1, plan);
            if (message.type === 'draft') {
                gameState.plans[index] = plan;
                syncPlanningIntelTarget(index);
            }
            else hostSetCommit(index, true, plan);
        } else if (message.type === 'unlock') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            hostSetCommit(index, false);
        } else if (message.type === 'diplomacy') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            handleDiplomacy(index, message.target, message.action);
        } else if (message.type === 'resource-trade') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            handleResourceTrade(index, message.target, message.action, message.terms, message.id);
        } else if (message.type === 'allied-spoils') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            if (!decideAlliedSpoils(index + 1, message.id, message.action, message.target)) {
                send(conn, { type: 'notice', text: 'Allied decision rejected: the decision or participants have changed.' });
            }
            renderAlliedSpoils();
            syncAlliedState();
        } else if (message.type === 'rename') {
            const name = cleanName(message.name, PLAYERS[index].colorName);
            m.slots[index].name = name;
            if (index === 0) m.name = name;
            m.roster = rosterFromSlots();
            PLAYERS[index].name = name;
            if (m.started) updatePlayerCards(); else renderLobby();
            broadcastSync();
        } else if (message.type === 'armour') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            handleArmourRequest(index, message.unitId);
        } else if (message.type === 'lucky-card') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            if (gameState.luckyCards[index].find(card => card.id === message.cardId)?.type === 'intercept') {
                activateIntercept(index, message.cardId, message.target);
                return;
            }
            const error = useLuckyCard(index + 1, message.cardId, message.target);
            if (error) {
                send(conn, { type: 'notice', text: error });
                syncTo(index);
                sendBattleTo(index);
                return;
            }
            if (isPlayerImmobilized(gameState.turnIndex + 1)) {
                mergePrompt.classList.add('hidden');
                pieceTooltip.classList.add('hidden');
            }
            updatePlayerCards();
            renderBoard();
            syncNow();
        } else if (message.type === 'battle-card') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            const error = useBattleLuckyCard(index + 1, message.cardId, message.battleId);
            if (error) {
                send(conn, { type: 'notice', text: error });
                syncTo(index);
                sendBattleTo(index);
                return;
            }
            updatePlayerCards();
            syncNow();
        } else if (message.type === 'battle-progress') {
            if (message.gameId !== m.gameId || message.round !== gameState.round ||
                m.slots[index]?.bot || gameState.eliminated[index] ||
                !gameState.activePlayers[index]) return;
            recordBattleProgress(index, message.stage, message.progressId);
        } else if (message.type === 'purchase') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            const accepted = message.action === 'province-food'
                ? typeof message.targetId === 'string' && /^(?:[0-9]|1[0-5])$/.test(message.targetId) &&
                    refillProvinceFood(index + 1, Number(message.targetId))
                : purchaseResourceAction(index + 1, message.action, message.targetId);
            if (!accepted) {
                send(conn, { type: 'notice', text: 'Purchase rejected. Check the turn, resources, and target requirements.' });
                syncTo(index);
                return;
            }
            updatePlayerCards();
            renderBoard();
            syncNow();
        } else if (message.type === 'capture-choice') {
            if (message.gameId !== m.gameId || message.round !== gameState.round) return;
            const accepted = decideCapture(index + 1, message.captureId, message.unitId, message.fate);
            if (!accepted) {
                send(conn, { type: 'notice', text: 'Prisoner action rejected. Check ownership, battle state, and queued plans.' });
            }
            renderCaptureChoices();
            renderBoard();
            syncNow();
        } else if (message.type === 'starting-province' || message.type === 'starting-confirm') {
            if (message.gameId !== m.gameId) return;
            handleStartingPosition(index, message.type === 'starting-confirm', message.province);
        }
    }

    function handleJoin(conn, message) {
        const token = conn.remoteUserId;
        const name = cleanName(message.name, 'Player');
        if (!token) return;
        let index = m.slots.findIndex(slot => slot && slot.token === token);
        if (index >= 0) {
            const previous = m.slots[index].conn;
            m.slots[index].conn = conn;
            m.slots[index].connected = true;
            if (!m.started) m.slots[index].name = name;
            if (previous && previous !== conn) previous.close();
        } else {
            if (m.started && gameState.phase === 'GAME_OVER') {
                return rejectConnection(conn, 'That game has already ended.');
            }
            if (m.started && !getRebelJoinProvinces().length) {
                return rejectConnection(conn, 'No rebel province is available for a new player.');
            }
            index = m.slots.findIndex((slot, i) => !slot && (m.started || i < m.count));
            if (index < 0) return rejectConnection(conn, 'This room is full.');
            m.slots[index] = { name, token, conn, connected: true, pending: m.started };
        }
        conn._slot = index;
        if (m.slots[index].pending) {
            send(conn, { type: 'waiting', text: 'Waiting for the next planning phase to join the game.' });
            return;
        }
        m.roster = rosterFromSlots();
        syncTo(index);
        sendLogTo(index);
        sendBattleTo(index);
        broadcastSync();
        if (!m.started) renderLobby(); else refreshControls();
        if (m.started) updatePlayerCards();
    }

    function onHostConnectionClosed(conn) {
        const index = conn._slot;
        if (index === undefined || !m.slots[index] || m.slots[index].conn !== conn) return;
        if (m.started) {
            m.slots[index].connected = false;
            m.slots[index].conn = null;
        } else {
            m.slots[index] = null;
        }

        m.roster = rosterFromSlots();
        broadcastSync();
        if (m.started) finishBattleProgressIfReady();
        if (m.started) updatePlayerCards(); else renderLobby();
    }

    function rejectWaitingPlayers(reason) {
        m.slots.forEach((slot, index) => {
            if (!slot?.pending) return;
            m.slots[index] = null;
            if (slot.conn) rejectConnection(slot.conn, reason);
        });
    }

    function admitWaitingPlayers() {
        if (typeof Tutorial !== 'undefined' && Tutorial.active) return;
        if (!isHost() || !m.started) return;
        m.slots.forEach((slot, index) => {
            if (!slot?.pending) return;
            const provinces = getRebelJoinProvinces();
            if (!provinces.length) {
                m.slots[index] = null;
                if (slot.conn) rejectConnection(slot.conn, 'No rebel province remains; you could not join.');
                return;
            }
            const province = provinces[Math.floor(Math.random() * provinces.length)];
            PLAYERS[index].name = slot.name;
            settleLatePlayer(index, province);
            slot.pending = false;
            m.count = Math.max(m.count, index + 1);
            sendLogTo(index);
        });
        m.roster = rosterFromSlots();
    }

    function sanitizePlan(index, plan) {
        if (!Array.isArray(plan) || plan.length > 64 || gameState.eliminated[index]) return null;
        if (!['PLANNING', 'COMMITTED'].includes(gameState.phase)) return null;
        const map = getTerritoryMap();
        const isSquare = square => isValidTerritoryReference(square, map);
        if (!plan.every(entry => entry && isSquare(entry.from) && isSquare(entry.to)) ||
            !validatePrisonerPlans(index + 1, plan)) return null;
        const result = [];
        const detachedIds = new Set();
        const forcedPieces = new Set();
        for (const entry of plan) {
            if (!entry || !isSquare(entry.from) || !isSquare(entry.to)) return null;
            if ((entry.from[0] !== entry.to[0] || entry.from[1] !== entry.to[1]) &&
                !isAdjacentSquare(entry.from, entry.to)) return null;
            const piece = getPieceByIdAt(...entry.from,
                entry.isUnmerge ? entry.sourcePieceId : entry.pieceId);
            if (!piece || piece.player !== index + 1) return null;
            if (entry.forceMarch !== undefined && entry.forceMarch !== true) return null;
            if (entry.forceMarch && (entry.isUnmerge || entry.siegeAssault ||
                entry.sallyOut || entry.siegeCancel || forcedPieces.has(piece.id))) return null;
            if (entry.prisonerAction) {
                if (entry.forceMarch) return null;
                result.push({
                    pieceId: piece.id, unitId: entry.unitId, prisonerAction: entry.prisonerAction,
                    from: [...entry.from], to: [...entry.from]
                });
                continue;
            }
            if (getPieceContents(piece).some(isRiverTransitioning)) return null;
            if (isPlayerImmobilized(index + 1) && !entry.siegeCancel) return null;
            const plannedContents = getPlannedPieceContents(piece, plan);
            const plannedPiece = { ...piece, contents: plannedContents };
            const forceMarchToken = entry.forceMarch && getForceMarchToken(index + 1, piece.id);
            const previouslyQueuedForceMarch = gameState.plans[index].some(move =>
                move.forceMarch && move.pieceId === piece.id);
            if (entry.forceMarch && (!isPawnRestTurn() || piece.type === 'r' ||
                !pieceHasRestingUnits(plannedPiece, []) || !forceMarchToken ||
                forceMarchToken.used && !previouslyQueuedForceMarch)) return null;
            const stationarySiegeAction = !entry.isUnmerge && (entry.sallyOut || entry.siegeCancel) &&
                entry.from[0] === entry.to[0] && entry.from[1] === entry.to[1];
            if (!stationarySiegeAction && !isPassableSquare(...entry.to)) return null;
            if (!stationarySiegeAction && !isTowerGateMove(entry.from, entry.to)) return null;
            const clean = { ...entry };
            if (entry.isUnmerge) {
                if (entry.sourcePieceId !== piece.id) return null;
                const ids = entry.unitIds || [entry.unitId];
                if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) return null;
                const units = ids.map(id => getPieceContents(piece).find(unit => unit.id === id));
                if (units.some(unit => !unit || unit.type === 'r' || !plannedContents.includes(unit) ||
                    !canMoveHeldUnit(unit, plan) || detachedIds.has(unit.id)) ||
                    getSiegeAtSquare(entry.from)) return null;
                units.forEach(unit => detachedIds.add(unit.id));
                clean.unitIds = units.map(unit => unit.id);
                clean.contents = units;
                clean.pieceType = getMergedPieceType(units);
                clean.pieceId = `${piece.id}::unmerge::${clean.unitIds.join('::')}`;
                if (entry.from[0] === entry.to[0] && entry.from[1] === entry.to[1]) return null;
                const destination = getPieceAt(...entry.to);
                if (destination && destination.player !== index + 1 && isTowerPiece(destination)) return null;
            } else {
                if (entry.pieceId !== piece.id) return null;
                const target = getVisiblePiece(...entry.to, index + 1);
                const paidSiegeStart = isPawnRestTurn() && piece.type !== 'r' &&
                    target && !arePlayersFriendly(target.player, index + 1) &&
                    isTowerPiece(target) &&
                    getCombatContents(plannedPiece).some(unit => getUnitType(unit) === 'p') &&
                    (getSiegeAtSquare(entry.to) ||
                        hasPlayerResources(index + 1, SIEGE_COST));
                if (entry.siegeAssault) {
                    const siege = getReadySiegeAssault(piece, entry.from, entry.to);
                    if (!siege || entry.siegeId !== siege.id) return null;
                } else if (entry.sallyOut) {
                    if (!isValidSallyOutPlan(piece, entry.from, entry.to, index + 1, entry.siegeId)) return null;
                } else if (!entry.siegeCancel && !canMoveWholePiece(plannedPiece, [], entry.forceMarch === true) &&
                    !paidSiegeStart) {
                    return null;
                }
                clean.pieceType = piece.type;
                clean.contents = plannedContents;
            }
            const target = getVisiblePiece(...entry.to, index + 1);
            if (!canUnitsTarget(clean.contents, target, index + 1)) return null;
            if (!canUnitsEnterSquare(clean.contents, entry.to, index + 1)) return null;
            if (clean.contents.every(isPrisoner) && (entry.siegeAssault || entry.sallyOut || entry.siegeCancel)) return null;
            if (entry.forceMarch) forcedPieces.add(piece.id);
            result.push(clean);
        }
        return result;
    }

    function handleArmourRequest(index, unitId) {
        if (!purchaseResourceAction(index + 1, 'armour', unitId)) return;
        updatePlayerCards();
        renderBoard();
        syncNow();
    }

    function startMatch() {
        if (!isHost() || m.started) return;
        if (m.count > getStartingPlayerLimit($('mp-setup-mode').value,
            Number($('mp-starting-province-count').value))) {
            setStatus('Change the starting settings to accommodate all players.', true);
            return;
        }
        const thresholds = readScoreThresholds('mp-');
        if (!thresholds) {
            setStatus('Enter valid whole-number victory and defeat scores before starting.', true);
            return;
        }
        const planningTime = PlanningTimer.readSettings('mp-');
        if (planningTime === null) {
            setStatus('Enter a valid planning timer duration before starting.', true);
            return;
        }
        const needed = m.roster.slice(0, m.count);
        if (!needed.every(entry => entry && entry.connected)) {
            setStatus('Wait until every selected player is connected before starting.', true);
            return;
        }
        const custom = $('mp-setup-mode').value === 'custom';
        if (custom && !m.setupBoard) {
            editCustomSetup();
            return;
        }
        const seed = $('mp-map-seed').value.trim();
        if (!seed || m.mapPreviewSignature !== lobbyMapSignature(seed)) {
            setStatus('Generate a map preview before starting.', true);
            return;
        }
        m.roster.forEach((entry, index) => {
            PLAYERS[index].name = entry ? cleanName(entry.name, PLAYERS[index].colorName) : PLAYERS[index].colorName;
        });
        const progression = lobbyProgression();
        if (progression === null) return;
        gameState.progressionMode = progression;
        gameState.riversEnabled = $('mp-rivers').checked;
        gameState.seaEnabled = $('mp-sea-enabled')?.checked ?? true;
        gameState.seaShape = $('mp-sea-shape')?.value || 'island';
        gameState.mapShape = $('mp-map-shape')?.value || 'square';
        gameState.fogSight = $('mp-fog-sight').value;
        gameState.provinceDistribution = $('mp-province-distribution').value;
        gameState.provinceSizeVariety = $('mp-province-size-variety').value;
        gameState.resourceMode = $('mp-resource-mode').value;
        gameState.resourceBalance = $('mp-resource-balance').value;
        gameState.resourceProductionInterval = Number($('mp-resource-production-interval').value || 1);
        gameState.resourceCapitals = gameState.resourceMode === '16' || $('mp-resource-capitals').checked;
        gameState.showResourcesToOthers = $('mp-show-resources-to-others').checked;
        gameState.startingArmy = $('mp-starting-army').value;
        gameState.startingProvinceCount = Number($('mp-starting-province-count').value);
        Object.assign(gameState, thresholds);
        gameState.planningTimeSeconds = planningTime;
        gameState.autoBattles = $('mp-auto-battles').checked;
        m.interceptPending = false;
        m.interceptUntilRound = 0;
        gameState.multiplayer = true;
        try {
            if (typeof PrivateChat !== 'undefined') PrivateChat.reset();
            gameState.committed = Array(PLAYERS.length).fill(false);
            startNewGame(PLAYERS.map((_, i) => i < m.count),
                custom ? m.setupBoard : null, m.boardSize, m.mapSeed, custom ? m.setupMap : null,
                $('mp-setup-mode').value, gameState.startingArmy);
            gameState.turnIndex = m.myIndex;
            m.gameId++;
            m.started = true;
            showGameRoomCode();
            hideAllModals();
            if (gameState.phase === 'STARTING_POSITION') chooseBotStartingProvinces();
            renderStartingPositionSelection();
            btnGameOverRestart.classList.remove('hidden');
            updatePlayerCards();
            renderBoard();
            hintTextEl.innerText = 'Plan your moves, then press Commit Plans. The round resolves when everyone has committed.';
            syncNow();
            checkAllCommitted();
        } catch (error) {
            m.started = false;
            gameState.multiplayer = false;
            console.error('Failed to start multiplayer match:', error);
            showLobby();
            setStatus(`Unable to start match: ${error.message || error}`, true);
        }
    }

    function chooseBotStartingProvinces() {
        for (let index = 0; index < m.count; index++) {
            if (!m.slots[index]?.bot || gameState.startingConfirmed[index]) continue;
            const error = chooseStartingProvince(index, pickBotStartingProvince(index));
            if (error) throw new Error(`Bot starting position: ${error}`);
            if (hasRequiredStartingProvinces(index)) {
                const confirmationError = confirmStartingProvince(index);
                if (confirmationError) throw new Error(`Bot starting position: ${confirmationError}`);
            }
        }
    }

    function getStartingSelectionRound() {
        const bots = gameState.activePlayers.flatMap((active, index) =>
            active && m.roster[index]?.bot ? [index] : []);
        if (!bots.length) return null;
        const number = getStartingProvinceChoices(bots[0]).length;
        const humans = gameState.activePlayers.flatMap((active, index) =>
            active && !m.roster[index]?.bot ? [index] : []);
        return {
            number,
            complete: number === gameState.startingProvinceCount &&
                humans.every(index => getStartingProvinceChoices(index).length === number)
        };
    }

    function handleStartingPosition(index, confirming, province) {
        if (!m.started || gameState.phase !== 'STARTING_POSITION') return;
        const round = getStartingSelectionRound();
        const choices = getStartingProvinceChoices(index);
        const lockedCount = round ? (round.complete ? round.number : round.number - 1) : 0;
        const removal = province === null ? choices.length - 1 : choices.indexOf(province);
        let error = '';
        if (round && confirming && !round.complete) {
            error = 'Wait until every player has chosen a province in each round.';
        } else if (round && !confirming && (round.complete ||
            (removal >= 0 && removal < lockedCount) ||
            (province !== null && removal < 0 && choices.length >= round.number &&
                gameState.startingProvinceCount > 1))) {
            error = 'Completed rounds are locked. Choose only one province per round.';
        } else {
            error = confirming ? confirmStartingProvince(index) : chooseStartingProvince(index, province);
        }
        if (error) {
            if (index === m.myIndex) $('starting-position-status').innerText = error;
            else send(m.slots[index]?.conn, { type: 'notice', text: error });
            syncTo(index);
            return;
        }
        if (round && !confirming && !round.complete && round.number < gameState.startingProvinceCount &&
            gameState.activePlayers.every((active, player) => !active || m.roster[player]?.bot ||
                getStartingProvinceChoices(player).length === round.number)) {
            chooseBotStartingProvinces();
        }
        if (allStartingProvincesConfirmed()) finishStartingPositionSelection();
        else renderStartingPositionSelection();
        syncNow();
    }

    function requestStartingProvince(province) {
        if (isHost()) handleStartingPosition(m.myIndex, false, province);
        else send(m.conn, { type: 'starting-province', gameId: m.gameId, province });
    }

    function requestStartingConfirmation() {
        if (isHost()) handleStartingPosition(m.myIndex, true);
        else send(m.conn, { type: 'starting-confirm', gameId: m.gameId });
    }

    function makeIntelPlan(record) {
        return {
            target: record.target,
            plan: (gameState.plans[record.target - 1] || []).map(move => ({
                pieceId: move.pieceId,
                pathId: move.pathId,
                from: move.from,
                to: move.to,
                player: record.target
            })),
            paths: (gameState.movementPaths[record.target - 1] || []).map(path => ({
                pieceId: path.pieceId,
                invalidFrom: path.invalidFrom,
                steps: path.steps.map(step => ({ from: step.from, to: step.to, round: step.round }))
            }))
        };
    }

    function refreshLocalIntelPlans() {
        gameState.intelPlans = (gameState.planningIntel[m.myIndex] || [])
            .filter(record => record.round === gameState.round &&
                !gameState.committed[record.target - 1] &&
                gameState.activePlayers[record.target - 1] &&
                !gameState.eliminated[record.target - 1])
            .map(makeIntelPlan);
    }

    function hostSetCommit(index, value, plan = null) {
        if (!m.started || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        if (isMercenaryActionBlocked(index + 1)) return;
        if (gameState.eliminated[index]) return;
        if (value) {
            gameState.plans[index] = plan;
            finalizeMovementPaths(index + 1);
            gameState.planningIntel.forEach((records, ownerIndex) => {
                const remaining = records.filter(record => record.target !== index + 1);
                if (remaining.length === records.length) return;
                gameState.planningIntel[ownerIndex] = remaining;
                if (ownerIndex === m.myIndex) {
                    refreshLocalIntelPlans();
                    renderBoard();
                }
                else syncTo(ownerIndex);
            });
        }
        gameState.committed[index] = value;
        if (index === m.myIndex) {
            gameState.phase = value ? 'COMMITTED' : 'PLANNING';
            clearTransientUi();
        }
        updatePlayerCards();
        renderBoard();
        if (value) checkAllCommitted();
    }

    function syncPlanningIntelTarget(targetIndex) {
        gameState.planningIntel.forEach((records, ownerIndex) => {
            if (!records.some(record => record.target === targetIndex + 1 &&
                record.round === gameState.round)) return;
            if (ownerIndex === m.myIndex) {
                refreshLocalIntelPlans();
                renderBoard();
            }
            else syncTo(ownerIndex);
        });
    }

    function expirePlanning() {
        if (!m.started || !PlanningTimer.expired() ||
            !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        if (isHost()) {
            advanceMercenaryAuction();
            if (gameState.mercenaryAuction) return;
            autoPlaceMercenaries();
        }
        clearTransientUi();
        if (!isHost()) {
            refreshControls();
            return;
        }
        if (!runBots(true)) return;
        gameState.eliminated.forEach((eliminated, index) => {
            if (!eliminated) {
                if (!gameState.committed[index]) finalizeMovementPaths(index + 1);
                gameState.committed[index] = true;
            }
        });
        gameState.phase = 'COMMITTED';
        getPendingAllianceRequests().forEach(pair => { pair.requestedBy = null; });
        gameState.resourceTrades = [];
        const text = 'Planning time expired. Plans committed; unanswered alliance and exchange requests declined.';
        logAction(text);
        toast(text);
        broadcastToClients({ type: 'notice', text });
        updatePlayerCards();
        renderBoard();
        syncNow();
        checkAllCommitted();
    }

    function checkAllCommitted() {
        if (!isHost() || !m.started || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        if (m.interceptPending) return;
        if (!m.runningBots) {
            if (!runBots(PlanningTimer.expired())) return;
            if (m.slots.some(slot => slot?.bot)) {
                updatePlayerCards();
                renderBoard();
                syncNow();
            }
        }
        if (m.interceptPending || gameState.mercenaryAuction ||
            gameState.mercenaryContracts?.some(contract => contract.pendingPlacement)) return;
        if (gameState.phase === 'RESOLVING') return;
        for (let i = 0; i < PLAYERS.length; i++) {
            if (!gameState.eliminated[i] && !gameState.committed[i]) return;
        }
        if (hasPendingPlayerRequests()) return;
        gameState.resourceTrades = gameState.resourceTrades.filter(trade => trade.to !== -1);
        resolveAllMoves().catch(error => {
            console.error(error);
            toast('Resolution error — see console.');
        });
    }

    function runBots(expired) {
        if (typeof Tutorial !== 'undefined' && Tutorial.active) return Tutorial.runBots();
        if (m.runningBots || !m.started || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return true;
        m.runningBots = true;
        try {
            const bots = m.slots.flatMap((slot, index) =>
                slot?.bot && !gameState.eliminated[index] ? [index] : []);
            if (!bots.length) return true;
            if (gameState.mercenaryAuction) {
                runBotAuction(bots);
                if (gameState.mercenaryAuction) return true;
            }
            for (const index of bots) {
                const contract = gameState.mercenaryContracts?.find(entry =>
                    entry.player === index + 1 && entry.pendingPlacement);
                if (contract) {
                    const targets = getMercenaryTargets(index + 1);
                    if (targets.length) {
                        const target = BotPlayers.mercenaryTarget(getBotObservation(index + 1),
                            targets.map(entry => entry.piece.id),
                            MERCENARY_COMPANIES.find(entry => entry.id === contract.companyId));
                        if (!target) throw new Error('Bot has no visible eligible mercenary placement.');
                        const error = placeMercenary(index + 1, contract.companyId, target);
                        if (error) throw new Error(`Bot mercenary placement: ${error}`);
                    } else reconcileMercenaryPlacements();
                }
            }
            if (!expired) for (const index of bots) {
                for (const pair of getPendingAllianceRequests(index)) {
                    const error = applyDiplomacyAction(index, pair.requestedBy,
                        BotPlayers.wantsAlliance(getBotObservation(index + 1), pair.requestedBy + 1)
                            ? 'accept' : 'decline');
                    if (error) throw new Error(`Bot alliance response: ${error}`);
                }
                for (const trade of [...getPendingResourceTrades(index)]) {
                    let error = applyResourceTradeAction(index, trade.from,
                        BotPlayers.acceptsTrade(getBotObservation(index + 1), trade)
                            ? 'accept' : 'decline', null, trade.id);
                    if (error) error = applyResourceTradeAction(index, trade.from, 'decline', null, trade.id);
                    if (error) throw new Error(`Bot exchange response: ${error}`);
                }
            }
            if (!expired) for (const index of bots) {
                if (gameState.committed[index] ||
                    m.botPrepared[index]?.gameId === m.gameId &&
                    m.botPrepared[index].round === gameState.round) continue;
                botUseCards(index + 1);
                botRefillProvinces(index + 1);
                botInitiateTrade(index + 1);
                botEconomy(index + 1);
                m.botPrepared[index] = { gameId: m.gameId, round: gameState.round };
            }
            for (const index of bots) {
                if (!gameState.committed[index]) botRefillProvinces(index + 1);
            }
            const humansReady = m.slots.every((slot, index) =>
                !slot || slot.bot || gameState.eliminated[index] || gameState.committed[index]);
            if (!expired && !humansReady) return true;
            for (const index of bots) {
                if (gameState.committed[index]) continue;
                if (!expired) {
                    botInitiateDiplomacy(index + 1);
                    if (getPendingResourceTrades().some(trade =>
                        trade.from === index && trade.to !== -1)) continue;
                    if (botStartMercenary(index + 1)) {
                        runBotAuction(bots);
                        refreshMercenaryAuction();
                        return true;
                    }
                }
                const view = getBotObservation(index + 1);
                const proposed = BotPlayers.plan(view);
                let plan = sanitizePlan(index, proposed);
                if (!plan) {
                    if (!Array.isArray(proposed)) throw new Error(`Bot ${index + 1} returned a non-array plan.`);
                    let accepted = [];
                    for (const order of proposed.slice(0, 64)) {
                        const next = [...accepted, order];
                        if (sanitizePlan(index, next)) accepted = next;
                    }
                    plan = sanitizePlan(index, accepted);
                    if (!plan) throw new Error(`Bot ${index + 1} could not recover its plan.`);
                    const message = `Bot ${index + 1} discarded ${proposed.length - accepted.length} invalid or conflicting orders.`;
                    console.warn(message, proposed);
                    logAction(message);
                    toast(message);
                }
                if (!gameState.botGoalAssignments) {
                    gameState.botGoalAssignments = Array.from({ length: PLAYERS.length }, () => []);
                }
                const movedOrders = plan.filter(order => !order.prisonerAction &&
                    (order.from[0] !== order.to[0] || order.from[1] !== order.to[1]));
                const movedUnitIds = new Set(movedOrders.flatMap(order =>
                    (order.contents || []).map(unit => unit.id)));
                const retainedAssignments = gameState.botGoalAssignments[index]
                    .filter(assignment => !movedUnitIds.has(assignment.unitId));
                const acceptedAssignments = (proposed.goalAssignments || []).filter(assignment =>
                    movedOrders.some(order =>
                        (order.pieceId === assignment.pieceId ||
                            order.sourcePieceId === assignment.pieceId) &&
                        order.from[0] === assignment.orderFrom[0] &&
                        order.from[1] === assignment.orderFrom[1] &&
                        order.to[0] === assignment.orderTo[0] &&
                        order.to[1] === assignment.orderTo[1] &&
                        (order.contents || []).some(unit => unit.id === assignment.unitId)))
                    .map(({ unitId, assignmentKey, continuityKey, square, lastSquare, completedSteps }) => ({
                        unitId, assignmentKey, continuityKey, square, lastSquare, completedSteps
                    }));
                gameState.botGoalAssignments[index] = [...retainedAssignments, ...acceptedAssignments];
                spendForceMarchPlan(index + 1, plan);
                gameState.plans[index] = plan;
                finalizeMovementPaths(index + 1);
                gameState.committed[index] = true;
            }
            return true;
        } catch (error) {
            console.error('Bot action failed:', error);
            toast(`Bot action failed: ${error.message}`);
            return false;
        } finally {
            m.runningBots = false;
        }
    }

    function botRefillProvinces(player) {
        const view = getBotObservation(player);
        const hungry = view.provinceFood.flatMap((food, province) =>
            view.provinceFoodOwners[province] === player && food <= 2 ? [province] : [])
            .sort((a, b) => view.provinceFood[a] - view.provinceFood[b]);
        for (const province of hungry) {
            let food = view.provinceFood[province];
            while (food <= 2 && canRefillProvinceFood(player, province)) {
                if (!refillProvinceFood(player, province)) {
                    throw new Error(`Bot could not refill province ${province + 1}.`);
                }
                food++;
            }
        }
    }

    function botEconomy(player) {
        botRefillProvinces(player);
        if (getPendingResourceTrades().some(trade =>
            trade.from === player - 1 && trade.to !== -1)) return;
        const view = getBotObservation(player);
        const updated = getBotObservation(player);
        const reserve = BotPlayers.planResourceReserve(updated);
        const own = updated.board.flat(2).filter(piece => piece.player === player);
        const castles = own.flatMap(piece => piece.contents.filter(unit => unit.type === 'r'));
        const builder = view.objectives.some(objective => objective.kind === 'builder');
        const purchases = [];
        if (builder) {
            if ((view.builderProgress?.castles.length || 0) < 3) {
                castles.filter(unit => !view.builderProgress?.castles.includes(unit.castleId || unit.id))
                    .forEach(unit => purchases.push(['castle', unit.id]));
            }
            if ((view.builderProgress?.resources.length || 0) < 3) {
                view.provinceResources.forEach((_, province) => {
                    if (view.provinceOwners[province] !== player) return;
                    getProvinceResources(view.provinceResources, province).forEach((resource, index) => {
                        const id = `${province}:${index}`;
                        if (!view.builderProgress?.resources.includes(id)) purchases.push(['resource', id]);
                    });
                });
            }
        }
        castles.forEach(unit => {
            purchases.push(['castle', unit.id], ['horse', `castle:${unit.id}`]);
            Object.keys(PAWN_PURCHASE_OPTIONS).forEach(action =>
                purchases.push([action, `castle:${unit.id}`]));
        });
        getLuckyUpgradeTargets(player).filter(target => target.action === 'armour')
            .forEach(target => purchases.push(['armour', target.unit.id]));
        view.provinceResources.forEach((_, province) => {
            if (view.provinceOwners[province] !== player) return;
            getProvinceResources(view.provinceResources, province).forEach((resource, index) => {
                if (!resource.productionUpgraded) purchases.push(['resource', `${province}:${index}`]);
            });
        });
        if (view.luckyCards.length < 3) {
            Object.keys(LUCKY_CARD_CATEGORIES).forEach(category => purchases.push(['lucky', category]));
        }
        purchases.sort((a, b) =>
            BotPlayers.purchasePriority(updated, b[0], b[1], getResourcePurchaseCost(b[0], b[1])) -
            BotPlayers.purchasePriority(updated, a[0], a[1], getResourcePurchaseCost(a[0], a[1])));
        for (const [action, target] of purchases) {
            if (BotPlayers.purchaseAllowed(updated, getResourcePurchaseCost(action, target),
                action, reserve, target) &&
                canPurchaseResourceAction(player, action, target)) {
                if (!purchaseResourceAction(player, action, target)) throw new Error('Bot purchase failed.');
                break;
            }
        }
    }

    function botStartMercenary(player) {
        const view = getBotObservation(player);
        const company = MERCENARY_COMPANIES.find(entry =>
            BotPlayers.mercenaryBidLimit(view, entry) >= 0 && canStartMercenaryPurchase(player, entry));
        if (!company) return false;
        const error = startMercenaryPurchase(player, company.id);
        if (error) throw new Error(`Bot mercenary purchase: ${error}`);
        return true;
    }

    function botInitiateDiplomacy(player) {
        const view = getBotObservation(player);
        const hostileKinds = ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit',
            'kill-royal', 'hold-prisoner', 'capture-castle', 'raid', 'raid-three', 'raid-count'];
        const hostileTargets = [
            ...(view.missions?.missions || []).filter(mission =>
                mission.status === 'active' && hostileKinds.includes(mission.kind) &&
                !BotPlayers.missionEventSatisfied(mission))
                .map(mission => mission.targetPlayer),
            ...PLAYERS.filter(other => other.id !== player &&
                BotPlayers.requiresHostility(view, other.id)).map(other => other.id),
            ...PLAYERS.filter(other => other.id !== player &&
                BotPlayers.keepEnemiesOutThreat(view, other.id)).map(other => other.id)
        ];
        const hostile = hostileTargets.find(targetPlayer =>
            targetPlayer && view.diplomacy.some(pair =>
                pair.status === 'allied' && pair.changedRound !== view.round &&
                pair.players.includes(player - 1) && pair.players.includes(targetPlayer - 1)) &&
            !(view.missions?.missions || []).some(other => other.status === 'active' &&
                ['avoid-player', 'no-attack-player'].includes(other.kind) &&
                other.targetPlayer === targetPlayer) &&
            !view.objectives.some(objective => objective.kind === 'pacifist' && !objective.attackedPlayer));
        if (hostile) {
            const error = applyDiplomacyAction(player - 1, hostile - 1, 'war');
            if (error) throw new Error(`Bot declaration of war: ${error}`);
            return;
        }
        const peaceful = view.objectives.some(objective => objective.kind === 'pacifist' &&
            !objective.attackedPlayer);
        const avoids = (view.missions?.missions || []).filter(mission =>
            mission.status === 'active' && ['avoid-player', 'no-attack-player'].includes(mission.kind));
        const captors = (view.missions?.missions || []).filter(mission =>
            mission.status === 'active' && mission.kind === 'free-prisoner');
        if (!peaceful && !avoids.length && !captors.length) return;
        const target = PLAYERS.find(other => other.id !== player &&
            view.activePlayers[other.id - 1] && !view.eliminated[other.id - 1] &&
            (peaceful || avoids.some(mission => mission.targetPlayer === other.id) ||
                captors.some(mission => mission.targetPlayer === other.id)) &&
            BotPlayers.wantsAlliance(view, other.id) &&
            view.diplomacy.some(pair => pair.players.includes(player - 1) &&
                pair.players.includes(other.id - 1) && pair.status === 'war' &&
                pair.requestedBy === null && pair.changedRound !== view.round));
        if (!target) return;
        let error = applyDiplomacyAction(player - 1, target.id - 1, 'request');
        if (error) throw new Error(`Bot alliance request: ${error}`);
        if (m.slots[target.id - 1]?.bot) {
            const otherView = getBotObservation(target.id);
            error = applyDiplomacyAction(target.id - 1, player - 1,
                BotPlayers.wantsAlliance(otherView, player) ? 'accept' : 'decline');
            if (error) throw new Error(`Bot alliance response: ${error}`);
        }
    }

    function botInitiateTrade(player) {
        const view = getBotObservation(player);
        const terms = BotPlayers.tradeProposal(view);
        if (!terms) return;
        const requested = Object.keys(terms.receive)[0];
        const targets = PLAYERS.filter(other => other.id !== player &&
            view.activePlayers[other.id - 1] && !view.eliminated[other.id - 1] &&
            (view.resources[other.id - 1] === null ||
                (view.resources[other.id - 1]?.[requested] || 0) >= terms.receive[requested]) &&
            !getPendingResourceTrades().some(trade =>
                [trade.from, trade.to].includes(player - 1) &&
                [trade.from, trade.to].includes(other.id - 1)));
        for (const target of targets) {
            const error = applyResourceTradeAction(player - 1, target.id - 1, 'propose', terms);
            if (error) {
                if (error === 'Exchange rejected: both players must still hold all resources they would give.' ||
                    error === 'Exchange rejected: a recipient needs a capital Castle, King, or Queen to store resources.') {
                    console.warn(`Bot exchange proposal to Player ${target.id} not made: ${error}`);
                    continue;
                }
                console.warn(`Bot exchange proposal not made: ${error}`);
                return;
            }
            if (m.slots[target.id - 1]?.bot) {
                const trade = getPendingResourceTrades(target.id - 1)
                    .find(entry => entry.from === player - 1);
                const otherView = getBotObservation(target.id);
                const response = applyResourceTradeAction(target.id - 1, player - 1,
                    BotPlayers.acceptsTrade(otherView, trade) ? 'accept' : 'decline', null, trade.id);
                if (response) throw new Error(`Bot exchange response: ${response}`);
            }
            return;
        }
    }

    function botUseCards(player) {
        const cards = getBotObservation(player).luckyCards;
        for (const card of cards) {
            const view = getBotObservation(player);
            const opponents = PLAYERS.filter(other => other.id !== player &&
                view.activePlayers[other.id - 1] && !view.eliminated[other.id - 1] &&
                !view.diplomacy.some(pair => pair.status === 'allied' &&
                    pair.players.includes(player - 1) && pair.players.includes(other.id - 1)));
            opponents.sort((a, b) => view.scores[b.id - 1] - view.scores[a.id - 1]);
            let target;
            let use = true;
            if (card.type === 'harvest') {
                use = view.provinceFood.some((food, province) =>
                    view.provinceFoodOwners[province] === player && food <= 3);
            } else if (card.type === 'bishop-invisibility') {
                target = BotPlayers.bishopVeilTarget(view);
                use = Boolean(target);
            } else if (card.type === 'watchtower') {
                target = BotPlayers.watchtowerTarget(view);
                use = Boolean(target);
            } else if (['blacksmith-gift', 'builders-tax-cut'].includes(card.type)) {
                const value = target => BotPlayers.purchasePriority(view, target.action, target.unit.id);
                const choice = getLuckyUpgradeTargets(player)
                    .filter(target => card.type === 'blacksmith-gift'
                        ? target.action === 'armour' : target.action === 'castle')
                    .sort((a, b) => value(b) - value(a))[0];
                use = Boolean(choice);
                if (choice) target = `${choice.action}:${choice.unit.id}`;
            } else if (card.type === 'rally-home') {
                target = BotPlayers.rallyHomeTarget(view);
                use = Boolean(target);
            } else if (card.type === 'prisoner-release') {
                use = getPrisonerReleaseTargets(player).length > 0;
            } else if (card.type === 'harass') {
                target = BotPlayers.harassTarget(view, opponents.map(other => other.id));
                use = Boolean(target);
            } else if (card.type === 'force-march') {
                target = BotPlayers.forceMarchTarget(view,
                    getForceMarchTargets(player).map(entry => entry.piece.id));
                use = Boolean(target);
            } else if (card.type === 'burglar') {
                target = BotPlayers.burglarTarget(view);
                use = Boolean(target && getResourceHolderForPlayer(player));
            } else if (card.type === 'immobilize') {
                target = BotPlayers.stopSignTarget(view, opponents.map(other => other.id));
                use = Boolean(target);
            } else if (card.type === 'steal') {
                target = BotPlayers.stealResourceTarget(view);
                use = Boolean(target && getResourceHolderForPlayer(player));
            } else if (card.type === 'sabotage') {
                target = BotPlayers.sabotageTarget(view);
                use = target !== null;
            } else if (card.type === 'rebel-pawn') {
                target = BotPlayers.rebelPawnTarget(view, opponents.map(other => other.id));
                use = Boolean(target);
            } else {
                use = false;
            }
            if (!use) continue;
            const error = useLuckyCard(player, card.id, target);
            if (error) console.warn(`Bot retained ${card.type}: ${error}`);
        }
    }

    function runBotAuction(bots) {
        let auction = gameState.mercenaryAuction;
        if (!auction) return;
        const company = MERCENARY_COMPANIES.find(entry => entry.id === auction.companyId);
        let acted;
        do {
            acted = false;
            for (const index of bots) {
                auction = gameState.mercenaryAuction;
                if (!auction) break;
                let action = null;
                if (auction.stage === 'invitation' && auction.responses[index] === 'pending') {
                    action = BotPlayers.mercenaryBidLimit(getBotObservation(index + 1), company) >= 0 &&
                        canEmployMercenary(index + 1, company) ? 'accept' : 'decline';
                } else if (auction.stage === 'bidding' && auction.responses[index] === 'accepted' &&
                    auction.leader !== index + 1) {
                    action = auction.nextBid <= BotPlayers.mercenaryBidLimit(getBotObservation(index + 1), company) &&
                        canEmployMercenary(index + 1, company, auction.nextBid)
                        ? 'bid' : 'leave';
                }
                if (!action) continue;
                const error = applyMercenaryAuctionAction(index + 1, auction.id, action, Date.now(),
                    action === 'bid' ? auction.nextBid : null);
                if (error) throw new Error(`Bot auction action: ${error}`);
                acted = true;
            }
        } while (acted && gameState.mercenaryAuction);
    }

    function forceSkipDisconnected() {
        if (!isHost() || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        if (gameState.mercenaryAuction) return;
        if (PlanningTimer.expired()) {
            expirePlanning();
            return;
        }
        for (let i = 0; i < PLAYERS.length; i++) {
            if (!gameState.eliminated[i] && !gameState.committed[i] && m.roster[i] && !m.roster[i].connected) {
                gameState.plans[i] = [];
                gameState.committed[i] = true;
            }
        }
        const declined = getPendingAllianceRequests().filter(pair =>
            pair.players.some(index => m.roster[index] && !m.roster[index].connected));
        declined.forEach(pair => { pair.requestedBy = null; });
        const declinedTrades = getPendingResourceTrades().filter(trade =>
            (trade.to === -1 ? [trade.from] : [trade.from, trade.to])
                .some(index => m.roster[index] && !m.roster[index].connected));
        gameState.resourceTrades = getPendingResourceTrades().filter(trade => !declinedTrades.includes(trade));
        if (declined.length || declinedTrades.length) {
            const text = 'Pending alliance and exchange requests involving skipped disconnected players were declined.';
            toast(text);
            broadcastToClients({ type: 'notice', text });
        }
        updatePlayerCards();
        renderBoard();
        syncNow();
        checkAllCommitted();
    }

    function handleDiplomacy(index, target, action) {
        if (!m.started) return;
        if (PlanningTimer.expired()) {
            expirePlanning();
            return;
        }
        const error = applyDiplomacyAction(index, target, action);
        if (error) {
            if (index === m.myIndex) toast(error);
            else send(m.slots[index]?.conn, { type: 'notice', text: error });
        }
        updatePlayerCards();
        renderBoard();
        syncNow();
        if (!error) checkAllCommitted();
    }

    async function requestDiplomacy(target, action) {
        if (PlanningTimer.expired()) {
            expirePlanning();
            return;
        }
        if (isHost()) {
            handleDiplomacy(m.myIndex, target, action);
            return;
        }
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the host. Diplomacy action was not sent.');
            return;
        }
        try {
            await m.conn.send({ type: 'diplomacy', target, action, gameId: m.gameId, round: gameState.round });
        } catch (error) {
            console.error('Could not send diplomacy action:', error);
            toast(`Could not send diplomacy action: ${error.message}`);
        }
    }

    function handleResourceTrade(index, target, action, terms, id) {
        if (!m.started) return false;
        if (PlanningTimer.expired()) {
            expirePlanning();
            return false;
        }
        const error = applyResourceTradeAction(index, target, action, terms, id);
        if (error) {
            if (index === m.myIndex) {
                toast(error);
                $('resource-trade-error').innerText = error;
            } else send(m.slots[index]?.conn, { type: 'notice', text: error });
        }
        updatePlayerCards();
        renderBoard();
        syncNow();
        if (!error) checkAllCommitted();
        return !error;
    }

    async function requestResourceTrade(target, action, terms = null, id = null) {
        if (PlanningTimer.expired()) {
            expirePlanning();
            return false;
        }
        if (isHost()) return handleResourceTrade(m.myIndex, target, action, terms, id);
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the host. Exchange action was not sent.');
            return false;
        }
        try {
            await m.conn.send({ type: 'resource-trade', target, action, terms, id,
                gameId: m.gameId, round: gameState.round });
            return true;
        } catch (error) {
            console.error('Could not send exchange action:', error);
            toast(`Could not send exchange action: ${error.message}`);
            return false;
        }
    }

    function beginNextRound() {
        gameState.committed = Array(PLAYERS.length).fill(false);
        gameState.turnIndex = m.myIndex;
        gameState.lockedPieceIds = new Set();
        gameState.phase = gameState.eliminated[m.myIndex] ? 'COMMITTED' : 'PLANNING';
        admitWaitingPlayers();
        for (let index = 0; index < PLAYERS.length; index++) refreshMovementPaths(index + 1);
        PlanningTimer.start();
        clearTransientUi();
        hintTextEl.innerText = 'New round! Plan your moves, then press Commit Plans.';
        updatePlayerCards();
        renderBoard();
        syncNow();
        checkAllCommitted();
    }

    function onGameOver() {
        if (isHost()) rejectWaitingPlayers('The game ended before you could join.');
        btnGameOverRestart.classList.toggle('hidden', !isHost());
        if (isHost()) btnGameOverRestart.innerText = 'Back to Lobby';
        updatePlayerCards();
        syncNow();
    }

    function returnToLobby() {
        rejectWaitingPlayers('The host returned to the lobby before you could join.');
        PlanningTimer.stop();
        clearTimeout(m.mercenaryTimer);
        m.mercenaryTimer = null;
        gameState.mercenaryAuction = null;
        gameState.mercenaryContracts = [];
        m.started = false;
        gameState.multiplayer = false;
        renderMercenaryPanel();
        if (typeof PrivateChat !== 'undefined') PrivateChat.reset();
        $('btn-edit-names').classList.add('hidden');
        gameState.committed = Array(PLAYERS.length).fill(false);
        m.roster = rosterFromSlots();
        hideAllModals();
        showLobby();
        broadcastSync();
    }

    // ---------- Snapshots & broadcasting ----------
    function buildSync(index, noRender = false) {
        const message = {
            type: 'sync',
            code: m.code,
            started: m.started,
            count: m.count,
            gameId: m.gameId,
            you: index,
            roster: m.roster,
            colors: PLAYERS.map(player => player.color),
            committed: gameState.committed,
            noRender,
            hostNow: Date.now(),
            game: null,
            myPlan: null,
            myPaths: []
        };
        if (m.started) {
            message.game = {
                board: cloneBoardWithoutResourceStores(),
                seaBoard: gameState.seaEnabled
                    ? cloneBoardWithoutResourceStores([gameState.seaBoard || []])[0] : [],
                seaEnabled: gameState.seaEnabled === true,
                seaShape: gameState.seaShape || 'island',
                mapShape: gameState.mapShape || 'square',
                riversEnabled: gameState.riversEnabled,
                biomes: gameState.biomes,
                hillHeld: gameState.hillHeld,
                eliminated: gameState.eliminated,
                activePlayers: gameState.activePlayers,
                capitalTowerIds: gameState.capitalTowerIds,
                horde: gameState.horde,
                round: gameState.round,
                phase: gameState.phase === 'COMMITTED' ? 'PLANNING' : gameState.phase,
                startingPosition: gameState.startingPosition,
                startingArmy: gameState.startingArmy,
                startingProvinces: gameState.startingProvinces,
                startingProvinceCount: gameState.startingProvinceCount,
                startingProvinceExtras: gameState.startingProvinceExtras,
                startingConfirmed: gameState.startingConfirmed,
                diplomacy: gameState.diplomacy,
                resourceTrades: getPendingResourceTrades()
                    .filter(trade => trade.to !== -1 || trade.from === index || trade.recipients.includes(index))
                    .map(trade =>
                    trade.from === index || trade.to === index || trade.to === -1 ? trade :
                        { id: trade.id, from: trade.from, to: trade.to }),
                sieges: gameState.sieges,
                retreating: (gameState.retreating || Array.from({ length: PLAYERS.length }, () => [])).map(entries => entries.map(entry => ({
                    ...entry, contents: entry.contents.map(stripResourceStore)
                }))),
                deadPieces: gameState.deadPieces.map(units => units.map(stripResourceStore)),
                executionCounts: gameState.executionCounts,
                nextUnitSequence: gameState.nextUnitSequence,
                progressionMode: gameState.progressionMode,
                boardSize: gameState.boardSize,
                fogSight: gameState.fogSight,
                mapSeed: gameState.mapSeed,
                provinceDistribution: gameState.provinceDistribution,
                provinceSizeVariety: gameState.provinceSizeVariety,
                resourceMode: gameState.resourceMode,
                resourceBalance: gameState.resourceBalance,
                resourceCapitals: gameState.resourceCapitals,
                showResourcesToOthers: gameState.showResourcesToOthers,
                resourceProductionInterval: gameState.resourceProductionInterval,
                planningTimeSeconds: gameState.planningTimeSeconds,
                autoBattles: gameState.autoBattles,
                planningDeadline: gameState.planningDeadline,
                mercenaryAuction: gameState.mercenaryAuction,
                mercenaryContracts: gameState.mercenaryContracts,
                mercenaryPlanRevisions: gameState.mercenaryPlanRevisions,
                provinceResources: gameState.provinceResources,
                provinceRecruitmentUsed: gameState.provinceRecruitmentUsed || Array(16).fill(false),
                provinceFood: gameState.provinceFood,
                provinceFoodOwners: gameState.provinceFoodOwners,
                lastProvinceFoodRound: gameState.lastProvinceFoodRound,
                resources: gameState.resources.map((resources, i) =>
                    gameState.showResourcesToOthers || i === index ? resources : null),
                luckyCards: gameState.luckyCards.map((cards, i) => i === index ? cards : []),
                watchtowers: (gameState.watchtowers || []).filter(watchtower =>
                    arePlayersFriendly(watchtower.player, index + 1)),
                objectiveIntel: (gameState.objectiveIntel || Array.from({ length: PLAYERS.length }, () => []))
                    .map((reports, i) => i === index ? reports : []),
                immobilizedUntilRound: gameState.immobilizedUntilRound,
                forceMarch: gameState.forceMarch.map((tokens, i) => i === index ? tokens : []),
                lastResourceProductionRound: gameState.lastResourceProductionRound,
                objectives: gameState.objectives.map((objectives, i) => i === index ? objectives : []),
                builderProgress: gameState.builderProgress,
                missionBatches: (gameState.missionBatches || Array(PLAYERS.length).fill(null))
                    .map((batch, i) => i === index ? batch : null),
                missionPoints: (gameState.missionPoints || Array(PLAYERS.length).fill(0))
                    .map((points, i) => i === index ? points : null),
                scores: gameState.scores,
                victoryPoints: gameState.victoryPoints,
                defeatPoints: gameState.defeatPoints,
                pendingCapture: gameState.pendingCapture ? {
                    ...gameState.pendingCapture,
                    contents: gameState.pendingCapture.contents.map(stripResourceStore)
                } : null,
                pendingSpoils: gameState.pendingSpoils,
                gameOver: gameState.phase === 'GAME_OVER' ? {
                    title: $('gameover-title').innerText,
                    desc: $('gameover-desc').innerText
                } : null
            };
            message.intelPlans = (gameState.planningIntel?.[index] || [])
                .filter(record => record.round === gameState.round &&
                    !gameState.committed[record.target - 1] &&
                    gameState.activePlayers[record.target - 1] &&
                    !gameState.eliminated[record.target - 1])
                .map(makeIntelPlan);
            message.myPaths = gameState.movementPaths[index];
            if (gameState.committed[index] || gameState.planningTimeSeconds > 0 ||
                message.myPaths.length || gameState.mercenaryPlanRevisions?.[index] ||
                gameState.mercenaryContracts?.some(contract => contract.player === index + 1 && contract.pendingPlacement)) {
                message.myPlan = gameState.plans[index];
            }
        }
        return message;
    }

    function send(conn, message) {
        if (conn && conn.open) conn.send(message);
    }

    function syncTo(index, noRender = false) {
        const slot = m.slots[index];
        if (slot && slot.conn) send(slot.conn, buildSync(index, noRender));
    }

    function broadcastSync(noRender = false) {
        m.slots.forEach((slot, index) => { if (slot && !slot.pending && slot.conn) syncTo(index, noRender); });
    }

    function syncNow() {
        clearTimeout(m.syncTimer);
        m.syncTimer = null;
        broadcastSync();
    }

    function onBoardRendered() {
        if (typeof Tutorial !== 'undefined' && Tutorial.active) Tutorial.scheduleUpdate();
        if (m.role === 'client' && m.started &&
            gameState.phase === 'PLANNING' && !PlanningTimer.expired() &&
            !isMercenaryActionBlocked(m.myIndex + 1) &&
            !gameState.committed[m.myIndex] && m.pendingCommit === null && m.conn?.open) {
            const plan = gameState.plans[m.myIndex];
            const paths = gameState.movementPaths[m.myIndex];
            const signature = JSON.stringify([m.gameId, gameState.round, plan, paths]);
            if (signature !== m.draftSignature) {
                m.draftSignature = signature;
                m.conn.send({ type: 'draft', plan, paths, gameId: m.gameId, round: gameState.round,
                    mercenaryPlanRevision: gameState.mercenaryPlanRevisions?.[m.myIndex] || 0 })
                    .then(sent => { if (!sent) m.draftSignature = null; })
                    .catch(error => {
                        m.draftSignature = null;
                        console.error('Could not send planning draft:', error);
                        toast(`Could not send planning draft: ${error.message}`);
                    });
            }
        }
        if (!isHost() || !m.started || m.syncTimer) return;
        m.syncTimer = setTimeout(syncNow, SYNC_DELAY_MS);
    }

    function broadcastToClients(message) {
        m.slots.forEach(slot => { if (slot && !slot.pending && slot.conn) send(slot.conn, message); });
    }

    function broadcastResolutionStart(moves) {
        clearTimeout(m.syncTimer);
        m.syncTimer = null;
        broadcastSync(true);
        broadcastToClients({ type: 'anim', moves: moves.map(move => {
            const { visibleTargetIds, ...publicMove } = move;
            return stripResourceStoresFromPlan(publicMove);
        }) });
    }

    function currentBattleProgressStage() {
        if (clashOverlay.classList.contains('hidden')) return null;
        if (!btnStartBattle.classList.contains('hidden')) return 'start';
        if (!btnProceedBattle.classList.contains('hidden')) return 'proceed';
        return null;
    }

    function battleProgressId() {
        return (typeof activeBattleProgressId === 'string' && activeBattleProgressId) ||
            gameState.pendingBattle?.id || gameState.pendingCapture?.id || null;
    }

    function battleProgressPlayers() {
        return m.slots.flatMap((slot, index) =>
            slot && !slot.bot && gameState.activePlayers[index] && !gameState.eliminated[index] &&
                (index === 0 || slot.conn?.open) ? [index] : []);
    }

    function battleProgressSnapshot(stage, progressId) {
        const key = `${m.gameId}:${gameState.round}:${progressId}:${stage}`;
        if (!m.battleProgress || m.battleProgress.key !== key) {
            m.battleProgress = { key, stage, progressId, ready: [], action: null };
        }
        return m.battleProgress;
    }

    function finishBattleProgressIfReady() {
        const progress = m.battleProgress;
        if (!progress?.action || progress.stage !== currentBattleProgressStage() ||
            progress.progressId !== battleProgressId()) return;
        const players = battleProgressPlayers();
        if (!players.length || !players.every(player => progress.ready.includes(player))) return;
        const start = progress.action;
        m.battleProgress = null;
        start();
    }

    function recordBattleProgress(index, stage, progressId, action = null) {
        if (!isHost() || !gameState.multiplayer ||
            !['start', 'proceed'].includes(stage) ||
            stage !== currentBattleProgressStage() || progressId !== battleProgressId() ||
            stage === 'proceed' && gameState.pendingCapture) return;
        const players = battleProgressPlayers();
        if (!players.includes(index)) return;
        const progress = battleProgressSnapshot(stage, progressId);
        if (action) progress.action = action;
        if (!progress.ready.includes(index)) progress.ready.push(index);
        const button = stage === 'start' ? btnStartBattle : btnProceedBattle;
        const playersReady = battleProgressPlayers();
        button.innerText = stage === 'start'
            ? `▶ Start (${progress.ready.length}/${playersReady.length})`
            : `Proceed → (${progress.ready.length}/${playersReady.length})`;
        button.disabled = progress.ready.includes(m.myIndex);
        broadcastToClients(battleMessage());
        finishBattleProgressIfReady();
    }

    function requestBattleProgress(stage, progressId, action = null) {
        if (isHost()) {
            recordBattleProgress(m.myIndex, stage, progressId, action);
            return;
        }
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the room. Battle progress was not sent.');
            return;
        }
        m.conn.send({
            type: 'battle-progress', stage, progressId, gameId: m.gameId, round: gameState.round
        }).catch(error => toast(`Could not send battle progress: ${error.message}`));
    }

    function battleMessage() {
        const progressStage = currentBattleProgressStage();
        const progressId = battleProgressId();
        const progress = progressStage && progressId
            ? battleProgressSnapshot(progressStage, progressId) : null;
        const requiredPlayers = progress ? battleProgressPlayers() : [];
        return {
            type: 'battle',
            visible: !clashOverlay.classList.contains('hidden'),
            field: $('battle-field-container')?.innerHTML || '',
            result: clashResult.innerText,
            countdown: $('battle-countdown').innerText,
            color: clashResult.style.color,
            rolls: battleRollsEl.innerHTML,
            target: battleTargetSquare,
            battleId: gameState.pendingBattle?.started ? null : gameState.pendingBattle?.id || null,
            progressId,
            progressStage,
            readyPlayers: progress?.ready || [],
            requiredPlayers,
            startVisible: !btnStartBattle.classList.contains('hidden'),
            proceedVisible: !btnProceedBattle.classList.contains('hidden'),
            cardOptions: gameState.pendingBattle?.started ? [] :
                getBattleLuckyCardOptions(gameState.pendingBattle?.group),
            pendingCapture: gameState.pendingCapture ? {
                ...gameState.pendingCapture,
                contents: gameState.pendingCapture.contents.map(stripResourceStore)
            } : null
        };
    }

    function sendBattleTo(index) {
        const slot = m.slots[index];
        if (slot && slot.conn && m.started) send(slot.conn, battleMessage());
    }

    function sendLogTo(index) {
        const slot = m.slots[index];
        if (slot && slot.conn && m.started) send(slot.conn, { type: 'log', html: battleLogEl.innerHTML });
    }

    function initializeHostObservers() {
        new MutationObserver(() => {
            if (!isHost() || !m.started || m.battleTimer) return;
            m.battleTimer = setTimeout(() => {
                m.battleTimer = null;
                broadcastToClients(battleMessage());
            }, SYNC_DELAY_MS);
        }).observe(clashOverlay, { attributes: true, childList: true, subtree: true, characterData: true });

        new MutationObserver(() => {
            if (!isHost() || !m.started || m.logTimer) return;
            m.logTimer = setTimeout(() => {
                m.logTimer = null;
                broadcastToClients({ type: 'log', html: battleLogEl.innerHTML });
            }, SYNC_DELAY_MS);
        }).observe(battleLogEl, { childList: true });
    }

    // ---------- Client ----------
    function joinRoom() {
        const code = $('mp-code').value.trim().toUpperCase();
        if (code.length !== 5) {
            setStatus('Enter the 5-character room code.', true);
            return;
        }
        m.name = cleanName($('mp-name').value, 'Player');
        m.role = 'client';
        m.code = code;
        m.joined = false;
        $('btn-mp-join').disabled = true;
        connectToHost();
    }

    function connectToHost() {
        clearTimeout(m.retryTimer);
        m.retryTimer = null;
        const previousPeer = m.peer;
        m.peer = null;
        m.conn = null;
        if (previousPeer && !previousPeer.destroyed) previousPeer.destroy();
        setStatus('Connecting…');
        const peer = new PaxRelay();
        m.peer = peer;
        peer.on('privateMessage', onPrivateMessage);
        peer.on('open', () => {
            if (m.peer !== peer || m.role !== 'client') return;
            const conn = peer.connect(m.code);
            m.conn = conn;
            conn.on('open', () => {
                if (m.peer === peer && m.conn === conn) conn.send({ type: 'join', name: m.name });
            });
            conn.on('data', message => {
                if (m.peer === peer && m.conn === conn) onClientMessage(message);
            });
            conn.on('close', () => onClientConnectionLost(undefined, peer, conn));
            conn.on('error', reason => onClientConnectionLost(reason, peer, conn));
        });
        peer.on('error', error => {
            if (m.peer !== peer) return;
            if (error.type === 'peer-unavailable') {
                onClientConnectionLost('Room not found or host offline.', peer);
            } else {
                onClientConnectionLost(error.message || `Network problem (${error.type}).`, peer);
            }
        });
    }

    function onClientConnectionLost(reason, peer = m.peer, conn = m.conn) {
        if (m.role !== 'client') return;
        if (peer && m.peer !== peer) return;
        if (conn && m.conn !== conn) return;
        clearPendingCommit();
        m.draftSignature = null;
        clearTimeout(m.retryTimer);
        m.retryTimer = null;
        m.conn = null;
        if (!m.joined) {
            const failedPeer = m.peer;
            m.peer = null;
            m.role = null;
            if (failedPeer) failedPeer.destroy();
            $('btn-mp-join').disabled = false;
            setStatus(typeof reason === 'string' ? reason : 'Could not connect to the room.', true);
            return;
        }
        toast('Connection to host lost — reconnecting…');
        m.retryTimer = setTimeout(connectToHost, 3000);
    }

    function onClientMessage(message) {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'reject') {
            clearTimeout(m.retryTimer);
            m.retryTimer = null;
            m.joined = false;
            m.role = null;
            $('btn-mp-join').disabled = false;
            setStatus(message.reason, true);
        } else if (message.type === 'waiting') {
            m.joined = true;
            setStatus(message.text);
        } else if (message.type === 'sync') {
            clearTimeout(m.retryTimer);
            m.retryTimer = null;
            m.joined = true;
            applySync(message);
        } else if (message.type === 'log') {
            battleLogEl.innerHTML = message.html;
        } else if (message.type === 'battle') {
            applyBattle(message);
        } else if (message.type === 'anim') {
            animatePlannedMovements(message.moves);
        } else if (message.type === 'notice') {
            clearPendingCommit();
            toast(message.text);
        }
    }

    function isValidSeaSnapshot(game, message = {}) {
        if (!game || game.seaEnabled !== undefined && typeof game.seaEnabled !== 'boolean' ||
            game.seaShape !== undefined && !['island', 'peninsula'].includes(game.seaShape) ||
            game.mapShape !== undefined && !['square', 'irregular-mainland'].includes(game.mapShape) ||
            !Number.isInteger(game.boardSize) || game.boardSize < 4 || game.boardSize > 36 ||
            !['legacy', 'realistic'].includes(game.provinceDistribution || 'legacy') ||
            !['same', 'small', 'medium', 'large'].includes(game.provinceSizeVariety || 'same')) return false;
        let map;
        try {
            map = getTerritoryMap(game.boardSize, game.mapSeed || '',
                game.provinceDistribution || 'legacy', game.provinceSizeVariety || 'same',
                game.seaEnabled === true, game.seaShape || 'island', game.mapShape || 'square');
        } catch (error) {
            if (!(error instanceof ProvinceGenerationError)) throw error;
            return false;
        }
        if (!game.seaEnabled && game.seaBoard !== undefined &&
            (!Array.isArray(game.seaBoard) || game.seaBoard.length)) return false;
        const validSeaPiece = piece => piece && typeof piece === 'object' &&
            Number.isInteger(piece.player) && (piece.player === REBEL_PLAYER_ID ||
                piece.player >= 1 && piece.player <= PLAYERS.length) &&
            typeof piece.id === 'string' && Array.isArray(piece.contents) &&
            piece.contents.every(unit => unit && typeof unit === 'object' && unit.type !== 'r' &&
                (!unit.riverTransit?.destination || isValidTerritoryReference(unit.riverTransit.destination, map)));
        if (game.seaEnabled && (!Array.isArray(game.seaBoard) ||
            game.seaBoard.length !== map.cells.length - game.boardSize * game.boardSize ||
            !game.seaBoard.every(square => square === null || typeof square === 'object' &&
                getSquarePieces(square).every(validSeaPiece)))) return false;
        if (game.mapShape === 'irregular-mainland') {
            if (!Array.isArray(game.board) || game.board.length !== game.boardSize ||
                !Array.isArray(game.biomes) || game.biomes.length !== game.boardSize ||
                game.board.some((row, r) => !Array.isArray(row) || row.length !== game.boardSize ||
                    !Array.isArray(game.biomes[r]) || game.biomes[r].length !== game.boardSize ||
                    row.some((square, c) => {
                        const sea = map.provinceCells[r * game.boardSize + c] < 0;
                        return sea !== (game.biomes[r][c] === 'sea') ||
                            sea && square !== null && (typeof square !== 'object' ||
                                !getSquarePieces(square).every(validSeaPiece));
                    }))) return false;
            if (!isValidCustomMap({ biomes: game.biomes, provinceResources: game.provinceResources,
                mapSeed: game.mapSeed, provinceDistribution: game.provinceDistribution,
                provinceSizeVariety: game.provinceSizeVariety, mapShape: game.mapShape,
                seaEnabled: game.seaEnabled, seaShape: game.seaShape }, game.boardSize, map)) return false;
        }
        const validStep = entry => entry && isValidTerritoryReference(entry.from, map) &&
            isValidTerritoryReference(entry.to, map) &&
            (entry.from[0] === entry.to[0] && entry.from[1] === entry.to[1] ||
                getTerritoryNeighbors(...entry.from, map)
                    .some(to => to[0] === entry.to[0] && to[1] === entry.to[1]));
        if (message.myPlan != null && (!Array.isArray(message.myPlan) ||
            !message.myPlan.every(validStep))) return false;
        if (message.myPaths != null && (!Array.isArray(message.myPaths) ||
            !message.myPaths.every(path => path && Array.isArray(path.steps) &&
                path.steps.every(validStep)))) return false;
        return true;
    }

    function applySync(message) {
        if (message.started && !isValidSeaSnapshot(message.game, message)) {
            setStatus('Received invalid sea map data.', true);
            return;
        }
        if (m.pendingCommit !== null && message.committed &&
            message.committed[message.you] === m.pendingCommit) clearPendingCommit();
        m.code = message.code;
        m.roster = message.roster;
        m.count = message.count;
        m.myIndex = message.you;
        applyPlayerColors(message.colors);
        PLAYERS.forEach((player, index) => {
            const entry = m.roster[index];
            player.name = entry ? cleanName(entry.name, player.colorName) : player.colorName;
        });
        if (!message.started) {
            PlanningTimer.stop();
            gameState.mercenaryAuction = null;
            gameState.mercenaryContracts = [];
            const wasStarted = m.started;
            m.started = false;
            gameState.multiplayer = false;
            renderMercenaryPanel();
            if (wasStarted && typeof PrivateChat !== 'undefined') PrivateChat.reset();
            $('btn-edit-names').classList.add('hidden');
            if (wasStarted) {
                clashOverlay.classList.add('hidden');
                clearBattleTarget();
            }
            showLobby();
            return;
        }

        const game = message.game;
        const mercenaryPlansChanged = (game.mercenaryPlanRevisions?.[message.you] || 0) !==
            (gameState.mercenaryPlanRevisions?.[message.you] || 0);
        const isNewGame = !m.started || message.gameId !== m.gameId;
        const isNewRound = isNewGame || game.round !== gameState.round;
        m.started = true;
        showGameRoomCode();
        $('btn-edit-names').classList.remove('hidden');
        m.gameId = message.gameId;
        if (isNewGame) {
            hideAllModals();
            btnGameOverRestart.classList.add('hidden');
            gameState.playerHighlight = null;
        }
        gameState.multiplayer = true;
        if (isNewGame && typeof PrivateChat !== 'undefined') PrivateChat.reset();
        if (m.peer && typeof m.peer.scheduleReconcile === 'function') m.peer.scheduleReconcile();
        if (isNewRound) {
            gameState.plans = Array.from({ length: PLAYERS.length }, () => []);
            if (isNewGame) gameState.movementPaths = Array.from({ length: PLAYERS.length }, () => []);
            gameState.lockedPieceIds = new Set();
            clearTransientUi();
        }
        const previousReleasedIds = new Set(gameState.retreating.flat()
            .filter(entry => entry.released).flatMap(entry => entry.contents.map(unit => unit.id)));
        Object.assign(gameState, {
            board: cloneBoardWithoutResourceStores(game.board),
            seaEnabled: game.seaEnabled === true,
            seaShape: game.seaShape || 'island',
            mapShape: game.mapShape || 'square',
            seaBoard: game.seaEnabled ? cloneBoardWithoutResourceStores([game.seaBoard])[0] : [],
            riversEnabled: game.riversEnabled ?? true,
            biomes: game.biomes,
            hillHeld: game.hillHeld,
            eliminated: game.eliminated,
            activePlayers: game.activePlayers,
            capitalTowerIds: game.capitalTowerIds || Array(PLAYERS.length).fill(null),
            horde: game.horde || Array(PLAYERS.length).fill(false),
            round: game.round,
            sieges: game.sieges,
            retreating: (game.retreating || Array.from({ length: PLAYERS.length }, () => [])).map(entries => entries.map(entry => ({
                ...entry, contents: entry.contents.map(stripResourceStore)
            }))),
            deadPieces: (game.deadPieces || Array.from({ length: PLAYERS.length }, () => [])).map(units => units.map(stripResourceStore)),
            executionCounts: game.executionCounts || Array(PLAYERS.length).fill(0),
            nextUnitSequence: game.nextUnitSequence,
            progressionMode: game.progressionMode,
            boardSize: game.boardSize,
            fogSight: game.fogSight ?? 'medium',
            mapSeed: game.mapSeed || '',
            provinceDistribution: game.provinceDistribution || 'legacy',
            provinceSizeVariety: game.provinceSizeVariety || 'same',
            resourceMode: game.resourceMode,
            resourceBalance: game.resourceBalance,
            resourceCapitals: game.resourceCapitals,
            showResourcesToOthers: game.showResourcesToOthers ?? false,
            resourceProductionInterval: game.resourceProductionInterval ?? 1,
            planningTimeSeconds: game.planningTimeSeconds ?? 0,
            planningDeadline: game.planningDeadline ?? null,
            autoBattles: Boolean(game.autoBattles),
            mercenaryAuction: game.mercenaryAuction || null,
            mercenaryContracts: game.mercenaryContracts || [],
            mercenaryPlanRevisions: game.mercenaryPlanRevisions || Array(PLAYERS.length).fill(0),
            provinceResources: game.provinceResources,
            provinceRecruitmentUsed: game.provinceRecruitmentUsed || Array(16).fill(false),
            provinceFood: game.provinceFood || Array(16).fill(null),
            provinceFoodOwners: game.provinceFoodOwners || Array(16).fill(null),
            lastProvinceFoodRound: game.lastProvinceFoodRound ?? null,
            resources: game.resources,
            luckyCards: game.luckyCards || Array.from({ length: PLAYERS.length }, () => []),
            watchtowers: game.watchtowers || [],
            objectiveIntel: game.objectiveIntel || Array.from({ length: PLAYERS.length }, () => []),
            intelPlans: message.intelPlans || [],
            immobilizedUntilRound: game.immobilizedUntilRound || Array(PLAYERS.length).fill(0),
            forceMarch: game.forceMarch || Array.from({ length: PLAYERS.length }, () => []),
            lastResourceProductionRound: game.lastResourceProductionRound,
            objectives: game.objectives,
            builderProgress: game.builderProgress || Array.from({ length: PLAYERS.length }, () => ({ castles: [], resources: [] })),
            missionBatches: game.missionBatches || Array(PLAYERS.length).fill(null),
            missionPoints: game.missionPoints || Array(PLAYERS.length).fill(0),
            scores: game.scores,
            // Older hosts without these fields still use the original ±20 rules.
            victoryPoints: game.victoryPoints ?? 20,
            defeatPoints: game.defeatPoints ?? -20,
            committed: message.committed,
            pendingCapture: game.pendingCapture ? {
                ...game.pendingCapture,
                contents: game.pendingCapture.contents.map(stripResourceStore)
            } : null,
            pendingSpoils: game.pendingSpoils || null,
            startingPosition: game.startingPosition || 'corner',
            startingArmy: game.startingArmy || 'default',
            startingProvinces: game.startingProvinces || Array(PLAYERS.length).fill(null),
            startingProvinceCount: game.startingProvinceCount ?? 1,
            startingProvinceExtras: game.startingProvinceExtras || Array.from({ length: PLAYERS.length }, () => []),
            startingConfirmed: game.startingConfirmed || Array(PLAYERS.length).fill(false),
            diplomacy: game.diplomacy ?? createDiplomacyState(),
            resourceTrades: game.resourceTrades || [],
            turnIndex: message.you
        });
        $('map-seed-display').innerText = `Map seed: ${gameState.mapSeed}`;
        gameState.phase = game.phase === 'PLANNING' && (message.committed[message.you] || game.eliminated[message.you])
            ? 'COMMITTED'
            : game.phase;
        if (isMercenaryActionBlocked(message.you + 1)) clearTransientUi();
        if (mercenaryPlansChanged) {
            gameState.plans[message.you] = message.myPlan || [];
            gameState.movementPaths[message.you] = message.myPaths || [];
            rebuildMercenaryPlanLocks(message.you + 1);
            clearTransientUi();
            m.draftSignature = null;
        }
        renderStartingPositionSelection();
        renderCaptureChoices();
        renderAlliedSpoils();
        if (message.myPlan && (gameState.planningTimeSeconds > 0
            ? isNewRound || message.committed[message.you]
            : !gameState.plans[message.you].length)) {
            gameState.plans[message.you] = message.myPlan;
        }
        if (isNewRound || message.committed[message.you]) {
            gameState.movementPaths[message.you] = message.myPaths || [];
        }
        if (isPlayerImmobilized(message.you + 1)) {
            cancelImmobilizedPlans(message.you + 1);
            mergePrompt.classList.add('hidden');
            pieceTooltip.classList.add('hidden');
        }
        cancelReleasedPrisonerPlans(new Set(gameState.retreating.flat()
            .filter(entry => entry.released).flatMap(entry => entry.contents.map(unit => unit.id))
            .filter(id => !previousReleasedIds.has(id))));
        if (gameState.phase !== 'PLANNING') {
            gameState.selectedSquare = null;
            gameState.validMoves = [];
        }

        if (game.phase === 'GAME_OVER' && game.gameOver) {
            $('gameover-title').innerText = game.gameOver.title;
            $('gameover-desc').innerText = game.gameOver.desc;
            btnGameOverRestart.classList.add('hidden');
            gameOverModal.classList.remove('hidden');
        } else {
            gameOverModal.classList.add('hidden');
        }
        if (message.noRender) {
            updatePlayerCards();
        } else {
            updatePlayerCards();
            renderBoard();
        }
        PlanningTimer.refresh(message.hostNow ?? null);
        renderMercenaryPanel(message.hostNow ?? null);
    }

    function applyBattle(message) {
        gameState.pendingCapture = message.pendingCapture || null;
        renderCaptureChoices();
        renderBattleLuckyCards(null, message.battleId, message.cardOptions || [],
            message.battleId ? [m.myIndex + 1] : []);
        const battleFieldEl = $('battle-field-container');
        if (battleFieldEl) battleFieldEl.innerHTML = message.field || '';
        const readyPlayers = message.readyPlayers || [];
        const requiredPlayers = message.requiredPlayers || [];
        const progressAvailable = message.visible && message.progressId &&
            requiredPlayers.includes(m.myIndex);
        const showStart = progressAvailable && message.progressStage === 'start' && message.startVisible;
        const showProceed = progressAvailable && message.progressStage === 'proceed' && message.proceedVisible;
        clashResult.innerText = message.result === 'Ready' && !message.countdown
            ? showStart ? `Ready — ${readyPlayers.length}/${requiredPlayers.length} players ready` :
                'Ready — waiting for the host' : message.result;
        $('battle-countdown').innerText = message.countdown || '';
        $('battle-countdown').classList.toggle('hidden', !message.countdown);
        clashResult.style.color = message.color;
        battleRollsEl.innerHTML = message.rolls;
        btnStartBattle.classList.toggle('hidden', !showStart);
        btnProceedBattle.classList.toggle('hidden', !showProceed);
        btnStartBattle.disabled = !showStart || readyPlayers.includes(m.myIndex);
        btnProceedBattle.disabled = !showProceed || Boolean(gameState.pendingCapture) ||
            readyPlayers.includes(m.myIndex);
        btnStartBattle.innerText = `▶ Start (${readyPlayers.length}/${requiredPlayers.length})`;
        btnProceedBattle.innerText = `Proceed → (${readyPlayers.length}/${requiredPlayers.length})`;
        btnStartBattle.onclick = showStart
            ? () => requestBattleProgress('start', message.progressId) : null;
        btnProceedBattle.onclick = showProceed
            ? () => requestBattleProgress('proceed', message.progressId) : null;
        if (message.visible) {
            clashOverlay.classList.remove('hidden');
            if (message.target) {
                battleTargetSquare = message.target;
                battleConnector.classList.remove('hidden');
                requestAnimationFrame(updateBattleConnector);
            }
        } else {
            renderBattleLuckyCards(null, null, []);
            clashOverlay.classList.add('hidden');
            clearBattleTarget();
        }
    }

    // ---------- Shared UI ----------
    function clearTransientUi() {
        gameState.tracingPathId = null;
        gameState.pendingPathAction = null;
        gameState.pendingMerge = null;
        gameState.selectedHeldPiece = null;
        gameState.pendingTransfer = null;
        gameState.selectedSquare = null;
        gameState.validMoves = [];
        mergePrompt.classList.add('hidden');
        pieceTooltip.classList.add('hidden');
        document.getElementById('siege-prepare-popup').classList.add('hidden');
        document.getElementById('purchase-requirements').classList.add('hidden');
        btnMergeConfirm.innerText = 'Merge';
    }

    function clearPendingCommit() {
        clearTimeout(m.pendingTimer);
        m.pendingTimer = null;
        m.pendingCommit = null;
        if (m.started) refreshControls();
    }

    async function toggleCommit() {
        const me = m.myIndex;
        if (isMercenaryActionBlocked(me + 1)) return;
        if (gameState.eliminated[me] || m.pendingCommit !== null) return;
        if (!['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        if (PlanningTimer.expired()) {
            expirePlanning();
            return;
        }
        const locked = gameState.phase === 'PLANNING';
        if (locked) finalizeMovementPaths(me + 1);
        const gameId = m.gameId;
        const round = gameState.round;
        const mercenaryPlanRevision = gameState.mercenaryPlanRevisions?.[me] || 0;
        const plan = JSON.parse(JSON.stringify(gameState.plans[me]));
        if (typeof Tutorial !== 'undefined' && Tutorial.active) {
            hostSetCommit(me, locked, locked ? plan : null);
            return;
        }
        m.pendingCommit = locked;
        clearTransientUi();
        refreshControls();
        if (isHost()) {
            try {
                await m.peer.rpc('pax_host_turn', {
                    p_code: m.code, p_game: gameId, p_round: round,
                    p_plan: plan, p_locked: locked
                });
                if (m.started && m.gameId === gameId && gameState.round === round &&
                    (gameState.mercenaryPlanRevisions?.[me] || 0) === mercenaryPlanRevision &&
                    gameState.phase === (locked ? 'PLANNING' : 'COMMITTED') && !PlanningTimer.expired()) {
                    hostSetCommit(me, locked, locked ? plan : null);
                }
            } catch (error) {
                console.error('Could not save host turn:', error);
                toast(`Could not save your plan: ${error.message}`);
            } finally {
                clearPendingCommit();
            }
            return;
        }
        if (!m.conn || !m.conn.open) {
            clearPendingCommit();
            toast('Not connected to the room.');
            return;
        }
        if (locked) {
            clearTransientUi();
            await m.conn.send({
                type: 'commit', plan, paths: gameState.movementPaths[me], gameId, round, mercenaryPlanRevision
            });
        } else {
            await m.conn.send({ type: 'unlock', gameId, round });
        }
        if (m.pendingCommit !== null) {
            m.pendingTimer = setTimeout(() => {
                clearPendingCommit();
                toast('The host did not acknowledge your plan. Check your connection and try again.');
            }, 15000);
        }
    }

    function requestArmourUpgrade(unitId) {
        if (m.conn && m.conn.open) {
            requestPurchase('armour', unitId);
        }
    }

    function requestPurchase(action, targetId = null) {
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the room. Purchase was not sent.');
            return;
        }
        m.conn.send({ type: 'purchase', action, targetId, gameId: m.gameId, round: gameState.round });
    }

    function autoPlaceMercenaries() {
        reconcileMercenaryPlacements();
        for (const contract of gameState.mercenaryContracts || []) {
            if (!contract.pendingPlacement) continue;
            const target = getMercenaryTargets(contract.player)[0];
            const error = placeMercenary(contract.player, contract.companyId, target.piece.id);
            if (error) throw new Error(error);
        }
    }

    function refreshMercenaryAuction() {
        clearTimeout(m.mercenaryTimer);
        m.mercenaryTimer = null;
        if (!m.started || !isHost()) return;
        advanceMercenaryAuction();
        runBots(false);
        if (gameState.mercenaryAuction) {
            m.mercenaryTimer = setTimeout(refreshMercenaryAuction,
                Math.max(0, gameState.mercenaryAuction.deadline - Date.now()));
        }
        gameState.phase = gameState.committed[m.myIndex] || gameState.eliminated[m.myIndex]
            ? 'COMMITTED' : 'PLANNING';
        updatePlayerCards();
        renderBoard();
        syncNow();
        PlanningTimer.refresh();
        checkAllCommitted();
    }

    function handleMercenaryAction(index, action, companyId, auctionId, targetId, bidGold) {
        if (!m.started || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        let error;
        if (action === 'start') {
            error = m.interceptPending ? 'Wait for the pending Lucky Card action.' :
                startMercenaryPurchase(index + 1, companyId);
        } else if (action === 'place') {
            error = placeMercenary(index + 1, companyId, targetId);
        } else {
            error = applyMercenaryAuctionAction(index + 1, auctionId, action, Date.now(), bidGold);
        }
        if (error) {
            if (index === m.myIndex) toast(error);
            else send(m.slots[index]?.conn, { type: 'notice', text: error });
        }
        if (gameState.mercenaryAuction || isMercenaryActionBlocked(m.myIndex + 1)) clearTransientUi();
        refreshMercenaryAuction();
    }

    async function requestMercenaryAction(action, companyId = null, auctionId = null, targetId = null,
        bidGold = action === 'bid' ? gameState.mercenaryAuction?.nextBid : null) {
        if (isHost()) {
            handleMercenaryAction(m.myIndex, action, companyId, auctionId, targetId, bidGold);
            return;
        }
        if (!m.conn?.open) {
            toast('Not connected to the host. Mercenary action was not sent.');
            return;
        }
        try {
            const sent = await m.conn.send({ type: 'mercenary', action, companyId, auctionId, targetId, bidGold,
                gameId: m.gameId, round: gameState.round });
            if (!sent) toast('The mercenary action was not delivered. Check your connection.');
        } catch (error) {
            console.error('Could not send mercenary action:', error);
            toast(`Could not send mercenary action: ${error.message}`);
        }
    }

    function requestLuckyCard(cardId, target) {
        if (isHost()) {
            if (PlanningTimer.expired()) { expirePlanning(); return; }
            activateIntercept(m.myIndex, cardId, target);
            return;
        }
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the room. Lucky Card was not sent.');
            return;
        }
        m.conn.send({ type: 'lucky-card', cardId, target, gameId: m.gameId, round: gameState.round })
            .catch(error => toast(`Could not send Lucky Card: ${error.message}`));
    }

    function requestBattleLuckyCard(cardId, battleId) {
        if (isHost()) {
            const error = useBattleLuckyCard(m.myIndex + 1, cardId, battleId);
            if (error) toast(error);
            else {
                updatePlayerCards();
                syncNow();
            }
            return;
        }
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the room. Battle Lucky Card was not sent.');
            return;
        }
        m.conn.send({
            type: 'battle-card', cardId, battleId, gameId: m.gameId, round: gameState.round
        }).catch(error => toast(`Could not send Battle Lucky Card: ${error.message}`));
    }

    async function activateIntercept(index, cardId, target) {
        const notify = text => {
            if (index === m.myIndex) toast(text);
            else send(m.slots[index]?.conn, { type: 'notice', text });
        };
        if (m.interceptPending) {
            notify('Another interception is being activated. Try again.');
            return;
        }
        const hand = gameState.luckyCards[index];
        const cardIndex = hand.findIndex(card => card.id === cardId && card.type === 'intercept');
        if (cardIndex < 0) { notify('That Lucky Card is not in your hand.'); return; }
        const recipient = m.roster[index]?.userId;
        const targetId = Number.isInteger(target) ? m.roster[target - 1]?.userId : null;
        if (!recipient || !targetId) { notify('Choose another player in the match.'); return; }
        const card = hand[cardIndex];
        const error = useLuckyCard(index + 1, cardId, target);
        if (error) { notify(error); return; }
        const gameId = m.gameId;
        const round = gameState.round;
        const pending = {};
        m.interceptPending = pending;
        try {
            while (m.started && m.gameId === gameId) {
                try {
                    await m.peer.rpc('pax_activate_intercept', {
                        p_code: m.code, p_game: gameId, p_round: round,
                        p_interceptor: recipient, p_target: targetId
                    });
                    break;
                } catch (reason) {
                    if (reason.code) throw reason;
                    console.error('Interception activation could not be confirmed:', reason);
                    notify('Waiting to confirm Intercept Messenger activation.');
                    await new Promise(resolve => setTimeout(resolve, 5000));
                }
            }
            if (m.started && m.gameId === gameId) {
                m.interceptUntilRound = Math.max(m.interceptUntilRound, round + 2);
                notify(`Intercept Messenger activated through round ${round + 2}.`);
                updatePlayerCards();
                syncNow();
            }
        } catch (reason) {
            console.error('Could not activate interception:', reason);
            if (m.started && m.gameId === gameId) {
                hand.splice(cardIndex, 0, card);
                notify(`Intercept Messenger was not used: ${reason.message}`);
                updatePlayerCards();
                syncNow();
            }
        } finally {
            if (m.interceptPending === pending) m.interceptPending = false;
            if (m.started && m.gameId === gameId) checkAllCommitted();
        }
    }

    async function advanceInterceptRound(nextRound) {
        if (m.interceptUntilRound < nextRound - 1) return;
        const gameId = m.gameId;
        while (m.started && m.gameId === gameId) {
            try {
                await m.peer.rpc('pax_advance_intercept_round', {
                    p_code: m.code, p_game: gameId, p_round: nextRound
                });
                return;
            } catch (error) {
                console.error('Could not advance interception round:', error);
                toast('Waiting for private-message synchronization before advancing the round.');
                await new Promise(resolve => setTimeout(resolve, 5000));
            }
        }
        throw new Error('Match ended while synchronizing interceptions.');
    }

    function requestCaptureDecision(captureId, unitId, fate) {
        if (!m.conn || !m.conn.open) {
            toast('Not connected to the host. Capture decision was not sent.');
            return;
        }
        m.conn.send({ type: 'capture-choice', captureId, unitId, fate, gameId: m.gameId, round: gameState.round });
    }

    function getRosterEntry(index) {
        return m.roster[index];
    }

    function decideBotCaptures() {
        const pending = gameState.pendingCapture;
        if (!isHost() || !pending || !m.slots[pending.player - 1]?.bot) return;
        const view = getBotObservation(pending.player);
        for (const unit of [...pending.contents]) {
            if (!decideCapture(pending.player, pending.id, unit.id, BotPlayers.captureFate(view, unit))) {
                throw new Error(`Bot could not decide the fate of ${unit.id}.`);
            }
        }
    }

    function useBotBattleCards(id) {
        if (!isHost() || !m.started || !gameState.pendingBattle ||
            gameState.pendingBattle.id !== id) return;
        for (const option of getBattleLuckyCardOptions(gameState.pendingBattle.group)) {
            if (!m.slots[option.player - 1]?.bot) continue;
            if (!getBattleLuckyCardOptions(gameState.pendingBattle.group).some(current =>
                current.player === option.player && current.cardType === option.cardType)) continue;
            const card = gameState.luckyCards[option.player - 1].find(entry => entry.type === option.cardType);
            if (!card || !BotPlayers.useBattleCard(getBotObservation(option.player),
                gameState.pendingBattle.group, option.cardType)) continue;
            const error = useBattleLuckyCard(option.player, card.id, id);
            if (error) throw new Error(`Bot battle card: ${error}`);
        }
    }

    function syncAlliedState() {
        if (isHost() && m.started && gameState.pendingSpoils) {
            const pending = gameState.pendingSpoils;
            for (const player of pending.participants) {
                if (!gameState.pendingSpoils || !m.slots[player - 1]?.bot ||
                    pending.choices[player]) continue;
                const target = BotPlayers.spoilsChoice(getBotObservation(player), pending);
                if (!decideAlliedSpoils(player, pending.id, 'choose', target)) {
                    throw new Error(`Bot ${player} could not vote on allied spoils.`);
                }
            }
            if (gameState.pendingSpoils && pending.participants.every(player => pending.choices[player]) &&
                new Set(pending.participants.map(player => pending.choices[player])).size > 1) {
                const human = pending.participants.find(player => !m.slots[player - 1]?.bot);
                const target = pending.choices[human || pending.participants[0]];
                for (const player of pending.participants) {
                    if (!gameState.pendingSpoils || !m.slots[player - 1]?.bot ||
                        pending.choices[player] === target) continue;
                    if (!decideAlliedSpoils(player, pending.id, 'choose', target)) {
                        throw new Error(`Bot ${player} could not reconsider allied spoils.`);
                    }
                }
            }
        }
        syncNow();
    }

    function renameMyPlayer(value) {
        const index = m.myIndex;
        const name = cleanName(value, PLAYERS[index].colorName);
        if (isHost()) {
            if (!m.slots[index]) return;
            PLAYERS[index].name = name;
            m.name = name;
            m.slots[index].name = name;
            m.roster = rosterFromSlots();
            if (m.started) updatePlayerCards(); else renderLobby();
            broadcastSync();
        } else if (m.conn && m.conn.open) {
            PLAYERS[index].name = name;
            m.name = name;
            if (m.roster[index]) m.roster[index].name = name;
            m.conn.send({ type: 'rename', name });
        } else {
            toast('Not connected to the host. Your name was not updated.');
        }
    }

    function getBadge(index) {
        const entry = getRosterEntry(index);
        if (!entry) return { text: 'Open', ready: false };
        if (!entry.connected) return { text: 'Disconnected', ready: false };
        if (gameState.phase === 'STARTING_POSITION') {
            return { text: gameState.startingConfirmed[index] ? 'Province confirmed' : 'Choosing province…',
                ready: gameState.startingConfirmed[index] };
        }
        if (gameState.phase === 'RESOLVING') return { text: 'Resolving', ready: false };
        if (gameState.committed[index]) return { text: 'Locked in ✔', ready: true };
        return { text: '', ready: false, hidden: true };
    }

    function describePhase() {
        const me = m.myIndex;
        if (gameState.phase === 'STARTING_POSITION') return 'Choose your starting province and confirm the agreement.';
        if (gameState.phase === 'RESOLVING') return 'Resolving the round: move, merge, then battles.';
        if (gameState.phase === 'GAME_OVER') return 'Game over.';
        if (gameState.eliminated[me]) return 'You were eliminated. Spectating until the match ends.';
        if (gameState.phase === 'COMMITTED') {
            const waiting = PLAYERS
                .filter((player, i) => !gameState.eliminated[i] && !gameState.committed[i])
                .map(player => player.name);
            const pending = getPendingAllianceRequests().length;
            const trades = getPendingResourceTrades().filter(trade => trade.to !== -1).length;
            return `Plan locked. Waiting for: ${waiting.join(', ') || 'no more plans'}.${pending ? ` ${pending} alliance request(s) must be answered in the panel below the round clock before resolution.` : ''}${trades ? ` ${trades} exchange request(s) must be answered in the panel below the round clock before resolution.` : ''}${PlanningTimer.expired() ? '' : ' You can unlock to change it.'}`;
        }
        return 'Plan moves for your pieces, then Commit Plans.';
    }

    function refreshControls() {
        if (isHost() && m.started) reconcileMercenaryPlacements();
        for (let i = 0; i < PLAYERS.length; i++) {
            renderMercenaryButton(i + 1, gameState.multiplayer && i === m.myIndex &&
                gameState.activePlayers[i] && !gameState.eliminated[i] &&
                ['PLANNING', 'COMMITTED'].includes(gameState.phase));
            const label = $(`card-p${i + 1}`).querySelector('.player-name');
            const entry = getRosterEntry(i);
            label.innerText = `${entry ? entry.name : `Player ${i + 1}`} (${PLAYERS[i].colorName})`;
        }
        const me = m.myIndex;
        renderMercenaryPanel();
        const canAct = ['PLANNING', 'COMMITTED'].includes(gameState.phase) && !gameState.eliminated[me];
        btnFinishPlan.disabled = !canAct || m.pendingCommit !== null || PlanningTimer.expired() ||
            isMercenaryActionBlocked(me + 1);
        const canUnlock = gameState.phase === 'COMMITTED' && !gameState.eliminated[me];
        $('commit-plan-icon').innerText = canUnlock ? '↶' : '✓';
        const commitAction = canUnlock ? 'Unlock Plan' : 'Commit Plans';
        btnFinishPlan.setAttribute('aria-label', commitAction);
        btnFinishPlan.title = commitAction;
        btnRestart.innerText = isHost() ? '🔄 Restart Room' : '🚪 Leave';
        activePlayerDescEl.innerText = describePhase();
        if (isMercenaryActionBlocked(me + 1)) {
            activePlayerDescEl.innerText = gameState.mercenaryAuction
                ? 'Mercenary auction in progress. Planning resumes when it ends.'
                : 'Choose a merge target for your mercenary before continuing.';
        }
        btnForceSkip.classList.toggle('hidden', !(isHost() && ['PLANNING', 'COMMITTED'].includes(gameState.phase) &&
            PLAYERS.some((_, i) => !gameState.eliminated[i] &&
                (!gameState.committed[i] || getPendingAllianceRequests().some(pair => pair.players.includes(i)) ||
                    getPendingResourceTrades().some(trade => trade.from === i || trade.to === i)) &&
                m.roster[i] && !m.roster[i].connected)));
    }

    function onNewGameRequested() {
        if (typeof Tutorial !== 'undefined' && Tutorial.active) {
            Tutorial.replay();
            return;
        }
        if (!isHost()) {
            if (confirm('Leave this room? You can rejoin with the same room code.')) location.reload();
            return;
        }
        if (gameState.phase === 'RESOLVING') {
            toast('Wait for the round to finish resolving.');
            return;
        }
        if (gameState.phase !== 'GAME_OVER' && !confirm('End this match for everyone and return to the lobby?')) return;
        returnToLobby();
    }

    function leaveToMenu() {
        if (typeof Tutorial !== 'undefined' && Tutorial.active) {
            Tutorial.exit();
            return;
        }
        const message = m.role
            ? 'Leave to the main menu? Other players will lose the host if you are the room creator.'
            : 'Return to the main menu? The current game will be lost.';
        if (confirm(message)) location.reload();
    }

    // ---------- Wiring ----------
    $('btn-menu-multiplayer').addEventListener('click', showConnectView);
    $('btn-mp-create').addEventListener('click', createRoom);
    $('btn-mp-join').addEventListener('click', joinRoom);
    $('btn-mp-start').addEventListener('click', startMatch);
    $('btn-mp-generate-map').addEventListener('click', generateLobbyMapPreview);
    $('btn-mp-random-seed').addEventListener('click', () => {
        $('mp-map-seed').value = createRandomMapSeed();
        invalidateLobbyMapPreview();
    });
    $('btn-mp-setup').addEventListener('click', editCustomSetup);
    function changeStartingLimits() {
        const mode = $('mp-setup-mode').value;
        const count = Number($('mp-starting-province-count').value);
        let limit;
        try {
            limit = getStartingPlayerLimit(mode, count);
        } catch (error) {
            $('mp-setup-mode').value = m.setupMode;
            $('mp-starting-province-count').value = String(m.startingProvinceCount);
            toast(error.message);
            return;
        }
        const highestOccupied = m.slots.reduce((max, slot, i) => slot ? i + 1 : max, 0);
        if (highestOccupied > limit) {
            $('mp-setup-mode').value = m.setupMode;
            $('mp-starting-province-count').value = String(m.startingProvinceCount);
            toast(`Remove players or bots above slot ${limit} before changing these settings.`);
            return;
        }
        m.setupMode = mode;
        m.startingProvinceCount = count;
        if (m.count > limit) {
            m.count = limit;
            if (m.setupBoard) {
                m.setupBoard = null;
                m.setupMap = null;
                toast('Player count changed. Please configure custom placement again.');
            }
        }
        invalidateLobbyMapPreview();
        broadcastSync();
    }
    $('mp-setup-mode').addEventListener('change', changeStartingLimits);
    $('mp-starting-army').addEventListener('change', () => invalidateLobbyMapPreview());
    $('mp-starting-province-count').addEventListener('change', changeStartingLimits);
    $('mp-map-seed').addEventListener('input', () => invalidateLobbyMapPreview());
    document.querySelectorAll('input[name="mp-progression"]').forEach(input =>
        input.addEventListener('change', () => invalidateLobbyMapPreview()));
    $('btn-custom-setup-back').addEventListener('click', cancelSetup);
    $('btn-mp-back').addEventListener('click', () => {
        if (m.role) location.reload();
        else showMainMenu();
    });
    $('mp-count').addEventListener('change', event => {
        const highestOccupied = m.slots.reduce((max, slot, i) => slot ? i + 1 : max, 0);
        const limit = getStartingPlayerLimit($('mp-setup-mode').value, Number($('mp-starting-province-count').value));
        const count = Math.min(limit, Math.max(Number(event.target.value), highestOccupied, 2));
        if (Number(event.target.value) !== count) toast(`Player count must be between ${highestOccupied > 2 ? highestOccupied : 2} and ${limit}.`);
        if (count !== m.count && m.setupBoard) {
            m.setupBoard = null;
            m.setupMap = null;
            toast('Player count changed. Please configure custom placement again.');
        }
        m.count = count;
        invalidateLobbyMapPreview();
        broadcastSync();
    });
    $('mp-board-size').addEventListener('change', event => {
        const boardSize = Number(event.target.value);
        if (!BOARD_SIZES.includes(boardSize)) return;
        if (boardSize !== m.boardSize && m.setupBoard) {
            m.setupBoard = null;
            m.setupMap = null;
            toast('Board size changed. Please configure custom placement again.');
        }
        m.boardSize = boardSize;
        updateProvinceSizeOption();
        invalidateLobbyMapPreview();
    });
    function updateProvinceSizeOption() {
        const legacy = $('mp-province-distribution').value === 'legacy';
        const irregular = $('mp-map-shape')?.value === 'irregular-mainland';
        $('mp-province-size-variety').disabled = legacy;
        const [minimum, maximum] = getProvinceSizeRange(m.boardSize, $('mp-province-size-variety').value);
        $('mp-province-size-range').innerText = irregular
            ? `16 connected provinces, with ${legacy ? 'nearly equal sizes' : 'size limits'} scaled to the remaining land.`
            : legacy
            ? 'Legacy keeps its existing equal-sized grid.'
            : `${minimum === maximum ? minimum : `${minimum}-${maximum}`} cells per province (16 provinces).`;
    }
    ['mp-province-distribution', 'mp-province-size-variety'].forEach(id => {
        $(id).addEventListener('change', () => {
            if (m.setupBoard) {
                m.setupBoard = null;
                m.setupMap = null;
                toast('Province settings changed. Please configure custom placement again.');
            }
            updateProvinceSizeOption();
            invalidateLobbyMapPreview();
        });
    });
    $('mp-resource-mode').addEventListener('change', () => invalidateLobbyMapPreview());
    $('mp-rivers').addEventListener('change', () => invalidateLobbyMapPreview());
    function updateSeaOption() {
        if ($('mp-sea-shape')) $('mp-sea-shape').disabled = !$('mp-sea-enabled')?.checked;
    }
    ['mp-sea-enabled', 'mp-sea-shape'].forEach(id => {
        $('mp-sea-enabled') && $(id)?.addEventListener('change', () => {
            updateSeaOption();
            invalidateLobbyMapPreview();
        });
        $('mp-map-shape')?.addEventListener('change', () => {
            if (m.setupBoard) {
                m.setupBoard = null;
                m.setupMap = null;
                toast('Mainland style changed. Please configure custom placement again.');
            }
            updateProvinceSizeOption();
            invalidateLobbyMapPreview();
        });
    });
    updateSeaOption();
    $('mp-resource-balance').addEventListener('change', () => invalidateLobbyMapPreview());
    $('mp-resource-capitals').addEventListener('change', () => invalidateLobbyMapPreview());
    $('btn-menu').addEventListener('click', leaveToMenu);
    $('btn-custom-menu').addEventListener('click', leaveToMenu);
    btnForceSkip.addEventListener('click', forceSkipDisconnected);
    initializeHostObservers();
    // Close promptly when possible; the relay also expires missed heartbeats.
    window.addEventListener('pagehide', () => { if (m.peer && !m.peer.destroyed) m.peer.destroy(); });

    function startTutorialLocal() {
        if (m.peer || m.role === 'client') throw new Error('Leave the online room before starting the tutorial.');
        PlanningTimer.stop();
        clearTimeout(m.mercenaryTimer);
        m.mercenaryTimer = null;
        m.role = 'host';
        m.myIndex = 0;
        m.count = 2;
        m.started = true;
        m.pendingCommit = null;
        m.interceptPending = false;
        m.interceptUntilRound = 0;
        m.gameId++;
        m.botPrepared = Array(PLAYERS.length).fill(null);
        m.slots = Array(PLAYERS.length).fill(null);
        m.slots[0] = { name: 'You', connected: true, bot: false };
        m.slots[1] = { name: 'Practice Bot', connected: true, bot: true };
        m.roster = m.slots.map(slot => slot ? { name: slot.name, connected: true, bot: slot.bot } : null);
        PLAYERS[0].name = 'You';
        PLAYERS[1].name = 'Practice Bot';
        hideAllModals();
        $('game-room-code').classList.add('hidden');
    }

    function endTutorialLocal() {
        PlanningTimer.stop();
        clearTimeout(m.mercenaryTimer);
        m.mercenaryTimer = null;
        m.started = false;
        m.role = null;
        m.slots = Array(PLAYERS.length).fill(null);
        m.roster = Array(PLAYERS.length).fill(null);
        gameState.multiplayer = false;
        showConnectView();
    }

    return {
        startTutorialLocal,
        endTutorialLocal,
        showMainMenu,
        isHost,
        syncNow,
        isEditingSetup: () => m.editingSetup,
        setupMatchesRoom,
        confirmSetup,
        isPendingCommit: () => m.pendingCommit !== null,
        toggleCommit,
        expirePlanning,
        requestArmourUpgrade,
        requestPurchase,
        requestMercenaryAction,
        requestLuckyCard,
        requestBattleLuckyCard,
        requestBattleProgress,
        requestCaptureDecision,
        requestDiplomacy,
        requestResourceTrade,
        syncAlliedState,
        decideBotCaptures,
        useBotBattleCards,
        requestAlliedSpoils: (id, action, target) => {
            if (!m.conn || !m.conn.open) {
                toast('Not connected to the host. Allied decision was not sent.');
                return;
            }
            m.conn.send({ type: 'allied-spoils', id, action, target, gameId: m.gameId, round: gameState.round })
                .catch(error => toast(`Could not send allied decision: ${error.message}`));
        },
        requestStartingProvince,
        requestStartingConfirmation,
        onBoardRendered,
        broadcastResolutionStart,
        beginNextRound,
        admitWaitingPlayers,
        advanceInterceptRound,
        onGameOver,
        onNewGameRequested,
        getBadge,
        refreshControls,
        getMyIndex: () => m.myIndex,
        getStartingSelectionRound,
        getPrivateChatState: () => ({ started: m.started, myIndex: m.myIndex, roster: m.roster }),
        sendPrivateMessage,
        renameMyPlayer
    };
})();
