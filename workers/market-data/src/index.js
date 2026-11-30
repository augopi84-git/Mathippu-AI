const PROVIDER_URL = 'https://api.twelvedata.com';
const ENDPOINT_PARAMETERS = {
  symbol_search: ['symbol'],
  market_state: ['exchange'],
  time_series: ['symbol', 'exchange']
};
const SAFE_PARAMETER = /^[A-Za-z0-9 .&_-]+$/;

function jsonResponse(body, status, origin) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store'
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Accept';
    headers['Access-Control-Max-Age'] = '86400';
    headers.Vary = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isAllowedOrigin(origin, configuredOrigins) {
  return configuredOrigins
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .includes(origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || !isAllowedOrigin(origin, env.APP_ORIGINS || '')) {
      return jsonResponse({ error: 'Origin is not allowed.' }, 403);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Accept',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin'
        }
      });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, origin);
    }

    const url = new URL(request.url);
    const endpoint = url.pathname.slice('/api/'.length);
    const allowedParameters = ENDPOINT_PARAMETERS[endpoint];
    if (!url.pathname.startsWith('/api/') || !allowedParameters) {
      return jsonResponse({ error: 'Market data endpoint not found.' }, 404, origin);
    }

    const providerUrl = new URL(`${PROVIDER_URL}/${endpoint}`);
    for (const name of allowedParameters) {
      const value = url.searchParams.get(name)?.trim();
      if (!value || value.length > 80 || !SAFE_PARAMETER.test(value)) {
        return jsonResponse({ error: `A valid ${name} parameter is required.` }, 400, origin);
      }
      providerUrl.searchParams.set(name, value);
    }

    if (endpoint === 'time_series') {
      providerUrl.searchParams.set('interval', '15min');
      providerUrl.searchParams.set('outputsize', '50');
      providerUrl.searchParams.set('timezone', 'UTC');
    }

    if (!env.TWELVE_DATA_API_KEY) {
      return jsonResponse({ error: 'Market data provider is not configured.' }, 503, origin);
    }
    providerUrl.searchParams.set('apikey', env.TWELVE_DATA_API_KEY);

    let response;
    try {
      response = await fetch(providerUrl, { headers: { Accept: 'application/json' } });
    } catch {
      return jsonResponse({ error: 'Market data provider request failed.' }, 502, origin);
    }

    const body = await response.text();
    return new Response(body, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Accept',
        Vary: 'Origin'
      }
    });
  }
};
