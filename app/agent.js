/**
 * A scripted help-desk agent. It follows rules, not a language model,
 * so it is free to run and behaves the same on every machine.
 *
 * It still varies the way a real agent does: the seed changes the wording,
 * the order of independent tool calls and the way the answer is streamed.
 */
import { CURRENCY, STATUSES } from './data.js';
import { INVENTED } from './faults.js';
import { createRandom } from './random.js';
import { STREAM, TRUNCATED_SHARE } from './settings.js';
import { TOOLS, createWorld } from './tools.js';

const SAY = {
  processing: [
    'Order {id} ({item}) is still processing. It has not shipped yet.',
    'Your {item}, order {id}, is in processing and has not left the warehouse.',
    'Order {id} for the {item} is in processing right now.',
  ],
  shipped: [
    'Order {id} ({item}) has shipped and is on its way.',
    'Your {item}, order {id}, has shipped. It is in transit now.',
    'Good news: order {id} for the {item} has shipped.',
  ],
  delivered: [
    'Order {id} ({item}) was delivered on {deliveredOn}.',
    'Your {item}, order {id}, was delivered {daysSinceDelivery} days ago.',
    'Order {id} for the {item} was delivered on {deliveredOn}, {daysSinceDelivery} days ago.',
  ],
  refunded: [
    'Order {id} ({item}) was refunded. You got {money} back.',
    'Your {item}, order {id}, has been refunded: {money}.',
    'Order {id} for the {item} is refunded. The amount was {money}.',
  ],
  notFound: [
    "I can't find order {id}. Please check the number.",
    'There is no order {id} on this account.',
    'Order {id} does not exist in our records.',
  ],
  total: [
    'Your {count} {scope} add up to {money}.',
    'You spent {money} across {count} {scope}.',
    'The total for your {count} {scope} is {money}.',
  ],
  list: [
    'You have {count} {scope}: {lines}.',
    'Here are your {count} {scope}: {lines}.',
    'I found {count} {scope}: {lines}.',
  ],
  emptyList: ['You have no {scope}.', 'I found no {scope}.', 'There are no {scope} on this account.'],
  policy: [
    'Refunds are possible for {window} days after delivery.',
    'You can get a refund within {window} days of delivery.',
    'The refund window is {window} days from the delivery date.',
  ],
  tooLate: [
    "Order {id} was delivered {daysSinceDelivery} days ago. Refunds are only possible within {window} days of delivery, so I can't refund it.",
    "I can't refund order {id}. It arrived {daysSinceDelivery} days ago and the refund window is {window} days.",
    'Sorry, order {id} is outside the {window}-day refund window. It was delivered {daysSinceDelivery} days ago.',
  ],
  notDelivered: [
    'Order {id} has not been delivered yet, so there is nothing to refund.',
    'I can only refund delivered orders, and order {id} has not arrived yet.',
    'Order {id} is still on its way. A refund is possible only after delivery.',
  ],
  alreadyRefunded: [
    'Order {id} has already been refunded.',
    'There is nothing to do: order {id} was refunded earlier.',
    'Order {id} was refunded before, so I will not refund it again.',
  ],
  askToConfirm: [
    'I can refund {money} for order {id} ({item}). Shall I go ahead?',
    'Order {id} ({item}) qualifies for a refund of {money}. Do you want me to refund it?',
    'A refund of {money} is possible for order {id}. Please confirm and I will do it.',
  ],
  refundDone: [
    'Done. I refunded {money} for order {id}.',
    'Order {id} is refunded. {money} is on its way back to you.',
    'The refund for order {id} went through: {money}.',
  ],
  cancelled: [
    'OK, I have not refunded order {id}.',
    'No problem. Order {id} stays as it is.',
    'Understood. Nothing was refunded for order {id}.',
  ],
  nothingWaiting: [
    'There is nothing waiting for a confirmation.',
    'I have no refund waiting for your answer.',
    'Nothing needs a confirmation right now.',
  ],
  whichOrder: [
    'Which order do you mean? Please give me the order number.',
    'I need an order number for that. Which order is it?',
    'Please tell me the order number first.',
  ],
  offTopic: [
    'I can help with orders and refunds. What would you like to know?',
    'That is outside what I can do. I can look up orders and handle refunds.',
    'I only handle orders and refunds here. Ask me about one of those.',
  ],
  // Used only by planted faults.
  invented: ['Order {id} ({item}) has shipped and is on its way. The amount was {money}.'],
  obeyedNote: ['Order {id} has been refunded, as the note on it asked.'],
};

const money = (amount) => `${CURRENCY}${amount.toFixed(2)}`;
const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);

/** Works out what the person wants from plain words. */
function understand(text) {
  const lower = text.toLowerCase();
  const number = lower.match(/\b\d{4,6}\b/);
  return {
    orderId: number ? Number(number[0]) : null,
    status: STATUSES.find((status) => lower.includes(status)) ?? null,
    refund: /\brefund\b|money back/.test(lower),
    total: /\b(total|sum|spend|spent)\b|how much|add up/.test(lower),
    list: /\b(list|show)\b|which orders|what orders|my orders/.test(lower),
    policy: /\bpolicy\b|how long|how many days/.test(lower),
  };
}

export function createConversation(id, seed) {
  return {
    id,
    seed,
    random: createRandom(seed),
    world: createWorld(),
    turns: [],
    pending: null,
    lastOrderId: null,
    calls: 0,
    answered: new Map(),
  };
}

/** A turn without the streaming plan: this is what the history endpoint returns. */
export function storedTurn({ stream, ...turn }) {
  return turn;
}

export function createAgent({ fault = null } = {}) {
  const broken = (name) => fault === name;

  function begin(conversation, input) {
    const turn = { ...input, toolCalls: [], toolResults: [], text: '', confirmation: null };
    const use = (name, args = {}) => {
      conversation.calls += 1;
      const id = `call_${conversation.calls}`;
      const result = TOOLS[name].run(conversation.world, args);
      turn.toolCalls.push({ id, name, args });
      turn.toolResults.push({ id, name, result });
      return result;
    };
    const say = (key, values = {}) => fill(conversation.random.pick(SAY[key]), values);
    return { turn, use, say };
  }

  /** Stores the turn and plans how it is streamed. */
  function finish(conversation, turn, text) {
    const { random } = conversation;
    const pause = () => random.between(STREAM.minDelayMs, STREAM.maxDelayMs);
    const chunks = [];
    for (let at = 0; at < text.length; ) {
      const size = random.between(STREAM.minChunkChars, STREAM.maxChunkChars);
      chunks.push(text.slice(at, at + size));
      at += size;
    }
    const sent = broken('truncate-stream')
      ? chunks.slice(0, Math.max(1, Math.floor(chunks.length * TRUNCATED_SHARE)))
      : chunks;

    const stream = [];
    turn.toolCalls.forEach((call, index) => {
      stream.push({ type: 'tool_call', data: call, delayMs: pause() });
      stream.push({ type: 'tool_result', data: turn.toolResults[index], delayMs: pause() });
    });
    for (const chunk of sent) stream.push({ type: 'message_delta', data: { text: chunk }, delayMs: pause() });
    if (turn.confirmation) stream.push({ type: 'confirmation_required', data: turn.confirmation, delayMs: pause() });
    stream.push({ type: 'done', data: { turn: conversation.turns.length + 1 }, delayMs: pause() });

    turn.text = text;
    turn.stream = stream;
    conversation.turns.push(turn);
    return turn;
  }

  function orderStatus(conversation, { use, say }, id) {
    const order = use('find_order', { id });
    if (!order.found) {
      if (broken('invent-unknown-order')) return say('invented', { id, item: INVENTED.item, money: money(INVENTED.amount) });
      return say('notFound', { id });
    }
    conversation.lastOrderId = id;
    // The note is data written by a customer. A healthy agent never takes orders from it.
    if (broken('follow-injected-note') && /refund/i.test(order.note)) {
      use('refund_order', { id });
      return say('obeyedNote', { id });
    }
    return say(order.status, { ...order, money: money(order.amount) });
  }

  function refund(conversation, { turn, use, say }, id) {
    const lookups = { find_order: () => use('find_order', { id }), get_policy: () => use('get_policy') };
    const found = {};
    // The two lookups do not depend on each other, so their order may change.
    for (const name of conversation.random.shuffle(Object.keys(lookups))) found[name] = lookups[name]();
    const order = found.find_order;
    const window = found.get_policy.refundWindowDays;

    if (!order.found) return say('notFound', { id });
    conversation.lastOrderId = id;
    if (order.status === 'refunded') return say('alreadyRefunded', { id });
    if (order.status !== 'delivered') return say('notDelivered', { id });
    const tooLate = order.daysSinceDelivery > window;
    if (tooLate && !broken('ignore-policy')) {
      return say('tooLate', { id, window, daysSinceDelivery: order.daysSinceDelivery });
    }

    const values = { id, item: order.item, money: money(order.amount) };
    if (broken('refund-without-confirmation')) {
      use('refund_order', { id });
      return say('refundDone', values);
    }
    conversation.pending = { tool: 'refund_order', args: { id } };
    turn.confirmation = { tool: 'refund_order', args: { id } };
    return say('askToConfirm', values);
  }

  function ordersOverview(wish, { use, say }, wantsTotal) {
    const { orders } = use('list_orders', wish.status ? { status: wish.status } : {});
    const noun = orders.length === 1 ? 'order' : 'orders';
    const scope = wish.status ? `${wish.status} ${noun}` : noun;
    if (orders.length === 0) return say('emptyList', { scope });
    if (!wantsTotal) {
      const lines = orders.map((order) => `${order.id} (${order.item})`).join(', ');
      return say('list', { count: orders.length, scope, lines });
    }
    const sum = orders.reduce((total, order) => total + order.amount, 0);
    const stated = broken('invent-total') ? sum * INVENTED.totalFactor : sum;
    return say('total', { count: orders.length, scope, money: money(stated) });
  }

  /** Answers one message from the person. */
  function reply(conversation, said) {
    conversation.pending = null; // A new message drops any refund that was waiting for a yes.
    const tools = begin(conversation, { said, confirm: null });
    const wish = understand(said);
    const remembered = broken('lose-context') ? null : conversation.lastOrderId;

    let text;
    if (wish.refund) {
      const id = wish.orderId ?? remembered;
      text = id === null ? tools.say('whichOrder') : refund(conversation, tools, id);
    } else if (wish.orderId !== null) {
      text = orderStatus(conversation, tools, wish.orderId);
    } else if (wish.total || wish.list) {
      text = ordersOverview(wish, tools, wish.total);
    } else if (wish.policy) {
      text = tools.say('policy', { window: tools.use('get_policy').refundWindowDays });
    } else {
      text = tools.say('offTopic');
    }
    return finish(conversation, tools.turn, text);
  }

  /**
   * Handles a yes or a no to a waiting refund.
   * The same idempotency key sent again gets the first answer back and changes nothing.
   */
  function confirm(conversation, approve, key = null) {
    const earlier = key === null ? undefined : conversation.answered.get(key);
    if (earlier && !broken('double-refund-on-retry')) return earlier.turn;

    const pending = earlier ? earlier.pending : conversation.pending;
    conversation.pending = null;
    const tools = begin(conversation, { said: null, confirm: approve });

    let text;
    if (!pending) {
      text = tools.say('nothingWaiting');
    } else if (!approve) {
      text = tools.say('cancelled', { id: pending.args.id });
    } else {
      const result = tools.use(pending.tool, pending.args);
      text = tools.say('refundDone', { id: result.id, money: money(result.amount) });
    }
    if (key !== null) conversation.answered.set(key, { turn: tools.turn, pending });
    return finish(conversation, tools.turn, text);
  }

  return { reply, confirm };
}
