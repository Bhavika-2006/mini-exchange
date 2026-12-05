const test = require("node:test");
const assert = require("node:assert");
const { OrderBook, createBot, random } = require("./exchange.js");

const limit = (side, price, qty) => ({ side, type: "limit", price, qty });
const market = (side, qty) => ({ side, type: "market", qty });

test("orders that do not meet wait in the book", () => {
  const book = new OrderBook();
  book.submit(limit("buy", 99, 5));
  book.submit(limit("sell", 101, 5));
  assert.strictEqual(book.bestBid(), 99);
  assert.strictEqual(book.bestAsk(), 101);
});

test("a buyer gets the cheapest seller first, at the seller's price", () => {
  const book = new OrderBook();
  book.submit(limit("sell", 103, 5));
  book.submit(limit("sell", 101, 5));
  const { trades } = book.submit(limit("buy", 105, 5));
  assert.deepStrictEqual(trades.map((t) => t.price), [101]);
});

test("at the same price, the order that arrived first is filled first", () => {
  const book = new OrderBook();
  const first = book.submit(limit("sell", 100, 3));
  const second = book.submit(limit("sell", 100, 3));
  const { trades } = book.submit(limit("buy", 100, 4));
  assert.deepStrictEqual(trades.map((t) => [t.makerId, t.qty]), [[first.id, 3], [second.id, 1]]);
  assert.deepStrictEqual(book.depth().asks, [{ price: 100, qty: 2 }]);
});

test("the unfilled part of a limit order stays in the book", () => {
  const book = new OrderBook();
  book.submit(limit("sell", 100, 2));
  const result = book.submit(limit("buy", 100, 10));
  assert.strictEqual(result.resting, 8);
  assert.strictEqual(book.bestBid(), 100);
  assert.strictEqual(book.bestAsk(), null);
});

test("a market order walks through prices and never rests", () => {
  const book = new OrderBook();
  book.submit(limit("buy", 100, 2));
  book.submit(limit("buy", 98, 2));
  const result = book.submit(market("sell", 7));
  assert.deepStrictEqual(result.trades.map((t) => t.price), [100, 98]);
  assert.strictEqual(result.unfilled, 3);
  assert.strictEqual(book.bestAsk(), null);
});

test("a cancelled order can no longer trade", () => {
  const book = new OrderBook();
  const { id } = book.submit(limit("sell", 100, 5));
  assert.strictEqual(book.cancel(id), true);
  assert.strictEqual(book.cancel(id), false);
  assert.strictEqual(book.submit(market("buy", 1)).trades.length, 0);
});

test("bad orders are rejected", () => {
  const book = new OrderBook();
  assert.throws(() => book.submit(limit("buy", 100, 0)));
  assert.throws(() => book.submit(limit("buy", 100.5, 1)));
  assert.throws(() => book.submit(limit("hold", 100, 1)));
});

test("20,000 bot actions never leave buyers and sellers overlapping or lose quantity", () => {
  const book = new OrderBook();
  const act = createBot(book, 42);
  let submitted = 0;
  let traded = 0;
  let dropped = 0;
  let cancelled = 0;
  const open = new Map();

  for (let i = 0; i < 20000; i++) {
    const before = new Map([...book.orders].map(([id, o]) => [id, o.remaining]));
    const event = act();
    if (event.action === "cancel") {
      if (event.cancelled) cancelled += before.get(event.id);
    } else {
      submitted += event.order.qty;
      traded += event.trades.reduce((sum, t) => sum + t.qty, 0);
      dropped += event.unfilled;
    }
    if (book.bids.length && book.asks.length) assert.ok(book.bestBid() < book.bestAsk(), `crossed at step ${i}`);
  }

  for (const order of book.orders.values()) open.set(order.id, order.remaining);
  const waiting = [...open.values()].reduce((a, b) => a + b, 0);
  assert.ok(traded > 0);
  assert.strictEqual(submitted, 2 * traded + waiting + dropped + cancelled);
});

test("trades match a slow but simple reference matcher", () => {
  const book = new OrderBook();
  const waiting = []; // the reference keeps one plain list in arrival order
  const next = random(5);
  let id = 0;

  for (let i = 0; i < 3000; i++) {
    const side = next() < 0.5 ? "buy" : "sell";
    const isMarket = next() < 0.15;
    const price = 90 + Math.floor(next() * 21);
    let left = 1 + Math.floor(next() * 20);
    const order = isMarket ? market(side, left) : limit(side, price, left);
    const actual = book.submit(order).trades.map((t) => [t.makerId, t.price, t.qty]);
    id++;

    const expected = [];
    while (left > 0) {
      const candidates = waiting.filter((o) => o.side !== side && (isMarket || (side === "buy" ? o.price <= price : o.price >= price)));
      if (candidates.length === 0) break;
      candidates.sort((a, b) => (side === "buy" ? a.price - b.price : b.price - a.price) || a.id - b.id);
      const maker = candidates[0];
      const size = Math.min(left, maker.qty);
      expected.push([maker.id, maker.price, size]);
      left -= size;
      maker.qty -= size;
      if (maker.qty === 0) waiting.splice(waiting.indexOf(maker), 1);
    }
    if (left > 0 && !isMarket) waiting.push({ id, side, price, qty: left });

    assert.deepStrictEqual(actual, expected, `order ${i}`);
  }
});
