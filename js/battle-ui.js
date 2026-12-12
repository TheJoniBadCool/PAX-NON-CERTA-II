function battleStat(icon, value, description, className = '') {
    const label = escapeHtml(description);
    return `<span class="battle-stat ${className}" role="img" tabindex="0" title="${label}" aria-label="${label}"><span aria-hidden="true">${icon} ${value}</span></span>`;
}

function renderBattleRolls(rolls) {
    battleRollsEl.innerHTML = `<details class="battle-roll-section">
        <summary title="Show the winner and casualty rolls">🎲 Rolls <span>${rolls.length}</span></summary>
        <div class="battle-roll-list">${rolls.map(roll => `<div>${escapeHtml(roll)}</div>`).join('')}</div>
    </details>`;
}

function renderBattleLuckyCards(group, battleId, options = group ? getBattleLuckyCardOptions(group) : [],
    playerFilter = null) {
    const container = document.getElementById('battle-lucky-cards');
    if (!container) return;
    const localPlayers = playerFilter === null
        ? gameState.multiplayer
            ? [Multiplayer.getMyIndex() + 1]
            : [...new Set(options.map(option => option.player))]
        : playerFilter;
    const buttons = [];
    localPlayers.forEach(player => {
        const playerOptions = options.filter(option => option.player === player);
        if (!playerOptions.length) return;
        ['inspiring-speech', 'ambush-ward', 'highground-ward'].forEach(cardType => {
            const card = gameState.luckyCards[player - 1]?.find(entry => entry.type === cardType);
            const eligible = playerOptions.some(option => option.cardType === cardType);
            const reason = !card ? 'Not in your hand' : !eligible ? 'Not applicable to this battle' : '';
            const title = `${LUCKY_CARD_TYPES[cardType].description}${reason ? ` ${reason}.` : ''}`;
            buttons.push(`<button type="button" class="btn btn-secondary" data-battle-card="${escapeHtml(card?.id || '')}" data-battle-id="${escapeHtml(battleId)}" data-battle-player="${player}" title="${escapeHtml(title)}"${card && eligible ? '' : ' disabled'}>Player ${player}: Use ${escapeHtml(LUCKY_CARD_TYPES[cardType].label)}</button>`);
        });
    });
    if (buttons.length) buttons.unshift(
        '<span class="battle-card-hint">Eligible players may use battle cards before the roll.</span>');
    container.innerHTML = buttons.join('');
    container.classList.toggle('hidden', !buttons.length);
}

if (typeof document !== 'undefined') {
    document.getElementById('battle-lucky-cards')?.addEventListener('click', event => {
        const button = event.target.closest('[data-battle-card]');
        if (!button || button.disabled) return;
        const player = Number(button.dataset.battlePlayer);
        if (gameState.multiplayer && !Multiplayer.isHost()) {
            Multiplayer.requestBattleLuckyCard(button.dataset.battleCard, button.dataset.battleId);
            button.disabled = true;
            return;
        }
        const error = useBattleLuckyCard(player, button.dataset.battleCard, button.dataset.battleId);
        if (error) {
            hintTextEl.innerText = error;
            return;
        }
        updatePlayerCards();
        if (gameState.multiplayer) Multiplayer.syncNow();
    });
}

function renderBattleCandidates(group, candidateResults = null, retreatedUnitIds = new Set(),
    candidateData = getBattleCandidateData(group)) {
    battleCandidatesEl.innerHTML = candidateData.map(entry => {
        const candidate = entry.candidate;
        const player = getPlayerInfo(candidate.player);
        const allied = Boolean(candidate.members);
        const hasTower = entry.contents.some(unit => getUnitType(unit) === 'r');
        const anyTower = candidateData.some(other => other.contents.some(unit => getUnitType(unit) === 'r'));
        const stationaryTower = candidateData.some(other => other.candidate.isStationary &&
            other.contents.some(unit => getUnitType(unit) === 'r'));
        const winnerSiege = group.type !== 'SALLY' && (allied ? anyTower : entry.towerDefender && !hasTower);
        const loserSiege = group.type !== 'SALLY' && (allied ? anyTower : stationaryTower);
        const formatOdds = chance => {
            const percent = chance * 100;
            if (percent > 0 && percent < 0.01) return '<0.01';
            return percent > 0 && percent < 1 ? percent.toFixed(2) : Math.round(percent);
        };
        const icons = entry.contents
            .map(unit => {
                const result = candidateResults && candidateResults.get(candidate.pieceId);
                const isDead = result && result.casualties.some(dead => dead.id === unit.id);
                const isCaptured = result && (result.captured || []).some(captive => captive.id === unit.id);
                const isRetreating = retreatedUnitIds.has(unit.id) ||
                    result?.routed?.some(other => other.id === unit.id);
                const winnerCasualtyOdds = formatOdds(casualtyChance(
                    unit,
                    entry.casualtyProbability,
                    false,
                    winnerSiege,
                    entry.contents,
                    entry.probability
                ));
                const loserCasualtyOdds = formatOdds(casualtyChance(
                    unit,
                    entry.casualtyProbability,
                    true,
                    loserSiege,
                    entry.contents
                ));
                const experienceBonus = 0.05 * getUnitLevel(unit, 'experience');
                const armourBonus = 0.05 * getUnitLevel(unit, 'armour');
                const marker = isCaptured ? '<b class="battle-unit-marker captured">⛓</b>' :
                    isDead ? '<b class="battle-unit-marker dead">✕</b>' :
                    isRetreating ? '<b class="battle-unit-marker retreat">⚑</b>' : '';
                const routed = getRoutedStats(unit);
                const label = escapeHtml(isPrisoner(unit) || isMercenary(unit) ? `${getUnitDisplayName(unit)} · ${getUnitStats(unit)}${isRetreating ? ' · retreating' : ''}` :
                    `${getUnitDisplayName(unit)} · XP +${Math.round(experienceBonus * 100)}% · armour +${Math.round(armourBonus * 100)}% · winner casualty ${winnerCasualtyOdds}% · defeated capture ${loserCasualtyOdds}%${hasEliteWinnerProtection(unit, entry.probability) ? ' · 90% elite winner casualty reduction' : ''}${routed ? ` · ${routed}` : ''}${isCaptured ? ' · captured' : isDead ? ' · casualty' : isRetreating ? ' · retreating' : ''}`);
                return `<span class="battle-unit ${getUnitDisplayClass(unit, candidate.members ? unit.player : candidate.player)}" role="img" tabindex="0" title="${label}" aria-label="${label}">
                    ${PIECE_SVGS[getUnitType(unit)]}${pawnWeaponBadge(unit)}${prisonerChain(unit)}${mercenaryBadge(unit)}${marker}
                </span>`;
            })
            .join('');
        const names = entry.contents.map(getUnitDisplayName).join(', ');
        const stats = [
            battleStat('♟', entry.stackSize, `Stack ${entry.stackSize} counted units · ${names}`),
            battleStat('⚔', `${entry.totalBonus > 0 ? '+' : ''}${Math.round(entry.totalBonus * 100)}%`,
                `Total battle bonus ${Math.round(entry.totalBonus * 100)}% · equal starting odds plus own bonus minus average opposing bonus; capped shares redistributed to total 100%. Fighting sides normally keep 1%–99%; a side with counted units against only zero-count opponents gets 100%. Prisoner-only sides have 0%, unopposed fighters 100%. Raw strength ${entry.rawWeight.toFixed(2)} is separate from winner odds.`),
            entry.sizeBonus ? battleStat('👥', `+${Math.round(entry.sizeBonus * 100)}%`, `Size advantage: +${Math.round(entry.sizeBonus * 100)}% · 1 − (smaller/larger) − 40% + ((larger − smaller − 1) × 5%); a counted army against zero counted opponents gets +100%`) : '',
            entry.experienceBonus ? battleStat('★', `+${Math.round(entry.experienceBonus * 100)}%`, `XP +${Math.round(entry.experienceBonus * 100)}% · +5% per level`) : '',
            entry.armourBonus ? battleStat('🛡', `+${Math.round(entry.armourBonus * 100)}%`, `Armour +${Math.round(entry.armourBonus * 100)}% · +5% per level`) : '',
            entry.routedPenalty ? battleStat('⚑', `-${Math.round(entry.routedPenalty * 100)}%`, `Routed strength -${Math.round(entry.routedPenalty * 100)}% · average per-unit penalty subtracted from total battle bonus; also reduces casualty strength`) : '',
            entry.riverTransitionPenalty ? battleStat('⛵', `-${Math.round(entry.riverTransitionPenalty * 100)}%`, 'Embarking or disembarking units incur a 20% win-odds penalty, weighted by their share of fighting units.') : '',
            entry.terrainBonus ? battleStat('⛰', `+${Math.round(entry.terrainBonus * 100)}%`, `Terrain defence: +${Math.round(entry.terrainBonus * 100)}% added to total battle bonus; also increases casualty strength`) : '',
            entry.winBonus ? battleStat('♛', `+${Math.round(entry.winBonus * 100)}%`, `Win bonus: +${Math.round(entry.winBonus * 100)}% · King +20%, Queen/Bishop +10%. At 90.0% displayed win odds, winning Kings, Queens and Bishops gain extra casualty protection.`) : '',
            entry.matchupBonus ? battleStat('⚔️', `+${Math.round(entry.matchupBonus * 100)}%`,
                `Pawn and Cavalry matchup bonus: +${Math.round(entry.matchupBonus * 100)}% to this side’s win odds; it can also trigger elite winner protection.`) : '',
            entry.moralBonus ? battleStat('🗣', `+${Math.round(entry.moralBonus * 100)}%`, `Moral: +${Math.round(entry.moralBonus * 100)}% battle bonus from Inspiring Speech; it can also trigger elite winner protection.`) : '',
            entry.towerDefenderBonus > 1
                ? battleStat('♜', `+${Math.round((entry.towerDefenderBonus - 1) * 100)}%`,
                    `Stationary Tower defence +${Math.round((entry.towerDefenderBonus - 1) * 100)}% battle bonus · casualty defence ×${entry.towerDefenderBonus}; each Tower contributes 0.5 casualty base strength but counts fully for stack size`) : ''
        ].join('');
        return `
            <div class="battle-candidate">
                <div class="battle-candidate-header">
                    <span class="battle-candidate-title" style="color: ${player.color};" title="${escapeHtml(player.name)}">${escapeHtml(candidate.members ? candidate.members.map(member => getPlayerInfo(member.player).name).join(' & ') : player.name)}</span>
                    ${battleStat('⚖', `${(entry.probability * 100).toFixed(1)}%`, `Chance to win ${(entry.probability * 100).toFixed(1)}%`, 'battle-win-odds')}
                </div>
                <div class="battle-candidate-icons">${icons}</div>
                <div class="battle-candidate-stats">${stats}</div>
            </div>
        `;
    }).join('');
    return candidateData;
}

function renderCaptureChoices() {
    const container = document.getElementById('capture-choices');
    const pending = gameState.pendingCapture;
    container.innerHTML = '';
    btnProceedBattle.disabled = Boolean(pending);
    if (typeof battleCaptureChoicesUpdated === 'function') battleCaptureChoicesUpdated();
    if (!pending) return;
    const canChoose = gameState.turnIndex + 1 === pending.player;
    const heading = document.createElement('div');
    heading.innerText = `P${pending.player}: choose each captured unit's fate${canChoose ? '' : ' — waiting for the winner'}.`;
    container.appendChild(heading);
    pending.contents.forEach(unit => {
        const row = document.createElement('div');
        row.className = 'capture-choice';
        const icon = document.createElement('span');
        icon.className = `battle-unit ${getUnitDisplayClass(unit, unit.player)}`;
        icon.innerHTML = PIECE_SVGS[unit.type] + pawnWeaponBadge(unit);
        icon.title = getUnitDisplayName(unit);
        row.appendChild(icon);
        const name = document.createElement('span');
        name.innerText = getUnitDisplayName(unit);
        row.appendChild(name);
        ['keep', 'execute'].forEach(fate => {
            const button = document.createElement('button');
            button.innerText = fate === 'keep' ? '⛓ Prisoner' : '✕ Execute';
            button.disabled = !canChoose;
            button.addEventListener('click', () => {
                if (!canChoose) return;
                if (gameState.multiplayer && !Multiplayer.isHost()) {
                    Multiplayer.requestCaptureDecision(pending.id, unit.id, fate);
                    button.disabled = true;
                    return;
                }
                if (!decideCapture(pending.player, pending.id, unit.id, fate)) {
                    hintTextEl.innerText = 'Capture decision rejected: the unit or battle has changed.';
                    return;
                }
                renderCaptureChoices();
                renderBoard();
            });
            row.appendChild(button);
        });
        container.appendChild(row);
    });
}
