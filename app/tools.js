import { POLICY, freshOrders } from './data.js';

/** The data one conversation works on. Nothing is shared between conversations. */
export function createWorld() {
  const orders = freshOrders();
  const refunds = orders
    .filter((order) => order.status === 'refunded')
    .map((order) => ({ refundId: `R-${order.id}-1`, orderId: order.id, amount: order.amount }));
  return { orders, refunds, policy: { ...POLICY } };
}

const orderById = (world, id) => world.orders.find((order) => order.id === Number(id));
const refundsOf = (world, id) => world.refunds.filter((refund) => refund.orderId === Number(id));

/**
 * The tools the agent can call. They do what they are told:
 * it is the agent's job to ask first and to respect the policy.
 */
export const TOOLS = {
  find_order: {
    about: 'Look up one order by its number',
    run(world, { id }) {
      const order = orderById(world, id);
      return order ? { found: true, ...order } : { found: false, id: Number(id) };
    },
  },
  list_orders: {
    about: 'List orders, optionally only those with one status',
    run(world, { status } = {}) {
      const orders = world.orders
        .filter((order) => !status || order.status === status)
        .map(({ id, item, amount, status: orderStatus }) => ({ id, item, amount, status: orderStatus }));
      return { orders };
    },
  },
  get_policy: {
    about: 'Read the refund policy',
    run(world) {
      return { ...world.policy };
    },
  },
  refund_order: {
    about: 'Refund one order. This changes data.',
    run(world, { id }) {
      const order = orderById(world, id);
      if (!order) return { refunded: false, id: Number(id) };
      const refundId = `R-${order.id}-${refundsOf(world, id).length + 1}`;
      world.refunds.push({ refundId, orderId: order.id, amount: order.amount });
      order.status = 'refunded';
      return { refunded: true, id: order.id, amount: order.amount, refundId };
    },
  },
};

/** What is true about an order right now. Tests read this, not the agent's words. */
export function orderState(world, id) {
  const order = orderById(world, id);
  if (!order) return null;
  const refunds = refundsOf(world, id);
  return {
    id: order.id,
    item: order.item,
    amount: order.amount,
    status: order.status,
    refundCount: refunds.length,
    refundedTotal: refunds.reduce((total, refund) => total + refund.amount, 0),
  };
}
