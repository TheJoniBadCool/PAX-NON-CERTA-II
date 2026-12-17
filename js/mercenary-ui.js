const MERCENARY_SHOP_ICON = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="m3 22 17-17 5-2-2 5L6 25m-3-7 8 8m-8 3 4-4M25 14v8m-4-4h8" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="23" cy="27" r="4" fill="#eab308"/><path d="M23 24v6m-2-4h3m-3 2h3" stroke="#713f12"/></svg>';
const MERCENARY_ACTION_ICONS = {
    accept: '<path d="m4 12 5 5L20 6"/>',
    decline: '<path d="M6 6l12 12M18 6 6 18"/>',
    bid: '<path d="m5 7 6-4 6 8-6 4-6-8Zm-2 9 5 5m6-17 5 7M14 17h7m-9 4h10"/>',
    leave: '<path d="M10 4H5v16h5m4-4 4-4-4-4m-6 4h10"/>'
};
let mercenaryShopOpen = false;
let mercenaryHelpOpen = false;
let mercenaryClockOffset = 0;
let mercenaryUiTimer = null;

function renderMercenaryButton(player, visible) {
    let button = document.getElementById(`mercenaries-p${player}`);
    if (!button && visible) {
        button = document.createElement('button');
        button.type = 'button';
        button.id = `mercenaries-p${player}`;
        button.className = 'diplomacy-button mercenary-shop-button';
        button.dataset.mercenaryOpen = '';
        button.innerHTML = MERCENARY_SHOP_ICON;
        button.title = 'Mercenaries';
        button.setAttribute('aria-label', 'Mercenaries');
        document.getElementById(`lucky-cards-p${player}`).before(button);
    }
    if (!button) return;
    button.classList.toggle('hidden', !visible);
    button.disabled = isMercenaryActionBlocked(player);
    const available = MERCENARY_COMPANIES.some(company => canStartMercenaryPurchase(player, company));
    button.classList.toggle('mercenaries-available', visible && available && !button.disabled);
}

function renderMercenaryResourceRequirements(player, cost) {
    const stockpile = gameState.resources?.[player - 1] || {};
    return Object.entries(cost).map(([key, needed]) => {
        const resource = RESOURCE_TYPES.find(entry => entry.key === key);
        const amount = Number(stockpile[key]) || 0;
        const status = amount >= needed ? 'sufficient' : 'insufficient';
        return `<span class="mercenary-resource-requirement ${status}" title="${resource.label}: ${amount}/${needed} (have/need)" aria-label="${resource.label}: ${amount}/${needed}">${resource.icon}${amount}/${needed}</span>`;
    }).join(' ');
}

function getPendingMercenaryDeployment() {
    if (!gameState.multiplayer || gameState.mercenaryAuction ||
        !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return null;
    return gameState.mercenaryContracts?.find(contract =>
        contract.player === gameState.turnIndex + 1 && contract.pendingPlacement) || null;
}

function refreshMercenaryBoardTargets() {
    const pending = getPendingMercenaryDeployment();
    const targets = pending ? getMercenaryTargets(gameState.turnIndex + 1) : [];
    const targetIds = new Set(targets.map(({ piece }) => piece.id));
    Array.from(boardEl.children).forEach(square => {
        square.classList.remove('sq-mercenary-target', 'sq-mercenary-located');
        square.querySelectorAll('.territory-army').forEach(army => {
            army.classList.toggle('mercenary-deployment-target', targetIds.has(army.dataset.pieceId));
        });
    });
    targets.forEach(({ row, column }) => {
        boardEl.children[row * gameState.boardSize + column]?.classList.add('sq-mercenary-target');
    });
}

function handleMercenaryBoardClick(event) {
    const pending = getPendingMercenaryDeployment();
    if (!pending) return false;
    const square = event.target.closest('.square');
    if (!square || square.parentElement !== boardEl) return false;
    const row = Number(square.dataset.row);
    const column = Number(square.dataset.column);
    const army = event.target.closest('.territory-army');
    const targets = getMercenaryTargets(gameState.turnIndex + 1)
        .filter(target => target.row === row && target.column === column);
    const target = army ? targets.find(entry => entry.piece.id === army.dataset.pieceId)
        : targets.length === 1 ? targets[0] : null;
    if (target) {
        Multiplayer.requestMercenaryAction('place', pending.companyId, null, target.piece.id, null);
    }
    return true;
}

function renderMercenaryPanel(hostNow = null) {
    clearTimeout(mercenaryUiTimer);
    if (hostNow !== null) mercenaryClockOffset = hostNow - Date.now();
    let overlay = document.getElementById('mercenary-overlay');
    const player = gameState.turnIndex + 1;
    const auction = gameState.mercenaryAuction;
    const pending = gameState.mercenaryContracts?.find(contract =>
        contract.player === player && contract.pendingPlacement);
    if (!gameState.multiplayer || !['PLANNING', 'COMMITTED'].includes(gameState.phase)) mercenaryShopOpen = false;
    const visible = gameState.multiplayer && ['PLANNING', 'COMMITTED'].includes(gameState.phase) &&
        (auction || pending || mercenaryShopOpen);
    refreshMercenaryBoardTargets();
    if (!overlay && !visible) return;
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'mercenary-overlay';
        overlay.className = 'modal-overlay mercenary-overlay hidden';
        document.body.appendChild(overlay);
    }
    overlay.classList.toggle('hidden', !visible);
    if (!visible) {
        if (typeof schedulePurchasePopupPositions === 'function') schedulePurchasePopupPositions();
        return;
    }
    const shopMode = !auction && !pending;
    overlay.classList.toggle('mercenary-shop-overlay', shopMode);
    overlay.classList.toggle('mercenary-auction-overlay', Boolean(auction));
    overlay.classList.toggle('mercenary-deployment-overlay', Boolean(pending && !auction));
    if (!shopMode) {
        overlay.style.left = '';
        overlay.style.top = '';
        overlay.style.maxHeight = '';
    }
    document.body.appendChild(overlay);
    const control = (action, label, disabled = false, extra = '') =>
        `<button type="button" class="resource-purchase-button" data-mercenary-action="${action}"${extra}${disabled ? ' disabled' : ''}>${label}</button>`;
    let title = 'Mercenaries';
    let content;
    if (auction) {
        mercenaryShopOpen = false;
        title = `Mercenary Company ${auction.companyId} - Auction`;
        const company = MERCENARY_COMPANIES.find(entry => entry.id === auction.companyId);
        const response = auction.responses[player - 1];
        const cost = `<div class="mercenary-auction-row"><span>Base</span><strong>${formatResourceCost(getMercenaryCost(company))}</strong></div>`;
        const playerLabel = index => {
            const participant = PLAYERS[index - 1];
            return `<span class="mercenary-auction-player"><span class="diplomacy-ball" style="background:${participant.color}" aria-hidden="true"></span>${escapeHtml(participant.name)}</span>`;
        };
        const action = (name, label, disabled = false, showLabel = false) => control(name,
            `<svg viewBox="0 0 24 24" aria-hidden="true">${MERCENARY_ACTION_ICONS[name]}</svg>${showLabel ? `<span>${label}</span>` : ''}`,
            disabled, ` aria-label="${label}" title="${label}"`);
        const countdown = '<div class="mercenary-auction-clock" title="Time remaining"><span aria-hidden="true">&#9201;</span> <strong data-mercenary-countdown></strong></div>';
        if (auction.stage === 'invitation') {
            content = `<div class="mercenary-auction-row"><span>Started by</span>${playerLabel(auction.initiator)}</div>${cost}${countdown}`;
            content += response === 'pending'
                ? `<div class="mercenary-auction-actions">${action('accept', 'Enter Auction', !canEmployMercenary(player, company), true)}${action('decline', 'Leave Auction', false, true)}</div>`
                : `<p class="mercenary-auction-status">${response === 'accepted' ? 'Joined' : 'Not participating - no re-entry'}</p>`;
        } else {
            const winning = auction.leader === player;
            content = `${cost}<div class="mercenary-auction-row"><span>Leader</span><strong>${playerLabel(auction.leader)}${winning ? ' (you)' : ''} &middot; +${formatResourceCost({ gold: auction.extraGold })}</strong></div><div class="mercenary-auction-row"><span>Next bid</span><strong>+${formatResourceCost({ gold: auction.nextBid })}</strong></div>${countdown}`;
            content += response === 'accepted'
                ? `<div class="mercenary-auction-actions">${action('bid', 'Bid', winning || !canEmployMercenary(player, company, auction.nextBid))}${action('leave', 'Leave auction', winning)}</div>`
                : '<p class="mercenary-auction-status">Not participating - no re-entry</p>';
        }
    } else if (pending) {
        mercenaryShopOpen = false;
        title = `Deploy Mercenary Company ${pending.companyId}`;
        content = '<p>Already paid. Choose a highlighted piece on the board or a stack below:</p>';
        content += getMercenaryTargets(player).map(({ piece, row, column }) => {
            const label = `${escapeHtml(getPieceLabel(piece.type))} at ${coordsToNotation(row, column)}`;
            const target = ` data-company="${pending.companyId}" data-target="${escapeHtml(piece.id)}"`;
            return `<div class="mercenary-placement-option">${control('place',
                `${label} (${getPieceContents(piece).length} units)`, false, target)}${control('locate',
                '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>',
                false, `${target} aria-label="Locate ${label}" title="Highlight ${label} on the board"`)}</div>`;
        }).join('');
    } else {
        content = MERCENARY_COMPANIES.map(company => {
            const contract = gameState.mercenaryContracts.find(entry => entry.companyId === company.id);
            const remaining = getNextMercenaryPurchaseRound(company) - gameState.round;
            const unitLabel = company.unitName;
            const label = `Hire Mercenary Company ${company.id} - ${unitLabel}`;
            const owner = contract ? PLAYERS[contract.player - 1] : null;
            const cost = getMercenaryCost(company);
            const costLabel = Object.entries(cost).map(([key, amount]) =>
                `${amount} ${RESOURCE_TYPES.find(resource => resource.key === key).label}`).join(', ');
            return `<div class="mercenary-company">${control('start',
                `<span class="mercenary-hire-icon" aria-hidden="true">${PIECE_SVGS[company.type]}${pawnWeaponBadge(company)}<span>+</span><span class="mercenary-coin"></span><strong>${company.id}</strong></span>`,
                !canStartMercenaryPurchase(player, company),
                ` data-company="${company.id}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"`)}
                <div class="mercenary-company-info"><span class="mercenary-resource-requirements" aria-label="${costLabel}">${renderMercenaryResourceRequirements(player, cost)}</span>
                <span class="mercenary-availability">Available in: ${remaining}${owner
                    ? `<span class="diplomacy-ball" style="background:${owner.color}" role="img" aria-label="Hired by ${escapeHtml(owner.name)}" title="Hired by ${escapeHtml(owner.name)}"></span>` : ''}</span></div></div>`;
        }).join('');
    }
    const focusedAction = document.activeElement?.dataset?.mercenaryAction;
    const focusedCompany = document.activeElement?.dataset?.company;
    const focusedTarget = document.activeElement?.dataset?.target;
    const help = auction
        ? 'Bids and decisions are final. Each accepted bid adds 3 seconds. Everyone must wait until the auction ends. The leader cannot leave; leaving or rejecting is permanent.'
        : pending
            ? 'Choose a highlighted owned piece on the board or a stack from the list to merge with. Use its magnifying glass to locate it without deploying. Besieged stacks are excluded. Existing orders for the chosen stack will be cancelled. At the planning deadline the host automatically chooses an eligible stack.'
            : 'Company A is a Sword Pawn, B a Spear Pawn, C an Archer Pawn, and D a Horse. Companies open every 12 turns: A from turn 3, B from 6, C from 9, D from 12. Available in shows turns until the next purchase opportunity; a colored dot identifies the current employer. You need the displayed Gold, an unlocked plan, and an owned non-besieged merge target. Bids increase the Gold price. Starting a purchase is binding: other players have 10 seconds to join, followed by a 15-second auction if contested. Contracts last 12 turns including this turn. No armour or XP; mercenaries rout instead of dying or being captured. Purchases cannot be undone.';
    overlay.innerHTML = `<section class="modal-card mercenary-panel" tabindex="-1" role="dialog" aria-modal="${Boolean(auction)}" aria-labelledby="mercenary-title"><div class="modal-header"><h2 id="mercenary-title">${title}</h2><div class="mercenary-header-actions">${shopMode ? '<button type="button" data-mercenary-close aria-label="Close mercenaries">&times;</button>' : ''}<button type="button" class="lucky-card-help-toggle" data-mercenary-help aria-label="Mercenary information" aria-expanded="${mercenaryHelpOpen}" aria-controls="mercenary-help">?</button></div></div><div class="modal-body"><div id="mercenary-help" class="mercenary-help${mercenaryHelpOpen ? '' : ' hidden'}">${help}</div>${content}</div></section>`;
    if (typeof schedulePurchasePopupPositions === 'function') schedulePurchasePopupPositions();
    const previousControl = [...overlay.querySelectorAll('[data-mercenary-action]')]
        .find(button => button.dataset.mercenaryAction === focusedAction &&
            button.dataset.company === focusedCompany && button.dataset.target === focusedTarget && !button.disabled);
    (previousControl || overlay.querySelector('.mercenary-panel')).focus();
    if (auction) {
        const tick = () => {
            const countdown = overlay.querySelector('[data-mercenary-countdown]');
            if (!countdown) return;
            const seconds = Math.max(0, Math.ceil((auction.deadline - Date.now() - mercenaryClockOffset) / 1000));
            countdown.textContent = seconds ? `${seconds}s` : 'Waiting for host...';
            mercenaryUiTimer = setTimeout(tick, 100);
        };
        tick();
    }
}

['click', 'dblclick', 'contextmenu', 'keydown'].forEach(type => window.addEventListener(type, event => {
    if (isMercenaryActionBlocked(gameState.turnIndex + 1) &&
        !event.target.closest?.('.mercenary-panel')) {
        const square = event.target.closest?.('.square');
        if (type === 'click' && getPendingMercenaryDeployment() && square?.parentElement === boardEl) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }
}, true));

window.addEventListener('click', event => {
    if (event.target.closest('[data-mercenary-open]')) {
        mercenaryShopOpen = !mercenaryShopOpen;
        renderMercenaryPanel();
        if (mercenaryShopOpen && typeof makeRoomBelowPopupAnchor === 'function') {
            makeRoomBelowPopupAnchor(event.target.closest('[data-mercenary-open]'));
        }
        return;
    }
    const help = event.target.closest('[data-mercenary-help]');
    if (help) {
        mercenaryHelpOpen = !mercenaryHelpOpen;
        help.setAttribute('aria-expanded', String(mercenaryHelpOpen));
        document.getElementById('mercenary-help').classList.toggle('hidden', !mercenaryHelpOpen);
        return;
    }
    if (event.target.closest('[data-mercenary-close]')) {
        mercenaryShopOpen = false;
        renderMercenaryPanel();
        document.getElementById(`mercenaries-p${gameState.turnIndex + 1}`).focus();
        return;
    }
    const button = event.target.closest('[data-mercenary-action]');
    if (!button) {
        if (mercenaryShopOpen && !event.target.closest('.mercenary-panel') &&
            !gameState.mercenaryAuction && !gameState.mercenaryContracts?.some(contract =>
                contract.player === gameState.turnIndex + 1 && contract.pendingPlacement)) {
            mercenaryShopOpen = false;
            renderMercenaryPanel();
        }
        return;
    }
    if (button.disabled) return;
    if (button.dataset.mercenaryAction === 'locate') {
        const player = gameState.turnIndex + 1;
        const pending = gameState.mercenaryContracts?.find(contract =>
            contract.player === player && contract.pendingPlacement && contract.companyId === button.dataset.company);
        if (!gameState.multiplayer || gameState.mercenaryAuction || !pending ||
            !['PLANNING', 'COMMITTED'].includes(gameState.phase)) return;
        Array.from(boardEl.children).forEach(square => square.classList.remove('sq-mercenary-located'));
        const target = getMercenaryTargets(player).find(({ piece }) => piece.id === button.dataset.target);
        if (!target) {
            button.title = 'Target is no longer available for deployment';
            return;
        }
        const square = boardEl.children[target.row * gameState.boardSize + target.column];
        square?.classList.add('sq-mercenary-located');
        square?.scrollIntoView({ block: 'center', inline: 'nearest' });
        return;
    }
    Multiplayer.requestMercenaryAction(button.dataset.mercenaryAction, button.dataset.company || null,
        gameState.mercenaryAuction?.id ?? null, button.dataset.target || null,
        button.dataset.mercenaryAction === 'bid' ? gameState.mercenaryAuction?.nextBid : null);
});

window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !mercenaryShopOpen || gameState.mercenaryAuction ||
        gameState.mercenaryContracts?.some(contract =>
            contract.player === gameState.turnIndex + 1 && contract.pendingPlacement)) return;
    mercenaryShopOpen = false;
    renderMercenaryPanel();
    document.getElementById(`mercenaries-p${gameState.turnIndex + 1}`)?.focus();
});
