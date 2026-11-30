# Mathippu-AI (மதிப்பு = Value AI)

Global Equity Market Valuation Radar & Research Index.

> **Mathippu** (மதிப்பு) is the Tamil word for **Value / Valuation**.

## Features
- **Global Valuation Heatmap & Matrix**: Multi-factor scoring across 32+ global economies.
- **Real-Time Data Sync & Timestamp Protocols**: Ingests Yale Shiller CAPE data, IMF Macro indicators, Yahoo Finance live closing feeds, and AI quantitative models.
- **Historical Month-Wise & Year-Wise Valuation Trends**: Detailed stacked distribution charts (Undervalued, Fairly Valued, Overvalued, Bubble) and benchmark index trajectories.
- **Interactive Multi-Factor Sliders**: Customize weights for CAPE, Trailing P/E, Forward P/E, P/B, Buffett Indicator, and Dividend Yield.
- **AI Quantitative Research**: Deep investment theses, scenario shock impacts, and return forecasts for each market.
- **Stock Search & Technical Signals**: Search common stocks, track up to five tickers, and view BUY / SELL / HOLD indicators calculated from 15-minute EMA (9/21) and RSI (14) data. Signals refresh every 15 minutes during exchange-reported market hours while the page is open.

### Stock signal setup
The Stock screener on the Investment Analysis page supports either the server-side market-data proxy or a personal [Twelve Data API key](https://twelvedata.com/pricing). A personal key is optional, kept in browser memory only, and sent directly to Twelve Data. Without a configured proxy, enter your own key to use live stock signals.

The GitHub Pages site is static, so GitHub Actions secrets cannot be read safely by the browser. The optional Cloudflare Worker keeps the shared `TWELVE_DATA_API_KEY` server-side; the frontend receives only the public proxy URL. To enable it:

1. Set up a Cloudflare Workers account and create an API token with permission to edit Workers.
2. In GitHub, add Actions secrets `CLOUDFLARE_API_TOKEN` and `TWELVE_DATA_API_KEY`.
3. Add Actions variables `CLOUDFLARE_ACCOUNT_ID`, `DEPLOY_MARKET_DATA_PROXY` (`true`), and `VITE_MARKET_DATA_API_URL` (the Worker URL, such as `https://mathippu-market-data.<your-workers-subdomain>.workers.dev`).
4. Push to `main` or run the deploy workflow. The workflow deploys the Worker, transfers the provider key as a Worker secret, then builds Pages with only the proxy URL.

The Worker applies an origin allowlist and CORS policy using `workers/market-data/wrangler.toml`; update it if your site or local development origin differs. Origin checks are not authentication, so add a Cloudflare rate-limiting rule for the Worker’s `/api/*` paths before public use to protect your Twelve Data quota. Provider quotas and data delays apply. Automatic updates stop when the page is closed or the browser suspends it. Signals are technical research indicators only, not financial advice or trade instructions.

## Development & Build
```bash
npm run dev     # Start local development server
npm run build   # Build production static bundle
npm test        # Test stock signal and proxy behavior
```