// ─────────────────────────────────────────────────────────────────────────────
// API mode — set with one line in frontend/.env:
//   VITE_API_MODE=python  → talk to the Python server directly (default, no TS server needed)
//   VITE_API_MODE=ts      → go through the TypeScript server (needs Redis + TS + Python)
// Restart `npm run dev` after changing .env.
// ─────────────────────────────────────────────────────────────────────────────
const USE_TS = (import.meta.env.VITE_API_MODE || 'python').toLowerCase() === 'ts'

const TS_BASE = import.meta.env.VITE_API_URL || '/api/v1' // TS server (vite proxy: /api)
const PY_BASE = import.meta.env.VITE_PY_URL || ''         // Python server (vite proxy)

// ── Helpers ──────────────────────────────────────────────────────────────────

function closedRing(coordinates) {
  const ring = coordinates.map(c => [c[1], c[0]])
  const first = ring[0], last = ring[ring.length - 1]
  return (first[0] !== last[0] || first[1] !== last[1]) ? [...ring, first] : ring
}

const polygonBody = (coordinates) => ({
  type: 'Polygon',
  coordinates: [closedRing(coordinates)],
})

// fetch + timeout + readable errors (so a spinner can never hang forever)
async function request(url, options = {}, timeoutMs = 120000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    if (!res.ok) {
      let detail = res.statusText
      try {
        const body = await res.json()
        const d = body?.detail ?? body?.message ?? body
        detail = typeof d === 'string' ? d : JSON.stringify(d)
        if (Array.isArray(body?.errors) && body.errors.length) {
          detail += ' - ' + body.errors
            .map(e => (e?.message ? `${(e.path || []).join('.')}: ${e.message}` : JSON.stringify(e)))
            .join('; ')
        }
        if (body?.retryAfter) detail += ` (retry after ${body.retryAfter}s)`
      } catch { /* body JSON na hole statusText thakbe */ }
      throw new Error(`HTTP ${res.status} - ${detail}`)
    }
    return await res.json()
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s: ${url}`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function postJson(url, body, timeoutMs) {
  return request(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    timeoutMs,
  )
}

// The TS server wraps the Python response once more:
//   TS:     { statusCode, data: <PYTHON>, message, success }
//   PYTHON: { message, success, data: <payload> }
// Components read `res.data` as the payload, so in TS mode we return the Python
// response itself (nothing to do in python mode).
function unwrap(json) {
  if (!USE_TS) return json
  const inner = json?.data
  return inner && typeof inner === 'object' && 'data' in inner ? inner : json
}

// ── Soil ─────────────────────────────────────────────────────────────────────

export async function getSoilByPoint(lat, lon) {
  const url = USE_TS
    ? `${TS_BASE}/soil/point?lat=${lat}&lon=${lon}`
    : `${PY_BASE}/soil/?lat=${lat}&lon=${lon}`
  return unwrap(await request(url, {}, 300000))
}

export async function getSoilByPolygon(coordinates) {
  const url = `${USE_TS ? TS_BASE : PY_BASE}/soil/polygon`
  return unwrap(await postJson(url, { polygon: polygonBody(coordinates) }, 600000))
}

// ── Farmland ─────────────────────────────────────────────────────────────────
// Not called anywhere right now (the Python backend has no `/farmland/analyse` route).
// Land cover uses analyzeLandCover() below.
export async function analyseFarmland(coordinates) {
  const url = `${USE_TS ? TS_BASE : PY_BASE}/farmland/analyse`
  return unwrap(await postJson(url, { polygon: polygonBody(coordinates) }, 180000))
}

// ── Dynamic World land cover (direct Python in both modes — no TS route) ─────
// The backend route name differs between versions of the project, so we try the
// known paths in order and remember the one that works. Only a "route does not
// exist" 404 moves on to the next path; every other error is reported as is.
const LANDCOVER_PATHS = {
  analyze: ['/analyze', '/analyse', '/farmland/analyze', '/farmland/analyse', '/land-cover/analyze'],
  change:  ['/change', '/farmland/change', '/land-cover/change'],
}
const resolvedPath = {}

async function postLandCover(kind, body, timeoutMs) {
  const known = LANDCOVER_PATHS[kind]
  // try the path that worked last time first, then the rest
  const candidates = resolvedPath[kind]
    ? [resolvedPath[kind], ...known.filter((p) => p !== resolvedPath[kind])]
    : known
  for (const path of candidates) {
    try {
      const json = await postJson(`${PY_BASE}${path}`, body, timeoutMs)
      resolvedPath[kind] = path
      return json
    } catch (err) {
      if (err?.message === 'HTTP 404 - Not Found') continue // route not found, try next
      throw err
    }
  }
  delete resolvedPath[kind]
  throw new Error(
    `The land cover "${kind}" endpoint was not found on the backend (tried ${candidates.join(', ')}).`,
  )
}

export function analyzeLandCover(coordinates, daysBack = 60) {
  return postLandCover(
    'analyze',
    { polygon: polygonBody(coordinates), days_back: daysBack },
    300000,
  )
}

export function detectChanges(coordinates, dateFrom, dateTo) {
  return postLandCover(
    'change',
    { polygon: polygonBody(coordinates), date_from: dateFrom, date_to: dateTo },
    300000,
  )
}

// ── Weather (Open-Meteo, no API key) ─────────────────────────────────────────

export async function getWeather(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m&daily=precipitation_sum&timezone=auto&forecast_days=7`
  const data = await request(url, {}, 20000)
  return {
    temperature: data.current?.temperature_2m ?? null,
    humidity:    data.current?.relative_humidity_2m ?? null,
    rainfall:    data.daily?.precipitation_sum
      ? data.daily.precipitation_sum.reduce((a, b) => a + (b || 0), 0)
      : null,
  }
}

// ── Crop Recommendation ──────────────────────────────────────────────────────

export async function getCropRecommendation(ph, nitrogen, lat, lon) {
  const weather = await getWeather(lat, lon)
  // nitrogen comes in g/kg, the model expects kg/ha (0-140) → rough 20x conversion
  const N_converted = Math.min(nitrogen * 20, 140)
  const url = USE_TS
    ? `${TS_BASE}/crops-recomendations`
    : `${PY_BASE}/crops-reccomendation/crop-insights`
  const json = await postJson(
    url,
    {
      features: {
        N:           N_converted,
        ph,
        temperature: weather.temperature,
        humidity:    weather.humidity,
        rainfall:    weather.rainfall,
      },
    },
    120000,
  )
  return { ...unwrap(json), weather }
}