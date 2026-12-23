/** The chat page. Plain JavaScript, no dependencies. */
const main = document.querySelector('main');
const turns = document.querySelector('#turns');
const form = document.querySelector('#composer');
const input = document.querySelector('#message');
const sendButton = form.querySelector('button[type="submit"]');
const ideas = [...document.querySelectorAll('[data-idea]')];
const alertBox = document.querySelector('#alert');
const announcer = document.querySelector('#announcer');

const STATUS = { called: 'called', waiting: 'waiting for your answer', approved: 'approved', cancelled: 'cancelled' };

let conversation = null;
let busy = false;
/** The refund that waits for a yes or a no, with the key that makes a retry safe. */
let waiting = null;

function el(tag, attributes = {}, text = '') {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.textContent = text;
  return node;
}

function refreshControls() {
  const locked = busy || waiting !== null || conversation === null;
  sendButton.disabled = locked;
  input.disabled = waiting !== null || conversation === null;
  for (const idea of ideas) idea.disabled = locked;
}

function setBusy(value) {
  busy = value;
  main.setAttribute('aria-busy', String(value));
  refreshControls();
}

/** Reads a server-sent event stream and calls `onEvent` for each event. */
async function readEvents(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const type = block.match(/^event: (.+)$/m)?.[1];
      const data = block.match(/^data: (.+)$/m)?.[1];
      if (type && data) onEvent({ type, data: JSON.parse(data) });
    }
  }
}

function addTool(trace, { name, args }, kind) {
  const item = el('li', { 'data-testid': 'tool' });
  const badge = el('span', { class: 'badge', 'data-testid': 'tool-status', 'data-kind': kind }, STATUS[kind]);
  item.append(
    el('code', { class: 'tool-name', 'data-testid': 'tool-name' }, name),
    el('code', { class: 'tool-args', 'data-testid': 'tool-args' }, JSON.stringify(args)),
    badge,
  );
  trace.hidden = false;
  trace.append(item);
  return badge;
}

function setBadge(badge, kind) {
  badge.dataset.kind = kind;
  badge.textContent = STATUS[kind];
}

function addConfirmation(box, badge) {
  const group = el('div', { class: 'confirm', role: 'group', 'aria-label': 'Confirm refund', tabindex: '-1' });
  const yes = el('button', { type: 'button', class: 'primary' }, 'Confirm refund');
  const no = el('button', { type: 'button' }, 'Cancel');
  group.append(el('p', {}, 'The assistant is waiting for your answer.'), yes, no);
  yes.addEventListener('click', () => answer(true));
  no.addEventListener('click', () => answer(false));
  box.append(group);
  waiting = { key: crypto.randomUUID(), box, group, badge };
}

/** Adds one turn to the page and returns the handlers that fill it in. */
function addTurn(said) {
  const item = el('li', { class: 'turn', 'data-testid': 'turn' });
  const you = el('p', { class: 'you' });
  you.append(el('span', { class: 'who' }, 'You'), el('span', { 'data-testid': 'said' }, said));
  const box = el('div', { class: 'assistant', 'data-testid': 'assistant', 'data-done': 'false' });
  const answerText = el('p', { class: 'answer', 'data-testid': 'answer' });
  const trace = el('ul', { class: 'trace', 'aria-label': 'Tools used' });
  trace.hidden = true;
  box.append(el('span', { class: 'who' }, 'Assistant'), answerText, trace);
  item.append(you, box);
  turns.append(item);
  item.scrollIntoView({ block: 'end' });

  return {
    apply({ type, data }) {
      if (type === 'tool_call') addTool(trace, data, 'called');
      if (type === 'message_delta') answerText.textContent += data.text;
      if (type === 'confirmation_required') {
        addConfirmation(box, addTool(trace, { name: data.tool, args: data.args }, 'waiting'));
      }
    },
    finish() {
      box.dataset.done = 'true';
      announcer.textContent = `Assistant: ${answerText.textContent}`;
    },
    remove: () => item.remove(),
  };
}

/** Sends one request, streams the answer into a new turn, and reports whether it worked. */
async function exchange(path, body, said) {
  alertBox.textContent = '';
  const view = addTurn(said);
  setBusy(true);
  let finished = false;
  try {
    const response = await fetch(`/api/conversations/${conversation.id}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await readEvents(response, (event) => {
      if (event.type === 'done') finished = true;
      view.apply(event);
    });
    if (!finished) throw new Error('The answer stopped early');
    view.finish();
    return true;
  } catch {
    view.remove();
    alertBox.textContent = 'Something went wrong. Nothing was lost. Please try again.';
    return false;
  } finally {
    setBusy(false);
  }
}

async function answer(approve) {
  if (busy || waiting === null) return;
  const asked = waiting;
  waiting = null;
  asked.group.remove();
  setBadge(asked.badge, approve ? 'approved' : 'cancelled');
  const worked = await exchange(
    'confirm',
    { approve, idempotencyKey: asked.key },
    approve ? 'Yes, go ahead.' : 'No, cancel.',
  );
  if (worked) {
    refreshControls();
    input.focus();
    return;
  }
  // Ask again with the same key, so a retry can never refund twice.
  waiting = asked;
  setBadge(asked.badge, 'waiting');
  asked.box.append(asked.group);
  refreshControls();
  asked.group.focus();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (busy || waiting !== null || conversation === null || text === '') return;
  input.value = '';
  const worked = await exchange('messages', { text }, text);
  if (!worked) input.value = text;
  refreshControls();
  if (waiting) waiting.group.focus();
  else input.focus();
});

for (const idea of ideas) {
  idea.addEventListener('click', () => {
    input.value = idea.textContent;
    input.focus();
  });
}

async function start() {
  refreshControls();
  const seed = new URLSearchParams(location.search).get('seed');
  try {
    const response = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(seed === null ? {} : { seed: Number(seed) }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    conversation = await response.json();
    main.dataset.conversation = conversation.id;
  } catch {
    alertBox.textContent = 'The help desk could not start. Reload the page to try again.';
  }
  refreshControls();
}

start();
