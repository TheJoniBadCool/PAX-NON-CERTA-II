function updateCapitalResourceOption(prefix = '') {
    const forced = document.getElementById(`${prefix}resource-mode`).value === '16';
    const input = document.getElementById(`${prefix}resource-capitals`);
    if (forced) input.checked = true;
    input.disabled = forced;
}

function getSavedSetups() {
    try {
        const stored = localStorage.getItem(SAVED_SETUP_STORAGE_KEY) ||
            localStorage.getItem(LEGACY_SAVED_SETUP_STORAGE_KEY);
        if (!stored) return [];
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed.map(normalizeSavedSetup) : [];
    } catch (error) {
        console.error('Unable to read saved setups.', error);
        return [];
    }
}

function normalizeSavedSetup(setup) {
    if (!setup || typeof setup !== 'object') return setup;
    const migrated = cloneSetupBoard(setup);
    migrated.seaEnabled = migrated.map
        ? migrated.map.seaEnabled ?? false : migrated.seaEnabled ?? false;
    migrated.seaShape = migrated.map?.seaShape ?? migrated.seaShape ?? 'island';
    migrated.mapShape = migrated.map?.mapShape ?? migrated.mapShape ?? 'square';
    if (migrated.map) {
        migrated.map.seaEnabled ??= false;
        migrated.map.seaShape ??= 'island';
        migrated.map.mapShape ??= 'square';
    }
    if (!Array.isArray(migrated.activePlayers) || migrated.activePlayers.length !== 4) return migrated;
    migrated.activePlayers = [...migrated.activePlayers, ...Array(PLAYERS.length - 4).fill(false)];
    for (const board of [migrated.board, migrated.map?.board]) {
        if (!Array.isArray(board)) continue;
        board.forEach(row => {
            if (!Array.isArray(row)) return;
            row.forEach(piece => {
                if (!piece || piece.player !== 5) return;
                piece.player = REBEL_PLAYER_ID;
                if (Array.isArray(piece.contents)) piece.contents.forEach(unit => {
                    if (unit && unit.player === 5) unit.player = REBEL_PLAYER_ID;
                });
            });
        });
    }
    return migrated;
}

function setSavedSetups(setups) {
    try {
        localStorage.setItem(SAVED_SETUP_STORAGE_KEY, JSON.stringify(setups));
        return true;
    } catch (error) {
        console.error('Unable to save setups.', error);
        return false;
    }
}

function getSetupName(setup) {
    return String(setup.name || '').trim();
}

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function isValidSavedSetup(setup) {
    if (!setup || !Array.isArray(setup.activePlayers) ||
        ![4, PLAYERS.length].includes(setup.activePlayers.length) ||
        !Array.isArray(setup.board) || !BOARD_SIZES.includes(setup.board.length) ||
        setup.board.some(row => !Array.isArray(row) || row.length !== setup.board.length) ||
        setup.activePlayers.filter(Boolean).length < 2) {
        return false;
    }
    if (!isValidSeaSetupSettings(setup)) return false;
    if (setup.mapShape === 'irregular-mainland' && !setup.map) return false;
    if (setup.map && setup.mapShape !== undefined &&
        setup.mapShape !== (setup.map.mapShape || 'square')) return false;
    if (setup.map && !isValidCustomMap(setup.map, setup.board.length)) return false;
    if (setup.map?.mapShape === 'irregular-mainland' && setup.board.some((row, r) =>
        row.some((piece, c) => piece && setup.map.biomes[r][c] === 'sea'))) return false;
    if (setup.map && setup.board.some((row, r) => row.some((piece, c) =>
        piece && setup.map.biomes[r][c] === 'river' &&
        piece.contents?.some(unit => unit.type === 'r')))) return false;
    const pieces = setup.board.flat().filter(Boolean);
    if (pieces.some(piece => !(Number.isInteger(piece.player) &&
        (piece.player >= 1 && piece.player <= PLAYERS.length ||
            setup.sandbox === true && piece.player === REBEL_PLAYER_ID)) ||
        (piece.player !== REBEL_PLAYER_ID && !setup.activePlayers[piece.player - 1]) ||
        !Array.isArray(piece.contents) || piece.contents.length === 0 ||
        piece.contents.some(unit => !unit || unit.player !== piece.player ||
            !['p', 'r', 'n', 'b', 'q', 'k'].includes(unit.type)))) {
        return false;
    }
    if (setup.sandbox === true) return true;
    return setup.activePlayers.every((isSelected, playerIndex) => {
        const units = pieces
            .filter(piece => piece.player === playerIndex + 1)
            .flatMap(piece => piece.contents);
        const kingCount = units.filter(unit => unit.type === 'k').length;
        return isSelected ? kingCount === 1 && units.some(unit => unit.type === 'q') &&
            units.some(unit => unit.type === 'r') : kingCount === 0;
    });
}

function isValidCustomMap(map, size, territoryMap = null) {
    if (!map || !Array.isArray(map.biomes) || map.biomes.length !== size ||
        map.biomes.some(row => !Array.isArray(row) || row.length !== size ||
            row.some(biome => !['plains', 'forest', 'hill', 'mountain', 'river', 'sea'].includes(biome))) ||
        !Array.isArray(map.provinceResources) || map.provinceResources.length !== 16 ||
        !['legacy', 'realistic'].includes(map.provinceDistribution || 'legacy') ||
        !['same', 'small', 'medium', 'large'].includes(map.provinceSizeVariety || 'same') ||
        !isValidSeaSetupSettings(map)) return false;
    if (map.mapShape === 'irregular-mainland' && typeof map.mapSeed !== 'string') return false;
    if (!territoryMap && (map.provinceDistribution === 'realistic' || map.mapShape === 'irregular-mainland')) {
        try {
            territoryMap = getTerritoryMap(size, map.mapSeed,
                map.provinceDistribution || 'legacy', map.provinceSizeVariety || 'same',
                map.seaEnabled === true, map.seaShape || 'island', map.mapShape || 'square');
        } catch (error) {
            if (!(error instanceof ProvinceGenerationError)) throw error;
            return false;
        }
    }
    if (map.biomes.some((row, r) => row.some((biome, c) =>
        (biome === 'sea') !== Boolean(territoryMap && territoryMap.provinceCells[r * size + c] < 0)))) return false;
    return map.provinceResources.every((entry, province) =>
        (entry === null || typeof entry === 'object') &&
        getProvinceResources(map.provinceResources, province).every(resource =>
            resource && RESOURCE_TYPES.some(type => type.key === resource.type) &&
            Number.isFinite(resource.productionChance) &&
            resource.productionChance >= 0 && resource.productionChance <= 100 &&
            ((resource.row === undefined && resource.column === undefined) ||
                (Number.isInteger(resource.row) && Number.isInteger(resource.column) &&
                    resource.row >= 0 && resource.row < size &&
                    resource.column >= 0 && resource.column < size &&
                    (territoryMap
                        ? getProvinceIndex(resource.row, resource.column, size, territoryMap)
                        : getLegacyProvinceIndex(resource.row, resource.column, size)) === province))));
}

function cloneSetupBoard(board) {
    return JSON.parse(JSON.stringify(board));
}

function isValidSeaSetupSettings(setup) {
    return (setup.seaEnabled === undefined || typeof setup.seaEnabled === 'boolean') &&
        (setup.seaShape === undefined || ['island', 'peninsula'].includes(setup.seaShape)) &&
        (setup.mapShape === undefined || ['square', 'irregular-mainland'].includes(setup.mapShape)) &&
        (setup.seaBoard === undefined || Array.isArray(setup.seaBoard) &&
            setup.seaBoard.every(square => square === null));
}

function readSeaSetupSettings(prefix = 'mp-') {
    return {
        seaEnabled: document.getElementById(`${prefix}sea-enabled`).checked,
        seaShape: document.getElementById(`${prefix}sea-shape`).value
    };
}

function initializeCustomSeaSettings(map = null, legacy = false) {
    const settings = map
        ? { seaEnabled: map.seaEnabled === true, seaShape: map.seaShape || 'island' }
        : legacy ? { seaEnabled: false, seaShape: 'island' } : readSeaSetupSettings();
    Object.assign(gameState, settings);
    document.getElementById('custom-sea-enabled').checked = settings.seaEnabled;
    document.getElementById('custom-sea-shape').value = settings.seaShape;
    document.getElementById('custom-sea-shape').disabled = !settings.seaEnabled;
}

function updateCustomSeaSettings() {
    Object.assign(gameState, readSeaSetupSettings('custom-'));
    document.getElementById('custom-sea-shape').disabled = !gameState.seaEnabled;
    if (customMapPreview) {
        Object.assign(customMapPreview.starting, {
            seaEnabled: gameState.seaEnabled, seaShape: gameState.seaShape, seaBoard: []
        });
    }
    refreshCustomMapPreview();
    customSetupStatusEl.innerText = 'Sea settings updated. Sea territories are read-only in the sandbox.';
}

function bindSeaSetupControls() {
    const enabled = document.getElementById('mp-sea-enabled');
    const shape = document.getElementById('mp-sea-shape');
    shape.disabled = !enabled.checked;
    enabled.addEventListener('change', () => { shape.disabled = !enabled.checked; });
    for (const id of ['custom-sea-enabled', 'custom-sea-shape']) {
        document.getElementById(id).addEventListener('change', updateCustomSeaSettings);
    }
}
