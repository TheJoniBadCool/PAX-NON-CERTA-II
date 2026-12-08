function renderRetreatTable() {
    gameState.retreating.forEach((entries, index) => {
        const player = PLAYERS[index];
        const text = entries.length
            ? entries.map(entry => `
                <div class="retreat-entry${typeof isLuckyRetreatTarget === 'function' && isLuckyRetreatTarget(index + 1, entry.id) ? ' lucky-retreat-target' : ''}"${typeof isLuckyRetreatTarget === 'function' && isLuckyRetreatTarget(index + 1, entry.id) ? ` data-lucky-retreat="${escapeHtml(entry.id)}" role="button" tabindex="0" aria-label="Rally this retreating army"` : ''}>
                    <span class="retreat-units">${entry.contents.map(unit =>
                        `<span class="retreat-unit ${player.class}" title="${escapeHtml(`${getUnitName(unit)}${isMercenary(unit) ? ` · ${getUnitStats(unit)}` : ''}${getRoutedStacks(unit) ? ` · ${getRoutedStats(unit, entry.reentryRound)} after return` : ''}`)}">${PIECE_SVGS[getUnitType(unit)]}${mercenaryBadge(unit)}<span class="retreat-timer">(${Math.max(entry.reentryRound - gameState.round, 0)})</span></span>`
                    ).join('')}</span>
                </div>
            `).join('')
            : '<span class="retreat-empty">—</span>';
        document.getElementById(`retreat-p${player.id}`).innerHTML =
            `<span class="retreat-flag" aria-hidden="true">⚑</span><span class="retreat-entries">${text}</span>`;
    });
    renderDeadPieces();
    renderPrisoners();
}

function renderDeadPieces() {
    gameState.deadPieces.forEach((units, index) => {
        const player = PLAYERS[index];
        const text = units.length
            ? units.map(unit =>
                `<span class="dead-unit ${player.class}" title="${escapeHtml(getUnitName(unit))}">${PIECE_SVGS[getUnitType(unit)]}</span>`
            ).join('')
            : '<span class="retreat-empty">—</span>';
        document.getElementById(`dead-p${player.id}`).innerHTML =
            `<span class="dead-flag" aria-hidden="true">💀</span><span class="dead-units">${text}</span>`;
    });
}

function renderPrisoners() {
    const held = PLAYERS.map(() => new Map());
    const addUnits = units => units.forEach(unit => {
        if (isPrisoner(unit) && held[unit.prisonerOf - 1]) {
            held[unit.prisonerOf - 1].set(unit.id, unit);
        }
    });
    gameState.board.forEach(row => row.forEach(square => {
        getSquarePieces(square).forEach(piece => addUnits(getPieceContents(piece)));
    }));
    gameState.retreating.forEach(entries => entries.forEach(entry => addUnits(entry.contents)));
    if (gameState.captureRecipient) addUnits(getPieceContents(gameState.captureRecipient));
    held.forEach((units, index) => {
        const text = units.size
            ? [...units.values()].map(unit =>
                `<span class="prisoner-unit ${getUnitDisplayClass(unit, index + 1)}" title="${escapeHtml(getUnitName(unit))}" role="img" aria-label="${escapeHtml(getUnitName(unit))}">${PIECE_SVGS[getUnitType(unit)]}</span>`
            ).join('')
            : '<span class="retreat-empty">—</span>';
        document.getElementById(`prisoners-p${index + 1}`).innerHTML =
            `<span class="prisoners-flag" aria-hidden="true">${PRISONER_CHAIN_SVG}</span><span class="prisoners-units">${text}</span>`;
    });
}

function updateRoundDisplay() {
    roundTagEl.innerText = `Round ${gameState.round}`;
    const completedRounds = gameState.round - 1;
    const interval = MISSION_BATCH_ROUNDS;
    const cycleProgress = completedRounds % interval + 1;
    const clock = document.getElementById('round-clock');
    const productionInterval = getResourceProductionInterval();
    const roundsUntilProduction = productionInterval - completedRounds % productionInterval;
    const roundLabel = roundsUntilProduction === 1 ? 'round' : 'rounds';
    const description = `Round clock: round ${cycleProgress} of ${interval} in the mission cycle; province food decreases after rounds 4, 8, and 12; mercenary purchase opportunities on rounds 3, 6, 9, and 12 in multiplayer; purchases available every round during planning; new missions at the end of each cycle; resource production in ${roundsUntilProduction} ${roundLabel}`;
    document.querySelectorAll('#round-clock-slices .round-clock-slice').forEach((slice, index) => {
        slice.classList.toggle('filled', index < cycleProgress);
    });
    document.getElementById('round-clock-status').innerText = `${cycleProgress} / ${interval}`;
    clock.setAttribute('aria-label', description);
    clock.title = description;
    renderObjectives();
}

let completedGoalsPlayer = null;

function renderObjectives() {
    const panel = document.getElementById('objectives-panel');
    panel.classList.remove('hidden');
    const rows = document.getElementById('objectives-list');
    const temporaryPanel = document.getElementById('temporary-objectives-panel');
    const temporaryRows = document.getElementById('temporary-objectives-list');
    const completedGoals = document.getElementById('completed-goals');
    const completedObjectives = document.getElementById('completed-objectives-list');
    const completedMissions = document.getElementById('completed-missions-list');
    if (completedGoalsPlayer !== gameState.turnIndex) completedGoals.open = false;
    completedGoalsPlayer = gameState.turnIndex;
    completedObjectives.innerHTML = '';
    completedMissions.innerHTML = '';
    rows.innerHTML = '';
    temporaryRows.innerHTML = '';
    temporaryPanel.classList.add('hidden');
    document.getElementById('objectives-score').innerText = '';
    document.getElementById('temporary-objectives-summary').innerText = '';
    const index = gameState.turnIndex;
    document.getElementById('objectives-title').innerText = `${PLAYERS[index].name} objectives and missions`;
    document.getElementById('objectives-score').innerText =
        `${gameState.scores[index]} pts | Win: ${gameState.victoryPoints} | Defeat: ${gameState.defeatPoints}`;
    rows.innerHTML = gameState.objectives[index].map(objective => `
        <li class="objective-item${objective.completed ? ' objective-completed' : ''}">
            <input type="checkbox" disabled ${objective.completed ? 'checked' : ''} aria-label="${escapeHtml(getObjectiveLabel(objective, index + 1))}">
            <span class="${objective.points < 0 ? 'objective-penalty' : 'objective-reward'}">${objective.points > 0 ? '+' : ''}${objective.points}</span>
            <span class="objective-label">${escapeHtml(getObjectiveLabel(objective, index + 1))}</span>
        </li>
    `).join('');
    const batch = gameState.missionBatches?.[index];
    const renderCompleted = (label, points) =>
        `<li class="objective-item objective-completed"><span aria-hidden="true">✓</span><span class="${points < 0 ? 'objective-penalty' : 'objective-reward'}">${points > 0 ? '+' : ''}${points}</span><span class="objective-label">${escapeHtml(label)}</span></li>`;
    completedObjectives.innerHTML = gameState.objectives[index].filter(objective => objective.completed)
        .map(objective => renderCompleted(getObjectiveLabel(objective, index + 1), objective.points)).join('') ||
        '<li>None yet</li>';
    completedMissions.innerHTML = (batch?.completedMissions || [])
        .map(mission => renderCompleted(getMissionLabel(mission), mission.points)).join('') ||
        '<li>None yet</li>';
    if (batch) {
        temporaryPanel.classList.remove('hidden');
        document.getElementById('temporary-objectives-summary').innerText =
            `Refresh after round ${batch.expiresRound} · mission points ${gameState.missionPoints[index] >= 0 ? '+' : ''}${gameState.missionPoints[index]} · −2 if none succeed (when available)`;
        temporaryRows.innerHTML = batch.missions.map((mission, missionIndex) => {
            const label = getMissionLabel(mission);
            return `<li class="objective-item mission-item${mission.status === 'completed' ? ' objective-completed' : ''}">
                <input type="checkbox" disabled ${mission.status === 'completed' ? 'checked' : ''} aria-label="${escapeHtml(label)}">
                <span class="objective-reward">+${mission.points}</span>
                <span class="objective-label">${escapeHtml(label)}${mission.status === 'failed' ? ' (failed)' : ''}</span>
                <button type="button" class="mission-locate" data-mission-index="${missionIndex}" aria-label="Locate ${escapeHtml(label)}" title="Highlight target squares without changing visibility">🔍</button>
            </li>`;
        }).join('');
    }
}

function renderObjectiveIntelReports(reports, includeTarget = false) {
    return reports.map(report =>
        `<li><strong>${escapeHtml(LUCKY_CARD_TYPES[report.type].label)}${includeTarget ? `: ${escapeHtml(PLAYERS[report.target - 1].name)}` : ''} · Round ${report.round}</strong><ul>${report.objectives.map(objective =>
            `<li>${escapeHtml(objective.label)} (${objective.points > 0 ? '+' : ''}${objective.points} pts; ${escapeHtml(objective.status)})</li>`
        ).join('')}</ul></li>`
    ).join('');
}

function renderPlayerIntel(index) {
    const name = document.getElementById(`card-p${index + 1}`).querySelector('.player-name');
    let panel = document.getElementById(`player-intel-p${index + 1}`);
    const visible = gameState.activePlayers[index] && index !== gameState.turnIndex;
    if (!panel && visible) {
        panel = document.createElement('details');
        panel.id = `player-intel-p${index + 1}`;
        panel.className = 'player-intel diplomacy-menu';
        panel.innerHTML = '<summary class="player-intel-button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg></summary><div class="diplomacy-popup player-intel-popup"></div>';
        name.before(panel);
    }
    if (!panel) return;
    panel.classList.toggle('hidden', !visible);
    panel.classList.toggle('intel-align-right',
        gameState.activePlayers.slice(0, index).filter(Boolean).length % 4 >= 2);
    if (!visible || panel.intelViewer !== gameState.turnIndex) panel.open = false;
    panel.intelViewer = gameState.turnIndex;
    const popup = panel.querySelector('.player-intel-popup');
    if (!visible) {
        popup.innerHTML = '';
        return;
    }
    const summary = panel.querySelector('summary');
    const label = `Show private intel on ${PLAYERS[index].name}`;
    summary.setAttribute('aria-label', label);
    summary.setAttribute('title', label);
    summary.style.color = PLAYERS[index].color;
    const reports = (gameState.objectiveIntel?.[gameState.turnIndex] || [])
        .filter(report => report.target === index + 1);
    const intel = renderObjectiveIntelReports(reports);
    popup.innerHTML = `<strong>Private intel on ${escapeHtml(PLAYERS[index].name)}</strong>${intel
        ? `<span>Snapshots at the time played; no live updates.</span><ul>${intel}</ul>`
        : '<span>No intel gathered yet.</span>'}`;
}

document.getElementById('temporary-objectives-list').addEventListener('click', event => {
    const button = event.target.closest('.mission-locate');
    if (!button) return;
    const batch = gameState.missionBatches?.[gameState.turnIndex];
    const mission = batch?.missions[Number(button.dataset.missionIndex)];
    if (!mission || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
    const targets = getMissionTargetSquares(mission, gameState.turnIndex + 1);
    Array.from(boardEl.children).forEach(square => square.classList.remove('sq-mission-target'));
    targets.forEach(([r, c]) => boardEl.children[r * gameState.boardSize + c]?.classList.add('sq-mission-target'));
    button.title = targets.length ? 'Target highlighted without changing visibility' : 'Target is not currently on the board';
});

function renderLuckyCards(player, visible) {
    let panel = document.getElementById(`lucky-cards-p${player}`);
    if (!panel && visible) {
        panel = document.createElement('details');
        panel.id = `lucky-cards-p${player}`;
        panel.className = 'lucky-cards diplomacy-menu';
        panel.innerHTML = `<summary class="diplomacy-button" title="Your Lucky Cards" aria-label="Your Lucky Cards">${renderLuckyCardBack()}</summary><div class="diplomacy-popup resource-purchase-options lucky-card-options" aria-label="Your Lucky Cards"></div>`;
        document.getElementById(`resource-purchases-p${player}`).before(panel);
    }
    if (!panel) return;
    panel.classList.toggle('hidden', !visible);
    if (!visible) {
        panel.open = false;
        panel.querySelector('.lucky-card-options').innerHTML = '';
        return;
    }
    const enabled = canUseLuckyCards(player);
    const hand = gameState.luckyCards[player - 1]
        .filter(card => Object.hasOwn(LUCKY_CARD_TYPES, card.type));
    panel.querySelector('summary').setAttribute('aria-label', `Your Lucky Cards: ${hand.length}`);
    const groups = new Map();
    hand.forEach(card => {
        const group = groups.get(card.type);
        if (group) group.count++;
        else groups.set(card.type, { card, count: 1 });
    });
    const renderCard = ({ card, count }) => {
        const type = LUCKY_CARD_TYPES[card.type];
        const tooltip = `${type.label}: ${type.description} Single use.`;
        const label = `${tooltip}${count > 1 ? ` ${count} cards.` : ''}`;
        const badge = count > 1 ? `<span class="lucky-card-count" aria-hidden="true">x${count}</span>` : '';
        const targets = card.type === 'steal'
            ? RESOURCE_TYPES.map(resource =>
                `<button type="button" class="resource-purchase-button" data-lucky-use="${card.id}" data-lucky-target="${resource.key}">${resource.icon} ${resource.label}</button>`).join('')
            : ['burglar', 'immobilize', 'intercept', 'expose-ambition', 'steal-mission-plans', 'spy-plans'].includes(card.type)
            ? getLuckyPlayerTargets(player, card.type).length ? '' : '<span>No eligible players.</span>'
            : card.type === 'harvest'
            ? ''
            : ['rebel-pawn', 'blacksmith-gift', 'builders-tax-cut', 'bishop-invisibility', 'watchtower', 'sabotage', 'harass', 'force-march'].includes(card.type)
            ? getBoardLuckyCardTargets(player, card.type).length
                ? ''
                : '<span>No eligible board targets.</span>'
            : card.type === 'rally-home'
            ? getRallyHomeTargets(player).length ? '' : '<span>No retreating armies to rally.</span>'
            : ['ambush-ward', 'highground-ward', 'inspiring-speech'].includes(card.type)
            ? ''
            : '';
        if (card.type === 'harvest' || card.type === 'prisoner-release') {
            return `<div class="lucky-card-entry"><button type="button" class="lucky-card-button" data-lucky-use="${card.id}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"${enabled ? '' : ' disabled'}>${type.icon}${badge}</button></div>`;
        }
        return `<div class="lucky-card-entry"><button type="button" class="lucky-card-button" data-lucky-select="${card.id}" aria-expanded="false" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"${enabled ? '' : ' disabled'}>${type.icon}${badge}</button><div class="lucky-card-targets hidden" data-lucky-targets="${card.id}">${targets}</div></div>`;
    };
    const sections = Object.entries(LUCKY_CARD_CATEGORIES).map(([category, { label, types }]) => {
        const buy = renderPurchaseControl(player, 'lucky', category, `Buy a random ${label} Lucky Card`,
            'lucky-card-button', renderLuckyCardBack(true));
        const cards = Array.from(groups.values()).filter(({ card }) => types.includes(card.type))
            .map(renderCard).join('');
        return `<section class="lucky-card-section" aria-label="${escapeHtml(label)} Lucky Cards"><strong>${escapeHtml(label)}</strong><div class="lucky-card-row">${buy}<span class="lucky-card-separator" aria-hidden="true"></span><div class="lucky-card-hand">${cards}</div></div></section>`;
    }).join('');
    const catalog = Object.entries(LUCKY_CARD_CATEGORIES).map(([category, { label }]) => {
        const cards = getLuckyCardTypes(category).map(key => LUCKY_CARD_TYPES[key]).map(type =>
            `<li><span class="lucky-card-catalog-icon">${type.icon}</span><span><strong>${escapeHtml(type.label)}</strong><br>${escapeHtml(type.description)}</span></li>`
        ).join('');
        return `<strong>${escapeHtml(label)}</strong><ul>${cards}</ul>`;
    }).join('');
    const intel = renderObjectiveIntelReports(gameState.objectiveIntel?.[player - 1] || [], true);
    panel.querySelector('.lucky-card-options').innerHTML =
        `<button type="button" class="lucky-card-help-toggle" data-lucky-help aria-expanded="false" aria-controls="lucky-card-catalog-p${player}" title="Show possible Lucky Cards">?</button><div id="lucky-card-catalog-p${player}" class="lucky-card-catalog hidden"><span class="resource-purchase-notice">Keep cards indefinitely. Use once during unlocked planning; effects cannot be undone.</span><strong>Possible Lucky Cards</strong><ul>${catalog}</ul></div>${sections}${intel ? `<details class="objective-intel"><summary>Private objective reports</summary><span>Snapshots at the time played; no live updates.</span><ul>${intel}</ul></details>` : ''}`;
}

function updatePlayerCards() {
    const tradeModal = document.getElementById('resource-trade-modal');
    if (!tradeModal.classList.contains('hidden') &&
        (gameState.phase !== 'PLANNING' || gameState.eliminated[gameState.turnIndex] ||
            gameState.committed[gameState.turnIndex])) {
        tradeModal.classList.add('hidden');
    }
    if (!tradeModal.classList.contains('hidden')) updateResourceTradeAvailability();
    for (let i = 0; i < PLAYERS.length; i++) {
        const card = document.getElementById(`card-p${i + 1}`);
        card.style.display = gameState.activePlayers[i] ? '' : 'none';
        const badge = document.getElementById(`badge-p${i + 1}`);
        const hordeBadge = document.getElementById(`horde-p${i + 1}`);
        let hideBadge = false;
        card.querySelector('.player-name').innerText = PLAYERS[i].name;
        card.querySelector('.player-name').style.color = PLAYERS[i].color;
        renderPlayerIntel(i);
        hordeBadge.classList.toggle('hidden',
            !gameState.activePlayers[i] || !gameState.horde[i]);

        if (gameState.eliminated[i]) {
            card.className = `player-card player-p${i + 1} eliminated`;
            badge.innerText = 'ELIMINATED';
            badge.style.background = 'rgba(148, 163, 184, 0.2)';
            badge.style.color = '#94a3b8';
        } else {
            const info = Multiplayer.getBadge(i);
            card.className = `player-card player-p${i + 1}${i === gameState.turnIndex ? ' active-turn' : ''}`;
            badge.innerText = info.text;
            hideBadge = !!info.hidden;
            badge.style.background = info.ready ? `${PLAYERS[i].color}33` : 'rgba(255,255,255,0.05)';
            badge.style.color = info.ready ? PLAYERS[i].color : 'var(--text-muted)';
        }
        badge.classList.toggle('hidden', hideBadge);
        const resources = document.getElementById(`resources-p${i + 1}`);
        const currentPlayerCanManage = i === gameState.turnIndex && gameState.activePlayers[i] &&
            ['PLANNING', 'COMMITTED'].includes(gameState.phase);
        const resourcesVisible = gameState.activePlayers[i] &&
            (i === gameState.turnIndex || gameState.showResourcesToOthers);
        resources.classList.toggle('hidden', !resourcesVisible);
        resources.innerHTML = resourcesVisible ? RESOURCE_TYPES.map(resource =>
            `<span class="resource-stock" title="${resource.label}" aria-label="${resource.label}: ${gameState.resources[i][resource.key]}"><span class="resource-stock-icon" data-resource-icon="${resource.key}" aria-hidden="true">${resource.icon}</span><span>${gameState.resources[i][resource.key]}</span></span>`
        ).join('') : '';
        const purchases = document.getElementById(`resource-purchases-p${i + 1}`);
        const showShop = currentPlayerCanManage && !gameState.eliminated[i] &&
            ['PLANNING', 'COMMITTED'].includes(gameState.phase);
        purchases.classList.toggle('hidden', !showShop);
        if (!showShop) purchases.open = false;
        const purchaseOptions = document.getElementById(`resource-purchase-options-p${i + 1}`);
        purchaseOptions.innerHTML = showShop ? renderResourcePurchaseOptions(i + 1) : '';
        purchases.classList.toggle('shopping-available',
            showShop && !!purchaseOptions.querySelector('button[data-purchase]:not(:disabled)'));
        renderLuckyCards(i + 1, showShop);
        const stopLabel = isPlayerImmobilized(i + 1)
            ? `Stop Sign: immobilized through round ${gameState.immobilizedUntilRound[i]}.` : '';
        card.setAttribute('title', stopLabel);
        renderPlayerDiplomacy(i);
    }
    if (typeof refreshLuckyPlayerTargets === 'function') refreshLuckyPlayerTargets();
    if (typeof PrivateChat !== 'undefined') PrivateChat.renderButtons();
    playResourceProductionAnimations();
    const p = PLAYERS[gameState.turnIndex];
    activePlayerNameEl.innerText = `You are ${p.name} (Player ${p.id})`;
    activePlayerNameEl.style.color = p.color;
    if (gameState.multiplayer) Multiplayer.refreshControls();
    updateRoundDisplay();
}

function diplomacyBall(index) {
    return `<span class="diplomacy-ball" style="background:${PLAYERS[index].color}" title="${escapeHtml(PLAYERS[index].name)}" role="img" aria-label="${escapeHtml(PLAYERS[index].name)}"></span>`;
}

function diplomacyIcon(status) {
    return `<span class="diplomacy-icon${status === 'allied' ? ' diplomacy-handshake' : ''}" aria-hidden="true">${status === 'allied' ? '🤝' : '⚔️'}</span>`;
}

function diplomacyButton(target, action, icon, label, disabled = false) {
    return `<button type="button" class="diplomacy-button" data-target="${target}" data-diplomacy-action="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"${disabled ? ' disabled' : ''}>${icon}</button>`;
}

function allianceReplyButtons(sender) {
    return diplomacyButton(sender, 'accept', '✓', `Accept alliance with ${PLAYERS[sender].name}`) +
        diplomacyButton(sender, 'decline', '✕', `Decline alliance with ${PLAYERS[sender].name}`);
}

function resourceTradeButton(target, action, label, id = null, disabled = false, accessibleLabel = null) {
    return `<button type="button" class="diplomacy-button" data-target="${target}" data-trade-action="${action}"${id === null ? '' : ` data-trade-id="${id}"`}${accessibleLabel === null ? '' : ` title="${escapeHtml(accessibleLabel)}" aria-label="${escapeHtml(accessibleLabel)}"`}${disabled ? ' disabled' : ''}>${label}</button>`;
}

function formatResourceTradeAmounts(amounts) {
    const nonzero = Object.fromEntries(Object.entries(amounts).filter(([, amount]) => amount > 0));
    return Object.keys(nonzero).length ? formatResourceCost(nonzero) : 'Nothing';
}

function renderResourceTrade(trade, viewer) {
    const incoming = trade.to === viewer;
    const summary = `<span>${incoming ? 'They give' : 'You give'}: ${formatResourceTradeAmounts(trade.give)}; ${incoming ? 'you give' : 'they give'}: ${formatResourceTradeAmounts(trade.receive)}</span>`;
    const buttons = incoming
        ? resourceTradeButton(trade.from, 'accept', 'Accept exchange', trade.id) +
            resourceTradeButton(trade.from, 'decline', 'Decline exchange', trade.id)
        : resourceTradeButton(trade.to, 'cancel', 'Cancel exchange', trade.id,
            gameState.committed[viewer] || Multiplayer.isPendingCommit());
    return `<div class="resource-trade-request">${incoming ? '<span class="diplomacy-request-alert" role="status">Exchange request!</span>' : '<span>Exchange pending</span>'}${summary}${buttons}</div>`;
}

function showResourceTradeProposal(target) {
    if (gameState.phase !== 'PLANNING' || gameState.committed[gameState.turnIndex] ||
        Multiplayer.isPendingCommit()) return;
    document.getElementById('resource-trade-target').value = String(target);
    document.getElementById('resource-trade-title').innerText = `Resource exchange with ${PLAYERS[target].name}`;
    document.getElementById('resource-trade-error').innerText = '';
    document.getElementById('resource-trade-amounts').innerHTML = RESOURCE_TYPES.map(({ key, label, icon }) =>
        `<tr><th scope="row">${icon} ${escapeHtml(label)}</th>${['give', 'receive'].map(side =>
            `<td><span class="resource-trade-amount"><input class="resource-trade-input" type="number" name="${side}-${key}" data-side="${side}" data-resource="${key}" aria-label="${side === 'give' ? 'You give' : 'They give'} ${escapeHtml(label)}" min="0" step="1" value="0" required><span class="resource-trade-available"></span></span></td>`
        ).join('')}</tr>`
    ).join('');
    updateResourceTradeAvailability();
    document.getElementById('resource-trade-modal').classList.remove('hidden');
}

function updateResourceTradeAvailability() {
    const target = Number(document.getElementById('resource-trade-target').value);
    document.querySelectorAll('#resource-trade-amounts .resource-trade-input').forEach(input => {
        const own = input.dataset.side === 'give';
        const stock = own || gameState.showResourcesToOthers
            ? gameState.resources[own ? gameState.turnIndex : target]?.[input.dataset.resource]
            : null;
        const known = Number.isSafeInteger(stock) && stock >= 0;
        const insufficient = known && input.valueAsNumber > stock;
        const available = input.parentElement.querySelector('.resource-trade-available');
        available.textContent = `/${known ? stock : '?'}`;
        available.title = known ? `${stock} available` : 'Available amount is private';
        input.parentElement.classList.toggle('insufficient', insufficient);
        input.setAttribute('aria-invalid', String(insufficient));
        input.title = insufficient ? `Only ${stock} available` : available.title;
    });
}

function renderPlayerDiplomacy(index) {
    const panel = document.getElementById(`diplomacy-p${index + 1}`);
    const actions = document.getElementById(`diplomacy-actions-p${index + 1}`);
    const card = document.getElementById(`card-p${index + 1}`);
    card.classList.remove('diplomacy-incoming');
    panel.innerHTML = '';
    actions.innerHTML = '';
    if (!gameState.activePlayers[index] || gameState.eliminated[index]) return;
    const opponents = PLAYERS.map((_, i) => i).filter(other => other !== index &&
        gameState.activePlayers[other] && !gameState.eliminated[other]);
    panel.innerHTML = ['war', 'allied'].map(status => {
        const others = opponents.filter(other => getDiplomacyPair(index, other).status === status);
        if (!others.length && status === 'war') return '';
        const label = status === 'allied' ? (others.length ? 'Allied with' : 'No allies') : 'At war with';
        return `<span class="diplomacy-group" role="group" aria-label="${label}">${diplomacyIcon(status)}${others.map(diplomacyBall).join('')}</span>`;
    }).filter(Boolean).join('<span class="diplomacy-separator" aria-hidden="true">|</span>');
    const me = gameState.turnIndex;
    const planning = ['PLANNING', 'COMMITTED'].includes(gameState.phase);
    if (!planning || !opponents.includes(me)) return;
    const pair = getDiplomacyPair(me, index);
    const trade = getPendingResourceTrades().find(entry =>
        (entry.from === me && entry.to === index) || (entry.from === index && entry.to === me));
    const tradeButton = resourceTradeButton(index, 'propose', '<span aria-hidden="true">⇄</span>',
        null, Boolean(trade) || gameState.committed[me] || Multiplayer.isPendingCommit(),
        `Exchange resources with ${PLAYERS[index].name}`);
    if (pair.requestedBy !== null) {
        actions.innerHTML = tradeButton + `<span class="diplomacy-pending" title="Alliance request pending" aria-label="Alliance request pending">${diplomacyIcon('allied')}…</span>`;
        if (pair.requestedBy === index) {
            card.classList.add('diplomacy-incoming');
            actions.innerHTML += `<span class="diplomacy-request-alert" role="status">Alliance request!</span>` +
                allianceReplyButtons(index);
        }
    } else {
        const allied = pair.status === 'allied';
        const roundLocked = pair.changedRound === gameState.round;
        const locked = roundLocked ||
            gameState.committed[me] || Multiplayer.isPendingCommit();
        const reason = roundLocked ? 'Relationship locked until next round' :
            locked ? 'Unlock your plan before initiating diplomacy' :
                '';
        const war = diplomacyButton(index, 'war', `${diplomacyIcon('war')} Declare War`,
            reason || (allied ? `Declare war on ${PLAYERS[index].name}` : 'Already at war'), locked || !allied);
        const request = diplomacyButton(index, 'request', `${diplomacyIcon('allied')} Request Allegiance`,
            reason || (allied ? 'Already allied' : `Request alliance with ${PLAYERS[index].name}`), locked || allied);
        actions.innerHTML = tradeButton + `<details class="diplomacy-menu"><summary class="diplomacy-button" title="Diplomacy with ${escapeHtml(PLAYERS[index].name)}" aria-label="Diplomacy with ${escapeHtml(PLAYERS[index].name)}">${diplomacyIcon(pair.status)}</summary><div class="diplomacy-popup">${war}${request}${reason ? `<span class="diplomacy-lock-reason">${reason}</span>` : ''}</div></details>`;
    }
    if (trade) {
        actions.innerHTML += renderResourceTrade(trade, me);
        if (trade.to === me) card.classList.add('diplomacy-incoming');
    }
}
