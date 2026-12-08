const MISSION_BATCH_ROUNDS = 12;
const MISSION_BALANCE_MAX_WEIGHT = 5;
const MISSION_BALANCE_SCORE_GAP = 10;
const MISSION_THREAT_WEIGHT = 2;
const MISSION_POINTS_BY_KIND = Object.freeze({
    'attack-player': 2,
    'avoid-player': 2,
    'no-attack-player': 1,
    'attack-unit': 2,
    'kill-unit': 3,
    'capture-unit': 3,
    'protect-unit': 2,
    'avoid-capture': 3,
    'avoid-kill': 2,
    'stay-still': 2,
    'hold-nearby': 2,
    'kill-royal': 3,
    'hold-prisoner': 3,
    'release-prisoner': 1,
    'free-prisoner': 2,
    'raid-count': 3,
    'protect-resource': 3,
    'protect-castle': 2,
    'capture-castle': 3,
    'no-siege-castle': 1,
    'cancel-siege': 2,
    'hold-unit-group-castle': 2,
    'fallback': 2,
    'hold-province': 2,
    'return-unit': 1,
    'enter-enemy-province': 2,
    'keep-enemies-out': 3
});

function getMissionBalanceWeight(playerScore, targetScore, helpsTarget = false) {
    const gap = (targetScore - playerScore) * (helpsTarget ? -1 : 1);
    return 1 + (MISSION_BALANCE_MAX_WEIGHT - 1) *
        Math.min(MISSION_BALANCE_SCORE_GAP, Math.max(0, gap)) / MISSION_BALANCE_SCORE_GAP;
}

function chooseWeightedMissionEntry(entries, random) {
    let remaining = random() * entries.reduce((sum, entry) => sum + entry.weight, 0);
    for (const entry of entries) {
        remaining -= entry.weight;
        if (remaining < 0) return entry;
    }
    return entries[entries.length - 1];
}

function getMissionBoardUnits() {
    const units = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).forEach(piece => {
            piece.contents = getPieceContents(piece);
            piece.contents.forEach(unit => units.push({ unit, player: piece.player, square: [r, c] }));
        })));
    return units;
}

function getMissionLivingUnits(boardUnits = getMissionBoardUnits()) {
    return boardUnits.concat(gameState.retreating.flatMap((entries, index) =>
        entries.flatMap(entry => entry.contents.map(unit => ({
            unit, player: entry.player || index + 1, square: null
        })))));
}

function initializeMissions() {
    gameState.missionPoints = Array(PLAYERS.length).fill(0);
    gameState.missionBatches = Array(PLAYERS.length).fill(null);
    issueMissionBatches(1);
}

function issueMissionBatches(startRound, random = Math.random, playerIndex = null) {
    const choose = list => list[Math.floor(random() * list.length)];
    const scores = [...gameState.scores];
    const units = getMissionBoardUnits();
    const livingUnits = getMissionLivingUnits(units);
    units.forEach(({ unit }) => {
        if (getUnitType(unit) === 'r') unit.castleId ||= unit.id;
    });
    const owners = getProvinceOwners(gameState.board);
    const sites = gameState.provinceResources.flatMap((_, province) =>
        getProvinceResources(gameState.provinceResources, province).map(resource => ({
            province, type: resource.type,
            square: getResourcePosition(resource, province, gameState.boardSize, gameState.biomes),
            owner: owners[province]
        })));
    const threats = (gameState.missionBatches || []).flatMap((batch, index) => {
        if (!batch || batch.startRound >= startRound || !gameState.activePlayers[index] ||
            gameState.eliminated[index]) return [];
        return batch.missions.filter(mission => mission.status === 'active' &&
            ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
                'hold-prisoner', 'raid', 'raid-three', 'raid-count', 'capture-castle',
                'enter-enemy-province']
                .includes(mission.kind)).map(mission => {
            const target = mission.targetUnit && units.find(entry => entry.unit.id === mission.targetUnit.id &&
                entry.player === mission.targetPlayer && !isPrisoner(entry.unit));
            const castle = mission.castleId && units.find(entry => entry.unit.castleId === mission.castleId &&
                entry.player === mission.targetPlayer && !isPrisoner(entry.unit));
            const square = target?.square || castle?.square;
            const province = ['enter-enemy-province', 'raid', 'raid-three', 'raid-count'].includes(mission.kind)
                ? mission.province : square && getProvinceIndex(...square, gameState.boardSize);
            return {
                attacker: index + 1, player: mission.targetPlayer, kind: mission.kind,
                unitId: mission.targetUnit?.id, castleId: mission.castleId, province
            };
        });
    });
    gameState.activePlayers.forEach((active, index) => {
        if (playerIndex !== null && index !== playerIndex) return;
        if (!active || gameState.eliminated[index]) return;
        const player = index + 1;
        const opponents = PLAYERS.filter(other => other.id !== player &&
            gameState.activePlayers[other.id - 1] && !gameState.eliminated[other.id - 1]);
        const own = units.filter(entry => entry.player === player && !isPrisoner(entry.unit) &&
            getUnitType(entry.unit) !== 'r');
        const enemy = units.filter(entry => opponents.some(other => other.id === entry.player) &&
            !isPrisoner(entry.unit));
        const enemyPrisoners = livingUnits.filter(entry => isPrisoner(entry.unit) &&
            entry.unit.prisonerOf === player &&
            opponents.some(other => other.id === entry.unit.originalPlayer));
        const ownPrisoners = livingUnits.filter(entry => isPrisoner(entry.unit) &&
            entry.unit.originalPlayer === player &&
            opponents.some(other => other.id === entry.unit.prisonerOf));
        const enemyRoyals = livingUnits.filter(entry => {
            const originalPlayer = isPrisoner(entry.unit) ? entry.unit.originalPlayer : entry.unit.player;
            return opponents.some(other => other.id === originalPlayer) &&
                ['k', 'q'].includes(getUnitType(entry.unit));
        });
        const ownCastles = units.filter(entry => entry.player === player &&
            getUnitType(entry.unit) === 'r' && !isPrisoner(entry.unit));
        const enemySites = sites.filter(site => opponents.some(other => other.id === site.owner));
        const ownSites = sites.filter(site => site.owner === player);
        const enemyCastles = units.filter(entry => opponents.some(other => other.id === entry.player) &&
            getUnitType(entry.unit) === 'r' && !isPrisoner(entry.unit));
        const ownSieges = (gameState.sieges || []).flatMap(siege => siege.attackers
            .filter(attacker => attacker.player === player)
            .map(attacker => ({ siege, attacker })));
        const alreadyBesieging = new Set(ownSieges.flatMap(({ siege }) =>
            getPieceAt(...siege.towerSquare)?.contents?.filter(unit => getUnitType(unit) === 'r')
                .map(unit => unit.castleId) || []));
        const noSiegeCastles = enemyCastles.filter(entry => !alreadyBesieging.has(entry.unit.castleId));
        const provinces = owners.map((_, province) => province);
        const unitInfo = entry => ({
            id: entry.unit.id, name: getUnitName(entry.unit), type: getUnitType(entry.unit)
        });
        const siteInfo = site => ({
            province: site.province, resourceType: site.type, square: site.square,
            targetPlayer: site.owner
        });
        const royalInfo = entry => ({
            targetPlayer: isPrisoner(entry.unit) ? entry.unit.originalPlayer : entry.unit.player,
            targetUnit: unitInfo(entry)
        });
        const playerThreats = threats.filter(threat => threat.player === player &&
            opponents.some(other => other.id === threat.attacker));
        const threatenedOpponents = opponents.filter(other =>
            playerThreats.some(threat => threat.attacker === other.id));
        const isThreatened = (province, unitId, castleId) => playerThreats.some(threat =>
            threat.kind === 'attack-player' ||
            unitId && threat.unitId === unitId ||
            castleId && threat.castleId === castleId ||
            province != null && threat.province === province);
        const threatenedUnits = own.filter(entry => isThreatened(
            getProvinceIndex(...entry.square, gameState.boardSize), entry.unit.id));
        const threatenedSites = ownSites.filter(site => isThreatened(site.province));
        const threatenedCastles = ownCastles.filter(entry => isThreatened(
            getProvinceIndex(...entry.square, gameState.boardSize), null, entry.unit.castleId));
        const threatenedProvinces = owners.some((owner, province) => owner === player &&
            isThreatened(province));
        const defensiveChoice = (targets, create) => ({
            weight: MISSION_THREAT_WEIGHT,
            create: () => create(choose(targets))
        });
        const targetedChoice = (targets, getPlayer, create, helpsTarget = false) => {
            const entries = targets.map(target => {
                const targetPlayer = getPlayer(target);
                const weight = opponents.some(other => other.id === targetPlayer)
                    ? getMissionBalanceWeight(scores[index], scores[targetPlayer - 1], helpsTarget) : 1;
                return { target, weight };
            });
            return {
                // Averaging preserves type odds at equal scores and applies each target's bias only once.
                weight: entries.reduce((sum, entry) => sum + entry.weight, 0) / entries.length,
                create: () => create(chooseWeightedMissionEntry(entries, random).target)
            };
        };
        const choices = [
            ...(opponents.length ? [
                targetedChoice(opponents, other => other.id,
                    other => ({ kind: 'attack-player', targetPlayer: other.id }))
            ] : []),
            ...(threatenedOpponents.length ? [defensiveChoice(threatenedOpponents,
                other => ({ kind: 'avoid-player', targetPlayer: other.id }))] : []),
            ...(enemy.length ? [targetedChoice(enemy, target => target.player, target => ({
                kind: 'attack-unit', targetPlayer: target.player, targetUnit: unitInfo(target)
            }))] : []),
            ...(enemy.length ? [
                targetedChoice(enemy, target => target.player, target => ({
                    kind: 'kill-unit', targetPlayer: target.player, targetUnit: unitInfo(target)
                })),
                targetedChoice(enemy, target => target.player, target => ({
                    kind: 'capture-unit', targetPlayer: target.player, targetUnit: unitInfo(target)
                }))
            ] : []),
            ...(opponents.length ? [targetedChoice(opponents, other => other.id, other => ({
                kind: 'no-attack-player', targetPlayer: other.id, required: MISSION_BATCH_ROUNDS,
                streak: 0
            }), true)] : []),
            ...(enemyRoyals.length ? [
                targetedChoice(enemyRoyals, entry => royalInfo(entry).targetPlayer,
                    entry => ({ kind: 'kill-royal', ...royalInfo(entry) })),
                targetedChoice(enemyRoyals, entry => royalInfo(entry).targetPlayer,
                    entry => ({ kind: 'hold-prisoner', ...royalInfo(entry), streak: 0 }))
            ] : []),
            ...(enemyPrisoners.length ? [targetedChoice(enemyPrisoners,
                target => target.unit.originalPlayer, target => ({
                    kind: 'release-prisoner', targetPlayer: target.unit.originalPlayer,
                    targetUnit: unitInfo(target)
                }), true)] : []),
            ...(ownPrisoners.length ? [() => {
                const target = choose(ownPrisoners);
                return {
                    kind: 'free-prisoner', targetPlayer: target.unit.prisonerOf,
                    targetUnit: unitInfo(target)
                };
            }] : []),
            ...(enemySites.length ? [targetedChoice(enemySites, site => site.owner, site => ({
                kind: 'raid-count', ...siteInfo(site), required: 4, turns: 0
            }))] : []),
            ...(threatenedSites.length ? [defensiveChoice(threatenedSites,
                site => ({ kind: 'protect-resource', ...siteInfo(site) }))] : []),
            ...(threatenedCastles.length ? [defensiveChoice(threatenedCastles, castle => {
                return {
                    kind: 'protect-castle', castleId: castle.unit.castleId,
                    castleName: `your Tower (${coordsToNotation(...castle.square)})`
                };
            })] : []),
            ...(enemyCastles.length ? [targetedChoice(enemyCastles, castle => castle.player, castle => {
                return { kind: 'capture-castle', targetPlayer: castle.player,
                    castleId: castle.unit.castleId, square: castle.square,
                    castleName: `Tower (${coordsToNotation(...castle.square)})` };
            })] : []),
            ...(noSiegeCastles.length ? [targetedChoice(noSiegeCastles, castle => castle.player, castle => {
                return { kind: 'no-siege-castle', targetPlayer: castle.player,
                    castleId: castle.unit.castleId, square: castle.square,
                    castleName: `Tower (${coordsToNotation(...castle.square)})` };
            }, true)] : []),
            ...(ownSieges.length ? [targetedChoice(ownSieges,
                ({ siege }) => getPieceAt(...siege.towerSquare)?.player, ({ siege, attacker }) => {
                return {
                    kind: 'cancel-siege', siegeId: siege.id, targetPlayer: player,
                    castleId: getPieceAt(...siege.towerSquare)?.contents?.find(unit =>
                        getUnitType(unit) === 'r')?.castleId,
                    square: [...siege.towerSquare],
                    castleName: `Tower (${coordsToNotation(...siege.towerSquare)})`,
                    pieceId: attacker.pieceId
                };
            }, true)] : []),
            ...(ownCastles.length ? [
                { targetTypes: ['q', 'k'] },
                { targetTypes: ['p', 'n'] }
            ].filter(group => group.targetTypes.some(type =>
                own.some(entry => getUnitType(entry.unit) === type)))
                .map(group => () => {
                    const castle = choose(ownCastles);
                    return {
                        kind: 'hold-unit-group-castle', targetTypes: group.targetTypes,
                        castleId: castle.unit.castleId,
                        castleName: `your Tower (${coordsToNotation(...castle.square)})`,
                        required: 6, streak: 0
                    };
                }) : []),
            ...(threatenedUnits.length ? [defensiveChoice(threatenedUnits,
                target => ({ kind: 'protect-unit', targetUnit: unitInfo(target) }))] : []),
            ...(own.length ? [
                () => {
                    const shuffled = [...own];
                    const selected = [shuffled.splice(Math.floor(random() * shuffled.length), 1)[0]];
                    if (shuffled.length && random() < 0.5) selected.push(choose(shuffled));
                    return { kind: 'fallback', units: selected.map(unitInfo), all: random() < 0.5 };
                },
                () => {
                    const target = choose(own);
                    const current = getProvinceIndex(...target.square, gameState.boardSize);
                    return { kind: 'hold-province', targetUnit: unitInfo(target),
                        province: choose(provinces.filter(province => province !== current)),
                        required: 4 + Math.floor(random() * 5), streak: 0 };
                }
            ] : []),
            ...(threatenedUnits.length ? [
                defensiveChoice(threatenedUnits, target => ({ kind: 'avoid-capture', targetUnit: unitInfo(target) })),
                defensiveChoice(threatenedUnits, target => ({ kind: 'avoid-kill', targetUnit: unitInfo(target) }))
            ] : []),
            ...(own.length ? [
                ...(() => {
                    const destinations = owners.flatMap((owner, province) => owner === player
                        ? [province] : []);
                    const targets = own.flatMap(target => destinations
                        .filter(province => province !== getProvinceIndex(...target.square, gameState.boardSize))
                        .map(province => ({ target, province })));
                    return targets.length ? [() => {
                        const { target, province } = choose(targets);
                        return { kind: 'return-unit', targetUnit: unitInfo(target), province };
                    }] : [];
                })(),
                ...(() => {
                    const destinations = owners.flatMap((owner, province) =>
                        opponents.some(other => other.id === owner) ? [province] : []);
                    const targets = own.flatMap(target => destinations.map(province => ({ target, province })));
                    return targets.length ? [targetedChoice(targets, entry => owners[entry.province],
                        ({ target, province }) => ({
                            kind: 'enter-enemy-province', targetPlayer: owners[province],
                            targetUnit: unitInfo(target), province
                        }))] : [];
                })(),
                ...(() => {
                    const targets = own.flatMap(target => gameState.board.flatMap((row, r) =>
                        row.flatMap((_, c) => {
                            const distance = getTerritoryDistance([r, c], target.square);
                            return distance > 0 && distance <= 2 && isPassableSquare(r, c)
                                ? [{ target, square: [r, c] }] : [];
                        })));
                    return targets.length ? [() => {
                        const { target, square } = choose(targets);
                        return { kind: 'hold-nearby', targetUnit: unitInfo(target), square,
                            required: 4, streak: 0 };
                    }] : [];
                })(),
                () => {
                    const target = choose(own);
                    return { kind: 'stay-still', targetUnit: unitInfo(target),
                        lastSquare: [...target.square], required: 6, streak: 0 };
                }
            ] : []),
            ...(threatenedProvinces &&
                !units.some(entry => opponents.some(other => other.id === entry.player) &&
                    owners[getProvinceIndex(...entry.square, gameState.boardSize)] === player)
                ? [{ weight: MISSION_THREAT_WEIGHT,
                    create: () => ({ kind: 'keep-enemies-out', required: MISSION_BATCH_ROUNDS, streak: 0 }) }] : []),
        ].map(choice => typeof choice === 'function' ? { weight: 1, create: choice } : choice);
        const batch = gameState.missionBatches[index];
        if (batch && batch.startRound === startRound) return;
        const count = batch ? batch.nextMissionCount : 3;
        const newMissions = choices.length ? Array.from({ length: count }, () => {
            const mission = chooseWeightedMissionEntry(choices, random).create();
            return { ...mission, points: MISSION_POINTS_BY_KIND[mission.kind], status: 'active' };
        }) : [];
        gameState.missionBatches[index] = {
            ...batch,
            startRound, expiresRound: playerIndex === null ? startRound + MISSION_BATCH_ROUNDS - 1 :
                Math.ceil(startRound / MISSION_BATCH_ROUNDS) * MISSION_BATCH_ROUNDS,
            missions: [...newMissions, ...(batch?.missions || [])],
            completedMissions: batch?.completedMissions || [],
            completedThisCycle: 0,
            hadMissionsThisCycle: newMissions.length > 0 || Boolean(batch?.missions.length),
            nextMissionCount: null
        };
    });
}

function getMissionLabel(mission) {
    const player = mission.targetPlayer ? getPlayerInfo(mission.targetPlayer).name : '';
    const resource = RESOURCE_TYPES.find(type => type.key === mission.resourceType)?.label;
    const names = mission.units?.map(unit => unit.name).join(', ');
    switch (mission.kind) {
        case 'attack-player': return `Attack ${player}`;
        case 'avoid-player': return `Avoid attacks by ${player} until this mission is removed`;
        case 'attack-unit': return `Attack ${player}'s ${mission.targetUnit.name}`;
        case 'kill-unit': return `Eliminate ${player}'s ${mission.targetUnit.name}`;
        case 'capture-unit': return `Capture ${player}'s ${mission.targetUnit.name}`;
        case 'avoid-capture': return `Keep your ${mission.targetUnit.name} from being captured`;
        case 'avoid-kill': return `Keep your ${mission.targetUnit.name} alive`;
        case 'no-attack-player': return `Do not attack ${player} for 12 rounds`;
        case 'kill-royal':
            return `Eliminate ${player}'s ${mission.targetUnit.type === 'q' ? 'Queen' : 'King'} ${mission.targetUnit.name}`;
        case 'hold-prisoner':
            return `Hold ${player}'s ${mission.targetUnit.type === 'q' ? 'Queen' : 'King'} ${mission.targetUnit.name} prisoner for 8 consecutive rounds (${mission.streak}/8)`;
        case 'release-prisoner': return `Release ${player}'s ${mission.targetUnit.name}`;
        case 'free-prisoner': return `Have your ${mission.targetUnit.name} released by ${player}`;
        case 'protect-castle': return `Keep ${mission.castleName} until this mission is removed`;
        case 'capture-castle': return `Capture ${player}'s ${mission.castleName}`;
        case 'no-siege-castle': return `Do not besiege ${player}'s ${mission.castleName} for 12 rounds`;
        case 'cancel-siege': return `Cancel your siege of ${mission.castleName}`;
        case 'raid': return `Raid ${player}'s ${resource} site (${coordsToNotation(...mission.square)})`;
        case 'raid-three': return `Raid ${player}'s ${resource} site on 3 turns (${mission.turns}/3)`;
        case 'raid-count':
            return `Raid ${player}'s ${resource} site on ${mission.required} non-consecutive turns (${mission.turns}/${mission.required})`;
        case 'protect-resource': return `Protect your ${resource} site (${coordsToNotation(...mission.square)}) from raids until this mission is removed`;
        case 'protect-unit': return `Keep ${mission.targetUnit.name} from being attacked until this mission is removed`;
        case 'fallback': return `Fallback ${mission.all ? 'all your mobile units' : names} to your provinces`;
        case 'hold-castle': return `Keep ${names} in ${mission.castleName} for ${mission.required} consecutive rounds (${mission.streak}/${mission.required})`;
        case 'hold-province': return `Move ${mission.targetUnit.name} to province ${mission.province + 1} and keep it there for ${mission.required} consecutive rounds (${mission.streak}/${mission.required})`;
        case 'return-unit': return `Return ${mission.targetUnit.name} to your province ${mission.province + 1}`;
        case 'enter-enemy-province': return `Move ${mission.targetUnit.name} into ${player}'s province ${mission.province + 1}`;
        case 'hold-unit-type-castle':
            return `Keep a ${getMissionUnitTypeName(mission.targetType)} in ${mission.castleName} for 12 consecutive rounds (${mission.streak}/12)`;
        case 'hold-unit-group-castle':
            return `Keep a ${mission.targetTypes.map(type => getMissionUnitTypeName(type)).join(' or ')} in ${mission.castleName} for ${mission.required} consecutive rounds (${mission.streak}/${mission.required})`;
        case 'hold-nearby':
            return `Move ${mission.targetUnit.name} to ${coordsToNotation(...mission.square)} and hold for 4 consecutive rounds (${mission.streak}/4)`;
        case 'stay-still':
            return `Do not move ${mission.targetUnit.name} for 6 consecutive rounds (${mission.streak}/6)`;
        case 'keep-enemies-out':
            return `Keep other players' pieces out of your territory for 12 consecutive rounds (${mission.streak}/12)`;
        default: throw new Error(`Unknown mission kind: ${mission.kind}`);
    }
}

function getMissionUnitTypeName(type) {
    return ({ p: 'Pawn', n: 'Horse', b: 'Bishop', q: 'Queen', k: 'King', r: 'Tower' })[type] || type;
}

function forEachActiveMission(callback, round = gameState.round) {
    (gameState.missionBatches || []).forEach((batch, index) => {
        if (!batch || gameState.eliminated[index] || round < batch.startRound ||
            round > batch.expiresRound) return;
        batch.missions.filter(mission => mission.status === 'active')
            .forEach(mission => callback(mission, index));
    });
}

function recordMissionAttack(attacker, defender) {
    if (attacker.player === defender.player || arePlayersFriendly(attacker.player, defender.player)) return;
    const targetIds = new Set(getCombatContents(defender).map(unit => unit.id));
    forEachActiveMission((mission, index) => {
        if (attacker.player === index + 1 && defender.player === mission.targetPlayer &&
            (mission.kind === 'attack-player' || mission.kind === 'attack-unit' &&
                targetIds.has(mission.targetUnit.id))) mission.triggered = true;
        if (attacker.player === index + 1 && mission.kind === 'no-attack-player' &&
            defender.player === mission.targetPlayer) {
            mission.status = 'failed';
        }
        if (defender.player === index + 1 &&
            (mission.kind === 'avoid-player' && attacker.player === mission.targetPlayer ||
                mission.kind === 'protect-unit' && targetIds.has(mission.targetUnit.id))) mission.status = 'failed';
    });
}

function recordMissionSiegeStart(move, target) {
    forEachActiveMission((mission, index) => {
        if (mission.kind === 'no-siege-castle' && move.player === index + 1 &&
            target.contents?.some(unit => unit.castleId === mission.castleId)) mission.status = 'failed';
    });
}

function recordMissionSiegeCancel(move, siege) {
    forEachActiveMission((mission, index) => {
        if (mission.kind === 'cancel-siege' && move.player === index + 1 &&
            mission.siegeId === siege.id && mission.pieceId === move.pieceId &&
            !siege.attackers.some(attacker => attacker.player === move.player)) mission.triggered = true;
    });
}

function recordMissionCapture(captor, unit) {
    const originalPlayer = unit.originalPlayer ?? unit.player;
    forEachActiveMission((mission, index) => {
        if (mission.kind === 'avoid-capture' && originalPlayer === index + 1 &&
            mission.targetUnit.id === unit.id && captor !== index + 1) mission.status = 'failed';
        if (mission.kind === 'capture-unit' && index + 1 === captor &&
            mission.targetUnit.id === unit.id && mission.targetPlayer === originalPlayer) mission.triggered = true;
    });
}

function recordMissionPrisonerRelease(player, unit) {
    forEachActiveMission((mission, index) => {
        if (mission.kind === 'release-prisoner' && index + 1 === player &&
            mission.targetUnit.id === unit.id && mission.targetPlayer === unit.originalPlayer) {
            mission.triggered = true;
        }
    });
}

function recordMissionBattle(candidates) {
    candidates.forEach(attacker => candidates.forEach(defender => {
        if (attacker !== defender && getCombatContents(attacker).length && getCombatContents(defender).length) {
            recordMissionAttack(attacker, defender);
        }
    }));
}

function recordMissionRaid(province, resource, position, owner, raiders, round) {
    forEachActiveMission((mission, index) => {
        if (mission.province !== province || mission.resourceType !== resource.type ||
            mission.square?.[0] !== position[0] || mission.square?.[1] !== position[1]) return;
        if (mission.kind === 'raid' && owner === mission.targetPlayer && raiders.includes(index + 1)) {
            mission.triggered = true;
        }
        if (mission.kind === 'protect-resource' && owner === index + 1 && raiders.length) {
            mission.status = 'failed';
        }
    }, round);
}

function recordMissionCastleOwnership() {
    const units = getMissionBoardUnits();
    forEachActiveMission((mission, index) => {
        if (mission.kind === 'protect-castle' && !units.some(entry => entry.player === index + 1 &&
            entry.unit.castleId === mission.castleId && !isPrisoner(entry.unit))) mission.status = 'failed';
    });
}

function updateMissionProgress(completedRound) {
    const units = getMissionBoardUnits();
    const livingUnits = getMissionLivingUnits(units);
    const owners = getProvinceOwners(gameState.board);
    const findOwned = (id, player) => units.find(entry =>
        entry.unit.id === id && entry.player === player && !isPrisoner(entry.unit));
    const findLiving = id => livingUnits.find(entry => entry.unit.id === id);
    const isDead = id => gameState.deadPieces.some(entries => entries.some(unit => unit.id === id));
    const castleOwner = castleId => units.find(entry => getUnitType(entry.unit) === 'r' &&
        entry.unit.castleId === castleId)?.player;
    forEachActiveMission((mission, index) => {
        if (gameState.missionBatches[index].lastProgressRound >= completedRound) return;
        const player = index + 1;
        let success = Boolean(mission.triggered);
        const target = mission.targetUnit && findOwned(mission.targetUnit.id, player);
        if (mission.kind === 'kill-royal') {
            success ||= !findLiving(mission.targetUnit.id);
        } else if (mission.kind === 'kill-unit') {
            success ||= isDead(mission.targetUnit.id);
        } else if (mission.kind === 'avoid-capture') {
            const unit = findLiving(mission.targetUnit.id)?.unit;
            if (isDead(mission.targetUnit.id) || unit && isPrisoner(unit) &&
                unit.prisonerOf !== player) mission.status = 'failed';
        } else if (mission.kind === 'avoid-kill') {
            if (isDead(mission.targetUnit.id)) mission.status = 'failed';
        } else if (mission.kind === 'release-prisoner') {
            success ||= Boolean(mission.triggered);
            if (isDead(mission.targetUnit.id)) mission.status = 'failed';
        } else if (mission.kind === 'free-prisoner') {
            const captive = findLiving(mission.targetUnit.id);
            if (isDead(mission.targetUnit.id)) mission.status = 'failed';
            else if (captive && !isPrisoner(captive.unit) &&
                captive.player === player) {
                success = true;
            }
        } else if (mission.kind === 'hold-prisoner') {
            const captive = findLiving(mission.targetUnit.id)?.unit;
            const held = captive && isPrisoner(captive) && captive.prisonerOf === player &&
                captive.originalPlayer === mission.targetPlayer;
            if (held && Number.isInteger(captive.prisonerSinceRound) &&
                completedRound > captive.prisonerSinceRound) mission.streak++;
            else mission.streak = 0;
            success = mission.streak >= 8;
        } else if (mission.kind === 'protect-castle') {
            if (!units.some(entry => entry.player === player && entry.unit.castleId === mission.castleId &&
                !isPrisoner(entry.unit))) mission.status = 'failed';
        } else if (mission.kind === 'fallback') {
            const selected = mission.all ? units.filter(entry => entry.player === player &&
                !isPrisoner(entry.unit) && getUnitType(entry.unit) !== 'r') :
                mission.units.map(unit => findOwned(unit.id, player));
            const retreating = gameState.retreating.some((entries, owner) => entries.some(entry =>
                (entry.player || owner + 1) === player &&
                entry.contents.some(unit => !isPrisoner(unit) && getUnitType(unit) !== 'r')));
            success = selected.length > 0 && (!mission.all || !retreating) &&
                selected.every(entry => entry && owners[getProvinceIndex(...entry.square, gameState.boardSize)] === player);
        } else if (mission.kind === 'hold-province' || mission.kind === 'hold-castle') {
            let held;
            if (mission.kind === 'hold-province') {
                held = target && getProvinceIndex(...target.square, gameState.boardSize) === mission.province;
            } else {
                const castle = units.find(entry => entry.player === player &&
                    entry.unit.castleId === mission.castleId && !isPrisoner(entry.unit));
                held = castle && mission.units.every(unit => {
                    const entry = findOwned(unit.id, player);
                    return entry && entry.square[0] === castle.square[0] && entry.square[1] === castle.square[1];
                });
            }
            mission.streak = held ? mission.streak + 1 : 0;
            success = mission.streak >= mission.required;
        } else if (mission.kind === 'protect-unit') {
            const inRetreat = gameState.retreating[index].some(entry =>
                entry.contents.some(unit => unit.id === mission.targetUnit.id && !isPrisoner(unit)));
            if (!target && !inRetreat) mission.status = 'failed';
        } else if (mission.kind === 'protect-resource' && owners[mission.province] !== player) {
            mission.status = 'failed';
        } else if (mission.kind === 'capture-castle') {
            success ||= castleOwner(mission.castleId) === player;
        } else if (mission.kind === 'cancel-siege') {
            success ||= Boolean(mission.triggered);
        } else if (mission.kind === 'raid-three' || mission.kind === 'raid-count') {
            const raiding = owners[mission.province] === mission.targetPlayer &&
                getPiecesAt(...mission.square).some(piece => piece.player === player &&
                    getCombatContents(piece).some(unit => !isPrisoner(unit) &&
                        ['p', 'n'].includes(getUnitType(unit))));
            mission.turns = (mission.turns || 0) + Number(raiding);
            success = mission.turns >= mission.required;
        } else if (mission.kind === 'return-unit') {
            success ||= target && getProvinceIndex(...target.square, gameState.boardSize) === mission.province &&
                owners[mission.province] === player;
        } else if (mission.kind === 'enter-enemy-province') {
            success ||= target && getProvinceIndex(...target.square, gameState.boardSize) === mission.province &&
                owners[mission.province] === mission.targetPlayer;
        } else if (mission.kind === 'hold-nearby') {
            const held = target && target.square[0] === mission.square[0] &&
                target.square[1] === mission.square[1];
            mission.streak = held ? mission.streak + 1 : 0;
            success = mission.streak >= mission.required;
        } else if (mission.kind === 'hold-unit-type-castle') {
            const castle = units.find(entry => entry.player === player &&
                entry.unit.castleId === mission.castleId && !isPrisoner(entry.unit));
            const held = castle && units.some(entry => entry.player === player &&
                entry.square[0] === castle.square[0] && entry.square[1] === castle.square[1] &&
                !isPrisoner(entry.unit) && getUnitType(entry.unit) === mission.targetType);
            mission.streak = held ? mission.streak + 1 : 0;
            success = mission.streak >= mission.required;
        } else if (mission.kind === 'hold-unit-group-castle') {
            const castle = units.find(entry => entry.player === player &&
                entry.unit.castleId === mission.castleId && !isPrisoner(entry.unit));
            const held = castle && units.some(entry => entry.player === player &&
                entry.square[0] === castle.square[0] && entry.square[1] === castle.square[1] &&
                !isPrisoner(entry.unit) && mission.targetTypes.includes(getUnitType(entry.unit)));
            mission.streak = held ? mission.streak + 1 : 0;
            success = mission.streak >= mission.required;
        } else if (mission.kind === 'stay-still') {
            if (!target) {
                mission.status = 'failed';
            } else {
                const stayed = target.square[0] === mission.lastSquare[0] &&
                    target.square[1] === mission.lastSquare[1];
                mission.streak = stayed ? mission.streak + 1 : 0;
                mission.lastSquare = [...target.square];
                success = mission.streak >= mission.required;
            }
        } else if (mission.kind === 'keep-enemies-out') {
            const enemyInside = units.some(entry => entry.player !== player &&
                gameState.activePlayers[entry.player - 1] && !gameState.eliminated[entry.player - 1] &&
                !isPrisoner(entry.unit) &&
                owners[getProvinceIndex(...entry.square, gameState.boardSize)] === player);
            if (enemyInside) mission.status = 'failed';
            else mission.streak++;
            success = mission.streak >= mission.required;
        } else if (mission.kind === 'no-attack-player') {
            mission.streak++;
            success = mission.streak >= mission.required;
        }
        if (success && mission.status === 'active') {
            mission.status = 'completed';
            gameState.missionPoints[index] += mission.points;
        }
    }, completedRound);
    gameState.missionBatches.forEach(batch => {
        if (!batch || completedRound < batch.startRound || completedRound > batch.expiresRound ||
            batch.lastProgressRound >= completedRound) return;
        const completed = batch.missions.filter(mission => mission.status === 'completed');
        batch.completedMissions ||= [];
        batch.completedMissions.push(...completed);
        batch.completedThisCycle = (batch.completedThisCycle || 0) + completed.length;
        batch.missions = batch.missions.filter(mission => mission.status !== 'completed');
        batch.lastProgressRound = completedRound;
    });
}

function finishMissionRound(completedRound) {
    updateMissionProgress(completedRound);
    gameState.missionBatches.forEach((batch, index) => {
        if (!batch || completedRound !== batch.expiresRound || batch.lastRefreshRound === completedRound ||
            gameState.eliminated[index]) return;
        const sustained = ['avoid-player', 'avoid-capture', 'avoid-kill',
            'protect-unit', 'protect-resource', 'protect-castle', 'no-siege-castle'];
        const sustainedMissions = batch.missions.filter(mission => mission.status === 'active' &&
            sustained.includes(mission.kind));
        sustainedMissions.forEach(mission => {
            mission.status = 'completed';
            gameState.missionPoints[index] += mission.points;
        });
        batch.completedMissions ||= [];
        batch.completedMissions.push(...sustainedMissions);
        batch.completedThisCycle = (batch.completedThisCycle || 0) + sustainedMissions.length;
        batch.missions = batch.missions.filter(mission => mission.status !== 'completed');
        const completed = batch.completedThisCycle || 0;
        const hadMissions = batch.hadMissionsThisCycle ?? (batch.missions.length > 0 || completed > 0);
        const allCompleted = hadMissions && batch.missions.length === 0;
        if (!completed && hadMissions) {
            gameState.missionPoints[index] -= 2;
        }
        if (batch.missions.length) batch.missions.pop();
        batch.nextMissionCount = allCompleted ? 3 : Math.min(3, completed + 1);
        batch.lastRefreshRound = completedRound;
    });
}

function getMissionTargetSquares(mission, player) {
    const units = getMissionBoardUnits();
    if (mission.square) return [
        mission.square,
        ...units.filter(entry => entry.unit.id === mission.targetUnit?.id).map(entry => entry.square)
    ];
    if (['hold-province', 'return-unit', 'enter-enemy-province'].includes(mission.kind)) {
        return [
            ...gameState.board.flatMap((row, r) => row.flatMap((_, c) =>
                getProvinceIndex(r, c, gameState.boardSize) === mission.province ? [[r, c]] : [])),
            ...units.filter(entry => entry.unit.id === mission.targetUnit?.id).map(entry => entry.square)
        ];
    }
    if (mission.kind === 'keep-enemies-out') {
        const owners = getProvinceOwners(gameState.board);
        return gameState.board.flatMap((row, r) => row.flatMap((_, c) =>
            owners[getProvinceIndex(r, c, gameState.boardSize)] === player ? [[r, c]] : []));
    }
    const ids = new Set([mission.targetUnit?.id,
        ...(mission.all ? [] : mission.units || []).map(unit => unit.id)].filter(Boolean));
    return units.filter(entry => ids.has(entry.unit.id) ||
        ['attack-player', 'avoid-player'].includes(mission.kind) &&
            entry.player === mission.targetPlayer &&
            entry.unit.id === gameState.capitalTowerIds?.[mission.targetPlayer - 1] ||
        mission.kind === 'fallback' && mission.all && entry.player === player &&
            !isPrisoner(entry.unit) && getUnitType(entry.unit) !== 'r' ||
        mission.castleId && entry.unit.castleId === mission.castleId).map(entry => entry.square);
}
