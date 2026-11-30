import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../workers/market-data/src/index.js';

const origin = 'https://mathippu-ai.com';
const env = {
  APP_ORIGINS: origin,
  TWELVE_DATA_API_KEY: 'test-secret'
};

test('rejects origins not in the allowlist without calling the provider', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error('Provider must not be called for a disallowed origin.');
  };

  try {
    const response = await worker.fetch(
      new Request('https://worker.example/api/market_state?exchange=NASDAQ', {
        headers: { Origin: 'https://attacker.example' }
      }),
      env
    );
    assert.equal(response.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('proxies only the allowed endpoint parameters and keeps the key out of the response', async () => {
  const originalFetch = globalThis.fetch;
  let providerRequest;
  globalThis.fetch = async (input) => {
    providerRequest = new URL(input);
    return new Response(JSON.stringify({ data: [] }), {
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const response = await worker.fetch(
      new Request('https://worker.example/api/time_series?symbol=AAPL&exchange=NASDAQ&apikey=attacker&outputsize=999', {
        headers: { Origin: origin }
      }),
      env
    );
    assert.equal(response.status, 200);
    assert.equal(providerRequest.searchParams.get('apikey'), env.TWELVE_DATA_API_KEY);
    assert.equal(providerRequest.searchParams.get('outputsize'), '50');
    assert.equal(providerRequest.searchParams.has('apikey', 'attacker'), false);
    assert.equal((await response.text()).includes(env.TWELVE_DATA_API_KEY), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns a clear configuration error when the provider key is missing', async () => {
  const response = await worker.fetch(
    new Request('https://worker.example/api/market_state?exchange=NASDAQ', {
      headers: { Origin: origin }
    }),
    { APP_ORIGINS: origin }
  );

  assert.equal(response.status, 503);
  assert.match(await response.text(), /not configured/);
});
