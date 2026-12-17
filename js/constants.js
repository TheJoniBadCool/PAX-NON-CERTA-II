// Shared game constants. These are classic-script globals and load before game.js.
const PIECE_SVGS = {
    'p': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M19.8 11a5.2 5.2 0 1 1 5.4 0 4.6 4.6 0 0 1-1.3 3.3c.7.8 1.6 2.1 2.1 3.7h.5a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1c-.5 2.1-1.8 5-4.5 5-2.7 0-4-2.9-4.5-5h-1a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2h.5c.5-1.6 1.4-2.9 2.1-3.7a4.6 4.6 0 0 1-1.3-3.3zM11 36h23v3H11z"/><path d="M13 33h19v3H13z"/></svg>`,
    'r': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M9 39h27v-3H9v3zm3-3h21v-4H12v4zm2.5-4h16l1-15H13.5l1 15zM12 9v7h4V9h3v7h4V9h3v7h4V9h3"/><path d="M11 16h23v3H11z"/></svg>`,
    'n': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M13 34c1-3 1-7-1-10-2-3-1-7 2-10 2-2 5-3 8-3l4 4c2 2 4 3 7 4-2 2-4 3-7 3h-3c2 2 5 4 7 7l2 5H13z"/><path d="M18 11c-2-3-1-6 1-8 2 2 4 4 4 7l-2 3z"/><circle cx="24" cy="16" r="1.3"/><path d="M11 39h23v-3H11z"/></svg>`,
    'b': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M9 36h27v3H9zm3-3h21v3H12zm2-3h17l1-6C32 20 28 12 22.5 10c-5.5 2-9.5 10-9.5 17l1 3z"/><circle cx="22.5" cy="8" r="2.5"/><path d="M22.5 15v5M20 17.5h5"/></svg>`,
    'q': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M9 36h27v3H9zm3-3h21v3H12zm-1-3l2.5-16.5L22.5 27l9-10.5L34 30H11z"/><circle cx="9" cy="12" r="2"/><circle cx="15.5" cy="9.5" r="2"/><circle cx="22.5" cy="8.5" r="2"/><circle cx="29.5" cy="9.5" r="2"/><circle cx="36" cy="12" r="2"/></svg>`,
    'k': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M10 36h25v3H10zm3-4h19v4H13zM12 32l2-14 5 5 3.5-9 3.5 9 5-5 2 14H12z"/><path d="M20 14l2.5-5 2.5 5zM22.5 9V5M20 7h5"/></svg>`,
    'catapult': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M9 37h27v3H9zM15 34h15l-2-17h-3l-1 8-4-8h-3z"/><path d="M19 18c-4-4-5-8-3-12 5 1 8 4 9 8l-2 4zM25 14l12-7-2 8-8 4z"/><circle cx="16" cy="8" r="2"/></svg>`,
    'boat': `<svg class="piece-svg" viewBox="0 0 45 45"><path d="M4 28h37l-5 9H12zM21 5h3v21h-3zM19 8v17H8zM26 10l10 15H26z"/><path d="M5 40c4-3 7 3 11 0s7 3 11 0 7 3 13-1v3H5z"/></svg>`
};

const PLAYER_COLORS = [
    '#F5222D', '#155EEF', '#16A34A', '#FFD600',
    '#FF7900', '#8B2BE2', '#800020', '#00CFE8',
    '#85451F', '#A8E600', '#006B54', '#E500A4',
    '#FA8072', '#4030B5', '#FFB36B', '#737D00'
];
const PLAYER_COLOR_NAMES = [
    'Red', 'Blue', 'Green', 'Yellow', 'Orange', 'Violet', 'Burgundy', 'Cyan',
    'Brown', 'Lime', 'Deep Green', 'Magenta', 'Salmon', 'Indigo', 'Peach', 'Olive'
];
const PLAYERS = PLAYER_COLORS.map((color, index) => ({
    id: index + 1, name: PLAYER_COLOR_NAMES[index], colorName: PLAYER_COLOR_NAMES[index],
    color, class: `piece-p${index + 1}`
}));
const MAX_PLAYERS = PLAYERS.length;
const REBEL_PLAYER_ID = 0;
const REBEL_PLAYER = { id: REBEL_PLAYER_ID, name: 'Rebels', colorName: 'Grey', color: '#94a3b8', class: 'piece-p1 piece-eliminated' };
const PLAYER_CODES = Array.from({ length: MAX_PLAYERS }, (_, index) => String.fromCharCode(65 + index));

function applyPlayerColors(colors) {
    if (!Array.isArray(colors) || colors.length !== PLAYERS.length ||
        new Set(colors).size !== colors.length || colors.some(color => !PLAYER_COLORS.includes(color))) {
        throw new Error('Player colors must be a unique assignment of the 16-color palette.');
    }
    PLAYERS.forEach((player, index) => {
        const colorName = PLAYER_COLOR_NAMES[PLAYER_COLORS.indexOf(colors[index])];
        if (player.name === player.colorName) player.name = colorName;
        player.color = colors[index];
        player.colorName = colorName;
        document.documentElement.style.setProperty(`--p${player.id}-color`, player.color);
    });
}

function randomizePlayerColors() {
    const colors = PLAYER_COLORS.slice(0, PLAYERS.length);
    for (let index = colors.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [colors[index], colors[other]] = [colors[other], colors[index]];
    }
    applyPlayerColors(colors);
}

function choosePlayerColor(index, color, roster, count) {
    if (!Number.isInteger(index) || index < 0 || index >= count ||
        !roster[index] || roster[index].bot) return 'Only human players can choose their own color.';
    if (!PLAYER_COLORS.includes(color)) return 'Choose a color from the 16-color palette.';
    const owner = PLAYERS.findIndex(player => player.color === color);
    if (owner === index) return null;
    if (owner < count && roster[owner] && !roster[owner].bot) {
        return 'That color is already assigned to another human player.';
    }
    const colors = PLAYERS.map(player => player.color);
    // A displaced bot can receive any color not held by another human.
    const candidates = PLAYERS.map((_, other) => other).filter(other =>
        other !== owner && (other === index || other >= count || !roster[other] || roster[other].bot));
    const replacement = owner < count && roster[owner]?.bot
        ? candidates[Math.floor(Math.random() * candidates.length)] : index;
    [colors[owner], colors[replacement]] = [colors[replacement], colors[owner]];
    [colors[index], colors[replacement]] = [colors[replacement], colors[index]];
    applyPlayerColors(colors);
    return null;
}
const BOARD_SIZES = [12, 16, 20, 24, 28, 32, 36];
const STARTING_ARMY_PRESETS = {
    default: [
        { type: 'r' }, { type: 'b' }, { type: 'p', pawnWeapon: 'sword' },
        { type: 'p', pawnWeapon: 'spear' }, { type: 'p', pawnWeapon: 'bow-and-arrow' },
        { type: 'n' }, { type: 'q' }, { type: 'k' }
    ],
    full: [
        { type: 'r' }, { type: 'b' }, { type: 'p', pawnWeapon: 'sword' },
        { type: 'p', pawnWeapon: 'spear' }, { type: 'p', pawnWeapon: 'bow-and-arrow' },
        { type: 'n' }, { type: 'q' }, { type: 'b' }, { type: 'n' }, { type: 'k' }
    ]
};
const LATE_JOIN_ARMY = [
    { type: 'r' }, { type: 'b' }, { type: 'p' }, { type: 'p' },
    { type: 'n' }, { type: 'q' }, { type: 'k' }
];
const PAWN_WEAPON_NAMES = {
    sword: 'Sword',
    spear: 'Spear',
    'bow-and-arrow': 'Bow and arrow'
};
const PAWN_WEAPON_SVGS = {
    sword: '<svg class="pawn-weapon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 4 6-2-2 6-9 9-4-4zM5 14l5 5m-8 2 6-6"/></svg>',
    spear: '<svg class="pawn-weapon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22V3m-6 6 6-6 6 6"/></svg>',
    'bow-and-arrow': '<svg class="pawn-weapon-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3c8 4 8 14 0 18M4 12h16m-4-4 4 4-4 4"/></svg>'
};
const RESOURCE_TYPES = [
    { key: 'horse', label: 'Horse', icon: '🐎' },
    { key: 'food', label: 'Food', icon: '🌾' },
    { key: 'wood', label: 'Wood', icon: '🪵' },
    { key: 'metal', label: 'Metal', icon: '⚙️' },
    { key: 'gold', label: 'Gold', icon: '🪙' },
    { key: 'stone', label: 'Stone', icon: '🪨' }
];
const RESOURCE_MAP_SVGS = Object.fromEntries(Object.entries({
    horse: '<path fill="#d9a066" d="m5 21 1-8-3-3 4-5 3-1 1-3 3 4 6 4-2 3-4-1 4 10z"/><circle cx="13" cy="7" r=".8" fill="#273342" stroke="none"/>',
    food: '<path fill="none" d="M12 22V3m0 7L6 5m6 10-7-5m7 10-7-5m7-5 6-5m-6 10 7-5m-7 10 7-5"/><path fill="#edc64b" d="M12 2c-3 2-3 4 0 6 3-2 3-4 0-6zM4 3c0 4 2 6 6 6 0-4-2-6-6-6zm16 0c0 4-2 6-6 6 0-4 2-6 6-6zM3 9c0 4 2 6 7 6-1-4-3-6-7-6zm18 0c0 4-2 6-7 6 1-4 3-6 7-6z"/>',
    wood: '<path fill="#a96f40" d="M5 6h14v14c-4 3-10 3-14 0z"/><ellipse cx="12" cy="6" rx="7" ry="4" fill="#e6bd7b"/><ellipse cx="12" cy="6" rx="3.5" ry="1.8" fill="none"/><path fill="none" d="M8 11v7m8-7v8"/>',
    metal: '<path fill="#92bccb" d="M10 2h4l.6 3 2.5 1.4 2.9-.9 2 3.5-2.3 2.1v2.8L22 16l-2 3.5-2.9-.9-2.5 1.4-.6 3h-4l-.6-3-2.5-1.4-2.9.9L2 16l2.3-2.1v-2.8L2 9l2-3.5 2.9.9L9.4 5z"/><circle cx="12" cy="12.5" r="4" fill="#384b55"/>',
    gold: '<circle cx="12" cy="12" r="10" fill="#edc64b"/><circle cx="12" cy="12" r="7" fill="none"/><path fill="none" d="M9 8h6m-6 8h6m-3-8v8"/>',
    stone: '<path fill="#b5b8bb" d="m3 17 3-11 9-3 6 7-2 10-10 2z"/><path fill="none" d="m6 6 6 5 9-1m-9 1-3 11"/>'
}).map(([key, artwork]) => [key,
    `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" stroke="#40382a" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${artwork}</svg>`]));
const RESOURCE_MODES = {
    '8': { counts: [1, 2, 2, 1, 1, 1] },
    '12': { counts: [2, 3, 3, 2, 1, 1] },
    '16': { counts: [3, 4, 4, 3, 1, 1] }
};
const RESOURCE_PRODUCTION_INTERVALS = [1, 2, 4];

function getResourceProductionInterval(interval = gameState.resourceProductionInterval) {
    const value = Number(interval ?? 1);
    if (!RESOURCE_PRODUCTION_INTERVALS.includes(value)) {
        throw new Error(`Unsupported resource production interval: ${interval}`);
    }
    return value;
}

function createResourceStockpiles() {
    return Array.from({ length: MAX_PLAYERS }, () =>
        Object.fromEntries(RESOURCE_TYPES.map(resource => [resource.key, 0])));
}

function getStartingPlayerLimit(mode, provinceCount) {
    if (mode === 'custom') return MAX_PLAYERS;
    if (!Number.isInteger(provinceCount) || provinceCount < 1 || provinceCount > 6) {
        throw new Error('Starting provinces must be a whole number from 1 to 6.');
    }
    if (mode === 'corner' && provinceCount > 4) {
        throw new Error('Corner Position supports at most 4 starting provinces.');
    }
    return mode === 'corner' ? 4 : Math.floor(16 / provinceCount);
}

function getPlayerInfo(playerId) {
    return playerId === REBEL_PLAYER_ID ? REBEL_PLAYER : PLAYERS[playerId - 1];
}

function getPlayerZone(playerIndex, boardSize = gameState.boardSize) {
    const provinceSize = boardSize / 4;
    const minRow = playerIndex >= 2 ? boardSize - provinceSize : 0;
    const minColumn = playerIndex === 1 || playerIndex === 2 ? boardSize - provinceSize : 0;
    return [minRow, minColumn, minRow + provinceSize - 1, minColumn + provinceSize - 1];
}

const CASUALTY_WEIGHTS = { k: 0.5, q: 0.1, b: 0.15, n: 0.2, p: 0.25, r: 0 };
const BATTLE_CASUALTY_ODDS_CURVE = 1.35;
const WINNER_CASUALTY_FACTOR = 0.5;
const ELITE_WINNER_PROTECTION_THRESHOLD = 90;
const ELITE_WINNER_CASUALTY_FACTOR = 0.1;
const LONE_ROYAL_CASUALTY_WEIGHTS = { q: 0.60, k: 0.75 };
const ROUTED_STRENGTH_PENALTY = 0.20;
const ROUTED_CASUALTY_PENALTY = 0.25;
const ROUTED_MAX_STACKS = 3;
const ROUTED_COOLDOWN_ROUNDS = 6;
const SAVED_SETUP_STORAGE_KEY = 'paxnoncerta-custom-setups';
const LEGACY_SAVED_SETUP_STORAGE_KEY = 'chesssim-custom-setups';
