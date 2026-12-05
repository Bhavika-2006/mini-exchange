# 📈 Mini Exchange

A pretend stock-style market that runs entirely in your browser. Bots trade with play money, and you can place your own orders.

**[▶ Live demo](https://bhavika-2006.github.io/mini-exchange/)**

## How matching works

| Rule | Meaning |
|---|---|
| Price priority | The best price trades first |
| Time priority | At the same price, the order that waited longest trades first |
| Limit order | Trades at your price or better; the rest waits in the book |
| Market order | Trades right away; anything left over is dropped |

## Features
- Live order book with depth bars
- Price chart and list of latest trades
- Place and cancel your own orders
- Pause, step through one action at a time, or speed up

## Built with
HTML, CSS and JavaScript with no libraries. There is no server and no real money.

## How the code is organized
- `exchange.js`: the order book, matching engine and trading bot
- `app.js`: drawing and controls
- `test.js`: automated tests

## Run it
Download the files and open `index.html` in a browser.

To run the tests (requires Node.js):

```bash
node --test
```

The tests include 20,000 random bot actions, and a comparison against a slower, simpler matcher over 3,000 orders.

## Credits
Built with help from an AI assistant (Claude).
