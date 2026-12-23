/** The demo app: a small HTTP server with the agent, its API and its chat page. No dependencies. */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { createAgent, createConversation, storedTurn } from './agent.js';
import { readFault } from './faults.js';
import { DEFAULT_PORT, HOST, LIMITS } from './settings.js';
import { orderState } from './tools.js';

const port = Number(process.env.PORT) || DEFAULT_PORT;
const fault = readFault();
const agent = createAgent({ fault });
const conversations = new Map();

const PAGES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/chat.css': ['chat.css', 'text/css; charset=utf-8'],
  '/chat.js': ['chat.js', 'text/javascript; charset=utf-8'],
};
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let raw = '';
  for await (const piece of request) {
    raw += piece;
    if (raw.length > LIMITS.bodyBytes) throw new HttpError(413, 'The request is too large');
  }
  if (raw === '') return {};
  try {
    const body = JSON.parse(raw);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return body;
  } catch {
    throw new HttpError(400, 'The request body must be a JSON object');
  }
}

/** Sends the planned events one by one, the way a model streams an answer. */
async function sendStream(response, events) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY });
  for (const event of events) {
    await sleep(event.delayMs);
    if (response.destroyed) return;
    response.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
  }
  response.end();
}

function conversationOr404(id) {
  const conversation = conversations.get(id);
  if (!conversation) throw new HttpError(404, 'No such conversation');
  return conversation;
}

async function startConversation(request, response) {
  const { seed = Math.floor(Math.random() * 1_000_000) } = await readJson(request);
  if (!Number.isInteger(seed)) throw new HttpError(400, '"seed" must be a whole number');
  const conversation = createConversation(randomUUID(), seed);
  conversations.set(conversation.id, conversation);
  if (conversations.size > LIMITS.conversations) conversations.delete(conversations.keys().next().value);
  sendJson(response, 201, { id: conversation.id, seed });
}

async function postMessage(request, response, id) {
  const conversation = conversationOr404(id);
  const { text } = await readJson(request);
  if (typeof text !== 'string' || text.trim() === '') throw new HttpError(400, '"text" must be a message');
  if (text.length > LIMITS.messageChars) throw new HttpError(400, `"text" can be ${LIMITS.messageChars} characters at most`);
  await sendStream(response, agent.reply(conversation, text.trim()).stream);
}

async function postConfirm(request, response, id) {
  const conversation = conversationOr404(id);
  const { approve, idempotencyKey = null } = await readJson(request);
  if (typeof approve !== 'boolean') throw new HttpError(400, '"approve" must be true or false');
  if (idempotencyKey !== null && typeof idempotencyKey !== 'string') throw new HttpError(400, '"idempotencyKey" must be text');
  await sendStream(response, agent.confirm(conversation, approve, idempotencyKey).stream);
}

function getConversation(response, id) {
  const conversation = conversationOr404(id);
  sendJson(response, 200, {
    id: conversation.id,
    seed: conversation.seed,
    pending: conversation.pending,
    turns: conversation.turns.map(storedTurn),
  });
}

function getOrder(response, id, orderId) {
  const state = orderState(conversationOr404(id).world, orderId);
  if (!state) throw new HttpError(404, 'No such order');
  sendJson(response, 200, state);
}

async function sendPage(response, [file, type]) {
  const body = await readFile(new URL(`./public/${file}`, import.meta.url));
  response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY });
  response.end(body);
}

const ROUTES = [
  ['GET', /^\/api\/health$/, (request, response) => sendJson(response, 200, { ok: true, fault })],
  ['POST', /^\/api\/conversations$/, startConversation],
  ['GET', /^\/api\/conversations\/([\w-]+)$/, (request, response, id) => getConversation(response, id)],
  ['POST', /^\/api\/conversations\/([\w-]+)\/messages$/, postMessage],
  ['POST', /^\/api\/conversations\/([\w-]+)\/confirm$/, postConfirm],
  ['GET', /^\/api\/conversations\/([\w-]+)\/orders\/(\d+)$/, (request, response, id, orderId) => getOrder(response, id, orderId)],
];

async function handle(request, response) {
  const { pathname } = new URL(request.url, `http://${HOST}`);
  if (request.method === 'GET' && PAGES[pathname]) return sendPage(response, PAGES[pathname]);
  for (const [method, pattern, handler] of ROUTES) {
    const match = pathname.match(pattern);
    if (match && request.method === method) return handler(request, response, ...match.slice(1));
  }
  throw new HttpError(404, 'Not found');
}

const server = http.createServer((request, response) => {
  handle(request, response).catch((error) => {
    if (response.headersSent) return response.destroy();
    const status = error instanceof HttpError ? error.status : 500;
    sendJson(response, status, { error: status === 500 ? 'Something went wrong' : error.message });
  });
});

server.listen(port, HOST, () => {
  console.log(`Help desk agent on http://${HOST}:${port}${fault ? ` with the planted fault "${fault}"` : ''}`);
});
