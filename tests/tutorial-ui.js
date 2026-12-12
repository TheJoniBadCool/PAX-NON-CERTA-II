// Run with a locally available Playwright: node tests/tutorial-ui.js
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function dragCoach(page, left, top) {
    const bounds = await page.locator('#tutorial-coach').boundingBox();
    const handle = await page.locator('#tutorial-drag-handle').boundingBox();
    await page.mouse.move(handle.x + 20, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + 20 + left - bounds.x,
        handle.y + handle.height / 2 + top - bounds.y, { steps: 5 });
    await page.mouse.up();
}

async function touchDragCoach(page, session, top) {
    const coach = await page.locator('#tutorial-coach').boundingBox();
    const handle = await page.locator('#tutorial-drag-handle').boundingBox();
    const start = { x: handle.x + 20, y: handle.y + handle.height / 2 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove',
        touchPoints: [{ x: start.x, y: start.y + top - coach.y }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
}

(async () => {
    const browser = await chromium.launch({ headless: true });
    try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    const network = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    // The tutorial must not rely on Supabase or a CDN.
    await page.route('https://**/*', route => { network.push(route.request().url()); return route.abort(); });
    await page.goto(`file://${path.resolve('PaxNonCerta.html')}`);
    await page.locator('#btn-menu-multiplayer').click();
    await page.locator('#btn-mp-tutorial').click();
    await page.waitForFunction(() => Tutorial.active && document.querySelectorAll('#board > .square').length === 144)
        .catch(error => { throw new Error(`${error.message}\n${errors.join('\n')}`); });
    assert.equal(await page.evaluate(() => gameState.planningTimeSeconds), 0);
    assert.equal(await page.evaluate(() => Multiplayer.isHost()), true);
    assert((await page.locator('#tutorial-goal').innerText()).length > 25);
    assert((await page.locator('#tutorial-explanation').innerText()).length > 60);
    const centered = await page.locator('#tutorial-coach').boundingBox();
    assert(Math.abs(centered.x + centered.width / 2 - 720) <= 1);
    assert(Math.abs(centered.y + centered.height / 2 - 500) <= 1);
    await dragCoach(page, 1100, 12);
    const moved = await page.locator('#tutorial-coach').boundingBox();
    assert(Math.abs(moved.x - 1100) <= 1 && Math.abs(moved.y - 12) <= 1);
    await page.waitForTimeout(300);
    assert.deepEqual(await page.locator('#tutorial-coach').boundingBox(), moved,
        'Tutorial updates must not reposition the dragged popup');
    await page.locator('#tutorial-drag-handle').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal((await page.locator('#tutorial-coach').boundingBox()).x, moved.x - 20);
    await dragCoach(page, 2000, 2000);
    const clamped = await page.locator('#tutorial-coach').boundingBox();
    assert(clamped.x + clamped.width <= 1428 && clamped.y + clamped.height <= 988);
    await page.setViewportSize({ width: 900, height: 700 });
    const resized = await page.locator('#tutorial-coach').boundingBox();
    assert(resized.x + resized.width <= 888 && resized.y + resized.height <= 688);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await dragCoach(page, 1148, 12);
    const firstStep = await page.locator('#tutorial-title').innerText();
    await page.locator('#btn-clear-plan').dispatchEvent('click');
    assert.equal(await page.locator('#tutorial-title').innerText(), firstStep, 'Wrong actions cannot advance a lesson');
    const count = await page.locator('#tutorial-lesson option').count();
    assert.equal(count, 46);

    for (let lesson = Number(process.env.TUTORIAL_START || 0); lesson < count; lesson++) {
        await page.locator('#tutorial-lesson').selectOption(String(lesson));
        const lessonName = await page.locator('#tutorial-lesson option:checked').innerText();
        let previous = '';
        for (let action = 0; action < 70; action++) {
            if (await page.locator('#tutorial-next').isEnabled()) break;
            const instruction = await page.locator('#tutorial-instruction').innerText();
            const title = await page.locator('#tutorial-title').innerText();
            assert((await page.locator('#tutorial-goal').innerText()).length > 25,
                `Lesson ${lesson + 1} must explain its goal`);
            assert((await page.locator('#tutorial-explanation').innerText()).length > 60,
                `Lesson ${lesson + 1}, ${title} must explain the action's purpose`);
            if (instruction.startsWith('Expand the battle odds')) {
                const data = await page.evaluate(() => getBattleCandidateData(gameState.pendingBattle.group)
                    .map(entry => ({ player: entry.candidate.player, probability: entry.probability,
                        size: entry.sizeBonus, royal: entry.winBonus, matchups: entry.matchupBonus,
                        xp: entry.experienceBonus, armour: entry.armourBonus, terrain: entry.terrainBonus })));
                const attacker = data.find(entry => entry.player === 1);
                if (lessonName.includes('army size & royal support')) {
                    assert(Math.abs(attacker.size - 0.1) < 1e-9);
                    assert.equal(attacker.royal, 0.4);
                    assert.equal(attacker.probability, 0.99);
                } else if (lessonName.includes('Battle bonuses:')) {
                    assert.equal(attacker.xp, 0.05);
                    assert.equal(attacker.armour, 0.05);
                    assert.equal(data.find(entry => entry.player === 2).terrain, 0.25);
                    assert(Math.abs(attacker.probability - 0.45) < 1e-9);
                } else if (lessonName.includes('counter')) {
                    assert.equal(attacker.matchups, 0.2);
                    assert(Math.abs(attacker.probability - 0.7) < 1e-9);
                }
            }
            if (instruction.includes('Set one Gold')) {
                await page.locator('[name="give-gold"]').fill('1');
                await page.locator('[name="receive-food"]').fill('1');
            } else if (instruction.includes('Wheel / pinch')) {
                const bounds = await page.locator('#board').boundingBox();
                await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
                await page.mouse.wheel(0, -100);
            } else {
                const targets = page.locator('.tutorial-target:visible');
                if (!await targets.count()) {
                    await page.waitForTimeout(1800);
                    if (await page.locator('#tutorial-next').isEnabled()) break;
                    if (await page.locator('#tutorial-title').innerText() !== title) continue;
                }
                assert(await targets.count(), `Lesson ${lesson + 1}, ${title}: no target: ${instruction}\n${errors.join('\n')}`);
                let target = targets.first();
                // During resolution, battles take precedence over an unavailable commit button.
                for (const selector of ['#capture-choices button.tutorial-target',
                    '#btn-start-battle.tutorial-target', '#btn-proceed-battle.tutorial-target']) {
                    const button = page.locator(selector).first();
                    if (await button.isVisible() && await button.isEnabled()) { target = button; break; }
                }
                const inspect = /Right-click|Tap \/ hold|Tap \/ hold/.test(instruction);
                const bounds = await target.boundingBox();
                const coach = await page.locator('#tutorial-coach').boundingBox();
                if (bounds && bounds.x < coach.x + coach.width && bounds.x + bounds.width > coach.x &&
                    bounds.y < coach.y + coach.height && bounds.y + bounds.height > coach.y) {
                    await dragCoach(page, bounds.x > 720 ? 12 : 1148, bounds.y > 500 ? 12 : 700);
                }
                await target.click({ button: inspect ? 'right' : 'left', timeout: 4000 });
            }
            await page.waitForTimeout(350);
            if (previous === `${title}:${instruction}`) await page.waitForTimeout(500);
            previous = `${title}:${instruction}`;
        }
        assert(await page.locator('#tutorial-next').isEnabled(),
            `Lesson ${lesson + 1} stuck: ${await page.locator('#tutorial-instruction').innerText()}\n` +
            JSON.stringify(await page.evaluate(() => ({ phase: gameState.phase, round: gameState.round,
                committed: gameState.committed, hint: hintTextEl.innerText, plans: gameState.plans,
                resources: gameState.resources.slice(0, 2), trades: gameState.resourceTrades,
                tradeError: document.getElementById('resource-trade-error').innerText }))) +
            `\n${errors.join('\n')}`);
        console.log(`Lesson ${lesson + 1} completed`);
    }
    await page.locator('#tutorial-replay').click();
    assert(await page.locator('#tutorial-next').isDisabled());
    await page.locator('#tutorial-exit').click();
    assert.equal(await page.evaluate(() => Tutorial.active), false);
    assert.equal(await page.evaluate(() => gameState.multiplayer), false);
    assert(await page.locator('#mp-connect-view').isVisible());
    assert(network.every(url => url.includes('cdn.jsdelivr.net')), 'Practice must not contact a multiplayer server');
    const relevantErrors = errors.filter(message => !message.includes('net::ERR_FAILED'));
    assert.deepEqual(relevantErrors, []);

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 },
        isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await mobile.route('https://**/*', route => route.abort());
    await mobile.goto(`file://${path.resolve('PaxNonCerta.html')}`);
    await mobile.locator('#btn-menu-multiplayer').tap();
    await mobile.locator('#btn-mp-tutorial').tap();
    await mobile.waitForTimeout(200);
    const mobileCentered = await mobile.locator('#tutorial-coach').boundingBox();
    assert(Math.abs(mobileCentered.x + mobileCentered.width / 2 - 195) <= 1);
    assert(Math.abs(mobileCentered.y + mobileCentered.height / 2 - 422) <= 1);
    const session = await mobile.context().newCDPSession(mobile);
    await touchDragCoach(mobile, session, 12);
    assert(Math.abs((await mobile.locator('#tutorial-coach').boundingBox()).y - 12) <= 1,
        'Touch dragging moves the popup');
    for (let tap = 0; tap < 4; tap++) {
        if ((await mobile.locator('#tutorial-instruction').innerText()).startsWith('Commit:')) break;
        await mobile.locator('.tutorial-target').first().tap();
        await mobile.waitForTimeout(300);
    }
    await mobile.locator('#btn-finish-plan').tap();
    await mobile.waitForFunction(() => !document.getElementById('tutorial-next').disabled)
        .catch(async error => { throw new Error(`${error.message}\n${JSON.stringify(await mobile.evaluate(() => ({
            instruction: document.getElementById('tutorial-instruction').textContent,
            phase: gameState.phase, plans: gameState.plans[0], round: gameState.round
        })))}`); });
    const castleLesson = await mobile.locator('#tutorial-lesson option').evaluateAll(options =>
        options.find(option => option.textContent.includes('Castle gates & split armies')).value);
    await mobile.locator('#tutorial-lesson').selectOption(castleLesson);
    await touchDragCoach(mobile, session, 12);
    await mobile.waitForTimeout(200);
    const bounds = await mobile.locator('.tutorial-target .piece-svg').first().boundingBox();
    assert(bounds);
    const touchPoint = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint] });
    await mobile.waitForTimeout(650);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await mobile.waitForFunction(() => !document.getElementById('piece-tooltip').classList.contains('hidden'));
    assert.equal(await mobile.locator('#tutorial-title').innerText(), 'Tutorial · 2/6');
    await mobile.locator('#tutorial-exit').tap();
    console.log('Tutorial browser scenarios passed.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
