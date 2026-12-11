const purchasePopupObservers = new Set();
const purchasePopupResizeObserver = typeof ResizeObserver === 'undefined' ? null :
    new ResizeObserver(() => schedulePurchasePopupPositions());
let purchasePopupPositionFrame = null;

function makeRoomBelowPopupAnchor(anchor) {
    if (!anchor) return;
    const bounds = anchor.getBoundingClientRect();
    if (window.innerHeight - bounds.bottom < Math.min(240, window.innerHeight / 2)) {
        anchor.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'instant' });
    }
}

function positionPurchasePopup(anchor, popup) {
    const margin = 8;
    const gap = 4;
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const anchorRect = anchor.getBoundingClientRect();
    popup.style.maxHeight = '';
    const popupRect = popup.getBoundingClientRect();
    const availableHeight = Math.max(0, viewportHeight - anchorRect.bottom - gap - margin);
    popup.style.maxHeight = `${availableHeight}px`;
    popup.style.left = `${Math.max(margin, Math.min(anchorRect.right - popupRect.width, viewportWidth - popupRect.width - margin))}px`;
    popup.style.top = `${anchorRect.bottom + gap}px`;
}

function updatePurchasePopupPositions() {
    purchasePopupPositionFrame = null;
    const visible = new Set();
    document.querySelectorAll('.resource-purchases[open], .lucky-cards[open]').forEach(menu => {
        const popup = menu.querySelector('.resource-purchase-options');
        const anchor = menu.querySelector('summary');
        if (!popup || !anchor || menu.classList.contains('hidden')) return;
        visible.add(popup);
        positionPurchasePopup(anchor, popup);
    });
    const mercenary = document.getElementById('mercenary-overlay');
    if (mercenary?.classList.contains('mercenary-shop-overlay') && !mercenary.classList.contains('hidden')) {
        const anchor = document.querySelector('.mercenary-shop-button:not(.hidden)');
        if (anchor) {
            visible.add(mercenary);
            positionPurchasePopup(anchor, mercenary);
        }
    }
    if (purchasePopupResizeObserver) {
        purchasePopupObservers.forEach(popup => {
            if (!visible.has(popup)) {
                purchasePopupResizeObserver.unobserve(popup);
                purchasePopupObservers.delete(popup);
            }
        });
        visible.forEach(popup => {
            if (!purchasePopupObservers.has(popup)) {
                purchasePopupObservers.add(popup);
                purchasePopupResizeObserver.observe(popup);
            }
        });
    }
}

function schedulePurchasePopupPositions() {
    if (purchasePopupPositionFrame === null) {
        purchasePopupPositionFrame = requestAnimationFrame(updatePurchasePopupPositions);
    }
}

document.addEventListener('toggle', event => {
    if (event.target.matches('.resource-purchases, .lucky-cards')) {
        if (event.target.open) makeRoomBelowPopupAnchor(event.target.querySelector('summary'));
        schedulePurchasePopupPositions();
    }
}, true);
window.addEventListener('resize', schedulePurchasePopupPositions);
window.addEventListener('scroll', schedulePurchasePopupPositions, true);
