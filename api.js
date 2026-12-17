/**
 * AETHERWX API Service Layer
 * Integrates live Open-Meteo Forecast/NWP/Geocoding, EUMETSAT EUMETView WMS, and RainViewer Radar.
 * Never fabricates live data; missing/discontinued feeds are surfaced transparently.
 */
window.AetherAPI = (() => {
  const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast';
  const OPEN_METEO_GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
  const RAINVIEWER_API = 'https://api.rainviewer.com/public/weather-maps.json';

  const metaCache = new Map();

  async function fetchJson(url, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /** Search cities globally via Open-Meteo Geocoding */
  async function searchCities(query) {
    if (!query || query.trim().length < 2) return [];
    const url = `${OPEN_METEO_GEOCODE}?name=${encodeURIComponent(query.trim())}&count=8&language=en&format=json`;
    const data = await fetchJson(url, 10000);
    return data.results || [];
  }

  /** Fetch live surface forecast (current, 48h hourly, 14d daily) */
  async function fetchLocationForecast(lat, lon) {
    const currentVars = [
      'temperature_2m', 'relative_humidity_2m', 'apparent_temperature',
      'precipitation', 'weather_code', 'cloud_cover', 'pressure_msl',
      'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'
    ].join(',');

    const hourlyVars = [
      'temperature_2m', 'relative_humidity_2m', 'dew_point_2m',
      'apparent_temperature', 'precipitation_probability', 'precipitation',
      'snowfall', 'weather_code', 'pressure_msl', 'cloud_cover',
      'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
      'uv_index', 'cape'
    ].join(',');

    const dailyVars = [
      'weather_code', 'temperature_2m_max', 'temperature_2m_min',
      'sunrise', 'sunset', 'uv_index_max', 'precipitation_sum',
      'precipitation_probability_max', 'wind_speed_10m_max', 'wind_gusts_10m_max',
      'snowfall_sum'
    ].join(',');

    const url = `${OPEN_METEO_FORECAST}?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=14` +
      `&current=${currentVars}&hourly=${hourlyVars}&daily=${dailyVars}`;

    return await fetchJson(url, 18000);
  }

  /** Fetch real run initialization timestamps from Open-Meteo static meta.json */
  async function fetchModelMetadata(model) {
    if (metaCache.has(model.metaDomain)) return metaCache.get(model.metaDomain);
    try {
      const url = `https://api.open-meteo.com/data/${model.metaDomain}/static/meta.json`;
      const meta = await fetchJson(url, 8000);
      metaCache.set(model.metaDomain, meta);
      return meta;
    } catch {
      return null;
    }
  }

  /** Query all 9 NWP models simultaneously + fetch their run timestamps */
  async function fetchAllNineModels(lat, lon) {
    const models = window.AetherConfig.NWP_MODELS;
    const modelIds = models.map(m => m.id).join(',');
    const hourlyVars = [
      'temperature_2m', 'precipitation', 'wind_speed_10m', 'wind_direction_10m',
      'pressure_msl', 'geopotential_height_500hPa', 'temperature_850hPa',
      'relative_humidity_700hPa', 'cape', 'cloud_cover', 'snowfall'
    ].join(',');

    const url = `${OPEN_METEO_FORECAST}?latitude=${lat}&longitude=${lon}&timezone=UTC&forecast_days=3` +
      `&hourly=${hourlyVars}&models=${modelIds}`;

    const [forecastRes, metas] = await Promise.all([
      fetchJson(url, 22000),
      Promise.all(models.map(m => fetchModelMetadata(m)))
    ]);

    const times = forecastRes.hourly?.time || [];
    const results = {};

    models.forEach((m, idx) => {
      const meta = metas[idx];
      const suffix = `_${m.id}`;
      const extract = (varName) => forecastRes.hourly?.[`${varName}${suffix}`] || [];

      const tempArr = extract('temperature_2m');
      const nonNullCount = tempArr.filter(v => v !== null && v !== undefined).length;
      const inRegionalBounds = !m.domainBounds || (
        lat >= m.domainBounds.minLat && lat <= m.domainBounds.maxLat &&
        lon >= m.domainBounds.minLon && lon <= m.domainBounds.maxLon
      );

      let status = 'live';
      let statusReason = 'Live Open-Meteo NWP Feed';
      if (nonNullCount === 0) {
        if (m.discontinuedNote) {
          status = 'discontinued';
          statusReason = m.discontinuedNote;
        } else if (m.domainType === 'regional' && !inRegionalBounds) {
          status = 'out_of_domain';
          statusReason = `Regional domain (${m.domainDesc}) does not cover selected coordinates.`;
        } else {
          status = 'unavailable';
          statusReason = 'No valid data returned by upstream feed for this run.';
        }
      }

      const initTs = meta?.last_run_initialisation_time ? meta.last_run_initialisation_time * 1000 : null;
      const firstForecastMs = times[0] ? new Date(times[0] + 'Z').getTime() : Date.now();
      const isStaleMeta = initTs && Math.abs(firstForecastMs - initTs) > 7 * 86400 * 1000;

      results[m.id] = {
        model: m,
        meta,
        initTimeUtc: (initTs && !isStaleMeta) ? new Date(initTs) : (nonNullCount > 0 && times[0] ? new Date(times[0] + 'Z') : (initTs ? new Date(initTs) : null)),
        availTimeUtc: meta?.last_run_availability_time ? new Date(meta.last_run_availability_time * 1000) : null,
        status,
        statusReason,
        isDemo: false,
        times: times.slice(0, 48),
        hourly: {
          temperature_2m: extract('temperature_2m').slice(0, 48),
          precipitation: extract('precipitation').slice(0, 48),
          wind_speed_10m: extract('wind_speed_10m').slice(0, 48),
          wind_direction_10m: extract('wind_direction_10m').slice(0, 48),
          pressure_msl: extract('pressure_msl').slice(0, 48),
          geopotential_height_500hPa: extract('geopotential_height_500hPa').slice(0, 48),
          temperature_850hPa: extract('temperature_850hPa').slice(0, 48),
          relative_humidity_700hPa: extract('relative_humidity_700hPa').slice(0, 48),
          cape: extract('cape').slice(0, 48),
          cloud_cover: extract('cloud_cover').slice(0, 48),
          snowfall: extract('snowfall').slice(0, 48)
        }
      };
    });

    return results;
  }

  /**
   * Generate a clearly-labeled Demo Archive dataset ONLY when the user explicitly opts in
   * for discontinued feeds (e.g., BOM ACCESS-G) and never masquerading as live.
   */
  function buildDemoArchiveFallback(model, referenceLiveResult) {
    if (!referenceLiveResult || referenceLiveResult.status !== 'live') return null;
    // Slight deterministic synoptic perturbation around reference live fields for illustrative archive preview
    const perturb = (arr, delta, min = null) => arr.map((v, i) => {
      if (v === null || v === undefined) return null;
      const out = Number((v + delta * Math.sin(i * 0.45 + 1.1)).toFixed(2));
      return min !== null ? Math.max(min, out) : out;
    });

    return {
      model,
      meta: null,
      initTimeUtc: new Date(1750960800 * 1000), // Real last BOM ACCESS-G archive run on Open-Meteo (June 26, 2025)
      availTimeUtc: null,
      status: 'demo',
      statusReason: 'DEMO ARCHIVE PREVIEW (ACCESS-G discontinued June 2025 — illustrative only, NOT live)',
      isDemo: true,
      times: referenceLiveResult.times,
      hourly: {
        temperature_2m: perturb(referenceLiveResult.hourly.temperature_2m, 0.9),
        precipitation: perturb(referenceLiveResult.hourly.precipitation, 0.35, 0),
        wind_speed_10m: perturb(referenceLiveResult.hourly.wind_speed_10m, 2.2, 0),
        wind_direction_10m: referenceLiveResult.hourly.wind_direction_10m.slice(),
        pressure_msl: perturb(referenceLiveResult.hourly.pressure_msl, 1.1),
        geopotential_height_500hPa: perturb(referenceLiveResult.hourly.geopotential_height_500hPa, 12),
        temperature_850hPa: perturb(referenceLiveResult.hourly.temperature_850hPa, 0.8),
        relative_humidity_700hPa: perturb(referenceLiveResult.hourly.relative_humidity_700hPa, 5, 0),
        cape: perturb(referenceLiveResult.hourly.cape, 45, 0),
        cloud_cover: perturb(referenceLiveResult.hourly.cloud_cover, 8, 0),
        snowfall: referenceLiveResult.hourly.snowfall.slice()
      }
    };
  }

  /**
   * Fetch real multi-point spatial grid (5x5 = 25 points) across a map bounding box
   * in a single Open-Meteo API request for live NWP map overlays.
   */
  async function fetchSpatialGrid(bounds, modelId = 'ecmwf_ifs025') {
    const rawSouth = Math.max(-80, bounds.getSouth());
    const rawNorth = Math.min(80, bounds.getNorth());
    const rawWest = bounds.getWest();
    const rawEast = bounds.getEast();

    // Inset 10% from container edges so grid value badges never clip on viewport borders
    const latPad = (rawNorth - rawSouth) * 0.1;
    const lonPad = (rawEast - rawWest) * 0.1;
    const south = rawSouth + latPad;
    const north = rawNorth - latPad;
    const west = rawWest + lonPad;
    const east = rawEast - lonPad;

    const rows = 5;
    const cols = 5;
    const lats = [];
    const lons = [];

    for (let r = 0; r < rows; r++) {
      const lat = south + (r / (rows - 1)) * (north - south);
      for (let c = 0; c < cols; c++) {
        let lon = west + (c / (cols - 1)) * (east - west);
        // Normalize longitude to [-180, 180]
        lon = ((lon + 180) % 360 + 360) % 360 - 180;
        lats.push(lat.toFixed(3));
        lons.push(lon.toFixed(3));
      }
    }

    const vars = 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl,geopotential_height_500hPa';
    const url = `${OPEN_METEO_FORECAST}?latitude=${lats.join(',')}&longitude=${lons.join(',')}` +
      `&hourly=${vars}&forecast_days=2&timezone=UTC&models=${modelId}`;

    const data = await fetchJson(url, 18000);
    const points = Array.isArray(data) ? data : [data];

    // If regional/discontinued model returns empty, return null so UI reports honestly
    const hasValues = points.some(p => p?.hourly?.temperature_2m?.some(v => v !== null));
    if (!hasValues) return null;

    return {
      rows,
      cols,
      south,
      north,
      west,
      east,
      points
    };
  }

  /**
   * Query EUMETSAT EUMETView WMS GetCapabilities to get real-time observation timestamps
   */
  async function fetchEumetsatCapabilities() {
    const url = `${window.AetherConfig.EUMETSAT.wmsBase}?service=WMS&version=1.3.0&request=GetCapabilities`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      const layers = Array.from(doc.querySelectorAll('Layer > Name'));
      const irNode = layers.find(n => n.textContent === 'msg_fes:ir108');
      let latestIso = null;
      if (irNode && irNode.parentElement) {
        const dim = irNode.parentElement.querySelector('Dimension[name="time"]');
        if (dim) {
          latestIso = dim.getAttribute('default') || null;
          if (!latestIso && dim.textContent.includes('/')) {
            latestIso = dim.textContent.split('/')[1];
          }
        }
      }
      const latestDate = latestIso ? new Date(latestIso) : new Date(Date.now() - 30 * 60000);
      // Build 12 historical 15-minute frames up to latestDate
      const frames = [];
      for (let i = 11; i >= 0; i--) {
        const t = new Date(latestDate.getTime() - i * 15 * 60000);
        // Snap cleanly to 15-min marks
        t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 15) * 15, 0, 0);
        frames.push(t.toISOString().replace('.000Z', 'Z'));
      }
      return { online: true, latestIso: frames[frames.length - 1], frames };
    } catch (err) {
      // Fallback recent 15-min UTC timestamps if GetCapabilities timed out
      const now = Date.now() - 30 * 60000;
      const frames = [];
      for (let i = 11; i >= 0; i--) {
        const t = new Date(now - i * 15 * 60000);
        t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 15) * 15, 0, 0);
        frames.push(t.toISOString().replace('.000Z', 'Z'));
      }
      return { online: false, error: err.message, latestIso: frames[frames.length - 1], frames };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Fetch RainViewer public radar frames */
  async function fetchRainViewerFrames() {
    return await fetchJson(RAINVIEWER_API, 12000);
  }

  return {
    searchCities,
    fetchLocationForecast,
    fetchAllNineModels,
    buildDemoArchiveFallback,
    fetchSpatialGrid,
    fetchEumetsatCapabilities,
    fetchRainViewerFrames
  };
})();
