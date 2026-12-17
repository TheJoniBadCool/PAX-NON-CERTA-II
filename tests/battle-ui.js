// Run with: gjs -c "$(cat js/constants.js js/models.js js/game-state.js js/setup-utils.js js/board-utils.js js/battle-rules.js js/battle-ui.js tests/battle-ui.js)"
const gameState = new GameState();
const battleFieldEl = { innerHTML: '' };
const battleRollsEl = { innerHTML: '' };
globalThis.document = {
    getElementById(id) {
        return id === 'battle-field-container' ? battleFieldEl : null;
    }
};
function assert(condition, message) {
    if (!condition) throw new Error(message);
}
function candidate(player, type, count, experience = 0, armour = 0) {
    return {
        player, pieceId: `piece-${player}`, pieceType: type,
        contents: Array.from({ length: count }, (_, index) =>
            createUnit(player, type, `${player}-${index}`, `${PLAYER_CODES[player - 1]}${type}${index + 1}`, experience, armour))
    };
}
const red = candidate(1, 'n', 4);
const blue = candidate(2, 'p', 4);
const group = { candidates: [red, blue] };
const data = renderBattleCandidates(group);
assert(data.every(entry => entry.probability === 0.5), 'Rendering must preserve calculated battle odds');
assert((battleFieldEl.innerHTML.match(/class="battle-field-side"/g) || []).length === 2,
    'Every side must have a summary inside the formation panel');
assert((battleFieldEl.innerHTML.match(/class="battle-field-unit /g) || []).length === 8,
    'Every unit must remain visible in the formation panel');
assert(battleFieldEl.innerHTML.includes('Chance to win 50.0%'), 'Win odds must have an explanatory tooltip');
assert(!battleFieldEl.innerHTML.includes('Total battle bonus') &&
    !battleFieldEl.innerHTML.includes('Raw strength 4.00'),
    'The combined battle bonus and raw strength must not be illustrated');
assert(battleFieldEl.innerHTML.includes('An1 · XP +0% · armour +0% · winner casualty 5% · defeated capture 11%'),
    'Each formation unit must retain its name, bonuses and casualty chances in a tooltip');
assert(!battleFieldEl.innerHTML.includes('<small>'), 'Units must not repeat stat text under their icons');
assert(!battleFieldEl.innerHTML.includes('battle-candidate-names'), 'Unit names must not occupy a separate row');
assert(!battleFieldEl.innerHTML.includes('+0%</span>'), 'Zero bonuses must not occupy badges');

renderBattleCandidates({ candidates: [candidate(1, 'p', 4), candidate(2, 'p', 3)] });
assert(battleFieldEl.innerHTML.includes('Size advantage: +5%') &&
    battleFieldEl.innerHTML.includes('max(0, max(0, 1 − (smaller/larger) − 25%) + ((larger − smaller) × 5%))'),
    'A one-unit size advantage must show its bonus and the updated formula');
assert(battleFieldEl.innerHTML.includes('Chance to win 55.0%'),
    'The displayed odds must include the updated size bonus');

const formationUnits = candidate(1, 'p', 5).contents;
const formationPositions = getBattleFormation(formationUnits, true);
assert(formationPositions.get(formationUnits[1].id).y - formationPositions.get(formationUnits[0].id).y === 45,
    'Formation rows must be spaced farther apart vertically');
assert(battleFieldEl.innerHTML.includes('aspect-ratio:400/300') &&
    battleFieldEl.innerHTML.includes('viewBox="0 0 400 300"'),
    'The taller battlefield and its arrow overlay must use matching dimensions');

const progressed = candidate(1, 'p', 1, 1, 1);
const highlyProgressed = candidate(2, 'n', 1, 3, 2);
renderBattleCandidates({ candidates: [progressed, highlyProgressed] });
assert(battleFieldEl.innerHTML.includes('Experience level 1') &&
    battleFieldEl.innerHTML.includes('>I</span>') &&
    battleFieldEl.innerHTML.includes('Bronze armour') &&
    battleFieldEl.innerHTML.includes('battle-field-progression armour level-1'),
    'Level I experience and bronze armour must be marked on the unit');
assert(battleFieldEl.innerHTML.includes('Experience level 3') &&
    battleFieldEl.innerHTML.includes('>III</span>') &&
    battleFieldEl.innerHTML.includes('Silver armour') &&
    battleFieldEl.innerHTML.includes('battle-field-progression armour level-2'),
    'Level III experience and silver armour must be marked on the unit');
highlyProgressed.contents[0].armour = 3;
renderBattleCandidates({ candidates: [progressed, highlyProgressed] });
assert(battleFieldEl.innerHTML.includes('Gold armour') &&
    battleFieldEl.innerHTML.includes('battle-field-progression armour level-3'),
    'Level 3 armour must use the gold shield');
assert(!battleFieldEl.innerHTML.includes('Armour level 0'),
    'Units without armour must not display an armour icon');

const results = new Map([[red.pieceId, { casualties: [red.contents[0]], captured: [red.contents[1]] }]]);
renderBattleCandidates(group, results, new Set([blue.contents[1].id]));
assert(battleFieldEl.innerHTML.includes('battle-field-status dead'), 'Casualty markers must remain visible');
assert(battleFieldEl.innerHTML.includes('battle-field-status captured'), 'Capture markers must remain visible');
assert(battleFieldEl.innerHTML.includes('battle-field-status routed'), 'Retreat markers must remain visible');
assert(battleFieldEl.innerHTML.includes('· dead"'), 'Casualty state must have a text alternative');
assert(battleFieldEl.innerHTML.includes('· captured"'), 'Capture state must have a text alternative');
assert(battleFieldEl.innerHTML.includes('· routed"'), 'Retreat state must have a text alternative');

const tower = candidate(1, 'r', 1, 1, 2);
tower.isStationary = true;
tower.contents.push(createUnit(1, 'p', 'defender'), createUnit(1, 'k', 'king'));
renderBattleCandidates({ candidates: [tower, candidate(2, 'p', 1)] });
for (const description of ['Stationary Tower defence +20%', 'XP +5%', 'Armour +10%', 'Win bonus:', 'Size advantage:']) {
    assert(battleFieldEl.innerHTML.includes(description), `${description} must remain discoverable`);
}
const royalHost = candidate(1, 'n', 1);
royalHost.contents.push(createUnit(1, 'k', 'royal-king'),
    createUnit(1, 'q', 'royal-queen'), createUnit(1, 'b', 'royal-bishop'));
const royalOdds = renderBattleCandidates({ candidates: [royalHost, candidate(2, 'p', 1)] });
assert(Math.abs(royalOdds[0].probability - 0.9) < 1e-10, 'Royal bonuses must add 40 percentage points');
assert(battleFieldEl.innerHTML.includes('Chance to win 90.0%') &&
    battleFieldEl.innerHTML.includes('Chance to win 10.0%'),
    'The panel must display 90/10 odds without showing the combined bonus');
assert((battleFieldEl.innerHTML.match(/90% elite winner casualty reduction/g) || []).length === 6,
    'Each eligible elite must show its winner protection');
const expectedKingRisk = casualtyChance(royalHost.contents[1], royalOdds[0].casualtyProbability,
    false, false, royalHost.contents, royalOdds[0].probability) * 100;
assert(battleFieldEl.innerHTML.includes(`winner casualty ${expectedKingRisk < 1
    ? expectedKingRisk.toFixed(2) : Math.round(expectedKingRisk)}%`),
    'Displayed casualty odds must include elite protection');
const frozenOdds = snapshotBattleCandidateData(royalOdds);
royalHost.contents[1].experience = 3;
renderBattleCandidates({ candidates: [royalHost, candidate(2, 'p', 1)] }, null, new Set(), frozenOdds);
assert(battleFieldEl.innerHTML.includes(`winner casualty ${expectedKingRisk < 1
    ? expectedKingRisk.toFixed(2) : Math.round(expectedKingRisk)}%`),
    'Post-battle tooltips must retain the odds used before survivors gain experience');
const lancer = candidate(1, 'p', 1);
lancer.contents[0].pawnWeapon = 'spear';
const cavalry = candidate(2, 'n', 1);
const matchupOdds = renderBattleCandidates({ candidates: [lancer, cavalry] });
assert(Math.abs(matchupOdds[0].probability - 0.7) < 1e-10 &&
    battleFieldEl.innerHTML.includes('Pawn and Cavalry matchup bonus: +20%'),
    'The panel must show matchup bonuses and their effect on win odds');
const pawnAgainstElites = candidate(1, 'p', 1);
const eliteArmy = candidate(2, 'b', 1);
eliteArmy.contents.push(createUnit(2, 'k', 'elite-king'), createUnit(2, 'q', 'elite-queen'));
const guaranteedOdds = renderBattleCandidates({ candidates: [pawnAgainstElites, eliteArmy] });
assert(guaranteedOdds[0].probability === 1 && guaranteedOdds[1].probability === 0 &&
    battleFieldEl.innerHTML.includes('Chance to win 100.0%'),
    'A counted army must get guaranteed odds against opponents with zero counted units');
assert(battleFieldEl.innerHTML.includes('Size advantage: +100%'),
    'The size badge must show the full bonus against zero counted units');

const named = candidate(1, 'q', 1);
renderBattleCandidates({ candidates: [named, candidate(2, 'p', 1)] });
assert(battleFieldEl.innerHTML.includes('defeated capture 66%'),
    'Lone royal tooltip must match the new casualty base');
named.contents.push(createUnit(1, 'p', 'escort'));
renderBattleCandidates({ candidates: [named, candidate(2, 'p', 1)] });
assert(battleFieldEl.innerHTML.includes('Aq1 · XP +0% · armour +0% · winner casualty 2% · defeated capture 5%'),
    'Escorted royal tooltip must retain normal casualty odds');
named.contents.pop();
named.contents[0].routedStacks = 2;
named.contents[0].routedUntilRound = gameState.round + 6;
renderBattleCandidates({ candidates: [named, candidate(2, 'b', 1)] });
assert(battleFieldEl.innerHTML.includes('Routed strength -40%'),
    'Routed stack strength must be visible');
assert(battleFieldEl.innerHTML.includes('Routed ×2 · strength -40% · casualty +50pp · 6 rounds remaining'),
    'Unit tooltips must show penalties and remaining cooldown');
gameState.round += 6;
renderBattleCandidates({ candidates: [named, candidate(2, 'b', 1)] });
assert(!battleFieldEl.innerHTML.includes('Routed'), 'Expired penalties must disappear from battle formations');
named.contents[0].name = 'Queen "<test>&';
renderBattleCandidates({ candidates: [named, candidate(2, 'b', 1)] });
assert(!battleFieldEl.innerHTML.includes('<test>'), 'Unit names must be escaped in tooltips');
assert(battleFieldEl.innerHTML.includes('&quot;&lt;test&gt;&amp;'), 'Tooltip escaping must preserve special characters');
renderBattleCandidates({ candidates: [1, 2, 3, 4].map(player => candidate(player, 'p', 12)) });
assert((battleFieldEl.innerHTML.match(/class="battle-field-unit /g) || []).length === 144,
    'Large four-player battles must retain every formation unit');
renderBattleRolls(['Winner roll 1.57% selected P1 Red', 'Queen <test>: survives']);
assert(battleRollsEl.innerHTML.includes('<details'), 'Roll log must be expandable');
assert(!battleRollsEl.innerHTML.includes(' open'), 'Roll log must start collapsed');
assert(battleRollsEl.innerHTML.includes('Queen &lt;test&gt;: survives'), 'Roll details must be preserved and escaped');
print('Battle UI checks passed');

const spear = createUnit(1, 'p', 's1', 'Rp1'); spear.pawnWeapon = 'spear';
const horse = createUnit(2, 'n', 'h1', 'Bn1');
const king = createUnit(1, 'k', 'k1', 'Rk1');
const fieldGroup = { candidates: [
    { player: 1, pieceId: 'f1', pieceType: 'p', contents: [spear, king] },
    { player: 2, pieceId: 'f2', pieceType: 'n', contents: [horse] }
] };
const fieldHtml = renderBattleFields(renderBattleCandidates(fieldGroup));
assert(fieldHtml.includes('(Spear) counters') && fieldHtml.includes('+20%') && fieldHtml.includes('stroke-width="4.5"'),
    'Strong counters must draw a thick arrow from the winning unit');
assert(!fieldHtml.includes('class="battle-field-legend"') &&
    fieldHtml.includes('thick arrow = hard counter (+20% each)'),
    'Counter explanation must be available as a tooltip instead of visible text');
assert((fieldHtml.match(/class="battle-field-unit /g) || []).length === 3, 'Every fighting unit must be on the battlefield');

const archer = createUnit(1, 'p', 'a1', 'Rp2'); archer.pawnWeapon = 'bow-and-arrow';
const enemySpear = createUnit(2, 'p', 'e1', 'Bp1'); enemySpear.pawnWeapon = 'spear';
const archerHtml = renderBattleFields(renderBattleCandidates({ candidates: [
    { player: 1, pieceId: 'a', pieceType: 'p', contents: [archer] },
    { player: 2, pieceId: 'b', pieceType: 'p', contents: [enemySpear] }
] }));
assert(archerHtml.includes('(Archer) counters') && archerHtml.includes('stroke-width="2"'), 'Archers must draw thin arrows');

gameState.biomes = [['forest']];
const forestBattle = {
    type: 'TARGET',
    targetSquare: [0, 0],
    candidates: [
        { ...candidate(1, 'p', 1), terrainBonus: 0 },
        { ...candidate(2, 'p', 1), isStationary: true, terrainBonus: 0.25 }
    ]
};
renderBattleCandidates(forestBattle);
const forestHtml = battleFieldEl.innerHTML;
assert((forestHtml.match(/battle-field-prop biome-forest/g) || []).length === 1,
    'Forest icon must appear only on the side benefiting from its terrain bonus');
forestBattle.candidates[1].terrainBonus = 0;
renderBattleCandidates(forestBattle);
const neutralForestHtml = battleFieldEl.innerHTML;
assert((neutralForestHtml.match(/battle-field-prop biome-forest/g) || []).length === 2,
    'Terrain icon must appear on both sides when neither side benefits');
gameState.biomes = [['plains']];
renderBattleCandidates({ ...forestBattle, candidates: [
    { ...candidate(1, 'p', 1), terrainBonus: 0 },
    { ...candidate(2, 'p', 1), terrainBonus: 0 }
] });
assert(battleFieldEl.innerHTML.includes('battle-field-biome-grass') &&
    !battleFieldEl.innerHTML.includes('🌾'),
    'Plains must use the grass biome icon, not the Food resource icon');

const defendingTower = createUnit(2, 'r', 'defending-tower');
const defendingKing = createUnit(2, 'k', 'defending-king');
const attackingTower = createUnit(1, 'r', 'attacking-tower');
const attackingPawn = createUnit(1, 'p', 'attacking-pawn');
const defendingPawn = createUnit(2, 'p', 'defending-pawn');
const defenderFormation = getBattleFormation([defendingTower, defendingKing, defendingPawn], true, true);
const attackerFormation = getBattleFormation([attackingTower, attackingPawn], true, false);
assert(defenderFormation.get(defendingTower.id).x < defenderFormation.get(defendingPawn.id).x &&
    attackerFormation.get(attackingTower.id).x === attackerFormation.get(attackingPawn.id).x,
    'Defending Towers must form in the rear while attacking Towers stay with the front');

const sallyDefender = candidate(2, 'p', 1);
sallyDefender.pieceType = 'r';
const siegeGroup = {
    type: 'SALLY',
    targetSquare: [0, 0],
    candidates: [
        { ...candidate(1, 'p', 1), isSallyAttacker: true },
        { ...sallyDefender, isSallyDefender: true }
    ]
};
renderBattleCandidates(siegeGroup);
const siegeHtml = battleFieldEl.innerHTML;
assert(siegeHtml.includes('Besieging catapult') && siegeHtml.includes('battle-field-catapult'),
    'The besieging side must show a catapult behind its formation');
assert(siegeHtml.includes('Defending Tower') && siegeHtml.includes('battle-field-tower'),
    'Sally battles must show the non-fighting Tower behind the defending formation');
const activeSiegeGroup = {
    type: 'TARGET',
    targetSquare: [0, 0],
    candidates: [
        { ...candidate(1, 'p', 1), isStationary: false },
        { ...candidate(2, 'r', 1), isStationary: true }
    ]
};
gameState.sieges = [{
    towerSquare: [0, 0],
    attackers: [{ pieceId: activeSiegeGroup.candidates[0].pieceId }]
}];
renderBattleCandidates(activeSiegeGroup);
assert(battleFieldEl.innerHTML.includes('Besieging catapult'),
    'An active siege attacker must show its catapult in a target battle as well as a Sally');
