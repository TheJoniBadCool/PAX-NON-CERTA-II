const PrivateChat = (() => {
    const $ = id => document.getElementById(id);
    const panel = $('private-chat');
    const input = $('private-chat-input');
    const messages = $('private-chat-messages');
    const error = $('private-chat-error');
    let active = null;
    let conversations = Array.from({ length: PLAYERS.length }, () => []);
    let unread = Array(PLAYERS.length).fill(false);
    let intercepted = [];
    let interceptUnread = false;
    let generation = 0;
    let sending = false;

    function renderButtons() {
        const state = gameState.multiplayer ? Multiplayer.getPrivateChatState() : null;
        for (let i = 0; i < PLAYERS.length; i++) {
            const button = $(`private-chat-p${i + 1}`);
            const visible = !!state && state.started && i !== state.myIndex &&
                !!state.roster[i] && !state.roster[i].bot;
            button.classList.toggle('hidden', !visible);
            button.classList.toggle('private-chat-unread', visible && unread[i]);
            const name = PLAYERS[i].name;
            button.setAttribute('aria-label', `Private chat with ${name}${unread[i] ? ', unread messages' : ''}`);
            button.title = unread[i] ? `Unread messages from ${name}` : `Private chat with ${name}`;
        }
        const inbox = $('intercept-inbox');
        inbox.classList.toggle('hidden', !state || !state.started || !intercepted.length);
        inbox.classList.toggle('private-chat-unread', interceptUnread);
        inbox.setAttribute('aria-label', `Open intercepted messages${interceptUnread ? ', unread messages' : ''}`);
        if (active === 'intercept') {
            $('private-chat-title').textContent = 'Intercepted messages';
        } else if (active !== null && state && state.roster[active]) {
            $('private-chat-title').textContent = `Private chat with ${PLAYERS[active].name}`;
        }
    }

    function renderMessages() {
        messages.replaceChildren();
        if (active === null) return;
        const entries = active === 'intercept' ? intercepted : conversations[active];
        entries.forEach(message => {
            const line = document.createElement('div');
            line.className = message.mine ? 'private-chat-message mine' : 'private-chat-message';
            const label = document.createElement('strong');
            label.textContent = active === 'intercept'
                ? `${PLAYERS[message.from].name} → ${PLAYERS[message.to].name}: `
                : message.mine ? 'You: ' : `${PLAYERS[active].name}: `;
            line.append(label, document.createTextNode(message.body));
            messages.append(line);
        });
        messages.scrollTop = messages.scrollHeight;
    }

    function open(index) {
        const state = Multiplayer.getPrivateChatState();
        if (!state.started || index === state.myIndex || !state.roster[index] || state.roster[index].bot) return;
        active = index;
        unread[index] = false;
        input.value = '';
        error.textContent = '';
        $('private-chat-form').classList.remove('hidden');
        panel.classList.remove('hidden');
        renderButtons();
        renderMessages();
        input.focus();
    }

    function close() {
        const previous = active;
        active = null;
        panel.classList.add('hidden');
        if (previous === 'intercept') $('intercept-inbox').focus();
        else if (previous !== null) $(`private-chat-p${previous + 1}`).focus();
    }

    function reset() {
        generation++;
        active = null;
        conversations = Array.from({ length: PLAYERS.length }, () => []);
        unread = Array(PLAYERS.length).fill(false);
        intercepted = [];
        interceptUnread = false;
        input.value = '';
        error.textContent = '';
        panel.classList.add('hidden');
        renderButtons();
    }

    function receive(index, body) {
        conversations[index].push({ mine: false, body });
        if (active === index && !panel.classList.contains('hidden')) renderMessages();
        else unread[index] = true;
        renderButtons();
    }

    function receiveIntercept(from, to, body) {
        intercepted.push({ from, to, body });
        if (active === 'intercept' && !panel.classList.contains('hidden')) renderMessages();
        else interceptUnread = true;
        renderButtons();
    }

    $('intercept-inbox').addEventListener('click', () => {
        if (!intercepted.length) return;
        active = 'intercept';
        interceptUnread = false;
        error.textContent = '';
        $('private-chat-form').classList.add('hidden');
        panel.classList.remove('hidden');
        renderButtons();
        renderMessages();
    });
    for (let i = 0; i < PLAYERS.length; i++) {
        $(`private-chat-p${i + 1}`).addEventListener('click', () => open(i));
    }
    $('private-chat-close').addEventListener('click', close);
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    $('private-chat-form').addEventListener('submit', async event => {
        event.preventDefault();
        const body = input.value.trim();
        if (active === null || !body || sending) return;
        const target = active;
        const currentGeneration = generation;
        sending = true;
        $('private-chat-send').disabled = true;
        error.textContent = '';
        try {
            await Multiplayer.sendPrivateMessage(target, body);
            if (generation !== currentGeneration) return;
            conversations[target].push({ mine: true, body });
            if (active === target) {
                if (input.value.trim() === body) input.value = '';
                renderMessages();
            }
        } catch (reason) {
            if (generation === currentGeneration && active === target) {
                error.textContent = `Message not sent: ${reason.message}`;
            } else {
                toast(`Private message not sent: ${reason.message}`);
            }
        } finally {
            sending = false;
            $('private-chat-send').disabled = false;
        }
    });

    return { renderButtons, receive, receiveIntercept, reset };
})();
