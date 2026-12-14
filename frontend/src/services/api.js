// ─────────────────────────────────────────────────────────────────────────────
// All application API requests go through the TypeScript server.
// ─────────────────────────────────────────────────────────────────────────────
const TS_BASE = '/api/v1'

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

// Preserve the downstream service envelope when it has one; otherwise keep the
// TypeScript server response envelope for consumers that read `response.data`.
function unwrap(json) {
  const inner = json?.data
  return inner && typeof inner === 'object' && 'data' in inner ? inner : json
}

// ── Soil ─────────────────────────────────────────────────────────────────────

export async function getSoilByPoint(lat, lon) {
  const url = `${TS_BASE}/soil/point?lat=${lat}&lon=${lon}`
  return unwrap(await request(url, {}, 300000))
}

export async function getSoilByPolygon(coordinates) {
  const url = `${TS_BASE}/soil/polygon`
  return unwrap(await postJson(url, { polygon: polygonBody(coordinates) }, 600000))
}

// ── Farmland ─────────────────────────────────────────────────────────────────
export async function analyseFarmland(coordinates) {
  const url = `${TS_BASE}/farmland/analyse`
  return unwrap(await postJson(url, { polygon: polygonBody(coordinates) }, 180000))
}

export async function analyzeLandCover(coordinates, daysBack = 60) {
  return unwrap(await postJson(
    `${TS_BASE}/farmland/analyse`,
    { polygon: polygonBody(coordinates), days_back: daysBack },
    300000,
  ))
}

export async function detectChanges(coordinates, dateFrom, dateTo) {
  return unwrap(await postJson(
    `${TS_BASE}/farmland/change`,
    { polygon: polygonBody(coordinates), date_from: dateFrom, date_to: dateTo },
    300000,
  ))
}

// ── Weather (Open-Meteo, no API key) ─────────────────────────────────────────

export async function getWeather(lat, lon) {
  const url = `${TS_BASE}/weather?lat=${lat}&lon=${lon}`
  const response = await request(url, {}, 20000)
  const data = response?.data ?? response
  return {
    temperature: data?.temperature ?? null,
    humidity:    data?.humidity ?? null,
    rainfall:    data?.rainfall ?? null,
  }
}

// ── Crop Recommendation ──────────────────────────────────────────────────────

export async function getCropRecommendation(ph, nitrogen, lat, lon) {
  const weather = await getWeather(lat, lon)
  // nitrogen comes in g/kg, the model expects kg/ha (0-140) → rough 20x conversion
  const N_converted = Math.min(nitrogen * 20, 140)
  const url = `${TS_BASE}/crops-recomendations`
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