// A limit order book with price-time priority. Nothing here touches the page, so it can be tested in Node.js.
// Prices are whole numbers of cents, which avoids rounding errors with decimals.

class OrderBook {
  constructor() {
    this.bids = []; // buy price levels, highest price first
    this.asks = []; // sell price levels, lowest price first
    this.orders = new Map(); // orders still waiting in the book, by id
    this.nextId = 1;
  }

  bestBid() { return this.bids.length ? this.bids[0].price : null; }
  bestAsk() { return this.asks.length ? this.asks[0].price : null; }

  // Adds an order, trades it against the other side where possible, and reports what happened.
  submit({ side, type = "limit", price, qty }) {
    if (side !== "buy" && side !== "sell") throw new Error("side must be buy or sell");
    if (type !== "limit" && type !== "market") throw new Error("type must be limit or market");
    if (!Number.isInteger(qty) || qty <= 0) throw new Error("quantity must be a positive whole number");
    if (type === "limit" && (!Number.isInteger(price) || price <= 0)) {
      throw new Error("price must be a positive number of cents");
    }

    const order = { id: this.nextId++, side, type, price: type === "limit" ? price : null, qty, remaining: qty };
    const opposite = side === "buy" ? this.asks : this.bids;
    const trades = [];

    while (order.remaining > 0 && opposite.length > 0 && this.crosses(order, opposite[0].price)) {
      const level = opposite[0];
      const maker = level.queue[0]; // the order that has waited longest at the best price
      const size = Math.min(order.remaining, maker.remaining);

      order.remaining -= size;
      maker.remaining -= size;
      trades.push({ price: level.price, qty: size, makerId: maker.id, takerId: order.id, side });

      if (maker.remaining === 0) {
        level.queue.shift();
        this.orders.delete(maker.id);
        if (level.queue.length === 0) opposite.shift();
      }
    }

    // What is left of a limit order waits in the book. What is left of a market order is dropped.
    const resting = type === "limit" ? order.remaining : 0;
    if (resting > 0) this.rest(order);

    return { id: order.id, trades, resting, unfilled: type === "market" ? order.remaining : 0 };
  }

  crosses(order, price) {
    if (order.type === "market") return true;
    return order.side === "buy" ? price <= order.price : price >= order.price;
  }

  rest(order) {
    const levels = order.side === "buy" ? this.bids : this.asks;
    const index = this.findLevel(levels, order.side, order.price);
    if (!levels[index] || levels[index].price !== order.price) {
      levels.splice(index, 0, { price: order.price, queue: [] });
    }
    levels[index].queue.push(order);
    this.orders.set(order.id, order);
  }

  // Binary search: the position of `price`, or where it belongs.
  findLevel(levels, side, price) {
    let low = 0;
    let high = levels.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const better = side === "buy" ? levels[middle].price > price : levels[middle].price < price;
      if (better) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  cancel(id) {
    const order = this.orders.get(id);
    if (!order) return false;
    const levels = order.side === "buy" ? this.bids : this.asks;
    const index = this.findLevel(levels, order.side, order.price);
    const queue = levels[index].queue;
    queue.splice(queue.indexOf(order), 1);
    if (queue.length === 0) levels.splice(index, 1);
    this.orders.delete(id);
    return true;
  }

  // Total quantity waiting at each of the best `count` prices on both sides.
  depth(count = 8) {
    const summarize = (levels) => levels.slice(0, count).map((level) => ({
      price: level.price,
      qty: level.queue.reduce((sum, order) => sum + order.remaining, 0),
    }));
    return { bids: summarize(this.bids), asks: summarize(this.asks) };
  }
}

// A repeatable random number generator (mulberry32).
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A simple trading bot that keeps the simulated market busy.
function createBot(book, seed = 1, startPrice = 10000) {
  const next = random(seed);
  const between = (low, high) => low + Math.floor(next() * (high - low + 1));
  const mine = [];
  let reference = startPrice;

  return function act() {
    const roll = next();
    const side = next() < 0.5 ? "buy" : "sell";
    reference = Math.max(500, reference + between(-6, 6));

    // Cancel more often once many orders are waiting, so the book does not grow forever.
    if (roll < (mine.length > 120 ? 0.45 : 0.15) && mine.length > 0) {
      const [id] = mine.splice(between(0, mine.length - 1), 1);
      return { action: "cancel", id, cancelled: book.cancel(id), trades: [] };
    }

    const order = roll > 0.85
      ? { side, type: "market", qty: between(1, 30) }
      : { side, type: "limit", price: reference + (side === "buy" ? -1 : 1) * between(-8, 60), qty: between(1, 40) };
    const result = book.submit(order);
    if (result.resting > 0) mine.push(result.id);
    return { action: "submit", order, ...result };
  };
}

if (typeof module !== "undefined") {
  module.exports = { OrderBook, createBot, random };
}
