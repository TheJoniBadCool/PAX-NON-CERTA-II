        function renderCustomSetupPlayers() {
            customPlayerListEl.innerHTML = [...PLAYERS, REBEL_PLAYER]
                .map((player, index) => (index === PLAYERS.length || gameState.activePlayers[index]) ? `
                    <button class="custom-player-option${gameState.customSetupPlayer === index ? ' selected' : ''}"
                        data-player-index="${index}" style="--player-color:${player.color}">
                        ${player.name}${index < PLAYERS.length ? ` (P${player.id})` : ''}
                    </button>` : '')
                .join('');
            customPlayerListEl.querySelectorAll('.custom-player-option').forEach(button => {
                button.addEventListener('click', () => {
                    gameState.customSetupPlayer = Number(button.dataset.playerIndex);
                    renderCustomSetupPlayers();
                });
            });
        }

        function renderCustomSetupBoard() {
            customSetupBoardEl.innerHTML = '';
            customSetupBoardEl.style.setProperty('--board-size', gameState.boardSize);
            const starting = customMapPreview?.starting;
            const map = getTerritoryMap(gameState.boardSize,
                starting?.mapSeed ?? document.getElementById('custom-map-seed').value.trim(),
                starting?.provinceDistribution || gameState.provinceDistribution || 'legacy',
                starting?.provinceSizeVariety || gameState.provinceSizeVariety || 'same',
                starting ? starting.seaEnabled === true : gameState.seaEnabled === true,
                starting?.seaShape || gameState.seaShape || 'island',
                starting?.mapShape || gameState.mapShape || 'square');
            const displayMap = getRiverDisplayMap(map, starting?.biomes);
            prepareTerritoryBoard(customSetupBoardEl, displayMap);
            const provinceOwners = starting ? getProvinceOwners(starting.board, map) : null;
            for (const cell of map.cells) {
                    const [r, c] = territoryIdToRef(cell.id, map);
                    const isSea = r === gameState.boardSize || cell.biome === 'sea';
                    const square = document.createElement('div');
                    square.className = `square custom-setup-square ${(r + c) % 2 === 0 ? 'sq-light' : 'sq-dark'}`;
                    if (starting || isSea) {
                        const biome = isSea ? 'sea' : starting.biomes[r][c];
                        square.classList.add(`biome-${biome}`);
                        square.title = `${biome} · ${coordsToNotation(r, c)}`;
                        const owner = isSea ? null : provinceOwners[getProvinceIndex(r, c, gameState.boardSize, map)];
                        if (owner) square.classList.add(`zone-p${owner}`);
                    }
                    positionTerritorySquare(square, r, c, displayMap);
                    if (isSea) square.title += ' · Read-only: starting pieces and map edits are land-only';
                    const piece = isSea ? null : gameState.customSetupBoard[r][c];
                    if (piece) {
                        square.classList.add(piece.player === REBEL_PLAYER_ID
                            ? 'custom-piece-rebel' : `custom-piece-p${piece.player}`);
                        square.title += `${square.title ? ' · ' : ''}${getPieceContents(piece).map(getUnitName).join(', ')}`;
                        square.innerHTML = PIECE_SVGS[piece.type];
                        if (getPieceContents(piece).length > 1) {
                            const badge = document.createElement('span');
                            badge.className = 'custom-stack-count';
                            badge.innerText = `x${getPieceContents(piece).length}`;
                            square.appendChild(badge);
                        }
                    }
                    if (starting && !isSea) {
                        renderProvinceResource(square, r, c, starting.provinceResources,
                            gameState.boardSize, starting.biomes, false, map);
                        const marker = square.querySelector('.province-resource');
                        if (marker) marker.onclick = event => {
                            if (document.getElementById('custom-edit-tool').value !== 'piece') return;
                            event.stopPropagation();
                            const province = getProvinceIndex(r, c, gameState.boardSize, map);
                            const resources = getProvinceResources(starting.provinceResources,
                                province).filter(resource => {
                                const [row, column] = getResourcePosition(resource, province,
                                    gameState.boardSize, starting.biomes, map);
                                return row === r && column === c;
                            });
                            const resource = resources.find(resource =>
                                resource.type === document.getElementById('custom-resource-type').value) || resources[0];
                            document.getElementById('custom-edit-tool').value = 'resource';
                            document.getElementById('custom-resource-type').value = resource.type;
                            document.getElementById('custom-resource-chance').value = resource.productionChance;
                            customSetupStatusEl.innerText = `${getProvinceResourceTooltip(resource)}. Click the square to apply edits.`;
                        };
                    }
                    square.addEventListener('click', () => editCustomSquare(r, c));
                    square.addEventListener('contextmenu', event => event.preventDefault());
                    customSetupBoardEl.appendChild(square);
            }
        }

        bindSeaSetupControls();

        function renderSavedSetups(listElement, includeLoadButton) {
            const setups = getSavedSetups();
            listElement.innerHTML = setups.length
                ? setups.map((setup, index) => `
                    <div class="saved-setup-row">
                        <span class="saved-setup-name">${escapeHtml(getSetupName(setup) || 'Unnamed setup')}</span>
                        <button class="saved-setup-load btn btn-secondary" data-setup-index="${index}">${includeLoadButton ? 'Load' : 'Edit'}</button>
                        <button class="saved-setup-delete btn btn-secondary" data-setup-index="${index}">Delete</button>
                    </div>
                `).join('')
                : '<span class="saved-setup-empty">No saved custom setups.</span>';

            listElement.querySelectorAll('.saved-setup-load').forEach(button => {
                button.addEventListener('click', () => loadSavedSetup(Number(button.dataset.setupIndex)));
            });
            listElement.querySelectorAll('.saved-setup-delete').forEach(button => {
                button.addEventListener('click', () => deleteSavedSetup(Number(button.dataset.setupIndex)));
            });
        }
