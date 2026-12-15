(() => {
    const map = document.getElementById('board-map');
    const board = document.getElementById('board');
    const background = document.getElementById('board-navigation-background');
    const viewport = map.parentElement;
    const navigationTargets = [board, background];
    const minVisibleFraction = 0.1;
    let scale = 1;
    let x = 0;
    let y = 0;
    let drag = null;
    let suppressClick = false;
    let lastClick = null;
    let safariGestureScale = null;
    const touches = new Map();
    let pinch = null;

    function render() {
        x = Math.max(minVisibleFraction - scale, Math.min(1 - minVisibleFraction, x));
        y = Math.max(minVisibleFraction - scale, Math.min(1 - minVisibleFraction, y));
        map.style.transform = `translate(${x * 100}%, ${y * 100}%) scale(${scale})`;
        board.dispatchEvent(new Event('board-navigation'));
    }

    function zoomAt(clientX, clientY, factor) {
        const bounds = viewport.getBoundingClientRect();
        const width = map.offsetWidth;
        const height = map.offsetHeight;
        if (!width || !height) return;
        const pointX = (clientX - bounds.left - viewport.clientLeft) / width;
        const pointY = (clientY - bounds.top - viewport.clientTop) / height;
        const next = Math.max(1, Math.min(5, scale * factor));
        x = pointX - (pointX - x) * next / scale;
        y = pointY - (pointY - y) * next / scale;
        scale = next;
        render();
    }

    function panBy(dx, dy) {
        if (!map.offsetWidth || !map.offsetHeight) return;
        x += dx / map.offsetWidth;
        y += dy / map.offsetHeight;
        render();
    }

    board.addEventListener('board-navigation-reset', () => {
        scale = 1;
        x = 0;
        y = 0;
        drag = null;
        map.classList.remove('panning');
        background.classList.remove('panning');
        touches.clear();
        pinch = null;
        render();
    });

    function onWheel(event) {
        event.preventDefault();
        if (safariGestureScale !== null) return;
        const mouseWheel = event.deltaMode !== 0 ||
            (event.deltaX === 0 && Math.abs(event.deltaY) >= 100 &&
             Number.isInteger(event.deltaY) && (event.deltaY % 100 === 0 || event.deltaY % 120 === 0));
        if (event.ctrlKey || mouseWheel) {
            const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.offsetHeight : 1);
            zoomAt(event.clientX, event.clientY, Math.exp(-delta * 0.002));
        } else {
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.offsetHeight : 1;
            panBy(-event.deltaX * unit, -event.deltaY * unit);
        }
    }
    navigationTargets.forEach(target => target.addEventListener('wheel', onWheel, { passive: false }));

    // Safari exposes trackpad pinches as gesture events instead of Ctrl+wheel.
    function onGestureStart(event) {
        event.preventDefault();
        safariGestureScale = 1;
    }
    function onGestureChange(event) {
        event.preventDefault();
        if (safariGestureScale === null || event.scale <= 0) return;
        zoomAt(event.clientX, event.clientY, event.scale / safariGestureScale);
        safariGestureScale = event.scale;
    }
    function onGestureEnd(event) {
        event.preventDefault();
        safariGestureScale = null;
    }
    navigationTargets.forEach(target => {
        target.addEventListener('gesturestart', onGestureStart, { passive: false });
        target.addEventListener('gesturechange', onGestureChange, { passive: false });
        target.addEventListener('gestureend', onGestureEnd, { passive: false });
    });

    function touchGeometry() {
        const [a, b] = Array.from(touches.values());
        return {
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            distance: Math.hypot(a.x - b.x, a.y - b.y)
        };
    }

    function onPointerDown(event) {
        suppressClick = false;
        if (event.pointerType === 'touch') {
            touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (event.currentTarget === background) background.setPointerCapture(event.pointerId);
            if (touches.size === 2) {
                pinch = touchGeometry();
            } else if (touches.size > 2) {
                pinch = null;
            }
            return;
        }
        const secondClick = event.detail === 2 || (lastClick &&
            event.timeStamp - lastClick.time < 400 &&
            Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < 10);
        if (event.pointerType !== 'mouse' ||
            !(event.button === 1 || (event.button === 0 && secondClick))) return;
        event.preventDefault();
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
        map.classList.add('panning');
        background.classList.add('panning');
    }
    navigationTargets.forEach(target => target.addEventListener('pointerdown', onPointerDown));

    function onPointerMove(event) {
        if (touches.has(event.pointerId)) {
            touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (pinch && touches.size === 2) {
                const next = touchGeometry();
                panBy(next.x - pinch.x, next.y - pinch.y);
                if (pinch.distance > 0) zoomAt(next.x, next.y, next.distance / pinch.distance);
                pinch = next;
                suppressClick = true;
            }
        }
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (dx || dy) {
            drag.moved = true;
            panBy(dx, dy);
        }
        drag.x = event.clientX;
        drag.y = event.clientY;
    }

    function endPointer(event) {
        if (touches.has(event.pointerId)) {
            touches.delete(event.pointerId);
            pinch = null;
        }
        if (drag && drag.id === event.pointerId) {
            suppressClick = drag.moved;
            drag = null;
            map.classList.remove('panning');
            background.classList.remove('panning');
        }
    }
    navigationTargets.forEach(target => {
        target.addEventListener('pointermove', onPointerMove);
        target.addEventListener('pointerup', endPointer);
        target.addEventListener('pointercancel', endPointer);
        target.addEventListener('lostpointercapture', endPointer);
    });
    viewport.addEventListener('click', event => {
        if (!suppressClick) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressClick = false;
    }, true);
    function onClick(event) {
        if (event.detail > 0) lastClick = { time: event.timeStamp, x: event.clientX, y: event.clientY };
    }
    function onAuxClick(event) {
        if (event.button === 1) event.preventDefault();
    }
    navigationTargets.forEach(target => {
        target.addEventListener('click', onClick);
        target.addEventListener('auxclick', onAuxClick);
    });
})();
