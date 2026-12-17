function getPieceLabel(type) {
    const map = { p: 'Pawn', r: 'Tower', n: 'Horse', b: 'Bishop', q: 'Queen', k: 'King' };
    return map[type] || type;
}

function getSquarePieces(square) {
    return Array.isArray(square) ? square : square ? [square] : [];
}

function getBoardRows(state = gameState) {
    return state.seaEnabled && state.seaBoard?.length
        ? [...state.board, state.seaBoard] : state.board;
}

function forEachTerritorySquare(callback, state = gameState) {
    getBoardRows(state).forEach((row, r) => row.forEach((square, c) => callback(square, r, c)));
}

function getBoardSquare(r, c, state = gameState) {
    return r === state.boardSize && state.seaEnabled
        ? state.seaBoard?.[c] : state.board[r]?.[c];
}

function setBoardSquare(r, c, value, state = gameState) {
    const row = r === state.boardSize && state.seaEnabled ? state.seaBoard : state.board[r];
    if (!Number.isInteger(r) || !Number.isInteger(c) || c < 0 || !row || c >= row.length) {
        throw new Error(`Invalid territory reference: ${r},${c}`);
    }
    row[c] = value;
}

function isWaterBiome(biome) {
    return biome === 'river' || biome === 'sea';
}

function getPiecesAt(r, c) {
    return getSquarePieces(getBoardSquare(r, c));
}

function getPieceAt(r, c, player = null) {
    const pieces = getPiecesAt(r, c);
    return (player === null ? pieces[0] : pieces.find(piece => piece.player === player)) || null;
}

function getPieceByIdAt(r, c, id) {
    return getPiecesAt(r, c).find(piece => piece.id === id) || null;
}

function setPiecesAt(r, c, pieces) {
    setBoardSquare(r, c, pieces.length > 1 ? pieces : pieces[0] || null);
}

function removePieceAt(r, c, id) {
    setPiecesAt(r, c, getPiecesAt(r, c).filter(piece => piece.id !== id));
}

function putPieceAt(r, c, piece, origins = null) {
    const groups = new Map();
    getPieceContents(piece).forEach(unit => {
        const transit = unit.riverTransit;
        const key = isRiverTransitioning(unit) && !isWaterBiome(getBiome(r, c))
            ? transit.boatId : '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(unit);
    });
    if (!groups.size) groups.set('', []);
    const replacements = [...groups].map(([key, contents]) =>
        groups.size === 1 && (!key || key === piece.id) ? piece : ({
            ...piece,
            id: key || origins?.find(origin => origin.pieceId &&
                contents.some(unit => origin.ids.includes(unit.id)))?.pieceId ||
                (groups.has(piece.id) ? `${piece.id}::land` : piece.id),
            type: getMergedPieceType(contents),
            contents
        }));
    const ids = new Set(replacements.map(entry => entry.id));
    const kinds = new Set(groups.keys());
    const retained = getPiecesAt(r, c).filter(other => {
        if (other.player !== piece.player) return true;
        const transit = getPieceContents(other).find(isRiverTransitioning)?.riverTransit;
        const key = transit && !isWaterBiome(getBiome(r, c)) ? transit.boatId : '';
        return !ids.has(other.id) && !kinds.has(key);
    });
    setPiecesAt(r, c, [...retained, ...replacements]);
}

function arePlayersAllied(a, b) {
    return a !== b && a >= 1 && a <= PLAYERS.length && b >= 1 && b <= PLAYERS.length &&
        !gameState.eliminated[a - 1] && !gameState.eliminated[b - 1] &&
        Boolean(gameState.diplomacy?.some(pair => pair.status === 'allied' &&
            pair.players.includes(a - 1) && pair.players.includes(b - 1)));
}

function arePlayersFriendly(a, b) {
    return a === b || arePlayersAllied(a, b);
}

function getUnitType(unit) {
    return typeof unit === 'string' ? unit : unit.type;
}

function getPawnWeaponName(unit) {
    const weapon = typeof unit === 'string' ? null : unit.pawnWeapon;
    return getUnitType(unit) === 'p' && Object.prototype.hasOwnProperty.call(PAWN_WEAPON_NAMES, weapon)
        ? PAWN_WEAPON_NAMES[weapon] : '';
}

function pawnWeaponBadge(unit) {
    const name = getPawnWeaponName(unit);
    if (!name) return '';
    return `<span class="pawn-weapon-icon" title="${name} pawn" aria-label="${name} pawn" role="img">${PAWN_WEAPON_SVGS[unit.pawnWeapon]}</span>`;
}

function getUnitName(unit) {
    return typeof unit === 'string' ? unit : unit.name;
}

function getUnitDisplayName(unit) {
    const weapon = getPawnWeaponName(unit);
    return weapon ? `${weapon} Pawn (${getUnitName(unit)})` : getUnitName(unit);
}

function isPrisoner(unit) {
    return unit.prisonerOf != null;
}

function isMercenary(unit) {
    return Boolean(unit.mercenaryCompany);
}

function isRiverTransitioning(unit) {
    return ['embarking', 'disembarking', 'arrival'].includes(unit.riverTransit?.phase);
}

function mercenaryBadge(unit) {
    return isMercenary(unit)
        ? '<span class="mercenary-badge" title="Mercenary" aria-label="Mercenary gold coin">$</span>' : '';
}

function getCombatContents(piece) {
    return getPieceContents(piece).filter(unit => !isPrisoner(unit));
}

function isPrisonerOnly(piece) {
    return getCombatContents(piece).length === 0;
}

function getUnitDisplayClass(unit, owner) {
    const player = isPrisoner(unit) ? unit.originalPlayer : owner;
    const playerInfo = getPlayerInfo(player);
    return `${playerInfo.class}${!isPrisoner(unit) &&
        (owner === REBEL_PLAYER_ID || gameState.eliminated[owner - 1]) ? ' piece-eliminated' : ''}`;
}

const PRISONER_CHAIN_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M10 13a5 5 0 0 1 0-7l3-3a5 5 0 0 1 7 7l-3 3M14 11a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8"/></svg>';
const PRISONER_EXECUTE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 17H6a9 9 0 1 1 12 0h-2v4H8Z M10 18v3M14 18v3"/><circle cx="8" cy="10" r="2" fill="currentColor" stroke="none"/><circle cx="16" cy="10" r="2" fill="currentColor" stroke="none"/><path d="m12 13-1 2h2Z"/></svg>';
const PRISONER_RELEASE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22V3"/><path d="M5 3c5-3 9 3 14 0v11c-5 3-9-3-14 0Z" fill="#ffffff"/></svg>';

function prisonerChain(unit) {
    return isPrisoner(unit)
        ? `<span class="prisoner-chain" style="color: ${getPlayerInfo(unit.prisonerOf).color}" title="Prisoner of P${unit.prisonerOf}" aria-label="Prisoner of P${unit.prisonerOf}">${PRISONER_CHAIN_SVG}</span>`
        : '';
}

function createUnit(player, type, id, name = id, experience = 0, armour = 0) {
    return { id, player, type, name, experience, armour };
}

function getMergedPieceType(units) {
    const types = units.map(getUnitType);
    if (types.includes('r')) return 'r';
    if (types.includes('p')) return 'p';
    if (types.includes('n')) return 'n';
    if (types.includes('b')) return 'b';
    if (types.includes('k')) return 'k';
    return 'q';
}

function getPieceContents(piece) {
    const contents = piece.contents || [piece.type];
    return contents.map((unit, index) => typeof unit === 'string'
        ? createUnit(piece.player, unit, `${piece.id}::unit::${index}`, `${piece.player === REBEL_PLAYER_ID ? 'R' : PLAYER_CODES[piece.player - 1]}${unit}${index + 1}`)
        : unit);
}

function getCastleUpgradeLevel(piece) {
    const levels = getPieceContents(piece)
        .filter(unit => getUnitType(unit) === 'r')
        .map(unit => Math.floor(Number(unit.castleUpgradeLevel) || 0));
    return levels.length ? Math.max(0, Math.min(2, ...levels)) : 0;
}

function getPlannedPieceContents(piece, plans = gameState.plans[piece.player - 1] || []) {
    const removedIds = new Set(plans.filter(plan => plan.prisonerAction && plan.pieceId === piece.id)
        .map(plan => plan.unitId));
    return getPieceContents(piece).filter(unit => !removedIds.has(unit.id));
}

function getUnitLevel(unit, attribute) {
    if (isMercenary(unit) && ['experience', 'armour'].includes(attribute)) return 0;
    return Math.max(0, Math.min(3, Number(unit[attribute]) || 0));
}

function getUnitStats(unit) {
    if (isPrisoner(unit)) return `Prisoner of P${unit.prisonerOf} · originally P${unit.originalPlayer} · cannot fight`;
    if (isMercenary(unit)) return `Mercenary · ${Math.max(0, unit.mercenaryExpiresRound - gameState.round)} turns remaining · no XP or armour${getRoutedStats(unit) ? ` · ${getRoutedStats(unit)}` : ''}`;
    const routed = getRoutedStats(unit);
    const castle = getUnitType(unit) === 'r' && unit.castleUpgradeLevel
        ? ` · Castle level ${getCastleUpgradeLevel({ contents: [unit] })}` : '';
    return `XP ${getUnitLevel(unit, 'experience')} · 🛡️ ${getUnitLevel(unit, 'armour')}${castle}${routed ? ` · ${routed}` : ''}`;
}

function getRoutedStacks(unit, round = gameState.round) {
    return unit.routedUntilRound > round
        ? Math.max(0, Math.min(ROUTED_MAX_STACKS, Math.floor(Number(unit.routedStacks) || 0)))
        : 0;
}

function getRoutedStats(unit, round = gameState.round) {
    const stacks = getRoutedStacks(unit, round);
    if (!stacks) return '';
    return `Routed ×${stacks} · strength -${Math.round(stacks * ROUTED_STRENGTH_PENALTY * 100)}% · casualty +${Math.round(stacks * ROUTED_CASUALTY_PENALTY * 100)}pp · ${unit.routedUntilRound - round} rounds remaining`;
}
