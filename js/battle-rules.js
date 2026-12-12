// DOM-independent battle calculations and casualty resolution.

function isRiverBattle(group) {
    if (group.type === 'TARGET' && Array.isArray(group.targetSquare)) {
        return getBiome(...group.targetSquare) === 'river';
    }
    return group.type === 'SWAP' && group.candidates.length > 0 &&
        group.candidates.every(candidate => Array.isArray(candidate.from) &&
            Array.isArray(candidate.to) &&
            getBiome(...candidate.from) === 'river' && getBiome(...candidate.to) === 'river');
}

const BATTLE_MATCHUPS = [
    { attacker: 'lancer', defender: 'cavalry', capacity: 2, bonus: 0.4 },
    { attacker: 'cavalry', defender: 'archer', capacity: 2, bonus: 0.4 },
    { attacker: 'cavalry', defender: 'sword', capacity: 1, bonus: 0.2 },
    { attacker: 'archer', defender: 'lancer', capacity: 1, bonus: 0.2 },
    { attacker: 'archer', defender: 'sword', capacity: 1, bonus: 0.2 },
    { attacker: 'sword', defender: 'lancer', capacity: 2, bonus: 0.4 }
].sort((a, b) => b.bonus - a.bonus);

function getBattleClass(unit) {
    const type = getUnitType(unit);
    if (type === 'n') return 'cavalry';
    if (type !== 'p') return null;
    return {
        spear: 'lancer',
        'bow-and-arrow': 'archer',
        sword: 'sword'
    }[unit.pawnWeapon] || null;
}

function getBattleMatchupBonus(entry, candidates) {
    return candidates.reduce((bonus, opponent) => {
        if (opponent === entry || arePlayersFriendly(entry.candidate.player, opponent.candidate.player)) {
            return bonus;
        }
        const attackers = entry.combatContents.map(getBattleClass);
        const defenders = opponent.combatContents.map(getBattleClass);
        const matchedDefenders = new Set();
        BATTLE_MATCHUPS.forEach(matchup => {
            const targets = defenders.map((type, index) => ({ type, index }))
                .filter(target => target.type === matchup.defender && !matchedDefenders.has(target.index));
            let targetIndex = 0;
            attackers.forEach(type => {
                if (type !== matchup.attacker || targetIndex >= targets.length) return;
                let matched = 0;
                while (targetIndex < targets.length && matched < matchup.capacity) {
                    matchedDefenders.add(targets[targetIndex++].index);
                    matched += 1;
                }
                if (matched) bonus += matchup.bonus;
            });
        });
        return bonus;
    }, 0);
}

function getBattleCandidateData(group) {
    const riverBattle = isRiverBattle(group);
    const candidates = group.candidates.map(candidate => ({
        candidate,
        contents: candidate.contents || [{
            id: `${candidate.pieceId}::unit::0`,
            player: candidate.player,
            type: candidate.pieceType,
            name: `${PLAYER_CODES[candidate.player - 1] || 'R'}${candidate.pieceType}1`
        }],
        unitCount: (candidate.contents || [candidate.pieceType]).length
    }));
    candidates.forEach(entry => {
        entry.combatContents = entry.contents.filter(unit => !isPrisoner(unit));
    });
    const eliteLeague = candidates.every(entry =>
        entry.combatContents.every(unit => ['b', 'q', 'k'].includes(getUnitType(unit)))
    );
    const towerDefender = candidates.some(entry =>
        entry.candidate.isStationary &&
        entry.contents.some(unit => getUnitType(unit) === 'r') &&
        entry.combatContents.some(unit => getUnitType(unit) !== 'r')
    );
    const data = candidates.map(entry => {
        const contents = entry.combatContents;
        const stackSize = eliteLeague
            ? contents.length
            : contents.filter(unit => ['p', 'r', 'n'].includes(getUnitType(unit))).length;
        const strongestOpponent = candidates
            .filter(other => other.candidate.player !== entry.candidate.player)
            .reduce((max, other) => {
                const otherStackSize = eliteLeague
                    ? other.combatContents.length
                    : other.combatContents.filter(unit => ['p', 'r', 'n'].includes(getUnitType(unit))).length;
                return Math.max(max, otherStackSize);
            }, 0);
        const sizeBonus = stackSize > strongestOpponent
            ? strongestOpponent === 0
                ? 1
                : Math.max(0, 1 - (strongestOpponent / stackSize) - 0.4 +
                    ((stackSize - strongestOpponent - 1) * 0.05))
            : 0;
        const bonuses = eliteLeague
            ? { win: 0, casualty: 0 }
            : contents.reduce((total, unit) => {
                const type = getUnitType(unit);
                if (type === 'k') {
                    total.win += 0.20;
                    total.casualty += 0.10;
                } else if (type === 'q' || type === 'b') {
                    total.win += 0.10;
                    total.casualty += 0.05;
                }
                return total;
            }, { win: 0, casualty: 0 });
        const towerDefenderBonus = entry.candidate.isStationary &&
            entry.contents.some(unit => getUnitType(unit) === 'r') &&
            contents.some(unit => getUnitType(unit) !== 'r')
            ? 1.2 + getCastleUpgradeLevel({ contents: entry.contents })
            : 1;
        const strengthSize = towerDefenderBonus > 1
            ? stackSize - contents.filter(unit => getUnitType(unit) === 'r').length * 0.5
            : stackSize;
        const experienceBonus = contents.reduce((bonus, unit) =>
            bonus + (0.05 * getUnitLevel(unit, 'experience')), 0);
        const armourBonus = contents.reduce((bonus, unit) =>
            bonus + (0.05 * getUnitLevel(unit, 'armour')), 0);
        const routedPenalty = contents.length ? contents.reduce((penalty, unit) =>
            penalty + getRoutedStacks(unit) * ROUTED_STRENGTH_PENALTY, 0) / contents.length : 0;
        const terrainBonus = entry.candidate.terrainBonus || 0;
        const moralBonus = Number(entry.candidate.moralBonus) || 0;
        const matchupBonus = riverBattle ? 0 : getBattleMatchupBonus(entry, candidates);
        const riverTransitionPenalty = contents.length
            ? 0.2 * contents.filter(unit => ['embarking', 'disembarking']
                .includes(unit.riverTransit?.phase)).length / contents.length
            : 0;
        const casualtyRawWeight = (
            strengthSize * (1 + sizeBonus + bonuses.casualty) +
            experienceBonus + armourBonus
        ) * (1 - routedPenalty) * (1 + terrainBonus);
        const rawWeight = (
            strengthSize * (1 + sizeBonus + bonuses.win) +
            experienceBonus + armourBonus
        ) * (1 - routedPenalty) * (1 + terrainBonus);
        return {
            ...entry,
            stackSize,
            winBonus: bonuses.win,
            experienceBonus,
            armourBonus,
            routedPenalty,
            terrainBonus,
            riverTransitionPenalty,
            towerDefender,
            towerDefenderBonus,
            moralBonus,
            matchupBonus,
            totalBonus: sizeBonus + bonuses.win +
                experienceBonus + armourBonus + terrainBonus + moralBonus +
                (towerDefenderBonus - 1) - routedPenalty - riverTransitionPenalty + matchupBonus,
            rawWeight,
            casualtyWeight: Math.pow(casualtyRawWeight, BATTLE_CASUALTY_ODDS_CURVE) * towerDefenderBonus,
            weight: rawWeight * towerDefenderBonus,
            sizeBonus
        };
    });
    const combatants = data.filter(entry => entry.combatContents.length > 0);
    const onlyCountedSide = combatants.filter(entry => entry.stackSize > 0);
    const probabilities = isRiverBattle(group) && combatants.length > 1
        ? combatants.map(() => 1 / combatants.length)
        : onlyCountedSide.length === 1 && combatants.length > 1
        ? combatants.map(entry => entry === onlyCountedSide[0]
            ? 1 - entry.riverTransitionPenalty
            : onlyCountedSide[0].riverTransitionPenalty / (combatants.length - 1))
        : getBattleWinProbabilities(combatants.map(entry => entry.totalBonus));
    const totalCasualtyWeight = data.reduce((sum, entry) => sum + entry.casualtyWeight, 0);
    return data.map(entry => ({
        ...entry,
        probability: entry.combatContents.length ? probabilities[combatants.indexOf(entry)] : 0,
        casualtyProbability: totalCasualtyWeight > 0 ? entry.casualtyWeight / totalCasualtyWeight : 0
    }));
}

function getBattleWinProbabilities(bonuses) {
    if (!bonuses.length) return [];
    if (bonuses.length === 1) return [1];
    if (bonuses.length === 2) {
        const first = Math.max(0.01, Math.min(0.99, 0.5 + bonuses[0] - bonuses[1]));
        return [first, 1 - first];
    }
    const totalBonus = bonuses.reduce((sum, bonus) => sum + bonus, 0);
    const odds = bonuses.map(bonus =>
        1 / bonuses.length + bonus - (totalBonus - bonus) / (bonuses.length - 1));
    // Shift all uncapped shares equally until the bounded shares total 100%.
    let lower = Math.min(...odds) - 0.99;
    let upper = Math.max(...odds) - 0.01;
    for (let iteration = 0; iteration < 60; iteration++) {
        const shift = (lower + upper) / 2;
        const total = odds.reduce((sum, probability) =>
            sum + Math.max(0.01, Math.min(0.99, probability - shift)), 0);
        if (total > 1) lower = shift;
        else upper = shift;
    }
    const shift = (lower + upper) / 2;
    return odds.map(probability => Math.max(0.01, Math.min(0.99, probability - shift)));
}

function snapshotBattleCandidateData(data) {
    return data.map(entry => ({
        ...entry,
        contents: entry.contents.map(unit => ({ ...unit }))
    }));
}

let nextBattleCardWindowId = 1;

function getBattleCandidatePlayers(candidate) {
    return candidate.members?.length
        ? [...new Set(candidate.members.map(member => member.player))]
        : [candidate.player];
}

function hasBattleCombatant(candidate) {
    return getCombatContents(candidate).some(unit => getUnitType(unit) !== 'r');
}

function getBattleLuckyCardOptions(group) {
    if (!group || !Array.isArray(group.candidates) || !group.candidates.length) return [];
    const square = group.targetSquare || group.candidates[0].to;
    const terrain = square ? getBiome(...square) : null;
    const cardType = terrain === 'forest' ? 'ambush-ward' :
        terrain === 'hill' ? 'highground-ward' : null;
    const options = [];
    group.candidates.filter(hasBattleCombatant).forEach(candidate => {
        getBattleCandidatePlayers(candidate).filter(player => player >= 1 && player <= PLAYERS.length)
            .forEach(player => options.push({ player, cardType: 'inspiring-speech' }));
    });
    if (!cardType) return options;
    const defenders = group.candidates.filter(candidate =>
        (candidate.terrainBonus || 0) > 0 && hasBattleCombatant(candidate));
    const players = new Set();
    group.candidates.forEach(candidate => {
        if (!hasBattleCombatant(candidate)) return;
        const playerMembers = getBattleCandidatePlayers(candidate);
        if (defenders.some(defender =>
            getBattleCandidatePlayers(defender).some(defenderPlayer =>
                playerMembers.some(player => !arePlayersFriendly(player, defenderPlayer))))) {
            playerMembers.forEach(player => players.add(player));
        }
    });
    return [...players].map(player => ({ player, cardType })).concat(options);
}

function openBattleLuckyCardWindow(group) {
    const id = `battle-${gameState.round}-${nextBattleCardWindowId++}`;
    gameState.pendingBattle = { id, group, started: false };
    if (gameState.multiplayer && typeof Multiplayer !== 'undefined' &&
        typeof Multiplayer.useBotBattleCards === 'function') Multiplayer.useBotBattleCards(id);
    renderBattleLuckyCards(group, id);
    return id;
}

function closeBattleLuckyCardWindow(id) {
    if (gameState.pendingBattle?.id !== id) return;
    gameState.pendingBattle = null;
    renderBattleLuckyCards(null, null, []);
}

function hasEliteWinnerProtection(unit, winProbability) {
    return ['k', 'q', 'b'].includes(getUnitType(unit)) &&
        Number((winProbability * 100).toFixed(1)) >= ELITE_WINNER_PROTECTION_THRESHOLD;
}

function casualtyChance(unit, battleProbability, isLoser, siege, contents = [unit], winProbability = 0) {
    if (isPrisoner(unit)) return 0;
    contents = contents.filter(other => !isPrisoner(other));
    const type = getUnitType(unit);
    if (type === 'r') return 0;
    const loneRoyal = isLoser && contents.length === 1 && ['q', 'k'].includes(type);
    const base = (loneRoyal ? LONE_ROYAL_CASUALTY_WEIGHTS[type] : CASUALTY_WEIGHTS[type]) || 0;
    const experienceFactor = 1 - (0.05 * getUnitLevel(unit, 'experience'));
    const armourFactor = 1 - (0.05 * getUnitLevel(unit, 'armour'));
    const pursuitFactor = isLoser ? 1.10 : 1;
    const winnerProtectionFactor = isLoser ? 1 : WINNER_CASUALTY_FACTOR;
    const siegeFactor = siege && !['r'].includes(getUnitType(unit)) ? 2 : 1;
    const chance = Math.min(1, base * (1 - battleProbability) * experienceFactor *
        pursuitFactor * winnerProtectionFactor * siegeFactor +
        getRoutedStacks(unit) * ROUTED_CASUALTY_PENALTY);
    const protectedWinner = !isLoser && hasEliteWinnerProtection(unit, winProbability);
    return chance * (protectedWinner ? ELITE_WINNER_CASUALTY_FACTOR : 1);
}

function resolveCandidateCasualties(candidate, battleProbability, isLoser, siege, battleRolls, winProbability = 0) {
    const contents = getPieceContents(candidate);
    const survivors = [];
    const casualties = [];
    const captured = [];
    const routed = [];
    const candidateHasTower = contents.some(unit => getUnitType(unit) === 'r');
    contents.forEach(unit => {
        if (isPrisoner(unit)) {
            (isLoser ? captured : survivors).push(unit);
            return;
        }
        if (getUnitType(unit) === 'r') {
            survivors.push(unit);
            return;
        }
        if (isMercenary(unit) && isLoser) {
            routed.push(unit);
            battleRolls.push(`${getUnitName(unit)}: routed (cannot die or be captured)`);
            return;
        }
        if (isLoser && siege && candidateHasTower) {
            captured.push(unit);
            battleRolls.push(`${getUnitName(unit)}: captured (siege)`);
            return;
        }
        const chance = casualtyChance(unit, battleProbability, isLoser, siege, contents, winProbability);
        const roll = Math.random();
        if (roll < chance) {
            if (isMercenary(unit)) {
                routed.push(unit);
                battleRolls.push(`${getUnitName(unit)}: routed instead of a casualty`);
                return;
            }
            (isLoser ? captured : casualties).push(unit);
            battleRolls.push(`${getUnitName(unit)} casualty roll ${(roll * 100).toFixed(2)}% < ${(chance * 100).toFixed(2)}%: ${isLoser ? 'captured' : 'casualty'}`);
        } else {
            survivors.push(unit);
            battleRolls.push(`${getUnitName(unit)} casualty roll ${(roll * 100).toFixed(2)}% < ${(chance * 100).toFixed(2)}%: survives`);
        }
    });
    survivors.forEach(unit => {
        if (isPrisoner(unit) || isMercenary(unit)) return;
        unit.experience = Math.min(3, getUnitLevel(unit, 'experience') + 1);
    });
    [...new Set(routed.map(unit => unit.player))].forEach(player =>
        queueRetreat(player, routed.filter(unit => unit.player === player), candidate.to || candidate.from));
    return { survivors, casualties, captured, routed };
}

function eliminateDefeatedRebels(result, removeSurvivor, battleRolls) {
    const isRebelTroop = unit => unit.player === REBEL_PLAYER_ID &&
        !isPrisoner(unit) && getUnitType(unit) !== 'r';
    const removed = [
        ...result.captured.filter(isRebelTroop),
        ...result.survivors.filter(unit => isRebelTroop(unit) && removeSurvivor(unit))
    ];
    const removedIds = new Set(removed.map(unit => unit.id));
    result.captured = result.captured.filter(unit => !removedIds.has(unit.id));
    result.survivors = result.survivors.filter(unit => !removedIds.has(unit.id));
    result.casualties.push(...removed);
    removed.forEach(unit => battleRolls.push(`${getUnitName(unit)}: eliminated after defeat`));
}
