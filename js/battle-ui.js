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

const BATTLE_FIELD_WIDTH = 400;
const BATTLE_FIELD_HEIGHT = 300;
const BATTLE_FIELD_UNIT = 30;
const BATTLE_CLASS_LABELS = { lancer: 'Spear', cavalry: 'Horse', archer: 'Archer', sword: 'Sword' };
const BATTLE_EXPERIENCE_LEVELS = ['0', 'I', 'II', 'III'];

function battleProgressionBadges(unit) {
    const experience = getUnitLevel(unit, 'experience');
    const armour = getUnitLevel(unit, 'armour');
    const experienceBadge = experience
        ? `<span class="battle-field-progression experience" title="Experience level ${experience}" aria-label="Experience level ${experience}">${BATTLE_EXPERIENCE_LEVELS[experience]}</span>`
        : '';
    const armourBadge = armour
        ? `<span class="battle-field-progression armour level-${armour}" title="${['', 'Bronze', 'Silver', 'Gold'][armour]} armour" aria-label="${['', 'Bronze', 'Silver', 'Gold'][armour]} armour"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5.2 3.4 9 8 11 4.6-2 8-5.8 8-11V5l-8-3zm0 3.1 5 1.8v4.1c0 3.5-2 6.2-5 7.9-3-1.7-5-4.4-5-7.9V6.9l5-1.8z"/></svg></span>`
        : '';
    return `${experienceBadge}${armourBadge}`;
}

function getBattleFormation(contents, facingRight, isDefender = false) {
    const positions = new Map();
    const sign = facingRight ? 1 : -1;
    const baseX = facingRight ? 0 : BATTLE_FIELD_WIDTH;
    const at = (offset, y) => ({ x: baseX + sign * offset, y });
    const centred = (count, index, step) => BATTLE_FIELD_HEIGHT / 2 + (index - (count - 1) / 2) * step;
    const back = contents.filter(unit =>
        ['k', 'q', 'b'].includes(getUnitType(unit)) ||
        getUnitType(unit) === 'r' && isDefender);
    const front = contents.filter(unit =>
        getUnitType(unit) === 'p' || getUnitType(unit) === 'r' && !isDefender);
    const flank = contents.filter(unit => getUnitType(unit) === 'n');
    const rest = contents.filter(unit => !back.includes(unit) && !front.includes(unit) && !flank.includes(unit));
    const order = { k: 0, q: 1, b: 2, r: 3 };
    back.sort((a, b) => order[getUnitType(a)] - order[getUnitType(b)]);
    const columnOf = (units, perColumn, firstOffset, step, rowStep) => units.forEach((unit, index) => {
        const column = Math.floor(index / perColumn);
        const inColumn = Math.min(perColumn, units.length - column * perColumn);
        positions.set(unit.id, at(firstOffset + column * step, centred(inColumn, index % perColumn, rowStep)));
    });
    columnOf(back, 5, 42, 24, 48);
    columnOf(front, 5, 78, 26, 45);
    columnOf(rest, 5, 78, 26, 45);
    flank.forEach((unit, index) => {
        const top = index % 2 === 0;
        const depth = Math.floor(index / 2);
        positions.set(unit.id, at(88 + depth * 28, top ? 18 + depth * 4 : BATTLE_FIELD_HEIGHT - 18 - depth * 4));
    });
    return positions;
}

function renderBattleCandidateSummary(entry) {
    const candidate = entry.candidate;
    const player = getPlayerInfo(candidate.player);
    const stats = [
        battleStat('♟', entry.stackSize, `Stack ${entry.stackSize} counted units · ${entry.contents.map(getUnitDisplayName).join(', ')}`),
        entry.sizeBonus ? battleStat('👥', `+${Math.round(entry.sizeBonus * 100)}%`, `Size advantage: +${Math.round(entry.sizeBonus * 100)}% · max(0, max(0, 1 − (smaller/larger) − 25%) + ((larger − smaller) × 5%)); a counted army against zero counted opponents gets +100%`) : '',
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
    const name = candidate.members
        ? candidate.members.map(member => getPlayerInfo(member.player).name).join(' & ')
        : player.name;
    return `<div class="battle-field-side">
        <div class="battle-field-side-header">
            <span class="battle-candidate-title" style="color:${player.color}" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
            ${battleStat('⚖', `${(entry.probability * 100).toFixed(1)}%`,
                `Chance to win ${(entry.probability * 100).toFixed(1)}%`, 'battle-win-odds')}
        </div>
        <div class="battle-field-side-stats">${stats}</div>
    </div>`;
}

function renderBattleField(entries, leftIndex, rightIndex, candidateResults = null, retreatedUnitIds = new Set(), group = null) {
    const sides = [entries[leftIndex], entries[rightIndex]];
    const formationContents = sides.map(entry => entry.combatContents || entry.contents);
    const positions = formationContents.map((contents, side) => getBattleFormation(
        contents,
        side === 0,
        Boolean(sides[side].candidate.isStationary || sides[side].candidate.isSallyDefender)
    ));
    const unitPlayer = (entry, unit) => entry.candidate.members ? unit.player : entry.candidate.player;
    const formatOdds = chance => {
        const percent = chance * 100;
        if (percent > 0 && percent < 0.01) return '<0.01';
        return percent > 0 && percent < 1 ? percent.toFixed(2) : Math.round(percent);
    };
    const unitsHtml = sides.map((entry, side) => {
        const result = candidateResults && candidateResults.get(entry.candidate.pieceId);
        return formationContents[side].map(unit => {
            const pos = positions[side].get(unit.id);
            if (!pos) return '';
            const detailsUnit = entry.contents.find(other => other.id === unit.id) || unit;
            const candidate = entry.candidate;
            const allied = Boolean(candidate.members);
            const hasTower = entry.contents.some(other => getUnitType(other) === 'r');
            const anyTower = entries.some(other => other.contents.some(otherUnit => getUnitType(otherUnit) === 'r'));
            const stationaryTower = entries.some(other => other.candidate.isStationary &&
                other.contents.some(otherUnit => getUnitType(otherUnit) === 'r'));
            const winnerSiege = group?.type !== 'SALLY' && (allied ? anyTower : entry.towerDefender && !hasTower);
            const loserSiege = group?.type !== 'SALLY' && (allied ? anyTower : stationaryTower);
            const dead = result?.casualties.some(casualty => casualty.id === unit.id);
            const captured = result?.captured?.some(captive => captive.id === unit.id);
            const routed = retreatedUnitIds.has(unit.id) || result?.routed?.some(other => other.id === unit.id);
            const state = captured ? 'captured' : dead ? 'dead' : routed ? 'routed' : '';
            const experienceBonus = 0.05 * getUnitLevel(detailsUnit, 'experience');
            const armourBonus = 0.05 * getUnitLevel(detailsUnit, 'armour');
            const winnerCasualtyOdds = formatOdds(casualtyChance(
                detailsUnit, entry.casualtyProbability, false, winnerSiege, entry.contents, entry.probability));
            const loserCasualtyOdds = formatOdds(casualtyChance(
                detailsUnit, entry.casualtyProbability, true, loserSiege, entry.contents));
            const routedStats = getRoutedStats(detailsUnit);
            const details = isPrisoner(detailsUnit) || isMercenary(detailsUnit)
                ? ` · ${getUnitStats(detailsUnit)}`
                : ` · XP +${Math.round(experienceBonus * 100)}% · armour +${Math.round(armourBonus * 100)}% · winner casualty ${winnerCasualtyOdds}% · defeated capture ${loserCasualtyOdds}%${hasEliteWinnerProtection(detailsUnit, entry.probability) ? ' · 90% elite winner casualty reduction' : ''}${routedStats ? ` · ${routedStats}` : ''}`;
            const label = escapeHtml(`${getUnitDisplayName(detailsUnit)}${details}${state ? ` · ${state}` : ''}`);
            const marker = captured ? '⛓' : dead ? '✕' : routed ? '⚑' : '';
            return `<span class="battle-field-unit ${getUnitDisplayClass(unit, unitPlayer(entry, unit))}${dead ? ' dead' : ''}${side ? ' mirrored' : ''}" style="left:${pos.x / BATTLE_FIELD_WIDTH * 100}%;top:${pos.y / BATTLE_FIELD_HEIGHT * 100}%" role="img" title="${label}" aria-label="${label}">${PIECE_SVGS[getUnitType(unit)]}${pawnWeaponBadge(unit)}${battleProgressionBadges(detailsUnit)}${marker ? `<b class="battle-field-status ${state}">${marker}</b>` : ''}</span>`;
        }).join('');
    }).join('');
    const arrows = [];
    const notes = [];
    [[leftIndex, rightIndex, 0, 1], [rightIndex, leftIndex, 1, 0]].forEach(([from, to, fromSide, toSide]) => {
        const matchups = getBattleMatchups(entries[from], entries[to]);
        matchups.forEach(matchup => {
            const start = positions[fromSide].get(matchup.attacker.id);
            const color = getPlayerInfo(entries[from].candidate.player).color;
            const width = matchup.bonus >= 0.2 ? 4.5 : 2;
            if (start) notes.push(`${BATTLE_CLASS_LABELS[matchup.attackerClass]} counters ${BATTLE_CLASS_LABELS[matchup.defenderClass]} +${Math.round(matchup.bonus * 100)}%`);
            matchup.defenders.forEach(defender => {
                const end = positions[toSide].get(defender.id);
                if (!start || !end) return;
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const length = Math.hypot(dx, dy) || 1;
                const ux = dx / length;
                const uy = dy / length;
                const gap = BATTLE_FIELD_UNIT / 2;
                const x1 = start.x + ux * gap;
                const y1 = start.y + uy * gap;
                const tipX = end.x - ux * gap;
                const tipY = end.y - uy * gap;
                const head = 6 + width * 1.5;
                const baseX = tipX - ux * head;
                const baseY = tipY - uy * head;
                const half = head * 0.45;
                const text = escapeHtml(`${getUnitDisplayName(matchup.attacker)} (${BATTLE_CLASS_LABELS[matchup.attackerClass]}) counters ${getUnitDisplayName(defender)} (${BATTLE_CLASS_LABELS[matchup.defenderClass]}): +${Math.round(matchup.bonus * 100)}%`);
                arrows.push(`<g class="battle-field-arrow" style="color:${color}"><title>${text}</title><line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${baseX.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" opacity="0.85"/><polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX - uy * half).toFixed(1)},${(baseY + ux * half).toFixed(1)} ${(baseX + uy * half).toFixed(1)},${(baseY - ux * half).toFixed(1)}" fill="currentColor" opacity="0.95"/></g>`);
            });
        });
    });
    const names = sides.map(entry => escapeHtml(entry.candidate.members
        ? entry.candidate.members.map(member => getPlayerInfo(member.player).name).join(' & ')
        : getPlayerInfo(entry.candidate.player).name));
    const counterTooltip = notes.length
        ? `${[...new Set(notes)].join(' · ')} · thick arrow = hard counter (+20% each), thin = soft counter (+10% each)`
        : 'No weapon counters in this clash.';
    const targetSquare = group?.targetSquare || sides[0].candidate.to;
    const biome = targetSquare ? getBiome(...targetSquare) : null;
    const biomeIcons = {
        plains: ['<svg class="battle-field-biome-grass" viewBox="0 0 100 100" aria-hidden="true"><path d="M46 86C43 65 34 48 22 37c13 7 21 16 26 27-1-20 1-39 6-52-1 21 1 37 3 52 6-13 15-21 26-26-11 13-18 29-21 48z"/></svg>', 'Plains'],
        forest: ['🌲', 'Forest'],
        hill: ['⛰️', 'Hill'],
        mountain: ['🏔️', 'Mountain'],
        river: ['🌊', 'River'],
        sea: ['🌊', 'Sea']
    };
    const biomeIcon = Object.hasOwn(biomeIcons, biome) ? biomeIcons[biome] : null;
    const terrainHasBeneficiary = sides.some(entry => entry.terrainBonus > 0);
    const activeSiege = targetSquare && gameState.sieges?.find(siege =>
        siege.towerSquare[0] === targetSquare[0] && siege.towerSquare[1] === targetSquare[1]);
    const scenery = sides.map((entry, side) => {
        const isBeneficiary = entry.terrainBonus > 0;
        const showBiome = biomeIcon && (!terrainHasBeneficiary || isBeneficiary);
        const siegeAttacker = entry.candidate.isSallyAttacker ||
            activeSiege?.attackers.some(attacker => attacker.pieceId === entry.candidate.pieceId);
        const siegeDefender = entry.candidate.isSallyDefender &&
            !entry.contents.some(unit => getUnitType(unit) === 'r');
        const badges = [
            showBiome ? `<span class="battle-field-prop biome-${biome}" role="img" aria-label="${biomeIcon[1]}" title="${biomeIcon[1]}">${biomeIcon[0]}</span>` : '',
            siegeAttacker ? `<span class="battle-field-prop battle-field-catapult" role="img" aria-label="Besieging catapult" title="Besieging catapult">${PIECE_SVGS.catapult}</span>` : '',
            siegeDefender ? `<span class="battle-field-prop battle-field-tower" role="img" aria-label="Defending Tower" title="Defending Tower">${PIECE_SVGS.r}</span>` : ''
        ].filter(Boolean);
        const x = side === 0 ? 4.5 : 95.5;
        return badges.map((badge, index) =>
            `<span class="battle-field-prop-position ${side ? 'right' : 'left'}" style="left:${x}%;top:${50 + (index - (badges.length - 1) / 2) * 24}%">${badge}</span>`
        ).join('');
    }).join('');
    return `<div class="battle-field-wrap" role="group" aria-label="Battlefield: ${names.join(' versus ')}">
        <div class="battle-field-sides">${sides.map(renderBattleCandidateSummary).join('')}</div>
        <div class="battle-field" style="aspect-ratio:${BATTLE_FIELD_WIDTH}/${BATTLE_FIELD_HEIGHT}" title="${escapeHtml(counterTooltip)}">
            <span class="battle-field-line" aria-hidden="true"></span>
            ${unitsHtml}
            ${scenery}
            <svg class="battle-field-arrows" viewBox="0 0 ${BATTLE_FIELD_WIDTH} ${BATTLE_FIELD_HEIGHT}" aria-hidden="false">${arrows.join('')}</svg>
        </div></div>`;
}

function renderBattleFields(candidateData, candidateResults = null, retreatedUnitIds = new Set(), group = null) {
    const fields = [];
    for (let i = 0; i < candidateData.length; i++) {
        for (let j = i + 1; j < candidateData.length; j++) {
            if (arePlayersFriendly(candidateData[i].candidate.player, candidateData[j].candidate.player)) continue;
            fields.push(renderBattleField(candidateData, i, j, candidateResults, retreatedUnitIds, group));
        }
    }
    return fields.slice(0, 6).join('');
}

function renderBattleCandidates(group, candidateResults = null, retreatedUnitIds = new Set(),
    candidateData = getBattleCandidateData(group)) {
    const fieldEl = typeof document !== 'undefined' ? document.getElementById('battle-field-container') : null;
    if (fieldEl) fieldEl.innerHTML = renderBattleFields(candidateData, candidateResults, retreatedUnitIds, group);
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
