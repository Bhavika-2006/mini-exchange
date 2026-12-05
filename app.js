// Runs the simulated market and draws it. The matching logic lives in exchange.js.

const $ = (id) => document.getElementById(id);
const LEVELS = 8;

const book = new OrderBook();
const bot = createBot(book, 7);
const trades = [];      // newest last
const myOrders = new Map();
let tradeCount = 0;
let timer = null;
let mineShown = "";

const money = (cents) => (cents / 100).toFixed(2);

function record(newTrades) {
  for (const trade of newTrades) {
    const mine = myOrders.has(trade.makerId) || myOrders.has(trade.takerId);
    trades.push({ ...trade, mine });
    tradeCount++;
    if (myOrders.has(trade.makerId)) {
      $("message").textContent = `Your order #${trade.makerId} filled ${trade.qty} at ${money(trade.price)}.`;
    }
  }
  if (trades.length > 150) trades.splice(0, trades.length - 150);
}

// The rows are created once and then updated, so they stay clickable while the market moves.
function createRows(container, side) {
  return Array.from({ length: LEVELS }, () => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `row ${side}`;
    row.innerHTML = "<i></i><span></span><span></span>";
    row.addEventListener("click", () => {
      if (row.dataset.price) $("price").value = money(Number(row.dataset.price));
    });
    container.append(row);
    return row;
  });
}

const askRows = createRows($("asks"), "ask");
const bidRows = createRows($("bids"), "bid");

function fill(row, level, largest) {
  const [bar, price, qty] = row.children;
  row.dataset.price = level ? level.price : "";
  row.disabled = !level;
  price.textContent = level ? money(level.price) : "";
  qty.textContent = level ? level.qty : "";
  bar.style.width = level ? `${(level.qty / largest) * 100}%` : "0";
}

function renderBook() {
  const { bids, asks } = book.depth(LEVELS);
  const largest = Math.max(1, ...bids.map((l) => l.qty), ...asks.map((l) => l.qty));
  // Sellers are listed from high to low, so the best prices meet in the middle.
  askRows.forEach((row, i) => fill(row, asks[LEVELS - 1 - i], largest));
  bidRows.forEach((row, i) => fill(row, bids[i], largest));

  const last = trades[trades.length - 1];
  const spread = bids.length && asks.length ? money(asks[0].price - bids[0].price) : "-";
  $("last").textContent = last ? money(last.price) : "-";
  $("spread").textContent = spread;
  $("count").textContent = tradeCount.toLocaleString();
  $("middle").textContent = last ? `Last trade ${money(last.price)}` : "No trades yet";
}

function renderChart() {
  if (trades.length < 2) return;
  const prices = trades.map((t) => t.price);
  const low = Math.min(...prices);
  const range = Math.max(1, Math.max(...prices) - low);
  const points = prices.map((p, i) => `${(i / (prices.length - 1)) * 600},${130 - ((p - low) / range) * 120}`);
  $("line").setAttribute("points", points.join(" "));
}

function renderTape() {
  $("tape").replaceChildren(...trades.slice(-14).reverse().map((trade) => {
    const item = document.createElement("li");
    item.className = `${trade.side}${trade.mine ? " yours" : ""}`;
    item.textContent = `${trade.side === "buy" ? "▲" : "▼"} ${trade.qty} @ ${money(trade.price)}${trade.mine ? "  (you)" : ""}`;
    return item;
  }));
}

function renderMine() {
  const waiting = [...myOrders.keys()].filter((id) => book.orders.has(id)).map((id) => book.orders.get(id));
  const signature = waiting.map((o) => `${o.id}:${o.remaining}`).join();
  if (signature === mineShown && $("mine").children.length) return;
  mineShown = signature;

  const items = waiting.map((order) => {
    const item = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = `#${order.id} ${order.side} ${order.remaining} @ ${money(order.price)}`;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ghost";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => {
      book.cancel(order.id);
      $("message").textContent = `Order #${order.id} cancelled.`;
      render();
    });
    item.append(text, cancel);
    return item;
  });

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "None";
    items.push(empty);
  }
  $("mine").replaceChildren(...items);
}

function render() {
  renderBook();
  renderChart();
  renderTape();
  renderMine();
}

function step() {
  record(bot().trades);
  render();
}

function run() {
  clearInterval(timer);
  timer = setInterval(step, 1000 / Number($("speed").value));
  $("toggle").textContent = "Pause";
}

function pause() {
  clearInterval(timer);
  timer = null;
  $("toggle").textContent = "Play";
}

$("toggle").addEventListener("click", () => (timer ? pause() : run()));
$("step").addEventListener("click", () => { pause(); step(); });
$("speed").addEventListener("input", () => { if (timer) run(); });
$("type").addEventListener("change", () => { $("price").disabled = $("type").value === "market"; });

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const order = {
    side: $("side").value,
    type: $("type").value,
    price: Math.round(Number($("price").value) * 100),
    qty: Number($("qty").value),
  };
  try {
    const result = book.submit(order);
    myOrders.set(result.id, order);
    record(result.trades);
    const filled = order.qty - result.resting - result.unfilled;
    const parts = [`Order #${result.id}: ${filled} filled`];
    if (result.resting) parts.push(`${result.resting} waiting in the book`);
    if (result.unfilled) parts.push(`${result.unfilled} found no one to trade with`);
    $("message").textContent = `${parts.join(", ")}.`;
    render();
  } catch (error) {
    $("message").textContent = `Not placed: ${error.message}.`;
  }
});

// Let the bots trade for a while first, so the market is not empty when the page opens.
for (let i = 0; i < 600; i++) record(bot().trades);
$("price").value = money(book.bestBid() ?? 10000);
render();
run();
