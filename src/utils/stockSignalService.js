const API_BASE_URL = 'https://api.twelvedata.com';
const CANDLE_INTERVAL_MINUTES = 15;
const MAX_CANDLES = 50;
const MARKET_DATA_PROXY_URL = import.meta.env?.VITE_MARKET_DATA_API_URL?.replace(/\/$/, '') || '';

export const isMarketDataProxyConfigured = Boolean(MARKET_DATA_PROXY_URL);

async function requestTwelveData(endpoint, params, apiKey, signal) {
  if (!apiKey && !MARKET_DATA_PROXY_URL) {
    throw new Error('Enter a Twelve Data API key or configure the market-data proxy.');
  }

  const url = new URL(
    apiKey
      ? `${API_BASE_URL}/${endpoint}`
      : `${MARKET_DATA_PROXY_URL}/api/${endpoint}`
  );
  Object.entries(apiKey ? { ...params, apikey: apiKey } : params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Twelve Data returned an unreadable response (${response.status}).`);
  }

  if (!response.ok || payload.status === 'error') {
    throw new Error(payload.message || `Twelve Data request failed (${response.status}).`);
  }

  return payload;
}

export async function searchStocks(apiKey, query, signal) {
  const payload = await requestTwelveData('symbol_search', { symbol: query }, apiKey, signal);

  if (!Array.isArray(payload.data)) {
    throw new Error('Twelve Data returned an invalid stock search response.');
  }

  const seen = new Set();
  return payload.data
    .filter((stock) => stock.instrument_type?.toLowerCase() === 'common stock')
    .filter((stock) => {
      const id = `${stock.symbol}:${stock.mic_code || stock.exchange}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, 8)
    .map((stock) => ({
      id: `${stock.symbol}:${stock.mic_code || stock.exchange}`,
      symbol: stock.symbol,
      name: stock.instrument_name,
      exchange: stock.exchange,
      micCode: stock.mic_code,
      timezone: stock.exchange_timezone,
      currency: stock.currency
    }));
}

export async function fetchExchangeMarketState(apiKey, exchange, signal) {
  const payload = await requestTwelveData('market_state', { exchange }, apiKey, signal);
  if (!Array.isArray(payload)) {
    throw new Error(`Twelve Data returned invalid market status for ${exchange}.`);
  }
  return payload;
}

export async function fetchStockCandles(apiKey, stock, signal) {
  const payload = await requestTwelveData('time_series', {
    symbol: stock.symbol,
    exchange: stock.exchange,
    interval: '15min',
    outputsize: String(MAX_CANDLES),
    timezone: 'UTC'
  }, apiKey, signal);

  if (!Array.isArray(payload.values)) {
    throw new Error(payload.message || `No 15-minute candles were returned for ${stock.symbol}.`);
  }

  const now = Date.now();
  const candles = payload.values
    .map((candle) => ({
      datetime: new Date(`${candle.datetime.replace(' ', 'T')}Z`),
      close: Number(candle.close)
    }))
    .filter((candle) => Number.isFinite(candle.datetime.getTime())
      && Number.isFinite(candle.close)
      && candle.datetime.getTime() + CANDLE_INTERVAL_MINUTES * 60_000 <= now)
    .sort((a, b) => a.datetime - b.datetime);

  if (candles.length < 22) {
    throw new Error(`Not enough completed 15-minute candles to calculate indicators for ${stock.symbol}.`);
  }

  return {
    candles,
    currency: payload.meta?.currency || stock.currency
  };
}

function calculateEma(values, period) {
  const multiplier = 2 / (period + 1);
  return values.slice(1).reduce(
    (ema, value) => (value - ema) * multiplier + ema,
    values[0]
  );
}

function calculateRsi(values, period = 14) {
  const changes = values.slice(1).map((value, index) => value - values[index]);
  const initialChanges = changes.slice(0, period);
  let averageGain = initialChanges.reduce((total, change) => total + Math.max(change, 0), 0) / period;
  let averageLoss = initialChanges.reduce((total, change) => total + Math.max(-change, 0), 0) / period;

  for (const change of changes.slice(period)) {
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }

  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

export function classifyTechnicalSignal(fastEma, slowEma, rsi) {
  if (fastEma > slowEma && rsi >= 50 && rsi < 70) return 'BUY';
  if (fastEma < slowEma && rsi <= 50 && rsi > 30) return 'SELL';
  return 'HOLD';
}

export function calculateTechnicalSignal(candles) {
  if (candles.length < 22) {
    throw new Error('At least 22 completed 15-minute candles are required.');
  }

  const closes = candles.map((candle) => candle.close);
  const fastEma = calculateEma(closes, 9);
  const slowEma = calculateEma(closes, 21);
  const rsi = calculateRsi(closes);

  return {
    action: classifyTechnicalSignal(fastEma, slowEma, rsi),
    price: closes.at(-1),
    rsi: Math.round(rsi * 10) / 10,
    fastEma,
    slowEma,
    candleTime: candles.at(-1).datetime
  };
}
