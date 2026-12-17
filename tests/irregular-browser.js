// Run with a locally available Playwright: node tests/irregular-browser.js
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => dialog.accept('Irregular browser fixture'));
        await page.route('https://**/*', route => route.abort());
        await page.goto(`file://${path.resolve('PaxNonCerta.html')}`);
        assert.equal(await page.locator('#mp-map-shape').inputValue(), 'square');
        const lobby = await page.evaluate(() => {
            Multiplayer.startTutorialLocal();
            document.getElementById('mp-map-seed').value = 'irregular-lobby';
            const control = document.getElementById('mp-map-shape');
            control.value = 'irregular-mainland';
            control.dispatchEvent(new Event('change'));
            document.getElementById('btn-mp-generate-map').click();
            const map = getTerritoryMap(12, 'irregular-lobby',
                document.getElementById('mp-province-distribution').value,
                document.getElementById('mp-province-size-variety').value,
                document.getElementById('mp-sea-enabled').checked,
                document.getElementById('mp-sea-shape').value, 'irregular-mainland');
            const preview = document.getElementById('mp-map-preview');
            const matches = map.cells.every(cell =>
                preview.children[cell.id].classList.contains('biome-sea') === (cell.biome === 'sea'));
            const status = document.getElementById('mp-map-preview-status').innerText;
            control.value = 'square';
            control.dispatchEvent(new Event('change'));
            return { matches, status, invalidated: preview.children.length === 0 };
        });
        assert(lobby.matches);
        assert.match(lobby.status, /Preview ready/);
        assert(lobby.invalidated);
        const result = await page.evaluate(() => {
            gameState.reset();
            gameState.planningTimeSeconds = 0;
            gameState.mapShape = 'irregular-mainland';
            startNewGame(PLAYERS.map((_, index) => index < 2), null, 12, 'irregular-browser');
            const map = getTerritoryMap();
            const sea = map.cells.find(cell => cell.id < 144 && cell.biome === 'sea');
            const [r, c] = territoryIdToRef(sea.id, map);
            const square = boardEl.children[sea.id];
            const rendered = {
                biome: getBiome(r, c), province: getProvinceIndex(r, c, 12),
                water: square.classList.contains('biome-sea'),
                owner: [...square.classList].some(name => name.startsWith('zone-p')),
                resource: Boolean(square.querySelector('.province-resource'))
            };
            document.getElementById('mp-map-shape').value = 'irregular-mainland';
            document.getElementById('mp-map-seed').value = 'irregular-browser';
            showCustomSetup(PLAYERS.map((_, index) => index < 2));
            const customSquare = document.getElementById('custom-setup-board').children[sea.id];
            customSquare.click();
            const readOnly = customSetupStatusEl.innerText;
            generateCustomMapPreview();
            saveCustomSetup();
            const saved = getSavedSetups().find(setup => setup.name === 'Irregular browser fixture');
            return { rendered, readOnly, savedShape: saved?.map.mapShape,
                savedSea: saved?.map.biomes[r][c], savedPiece: saved?.board[r][c] };
        });
        assert.deepEqual(result.rendered,
            { biome: 'sea', province: -1, water: true, owner: false, resource: false });
        assert.match(result.readOnly, /read-only/);
        assert.equal(result.savedShape, 'irregular-mainland');
        assert.equal(result.savedSea, 'sea');
        assert.equal(result.savedPiece, null);
        const restored = await page.evaluate(() => {
            document.getElementById('mp-map-shape').value = 'square';
            loadSavedSetup(getSavedSetups().findIndex(setup => setup.name === 'Irregular browser fixture'));
            return { shape: gameState.mapShape, control: document.getElementById('custom-map-shape').value,
                savedShape: customMapPreview.starting.mapShape };
        });
        assert.deepEqual(restored, { shape: 'irregular-mainland',
            control: 'irregular-mainland', savedShape: 'irregular-mainland' });
        assert.deepEqual(errors, []);
        console.log('Irregular mainland browser rendering, editing, saving and loading passed.');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
