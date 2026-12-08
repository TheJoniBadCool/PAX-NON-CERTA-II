// Run with: gjs tests/player-colors.js
const { GLib } = imports.gi;
const [, bytes] = GLib.file_get_contents('js/constants.js');
const source = new TextDecoder().decode(bytes);
const properties = new Map();
const document = {
    documentElement: { style: { setProperty: (name, value) => properties.set(name, value) } }
};
let randomValue = 0;
const randomMath = Object.create(Math);
randomMath.random = () => randomValue;
const {
    PLAYERS, PLAYER_COLORS, PLAYER_COLOR_NAMES, REBEL_PLAYER,
    applyPlayerColors, randomizePlayerColors, choosePlayerColor
} = new Function('document', 'Math', `${source}
    return { PLAYERS, PLAYER_COLORS, PLAYER_COLOR_NAMES, REBEL_PLAYER,
        applyPlayerColors, randomizePlayerColors, choosePlayerColor };
`)(document, randomMath);

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function assertAssignment() {
    assert(new Set(PLAYERS.map(player => player.color)).size === 16, 'Colors must remain unique');
    PLAYERS.forEach(player => {
        assert(PLAYER_COLORS.includes(player.color), 'Every player must use the palette');
        assert(player.colorName === PLAYER_COLOR_NAMES[PLAYER_COLORS.indexOf(player.color)],
            'Color names must follow assignments');
        assert(properties.get(`--p${player.id}-color`) === player.color,
            'CSS colors must follow assignments for every player');
    });
    assert(REBEL_PLAYER.color === '#94a3b8', 'Rebels must remain gray');
}

assert(JSON.stringify(PLAYER_COLORS) === JSON.stringify([
    '#F5222D', '#155EEF', '#16A34A', '#FFD600', '#FF7900', '#8B2BE2', '#800020', '#00CFE8',
    '#85451F', '#A8E600', '#006B54', '#E500A4', '#FA8072', '#4030B5', '#FFB36B', '#737D00'
]), 'The palette must exactly match the requested sixteen colors');
assert(PLAYER_COLOR_NAMES[11] === 'Magenta' && PLAYERS[11].name === 'Magenta',
    'The replacement color and its default player name must be Magenta');

randomizePlayerColors();
assertAssignment();
assert(PLAYERS.some((player, index) => player.color !== PLAYER_COLORS[index]),
    'Room initialization must shuffle the palette');

const roster = Array.from({ length: 16 }, (_, index) => ({ bot: index > 1 }));
for (const value of [0, 0.3, 0.7, 0.999]) {
    randomValue = value;
    applyPlayerColors([...PLAYER_COLORS]);
    PLAYERS[0].name = 'Captain';
    const otherHumanColor = PLAYERS[1].color;
    const botColor = PLAYERS[2].color;
    assert(choosePlayerColor(0, botColor, roster, 16) === null, 'Humans may take a bot color');
    assert(PLAYERS[0].color === botColor && PLAYERS[2].color !== botColor, 'The bot must be reassigned');
    assert(PLAYERS[1].color === otherHumanColor, 'Another human must not be reassigned');
    assert(PLAYERS[0].name === 'Captain', 'Changing color must preserve chosen names');
    assertAssignment();
    const before = PLAYERS.map(player => player.color);
    assert(choosePlayerColor(0, otherHumanColor, roster, 16), 'Another human color must be rejected');
    assert(choosePlayerColor(2, before[3], roster, 16), 'Bots cannot choose their own colors');
    assert(choosePlayerColor(0, '#94a3b8', roster, 16), 'Gray must be rejected');
    assert(choosePlayerColor(-1, botColor, roster, 16), 'Invalid player indices must be rejected');
    assert(JSON.stringify(before) === JSON.stringify(PLAYERS.map(player => player.color)),
        'Rejected changes must leave the assignment unchanged');
}

applyPlayerColors([...PLAYER_COLORS]);
randomValue = 0;
assert(choosePlayerColor(0, PLAYER_COLORS[2], roster, 16) === null &&
    PLAYERS[2].color === PLAYER_COLORS[0], 'A bot can randomly receive the human previous color');
applyPlayerColors([...PLAYER_COLORS]);
randomValue = 0.999;
assert(choosePlayerColor(0, PLAYER_COLORS[2], roster, 16) === null &&
    PLAYERS[2].color === PLAYER_COLORS[15], 'A bot can randomly swap with another bot');
assertAssignment();

applyPlayerColors([...PLAYER_COLORS]);
assert(choosePlayerColor(0, PLAYER_COLORS[15], roster, 2) === null &&
    PLAYERS[0].color === PLAYER_COLORS[15], 'Unselected slots must not reserve colors');
assertAssignment();
const allHumans = Array.from({ length: 16 }, () => ({ bot: false }));
assert(choosePlayerColor(0, PLAYERS[0].color, allHumans, 16) === null,
    'Keeping the same color must be allowed even with sixteen humans');
assert(choosePlayerColor(0, PLAYERS[15].color, allHumans, 16),
    'All other colors must be unavailable with sixteen humans');

for (const colors of [[], Array(16).fill(PLAYER_COLORS[0]), [...PLAYER_COLORS.slice(1), 'gray']]) {
    let rejected = false;
    try { applyPlayerColors(colors); } catch (error) { rejected = true; }
    assert(rejected, 'Invalid synchronized assignments must be rejected');
}

const [, cssBytes] = GLib.file_get_contents('styles.css');
const css = new TextDecoder().decode(cssBytes);
for (let id = 1; id <= 16; id++) {
    const variable = id <= 4 ? ['red', 'blue', 'green', 'yellow'][id - 1] : 'color';
    assert(css.includes(`--p${id}-color: ${PLAYER_COLORS[id - 1]}`), 'CSS defaults must use the palette');
    for (const selector of [`.player-p${id}`, `.custom-piece-p${id} .piece-svg`,
        `.map-preview-castle.piece-p${id}`]) {
        assert(css.includes(`${selector} {`) &&
            css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)))
                .includes(`var(--p${id}-${variable})`),
        'Cards, custom pieces, and map castles must use dynamic player colors');
    }
    assert(css.includes(`.piece-p${id} circle { fill: var(--p${id}-${variable})`),
        'Board, battle, retreat, and prisoner SVGs must use dynamic colors');
    assert(css.includes(`.zone-p${id} { --territory-owner-color: var(--p${id}-color); background-color: color-mix(in srgb, var(--p${id}-color)`),
        'Province colors must follow assignments');
}
print('Player color tests passed');
