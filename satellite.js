/**
 * AETHERWX EUMETSAT Satellite Imagery Operations Module
 * Integrates live EUMETSAT EUMETView WMS (Full Disk, Europe & Africa, IODC South Asia)
 * with animation playback, real ISO8601 TIME timestamps, and zoom/pan controls.
 */
window.AetherSatellite = (() => {
  let region = 'fulldisk'; // 'fulldisk' | 'europe_africa' | 'iodc_asia'
  let channel = 'ir108';
  let frames = [];
  let frameIndex = 11;
  let playing = false;
  let playTimer = null;

  // Full-disk pan/zoom state
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let dragging = false;
  let dragStart = { x: 0, y: 0 };

  // Regional Leaflet WMS map
  let satMap = null;
  let satWmsLayer = null;

  function init() {
    bindControls();
  }

  function bindControls() {
    document.getElementById('sat-region-btns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sat-chip');
      if (!btn) return;
      region = btn.dataset.region;
      document.querySelectorAll('#sat-region-btns .sat-chip').forEach(b => b.classList.toggle('active', b === btn));
      renderFrame();
    });

    document.getElementById('sat-channel-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sat-channel-btn');
      if (!btn) return;
      channel = btn.dataset.channel;
      document.querySelectorAll('#sat-channel-list .sat-channel-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderFrame();
    });

    document.getElementById('sat-time-slider')?.addEventListener('input', (e) => {
      frameIndex = Number(e.target.value);
      renderFrame();
    });

    document.getElementById('sat-play-btn')?.addEventListener('click', togglePlay);
    document.getElementById('sat-speed-select')?.addEventListener('change', () => {
      if (playing) {
        stopPlay();
        startPlay();
      }
    });

    // Zoom / Pan / Reset / Fullscreen
    document.getElementById('sat-zoom-in')?.addEventListener('click', () => {
      if (region === 'fulldisk') {
        scale = Math.min(4.5, scale + 0.35);
        applyDiskTransform();
      } else {
        satMap?.zoomIn();
      }
    });
    document.getElementById('sat-zoom-out')?.addEventListener('click', () => {
      if (region === 'fulldisk') {
        scale = Math.max(0.8, scale - 0.35);
        applyDiskTransform();
      } else {
        satMap?.zoomOut();
      }
    });
    document.getElementById('sat-reset-view')?.addEventListener('click', () => {
      if (region === 'fulldisk') {
        scale = 1; panX = 0; panY = 0;
        applyDiskTransform();
      } else {
        centerRegionalMap();
      }
    });
    document.getElementById('sat-fullscreen-btn')?.addEventListener('click', () => {
      const frame = document.querySelector('.sat-viewer-panel');
      if (!document.fullscreenElement) frame?.requestFullscreen?.();
      else document.exitFullscreen?.();
      setTimeout(() => satMap?.invalidateSize(), 300);
    });

    // Pan & wheel zoom on Full Disk stage
    const stage = document.getElementById('sat-disk-stage');
    if (stage) {
      stage.addEventListener('mousedown', (e) => {
        dragging = true;
        dragStart = { x: e.clientX - panX, y: e.clientY - panY };
      });
      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        panX = e.clientX - dragStart.x;
        panY = e.clientY - dragStart.y;
        applyDiskTransform();
      });
      window.addEventListener('mouseup', () => { dragging = false; });
      stage.addEventListener('wheel', (e) => {
        if (region !== 'fulldisk') return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.18 : -0.18;
        scale = Math.max(0.8, Math.min(4.5, scale + delta));
        applyDiskTransform();
      }, { passive: false });
    }
  }

  function applyDiskTransform() {
    const img = document.getElementById('sat-disk-img');
    if (img) {
      img.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    }
  }

  function setCapabilities(capData) {
    frames = capData?.frames || [];
    const slider = document.getElementById('sat-time-slider');
    if (slider && frames.length) {
      slider.max = String(frames.length - 1);
      frameIndex = frames.length - 1;
      slider.value = String(frameIndex);
    }
    const ticks = document.getElementById('sat-frame-ticks');
    if (ticks && frames.length) {
      const first = frames[0].slice(11, 16) + 'Z';
      const mid = frames[Math.floor(frames.length / 2)].slice(11, 16) + 'Z';
      const last = frames[frames.length - 1].slice(11, 16) + 'Z';
      ticks.innerHTML = `<span>${first}</span><span>${mid}</span><span>${last} (Latest)</span>`;
    }
    const badge = document.getElementById('sat-status-badge');
    if (badge) {
      badge.textContent = capData.online ? 'LIVE EUMETVIEW WMS' : 'FALLBACK TIMESTAMP';
    }
    renderFrame();
  }

  function centerRegionalMap() {
    if (!satMap) return;
    if (region === 'europe_africa') satMap.setView([20, 14], 3);
    else if (region === 'iodc_asia') satMap.setView([26, 68], 4);
  }

  function ensureRegionalMap() {
    if (!satMap && document.getElementById('sat-leaflet-map')) {
      satMap = L.map('sat-leaflet-map', { zoomControl: false, minZoom: 2, maxZoom: 8 })
        .setView([20, 14], 3);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        className: 'dark-ops-tiles',
        attribution: '&copy; OpenStreetMap'
      }).addTo(satMap);
    }
  }

  function renderFrame() {
    const cfg = window.AetherConfig.EUMETSAT;
    const chObj = cfg.channels[channel] || cfg.channels.ir108;
    const isIodc = region === 'iodc_asia';
    const layerId = isIodc ? chObj.iodcLayer : chObj.fesLayer;
    const isoTime = frames[frameIndex] || '';

    document.getElementById('sat-active-layer-id').textContent = layerId;
    document.getElementById('sat-frame-timestamp').textContent = isoTime || 'Latest Available';

    const regionLabel = region === 'fulldisk'
      ? 'Meteosat Full Disk (0°)'
      : region === 'europe_africa'
        ? 'Europe & Africa Sector'
        : 'IODC Indian Ocean / South Asia';
    document.getElementById('sat-viewer-title').textContent = `${regionLabel} — ${chObj.label}`;

    const diskStage = document.getElementById('sat-disk-stage');
    const mapDiv = document.getElementById('sat-leaflet-map');
    const hint = document.getElementById('sat-hint');

    if (region === 'fulldisk') {
      mapDiv?.classList.add('hidden');
      diskStage?.classList.remove('hidden');
      if (hint) hint.textContent = 'Drag to pan · Scroll / buttons to zoom (Geostationary Full Disk)';

      const img = document.getElementById('sat-disk-img');
      const loader = document.getElementById('sat-loading-overlay');
      if (loader) loader.classList.remove('hidden');

      const params = new URLSearchParams({
        service: 'WMS',
        version: '1.3.0',
        request: 'GetMap',
        layers: `${layerId},${cfg.overlays}`,
        bbox: '-5600000,-5600000,5600000,5600000',
        width: '1100',
        height: '1100',
        crs: 'AUTO:97004,9001,0,0',
        styles: '',
        format: 'image/png',
        transparent: 'true'
      });
      if (isoTime) params.set('time', isoTime);

      const url = `${cfg.wmsBase}?${params.toString()}`;
      if (img) {
        img.onload = () => loader?.classList.add('hidden');
        img.onerror = () => {
          loader?.classList.add('hidden');
        };
        img.src = url;
      }
    } else {
      diskStage?.classList.add('hidden');
      mapDiv?.classList.remove('hidden');
      if (hint) hint.textContent = 'Interactive Leaflet WMS — Drag to pan · Scroll / buttons to zoom';

      ensureRegionalMap();
      setTimeout(() => {
        satMap?.invalidateSize();
        centerRegionalMap();
      }, 60);

      if (satWmsLayer && satMap) {
        satMap.removeLayer(satWmsLayer);
      }
      if (satMap) {
        const wmsOpts = {
          layers: `${layerId},${cfg.overlays}`,
          format: 'image/png',
          transparent: true,
          opacity: 0.92,
          attribution: 'EUMETSAT EUMETView'
        };
        if (isoTime) wmsOpts.time = isoTime;
        satWmsLayer = L.tileLayer.wms(cfg.wmsBase, wmsOpts).addTo(satMap);
      }
    }
  }

  function togglePlay() {
    if (playing) stopPlay();
    else startPlay();
  }

  function startPlay() {
    if (!frames.length) return;
    playing = true;
    const btn = document.getElementById('sat-play-btn');
    if (btn) btn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause';
    const intervalMs = Number(document.getElementById('sat-speed-select')?.value || 750);

    playTimer = setInterval(() => {
      frameIndex = (frameIndex + 1) % frames.length;
      const slider = document.getElementById('sat-time-slider');
      if (slider) slider.value = String(frameIndex);
      renderFrame();
    }, intervalMs);
  }

  function stopPlay() {
    playing = false;
    clearInterval(playTimer);
    playTimer = null;
    const btn = document.getElementById('sat-play-btn');
    if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i> Play Loop';
  }

  function invalidate() {
    setTimeout(() => satMap?.invalidateSize(), 150);
  }

  return {
    init,
    setCapabilities,
    renderFrame,
    invalidate
  };
})();
