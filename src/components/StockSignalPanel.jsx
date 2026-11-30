import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock3,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X
} from 'lucide-react';
import {
  calculateTechnicalSignal,
  fetchExchangeMarketState,
  fetchStockCandles,
  isMarketDataProxyConfigured,
  searchStocks
} from '../utils/stockSignalService';

const REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const MAX_WATCHLIST_SIZE = 5;

function formatPrice(price, currency) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2
    }).format(price);
  } catch {
    return `${price.toFixed(2)} ${currency || ''}`.trim();
  }
}

function formatTime(date) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  }).format(date);
}

function SignalBadge({ action }) {
  const badgeStyles = {
    BUY: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    SELL: 'border-rose-300 bg-rose-50 text-rose-800',
    HOLD: 'border-amber-300 bg-amber-50 text-amber-800'
  };
  const Icon = action === 'BUY' ? TrendingUp : action === 'SELL' ? TrendingDown : Clock3;

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${badgeStyles[action]}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {action}
    </span>
  );
}

export default function StockSignalPanel() {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKey, setApiKey] = useState('');
  const hasMarketDataAccess = Boolean(apiKey || isMarketDataProxyConfigured);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [signals, setSignals] = useState({});
  const [searchError, setSearchError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);
  const watchlistRef = useRef(watchlist);
  const signalsRef = useRef(signals);
  const refreshInProgressRef = useRef(false);

  useEffect(() => {
    watchlistRef.current = watchlist;
  }, [watchlist]);

  useEffect(() => {
    signalsRef.current = signals;
  }, [signals]);

  useEffect(() => {
    const trimmedQuery = query.trim();
    if (!hasMarketDataAccess || trimmedQuery.length < 2) return undefined;

    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      setIsSearching(true);
      setSearchError('');
      try {
        setSearchResults(await searchStocks(apiKey, trimmedQuery, controller.signal));
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSearchError(error.message);
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [apiKey, hasMarketDataAccess, query]);

  const refreshSignals = useCallback(async ({ allowClosedMarket = false } = {}) => {
    const stocks = watchlistRef.current;
    if (!hasMarketDataAccess || stocks.length === 0 || refreshInProgressRef.current) return;

    refreshInProgressRef.current = true;
    setIsRefreshing(true);
    setRefreshError('');
    const stateByExchange = new Map();
    const nextSignals = {};
    const errors = [];

    for (const stock of stocks) {
      try {
        if (!stateByExchange.has(stock.exchange)) {
          stateByExchange.set(
            stock.exchange,
            await fetchExchangeMarketState(apiKey, stock.exchange)
          );
        }

        const marketStates = stateByExchange.get(stock.exchange);
        const matchingState = marketStates.find((state) => state.code === stock.micCode)
          || marketStates.find((state) => state.name === stock.exchange);
        if (!matchingState) {
          throw new Error(`Market status is unavailable for ${stock.exchange}.`);
        }

        const marketOpen = matchingState.is_market_open === true;
        if (!marketOpen && !allowClosedMarket) {
          nextSignals[stock.id] = {
            ...signalsRef.current[stock.id],
            marketOpen,
            checkedAt: new Date()
          };
          continue;
        }

        const { candles, currency } = await fetchStockCandles(apiKey, stock);
        nextSignals[stock.id] = {
          ...calculateTechnicalSignal(candles),
          currency,
          marketOpen,
          checkedAt: new Date()
        };
      } catch (error) {
        nextSignals[stock.id] = {
          ...signalsRef.current[stock.id],
          error: error.message,
          checkedAt: new Date()
        };
        errors.push(`${stock.symbol}: ${error.message}`);
      }
    }

    setSignals((currentSignals) => ({ ...currentSignals, ...nextSignals }));
    setLastCheckedAt(new Date());
    if (errors.length > 0) setRefreshError(errors.join(' '));
    setIsRefreshing(false);
    refreshInProgressRef.current = false;
  }, [apiKey, hasMarketDataAccess]);

  useEffect(() => {
    if (!hasMarketDataAccess) return undefined;

    const initialRefresh = setTimeout(() => {
      void refreshSignals({ allowClosedMarket: true });
    }, 0);
    const interval = setInterval(() => {
      void refreshSignals();
    }, REFRESH_INTERVAL_MS);
    return () => {
      clearTimeout(initialRefresh);
      clearInterval(interval);
    };
  }, [hasMarketDataAccess, refreshSignals]);

  function connectProvider(event) {
    event.preventDefault();
    const trimmedKey = apiKeyInput.trim();
    if (trimmedKey) {
      setApiKey(trimmedKey);
      setSearchError('');
      setRefreshError('');
    }
  }

  function addStock(stock) {
    if (watchlist.length >= MAX_WATCHLIST_SIZE || watchlist.some((item) => item.id === stock.id)) return;
    const updatedWatchlist = [...watchlist, stock];
    watchlistRef.current = updatedWatchlist;
    setWatchlist(updatedWatchlist);
    setSearchResults([]);
    setQuery('');
    void refreshSignals({ allowClosedMarket: true });
  }

  function removeStock(stockId) {
    const updatedWatchlist = watchlist.filter((stock) => stock.id !== stockId);
    watchlistRef.current = updatedWatchlist;
    setWatchlist(updatedWatchlist);
    setSignals((currentSignals) => {
      const remainingSignals = { ...currentSignals };
      delete remainingSignals[stockId];
      return remainingSignals;
    });
  }

  return (
    <section className="glass-panel rounded-2xl border border-slate-800 p-5" aria-labelledby="stock-signals-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
            Stock screener
          </div>
          <h3 id="stock-signals-title" className="mt-2 text-xl font-bold text-slate-900">Search stocks & track signals</h3>
          <p className="mt-1 text-sm text-slate-600">
            Technical BUY / SELL / HOLD signals from 15-minute candles, refreshed during each exchange&apos;s trading hours.
          </p>
        </div>
        {hasMarketDataAccess && (
          <button
            type="button"
            onClick={() => void refreshSignals({ allowClosedMarket: true })}
            disabled={isRefreshing || watchlist.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh now
          </button>
        )}
      </div>

      <form onSubmit={connectProvider} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="stock-data-api-key" className="sr-only">Optional Twelve Data API key</label>
        <input
          id="stock-data-api-key"
          type="password"
          autoComplete="off"
          value={apiKeyInput}
          onChange={(event) => setApiKeyInput(event.target.value)}
          placeholder="Optional: use your own Twelve Data API key"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/50"
        />
        {apiKey ? (
          <button
            type="button"
            onClick={() => {
              setApiKey('');
              setApiKeyInput('');
              setSearchResults([]);
              setQuery('');
              setIsSearching(false);
              setSignals({});
            }}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Disconnect
          </button>
        ) : (
          <button
            type="submit"
            disabled={!apiKeyInput.trim()}
            className="rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Connect
          </button>
        )}
      </form>
      <p className="mt-2 text-xs text-slate-500">
        {isMarketDataProxyConfigured
          ? 'The secure market-data connection is ready. You can optionally connect your own Twelve Data key instead; it stays in this page’s memory and is sent directly to the provider.'
          : (
            <>
              Get a free key from{' '}
              <a className="font-semibold text-emerald-800 underline" href="https://twelvedata.com/pricing" target="_blank" rel="noreferrer">
                Twelve Data
              </a>
              . Your key stays in this page&apos;s memory and is sent directly to the provider; it is not saved.
            </>
          )}
      </p>

      {hasMarketDataAccess && (
        <>
          <div className="relative mt-5">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <label htmlFor="stock-search" className="sr-only">Search stocks by company name or ticker</label>
            <input
              id="stock-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchResults([]);
                setSearchError('');
                setIsSearching(false);
              }}
              placeholder="Search company or ticker (e.g. Apple, AAPL)"
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/50"
            />
            {isSearching && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500" role="status">
                Searching…
              </span>
            )}
          </div>

          {searchError && (
            <p className="mt-2 flex items-start gap-2 text-sm text-rose-700" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {searchError}
            </p>
          )}

          {searchResults.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-label="Stock search results">
              {searchResults.map((stock) => {
                const alreadyTracked = watchlist.some((item) => item.id === stock.id);
                return (
                  <li key={stock.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{stock.name}</p>
                      <p className="text-xs text-slate-500">{stock.symbol} · {stock.exchange}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addStock(stock)}
                      disabled={alreadyTracked || watchlist.length >= MAX_WATCHLIST_SIZE}
                      aria-label={`Add ${stock.symbol} to watchlist`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {alreadyTracked ? 'Added' : 'Track'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {query.trim().length >= 2 && !isSearching && !searchError && searchResults.length === 0 && (
            <p className="mt-2 text-sm text-slate-500">No matching common stocks found.</p>
          )}
          {watchlist.length >= MAX_WATCHLIST_SIZE && (
            <p className="mt-2 text-xs text-slate-500">Free-tier friendly limit: track up to {MAX_WATCHLIST_SIZE} stocks at once.</p>
          )}

          <div className="mt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900">Your watchlist</h4>
              <p className="text-xs text-slate-500">
                {lastCheckedAt ? `Last checked ${formatTime(lastCheckedAt)}` : 'Checks every 15 minutes while this page is open'}
              </p>
            </div>
            {watchlist.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                Search for a stock and select Track to see its technical signal.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {watchlist.map((stock) => {
                  const signal = signals[stock.id];
                  return (
                    <li key={stock.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-bold text-slate-900">{stock.symbol}</p>
                          {signal?.action && <SignalBadge action={signal.action} />}
                          {signal?.marketOpen === false && (
                            <span className="text-xs text-slate-500">Market closed</span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">{stock.name} · {stock.exchange}</p>
                        {signal?.price !== undefined && (
                          <p className="mt-1 text-sm font-semibold text-slate-700">
                            {formatPrice(signal.price, signal.currency)}
                            <span className="ml-2 text-xs font-normal text-slate-500">
                              RSI {signal.rsi} · candle {formatTime(signal.candleTime)}
                            </span>
                          </p>
                        )}
                        {signal?.error && (
                          <p className="mt-1 text-xs text-rose-700" role="alert">{signal.error}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeStock(stock.id)}
                        aria-label={`Remove ${stock.symbol} from watchlist`}
                        className="self-end rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:self-auto"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {refreshError && (
        <p className="mt-3 flex items-start gap-2 text-sm text-rose-700" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {refreshError}
        </p>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Research signals only, not financial advice or trade instructions. BUY/SELL uses 9/21 EMA trend with RSI(14) confirmation; HOLD covers mixed or extreme readings. Updates run only while this page is open, during each exchange&apos;s reported market hours. Provider limits and data delays may apply.
        </p>
      </div>
    </section>
  );
}
