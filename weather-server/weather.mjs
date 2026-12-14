const AIRPORTS = ['RKSI', 'RKSS', 'RKPC', 'RKNY', 'RJAA', 'RJBB', 'RJCC', 'RJGG',
  'VVDN', 'VVCR', 'VVNB', 'ZGSZ', 'ZSHC', 'ZSPD', 'VHHH', 'KLAX', 'KLAS', 'KSFO'];
const API = 'https://aviationweather.gov/api/data/';
const CACHE_SECONDS = 15 * 60;

function timestamp(value) {
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  if (typeof value === 'string') return Date.parse(value) || 0;
  return 0;
}

function latestReports(rows, rawField, timeField) {
  const reports = {};
  const times = {};
  for (const row of rows) {
    const id = row.icaoId;
    const raw = row[rawField];
    if (!AIRPORTS.includes(id) || typeof raw !== 'string' || !raw.trim()) continue;
    const time = timestamp(row[timeField]);
    if (!(id in reports) || time > times[id]) {
      reports[id] = raw.trim();
      times[id] = time;
    }
  }
  return reports;
}

async function requestOnce(type, fetcher) {
  const url = new URL(type, API);
  url.searchParams.set('ids', AIRPORTS.join(','));
  url.searchParams.set('format', 'json');
  if (type === 'metar') url.searchParams.set('hours', '2');
  const response = await fetcher(url, {
    headers: {Accept: 'application/json', 'User-Agent': 'Parata-Air-Lounge-Weather/1.0'},
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 204) return [];
  if (!response.ok) throw new Error(type.toUpperCase() + ' HTTP ' + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid ' + type + ' response');
  return rows;
}

async function requestReports(type, fetcher) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await requestOnce(type, fetcher); }
    catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 750));
    }
  }
  throw lastError;
}

export async function fetchWeather(fetcher = fetch) {
  const [observations, forecasts] = await Promise.all([
    requestReports('metar', fetcher),
    requestReports('taf', fetcher),
  ]);
  const metar = latestReports(observations, 'rawOb', 'obsTime');
  const taf = latestReports(forecasts, 'rawTAF', 'issueTime');
  if (!Object.keys(metar).length || !Object.keys(taf).length) {
    throw new Error('METAR or TAF data is unavailable');
  }
  return {fetched: new Date().toISOString(), metar, taf};
}

function json(data, status = 200, cacheControl = 'no-store') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': cacheControl,
    },
  });
}

// Deploy this module as an independent Cloudflare Worker when on-demand access is required.
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {status: 204, headers: {
        'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS',
      }});
    }
    if (request.method !== 'GET') return json({error: 'Method not allowed'}, 405);
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '/weather') return json({error: 'Not found'}, 404);
    const cacheKey = new Request(new URL('/weather', url.origin).href);
    try {
      const cache = caches.default;
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      const result = await fetchWeather();
      const response = json(result, 200, 'public, max-age=' + CACHE_SECONDS);
      ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      return response;
    } catch (error) {
      console.error('Weather update failed:', error.message);
      return json({error: 'Weather data unavailable'}, 503);
    }
  }
};
