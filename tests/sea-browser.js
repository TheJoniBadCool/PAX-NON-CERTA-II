// Run with a locally available Playwright: node tests/sea-browser.js
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => dialog.accept('Sea browser fixture'));
        await page.route('https://**/*', route => route.abort());
        await page.goto(`file://${path.resolve('PaxNonCerta.html')}`);
        assert(await page.locator('#mp-sea-enabled').isChecked());
        assert.equal(await page.locator('#mp-sea-shape').inputValue(), 'island');
        await page.locator('#mp-sea-enabled').evaluate(el => {
            el.checked = false; el.dispatchEvent(new Event('change'));
        });
        assert(await page.locator('#mp-sea-shape').isDisabled());
        for (const size of [12, 32]) for (const shape of ['island', 'peninsula']) {
            const result = await page.evaluate(({ size, shape }) => {
                Multiplayer.startTutorialLocal();
                gameState.reset();
                gameState.planningTimeSeconds = 0;
                gameState.seaShape = shape;
                startNewGame(PLAYERS.map((_, index) => index < 2), null, size, 'sea-browser');
                gameState.board = Array.from({ length: size }, () => Array(size).fill(null));
                gameState.biomes = Array.from({ length: size }, () => Array(size).fill('plains'));
                const map = getTerritoryMap();
                const cell = map.cells.find(cell => cell.seaLayer === 1);
                const sea = territoryIdToRef(cell.id, map);
                const outer = territoryIdToRef(cell.neighbors.find(id => map.cells[id].seaLayer === 2), map);
                putPieceAt(...sea, { id: 'browser-boat', player: 1, type: 'n',
                    contents: [createUnit(1, 'n', 'browser-sailor')] });
                renderBoard();
                const preview = document.createElement('div');
                renderMapPreview(preview, gameState, size);
                const square = boardEl.children[cell.id];
                const rect = boardEl.getBoundingClientRect();
                return {
                    sea, outer, cells: map.cells.length, bounds: map.bounds,
                    previewCount: preview.children.length,
                    geometryMatches: preview.children[cell.id].style.clipPath === square.style.clipPath &&
                        preview.children[cell.id].style.left === square.style.left,
                    boat: square.querySelector('.territory-army').innerHTML.includes('M4 28h37'),
                    point: { x: rect.left + rect.width * (cell.center.x - map.bounds.left) / map.bounds.width,
                        y: rect.top + rect.height * (cell.center.y - map.bounds.top) / map.bounds.height },
                    reference: [Number(square.dataset.row), Number(square.dataset.column)]
                };
            }, { size, shape });
            assert.equal(await page.locator('#board > .square').count(), result.cells);
            assert.equal(result.previewCount, result.cells);
            assert(result.geometryMatches && result.boat);
            assert.deepEqual(result.reference, result.sea);
            const seaSelector = `#board > .square[data-row="${result.sea[0]}"][data-column="${result.sea[1]}"]`;
            if (size === 32) await page.touchscreen.tap(result.point.x, result.point.y);
            else await page.mouse.click(result.point.x, result.point.y);
            assert.deepEqual(await page.evaluate(() => gameState.selectedSquare), result.sea);
            const outerSelector = `#board > .square[data-row="${result.outer[0]}"][data-column="${result.outer[1]}"]`;
            assert(await page.locator(outerSelector).evaluate(el => el.classList.contains('sq-valid')));
            await page.locator(outerSelector).dispatchEvent('click');
            assert.deepEqual(await page.evaluate(() => gameState.plans[0][0].to), result.outer);
            assert.equal(await page.locator('#plan-arrows').getAttribute('viewBox'),
                `${result.bounds.left} ${result.bounds.top} ${result.bounds.width} ${result.bounds.height}`);
            await page.locator(seaSelector).dispatchEvent('contextmenu');
            assert.equal(await page.locator('#piece-tooltip').isVisible(), true);
            await page.evaluate(() => dismissPieceTooltip());
        }
        const saved = await page.evaluate(() => {
            gameState.boardSize = 12;
            document.getElementById('mp-sea-enabled').checked = true;
            document.getElementById('mp-sea-shape').value = 'peninsula';
            showCustomSetup(PLAYERS.map((_, index) => index < 2));
            document.getElementById('custom-map-seed').value = 'saved-sea-browser';
            generateCustomMapPreview();
            saveCustomSetup();
            const setup = getSavedSetups().find(setup => setup.name === 'Sea browser fixture');
            return { enabled: setup.map.seaEnabled, shape: setup.map.seaShape };
        });
        assert.deepEqual(saved, { enabled: true, shape: 'peninsula' });
        const restored = await page.evaluate(() => {
            document.getElementById('mp-sea-enabled').checked = false;
            document.getElementById('mp-sea-shape').value = 'island';
            loadSavedSetup(getSavedSetups().findIndex(setup => setup.name === 'Sea browser fixture'));
            return { enabled: customMapPreview.starting.seaEnabled, shape: customMapPreview.starting.seaShape,
                cells: document.getElementById('custom-setup-board').children.length };
        });
        assert.equal(restored.enabled, true);
        assert.equal(restored.shape, 'peninsula');
        assert(restored.cells > 144, 'Saved custom map restores playable geometry, not lobby settings');
        assert.deepEqual(errors, []);
        console.log('Browser Sea defaults, both layouts/sizes, boats, routes, popups and saved custom maps passed.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
