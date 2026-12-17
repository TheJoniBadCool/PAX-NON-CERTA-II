        const gameState = new GameState();
        let activeBattleProgressId = null;
        let pendingBoardLuckyCard = null;
        const luckyPlayerTypes = ['burglar', 'immobilize', 'intercept', 'expose-ambition', 'steal-mission-plans', 'spy-plans'];
        const luckyBoardTypes = ['builders-tax-cut', 'blacksmith-gift', 'rebel-pawn', 'bishop-invisibility', 'watchtower', 'sabotage', 'harass', 'force-march'];

        function cancelBoardLuckyCardSelection() {
            if (!pendingBoardLuckyCard) return;
            const { player, cardId, type } = pendingBoardLuckyCard;
            if (pendingBoardLuckyCard.unitSquare) {
                pieceTooltip.classList.add('hidden');
            }
            const panel = document.getElementById(`lucky-cards-p${player}`);
            const targets = panel?.querySelector(`[data-lucky-targets="${cardId}"]`);
            if (targets) {
                targets.classList.add('hidden');
            }
            panel?.querySelector(`[data-lucky-select="${cardId}"]`)?.setAttribute('aria-expanded', 'false');
            pendingBoardLuckyCard = null;
            boardEl.classList.remove('selecting-lucky-target');
            refreshLuckyPlayerTargets();
            if (type === 'rally-home') renderRetreatTable();
        }

        function getPendingBoardLuckyCardTargets() {
            const pending = pendingBoardLuckyCard;
            if (!pending) return [];
            if (pending.player !== gameState.turnIndex + 1 || pending.round !== gameState.round ||
                !canEditPlans() || !canUseLuckyCards(pending.player) ||
                !gameState.luckyCards[pending.player - 1].some(card =>
                    card.id === pending.cardId && card.type === pending.type)) {
                cancelBoardLuckyCardSelection();
                return [];
            }
            return luckyBoardTypes.includes(pending.type) ? getBoardLuckyCardTargets(pending.player, pending.type) : [];
        }

        function refreshLuckyPlayerTargets() {
            if (pendingBoardLuckyCard) getPendingBoardLuckyCardTargets();
            const pending = pendingBoardLuckyCard;
            const valid = pending && pending.player === gameState.turnIndex + 1 &&
                pending.round === gameState.round && canEditPlans() && canUseLuckyCards(pending.player) &&
                gameState.luckyCards[pending.player - 1].some(card => card.id === pending.cardId && card.type === pending.type);
            const targets = valid && luckyPlayerTypes.includes(pending.type)
                ? getLuckyPlayerTargets(pending.player, pending.type) : [];
            PLAYERS.forEach(({ id }) => {
                const card = document.getElementById(`card-p${id}`);
                if (!card) return;
                card.classList.toggle('lucky-player-target', targets.includes(id));
                if (targets.includes(id)) {
                    card.setAttribute('tabindex', '0');
                    card.setAttribute('role', 'button');
                    card.setAttribute('aria-label', `Choose ${PLAYERS[id - 1].name} as Lucky Card target`);
                } else {
                    card.removeAttribute('tabindex');
                    card.removeAttribute('role');
                    card.removeAttribute('aria-label');
                }
            });
        }

        function isLuckyRetreatTarget(player, id) {
            if (pendingBoardLuckyCard?.type !== 'rally-home' || pendingBoardLuckyCard.player !== player) return false;
            getPendingBoardLuckyCardTargets();
            return !!pendingBoardLuckyCard && getRallyHomeTargets(player).some(({ entry }) => entry.id === id);
        }

        function applyLuckySelection(target) {
            const pending = pendingBoardLuckyCard;
            if (!pending) return;
            getPendingBoardLuckyCardTargets();
            if (!pendingBoardLuckyCard) {
                hintTextEl.innerText = 'Lucky Card selection is no longer available.';
                renderBoard();
                return;
            }
            const { player, cardId, type } = pending;
            cancelBoardLuckyCardSelection();
            if (gameState.multiplayer && (!Multiplayer.isHost() || type === 'intercept')) {
                Multiplayer.requestLuckyCard(cardId, target);
                hintTextEl.innerText = `${LUCKY_CARD_TYPES[type].label} requested.`;
            } else {
                const error = useLuckyCard(player, cardId, target);
                hintTextEl.innerText = error || `${LUCKY_CARD_TYPES[type].label} used.`;
                if (!error) {
                    mergePrompt.classList.add('hidden');
                    pieceTooltip.classList.add('hidden');
                    updatePlayerCards();
                    if (gameState.multiplayer) Multiplayer.syncAlliedState();
                }
            }
            renderBoard();
        }

        // DOM Elements
        const boardEl = document.getElementById('board');
        const planArrowsEl = document.getElementById('plan-arrows');
        const activePlayerNameEl = document.getElementById('active-player-name');
        const activePlayerDescEl = document.getElementById('active-player-desc');
        const btnFinishPlan = document.getElementById('btn-finish-plan');
        const btnClearPlan = document.getElementById('btn-clear-plan');
        const btnStormCastle = document.getElementById('btn-storm-castle');
        const btnCancelSiege = document.getElementById('btn-cancel-siege');
        const btnSallyOut = document.getElementById('btn-sally-out');
        const btnRestart = document.getElementById('btn-restart');
        const btnEditNames = document.getElementById('btn-edit-names');
        const playerNamesModal = document.getElementById('player-names-modal');
        const playerNamesEditor = document.getElementById('player-names-editor');
        const customSetupModal = document.getElementById('custom-setup-modal');
        const customSetupBoardEl = document.getElementById('custom-setup-board');
        const customSetupStatusEl = document.getElementById('custom-setup-status');
        const customPlayerListEl = document.getElementById('custom-player-list');
        const btnResetCustomSetup = document.getElementById('btn-reset-custom-setup');
        const btnSaveCustomSetup = document.getElementById('btn-save-custom-setup');
        const btnLoadCustomSetup = document.getElementById('btn-load-custom-setup');
        const btnConfirmCustomSetup = document.getElementById('btn-confirm-custom-setup');
        const customSavedSetupListEl = document.getElementById('custom-saved-setup-list');
        const btnRules = document.getElementById('btn-rules');
        const clashOverlay = document.getElementById('clash-overlay');
        const battleConnector = document.getElementById('battle-connector');
        const battleConnectorLine = document.getElementById('battle-connector-line');
        const battleConnectorTarget = document.getElementById('battle-connector-target');
        const battleWindow = document.getElementById('battle-window');
        const battleWindowHeader = document.getElementById('battle-window-header');
        const clashResult = document.getElementById('clash-result');
        const battleRollsEl = document.getElementById('battle-rolls');
        const btnStartBattle = document.getElementById('btn-start-battle');
        const btnProceedBattle = document.getElementById('btn-proceed-battle');
        const battleCountdown = document.getElementById('battle-countdown');
        let battleCountdownTimeout = null;
        let battleCountdownStage = null;
        let battleResolutionTimeout = null;
        let automaticProceedAction = null;

        function runBattleProgressAction(stage, progressId, action) {
            if (gameState.multiplayer && Multiplayer.isHost()) {
                Multiplayer.requestBattleProgress(stage, progressId, action);
                return;
            }
            action();
        }

        function stopBattleCountdown() {
            clearTimeout(battleCountdownTimeout);
            battleCountdownTimeout = null;
            battleCountdownStage = null;
            battleCountdown.classList.add('hidden');
            battleCountdown.innerText = '';
        }

        function cancelBattleProgress() {
            stopBattleCountdown();
            clearTimeout(battleResolutionTimeout);
            battleResolutionTimeout = null;
            btnStartBattle.onclick = null;
            btnProceedBattle.onclick = null;
            automaticProceedAction = null;
            activeBattleProgressId = null;
        }

        function runBattleCountdown(stage, action) {
            stopBattleCountdown();
            battleCountdownStage = stage;
            battleCountdown.classList.remove('hidden');
            const deadline = Date.now() + 6000;
            const tick = () => {
                const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
                battleCountdown.innerText = stage === 'start'
                    ? `Battle starts in ${remaining}s` : `Continuing in ${remaining}s`;
                if (!remaining) {
                    stopBattleCountdown();
                    action();
                    return;
                }
                battleCountdownTimeout = setTimeout(tick, Math.min(1000, deadline - Date.now()));
            };
            tick();
        }

        function prepareAutomaticBattle(action = null) {
            if (!gameState.autoBattles) return;
            if (!gameState.multiplayer) btnStartBattle.classList.add('hidden');
            runBattleCountdown('start', action || (() => btnStartBattle.onclick()));
        }

        function prepareAutomaticProceed(action = null) {
            if (action) automaticProceedAction = action;
            if (!gameState.autoBattles) return;
            if (!gameState.multiplayer) btnProceedBattle.classList.add('hidden');
            stopBattleCountdown();
            battleCountdownStage = 'capture';
            battleCaptureChoicesUpdated();
        }

        function battleCaptureChoicesUpdated() {
            if (battleCountdownStage !== 'capture') return;
            if (gameState.pendingCapture) {
                battleCountdown.innerText = 'Waiting for capture decisions';
                battleCountdown.classList.remove('hidden');
                return;
            }
            runBattleCountdown('proceed',
                automaticProceedAction || (() => btnProceedBattle.onclick()));
        }
        const mergePrompt = document.getElementById('merge-prompt');
        const mergePromptText = document.getElementById('merge-prompt-text');
        const btnMergeConfirm = document.getElementById('btn-merge-confirm');
        const btnMergeCancel = document.getElementById('btn-merge-cancel');
        const pieceTooltip = document.getElementById('piece-tooltip');
        const pieceTooltipUnits = document.getElementById('piece-tooltip-units');
        const provinceFoodControl = document.getElementById('province-food-control');
        const pieceTooltipCount = document.getElementById('piece-tooltip-count');
        const pieceTooltipSelection = document.getElementById('piece-tooltip-selection');
        const btnChooseDestination = document.getElementById('btn-choose-destination');
        const recruitOptions = document.getElementById('castle-recruit-options');
        const siegePopup = document.getElementById('siege-prepare-popup');
        const siegeControl = document.getElementById('siege-prepare-control');
        const requirementsPopup = document.getElementById('purchase-requirements');
        function hideRequirements() {
            requirementsPopup.classList.add('hidden');
        }
        function showRequirements(trigger) {
            if (!trigger) return;
            requirementsPopup.innerHTML = trigger.dataset.requirements;
            requirementsPopup.classList.remove('hidden');
            const rect = trigger.getBoundingClientRect();
            const popup = requirementsPopup.getBoundingClientRect();
            requirementsPopup.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - popup.width - 4))}px`;
            requirementsPopup.style.top = `${rect.top >= popup.height + 4 ? rect.top - popup.height - 4 : Math.min(rect.bottom + 4, window.innerHeight - popup.height - 4)}px`;
        }
        window.addEventListener('pointerover', event => {
            const trigger = event.target.closest('.requirement-trigger');
            if (trigger) showRequirements(trigger);
        });
        window.addEventListener('pointerdown', event => {
            const trigger = event.target.closest('.requirement-trigger');
            if (trigger) showRequirements(trigger);
            else hideRequirements();
        });
        window.addEventListener('pointerout', event => {
            const trigger = event.target.closest('.requirement-trigger');
            if (event.pointerType !== 'touch' && trigger && !trigger.contains(event.relatedTarget)) hideRequirements();
        });
        window.addEventListener('focusin', event => showRequirements(event.target.closest('.requirement-trigger')));
        window.addEventListener('focusout', event => {
            const trigger = event.target.closest('.requirement-trigger');
            if (trigger && !trigger.contains(event.relatedTarget)) hideRequirements();
        });
        let inspectingPiece = false;
        function dismissPieceTooltip() {
            if (pendingBoardLuckyCard?.unitSquare) {
                cancelBoardLuckyCardSelection();
                hintTextEl.innerText = 'Lucky Card target selection cancelled.';
                renderBoard();
                return;
            }
            if (inspectingPiece) {
                inspectingPiece = false;
                pieceTooltip.classList.add('hidden');
                return;
            }
            gameState.tracingPathId = null;
            gameState.pendingPathAction = null;
            pieceTooltip.classList.add('hidden');
            recruitOptions.classList.add('hidden');
            hideRequirements();
            gameState.selectedHeldPiece = null;
            gameState.selectedSquare = null;
            gameState.validMoves = [];
            hintTextEl.innerText = 'Unit selection cancelled. Select a piece to plan another order.';
            renderBoard();
        }
        document.getElementById('btn-close-piece-tooltip').addEventListener('click', dismissPieceTooltip);
        function handlePurchaseClick(event, refresh) {
            const button = event.target.closest('[data-purchase]');
            if (!button || button.disabled || !canEditPlans()) return;
            const action = button.dataset.purchase;
            const targetId = button.dataset.target ?? null;
            const player = gameState.turnIndex + 1;
            if (gameState.multiplayer && !Multiplayer.isHost()) {
                Multiplayer.requestPurchase(action, targetId);
                pieceTooltip.classList.add('hidden');
                hideRequirements();
                return;
            }
            const purchased = action === 'province-food'
                ? typeof targetId === 'string' && /^(?:[0-9]|1[0-5])$/.test(targetId) &&
                    refillProvinceFood(player, Number(targetId))
                : purchaseResourceAction(player, action, targetId);
            if (!purchased) {
                hintTextEl.innerText = 'Purchase rejected. Check the turn, resources, and target requirements.';
                updatePlayerCards();
                if (refresh) refresh();
                return;
            }
            updatePlayerCards();
            renderBoard();
            hideRequirements();
            if (gameState.multiplayer) Multiplayer.syncAlliedState();
            if (refresh) refresh();
        }
        window.addEventListener('click', event => {
            const panel = event.target.closest('.resource-purchases, .lucky-cards');
            if (!panel) return;
            const helpToggle = event.target.closest('[data-lucky-help]');
            if (helpToggle) {
                const catalog = panel.querySelector('.lucky-card-catalog');
                const expanded = catalog.classList.contains('hidden');
                catalog.classList.toggle('hidden', !expanded);
                helpToggle.setAttribute('aria-expanded', String(expanded));
                return;
            }
            handlePurchaseClick(event);
            const select = event.target.closest('[data-lucky-select]');
            if (select && !select.disabled) {
                const player = gameState.turnIndex + 1;
                const card = gameState.luckyCards[player - 1].find(entry => entry.id === select.dataset.luckySelect);
                const targets = panel.querySelector(`[data-lucky-targets="${select.dataset.luckySelect}"]`);
                const expand = pendingBoardLuckyCard?.cardId === select.dataset.luckySelect
                    ? false : targets.classList.contains('hidden');
                const wasSelecting = Boolean(pendingBoardLuckyCard);
                cancelBoardLuckyCardSelection();
                targets.classList.toggle('hidden', !expand);
                select.setAttribute('aria-expanded', String(expand));
                const selectable = card && (luckyBoardTypes.includes(card.type) ||
                    luckyPlayerTypes.includes(card.type) || card.type === 'rally-home');
                if (selectable && expand &&
                    canEditPlans() && canUseLuckyCards(player)) {
                    const count = luckyBoardTypes.includes(card.type) ? getBoardLuckyCardTargets(player, card.type).length :
                        luckyPlayerTypes.includes(card.type) ? getLuckyPlayerTargets(player, card.type).length :
                            getRallyHomeTargets(player).length;
                    if (count) {
                        pendingBoardLuckyCard = { player, cardId: card.id, type: card.type, round: gameState.round };
                        if (luckyBoardTypes.includes(card.type)) boardEl.classList.add('selecting-lucky-target');
                        pieceTooltip.classList.add('hidden');
                        siegePopup.classList.add('hidden');
                        hintTextEl.innerText = luckyBoardTypes.includes(card.type) ? getBoardLuckyCardPrompt(card.type) :
                            `Choose a highlighted ${card.type === 'rally-home' ? 'retreating army' : 'player panel'}. Click the card again or press Escape to cancel.`;
                    } else {
                        hintTextEl.innerText = 'No eligible targets for this Lucky Card.';
                    }
                } else if (selectable && expand) {
                    hintTextEl.innerText = 'Lucky Cards can only be used during unlocked planning.';
                }
                refreshLuckyPlayerTargets();
                if (wasSelecting || pendingBoardLuckyCard) renderBoard();
            }
            const use = event.target.closest('[data-lucky-use]');
            if (!use || !canEditPlans()) return;
            const player = gameState.turnIndex + 1;
            const card = gameState.luckyCards[player - 1].find(entry => entry.id === use.dataset.luckyUse);
            if (!card) return;
            if (pendingBoardLuckyCard) {
                cancelBoardLuckyCardSelection();
                renderBoard();
            }
            const target = ['immobilize', 'burglar', 'sabotage', 'intercept', 'expose-ambition', 'steal-mission-plans', 'spy-plans'].includes(card.type)
                ? Number(use.dataset.luckyTarget) : use.dataset.luckyTarget;
            if (gameState.multiplayer && (!Multiplayer.isHost() || card.type === 'intercept')) {
                Multiplayer.requestLuckyCard(card.id, target);
                return;
            }
            const error = useLuckyCard(player, card.id, target);
            hintTextEl.innerText = error || 'Lucky Card used.';
            if (!error) {
                mergePrompt.classList.add('hidden');
                pieceTooltip.classList.add('hidden');
                updatePlayerCards();
                renderBoard();
                if (gameState.multiplayer) Multiplayer.syncAlliedState();
            }
        });
        function chooseLuckyPanelTarget(event) {
            if (!pendingBoardLuckyCard) return;
            const pending = pendingBoardLuckyCard;
            if (pending.type === 'rally-home') {
                const entry = event.target.closest('[data-lucky-retreat]');
                if (!entry || !isLuckyRetreatTarget(pending.player, entry.dataset.luckyRetreat)) return;
                event.preventDefault();
                event.stopPropagation();
                applyLuckySelection(entry.dataset.luckyRetreat);
            } else if (luckyPlayerTypes.includes(pending.type)) {
                const card = event.target.closest('.player-card');
                const player = Number(card?.id.match(/^card-p(\d+)$/)?.[1]);
                if (!getLuckyPlayerTargets(pending.player, pending.type).includes(player)) return;
                event.preventDefault();
                event.stopPropagation();
                applyLuckySelection(player);
            }
        }
        window.addEventListener('click', chooseLuckyPanelTarget, true);
        window.addEventListener('keydown', event => {
            if ((event.key === 'Enter' || event.key === ' ') &&
                (event.target.matches('[data-lucky-retreat]') || event.target.matches('.lucky-player-target'))) {
                chooseLuckyPanelTarget(event);
            }
        });
        window.addEventListener('click', event => {
            document.querySelectorAll('.lucky-cards[open], .resource-purchases[open], .player-intel[open]').forEach(panel => {
                if (!panel.contains(event.target)) panel.open = false;
            });
        });
        window.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                if (pendingBoardLuckyCard) {
                    cancelBoardLuckyCardSelection();
                    hintTextEl.innerText = 'Lucky Card target selection cancelled.';
                    renderBoard();
                }
                document.querySelectorAll('.lucky-cards[open], .resource-purchases[open], .player-intel[open]').forEach(panel => { panel.open = false; });
            }
        });
        function setPlayerHighlight(player) {
            gameState.playerHighlight = player ? { player, viewer: gameState.turnIndex } : null;
            for (let i = 0; i < PLAYERS.length; i++) {
                document.getElementById(`card-p${i + 1}`).classList.toggle('player-highlight', player === i + 1);
            }
        }
        function highlightFromPlayerCard(event) {
            if (pendingBoardLuckyCard || gameState.phase === 'STARTING_POSITION') return;
            const card = event.target.closest('.player-card');
            if (!card || (event.type === 'keydown' && event.target !== card) ||
                event.target.closest('button, a, input, select, textarea, summary, details, [role="button"]')) return;
            const player = Number(card.id.match(/^card-p(\d+)$/)?.[1]);
            if (!gameState.activePlayers[player - 1] || player === gameState.turnIndex + 1) return;
            if (event.type === 'keydown') event.preventDefault();
            setPlayerHighlight(player);
            renderBoard();
        }
        window.addEventListener('click', highlightFromPlayerCard);
        window.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') highlightFromPlayerCard(event);
        });
        boardEl.addEventListener('click', event => {
            const button = event.target.closest('[data-province-food]');
            if (button && pendingBoardLuckyCard) {
                const square = button.closest('.square');
                if (square) {
                    const index = Array.prototype.indexOf.call(boardEl.children, square);
                    handleSquareClick(...territoryIdToRef(index));
                }
                return;
            }
            if (!button || button.disabled || !canEditPlans()) return;
            const province = Number(button.dataset.provinceFood);
            pieceTooltip.classList.add('hidden');
            hideRequirements();
            if (gameState.multiplayer && !Multiplayer.isHost()) {
                Multiplayer.requestPurchase('province-food', String(province));
                return;
            }
            if (!refillProvinceFood(gameState.turnIndex + 1, province)) {
                hintTextEl.innerText = 'Food refill rejected. Check ownership, food, and the meter.';
                return;
            }
            updatePlayerCards();
            renderBoard();
            if (gameState.multiplayer) Multiplayer.syncAlliedState();
        });
        pieceTooltip.addEventListener('click', event =>
            handlePurchaseClick(event, () => {
                const [r, c] = gameState.selectedSquare;
                showPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
            }));
        document.getElementById('btn-close-siege-prepare').addEventListener('click', () => {
            siegePopup.classList.add('hidden');
            hideRequirements();
        });
        window.addEventListener('click', event => {
            if (!siegePopup.classList.contains('hidden') &&
                !siegePopup.contains(event.target) && !boardEl.contains(event.target)) {
                siegePopup.classList.add('hidden');
                hideRequirements();
            }
            if (pieceTooltip.classList.contains('hidden') || pieceTooltip.contains(event.target) ||
                boardEl.contains(event.target)) return;
            event.stopImmediatePropagation();
            event.preventDefault();
            dismissPieceTooltip();
        }, true);
        window.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !siegePopup.classList.contains('hidden')) {
                siegePopup.classList.add('hidden');
                hideRequirements();
                return;
            }
            if (event.key === 'Escape' && !pieceTooltip.classList.contains('hidden')) {
                dismissPieceTooltip();
            }
        });
        const battleLogEl = document.getElementById('battle-log');
        const combatLogPanel = document.getElementById('combat-log-panel');
        const btnToggleCombatLog = document.getElementById('btn-toggle-combat-log');
        const roundTagEl = document.getElementById('round-tag');
        const hintTextEl = document.getElementById('hint-text');
        let battleTargetSquare = null;
        let tooltipAnchor = null;
        let siegeAnchor = null;
        let customMapPreview = null;
        btnToggleCombatLog.addEventListener('click', () => {
            const isExpanded = btnToggleCombatLog.getAttribute('aria-expanded') === 'true';
            combatLogPanel.classList.toggle('hidden', isExpanded);
            document.querySelector('main').classList.toggle('combat-log-hidden', isExpanded);
            btnToggleCombatLog.setAttribute('aria-expanded', String(!isExpanded));
            btnToggleCombatLog.setAttribute('aria-label', `${isExpanded ? 'Show' : 'Hide'} combat log`);
            btnToggleCombatLog.innerText = isExpanded ? '📜 Show Log' : '📜 Hide Log';
        });
        bindBoardInteractions();

        function updateBattleConnector() {
            if (!battleTargetSquare || clashOverlay.classList.contains('hidden')) return;

            const boardRect = boardEl.getBoundingClientRect();
            const connectorRect = battleConnector.getBoundingClientRect();
            const target = getTerritoryCenter(battleTargetSquare);
            const bounds = getTerritoryMap().bounds;
            const targetX = ((boardRect.left + boardRect.width * (target.x - bounds.left) / bounds.width - connectorRect.left) / connectorRect.width) * 100;
            const targetY = ((boardRect.top + boardRect.height * (target.y - bounds.top) / bounds.height - connectorRect.top) / connectorRect.height) * 100;
            const windowRect = battleWindow.getBoundingClientRect();
            const windowLeft = ((windowRect.left - connectorRect.left) / connectorRect.width) * 100;
            const windowRight = ((windowRect.right - connectorRect.left) / connectorRect.width) * 100;
            const windowTop = ((windowRect.top - connectorRect.top) / connectorRect.height) * 100;
            const windowBottom = ((windowRect.bottom - connectorRect.top) / connectorRect.height) * 100;
            const lineX = Math.max(windowLeft, Math.min(targetX, windowRight));
            const lineY = Math.max(windowTop, Math.min(targetY, windowBottom));

            battleConnectorLine.setAttribute('x1', targetX);
            battleConnectorLine.setAttribute('y1', targetY);
            battleConnectorLine.setAttribute('x2', lineX);
            battleConnectorLine.setAttribute('y2', lineY);
            battleConnectorTarget.setAttribute('cx', targetX);
            battleConnectorTarget.setAttribute('cy', targetY);
        }
        boardEl.addEventListener('board-navigation', () => {
            updateBattleConnector();
            if (tooltipAnchor && !pieceTooltip.classList.contains('hidden')) {
                positionBoardPopup(pieceTooltip, boardEl.children[tooltipAnchor[0] * gameState.boardSize + tooltipAnchor[1]]);
            }
            if (siegeAnchor && !siegePopup.classList.contains('hidden')) {
                positionBoardPopup(siegePopup, boardEl.children[siegeAnchor[0] * gameState.boardSize + siegeAnchor[1]], true);
            }
        });

        // Cancellations resolve in the movement phase, after sally groups have captured the
        // besiegers, so a simultaneous Sally Out still fights the cancelling catapult.
        function applySiegeCancellations(allIntendedMoves) {
            allIntendedMoves.filter(move => move.siegeCancel && !move.invalid).forEach(move => {
                const siege = gameState.sieges.find(entry => entry.id === move.siegeId);
                const attacker = siege && siege.attackers.find(entry =>
                    entry.pieceId === move.pieceId && entry.player === move.player);
                const piece = getPieceByIdAt(...move.from, move.pieceId);
                if (!attacker || !piece || piece.id !== move.pieceId) {
                    move.invalid = true;
                    return;
                }
                siege.attackers = siege.attackers.filter(entry => entry !== attacker);
                if (typeof recordMissionSiegeCancel === 'function') recordMissionSiegeCancel(move, siege);
                const location = isPubliclyVisiblePiece(piece, [move.from])
                    ? `at ${coordsToNotation(...siege.towerSquare)}` : 'out of sight';
                logAction(`🏳️ Player ${move.player} cancelled a siege ${location}.`);
            });
            syncSieges();
        }

        function createSallyGroups(allIntendedMoves) {
            return allIntendedMoves
                .filter(move => move.sallyOut && !move.invalid)
                .map(move => {
                    const siege = gameState.sieges.find(entry => entry.id === move.siegeId);
                    const tower = siege && getPieceAt(...siege.towerSquare);
                    if (!siege || !tower || tower.id !== move.pieceId ||
                        !getCombatContents(tower).some(unit => getUnitType(unit) !== 'r')) {
                        move.invalid = true;
                        return null;
                    }
                    const attackers = siege.attackers.map(attacker => {
                        const piece = getPieceByIdAt(...attacker.sourceSquare, attacker.pieceId);
                        return piece && piece.id === attacker.pieceId ? {
                            player: piece.player,
                            pieceId: piece.id,
                            from: [...attacker.sourceSquare],
                            to: [...attacker.sourceSquare],
                            pieceType: piece.type,
                            contents: getPieceContents(piece),
                            isSallyAttacker: true
                        } : null;
                    }).filter(Boolean);
                    if (!attackers.length) {
                        move.invalid = true;
                        return null;
                    }
                    return {
                        type: 'SALLY',
                        targetSquare: [...siege.towerSquare],
                        siegeId: siege.id,
                        candidates: [
                            ...attackers,
                            {
                                player: tower.player,
                                pieceId: tower.id,
                                from: [...siege.towerSquare],
                                to: [...siege.towerSquare],
                                pieceType: tower.type,
                                contents: getPieceContents(tower).filter(unit => getUnitType(unit) !== 'r'),
                                isSallyDefender: true
                            }
                        ]
                    };
                })
                .filter(Boolean);
        }

        function setBattleTarget(group) {
            battleTargetSquare = group.targetSquare || (group.candidates[0] && group.candidates[0].to);
            battleConnector.classList.remove('hidden');
            requestAnimationFrame(updateBattleConnector);
        }

        function clearBattleTarget() {
            battleTargetSquare = null;
            battleConnector.classList.add('hidden');
        }

        function initializeBattleWindowDrag() {
            let dragState = null;
            battleWindowHeader.addEventListener('pointerdown', event => {
                if (event.button !== 0) return;
                const windowRect = battleWindow.getBoundingClientRect();
                const boardRect = battleWindow.parentElement.getBoundingClientRect();
                battleWindow.style.left = `${windowRect.left - boardRect.left}px`;
                battleWindow.style.top = `${windowRect.top - boardRect.top}px`;
                dragState = {
                    pointerId: event.pointerId,
                    startX: event.clientX,
                    startY: event.clientY,
                    left: windowRect.left - boardRect.left,
                    top: windowRect.top - boardRect.top
                };
                battleWindowHeader.setPointerCapture(event.pointerId);
            });
            battleWindowHeader.addEventListener('pointermove', event => {
                if (!dragState || event.pointerId !== dragState.pointerId) return;
                const boardRect = battleWindow.parentElement.getBoundingClientRect();
                const maxLeft = Math.max(0, boardRect.width - battleWindow.offsetWidth);
                const maxTop = Math.max(0, boardRect.height - battleWindow.offsetHeight);
                const left = Math.max(0, Math.min(maxLeft, dragState.left + event.clientX - dragState.startX));
                const top = Math.max(0, Math.min(maxTop, dragState.top + event.clientY - dragState.startY));
                battleWindow.style.left = `${left}px`;
                battleWindow.style.top = `${top}px`;
                updateBattleConnector();
            });
            const stopDragging = () => { dragState = null; };
            battleWindowHeader.addEventListener('pointerup', stopDragging);
            battleWindowHeader.addEventListener('pointercancel', stopDragging);
            window.addEventListener('resize', updateBattleConnector);
        }

        initializeBattleWindowDrag();

        function randomLevel(random = Math.random, progressionMode = gameState.progressionMode) {
            return progressionMode === 'random' ? 1 + Math.floor(random() * 3) : 0;
        }

        function getNextUnitName(player, type) {
            if (player === REBEL_PLAYER_ID) return `R${type}${Date.now()}_${Math.random()}`;
            const sequence = gameState.nextUnitSequence[player - 1]++;
            return `${PLAYER_CODES[player - 1]}${type}${sequence}`;
        }

        function wait(milliseconds) {
            return new Promise(resolve => setTimeout(resolve, milliseconds));
        }

        async function animatePlannedMovements(allMoves) {
            const animationLayer = document.getElementById('movement-animation-layer');
            animationLayer.innerHTML = '';

            const visibleMoves = getVisibleMovements(allMoves);
            const tokens = [];
            for (const move of visibleMoves) {
                const sourcePiece = move.isUnmerge
                    ? { player: move.player, type: move.pieceType, contents: move.contents }
                    : getPieceByIdAt(...move.from, move.pieceId);
                if (!sourcePiece) continue;

                const kind = getPlanArrowKind(move, visibleMoves);
                const colors = {
                    green: '#22c55e',
                    yellow: '#facc15',
                    red: '#ef4444',
                    blue: '#3b82f6'
                };
                const token = document.createElement('div');
                token.className = `${getPieceClass(sourcePiece)} movement-token`;
                const bounds = getTerritoryMap().bounds;
                const squareSize = 100 / bounds.width;
                token.style.width = `${squareSize}%`;
                token.style.height = `${squareSize}%`;
                const from = getTerritoryCenter(move.from), to = getTerritoryCenter(move.to);
                token.style.left = `${(from.x - bounds.left) * squareSize - squareSize / 2}%`;
                token.style.top = `${(from.y - bounds.top) * squareSize - squareSize / 2}%`;
                token.style.setProperty('--move-x', `${(to.x - from.x) * 100}%`);
                token.style.setProperty('--move-y', `${(to.y - from.y) * 100}%`);
                token.style.transitionDelay = `${Math.min(tokens.length * 35, 140)}ms`;
                token.style.boxShadow = `0 0 14px ${colors[kind]}`;
                const transit = getPieceContents(sourcePiece).find(isRiverTransitioning)?.riverTransit;
                token.innerHTML = (transit ? getRiverTransitionIcon(transit.phase) : null) ||
                    (isWaterBiome(getBiome(...move.from)) ? PIECE_SVGS.boat : PIECE_SVGS[sourcePiece.type]);
                const captive = getPieceContents(sourcePiece).find(isPrisoner);
                if (captive) token.innerHTML += prisonerChain(captive);
                const mercenary = getPieceContents(sourcePiece).find(isMercenary);
                if (mercenary) token.innerHTML += mercenaryBadge(mercenary);
                animationLayer.appendChild(token);
                tokens.push(token);
            }
            if (!tokens.length) return;

            const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            const movementDuration = reducedMotion ? 0 : 520;
            await new Promise(resolve => requestAnimationFrame(() => {
                tokens.forEach(token => token.classList.add('movement-token-moving'));
                resolve();
            }));
            await wait(movementDuration + Math.min((tokens.length - 1) * 35, 140));
            tokens.forEach(token => {
                token.style.transitionDelay = '0ms';
                token.style.opacity = '0';
            });
            if (!reducedMotion) await wait(180);
            tokens.forEach(token => {
                token.remove();
            });
        }

        function startNewGame(selectedPlayers, customBoard = null, boardSize = gameState.boardSize, seed = null,
            customMap = null, startingPosition = 'corner', startingArmy = gameState.startingArmy) {
            cancelBattleProgress();
            PlanningTimer.stop();
            gameState.mercenaryContracts = [];
            gameState.mercenaryAuction = null;
            gameState.nextMercenaryAuctionId = 1;
            gameState.mercenaryPlanRevisions = Array(PLAYERS.length).fill(0);
            gameState.activePlayers = selectedPlayers;
            gameState.startingPosition = customBoard ? 'custom' : startingPosition;
            gameState.startingArmy = startingArmy;
            gameState.capitalTowerIds = Array(PLAYERS.length).fill(null);
            gameState.horde = Array(PLAYERS.length).fill(false);
            gameState.startingProvinces = Array(PLAYERS.length).fill(null);
            gameState.startingProvinceExtras = Array.from({ length: PLAYERS.length }, () => []);
            gameState.startingConfirmed = Array(PLAYERS.length).fill(false);
            btnEditNames.classList.remove('hidden');
            initBoard(customBoard, boardSize, seed, customMap);
            gameState.turnIndex = gameState.activePlayers.findIndex(isSelected => isSelected);
            startingPositionPlayer = gameState.turnIndex;
            gameState.round = 1;
            gameState.phase = gameState.startingPosition === 'agreement' ? 'STARTING_POSITION' : 'PLANNING';
            gameState.provinceFood = Array(16).fill(null);
            gameState.provinceFoodOwners = Array(16).fill(null);
            gameState.lastProvinceFoodRound = null;
            reconcileProvinceFood();
            gameState.plans = Array.from({ length: PLAYERS.length }, () => []);
            gameState.movementPaths = Array.from({ length: PLAYERS.length }, () => []);
            gameState.botGoalAssignments = Array.from({ length: PLAYERS.length }, () => []);
            gameState.tracingPathId = null;
            gameState.pendingPathAction = null;
            gameState.playerHighlight = null;
            gameState.diplomacy = createDiplomacyState();
            gameState.resourceTrades = [];
            gameState.nextResourceTradeId = 1;
            gameState.builderProgress = Array.from({ length: PLAYERS.length }, () => ({ castles: [], resources: [] }));
            document.getElementById('resource-trade-modal').classList.add('hidden');
            document.getElementById('resource-trade-request-modal').classList.add('hidden');
            gameState.pendingSpoils = null;
            document.getElementById('allied-spoils-modal').classList.add('hidden');
            gameState.selectedSquare = null;
            gameState.validMoves = [];
            gameState.lockedPieceIds = new Set();
            gameState.pendingMerge = null;
            gameState.selectedHeldPiece = null;
            gameState.pendingTransfer = null;
            gameState.retreating = Array.from({ length: PLAYERS.length }, () => []);
            gameState.deadPieces = Array.from({ length: PLAYERS.length }, () => []);
            gameState.executionCounts = Array(PLAYERS.length).fill(0);
            gameState.sieges = [];
            gameState.pendingCapture = null;
            gameState.captureRecipient = null;
            renderCaptureChoices();
            gameState.nextUnitSequence = Array(PLAYERS.length).fill(1);
            if (gameState.phase === 'STARTING_POSITION') {
                gameState.objectives = Array.from({ length: PLAYERS.length }, () => []);
                gameState.scores = Array(PLAYERS.length).fill(0);
                gameState.missionBatches = Array(PLAYERS.length).fill(null);
                gameState.missionPoints = Array(PLAYERS.length).fill(0);
            } else {
                initializeCapitals();
                initializeObjectives();
                if (typeof initializeMissions === 'function') initializeMissions();
            }
            btnMergeConfirm.innerText = 'Merge';

            battleLogEl.innerHTML = `
                <div class="log-item" style="color: var(--text-muted); text-align: center;">
                    Match Initialized! ${gameState.boardSize ** 2} Voronoi territories in 16 provinces. Map seed: ${gameState.mapSeed}.
                    Secretly plan multi-piece moves.
                </div>
            `;
            document.getElementById('map-seed-display').innerText = `Map seed: ${gameState.mapSeed}`;

            document.getElementById('gameover-modal').classList.add('hidden');
            clashOverlay.classList.add('hidden');
            clearBattleTarget();
            mergePrompt.classList.add('hidden');
            renderRetreatTable();

            updatePlayerCards();
            renderBoard();
            renderStartingPositionSelection();
            PlanningTimer.start();
        }

        function showCustomSetup(selectedPlayers, setupBoard = null, setupMap = null) {
            const planningTime = PlanningTimer.readSettings('mp-');
            if (planningTime === null) return;
            PlanningTimer.stop();
            gameState.planningTimeSeconds = planningTime;
            gameState.activePlayers = selectedPlayers;
            gameState.provinceDistribution = setupMap ? setupMap.provinceDistribution || 'legacy'
                : document.getElementById('mp-province-distribution').value;
            gameState.provinceSizeVariety = setupMap ? setupMap.provinceSizeVariety || 'same'
                : document.getElementById('mp-province-size-variety').value;
            gameState.seaEnabled = setupMap ? setupMap.seaEnabled ?? false
                : document.getElementById('mp-sea-enabled').checked;
            gameState.seaShape = setupMap ? setupMap.seaShape || 'island'
                : document.getElementById('mp-sea-shape').value;
            gameState.mapShape = setupMap ? setupMap.mapShape || 'square'
                : setupBoard ? 'square' : document.getElementById('mp-map-shape').value || 'square';
            document.getElementById('custom-map-shape').value = gameState.mapShape;
            if (setupBoard) gameState.boardSize = setupBoard.length;
            gameState.customSetupBoard = setupBoard || createEmptySetupBoard();
            gameState.nextUnitSequence = Array(PLAYERS.length).fill(1);
            gameState.customSetupPlayer = selectedPlayers.findIndex(Boolean);
            gameState.customSetupType = 'p';
            document.getElementById('custom-edit-tool').value = 'piece';
            document.querySelectorAll('.custom-piece-option').forEach(button =>
                button.classList.toggle('selected', button.dataset.pieceType === 'p'));
            gameState.fogSight = document.getElementById('mp-fog-sight').value;
            gameState.resourceMode = document.getElementById('mp-resource-mode').value;
            gameState.resourceBalance = document.getElementById('mp-resource-balance').value;
            gameState.resourceProductionInterval = Number(document.getElementById(
                'mp-resource-production-interval').value || 1);
            gameState.resourceCapitals = gameState.resourceMode === '16' || document.getElementById(
                'mp-resource-capitals').checked;
            btnConfirmCustomSetup.innerText = 'Use Placement';
            document.getElementById('custom-map-seed').value =
                setupMap?.mapSeed || document.getElementById('mp-map-seed').value.trim() || createRandomMapSeed();
            customSetupStatusEl.innerText = 'Sandbox: place any pieces, paint terrain, and add resources with custom probabilities.';
            renderCustomSetupPlayers();
            initializeCustomSeaSettings(setupMap, Boolean(setupBoard));
            invalidateCustomMapPreview();
            if (setupMap) {
                ensureCustomMap(setupMap);
                refreshCustomMapPreview();
            }
            customSetupModal.classList.remove('hidden');
            updateCustomMapPreviewControls();
            renderSavedSetups(customSavedSetupListEl, true);
        }

        function confirmCustomSetup() {
            ensureCustomMap();
            if (refreshCustomMapPreview() === false) return;
            const gateError = getInvalidCastleGateMessage(customMapPreview.starting.board);
            if (gateError) {
                customSetupStatusEl.innerText = gateError;
                return;
            }
            Multiplayer.confirmSetup();
        }

        function getCustomMapSignature(seed) {
            return JSON.stringify({
                players: gameState.activePlayers,
                boardSize: gameState.boardSize,
                provinceDistribution: gameState.provinceDistribution,
                provinceSizeVariety: gameState.provinceSizeVariety,
                seaEnabled: gameState.seaEnabled,
                seaShape: gameState.seaShape,
                mapShape: gameState.mapShape,
                progression: gameState.progressionMode,
                resources: gameState.resourceMode,
                resourceBalance: gameState.resourceBalance,
                resourceCapitals: gameState.resourceCapitals,
                board: gameState.customSetupBoard,
                map: customMapPreview?.starting,
                seed
            });
        }

        function updateCustomMapPreviewControls() {
            btnConfirmCustomSetup.disabled = false;
        }

        function invalidateCustomMapPreview() {
            customMapPreview = null;
            renderCustomSetupBoard();
            document.getElementById('custom-map-preview').innerHTML = '';
            document.getElementById('custom-map-preview-status').innerText =
                'Generate a map, or start painting a blank sandbox map.';
            updateCustomMapPreviewControls();
        }

        function ensureCustomMap(map = null) {
            if (!map && customMapPreview) return;
            const seedInput = document.getElementById('custom-map-seed');
            const seed = seedInput.value.trim() || createRandomMapSeed();
            seedInput.value = seed;
            const geometry = getTerritoryMap(gameState.boardSize, seed, gameState.provinceDistribution || 'legacy',
                gameState.provinceSizeVariety || 'same', false, gameState.seaShape || 'island', gameState.mapShape || 'square');
            const starting = createStartingBoard(gameState.activePlayers, gameState.boardSize,
                seed, gameState.customSetupBoard, gameState.progressionMode, gameState.resourceMode,
                gameState.resourceBalance, gameState.resourceCapitals, map || {
                    biomes: Array.from({ length: gameState.boardSize }, (_, r) =>
                        Array.from({ length: gameState.boardSize }, (_, c) =>
                            geometry.provinceCells[r * gameState.boardSize + c] < 0 ? 'sea' : 'plains')),
                    provinceResources: Array.from({ length: 16 }, () => []),
                    seaEnabled: gameState.seaEnabled, seaShape: gameState.seaShape,
                    mapShape: gameState.mapShape, mapSeed: seed,
                    provinceDistribution: gameState.provinceDistribution, provinceSizeVariety: gameState.provinceSizeVariety
                });
            starting.provinceResources = starting.provinceResources.map((entry, province) =>
                getProvinceResources(starting.provinceResources, province).map(resource => {
                    const [row, column] = getResourcePosition(resource, province,
                        gameState.boardSize, starting.biomes,
                        getTerritoryMap(gameState.boardSize, seed));
                    return { ...resource, row, column };
                }));
            customMapPreview = { seed, starting };
        }

        function refreshCustomMapPreview() {
            if (customMapPreview) {
                const seed = document.getElementById('custom-map-seed').value.trim();
                if (seed !== customMapPreview.seed && gameState.mapShape === 'irregular-mainland') {
                    document.getElementById('custom-map-preview-status').innerText =
                        'Generate a new map for the changed seed before editing, saving, or confirming.';
                    btnConfirmCustomSetup.disabled = true;
                    return false;
                }
                if (seed !== customMapPreview.seed && gameState.provinceDistribution === 'realistic') {
                    const map = getTerritoryMap(gameState.boardSize, seed);
                    const resources = Array.from({ length: 16 }, () => []);
                    customMapPreview.starting.provinceResources.forEach((_, province) => {
                        for (const resource of getProvinceResources(customMapPreview.starting.provinceResources, province)) {
                            resources[getProvinceIndex(resource.row, resource.column,
                                gameState.boardSize, map)].push(resource);
                        }
                    });
                    customMapPreview.starting.provinceResources = resources;
                }
                customMapPreview.starting = createStartingBoard(gameState.activePlayers,
                    gameState.boardSize, seed, gameState.customSetupBoard,
                    gameState.progressionMode, gameState.resourceMode, gameState.resourceBalance,
                    gameState.resourceCapitals, customMapPreview.starting);
                customMapPreview.seed = seed;
                customMapPreview.signature = getCustomMapSignature(seed);
                renderMapPreview(document.getElementById('custom-map-preview'),
                    customMapPreview.starting, gameState.boardSize);
                document.getElementById('custom-map-preview-status').innerText =
                    getInvalidCastleGateMessage(customMapPreview.starting.board) ||
                    'Sandbox map ready. Placement and map edits are preserved when starting or saving.';
            }
            renderCustomSetupBoard();
            updateCustomMapPreviewControls();
            return true;
        }

        function generateCustomMapPreview() {
            if (customMapPreview && !window.confirm('Replace the current terrain and resources with a newly generated map? Pieces will be kept.')) return;
            const seedInput = document.getElementById('custom-map-seed');
            const seed = seedInput.value.trim() || createRandomMapSeed();
            seedInput.value = seed;
            document.getElementById('mp-map-seed').value = seed;
            let starting;
            try {
                starting = createStartingBoard(
                    gameState.activePlayers, gameState.boardSize, seed, gameState.customSetupBoard,
                    gameState.progressionMode, gameState.resourceMode, gameState.resourceBalance,
                    gameState.resourceCapitals, null, gameState.startingPosition, gameState.startingArmy,
                    gameState.startingProvinceCount, gameState.provinceDistribution,
                    gameState.provinceSizeVariety, gameState.riversEnabled,
                    gameState.seaEnabled, gameState.seaShape, gameState.mapShape);
            } catch (error) {
                if (!(error instanceof ResourceBalanceError || error instanceof ProvinceGenerationError)) throw error;
                document.getElementById('custom-map-preview-status').innerText = error.message;
                updateCustomMapPreviewControls();
                return;
            }
            renderMapPreview(document.getElementById('custom-map-preview'), starting, gameState.boardSize);
            ensureCustomMap(starting);
            refreshCustomMapPreview();
            document.getElementById('custom-map-preview-status').innerText =
                'Preview ready. Confirming placement will use this exact terrain and seed.';
            updateCustomMapPreviewControls();
        }

        function cleanPlayerName(value, index) {
            return String(value || '').replace(/[<>]/g, '').trim().slice(0, 16) || PLAYERS[index].colorName;
        }

        function showPlayerNamesEditor() {
            playerNamesEditor.innerHTML = '';
            const index = Multiplayer.getMyIndex();
            document.getElementById('player-names-help').innerText = 'Change the name shown for you in this room.';
            const label = document.createElement('label');
            label.style.color = PLAYERS[index].color;
            label.innerText = `Player ${index + 1} (${PLAYERS[index].colorName})`;
            const input = document.createElement('input');
            input.type = 'text';
            input.maxLength = 16;
            input.dataset.playerNameEditor = String(index + 1);
            input.value = PLAYERS[index].name;
            input.setAttribute('aria-label', `Player ${index + 1} name`);
            label.appendChild(input);
            playerNamesEditor.appendChild(label);
            playerNamesModal.classList.remove('hidden');
            playerNamesEditor.querySelector('input').focus();
        }

        function savePlayerNames() {
            playerNamesEditor.querySelectorAll('input').forEach(input => {
                const index = Number(input.dataset.playerNameEditor) - 1;
                const name = cleanPlayerName(input.value, index);
                Multiplayer.renameMyPlayer(name);
            });
            playerNamesModal.classList.add('hidden');
            updatePlayerCards();
            renderBoard();
        }

        function canEditPlans() {
            return gameState.phase === 'PLANNING' &&
                !isMercenaryActionBlocked(gameState.turnIndex + 1) &&
                !PlanningTimer.expired() &&
                !Multiplayer.isPendingCommit();
        }

        function showBlacksmithUnitPanel(r, c, targets) {
            const player = pendingBoardLuckyCard.player;
            const piece = getPieceAt(r, c, player);
            if (!piece) return;
            const eligibleIds = new Set(targets.map(({ unit }) => unit.id));
            inspectingPiece = false;
            pieceTooltipSelection.classList.add('hidden');
            provinceFoodControl.classList.add('hidden');
            recruitOptions.classList.add('hidden');
            btnStormCastle.hidden = true;
            btnCancelSiege.hidden = true;
            btnSallyOut.hidden = true;
            pieceTooltipUnits.innerHTML = getPieceContents(piece).map(unit => {
                const eligible = eligibleIds.has(unit.id);
                const label = `${getUnitDisplayName(unit)}: ${eligible ? 'Upgrade armour for free' : 'Not eligible for a free armour upgrade'}`;
                return `<span class="held-piece-entry"><span class="held-piece-top"><button type="button" class="held-piece-button ${getUnitDisplayClass(unit, player)}${eligible ? ' lucky-upgrade-target' : ''}" data-lucky-armour-unit="${escapeHtml(unit.id)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"${eligible ? '' : ' disabled'}>${PIECE_SVGS[unit.type]}${pawnWeaponBadge(unit)}${prisonerChain(unit)}${mercenaryBadge(unit)}</button></span>${!isPrisoner(unit) ? `<span class="unit-levels">${['0', 'I', 'II', 'III'][getUnitLevel(unit, 'experience')]} 🛡️${getUnitLevel(unit, 'armour')}</span>` : ''}</span>`;
            }).join('');
            pendingBoardLuckyCard.unitSquare = [r, c];
            hintTextEl.innerText = 'Choose a highlighted unit to upgrade its armour. Press Escape to cancel.';
            positionPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
        }

        function luckyBoardTargetValue(type, target) {
            if (['watchtower', 'sabotage', 'rebel-pawn'].includes(type)) return target.id;
            if (type === 'bishop-invisibility') return target.unit.id;
            if (type === 'builders-tax-cut') return `${target.action}:${target.unit.id}`;
            return target.piece.id;
        }

        function showLuckyTargetChoices(r, c, targets) {
            const type = pendingBoardLuckyCard.type;
            pieceTooltipSelection.classList.add('hidden');
            provinceFoodControl.classList.add('hidden');
            recruitOptions.classList.add('hidden');
            btnStormCastle.hidden = true;
            btnCancelSiege.hidden = true;
            btnSallyOut.hidden = true;
            pieceTooltipUnits.innerHTML = targets.map(target => {
                const unit = type === 'bishop-invisibility' || type === 'builders-tax-cut'
                    ? target.unit : null;
                const piece = target.piece;
                const label = unit ? getUnitName(unit) : `${PLAYERS[piece.player - 1].name} ${getPieceLabel(piece.type)}`;
                const icon = unit ? getUnitType(unit) : piece.type;
                const color = unit ? getUnitDisplayClass(unit, piece?.player || pendingBoardLuckyCard.player) : PLAYERS[piece.player - 1].class;
                return `<span class="held-piece-entry"><button type="button" class="held-piece-button lucky-upgrade-target ${color}" data-lucky-choice="${escapeHtml(String(luckyBoardTargetValue(type, target)))}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${PIECE_SVGS[icon]}</button></span>`;
            }).join('');
            pendingBoardLuckyCard.unitSquare = [r, c];
            hintTextEl.innerText = 'Choose a highlighted target. Press Escape to cancel.';
            positionPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
        }

        function handleLuckyTargetChoice(event) {
            const button = event.target.closest('[data-lucky-choice]');
            if (!button || !pendingBoardLuckyCard?.unitSquare) return false;
            const [r, c] = pendingBoardLuckyCard.unitSquare;
            const targets = getPendingBoardLuckyCardTargets();
            if (!pendingBoardLuckyCard) { renderBoard(); return true; }
            const target = targets.find(entry => entry.row === r && entry.column === c &&
                String(luckyBoardTargetValue(pendingBoardLuckyCard.type, entry)) === button.dataset.luckyChoice);
            if (!target) {
                hintTextEl.innerText = 'That target is no longer eligible. Choose another highlighted target.';
                pieceTooltip.classList.add('hidden');
                pendingBoardLuckyCard.unitSquare = null;
                renderBoard();
                return true;
            }
            event.stopPropagation();
            applyLuckySelection(luckyBoardTargetValue(pendingBoardLuckyCard.type, target));
            return true;
        }

        function refreshBlacksmithUnitPanel(targets) {
            if (pendingBoardLuckyCard?.type !== 'blacksmith-gift' || !pendingBoardLuckyCard.unitSquare) return;
            const [r, c] = pendingBoardLuckyCard.unitSquare;
            const matches = targets.filter(target => target.row === r && target.column === c);
            if (matches.length) {
                showBlacksmithUnitPanel(r, c, matches);
            } else {
                pieceTooltip.classList.add('hidden');
                pendingBoardLuckyCard.unitSquare = null;
                hintTextEl.innerText = 'No eligible units remain in that Castle. Choose another highlighted Castle.';
            }
        }

        pieceTooltipUnits.addEventListener('click', event => {
            if (handleLuckyTargetChoice(event)) return;
            const button = event.target.closest('[data-lucky-armour-unit]');
            if (!button || button.disabled || pendingBoardLuckyCard?.type !== 'blacksmith-gift' ||
                !pendingBoardLuckyCard.unitSquare) return;
            event.stopPropagation();
            const [r, c] = pendingBoardLuckyCard.unitSquare;
            const targets = getPendingBoardLuckyCardTargets();
            if (!pendingBoardLuckyCard) {
                hintTextEl.innerText = 'Lucky Card selection is no longer available.';
                renderBoard();
                return;
            }
            const target = targets.find(entry => entry.row === r && entry.column === c &&
                entry.unit.id === button.dataset.luckyArmourUnit);
            if (!target) {
                hintTextEl.innerText = 'That unit is no longer eligible for an armour upgrade.';
                const remaining = targets.filter(entry => entry.row === r && entry.column === c);
                if (remaining.length) {
                    showBlacksmithUnitPanel(r, c, remaining);
                    hintTextEl.innerText = 'That unit is no longer eligible. Choose another highlighted unit.';
                } else {
                    pieceTooltip.classList.add('hidden');
                    pendingBoardLuckyCard.unitSquare = null;
                }
                renderBoard();
                return;
            }
            const { player, cardId } = pendingBoardLuckyCard;
            cancelBoardLuckyCardSelection();
            if (gameState.multiplayer && !Multiplayer.isHost()) {
                Multiplayer.requestLuckyCard(cardId, `armour:${target.unit.id}`);
                hintTextEl.innerText = 'Blacksmith Gift upgrade requested.';
            } else {
                const error = useLuckyCard(player, cardId, `armour:${target.unit.id}`);
                hintTextEl.innerText = error || 'Blacksmith Gift used.';
                if (!error) {
                    mergePrompt.classList.add('hidden');
                    updatePlayerCards();
                    if (gameState.multiplayer) Multiplayer.syncAlliedState();
                }
            }
            renderBoard();
        });

        function showPieceTooltip(r, c, square) {
            const piece = getPieceByIdAt(r, c, gameState.selectedPieceId) ||
                getPieceAt(r, c, gameState.turnIndex + 1);
            if (!piece) return;
            if (isEliminatedPiece(piece) || piece.player !== gameState.turnIndex + 1 || !canEditPlans()) {
                pieceTooltip.classList.add('hidden');
                hintTextEl.innerText = "You can only unmerge or transfer your own pieces during your turn.";
                return;
            }

            inspectingPiece = false;
            pieceTooltipSelection.classList.remove('hidden');
            const pendingIndices = getPendingHeldIndices(piece, gameState.plans[gameState.turnIndex]);
            const contents = getPieceContents(piece);
            const selectedIds = new Set();
            gameState.selectedHeldPiece = null;
            gameState.validMoves = [];
            pieceTooltipCount.innerText = '0 selected';
            btnChooseDestination.disabled = true;
            const siege = getSiegeAtSquare([r, c]);
            const attackerSiege = getSiegeForAttacker(piece.id);
            recruitOptions.classList.add('hidden');
            btnStormCastle.hidden = !attackerSiege ||
                !getReadySiegeAssault(piece, [r, c], attackerSiege.towerSquare);
            btnCancelSiege.hidden = !attackerSiege;
            btnSallyOut.hidden = !(siege && contents.some(unit => !isPrisoner(unit) && getUnitType(unit) !== 'r'));
            btnSallyOut.disabled = isPlayerImmobilized(piece.player);
            pieceTooltipUnits.innerHTML = contents
                .map((unit, index) => `<span class="held-piece-entry${getUnitType(unit) === 'r' && !isPrisoner(unit) ? ' held-tower-entry' : ''}"><span class="held-piece-top">
                    ${getUnitType(unit) === 'r' && !isPrisoner(unit) ? `<button type="button" class="castle-recruit-button" data-recruit-index="${index}" aria-label="Recruit units">+</button>` : ''}
                    <button class="held-piece-button ${getUnitDisplayClass(unit, piece.player)}${pendingIndices.has(index) ? ' pending' : ''}${unit.type === 'r' ? ' disabled' : ''}" data-held-index="${index}" title="${getUnitDisplayName(unit)}: ${unit.type === 'r' ? 'Tower' : 'Unmerge'}" aria-label="${getUnitDisplayName(unit)}">${PIECE_SVGS[unit.type]}${pawnWeaponBadge(unit)}${prisonerChain(unit)}${mercenaryBadge(unit)}</button>
                    </span>
                    ${!isPrisoner(unit) ? `<span class="unit-levels" title="${escapeHtml(`${getUnitName(unit)} · ${getUnitStats(unit)}`)}">
                        <span class="experience-level">${['0', 'I', 'II', 'III'][getUnitLevel(unit, 'experience')]}</span> 🛡️${getUnitLevel(unit, 'armour')}${getRoutedStacks(unit) ? ` · ⚑${getRoutedStacks(unit)} (${unit.routedUntilRound - gameState.round})` : ''}
                    </span>` : ''}
                    ${!isPrisoner(unit) && !isMercenary(unit) && isTowerPiece(piece)
                        ? getUnitType(unit) === 'r'
                            ? renderPurchaseControl(piece.player, 'castle', unit.id, 'Upgrade Castle', 'castle-upgrade-button', '<svg class="castle-wall-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h4v3h3V5h6v3h3V5h4v15H2z"/><path d="M2 13h20M8 8v5m8-5v5M6 13v7m12-7v7"/></svg><span class="upgrade-plus">+</span>')
                            : renderPurchaseControl(piece.player, 'armour', unit.id, `Upgrade armour for ${getUnitName(unit)}`, 'armor-upgrade-button', '🛡️<span class="upgrade-plus">+</span>')
                        : ''}
                    ${isPrisoner(unit) ? `<button class="prisoner-action-button" data-prisoner-index="${index}" data-action="execute" title="Plan execution of ${escapeHtml(getUnitName(unit))}" aria-label="Execute ${escapeHtml(getUnitName(unit))}">${PRISONER_EXECUTE_SVG}</button><button class="prisoner-action-button" data-prisoner-index="${index}" data-action="release" title="Plan release of ${escapeHtml(getUnitName(unit))}" aria-label="Release ${escapeHtml(getUnitName(unit))}">${PRISONER_RELEASE_SVG}</button>` : ''}
                </span>`)
                .join('');
            const province = getProvinceIndex(r, c, gameState.boardSize);
            const showFoodControl = isTowerPiece(piece) && gameState.provinceFoodOwners[province] === piece.player;
            provinceFoodControl.classList.toggle('hidden', !showFoodControl);
            provinceFoodControl.innerHTML = '';
            if (showFoodControl) {
                const level = gameState.provinceFood[province];
                const label = `Province food ${level}/6. Add 1 step for 1 Food.`;
                provinceFoodControl.title = label;
                provinceFoodControl.innerHTML = `<button type="button" class="province-food-refill" data-purchase="province-food" data-target="${province}" aria-label="${label}" title="${label}"${canRefillProvinceFood(piece.player, province) ? '' : ' disabled'}><svg viewBox="0 0 32 32" aria-hidden="true"><path class="grain-bag" d="M11 3c2 1 3 1 5 0s3 1 5 0l-2 6c5 2 8 6 8 12v5c0 2-1 3-3 3H8c-2 0-3-1-3-3v-5c0-6 3-10 8-12z"/><path class="grain-detail" d="M12 9h8M16 13v11m0-7c-2 0-3-1-3-3m3 6c-2 0-3-1-3-3m3 1c2 0 3-1 3-3m-3 6c2 0 3-1 3-3"/><path class="grain-arrow" d="M25 14V5m-4 4 4-4 4 4"/></svg></button><span class="province-food-count" aria-hidden="true">${level}/6</span>`;
            }
            pieceTooltip.querySelectorAll('.held-piece-button').forEach((button, index) => {
                const reason = getHeldSelectionUnavailableReason(piece, contents[index], [r, c]);
                button.disabled = Boolean(reason);
                button.classList.toggle('disabled', Boolean(reason));
                button.setAttribute('aria-pressed', 'false');
                button.title = `${getUnitName(contents[index])}: ${reason || 'Select or deselect unit'}`;
            });
            btnChooseDestination.onclick = () => {
                if (!canEditPlans() || !selectedIds.size) return;
                const units = contents.filter(unit => selectedIds.has(unit.id));
                if (units.some(unit => getHeldSelectionUnavailableReason(piece, unit, [r, c]))) {
                    dismissPieceTooltip();
                    hintTextEl.innerText = 'Selection is no longer available. Reopen the unit list.';
                    return;
                }
                gameState.selectedHeldPiece = {
                    from: [r, c], sourceId: piece.id, unitIds: units.map(unit => unit.id)
                };
                gameState.selectedSquare = [r, c];
                gameState.validMoves = getAdjacentMoves(r, c)
                    .filter(destination => isPassableSquare(...destination) &&
                        isTowerGateMove([r, c], destination) &&
                        canUnitsEnterSquare(units, destination, piece.player))
                    .filter(destination => {
                        const target = getVisiblePiece(...destination, piece.player);
                        return !target || target.player === piece.player || !isTowerPiece(target);
                    });
                pieceTooltip.classList.add('hidden');
                hintTextEl.innerText = `${units.length} unit(s) selected. Choose an adjacent square to move, transfer, or attack as a group.`;
                renderBoard();
            };
            renderBoard();
            positionPieceTooltip(r, c, square);

            pieceTooltip.querySelectorAll('.held-piece-button').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.stopPropagation();
                    if (!canEditPlans()) return;
                    const heldUnit = contents[Number(button.dataset.heldIndex)];
                    const reason = getHeldSelectionUnavailableReason(piece, heldUnit, [r, c]);
                    if (reason) {
                        hintTextEl.innerText = reason;
                        return;
                    }
                    if (selectedIds.has(heldUnit.id)) selectedIds.delete(heldUnit.id);
                    else selectedIds.add(heldUnit.id);
                    button.classList.toggle('selected', selectedIds.has(heldUnit.id));
                    button.setAttribute('aria-pressed', String(selectedIds.has(heldUnit.id)));
                    pieceTooltipCount.innerText = `${selectedIds.size} selected`;
                    btnChooseDestination.disabled = !selectedIds.size;
                });
            });
            pieceTooltip.querySelectorAll('.prisoner-action-button').forEach(button => {
                button.addEventListener('click', event => {
                    event.stopPropagation();
                    if (!canEditPlans()) return;
                    const unit = contents[Number(button.dataset.prisonerIndex)];
                    if (!managePrisoner(piece.player, unit.id, button.dataset.action)) {
                        hintTextEl.innerText = "Prisoner action rejected. Cancel that prisoner's unmerge or transfer plan first.";
                        return;
                    }
                    hintTextEl.innerText = `${button.dataset.action === 'execute' ? 'Execution' : 'Release'} queued for ${getUnitName(unit)}; it will resolve before movement.`;
                    pieceTooltip.classList.add('hidden');
                    gameState.selectedSquare = null;
                    gameState.selectedHeldPiece = null;
                    gameState.validMoves = [];
                    renderBoard();
                });
            });
            pieceTooltip.querySelectorAll('.castle-recruit-button').forEach(button => {
                button.addEventListener('click', event => {
                    event.stopPropagation();
                    const unit = contents[Number(button.dataset.recruitIndex)];
                    const target = `castle:${unit.id}`;
                    recruitOptions.innerHTML = ['horse', ...Object.keys(PAWN_PURCHASE_OPTIONS)].map(action =>
                        renderPurchaseControl(piece.player, action, target,
                            action === 'horse' ? 'Recruit horse' : `Recruit ${PAWN_PURCHASE_OPTIONS[action].label}`,
                            `recruit-purchase-button ${getUnitDisplayClass(unit, piece.player)}`,
                            `${PIECE_SVGS[action === 'horse' ? 'n' : 'p']}${action === 'horse' ? '' : pawnWeaponBadge({ type: 'p', pawnWeapon: PAWN_PURCHASE_OPTIONS[action].pawnWeapon })}<span class="recruit-plus">+</span>`)).join('');
                    recruitOptions.classList.toggle('hidden');
                    if (!recruitOptions.classList.contains('hidden')) {
                        recruitOptions.classList.toggle('opens-above',
                            pieceTooltip.offsetTop + pieceTooltip.offsetHeight + recruitOptions.offsetHeight > pieceTooltip.parentElement.clientHeight);
                    }
                });
            });
        }

        function positionPieceTooltip(r, c, square) {
            const anchor = boardEl.children[r * gameState.boardSize + c] || square;
            tooltipAnchor = [r, c];
            pieceTooltip.classList.remove('hidden');
            positionBoardPopup(pieceTooltip, anchor);
        }

        function showInspectedPieceTooltip(piece, r, c) {
            inspectingPiece = true;
            pieceTooltipSelection.classList.add('hidden');
            provinceFoodControl.classList.add('hidden');
            recruitOptions.classList.add('hidden');
            btnStormCastle.hidden = true;
            btnCancelSiege.hidden = true;
            btnSallyOut.hidden = true;
            pieceTooltipUnits.innerHTML = getPieceContents(piece).map(unit =>
                `<span class="held-piece-entry"><span class="held-piece-top"><span class="held-piece-button inspected-unit ${getUnitDisplayClass(unit, piece.player)}" title="${escapeHtml(`${getUnitDisplayName(unit)} · ${getUnitStats(unit)}`)}" aria-label="${escapeHtml(getUnitDisplayName(unit))}">${PIECE_SVGS[unit.type]}${pawnWeaponBadge(unit)}${prisonerChain(unit)}${mercenaryBadge(unit)}</span></span>${!isPrisoner(unit) ? `<span class="unit-levels">${['0', 'I', 'II', 'III'][getUnitLevel(unit, 'experience')]} 🛡️${getUnitLevel(unit, 'armour')}</span>` : ''}</span>`
            ).join('');
            positionPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
        }

        btnStormCastle.onclick = () => {
            if (!canEditPlans() || !gameState.selectedSquare) return;
            const piece = getPieceAt(...gameState.selectedSquare, gameState.turnIndex + 1);
            const siege = piece && getSiegeForAttacker(piece.id);
            if (!siege || !getReadySiegeAssault(piece, gameState.selectedSquare, siege.towerSquare)) {
                dismissPieceTooltip();
                hintTextEl.innerText = "Assault unavailable: the siege must be ready and the catapult stack must contain a Pawn at the castle gate.";
                return;
            }
            gameState.selectedHeldPiece = null;
            gameState.validMoves = [siege.towerSquare];
            handleSquareAction(...siege.towerSquare);
        };

        btnCancelSiege.onclick = () => {
            if (!canEditPlans() || !gameState.selectedSquare) return;
            const selectedPiece = getPieceAt(...gameState.selectedSquare, gameState.turnIndex + 1);
            const siege = selectedPiece ? getSiegeForAttacker(selectedPiece.id) : null;
            const attacker = siege && siege.attackers.find(entry => entry.pieceId === selectedPiece.id);
            if (!siege || !attacker || attacker.player !== gameState.turnIndex + 1) return;
            const plans = gameState.plans[gameState.turnIndex];
            gameState.plans[gameState.turnIndex] = plans.filter(move => move.prisonerAction || move.pieceId !== selectedPiece.id);
            const order = {
                pieceId: selectedPiece.id,
                from: [...gameState.selectedSquare],
                to: [...gameState.selectedSquare],
                pieceType: selectedPiece.type,
                contents: getPieceContents(selectedPiece),
                siegeCancel: true,
                siegeId: siege.id
            };
            gameState.plans[gameState.turnIndex].push(order);
            beginMovementPath(order);
            pieceTooltip.classList.add('hidden');
            hintTextEl.innerText = "Leave Siege queued. Choose a destination to trace movement for a later round.";
            renderBoard();
        };

        function queueUnmergePlan(sourcePiece, heldPiece, destination, targetPiece) {
            const queued = queueHeldGroupPlan(sourcePiece, heldPiece, destination, targetPiece);
            if (!queued) hintTextEl.innerText = 'Group order rejected: one or more selected units are unavailable.';
            else cancelPieceMovementPaths({
                player: sourcePiece.player, contents: getHeldGroupUnits(sourcePiece, heldPiece)
            }, sourcePiece.player);
            return queued;
        }

        function handleSquareClick(r, c, clickedPlayer = null, clickedPieceId = null) {
            if (pendingBoardLuckyCard) {
                const targets = getPendingBoardLuckyCardTargets();
                if (!pendingBoardLuckyCard) {
                    renderBoard();
                    return;
                }
                const matches = targets.filter(target => target.row === r && target.column === c);
                if (!matches.length) {
                    if (luckyBoardTypes.includes(pendingBoardLuckyCard.type)) {
                        hintTextEl.innerText = getBoardLuckyCardPrompt(pendingBoardLuckyCard.type);
                    }
                    renderBoard();
                    return;
                }
                if (pendingBoardLuckyCard.type === 'blacksmith-gift') {
                    showBlacksmithUnitPanel(r, c, matches);
                    return;
                }
                if (matches.length > 1) {
                    showLuckyTargetChoices(r, c, matches);
                    return;
                }
                applyLuckySelection(luckyBoardTargetValue(pendingBoardLuckyCard.type, matches[0]));
                return;
            }
            if (!canEditPlans()) {
                if (gameState.phase !== 'STARTING_POSITION') {
                    highlightBoardPlayer(r, c, clickedPlayer);
                    renderBoard();
                }
                return;
            }
            if (!pieceTooltip.classList.contains('hidden')) {
                dismissPieceTooltip();
                return;
            }
            pieceTooltip.classList.add('hidden');
            siegePopup.classList.add('hidden');
            hideRequirements();
            const tracedPiece = gameState.tracingPathId &&
                getVisiblePiece(r, c, gameState.turnIndex + 1);
            const tracedPath = getTracingMovementPath();
            const reselectingTrace = tracedPiece?.player === gameState.turnIndex + 1 && tracedPath &&
                getPieceContents(tracedPiece).some(unit => tracedPath.unitIds.includes(unit.id));
            if (!reselectingTrace && gameState.selectedSquare &&
                gameState.validMoves.some(m => m[0] === r && m[1] === c)) {
                setPlayerHighlight(null);
                if (gameState.tracingPathId) {
                    const path = getTracingMovementPath();
                    const units = getPathUnits(path, gameState.turnIndex + 1);
                    const last = path.steps[path.steps.length - 1];
                    const kind = getPathActionKind(path, last.to, [r, c], gameState.turnIndex + 1,
                        getPathScheduleRound(path, units), units);
                    if (kind === 'siege') showSiegePreparePopup(r, c);
                    else handleSquareAction(r, c);
                    return;
                }
                const source = getPieceByIdAt(...gameState.selectedSquare, gameState.selectedPieceId) ||
                    getPieceAt(...gameState.selectedSquare, gameState.turnIndex + 1);
                const target = getVisiblePiece(r, c, gameState.turnIndex + 1);
                if (!gameState.selectedHeldPiece && source && !getSiegeForAttacker(source.id) &&
                    target && !arePlayersFriendly(target.player, source.player) &&
                    isTowerPiece(target) && getCombatContents(source).some(unit => getUnitType(unit) === 'p')) {
                    showSiegePreparePopup(r, c);
                    return;
                }
                handleSquareAction(r, c);
                return;
            }
            if (highlightBoardPlayer(r, c, clickedPlayer)) {
                renderBoard();
                return;
            }
            const activePlayerId = gameState.turnIndex + 1;
            const clickedPiece = getVisiblePieces(r, c, activePlayerId)
                .find(piece => piece.id === clickedPieceId) || getVisiblePiece(r, c, activePlayerId);
            if (clickedPiece && !isEliminatedPiece(clickedPiece) && clickedPiece.player === activePlayerId) {
                cancelPieceMovementPaths(clickedPiece, activePlayerId);
                selectBoardPiece(r, c, clickedPiece);
                if (gameState.selectedSquare && (getSiegeForAttacker(clickedPiece.id) || getSiegeAtSquare([r, c]))) {
                    showPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
                }
            } else {
                gameState.tracingPathId = null;
                gameState.selectedSquare = null;
                gameState.selectedHeldPiece = null;
                gameState.validMoves = [];
                hintTextEl.innerText = "Click or tap one of your pieces to select it, then an adjacent target square to act.";
                renderBoard();
            }
        }

        function highlightBoardPlayer(r, c, clickedPlayer) {
            const activePlayer = gameState.turnIndex + 1;
            const visiblePieces = getVisiblePieces(r, c);
            const clickedPiece = visiblePieces.find(piece => piece.player === clickedPlayer);
            const ownPiece = visiblePieces.some(piece => piece.player === activePlayer);
            const owner = getProvinceOwners(gameState.board)[getProvinceIndex(r, c, gameState.boardSize)];
            const player = clickedPiece ? clickedPiece.player : ownPiece ? activePlayer : owner;
            if (player && player !== activePlayer && gameState.activePlayers[player - 1]) {
                setPlayerHighlight(player);
                return true;
            }
            setPlayerHighlight(null);
            return false;
        }

        function showSiegePreparePopup(r, c) {
            const player = gameState.turnIndex + 1;
            const cost = getSiegeAtSquare([r, c]) ? {} : SIEGE_COST;
            const requirements = renderRequirements(player, cost, Object.keys(cost).length
                ? [] : [{ label: 'Existing siege (no cost)', eligible: true }]);
            siegeControl.innerHTML = `<span class="siege-requirements">${requirements}</span><span class="requirement-trigger" tabindex="0" data-requirements="${escapeHtml(requirements)}" aria-label="Siege requirements" aria-describedby="purchase-requirements"><button type="button" class="btn btn-amber" id="btn-prepare-siege"${hasPlayerResources(player, cost) ? '' : ' disabled'}>Prepare Siege</button></span>`;
            const button = document.getElementById('btn-prepare-siege');
            button.onclick = () => {
                if (!canEditPlans() || !hasPlayerResources(player, getSiegeAtSquare([r, c]) ? {} : SIEGE_COST)) return;
                siegePopup.classList.add('hidden');
                hideRequirements();
                handleSquareAction(r, c);
            };
            const anchor = boardEl.children[r * gameState.boardSize + c];
            siegeAnchor = [r, c];
            siegePopup.classList.remove('hidden');
            positionBoardPopup(siegePopup, anchor, true);
        }

        function handleSquarePopup(r, c, pieceId = null) {
            if (!canEditPlans()) return;
            const player = gameState.turnIndex + 1;
            const selected = pieceId && getPieceByIdAt(r, c, pieceId);
            const piece = selected?.player === player ? selected : getPieceAt(r, c, player);
            if (piece) {
                if (isEliminatedPiece(piece)) return;
                selectBoardPiece(r, c, piece);
                if (gameState.selectedSquare) showPieceTooltip(r, c, boardEl.children[r * gameState.boardSize + c]);
                return;
            }
            if (!hasNearbyBishop(r, c, player)) return;
            const target = getVisiblePieces(r, c, player).find(other =>
                other.player !== player && !isConcealedPiece(other, r, c, player));
            if (target) showInspectedPieceTooltip(target, r, c);
        }

        function selectBoardPiece(r, c, clickedPiece) {
            gameState.tracingPathId = null;
            gameState.pendingPathAction = null;
            if (gameState.lockedPieceIds.has(clickedPiece.id)) {
                pieceTooltip.classList.add('hidden');
                hintTextEl.innerText = "This piece is already committed to a merge for this turn.";
                gameState.selectedSquare = null;
                gameState.selectedHeldPiece = null;
                gameState.validMoves = [];
                renderBoard();
                return;
            }

            gameState.selectedSquare = [r, c];
            gameState.selectedPieceId = clickedPiece.id;
            gameState.validMoves = getValidMovesForPiece(r, c, clickedPiece.id);
            gameState.selectedHeldPiece = null;
            hintTextEl.innerText = clickedPiece.type === 'r'
                ? (isPawnRestTurn() && pieceContainsPawn(clickedPiece)
                    ? "Towers are unmovable. On even-numbered rounds, non-pawn units in this stack may still be moved separately."
                    : "Towers (Rooks) are unmovable. Right-click or long-press to choose a movable unit from the stack.")
                : !canMoveWholePiece(clickedPiece)
                ? "Stacks containing Pawns or prisoners cannot move on even rounds. Right-click or long-press to move a non-pawn, non-prisoner unit separately."
                : `Selected ${PLAYERS[clickedPiece.player - 1].name} ${getPieceLabel(clickedPiece.type)} at ${coordsToNotation(r, c)}. Click or tap an adjacent target to act; right-click or long-press for the unit list.`;
            if (isPlayerImmobilized(clickedPiece.player)) {
                hintTextEl.innerText = `Stop Sign: your pieces are immobilized through round ${gameState.immobilizedUntilRound[clickedPiece.player - 1]}.`;
            } else if (getPieceContents(clickedPiece).some(isRiverTransitioning)) {
                hintTextEl.innerText = 'This boat is boarding or disembarking and cannot move this round.';
            }
            renderBoard();
        }

        function handleSquareAction(r, c) {
            if (!canEditPlans() || isPlayerImmobilized(gameState.turnIndex + 1)) return;
            pieceTooltip.classList.add('hidden');

            const activePlayerId = gameState.turnIndex + 1;
            const clickedPiece = getVisiblePiece(r, c, activePlayerId);
            if (!gameState.selectedSquare || !gameState.validMoves.some(m => m[0] === r && m[1] === c)) {
                hintTextEl.innerText = "Click or tap one of your pieces before choosing an adjacent target square.";
                return;
            }
            if (gameState.tracingPathId) {
                const path = getTracingMovementPath();
                const units = getPathUnits(path, activePlayerId);
                const last = path.steps[path.steps.length - 1];
                const kind = getPathActionKind(path, last.to, [r, c], activePlayerId,
                    getPathScheduleRound(path, units), units);
                if (kind === 'merge') {
                    gameState.pendingPathAction = { pathId: path.pieceId, to: [r, c] };
                    mergePromptText.innerText = 'End this route by merging into the selected piece on that future round?';
                    btnMergeConfirm.innerText = 'Merge';
                    mergePrompt.classList.remove('hidden');
                    return;
                }
                if (!appendMovementPathStep([r, c])) {
                    hintTextEl.innerText = 'Route step is no longer available. Select the piece to replan.';
                } else {
                    hintTextEl.innerText = gameState.tracingPathId
                        ? 'Route extended. Choose the next destination, or select another piece to finish.'
                        : 'Final action added to the route.';
                }
                renderBoard();
                return;
            }

            if (gameState.selectedHeldPiece) {
                const sourcePiece = getPieceByIdAt(...gameState.selectedHeldPiece.from,
                    gameState.selectedHeldPiece.sourceId);
                if (!sourcePiece || sourcePiece.id !== gameState.selectedHeldPiece.sourceId) {
                    gameState.selectedHeldPiece = null;
                    gameState.selectedSquare = null;
                    gameState.validMoves = [];
                    renderBoard();
                    return;
                }
                const heldUnits = getHeldGroupUnits(sourcePiece, gameState.selectedHeldPiece);
                if (!heldUnits.length || heldUnits.some(unit => !canMoveHeldUnit(unit))) {
                    hintTextEl.innerText = "One or more selected units are unavailable or resting this round.";
                    return;
                }
                if (getSiegeAtSquare(gameState.selectedHeldPiece.from)) {
                    hintTextEl.innerText = "Defending pieces cannot leave a Tower under siege.";
                    return;
                }
                if (clickedPiece && clickedPiece.player !== activePlayerId && isTowerPiece(clickedPiece)) {
                    hintTextEl.innerText = "A Tower must be attacked by the whole stack containing a Pawn, not an unmerged unit.";
                    return;
                }
                if (clickedPiece && clickedPiece.player === activePlayerId &&
                    !getPieceContents(clickedPiece).some(isRiverTransitioning) &&
                    !isRiverEmbarkation(gameState.selectedHeldPiece.from, [r, c]) &&
                    !isRiverDisembarkation(gameState.selectedHeldPiece.from, [r, c])) {
                    gameState.pendingTransfer = {
                        sourcePiece,
                        heldPiece: { ...gameState.selectedHeldPiece },
                        destination: [r, c],
                        targetPiece: clickedPiece
                    };
                    gameState.selectedHeldPiece = null;
                    gameState.selectedSquare = null;
                    gameState.validMoves = [];
                    mergePromptText.innerText = `Transfer ${heldUnits.length} selected unit(s) into the selected piece?`;
                    btnMergeConfirm.innerText = 'Transfer';
                    mergePrompt.classList.remove('hidden');
                    renderBoard();
                    return;
                }

                if (!queueUnmergePlan(sourcePiece, gameState.selectedHeldPiece, [r, c], null)) return;
                const order = gameState.plans[gameState.turnIndex].at(-1);
                gameState.selectedHeldPiece = null;
                gameState.selectedSquare = null;
                gameState.validMoves = [];
                const tracing = beginMovementPath(order);
                hintTextEl.innerText = tracing
                    ? 'Group move queued. Choose the next destination to extend its route.'
                    : 'Group move queued.';
                renderBoard();
                return;
            }

            const [fromR, fromC] = gameState.selectedSquare;
            const pieceToMove = getPieceByIdAt(fromR, fromC, gameState.selectedPieceId) ||
                getPieceAt(fromR, fromC, activePlayerId);
            const targetPiece = getVisiblePiece(r, c, activePlayerId);
            const currentPlans = gameState.plans[gameState.turnIndex];
            if (!pieceToMove) {
                gameState.selectedSquare = null;
                gameState.validMoves = [];
                renderBoard();
                return;
            }
            const attackerSiege = getSiegeForAttacker(pieceToMove.id);
            if (attackerSiege &&
                attackerSiege.towerSquare[0] === r &&
                attackerSiege.towerSquare[1] === c) {
                if (getReadySiegeAssault(pieceToMove, [fromR, fromC], [r, c])) {
                    gameState.plans[gameState.turnIndex] = currentPlans.filter(move =>
                        move.prisonerAction || move.pieceId !== pieceToMove.id
                    );
                    gameState.plans[gameState.turnIndex].push({
                        pieceId: pieceToMove.id,
                        from: [fromR, fromC],
                        to: [r, c],
                        pieceType: pieceToMove.type,
                        contents: getPieceContents(pieceToMove),
                        siegeAssault: true,
                        siegeId: attackerSiege.id
                    });
                    gameState.selectedSquare = null;
                    gameState.validMoves = [];
                    hintTextEl.innerText = "Assault queued!";
                    renderBoard();
                    return;
                }
            }

            const siegeStart = targetPiece && !arePlayersFriendly(targetPiece.player, activePlayerId) &&
                isTowerPiece(targetPiece) && getCombatContents(pieceToMove).some(unit => getUnitType(unit) === 'p') &&
                (getSiegeAtSquare([r, c]) || hasPlayerResources(activePlayerId, SIEGE_COST));
            if (targetPiece && !arePlayersFriendly(targetPiece.player, activePlayerId) &&
                isTowerPiece(targetPiece) && !getSiegeAtSquare([r, c]) &&
                !hasPlayerResources(activePlayerId, SIEGE_COST)) {
                hintTextEl.innerText = 'Starting a siege requires 1 Food and 1 Wood.';
                return;
            }
            if (!canMoveWholePiece(pieceToMove) && !siegeStart) {
                hintTextEl.innerText = "Stacks containing Pawns or prisoners cannot move, merge, or attack on even rounds, except for a ready siege assault.";
                return;
            }

            if (targetPiece && targetPiece.player !== activePlayerId &&
                isTowerPiece(targetPiece) &&
                !getCombatContents(pieceToMove).some(unit => getUnitType(unit) === 'p')) {
                hintTextEl.innerText = "A Tower can only be attacked by a stack containing a Pawn.";
                return;
            }

            if (targetPiece && targetPiece.player === activePlayerId &&
                !getPieceContents(targetPiece).some(isRiverTransitioning) &&
                !isRiverEmbarkation([fromR, fromC], [r, c]) &&
                !isRiverDisembarkation([fromR, fromC], [r, c]) &&
                !currentPlans.some(p => !p.prisonerAction && p.from[0] === r && p.from[1] === c)) {
                gameState.pendingMerge = {
                    from: [fromR, fromC],
                    to: [r, c],
                    movingPiece: pieceToMove,
                    targetPiece
                };
                mergePromptText.innerText = `Merge ${getPieceLabel(pieceToMove.type)} with ${getPieceLabel(targetPiece.type)}? Both pieces will be committed for this turn.`;
                mergePrompt.classList.remove('hidden');
                gameState.selectedSquare = null;
                gameState.validMoves = [];
                renderBoard();
                return;
            }

            const moveOrder = {
                pieceId: pieceToMove.id,
                from: [fromR, fromC],
                to: [r, c],
                pieceType: pieceToMove.type,
                contents: getPieceContents(pieceToMove)
            };
            markForceMarchPlan(pieceToMove, moveOrder, currentPlans);
            gameState.plans[gameState.turnIndex] = currentPlans.filter(p =>
                p.prisonerAction || !(p.from[0] === fromR && p.from[1] === fromC));
            if (fromR !== r || fromC !== c) {
                gameState.plans[gameState.turnIndex].push(moveOrder);
            }

            gameState.selectedSquare = null;
            gameState.validMoves = [];
            const order = gameState.plans[gameState.turnIndex].at(-1);
            const tracing = order && beginMovementPath(order);
            hintTextEl.innerText = tracing
                ? 'Move queued. Choose the next destination to extend its route, or select another piece to finish.'
                : `Move queued! You have planned ${gameState.plans[gameState.turnIndex].length} piece move(s).`;
            renderBoard();
        }

        btnClearPlan.addEventListener('click', () => {
            if (!canEditPlans()) return;
            gameState.plans[gameState.turnIndex] = [];
            gameState.movementPaths[gameState.turnIndex] = [];
            gameState.tracingPathId = null;
            gameState.pendingPathAction = null;
            gameState.lockedPieceIds = new Set();
            gameState.pendingMerge = null;
            gameState.selectedHeldPiece = null;
            gameState.pendingTransfer = null;
            mergePrompt.classList.add('hidden');
            pieceTooltip.classList.add('hidden');
            siegePopup.classList.add('hidden');
            hideRequirements();
            btnMergeConfirm.innerText = 'Merge';
            gameState.selectedSquare = null;
            gameState.validMoves = [];
            hintTextEl.innerText = "Plans reset for current turn.";
            renderBoard();
        });

        btnSallyOut.addEventListener('click', () => {
            if (!canEditPlans() || !gameState.selectedSquare) return;
            if (isPlayerImmobilized(gameState.turnIndex + 1)) return;
            const tower = getPieceAt(...gameState.selectedSquare, gameState.turnIndex + 1);
            const siege = tower ? getSiegeAtSquare(gameState.selectedSquare) : null;
            if (!tower || !siege || tower.player !== gameState.turnIndex + 1 ||
                !getCombatContents(tower).some(unit => getUnitType(unit) !== 'r')) {
                return;
            }
            const currentPlans = gameState.plans[gameState.turnIndex];
            if (currentPlans.some(move => move.sallyOut && move.pieceId === tower.id)) return;
            currentPlans.push({
                pieceId: tower.id,
                from: [...gameState.selectedSquare],
                to: [...siege.towerSquare],
                pieceType: tower.type,
                contents: getPieceContents(tower),
                sallyOut: true,
                siegeId: siege.id
            });
            gameState.selectedSquare = null;
            gameState.validMoves = [];
            pieceTooltip.classList.add('hidden');
            hintTextEl.innerText = "Sally Out queued for this round.";
            renderBoard();
        });

        btnMergeConfirm.addEventListener('click', () => {
            if (gameState.pendingPathAction) {
                if (!canEditPlans()) return;
                const { pathId, to } = gameState.pendingPathAction;
                if (gameState.tracingPathId !== pathId || !appendMovementPathStep(to)) {
                    hintTextEl.innerText = 'Route destination changed. Select the piece to replan.';
                } else hintTextEl.innerText = 'Final merge added to the route.';
                gameState.pendingPathAction = null;
                mergePrompt.classList.add('hidden');
                renderBoard();
                return;
            }
            if (!canEditPlans()) return;
            if (gameState.pendingTransfer) {
                const { sourcePiece, heldPiece } = gameState.pendingTransfer;
                const units = getHeldGroupUnits(sourcePiece, heldPiece);
                if (!units.length || units.some(unit => !canMoveHeldUnit(unit))) {
                    hintTextEl.innerText = "One or more selected units are unavailable or resting this round.";
                    gameState.pendingTransfer = null;
                    mergePrompt.classList.add('hidden');
                    btnMergeConfirm.innerText = 'Merge';
                    renderBoard();
                    return;
                }
                const queued = queueUnmergePlan(
                    gameState.pendingTransfer.sourcePiece,
                    gameState.pendingTransfer.heldPiece,
                    gameState.pendingTransfer.destination,
                    gameState.pendingTransfer.targetPiece
                );
                gameState.pendingTransfer = null;
                btnMergeConfirm.innerText = 'Merge';
                mergePrompt.classList.add('hidden');
                if (queued) hintTextEl.innerText = "Group transfer queued.";
                renderBoard();
                return;
            }

            if (!gameState.pendingMerge || gameState.phase !== 'PLANNING') return;

            const { from, to, movingPiece, targetPiece } = gameState.pendingMerge;
            if (!canMoveWholePiece(movingPiece)) {
                hintTextEl.innerText = "Stacks containing Pawns or prisoners cannot move or merge on even rounds.";
                gameState.pendingMerge = null;
                mergePrompt.classList.add('hidden');
                btnMergeConfirm.innerText = 'Merge';
                renderBoard();
                return;
            }
            const currentPlans = gameState.plans[gameState.turnIndex];
            gameState.plans[gameState.turnIndex] = currentPlans.filter(move =>
                move.prisonerAction || move.pieceId !== movingPiece.id && move.pieceId !== targetPiece.id
            );
            const order = {
                pieceId: movingPiece.id,
                from,
                to,
                pieceType: movingPiece.type,
                contents: getPieceContents(movingPiece),
                mergeWithPieceId: targetPiece.id,
                mergeAccepted: true
            };
            markForceMarchPlan(movingPiece, order, currentPlans);
            gameState.plans[gameState.turnIndex].push(order);
            gameState.lockedPieceIds.add(movingPiece.id);
            gameState.lockedPieceIds.add(targetPiece.id);
            gameState.pendingMerge = null;
            mergePrompt.classList.add('hidden');
            btnMergeConfirm.innerText = 'Merge';
            hintTextEl.innerText = "Merge queued! Both pieces are committed for this turn.";
            renderBoard();
        });

        btnMergeCancel.addEventListener('click', () => {
            if (gameState.pendingPathAction) {
                gameState.pendingPathAction = null;
                mergePrompt.classList.add('hidden');
                updatePathTraceSelection();
                renderBoard();
                return;
            }
            gameState.pendingMerge = null;
            gameState.selectedHeldPiece = null;
            gameState.pendingTransfer = null;
            mergePrompt.classList.add('hidden');
            btnMergeConfirm.innerText = 'Merge';
            gameState.selectedSquare = null;
            gameState.validMoves = [];
            hintTextEl.innerText = "Merge cancelled. Choose another move.";
            renderBoard();
        });

        function commitCurrentPlans() {
            siegePopup.classList.add('hidden');
            hideRequirements();
            Multiplayer.toggleCommit();
        }

        btnFinishPlan.addEventListener('click', commitCurrentPlans);

        document.querySelectorAll('.diplomacy-actions').forEach(panel => {
            panel.addEventListener('click', event => {
                const tradeButton = event.target.closest('button[data-trade-action]');
                if (tradeButton && !tradeButton.disabled) {
                    const target = Number(tradeButton.dataset.target);
                    const action = tradeButton.dataset.tradeAction;
                    if (action === 'propose') showResourceTradeProposal(target, tradeButton);
                    else if (action === 'view') showResourceTradeRequest(Number(tradeButton.dataset.tradeId), tradeButton);
                    return;
                }
                const button = event.target.closest('button[data-diplomacy-action]');
                if (!button || button.disabled) return;
                const target = Number(button.dataset.target);
                const action = button.dataset.diplomacyAction;
                Multiplayer.requestDiplomacy(target, action);
            });
        });

        document.getElementById('btn-cancel-resource-trade').addEventListener('click', () => {
            document.getElementById('resource-trade-modal').classList.add('hidden');
        });
        const tradeProposalModal = document.getElementById('resource-trade-modal');
        const tradeRequestModal = document.getElementById('resource-trade-request-modal');
        window.addEventListener('click', event => {
            if (event.target.closest?.('.resource-trade-card')) return;
            tradeProposalModal.classList.add('hidden');
            tradeRequestModal.classList.add('hidden');
        }, true);
        window.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            const proposalOpen = !tradeProposalModal.classList.contains('hidden');
            const requestOpen = !tradeRequestModal.classList.contains('hidden');
            if (!proposalOpen && !requestOpen) return;
            tradeProposalModal.classList.add('hidden');
            tradeRequestModal.classList.add('hidden');
            const anchor = proposalOpen ? resourceTradeProposalAnchor : resourceTradeRequestAnchor;
            if (anchor?.isConnected !== false) anchor?.focus?.();
        });
        window.addEventListener('resize', () => {
            positionResourceTradeProposal();
            positionResourceTradeRequest();
        });
        window.addEventListener('scroll', event => {
            if (event.target.closest?.('.resource-trade-card')) return;
            positionResourceTradeProposal();
            positionResourceTradeRequest();
        }, true);
        document.getElementById('pending-trade-list').addEventListener('click', async event => {
            const button = event.target.closest('button[data-trade-action]');
            if (!button || button.disabled) return;
            await Multiplayer.requestResourceTrade(Number(button.dataset.target), button.dataset.tradeAction,
                null, Number(button.dataset.tradeId));
        });
        document.getElementById('pending-alliance-list').addEventListener('click', event => {
            const button = event.target.closest('button[data-diplomacy-action]');
            if (!button || button.disabled) return;
            Multiplayer.requestDiplomacy(Number(button.dataset.target), button.dataset.diplomacyAction);
        });
        document.getElementById('btn-close-resource-trade-request').addEventListener('click', () => {
            tradeRequestModal.classList.add('hidden');
        });
        document.getElementById('resource-trade-request-content').addEventListener('click', async event => {
            const button = event.target.closest('button[data-trade-action]');
            if (!button || button.disabled) return;
            const tradeId = button.dataset.tradeId;
            const viewer = tradeRequestModal.dataset.viewer;
            if (await Multiplayer.requestResourceTrade(Number(button.dataset.target), button.dataset.tradeAction,
                null, Number(tradeId)) && tradeRequestModal.dataset.tradeId === tradeId &&
                tradeRequestModal.dataset.viewer === viewer) {
                tradeRequestModal.classList.add('hidden');
            }
        });
        document.getElementById('resource-trade-form').addEventListener('click', stepResourceTradeAmount);
        document.getElementById('resource-trade-form').addEventListener('input', updateResourceTradeAvailability);
        document.getElementById('resource-trade-form').addEventListener('submit', async event => {
            event.preventDefault();
            const form = event.currentTarget;
            const target = Number(document.getElementById('resource-trade-target').value);
            const terms = {};
            for (const side of ['give', 'receive']) {
                terms[side] = Object.fromEntries(RESOURCE_TYPES.map(({ key }) =>
                    [key, form.elements.namedItem(`${side}-${key}`).valueAsNumber]));
            }
            if (await Multiplayer.requestResourceTrade(target, 'propose', terms)) {
                document.getElementById('resource-trade-modal').classList.add('hidden');
            }
        });

        // --- SIMULTANEOUS TURN RESOLUTION & COMBAT ENGINE ---
        async function resolveAllMoves() {
            PlanningTimer.stop();
            gameState.phase = 'RESOLVING';
            gameState.planningIntel = Array.from({ length: PLAYERS.length }, () => []);
            gameState.intelPlans = [];
            syncSieges();
            updatePlayerCards();

            logRoundHeader(gameState.round);
            activePlayerDescEl.innerText = 'Resolving prisoner releases and executions before movement...';
            const prisonerActions = resolvePrisonerPlans();
            if (prisonerActions) {
                renderBoard();
                if (gameState.multiplayer) Multiplayer.broadcastResolutionStart([]);
                await wait(1000);
            }
            const hillOccupants = snapshotHillOccupants();
            activePlayerDescEl.innerText = 'Animating all planned movements...';

            // Collect all proposed movements
            const allIntendedMoves = [];
            for (let p = 0; p < PLAYERS.length; p++) {
                if (gameState.eliminated[p]) continue;
                for (const m of gameState.plans[p]) {
                    if (m.prisonerAction) continue;
                    if (isPlayerImmobilized(p + 1) && !m.siegeCancel) {
                        logAction(`P${p + 1}'s order cancelled by Stop Sign.`);
                        continue;
                    }
                    if ((m.siegeAssault || m.sallyOut || m.siegeCancel) &&
                        !gameState.sieges.some(siege => siege.id === m.siegeId)) {
                        logAction(`P${p + 1}'s siege action cancelled: the siege is no longer active.`);
                        continue;
                    }
                    const source = getPieceByIdAt(...m.from, m.isUnmerge ? m.sourcePieceId : m.pieceId);
                    if (!source || (m.isUnmerge ? source.id !== m.sourcePieceId : source.id !== m.pieceId)) {
                        logAction(`P${p + 1}'s move cancelled: its source no longer exists.`);
                        continue;
                    }
                    allIntendedMoves.push({
                        player: p + 1,
                        pieceId: m.pieceId,
                        from: m.from,
                        to: m.to,
                        pieceType: m.isUnmerge ? m.pieceType : source.type,
                        contents: m.isUnmerge ? m.contents : getPieceContents(source),
                        mergeWithPieceId: m.mergeWithPieceId,
                        mergeAccepted: m.mergeAccepted,
                        isUnmerge: m.isUnmerge,
                        sourcePieceId: m.sourcePieceId,
                        heldIndex: m.heldIndex,
                        unitId: m.unitId,
                        unitIds: m.unitIds,
                        transfer: m.transfer,
                        siegeAssault: m.siegeAssault,
                        siegeId: m.siegeId,
                        sallyOut: m.sallyOut,
                        siegeCancel: m.siegeCancel
                    });
                }
            }

            allIntendedMoves.push(...getRiverDepartures());
            const actualMoves = allIntendedMoves.filter(move =>
                move.riverDeparture || !isRiverEmbarkation(move.from, move.to));
            rejectInvalidTowerAttacks(actualMoves);
            rejectPrisonerMoveConflicts(actualMoves);

            // Remove each selected group atomically from its source stack before
            // resolving its destination.
            const unmergeMoves = allIntendedMoves.filter(item => item.isUnmerge);

            for (const move of unmergeMoves) {
                if (move.invalid) continue;
                const source = getPieceByIdAt(...move.from, move.sourcePieceId);
                if (!source || source.id !== move.sourcePieceId) {
                    move.invalid = true;
                    continue;
                }

                const target = getPieceAt(...move.to);
                if (target && target.player !== move.player && isTowerPiece(target)) {
                    move.invalid = true;
                    continue;
                }
                if (move.transfer && (!target || target.id !== move.mergeWithPieceId ||
                    target.player !== move.player)) {
                    move.invalid = true;
                    continue;
                }
                if (!detachHeldGroup(move, source)) {
                    move.invalid = true;
                    logAction(`Player ${move.player}'s group move cancelled: selected units are unavailable.`);
                    continue;
                }

                if (source.contents.length === 0) {
                    removePieceAt(...move.from, source.id);
                    allIntendedMoves
                        .filter(other => !other.isUnmerge && other.pieceId === source.id)
                        .forEach(other => { other.invalid = true; });
                } else {
                    allIntendedMoves
                        .filter(other => !other.isUnmerge && other.pieceId === source.id)
                        .forEach(other => {
                            other.pieceType = source.type;
                            other.contents = getPieceContents(source);
                        });
                }
            }

            for (const move of allIntendedMoves) {
                if (move.invalid || move.riverDeparture || move.siegeAssault || move.sallyOut || move.siegeCancel ||
                    !isRiverEmbarkation(move.from, move.to)) continue;
                const source = move.isUnmerge ? null : getPieceByIdAt(...move.from, move.pieceId);
                const contents = move.isUnmerge ? move.contents : source && getPieceContents(source);
                if (!contents?.length) {
                    move.invalid = true;
                    continue;
                }
                startRiverTransition(contents, 'embarking', move.pieceId, move.to);
                if (!move.isUnmerge) removePieceAt(...move.from, move.pieceId);
                putPieceAt(...move.from, {
                    id: move.pieceId, player: move.player,
                    type: getMergedPieceType(contents), contents
                });
                move.invalid = true;
                logAction(`P${move.player}'s army is embarking.`);
            }
            allIntendedMoves.filter(move => !move.invalid).forEach(move => {
                if (move.riverDeparture) {
                    move.contents.forEach(unit => { delete unit.riverTransit; });
                }
            });
            const visibilityByPlayer = PLAYERS.map(player => getFogVisibility(player.id));
            allIntendedMoves.forEach(move => {
                move.visibleTargetIds = getVisiblePieces(...move.to, move.player,
                    visibilityByPlayer[move.player - 1]).map(piece => piece.id);
            });

            allIntendedMoves
                .filter(move => move.siegeAssault && !move.invalid)
                .forEach(move => {
                    const source = getPieceByIdAt(...move.from, move.pieceId);
                    if (!source || !getCombatContents(source).some(unit => getUnitType(unit) === 'p')) {
                        move.invalid = true;
                        logAction(`🚫 Player ${move.player}'s assault was cancelled: the catapult stack no longer contains a Pawn.`);
                    }
                });

            registerSiegeStarts(allIntendedMoves);
            joinAlliedSiegeAssaults(allIntendedMoves);
            for (const move of allIntendedMoves.filter(entry =>
                !entry.invalid && entry.isUnmerge && entry.transfer)) {
                const targetMove = allIntendedMoves.find(entry =>
                    !entry.invalid && !entry.isUnmerge && !entry.siegeStart &&
                    !entry.siegeAssault && !entry.sallyOut && !entry.siegeCancel &&
                    entry.pieceId === move.mergeWithPieceId &&
                    entry.player === move.player &&
                    entry.from[0] === move.to[0] && entry.from[1] === move.to[1] &&
                    (entry.to[0] !== entry.from[0] || entry.to[1] !== entry.from[1]));
                if (!targetMove) continue;

                const target = getPieceByIdAt(...targetMove.from, targetMove.pieceId);
                if (!target || target.player !== move.player) {
                    move.invalid = true;
                    continue;
                }
                for (const unit of move.contents) {
                    if (!target.contents.some(existing => existing.id === unit.id)) {
                        target.contents.push(unit);
                    }
                }
                target.type = getMergedPieceType(target.contents);
                targetMove.contents = getPieceContents(target);
                targetMove.pieceType = target.type;
                move.invalid = true;
            }
            allIntendedMoves.filter(move => !move.invalid && !move.siegeStart &&
                !move.sallyOut && !move.siegeCancel && isRiverDisembarkation(move.from, move.to))
                .forEach(move => startRiverTransition(move.contents, 'disembarking', move.pieceId));
            if (gameState.multiplayer) Multiplayer.broadcastResolutionStart(allIntendedMoves);
            await animatePlannedMovements(allIntendedMoves);

            const earlySallies = createSallyGroups(allIntendedMoves).filter(group =>
                allIntendedMoves.some(move => !move.invalid && move.siegeAssault && move.siegeId === group.siegeId));
            for (const group of earlySallies) {
                await processCollisionGroup(group);
                allIntendedMoves.filter(move => move.siegeAssault && move.siegeId === group.siegeId)
                    .forEach(move => {
                        const source = getPieceByIdAt(...move.from, move.pieceId);
                        const siege = getSiegeForAttacker(move.pieceId);
                        if (!source || !siege || siege.id !== move.siegeId ||
                            !getCombatContents(source).some(unit => getUnitType(unit) === 'p')) {
                            move.invalid = true;
                        } else {
                            move.contents = getPieceContents(source);
                            move.pieceType = source.type;
                        }
                    });
                renderBoard();
            }

            // Maps to track target destinations & path swaps
            const destinationMap = {}; // "r_c" => list of move intents

            allIntendedMoves.forEach(m => {
                if (m.invalid || m.siegeStart || m.sallyOut || m.siegeCancel) return;
                const key = `${m.to[0]}_${m.to[1]}`;
                if (!destinationMap[key]) destinationMap[key] = [];
                destinationMap[key].push(m);
            });

            const resolvedPieceIDs = new Set();
            const collisionGroups = [];
            const earlySallyIds = new Set(earlySallies.map(group => group.siegeId));
            const sallyGroups = createSallyGroups(allIntendedMoves)
                .filter(group => !earlySallyIds.has(group.siegeId));
            applySiegeCancellations(allIntendedMoves);

            // Detect only two-way opposing interceptions. Same-player exchanges
            // remain ordinary simultaneous movement.
            for (let i = 0; i < allIntendedMoves.length; i++) {
                const m1 = allIntendedMoves[i];
                if (m1.invalid || resolvedPieceIDs.has(m1.pieceId)) continue;

                // Check 2-way swap with any other move
                for (let j = i + 1; j < allIntendedMoves.length; j++) {
                    const m2 = allIntendedMoves[j];
                    if (m2.invalid || resolvedPieceIDs.has(m2.pieceId)) continue;

                    if (m1.from[0] === m2.to[0] && m1.from[1] === m2.to[1] &&
                        m1.to[0] === m2.from[0] && m1.to[1] === m2.from[1]) {
                        if (arePlayersFriendly(m1.player, m2.player)) continue;
                        
                        collisionGroups.push({
                            type: 'SWAP',
                            squareNotations: [coordsToNotation(...m1.from), coordsToNotation(...m1.to)],
                            candidates: [m1, m2],
                            siegeSwap: [m1, m2].some(move => move.siegeStart)
                                ? {
                                    siegeId: [m1, m2].find(move => move.siegeStart).siegeId,
                                    attackerPieceId: [m1, m2].find(move => move.siegeStart).pieceId,
                                    towerSquare: [...[m1, m2].find(move => move.siegeStart).to]
                                }
                                : null
                        });
                        resolvedPieceIDs.add(m1.pieceId);
                        resolvedPieceIDs.add(m2.pieceId);
                        break;
                    }
                }
            }

            // Target groups are built after interceptions are identified. A swap
            // survivor can therefore be merged into, or fight at, its planned
            // destination in the next resolution stage.
            for (const key in destinationMap) {
                const moves = destinationMap[key].filter(m => !resolvedPieceIDs.has(m.pieceId));
                const [r, c] = key.split('_').map(Number);
                const occupants = getPiecesAt(r, c);
                const interceptionGroups = collisionGroups.filter(group =>
                    group.type === 'SWAP' &&
                    group.candidates.some(candidate =>
                        candidate.to[0] === r && candidate.to[1] === c
                    )
                );

                const interceptionSourceIds = new Set(
                    interceptionGroups.flatMap(group => group.candidates.map(candidate => candidate.pieceId))
                );
                // An unmerge moves only a held unit, so the source stack
                // remainder is still a stationary occupant and must be able
                // to defend against an attack on its original square.
                const stationaryOccupants = occupants.filter(stationaryOccupant => !allIntendedMoves.some(m =>
                    m.from[0] === r && m.from[1] === c &&
                    !m.invalid && !m.siegeStart && !m.sallyOut && !m.siegeCancel &&
                    !m.isUnmerge &&
                    m.pieceId === stationaryOccupant.id &&
                    !interceptionSourceIds.has(m.pieceId)
                ) && !interceptionSourceIds.has(stationaryOccupant.id));

                const hasPostInterceptionCandidates = moves.length > 0 &&
                    interceptionGroups.length > 0;
                const hasStationaryCollision = stationaryOccupants.length > 0;

                if (moves.length > 1 || hasStationaryCollision || hasPostInterceptionCandidates) {
                    const candidates = [...moves];
                    if (hasStationaryCollision) {
                        stationaryOccupants.forEach(stationaryOccupant => candidates.push({
                            player: stationaryOccupant.player,
                            pieceId: stationaryOccupant.id,
                            from: [r, c],
                            to: [r, c],
                            pieceType: stationaryOccupant.type,
                            contents: getPieceContents(stationaryOccupant),
                            isStationary: true
                        }));
                    }

                    collisionGroups.push({
                        type: 'TARGET',
                        targetSquare: [r, c],
                        squareNotations: [coordsToNotation(r, c)],
                        candidates,
                        interceptionGroups
                    });

                    candidates.forEach(c => resolvedPieceIDs.add(c.pieceId));
                }
            }
            addSharedSquareConflicts(collisionGroups, allIntendedMoves);
            collisionGroups.push(...sallyGroups);
            const alliedCastleGroups = collisionGroups.filter(isAlliedCastleGroup);
            alliedCastleGroups.forEach(group => collisionGroups.splice(collisionGroups.indexOf(group), 1));
            collisionGroups.push(...alliedCastleGroups);

            // Execute non-conflicting moves simultaneously: capture every source
            // piece before placing destinations so same-player swaps are safe.
            const simpleMoves = allIntendedMoves
                .filter(move => !move.invalid && !move.siegeStart && !move.siegeAssault &&
                    !move.sallyOut && !move.siegeCancel && !resolvedPieceIDs.has(move.pieceId))
                .map(move => ({
                    move,
                    piece: move.isUnmerge
                        ? {
                            id: move.pieceId,
                            player: move.player,
                            type: move.pieceType,
                            contents: move.contents
                        }
                        : getPieceByIdAt(...move.from, move.pieceId)
                }))
                .filter(entry => entry.piece &&
                    (entry.move.isUnmerge || entry.piece.id === entry.move.pieceId));

            simpleMoves.forEach(({ move }) => {
                if (!move.isUnmerge) {
                    removePieceAt(...move.from, move.pieceId);
                }
            });
            simpleMoves.forEach(({ move, piece }) => {
                putPieceAt(...move.to, piece);
                if (getBiome(...move.from) === 'forest' || getBiome(...move.to) === 'forest') {
                    logAction(`<b>Player ${move.player} (${PLAYERS[move.player - 1].name})</b> moved through a forest.`);
                } else if (!isPubliclyVisiblePiece(piece, [move.from, move.to])) {
                    logAction(`<b>Player ${move.player} (${PLAYERS[move.player - 1].name})</b> moved through fog of war.`);
                } else {
                    logAction(`<b>Player ${move.player} (${PLAYERS[move.player - 1].name})</b> moved ${getPieceLabel(move.pieceType)}: ${coordsToNotation(...move.from)} ➔ ${coordsToNotation(...move.to)}`);
                }
            });

            renderBoard();

            // Process Conflict Battles sequentially with animated modal overlays
            for (const group of collisionGroups) {
                if (group.type === 'TARGET' && group.interceptionGroups) {
                    group.interceptionGroups.forEach(interception => {
                        if (interception.survivor &&
                            interception.survivor.to[0] === group.targetSquare[0] &&
                            interception.survivor.to[1] === group.targetSquare[1]) {
                            group.candidates.push(interception.survivor);
                        }
                    });
                }
                await processCollisionGroup(group);
                reconcileProvinceFood();
                if (typeof recordMissionCastleOwnership === 'function') recordMissionCastleOwnership();
                renderBoard();
            }
            await resolveRemainingSharedConflicts();
            finishRiverDisembarkations();
            reconcileProvinceFood();
            if (typeof recordMissionCastleOwnership === 'function') recordMissionCastleOwnership();

            // Reset planned moves for next turn
            advanceMovementPaths(allIntendedMoves);
            gameState.plans = Array.from({ length: PLAYERS.length }, () => []);
            applySiegeRoundProgress();
            updateHillHeld(hillOccupants, allIntendedMoves);
            if (gameState.multiplayer) await Multiplayer.advanceInterceptRound(gameState.round + 1);
            gameState.round++;
            expireMercenaryContracts();
            gameState.forceMarch = Array.from({ length: PLAYERS.length }, () => []);
            updateRoundDisplay();
            processRetreatsAtRoundStart();
            reconcileCapitals();
            refreshResourceTotals();
            if (resolveResourceProduction(gameState.round - 1)) {
                logAction('Resource production checks completed.');
            }
            resolveProvinceFood(gameState.round - 1);
            if (typeof finishMissionRound === 'function') finishMissionRound(gameState.round - 1);
            const { winners, draw } = resolveObjectiveRound();
            expireMercenaryContracts();
            if (typeof issueMissionBatches === 'function' && (gameState.round - 1) % MISSION_BATCH_ROUNDS === 0 &&
                !winners.length && !draw) issueMissionBatches(gameState.round);
            renderBoard();

            if (winners.length || draw) {
                gameState.phase = 'GAME_OVER';
                const winnerNames = winners.map(index => PLAYERS[index].name).join(' & ');
                document.getElementById('gameover-title').innerText = draw ? 'Draw!' :
                    `${winnerNames} ${winners.length === 1 ? 'Wins' : 'Win'}!`;
                document.getElementById('gameover-desc').innerText = draw ? `All players reached ${gameState.defeatPoints} points or below and were defeated.` :
                    winners.map(index => `${PLAYERS[index].name}: ${gameState.scores[index]} points`).join(' · ');
                document.getElementById('gameover-modal').classList.remove('hidden');
                updatePlayerCards();
                renderBoard();
                Multiplayer.onGameOver();
            } else {
                Multiplayer.beginNextRound();
            }
        }

        function processCollisionGroup(group) {
            return new Promise((resolve, reject) => {
                if (group.type === 'SALLY') {
                    const allied = group.candidates.some((candidate, index) =>
                        group.candidates.slice(index + 1).some(other =>
                            arePlayersAllied(candidate.player, other.player)));
                    (allied ? resolveAlliedSally(group) : processSallyBattle(group)).then(resolve, reject);
                    return;
                }
                if (group.type === 'TARGET') {
                    if (typeof recordPacifistBattle === 'function') recordPacifistBattle(group);
                    const candidatesByPlayer = {};
                    group.candidates.forEach(candidate => {
                        if (!candidatesByPlayer[candidate.player]) {
                            candidatesByPlayer[candidate.player] = [];
                        }
                        candidatesByPlayer[candidate.player].push(candidate);
                    });

                    const mergedCandidates = Object.entries(candidatesByPlayer)
                        .sort(([a], [b]) => (Number(a) || PLAYERS.length + 1) - (Number(b) || PLAYERS.length + 1))
                        .map(([, candidates]) => {
                        const contents = candidates.flatMap(candidate => candidate.contents || [{
                            id: `${candidate.pieceId}::unit::0`,
                            player: candidate.player,
                            type: candidate.pieceType,
                            name: `${PLAYER_CODES[candidate.player - 1]}${candidate.pieceType}1`
                        }]);
                        const [targetR, targetC] = group.targetSquare;

                        candidates.forEach(candidate => {
                            const [fromR, fromC] = candidate.from;
                            if (!candidate.isUnmerge) removePieceAt(fromR, fromC, candidate.pieceId);
                        });

                        return {
                            player: candidates[0].player,
                            pieceId: (candidates.find(candidate => candidate.isStationary) || candidates[0]).pieceId,
                            from: [targetR, targetC],
                            to: [targetR, targetC],
                            pieceType: getMergedPieceType(contents),
                            contents,
                            isStationary: true,
                            terrainBonus: Math.max(...candidates.map(candidate =>
                                getDefenderTerrainBonus(candidate, group.targetSquare))),
                            origins: candidates.flatMap(candidate => candidate.origins ||
                                [{ square: candidate.from, pieceId: candidate.pieceId,
                                    ids: getPieceContents(candidate).map(unit => unit.id) }])
                        };
                    });

                    const [targetR, targetC] = group.targetSquare;
                    if (mergedCandidates.length === 1) {
                        const survivor = mergedCandidates[0];
                        putPieceAt(targetR, targetC, {
                            id: survivor.pieceId,
                            player: survivor.player,
                            type: survivor.pieceType,
                            contents: survivor.contents
                        }, survivor.origins);
                        logAction(getBiome(targetR, targetC) === 'forest'
                            ? `🔗 <b>MERGE</b> in a forest for ${getPlayerInfo(survivor.player).name}.`
                            : !isPubliclyVisiblePiece(getPieceAt(targetR, targetC, survivor.player), [[targetR, targetC]])
                                ? `🔗 <b>MERGE</b> in fog of war for ${getPlayerInfo(survivor.player).name}.`
                            : `🔗 <b>MERGE</b> at ${coordsToNotation(targetR, targetC)}: ` +
                                `${survivor.contents.length} unit(s) consolidated for ` +
                                `${getPlayerInfo(survivor.player).name}.`);
                        resolve();
                        return;
                    }

                    group.candidates = mergedCandidates;
                    group.sourcesCleared = true;
                    if (mergedCandidates.some((candidate, index) =>
                        mergedCandidates.slice(index + 1).some(other =>
                            arePlayersAllied(candidate.player, other.player))) ||
                        mergedCandidates.every(candidate => !getCombatContents(candidate).length)) {
                        resolveAlliedEncounter(group).then(resolve, reject);
                        return;
                    }
                }

                if (group.type === 'MERGE') {
                    const [targetR, targetC] = group.targetSquare;
                    const mergedContents = group.candidates.flatMap(candidate =>
                        candidate.contents || [{
                            id: `${candidate.pieceId}::unit::0`,
                            player: candidate.player,
                            type: candidate.pieceType,
                            name: `${PLAYER_CODES[candidate.player - 1]}${candidate.pieceType}1`
                        }]
                    );
                    const mergedType = getMergedPieceType(mergedContents);
                    const mergedPlayer = group.candidates[0].player;

                    group.candidates.forEach(candidate => {
                        const [fromR, fromC] = candidate.from;
                        removePieceAt(fromR, fromC, candidate.pieceId);
                    });

                    putPieceAt(targetR, targetC, {
                        id: group.candidates[0].pieceId,
                        player: mergedPlayer,
                        type: mergedType,
                        contents: mergedContents
                    });

                    const sourceLabels = group.candidates.map(candidate =>
                        `x${(candidate.contents || [candidate.pieceType]).length} ${getPieceLabel(candidate.pieceType)}`
                    ).join(' + ');
                    logAction(getBiome(targetR, targetC) === 'forest'
                        ? `🔗 <b>MERGE</b> in a forest for ${PLAYERS[mergedPlayer - 1].name}.`
                        : !isPubliclyVisiblePiece(getPieceAt(targetR, targetC, mergedPlayer), [[targetR, targetC]])
                            ? `🔗 <b>MERGE</b> in fog of war for ${getPlayerInfo(mergedPlayer).name}.`
                        :                         `🔗 <b>MERGE</b> at ${coordsToNotation(targetR, targetC)}: ${sourceLabels} became a <b>${getPieceLabel(mergedType)} x${mergedContents.length}</b> for ${getPlayerInfo(mergedPlayer).name}.`);
                    resolve();
                    return;
                }

                clashOverlay.classList.remove('hidden');
                setBattleTarget(group);
                renderBattleCandidates(group);
                const battleId = openBattleLuckyCardWindow(group);
                activeBattleProgressId = battleId;
                battleRollsEl.innerHTML = '';
                let activeCandidateData = getBattleCandidateData(group);
                cancelBattleMovementPaths(group.candidates);
                if (typeof recordMissionBattle === 'function') recordMissionBattle(group.candidates);
                const captureOnly = activeCandidateData.filter(entry => entry.combatContents.length).length === 1 &&
                    activeCandidateData.some(entry => !entry.combatContents.length);
                clashResult.innerText = "Ready";
                clashResult.style.color = "#f59e0b";
                btnStartBattle.classList.remove('hidden');
                btnStartBattle.disabled = false;
                btnStartBattle.innerText = '▶ Start';
                btnProceedBattle.classList.add('hidden');

                const startBattle = () => {
                    stopBattleCountdown();
                    btnStartBattle.onclick = null;
                    if (gameState.pendingBattle?.id === battleId) gameState.pendingBattle.started = true;
                    renderBattleLuckyCards(null, null, []);
                    btnStartBattle.classList.add('hidden');
                    clashResult.innerText = "Fighting...";

                    battleResolutionTimeout = setTimeout(() => {
                        battleResolutionTimeout = null;
                        activeCandidateData = getBattleCandidateData(group);
                        const battleDisplayData = snapshotBattleCandidateData(activeCandidateData);
                        const roll = captureOnly ? 0 : Math.random();
                        let accumulatedProbability = 0;
                        let survivorIdx = activeCandidateData.length - 1;
                        for (let idx = 0; idx < activeCandidateData.length; idx++) {
                            accumulatedProbability += activeCandidateData[idx].probability;
                            if (activeCandidateData[idx].probability > 0 && roll < accumulatedProbability) {
                                survivorIdx = idx;
                                break;
                            }
                        }
                        const survivor = group.candidates[survivorIdx];
                        const battleRolls = [
                            captureOnly ? `Unopposed prisoner capture by P${survivor.player}; no battle roll.` :
                                `Winner roll ${(roll * 100).toFixed(2)}% selected ${getPlayerInfo(survivor.player).name}`
                        ];
                        group.survivor = survivor;
                        const candidateDataById = new Map(activeCandidateData.map(entry => [entry.candidate.pieceId, entry]));
                        const winnerData = candidateDataById.get(survivor.pieceId);
                        const towerDefender = group.candidates.some(candidate =>
                            candidate.isStationary &&
                            getPieceContents(candidate).some(unit => getUnitType(unit) === 'r') &&
                            getCombatContents(candidate).some(unit => getUnitType(unit) !== 'r')
                        );
                        const towerSiege = group.candidates.some(candidate =>
                            candidate.isStationary &&
                            getPieceContents(candidate).some(unit => getUnitType(unit) === 'r')
                        );
                        const candidateResults = new Map();
                        const winnerResult = captureOnly ? {
                            survivors: getPieceContents(survivor), casualties: [], captured: []
                        } : resolveCandidateCasualties(
                            survivor,
                            winnerData ? winnerData.casualtyProbability : 0,
                            false,
                            towerDefender && !getPieceContents(survivor).some(unit => getUnitType(unit) === 'r'),
                            battleRolls,
                            winnerData ? winnerData.probability : 0
                        );
                        candidateResults.set(survivor.pieceId, winnerResult);
                        const retreatEntries = [];
                        const capturedTowers = [];

                        group.candidates.forEach((cand, idx) => {
                            const [fr, fc] = cand.from;
                            if (!group.sourcesCleared && !cand.isStationary &&
                                getPieceByIdAt(fr, fc, cand.pieceId)) {
                                removePieceAt(fr, fc, cand.pieceId);
                            }

                            if (idx === survivorIdx) {
                                const survivorContents = [...winnerResult.survivors];
                                const [tr, tc] = cand.to;
                                const conqueredTower = group.siegeSwap &&
                                    cand.pieceId === group.siegeSwap.attackerPieceId &&
                                    tr === group.siegeSwap.towerSquare[0] &&
                                    tc === group.siegeSwap.towerSquare[1]
                                    ? getPieceAt(tr, tc)
                                    : null;
                                if (conqueredTower && isTowerPiece(conqueredTower)) {
                                    if (cand.player >= 1 && cand.player <= PLAYERS.length && conqueredTower.player !== cand.player &&
                                        typeof recordDefendorCastleLoss === 'function') {
                                        getPieceContents(conqueredTower)
                                            .filter(unit => getUnitType(unit) === 'r')
                                            .forEach(unit =>
                                                recordDefendorCastleLoss(conqueredTower.player, unit.castleId));
                                    }
                                    const capturedTowers = getPieceContents(conqueredTower)
                                        .filter(unit => getUnitType(unit) === 'r')
                                        .map(unit => ({
                                            ...unit,
                                            player: cand.player,
                                            id: `${cand.pieceId}::captured::${Date.now()}::${Math.random()}`,
                                            name: getNextUnitName(cand.player, 'r')
                                        }));
                                    survivorContents.push(...capturedTowers);
                                }
                                if (survivorContents.length) {
                                    putPieceAt(tr, tc, {
                                        id: cand.pieceId,
                                        player: cand.player,
                                        type: getMergedPieceType(survivorContents),
                                        contents: survivorContents
                                    }, cand.origins);
                                }
                                return;
                            }

                            const candidateData = candidateDataById.get(cand.pieceId);
                            const isSiege = towerSiege;
                            const result = resolveCandidateCasualties(
                                cand,
                                candidateData ? candidateData.casualtyProbability : 0,
                                true,
                                isSiege,
                                battleRolls
                            );
                            if (survivor.player === REBEL_PLAYER_ID && cand.player !== REBEL_PLAYER_ID) {
                                result.captured.push(...result.casualties);
                                result.casualties = [];
                            }
                            eliminateDefeatedRebels(result, () => true, battleRolls);
                            candidateResults.set(cand.pieceId, result);
                            const retained = [];
                            result.survivors.forEach(unit => {
                                if (isSiege && getUnitType(unit) === 'r') {
                                    if (survivor.player >= 1 && survivor.player <= PLAYERS.length && survivor.player !== cand.player &&
                                        typeof recordDefendorCastleLoss === 'function') {
                                        recordDefendorCastleLoss(cand.player, unit.castleId);
                                    }
                                    const captured = {
                                        ...unit,
                                        player: survivor.player,
                                        id: `${cand.pieceId}::captured::${Date.now()}::${Math.random()}`,
                                        name: getNextUnitName(survivor.player, 'r')
                                    };
                                    capturedTowers.push(captured);
                                } else {
                                    retained.push(unit);
                                }
                            });
                            if (retained.length && cand.player !== REBEL_PLAYER_ID) {
                                retreatEntries.push({ player: cand.player, contents: retained });
                            }
                        });

                        const destination = survivor.to;
                        if (capturedTowers.length) {
                            const boardPiece = getPieceAt(...destination, survivor.player);
                            if (boardPiece && boardPiece.player === survivor.player) {
                                boardPiece.contents.push(...capturedTowers);
                                boardPiece.type = getMergedPieceType(boardPiece.contents);
                            } else if (!boardPiece) {
                                putPieceAt(...destination, {
                                    id: `${survivor.pieceId}::captured-tower`,
                                    player: survivor.player,
                                    type: 'r',
                                    contents: capturedTowers
                                });
                            }
                        }
                        retreatEntries.forEach(entry => queueRetreat(entry.player, entry.contents, destination));
                        candidateResults.forEach(result => result.casualties.forEach(unit =>
                            transferStoredUnitResources([survivor.player], unit)));
                        recordDeadPieces(gameState, [...candidateResults.values()].flatMap(result => result.casualties));
                        const capturedUnits = [...candidateResults.values()].flatMap(result => result.captured);
                        // Other planned movements may leave an enemy on this square until a later battle.
                        if (survivor.player === REBEL_PLAYER_ID) {
                            addRebelCaptives(capturedUnits, destination, true);
                        } else {
                            beginCaptureChoices(survivor.player,
                                capturedUnits.filter(unit => unit.player !== REBEL_PLAYER_ID || isPrisoner(unit))
                                    .map(unit => unit.player === REBEL_PLAYER_ID
                                        ? { ...unit, player: unit.originalPlayer ?? unit.player }
                                        : unit),
                                destination, null, true);
                        }
                        renderCaptureChoices();
                        renderRetreatTable();
                        const retreatedUnitIds = new Set(
                            retreatEntries.flatMap(entry => entry.contents.map(unit => unit.id))
                        );
                        renderBattleCandidates(group, candidateResults, retreatedUnitIds, battleDisplayData);

                        const survivorPlayer = getPlayerInfo(survivor.player);
                        const retreatCount = retreatEntries.reduce((n, entry) => n + entry.contents.length, 0) +
                            [...candidateResults.values()].reduce((n, result) => n + (result.routed?.length || 0), 0);
                        const casualtyCount = [...candidateResults.values()]
                            .reduce((count, result) => count + result.casualties.length, 0);
                        clashResult.innerText = `${survivorPlayer.name} wins · 💀${casualtyCount} · ⛓${capturedUnits.length} · ↩️${retreatCount}`;
                        clashResult.style.color = survivorPlayer.color;
                        renderBattleRolls(battleRolls);

                        const candDesc = group.candidates.map(c =>
                            `P${c.player} ${getPieceLabel(c.pieceType)}`
                        ).join(' vs ');
                        logAction(`⚔️ <b>COLLISION RESULT</b> (${candDesc}): <b>P${survivor.player} (${survivorPlayer.name})</b> survived · 💀 ${casualtyCount} casualties · ⛓ ${capturedUnits.length} captured · ↩️ ${retreatCount} retreating.`);
                        btnProceedBattle.classList.remove('hidden');
                        btnProceedBattle.disabled = false;
                        btnProceedBattle.innerText = 'Proceed →';
                        prepareAutomaticProceed(proceedBattle);
                    }, captureOnly ? 0 : 1000);
                };
                btnStartBattle.onclick = () =>
                    runBattleProgressAction('start', battleId, startBattle);

                const proceedBattle = () => {
                    stopBattleCountdown();
                    automaticProceedAction = null;
                    if (gameState.pendingCapture) return;
                    if (group.type === 'SWAP' && group.survivor) {
                        const winner = group.survivor;
                        const piece = getPieceAt(...winner.to, winner.player);
                        group.survivor = piece && piece.player === winner.player ? {
                            ...winner,
                            pieceId: piece.id,
                            pieceType: piece.type,
                            contents: getPieceContents(piece),
                            from: [...winner.to],
                            isUnmerge: false
                        } : null;
                    }
                    clashOverlay.classList.add('hidden');
                    clearBattleTarget();
                    document.getElementById('battle-field-container').innerHTML = '';
                    battleRollsEl.innerHTML = '';
                    btnStartBattle.onclick = null;
                    btnProceedBattle.onclick = null;
                    closeBattleLuckyCardWindow(battleId);
                    activeBattleProgressId = null;
                    resolve();
                };
                btnProceedBattle.onclick = () =>
                    runBattleProgressAction('proceed', battleId, proceedBattle);
                if (gameState.autoBattles) prepareAutomaticBattle(startBattle);
                else if (captureOnly) startBattle();
            });
        }

        function processSallyBattle(group) {
            return new Promise((resolve) => {
                const tower = getPieceAt(...group.targetSquare);
                const hasAttacker = group.candidates.some(candidate => {
                    if (!candidate.isSallyAttacker) return false;
                    const piece = getPieceByIdAt(...candidate.from, candidate.pieceId);
                    return piece && piece.id === candidate.pieceId;
                });
                if (!tower || !isTowerPiece(tower) || !hasAttacker) {
                    resolve();
                    return;
                }
                let activeCandidateData = getBattleCandidateData(group);
                cancelBattleMovementPaths(group.candidates);
                if (typeof recordMissionBattle === 'function') recordMissionBattle(group.candidates);
                const captureOnly = activeCandidateData.filter(entry => entry.combatContents.length).length === 1 &&
                    activeCandidateData.some(entry => !entry.combatContents.length);
                clashOverlay.classList.remove('hidden');
                setBattleTarget(group);
                renderBattleCandidates(group);
                const battleId = openBattleLuckyCardWindow(group);
                activeBattleProgressId = battleId;
                battleRollsEl.innerHTML = '';
                clashResult.innerText = "Ready";
                clashResult.style.color = "#f59e0b";
                btnStartBattle.classList.remove('hidden');
                btnStartBattle.disabled = false;
                btnStartBattle.innerText = '▶ Start';
                btnProceedBattle.classList.add('hidden');

                const startBattle = () => {
                    stopBattleCountdown();
                    btnStartBattle.onclick = null;
                    if (gameState.pendingBattle?.id === battleId) gameState.pendingBattle.started = true;
                    renderBattleLuckyCards(null, null, []);
                    btnStartBattle.classList.add('hidden');
                    clashResult.innerText = "Fighting...";
                    battleResolutionTimeout = setTimeout(() => {
                        battleResolutionTimeout = null;
                        activeCandidateData = getBattleCandidateData(group);
                        const battleDisplayData = snapshotBattleCandidateData(activeCandidateData);
                        const roll = captureOnly ? 0 : Math.random();
                        let accumulatedProbability = 0;
                        let survivorIdx = activeCandidateData.length - 1;
                        for (let idx = 0; idx < activeCandidateData.length; idx++) {
                            accumulatedProbability += activeCandidateData[idx].probability;
                            if (activeCandidateData[idx].probability > 0 && roll < accumulatedProbability) {
                                survivorIdx = idx;
                                break;
                            }
                        }

                        const survivor = group.candidates[survivorIdx];
                        const candidateDataById = new Map(
                            activeCandidateData.map(entry => [entry.candidate.pieceId, entry])
                        );
                        const battleRolls = [
                            captureOnly ? `Unopposed prisoner capture by P${survivor.player}; no battle roll.` :
                                `Winner roll ${(roll * 100).toFixed(2)}% selected ${getPlayerInfo(survivor.player).name}`
                        ];
                        const candidateResults = new Map();
                        const winnerData = candidateDataById.get(survivor.pieceId);
                        candidateResults.set(survivor.pieceId, captureOnly ? {
                            survivors: getPieceContents(survivor), casualties: [], captured: []
                        } : resolveCandidateCasualties(
                            survivor,
                            winnerData ? winnerData.casualtyProbability : 0,
                            false,
                            false,
                            battleRolls,
                            winnerData ? winnerData.probability : 0
                        ));

                        group.candidates.forEach((candidate, index) => {
                            if (index === survivorIdx) return;
                            const candidateData = candidateDataById.get(candidate.pieceId);
                            const result = resolveCandidateCasualties(
                                candidate,
                                candidateData ? candidateData.casualtyProbability : 0,
                                true,
                                false,
                                battleRolls
                            );
                            if (survivor.player === REBEL_PLAYER_ID && candidate.player !== REBEL_PLAYER_ID) {
                                result.captured.push(...result.casualties);
                                result.casualties = [];
                            }
                            eliminateDefeatedRebels(result, () => true, battleRolls);
                            candidateResults.set(candidate.pieceId, result);
                        });

                        const defender = group.candidates.find(candidate => candidate.isSallyDefender);
                        const towerUnits = tower
                            ? getPieceContents(tower).filter(unit => getUnitType(unit) === 'r')
                            : [];
                        const defenderResult = defender && candidateResults.get(defender.pieceId);
                        if (tower && defenderResult) {
                            tower.contents = [...towerUnits, ...defenderResult.survivors];
                            tower.type = getMergedPieceType(tower.contents);
                        }

                        const retreatEntries = [];
                        group.candidates
                            .filter(candidate => !candidate.isSallyDefender && candidate !== survivor)
                            .forEach(candidate => {
                                const result = candidateResults.get(candidate.pieceId);
                                const source = getPieceByIdAt(...candidate.from, candidate.pieceId);
                                if (source && source.id === candidate.pieceId) {
                                    removePieceAt(...candidate.from, candidate.pieceId);
                                }
                                if (result && result.survivors.length) {
                                    retreatEntries.push({
                                        player: candidate.player,
                                        contents: result.survivors
                                    });
                                }
                            });

                        if (survivor.isSallyAttacker) {
                            const result = candidateResults.get(survivor.pieceId);
                            const source = getPieceByIdAt(...survivor.from, survivor.pieceId);
                            if (source && source.id === survivor.pieceId) {
                                if (result.survivors.length) {
                                    source.contents = result.survivors;
                                    source.type = getMergedPieceType(source.contents);
                                } else {
                                    removePieceAt(...survivor.from, survivor.pieceId);
                                }
                            }
                        } else {
                            const result = candidateResults.get(survivor.pieceId);
                            if (tower && defender) {
                                tower.contents = [...towerUnits, ...(result ? result.survivors : [])];
                                tower.type = getMergedPieceType(tower.contents);
                            }
                        }

                        retreatEntries.forEach(entry => queueRetreat(entry.player, entry.contents, group.targetSquare));
                        candidateResults.forEach(result => result.casualties.forEach(unit =>
                            transferStoredUnitResources([survivor.player], unit)));
                        recordDeadPieces(gameState, [...candidateResults.values()].flatMap(result => result.casualties));
                        const capturedUnits = [...candidateResults.values()].flatMap(result => result.captured);
                        const captureDestination = survivor.isSallyAttacker ? survivor.from : group.targetSquare;
                        if (survivor.player === REBEL_PLAYER_ID) {
                            addRebelCaptives(capturedUnits, captureDestination, true);
                        } else {
                            beginCaptureChoices(survivor.player, capturedUnits, captureDestination, null, true);
                        }
                        renderCaptureChoices();
                        renderBattleCandidates(group, candidateResults, new Set(), battleDisplayData);
                        const casualtyCount = [...candidateResults.values()]
                            .reduce((count, result) => count + result.casualties.length, 0);
                        const winnerPlayer = getPlayerInfo(survivor.player);
                        clashResult.innerText = `${winnerPlayer.name} wins Sally Out · 💀${casualtyCount} · ⛓${capturedUnits.length}`;
                        clashResult.style.color = winnerPlayer.color;
                        renderBattleRolls(battleRolls);
                        logAction(`⚔️ <b>SALLY OUT</b> at ${coordsToNotation(...group.targetSquare)}: ` +
                            `<b>P${survivor.player} (${winnerPlayer.name})</b> won · 💀 ${casualtyCount} casualties.`);
                        btnProceedBattle.classList.remove('hidden');
                        btnProceedBattle.disabled = false;
                        btnProceedBattle.innerText = 'Proceed →';
                        prepareAutomaticProceed(proceedBattle);
                    }, captureOnly ? 0 : 1000);
                };
                btnStartBattle.onclick = () =>
                    runBattleProgressAction('start', battleId, startBattle);

                const proceedBattle = () => {
                    stopBattleCountdown();
                    automaticProceedAction = null;
                    if (gameState.pendingCapture) return;
                    clashOverlay.classList.add('hidden');
                    clearBattleTarget();
                    closeBattleLuckyCardWindow(battleId);
                    activeBattleProgressId = null;
                    document.getElementById('battle-field-container').innerHTML = '';
                    battleRollsEl.innerHTML = '';
                    btnStartBattle.onclick = null;
                    btnProceedBattle.onclick = null;
                    syncSieges();
                    resolve();
                };
                btnProceedBattle.onclick = () =>
                    runBattleProgressAction('proceed', battleId, proceedBattle);
                if (gameState.autoBattles) prepareAutomaticBattle(startBattle);
                else if (captureOnly) startBattle();
            });
        }

        // Modal triggers
        btnRules.addEventListener('click', () => {
            document.getElementById('rules-modal').classList.remove('hidden');
        });
        btnEditNames.addEventListener('click', showPlayerNamesEditor);
        document.getElementById('btn-cancel-names').addEventListener('click', () => {
            playerNamesModal.classList.add('hidden');
        });
        document.getElementById('btn-save-names').addEventListener('click', savePlayerNames);
        document.getElementById('btn-close-rules').addEventListener('click', () => {
            document.getElementById('rules-modal').classList.add('hidden');
        });
        document.getElementById('btn-ack-rules').addEventListener('click', () => {
            document.getElementById('rules-modal').classList.add('hidden');
        });

        const requestNewGame = () => Multiplayer.onNewGameRequested();
        btnRestart.addEventListener('click', requestNewGame);
        document.getElementById('btn-gameover-restart').addEventListener('click', requestNewGame);
        document.querySelectorAll('.custom-piece-option').forEach(button => {
            button.addEventListener('click', () => {
                gameState.customSetupType = button.dataset.pieceType;
                document.querySelectorAll('.custom-piece-option').forEach(option => option.classList.remove('selected'));
                button.classList.add('selected');
            });
        });
        btnResetCustomSetup.addEventListener('click', () => {
            gameState.customSetupBoard = createEmptySetupBoard();
            gameState.nextUnitSequence = Array(PLAYERS.length).fill(1);
            customSetupStatusEl.innerText = 'Pieces reset. Your terrain and resources are unchanged.';
            refreshCustomMapPreview();
        });
        btnSaveCustomSetup.addEventListener('click', saveCustomSetup);
        btnLoadCustomSetup.addEventListener('click', () => {
            renderSavedSetups(customSavedSetupListEl, true);
            customSavedSetupListEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        btnConfirmCustomSetup.addEventListener('click', confirmCustomSetup);
        document.getElementById('btn-custom-generate-map').addEventListener('click', generateCustomMapPreview);
        document.getElementById('custom-map-shape').addEventListener('change', event => {
            const previous = gameState.mapShape;
            const shape = event.target.value;
            const seed = document.getElementById('custom-map-seed').value.trim();
            let map;
            try {
                map = getTerritoryMap(gameState.boardSize, seed, gameState.provinceDistribution,
                    gameState.provinceSizeVariety, false, gameState.seaShape, shape);
            } catch (error) {
                if (!(error instanceof ProvinceGenerationError)) throw error;
                event.target.value = previous;
                customSetupStatusEl.innerText = error.message;
                return;
            }
            if (gameState.customSetupBoard.some((row, r) =>
                row.some((piece, c) => piece && map.provinceCells[r * gameState.boardSize + c] < 0))) {
                event.target.value = previous;
                customSetupStatusEl.innerText = 'Remove pieces from the new sea territories before changing mainland style.';
                return;
            }
            if (customMapPreview && !window.confirm('Changing mainland style replaces terrain and resources. Keep your pieces?')) {
                event.target.value = previous;
                return;
            }
            gameState.mapShape = shape;
            invalidateCustomMapPreview();
            ensureCustomMap();
            refreshCustomMapPreview();
            customSetupStatusEl.innerText = 'Mainland style updated. Sea territories are read-only.';
        });
        const updateCustomMapSeed = () => {
            document.getElementById('mp-map-seed').value = document.getElementById('custom-map-seed').value;
            refreshCustomMapPreview();
        };
        document.getElementById('custom-map-seed').addEventListener('input', updateCustomMapSeed);
        document.getElementById('btn-custom-random-seed').addEventListener('click', () => {
            document.getElementById('custom-map-seed').value = createRandomMapSeed();
            updateCustomMapSeed();
        });

        // Start game on load
        window.onload = function() {
            Multiplayer.showMainMenu();
        };
