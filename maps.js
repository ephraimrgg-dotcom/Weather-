/**
 * AETHERWX Interactive Weather Maps (Leaflet + Live NWP Canvas Grid + EUMETSAT WMS + RainViewer)
 */
window.AetherMaps = (() => {
  let overviewMap = null;
  let overviewMarker = null;
  let overviewRadarLayer = null;

  let mainMap = null;
  let mainMarker = null;
  let mainBaseLayers = {};
  let mainWmsSatLayer = null;
  let mainRadarLayer = null;
  let mainCanvasOverlay = null;
  let mainGridData = null;
  let mainActiveLayer = 'temp';
  let mainActiveBase = 'dark';
  let mainOpacity = 0.7;

  let nwpMap = null;
  let nwpMarker = null;
  let nwpCanvasOverlay = null;
  let nwpGridData = null;
  let nwpField = 'temp';

  let currentStation = window.AetherConfig.DEFAULT_LOCATION;
  let currentHourIdx = 0;
  let currentModelId = 'ecmwf_ifs025';
  let rainViewerLatest = null;

  const FIELD_META = {
    temp: { title: '2m Air Temperature (°C)', min: -10, max: 45, grad: 'linear-gradient(90deg,#3b82f6,#06b6d4,#10b981,#f59e0b,#ef4444)', ticks: ['-10°C', '5°C', '20°C', '32°C', '45°C'] },
    rain: { title: 'Precipitation Rate (mm/h)', min: 0, max: 15, grad: 'linear-gradient(90deg,rgba(15,23,42,0.1),#38bdf8,#2563eb,#8b5cf6,#ec4899)', ticks: ['0', '2 mm', '5 mm', '10 mm', '15+ mm'] },
    wind: { title: '10m Wind Speed & Vectors (km/h)', min: 0, max: 70, grad: 'linear-gradient(90deg,#0ea5e9,#22d3ee,#10b981,#f59e0b,#f43f5e)', ticks: ['0', '18', '35', '52', '70+ km/h'] },
    clouds: { title: 'Total Cloud Cover (%)', min: 0, max: 100, grad: 'linear-gradient(90deg,rgba(15,23,42,0.1),#475569,#94a3b8,#e2e8f0,#ffffff)', ticks: ['0%', '25%', '50%', '75%', '100%'] },
    pressure: { title: 'Mean Sea Level Pressure (hPa)', min: 985, max: 1035, grad: 'linear-gradient(90deg,#6366f1,#3b82f6,#06b6d4,#f59e0b,#ef4444)', ticks: ['985', '998', '1013', '1024', '1035 hPa'] },
    z500: { title: '500 hPa Geopotential Height (gpm)', min: 5200, max: 5950, grad: 'linear-gradient(90deg,#6366f1,#0ea5e9,#10b981,#f59e0b,#ef4444)', ticks: ['5200', '5400', '5600', '5800', '5950 gpm'] },
    satellite: { title: 'EUMETSAT Meteosat IR 10.8 µm WMS', grad: 'linear-gradient(90deg,#0f172a,#475569,#cbd5e1,#ffffff)', ticks: ['Warm Surface', 'Low Cloud', 'Mid Cloud', 'Cold Anvil'] },
    radar: { title: 'RainViewer Live Precipitation Radar', grad: 'linear-gradient(90deg,#22c55e,#eab308,#f97316,#ef4444,#a855f7)', ticks: ['Light', 'Moderate', 'Heavy', 'Extreme'] },
    none: { title: 'Base Map Only', grad: 'linear-gradient(90deg,#1e293b,#334155)', ticks: ['OSM / CartoDB DarkMatter'] }
  };

  function createBaseTileLayer(type) {
    if (type === 'osm') {
      return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      });
    }
    return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'dark-ops-tiles',
      attribution: '&copy; OpenStreetMap contributors'
    });
  }

  function colorForValue(field, val) {
    if (val === null || val === undefined || Number.isNaN(val)) return [0, 0, 0, 0];
    const meta = FIELD_META[field] || FIELD_META.temp;
    const t = Math.max(0, Math.min(1, (val - meta.min) / (meta.max - meta.min)));

    if (field === 'rain') {
      if (val <= 0.05) return [0, 0, 0, 0];
      return [Math.round(56 + 180 * t), Math.round(189 - 100 * t), 248, Math.round(90 + 140 * t)];
    }
    if (field === 'clouds') {
      return [226, 232, 240, Math.round(190 * t)];
    }
    // Spectral cyber palette
    const stops = [
      [59, 130, 246],
      [6, 182, 212],
      [16, 185, 129],
      [245, 158, 11],
      [239, 68, 68]
    ];
    const scaled = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(scaled));
    const f = scaled - i;
    const r = Math.round(stops[i][0] + (stops[i + 1][0] - stops[i][0]) * f);
    const g = Math.round(stops[i][1] + (stops[i + 1][1] - stops[i][1]) * f);
    const b = Math.round(stops[i][2] + (stops[i + 1][2] - stops[i][2]) * f);
    return [r, g, b, 185];
  }

  function varNameForField(field) {
    return {
      temp: 'temperature_2m',
      precip: 'precipitation',
      rain: 'precipitation',
      wind: 'wind_speed_10m',
      clouds: 'cloud_cover',
      pressure: 'pressure_msl',
      z500: 'geopotential_height_500hPa'
    }[field] || 'temperature_2m';
  }

  /** Bilinear Canvas Grid Layer for Leaflet */
  function createGridCanvasOverlay(getGridFn, getFieldFn, getHourFn, getOpacityFn) {
    const Layer = L.Layer.extend({
      onAdd(map) {
        this._map = map;
        this._canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated');
        this._canvas.style.pointerEvents = 'none';
        map.getPanes().overlayPane.appendChild(this._canvas);
        map.on('moveend zoom resize', this._reset, this);
        this._reset();
      },
      onRemove(map) {
        L.DomUtil.remove(this._canvas);
        map.off('moveend zoom resize', this._reset, this);
      },
      redraw() {
        this._reset();
      },
      _reset() {
        if (!this._map) return;
        const size = this._map.getSize();
        const topLeft = this._map.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(this._canvas, topLeft);
        this._canvas.width = size.x;
        this._canvas.height = size.y;
        this._draw();
      },
      _draw() {
        const ctx = this._canvas.getContext('2d');
        const w = this._canvas.width;
        const h = this._canvas.height;
        ctx.clearRect(0, 0, w, h);

        const grid = getGridFn();
        const field = getFieldFn();
        if (!grid || !grid.points || field === 'none' || field === 'satellite' || field === 'radar') return;

        const hourIdx = getHourFn();
        const opacity = getOpacityFn();
        const varKey = varNameForField(field);

        const { rows, cols, south, north, west, east, points } = grid;
        const valMatrix = [];
        const dirMatrix = [];

        for (let r = 0; r < rows; r++) {
          valMatrix[r] = [];
          dirMatrix[r] = [];
          for (let c = 0; c < cols; c++) {
            const pt = points[r * cols + c];
            const arr = pt?.hourly?.[varKey];
            const dirArr = pt?.hourly?.wind_direction_10m;
            valMatrix[r][c] = arr ? arr[Math.min(hourIdx, arr.length - 1)] : null;
            dirMatrix[r][c] = dirArr ? dirArr[Math.min(hourIdx, dirArr.length - 1)] : 0;
          }
        }

        // Bilinear sample on pixel step=6 for silky 60fps performance
        const nw = this._map.latLngToContainerPoint([north, west]);
        const se = this._map.latLngToContainerPoint([south, east]);
        const boxW = se.x - nw.x;
        const boxH = se.y - nw.y;
        if (boxW <= 10 || boxH <= 10) return;

        const step = 6;
        ctx.globalAlpha = opacity;

        for (let py = Math.max(0, Math.floor(nw.y)); py < Math.min(h, Math.ceil(se.y)); py += step) {
          const vNorm = 1 - (py - nw.y) / boxH; // row 0 is south
          const rFloat = Math.max(0, Math.min(rows - 1.0001, vNorm * (rows - 1)));
          const r0 = Math.floor(rFloat);
          const rf = rFloat - r0;

          for (let px = Math.max(0, Math.floor(nw.x)); px < Math.min(w, Math.ceil(se.x)); px += step) {
            const uNorm = (px - nw.x) / boxW;
            const cFloat = Math.max(0, Math.min(cols - 1.0001, uNorm * (cols - 1)));
            const c0 = Math.floor(cFloat);
            const cf = cFloat - c0;

            const v00 = valMatrix[r0][c0];
            const v01 = valMatrix[r0][c0 + 1];
            const v10 = valMatrix[r0 + 1][c0];
            const v11 = valMatrix[r0 + 1][c0 + 1];
            if ([v00, v01, v10, v11].some(v => v === null || v === undefined)) continue;

            const v0 = v00 + (v01 - v00) * cf;
            const v1 = v10 + (v11 - v10) * cf;
            const val = v0 + (v1 - v0) * rf;

            const [r, g, b, a] = colorForValue(field === 'precip' ? 'rain' : field, val);
            if (a === 0) continue;
            ctx.fillStyle = `rgba(${r},${g},${b},${(a / 255).toFixed(2)})`;
            ctx.fillRect(px, py, step, step);
          }
        }

        // Draw crisp station grid readouts + wind arrows
        ctx.globalAlpha = 0.92;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let r = 0; r < rows; r++) {
          const lat = south + (r / (rows - 1)) * (north - south);
          for (let c = 0; c < cols; c++) {
            const lon = west + (c / (cols - 1)) * (east - west);
            const val = valMatrix[r][c];
            if (val === null || val === undefined) continue;
            const pt = this._map.latLngToContainerPoint([lat, lon]);

            if (field === 'wind') {
              const deg = dirMatrix[r][c] || 0;
              const rad = ((deg + 180) * Math.PI) / 180;
              ctx.save();
              ctx.translate(pt.x, pt.y);
              ctx.rotate(rad);
              ctx.strokeStyle = '#00f0ff';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(0, 9);
              ctx.lineTo(0, -9);
              ctx.lineTo(-4, -4);
              ctx.moveTo(0, -9);
              ctx.lineTo(4, -4);
              ctx.stroke();
              ctx.restore();
            } else {
              const txt = field === 'rain' || field === 'precip' ? val.toFixed(1) : Math.round(val).toString();
              ctx.fillStyle = 'rgba(3, 7, 18, 0.72)';
              ctx.fillRect(pt.x - 16, pt.y - 9, 32, 18);
              ctx.fillStyle = '#f8fafc';
              ctx.fillText(txt, pt.x, pt.y);
            }
          }
        }
      }
    });
    return new Layer();
  }

  function createStationIcon() {
    return L.divIcon({
      className: 'custom-station-pin',
      html: `<div style="width:14px;height:14px;border-radius:50%;background:#00f0ff;border:2px solid #030712;box-shadow:0 0 14px #00f0ff;"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }

  function initMaps(station) {
    currentStation = station;

    // 1. Overview mini map
    if (!overviewMap && document.getElementById('overview-mini-map')) {
      overviewMap = L.map('overview-mini-map', { zoomControl: false, attributionControl: true })
        .setView([station.lat, station.lon], 6);
      createBaseTileLayer('dark').addTo(overviewMap);
      overviewMarker = L.marker([station.lat, station.lon], { icon: createStationIcon() }).addTo(overviewMap);
    }

    // 2. Main interactive weather map
    if (!mainMap && document.getElementById('main-weather-map')) {
      mainMap = L.map('main-weather-map', { zoomControl: true })
        .setView([station.lat, station.lon], 5);

      mainBaseLayers.dark = createBaseTileLayer('dark');
      mainBaseLayers.osm = createBaseTileLayer('osm');
      mainBaseLayers.dark.addTo(mainMap);

      mainMarker = L.marker([station.lat, station.lon], { icon: createStationIcon() }).addTo(mainMap);

      mainCanvasOverlay = createGridCanvasOverlay(
        () => mainGridData,
        () => mainActiveLayer,
        () => currentHourIdx,
        () => mainOpacity
      );
      mainCanvasOverlay.addTo(mainMap);

      mainMap.on('mousemove', (e) => {
        const el = document.getElementById('main-map-cursor');
        if (el) el.textContent = `Cursor: ${e.latlng.lat.toFixed(2)}°, ${e.latlng.lng.toFixed(2)}°`;
      });

      bindMainMapControls();
      updateLegend();
    }

    // 3. NWP Model spatial map
    if (!nwpMap && document.getElementById('nwp-spatial-map')) {
      nwpMap = L.map('nwp-spatial-map', { zoomControl: true })
        .setView([station.lat, station.lon], 5);
      createBaseTileLayer('dark').addTo(nwpMap);
      nwpMarker = L.marker([station.lat, station.lon], { icon: createStationIcon() }).addTo(nwpMap);
      nwpCanvasOverlay = createGridCanvasOverlay(
        () => nwpGridData,
        () => nwpField,
        () => currentHourIdx,
        () => 0.72
      );
      nwpCanvasOverlay.addTo(nwpMap);
      bindNwpMapControls();
    }
  }

  function bindMainMapControls() {
    document.getElementById('map-basemap-btns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.map-pill');
      if (!btn) return;
      const base = btn.dataset.base;
      if (base === mainActiveBase) return;
      mainMap.removeLayer(mainBaseLayers[mainActiveBase]);
      mainBaseLayers[base].addTo(mainMap);
      mainActiveBase = base;
      document.querySelectorAll('#map-basemap-btns .map-pill').forEach(b => b.classList.toggle('active', b === btn));
    });

    document.getElementById('map-overlay-btns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.map-pill');
      if (!btn) return;
      mainActiveLayer = btn.dataset.layer;
      document.querySelectorAll('#map-overlay-btns .map-pill').forEach(b => b.classList.toggle('active', b === btn));
      applyMainOverlay();
    });

    document.getElementById('map-opacity-slider')?.addEventListener('input', (e) => {
      mainOpacity = Number(e.target.value) / 100;
      document.getElementById('map-opacity-val').textContent = `${e.target.value}%`;
      if (mainWmsSatLayer) mainWmsSatLayer.setOpacity(mainOpacity);
      if (mainRadarLayer) mainRadarLayer.setOpacity(mainOpacity);
      if (mainCanvasOverlay) mainCanvasOverlay.redraw();
    });

    document.getElementById('map-recenter-btn')?.addEventListener('click', () => {
      mainMap.setView([currentStation.lat, currentStation.lon], 6);
    });

    document.getElementById('map-refresh-grid-btn')?.addEventListener('click', () => {
      sampleMainMapGrid();
    });

    document.getElementById('main-map-fullscreen-btn')?.addEventListener('click', () => {
      const wrap = document.getElementById('main-map-wrapper');
      if (!document.fullscreenElement) {
        wrap.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
      setTimeout(() => mainMap?.invalidateSize(), 350);
    });
  }

  function bindNwpMapControls() {
    document.getElementById('nwp-map-layer-btns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.mini-tab');
      if (!btn) return;
      nwpField = btn.dataset.field;
      document.querySelectorAll('#nwp-map-layer-btns .mini-tab').forEach(b => b.classList.toggle('active', b === btn));
      nwpCanvasOverlay?.redraw();
      updateNwpLegend();
    });
  }

  function updateLegend() {
    const meta = FIELD_META[mainActiveLayer] || FIELD_META.temp;
    const tEl = document.getElementById('main-legend-title');
    const gEl = document.getElementById('main-legend-gradient');
    const kEl = document.getElementById('main-legend-ticks');
    if (tEl) tEl.textContent = meta.title;
    if (gEl) gEl.style.background = meta.grad;
    if (kEl) kEl.innerHTML = meta.ticks.map(t => `<span>${t}</span>`).join('');
  }

  function updateNwpLegend() {
    const key = nwpField === 'precip' ? 'rain' : nwpField;
    const meta = FIELD_META[key] || FIELD_META.temp;
    const el = document.getElementById('nwp-map-legend');
    if (el) {
      el.innerHTML = `<span>${meta.title}</span><span>${meta.ticks[0]} → ${meta.ticks[meta.ticks.length - 1]}</span>`;
    }
  }

  function applyMainOverlay() {
    if (!mainMap) return;
    if (mainWmsSatLayer) { mainMap.removeLayer(mainWmsSatLayer); mainWmsSatLayer = null; }
    if (mainRadarLayer) { mainMap.removeLayer(mainRadarLayer); mainRadarLayer = null; }

    if (mainActiveLayer === 'satellite') {
      const useIodc = currentStation.lon > 35;
      const layerName = useIodc ? 'msg_iodc:ir108' : 'msg_fes:ir108';
      mainWmsSatLayer = L.tileLayer.wms(window.AetherConfig.EUMETSAT.wmsBase, {
        layers: `${layerName},${window.AetherConfig.EUMETSAT.overlays}`,
        format: 'image/png',
        transparent: true,
        opacity: mainOpacity,
        attribution: 'EUMETSAT EUMETView'
      }).addTo(mainMap);
    } else if (mainActiveLayer === 'radar') {
      if (rainViewerLatest) {
        mainRadarLayer = L.tileLayer(`${rainViewerLatest.host}${rainViewerLatest.path}/256/{z}/{x}/{y}/2/1_1.png`, {
          tileSize: 256,
          opacity: mainOpacity,
          attribution: 'RainViewer'
        }).addTo(mainMap);
      }
    }

    mainCanvasOverlay?.redraw();
    updateLegend();
  }

  async function sampleMainMapGrid() {
    if (!mainMap) return;
    try {
      const grid = await window.AetherAPI.fetchSpatialGrid(mainMap.getBounds(), currentModelId);
      mainGridData = grid;
      mainCanvasOverlay?.redraw();
    } catch (err) {
      console.warn('Spatial grid sample failed:', err);
    }
  }

  async function sampleNwpMapGrid(modelId) {
    currentModelId = modelId;
    if (!nwpMap) return;
    try {
      const grid = await window.AetherAPI.fetchSpatialGrid(nwpMap.getBounds(), modelId);
      nwpGridData = grid;
      nwpCanvasOverlay?.redraw();
      updateNwpLegend();
    } catch {
      nwpGridData = null;
      nwpCanvasOverlay?.redraw();
    }
  }

  function setStation(station) {
    currentStation = station;
    if (overviewMap) {
      overviewMap.setView([station.lat, station.lon], 6);
      overviewMarker?.setLatLng([station.lat, station.lon]);
    }
    if (mainMap) {
      mainMap.setView([station.lat, station.lon], 5);
      mainMarker?.setLatLng([station.lat, station.lon]);
      sampleMainMapGrid();
    }
    if (nwpMap) {
      nwpMap.setView([station.lat, station.lon], 5);
      nwpMarker?.setLatLng([station.lat, station.lon]);
      sampleNwpMapGrid(currentModelId);
    }
  }

  function setRainViewerData(rvData) {
    if (rvData?.radar?.past?.length) {
      const latest = rvData.radar.past[rvData.radar.past.length - 1];
      rainViewerLatest = { host: rvData.host, path: latest.path, time: latest.time };
      if (overviewMap) {
        if (overviewRadarLayer) overviewMap.removeLayer(overviewRadarLayer);
        overviewRadarLayer = L.tileLayer(`${rvData.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`, {
          tileSize: 256,
          opacity: 0.72,
          attribution: 'RainViewer'
        }).addTo(overviewMap);
      }
      if (mainActiveLayer === 'radar') applyMainOverlay();
    }
  }

  function setHourIndex(idx) {
    currentHourIdx = idx;
    mainCanvasOverlay?.redraw();
    nwpCanvasOverlay?.redraw();
  }

  function invalidateAll() {
    overviewMap?.invalidateSize();
    mainMap?.invalidateSize();
    nwpMap?.invalidateSize();
    setTimeout(() => {
      overviewMap?.invalidateSize();
      mainMap?.invalidateSize();
      nwpMap?.invalidateSize();
    }, 180);
  }

  return {
    initMaps,
    setStation,
    setRainViewerData,
    setHourIndex,
    sampleMainMapGrid,
    sampleNwpMapGrid,
    invalidateAll
  };
})();
