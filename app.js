/**
 * AETHERWX Main Application Controller
 */
(() => {
  const CFG = window.AetherConfig;
  const API = window.AetherAPI;
  const Charts = window.AetherCharts;
  const Maps = window.AetherMaps;
  const Sat = window.AetherSatellite;

  const state = {
    station: { ...CFG.DEFAULT_LOCATION },
    selectedModelId: 'ecmwf_ifs025',
    hourIdx: 0,
    timelinePlaying: false,
    timelineTimer: null,
    spaghettiMetric: 'temperature_2m',
    allowDemoArchive: false,
    forecast: null,
    modelResults: {},
    rainViewer: null,
    eumetsatCaps: null,
    settings: loadSettings()
  };

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem('aetherwx_settings') || '{}');
      return {
        tempUnit: saved.tempUnit || 'C',
        windUnit: saved.windUnit || 'kmh',
        pressUnit: saved.pressUnit || 'hPa',
        bgAnim: saved.bgAnim !== false,
        autoRefresh: saved.autoRefresh !== false
      };
    } catch {
      return { tempUnit: 'C', windUnit: 'kmh', pressUnit: 'hPa', bgAnim: true, autoRefresh: true };
    }
  }

  function saveSettings() {
    localStorage.setItem('aetherwx_settings', JSON.stringify(state.settings));
  }

  function getConverters() {
    const { tempUnit, windUnit, pressUnit } = state.settings;
    return {
      tempUnit: tempUnit === 'F' ? '°F' : '°C',
      windUnit: windUnit === 'ms' ? 'm/s' : windUnit === 'kt' ? 'kt' : 'km/h',
      pressUnit: pressUnit === 'inHg' ? 'inHg' : 'hPa',
      temp: (c) => {
        if (c === null || c === undefined) return null;
        return Number((tempUnit === 'F' ? (c * 9) / 5 + 32 : c).toFixed(1));
      },
      wind: (kmh) => {
        if (kmh === null || kmh === undefined) return null;
        if (windUnit === 'ms') return Number((kmh / 3.6).toFixed(1));
        if (windUnit === 'kt') return Number((kmh * 0.539957).toFixed(1));
        return Number(kmh.toFixed(1));
      },
      press: (hpa) => {
        if (hpa === null || hpa === undefined) return null;
        if (pressUnit === 'inHg') return Number((hpa * 0.02953).toFixed(2));
        return Number(hpa.toFixed(1));
      }
    };
  }

  function formatVal(v, suffix = '', digits = 1) {
    if (v === null || v === undefined || Number.isNaN(v)) return 'N/A';
    return `${Number(v).toFixed(digits)}${suffix}`;
  }

  function degToCompass(deg) {
    if (deg === null || deg === undefined) return '--';
    const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return `${dirs[Math.round(deg / 22.5) % 16]} (${Math.round(deg)}°)`;
  }

  function formatUtcShort(date) {
    if (!date) return 'Unavailable';
    return date.toISOString().replace('T', ' ').slice(0, 16) + 'Z';
  }

  /* ======================== INITIALIZATION ======================== */
  function init() {
    initBackgroundParticles();
    startUtcClock();
    populateModelDropdown();
    bindNavigation();
    bindSearch();
    bindTimeline();
    bindSettings();

    Sat.init();
    Maps.initMaps(state.station);

    refreshAllData();

    setInterval(() => {
      if (state.settings.autoRefresh) refreshAllData();
    }, 10 * 60 * 1000);
  }

  function startUtcClock() {
    const el = document.getElementById('utc-clock');
    const tick = () => {
      if (el) el.textContent = new Date().toISOString().slice(11, 19) + ' Z';
    };
    tick();
    setInterval(tick, 1000);
  }

  function populateModelDropdown() {
    const sel = document.getElementById('global-model-select');
    if (!sel) return;
    sel.innerHTML = CFG.NWP_MODELS.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    sel.value = state.selectedModelId;
    sel.addEventListener('change', (e) => {
      state.selectedModelId = e.target.value;
      renderAll();
      Maps.sampleNwpMapGrid(state.selectedModelId);
    });
  }

  function bindNavigation() {
    const sidebar = document.getElementById('sidebar');
    const switchSection = (sectionId) => {
      document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.section === sectionId));
      document.querySelectorAll('.view-section').forEach(s => s.classList.toggle('active', s.id === `section-${sectionId}`));
      sidebar?.classList.remove('open');
      Maps.invalidateAll();
      Sat.invalidate();
      if (sectionId === 'interactive-maps') {
        Maps.sampleMainMapGrid();
      }
      if (sectionId === 'nwp-models') {
        Maps.sampleNwpMapGrid(state.selectedModelId);
      }
    };

    document.getElementById('nav-menu')?.addEventListener('click', (e) => {
      const item = e.target.closest('.nav-item');
      if (item) switchSection(item.dataset.section);
    });

    document.querySelectorAll('[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => switchSection(btn.dataset.jump));
    });

    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => sidebar?.classList.add('open'));
    document.getElementById('mobile-close-btn')?.addEventListener('click', () => sidebar?.classList.remove('open'));
    document.getElementById('refresh-all-btn')?.addEventListener('click', refreshAllData);
  }

  function bindSearch() {
    const input = document.getElementById('city-search-input');
    const resultsBox = document.getElementById('search-results');
    const clearBtn = document.getElementById('search-clear-btn');
    let debounce = null;

    input?.addEventListener('input', (e) => {
      const q = e.target.value;
      clearBtn?.classList.toggle('hidden', !q);
      clearTimeout(debounce);
      if (q.trim().length < 2) {
        resultsBox?.classList.add('hidden');
        return;
      }
      debounce = setTimeout(async () => {
        try {
          const hits = await API.searchCities(q);
          if (!hits.length) {
            resultsBox.innerHTML = '<div class="search-item">No matching stations found</div>';
          } else {
            resultsBox.innerHTML = hits.map(c => `
              <button class="search-item" data-lat="${c.latitude}" data-lon="${c.longitude}"
                data-name="${c.name}" data-country="${c.country || ''}" data-tz="${c.timezone || 'UTC'}" data-elev="${c.elevation || 0}">
                <strong>${c.name}${c.admin1 ? ', ' + c.admin1 : ''}, ${c.country || ''}</strong>
                <span>${c.latitude.toFixed(2)}°, ${c.longitude.toFixed(2)}°</span>
              </button>
            `).join('');
          }
          resultsBox?.classList.remove('hidden');
        } catch {
          resultsBox?.classList.add('hidden');
        }
      }, 280);
    });

    clearBtn?.addEventListener('click', () => {
      input.value = '';
      clearBtn.classList.add('hidden');
      resultsBox?.classList.add('hidden');
    });

    resultsBox?.addEventListener('click', (e) => {
      const item = e.target.closest('.search-item');
      if (!item || !item.dataset.lat) return;
      selectLocation({
        name: item.dataset.name,
        country: item.dataset.country,
        lat: Number(item.dataset.lat),
        lon: Number(item.dataset.lon),
        timezone: item.dataset.tz,
        elevation: Number(item.dataset.elev || 0)
      });
      resultsBox.classList.add('hidden');
      input.value = `${item.dataset.name}, ${item.dataset.country}`;
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#search-box')) resultsBox?.classList.add('hidden');
    });

    document.querySelectorAll('.station-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.station-pill').forEach(p => p.classList.toggle('active', p === pill));
        selectLocation({
          name: pill.dataset.name,
          country: pill.dataset.country,
          lat: Number(pill.dataset.lat),
          lon: Number(pill.dataset.lon),
          timezone: pill.dataset.tz,
          elevation: 0
        });
      });
    });
  }

  function selectLocation(loc) {
    state.station = loc;
    document.querySelectorAll('.station-pill').forEach(p => {
      p.classList.toggle('active', p.dataset.name === loc.name);
    });
    Maps.setStation(loc);
    refreshLocationFeeds();
  }

  function bindTimeline() {
    const slider = document.getElementById('global-timeline-slider');
    const playBtn = document.getElementById('timeline-play-btn');

    slider?.addEventListener('input', (e) => {
      state.hourIdx = Number(e.target.value);
      updateTimelineReadout();
      Maps.setHourIndex(state.hourIdx);
      renderTimelineSensitiveViews();
    });

    playBtn?.addEventListener('click', () => {
      if (state.timelinePlaying) {
        state.timelinePlaying = false;
        clearInterval(state.timelineTimer);
        playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      } else {
        state.timelinePlaying = true;
        playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
        state.timelineTimer = setInterval(() => {
          state.hourIdx = (state.hourIdx + 1) % 48;
          if (slider) slider.value = String(state.hourIdx);
          updateTimelineReadout();
          Maps.setHourIndex(state.hourIdx);
          renderTimelineSensitiveViews();
        }, 700);
      }
    });

    document.getElementById('spaghetti-metric-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.mini-tab');
      if (!btn) return;
      state.spaghettiMetric = btn.dataset.metric;
      document.querySelectorAll('#spaghetti-metric-tabs .mini-tab').forEach(b => b.classList.toggle('active', b === btn));
      Charts.renderSpaghettiChart(getEffectiveModelResults(), getConverters(), state.spaghettiMetric);
    });

    document.getElementById('demo-archive-toggle')?.addEventListener('change', (e) => {
      state.allowDemoArchive = e.target.checked;
      renderAll();
    });
  }

  function bindSettings() {
    const tSel = document.getElementById('setting-temp-unit');
    const wSel = document.getElementById('setting-wind-unit');
    const pSel = document.getElementById('setting-press-unit');
    const bgChk = document.getElementById('setting-bg-anim');
    const refChk = document.getElementById('setting-auto-refresh');

    if (tSel) tSel.value = state.settings.tempUnit;
    if (wSel) wSel.value = state.settings.windUnit;
    if (pSel) pSel.value = state.settings.pressUnit;
    if (bgChk) bgChk.checked = state.settings.bgAnim;
    if (refChk) refChk.checked = state.settings.autoRefresh;

    tSel?.addEventListener('change', () => { state.settings.tempUnit = tSel.value; saveSettings(); renderAll(); });
    wSel?.addEventListener('change', () => { state.settings.windUnit = wSel.value; saveSettings(); renderAll(); });
    pSel?.addEventListener('change', () => { state.settings.pressUnit = pSel.value; saveSettings(); renderAll(); });
    bgChk?.addEventListener('change', () => { state.settings.bgAnim = bgChk.checked; saveSettings(); });
    refChk?.addEventListener('change', () => { state.settings.autoRefresh = refChk.checked; saveSettings(); });
  }

  /* ======================== DATA LOADING ======================== */
  async function refreshAllData() {
    const btn = document.getElementById('refresh-all-btn');
    btn?.classList.add('spinning');
    await Promise.all([
      refreshLocationFeeds(),
      refreshRemoteSensingFeeds()
    ]);
    btn?.classList.remove('spinning');
  }

  async function refreshLocationFeeds() {
    const syncEl = document.getElementById('telemetry-sync-text');
    if (syncEl) syncEl.textContent = `Syncing ${state.station.name}...`;

    try {
      const [forecast, models] = await Promise.all([
        API.fetchLocationForecast(state.station.lat, state.station.lon),
        API.fetchAllNineModels(state.station.lat, state.station.lon)
      ]);
      state.forecast = forecast;
      state.modelResults = models;
      if (forecast.elevation !== undefined) state.station.elevation = forecast.elevation;

      document.getElementById('prov-om-status').textContent = `ONLINE · Synced ${new Date().toISOString().slice(11, 19)}Z`;
      if (syncEl) syncEl.textContent = `Synced ${new Date().toISOString().slice(11, 16)}Z · 9 Models Queried`;

      renderAll();
      Maps.sampleNwpMapGrid(state.selectedModelId);
      Maps.sampleMainMapGrid();
    } catch (err) {
      console.error('Failed loading forecast feeds:', err);
      document.getElementById('prov-om-status').textContent = `ERROR: ${err.message}`;
      if (syncEl) syncEl.textContent = 'Open-Meteo Sync Error';
    }
  }

  async function refreshRemoteSensingFeeds() {
    try {
      const [caps, rv] = await Promise.all([
        API.fetchEumetsatCapabilities(),
        API.fetchRainViewerFrames()
      ]);
      state.eumetsatCaps = caps;
      state.rainViewer = rv;

      Sat.setCapabilities(caps);
      Maps.setRainViewerData(rv);

      document.getElementById('prov-eum-status').textContent = caps.online
        ? `ONLINE · Latest Frame ${caps.latestIso}`
        : `DEGRADED · ${caps.error}`;
      document.getElementById('prov-rv-status').textContent = rv?.radar?.past?.length
        ? `ONLINE · ${rv.radar.past.length} Past Frames Ready`
        : 'UNAVAILABLE';
    } catch (err) {
      console.warn('Remote sensing sync issue:', err);
    }
  }

  function getEffectiveModelResults() {
    const out = { ...state.modelResults };
    if (state.allowDemoArchive) {
      const ref = out['ecmwf_ifs025']?.status === 'live' ? out['ecmwf_ifs025'] : out['gfs_seamless'];
      CFG.NWP_MODELS.forEach(m => {
        if (out[m.id]?.status === 'discontinued') {
          const demo = API.buildDemoArchiveFallback(m, ref);
          if (demo) out[m.id] = demo;
        }
      });
    }
    return out;
  }

  /* ======================== RENDERING ======================== */
  function renderAll() {
    if (!state.forecast) return;
    updateStationRibbon();
    updateTimelineReadout();
    renderOverview();
    renderLiveWeather();
    renderNwpSection();
    renderComparisonSection();
    renderRainSection();
    renderSevereSection();
  }

  function renderTimelineSensitiveViews() {
    if (!state.forecast) return;
    renderOverviewTimelineFields();
    renderNwpInspector();
  }

  function updateStationRibbon() {
    const s = state.station;
    document.getElementById('active-city-name').textContent = `${s.name}${s.country ? ', ' + s.country : ''}`;
    const latStr = `${Math.abs(s.lat).toFixed(2)}°${s.lat >= 0 ? 'N' : 'S'}`;
    const lonStr = `${Math.abs(s.lon).toFixed(2)}°${s.lon >= 0 ? 'E' : 'W'}`;
    document.getElementById('active-coords').textContent = `${latStr}, ${lonStr}`;

    const eff = getEffectiveModelResults();
    const activeMod = eff[state.selectedModelId];
    const runStr = activeMod?.initTimeUtc ? formatUtcShort(activeMod.initTimeUtc) : 'Checking';
    const tzName = state.forecast?.timezone || s.timezone || 'UTC';
    let localNow = '--:--';
    try {
      localNow = new Intl.DateTimeFormat('en-GB', { timeZone: tzName, hour: '2-digit', minute: '2-digit' }).format(new Date());
    } catch { /* ignore */ }

    document.getElementById('active-station-meta').textContent =
      `Elevation: ${Math.round(s.elevation || 0)} m · Local (${tzName}): ${localNow} · ${activeMod?.model?.name || ''} Run: ${runStr}`;
  }

  function updateTimelineReadout() {
    const h = state.hourIdx;
    const tStr = state.forecast?.hourly?.time?.[h];
    const pretty = tStr ? tStr.replace('T', ' ') : '';
    document.getElementById('timeline-readout').textContent = `T+${String(h).padStart(2, '0')}h (${pretty})`;
  }

  function renderOverview() {
    const f = state.forecast;
    const c = f.current;
    const d = f.daily;
    const h = f.hourly;
    const conv = getConverters();
    const wmo = CFG.WMO_CODES[c.weather_code] || { desc: 'Variable', icon: 'fa-cloud' };

    document.getElementById('ov-temp').textContent = `${conv.temp(c.temperature_2m)}${conv.tempUnit}`;
    document.getElementById('ov-wx-icon').className = `fa-solid ${wmo.icon} hero-wx-icon`;
    document.getElementById('ov-wx-desc').textContent = wmo.desc;
    document.getElementById('ov-feels').textContent =
      `Feels like ${conv.temp(c.apparent_temperature)}${conv.tempUnit} · Dew Point ${conv.temp(h.dew_point_2m?.[0])}${conv.tempUnit}`;

    document.getElementById('ov-sunrise').textContent = d.sunrise?.[0]?.slice(11, 16) || '--:--';
    document.getElementById('ov-sunset').textContent = d.sunset?.[0]?.slice(11, 16) || '--:--';
    document.getElementById('ov-uv').textContent = formatVal(h.uv_index?.[0], '', 1);

    document.getElementById('ov-wind').textContent = `${conv.wind(c.wind_speed_10m)} ${conv.windUnit}`;
    document.getElementById('ov-wind-dir').textContent = degToCompass(c.wind_direction_10m);
    document.getElementById('ov-humidity').textContent = `${c.relative_humidity_2m}%`;
    document.getElementById('ov-cloud').textContent = `Cloud ${c.cloud_cover}%`;
    document.getElementById('ov-pressure').textContent = `${conv.press(c.pressure_msl)} ${conv.pressUnit}`;
    document.getElementById('ov-visibility').textContent = h.visibility?.[0] != null ? `${(h.visibility[0] / 1000).toFixed(1)} km` : 'N/A';
    document.getElementById('ov-precip-prob').textContent = `Rain Prob ${h.precipitation_probability?.[0] ?? 0}%`;

    document.getElementById('ov-chart-ts').textContent = `Updated ${c.time?.replace('T', ' ') || 'Live'}`;

    renderOverviewTimelineFields();
    Charts.renderOverview48h(f, conv);

    // 7-day outlook
    const sevenGrid = document.getElementById('ov-seven-day-grid');
    sevenGrid.innerHTML = d.time.slice(0, 7).map((dateStr, i) => {
      const dt = new Date(dateStr + 'T12:00:00');
      const dayName = i === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' });
      const code = CFG.WMO_CODES[d.weather_code[i]] || { icon: 'fa-cloud', desc: '' };
      return `
        <div class="day-card">
          <span class="day-name">${dayName}</span>
          <span class="day-date">${dateStr.slice(5)}</span>
          <i class="fa-solid ${code.icon} day-icon" title="${code.desc}"></i>
          <div class="day-temps">
            <strong>${conv.temp(d.temperature_2m_max[i])}°</strong>
            <span class="lo">${conv.temp(d.temperature_2m_min[i])}°</span>
          </div>
          <span class="day-rain"><i class="fa-solid fa-droplet"></i> ${d.precipitation_probability_max[i] ?? 0}%</span>
        </div>
      `;
    }).join('');
  }

  function renderOverviewTimelineFields() {
    const eff = getEffectiveModelResults();
    const mod = eff[state.selectedModelId];
    const conv = getConverters();
    const i = state.hourIdx;

    document.getElementById('ov-selected-model-tag').textContent = mod?.model?.name || state.selectedModelId;
    if (mod && (mod.status === 'live' || mod.status === 'demo')) {
      const mh = mod.hourly;
      document.getElementById('ov-z500').textContent = formatVal(mh.geopotential_height_500hPa?.[i], ' gpm', 0);
      document.getElementById('ov-t850').textContent = mh.temperature_850hPa?.[i] != null ? `${conv.temp(mh.temperature_850hPa[i])} ${conv.tempUnit}` : 'N/A';
      document.getElementById('ov-rh700').textContent = formatVal(mh.relative_humidity_700hPa?.[i], ' %', 0);
      document.getElementById('ov-cape').textContent = formatVal(mh.cape?.[i], ' J/kg', 0);
    } else {
      ['ov-z500', 'ov-t850', 'ov-rh700', 'ov-cape'].forEach(id => {
        document.getElementById(id).textContent = 'Unavailable';
      });
    }

    const stats = Charts.computeModelComparisonStats(eff);
    const sp = stats.spreads;
    const tSpread = sp.tMax ? `${conv.temp(sp.tMax.min)}–${conv.temp(sp.tMax.max)}${conv.tempUnit}` : 'N/A';
    const rSpread = sp.rain ? `${sp.rain.min.toFixed(1)}–${sp.rain.max.toFixed(1)} mm` : 'N/A';
    document.getElementById('ov-consensus-text').textContent =
      `${stats.liveCount}/9 live models reporting. 48h Tmax spread: ${tSpread}; 48h Rainfall spread: ${rSpread}.`;
  }

  function renderLiveWeather() {
    const f = state.forecast;
    const c = f.current;
    const h = f.hourly;
    const d = f.daily;
    const conv = getConverters();
    const wmo = CFG.WMO_CODES[c.weather_code] || { desc: 'Variable' };

    const kpis = [
      ['Temperature', `${conv.temp(c.temperature_2m)} ${conv.tempUnit}`, wmo.desc],
      ['Feels Like', `${conv.temp(c.apparent_temperature)} ${conv.tempUnit}`, 'Apparent thermal index'],
      ['Humidity', `${c.relative_humidity_2m}%`, `Cloud cover ${c.cloud_cover}%`],
      ['Wind Speed & Dir', `${conv.wind(c.wind_speed_10m)} ${conv.windUnit}`, degToCompass(c.wind_direction_10m)],
      ['Pressure (MSL)', `${conv.press(c.pressure_msl)} ${conv.pressUnit}`, 'Sea-level reduced'],
      ['Visibility', h.visibility?.[0] != null ? `${(h.visibility[0] / 1000).toFixed(1)} km` : 'N/A', 'Horizontal range'],
      ['Dew Point', `${conv.temp(h.dew_point_2m?.[0])} ${conv.tempUnit}`, 'Condensation threshold'],
      ['UV Index', formatVal(h.uv_index?.[0], '', 1), `Daily max ${formatVal(d.uv_index_max?.[0], '', 1)}`],
      ['Sunrise / Sunset', `${d.sunrise?.[0]?.slice(11, 16) || '--'} / ${d.sunset?.[0]?.slice(11, 16) || '--'}`, 'Local solar cycle'],
      ['Current Condition', wmo.desc, `Gusts ${conv.wind(c.wind_gusts_10m)} ${conv.windUnit}`]
    ];

    document.getElementById('live-kpi-grid').innerHTML = kpis.map(([lbl, val, sub]) => `
      <div class="kpi-box">
        <span>${lbl}</span>
        <strong>${val}</strong>
        <small>${sub}</small>
      </div>
    `).join('');

    Charts.renderLive48h(f, conv);
    Charts.renderDaily14d(f, conv);

    // 48h Hourly strip
    document.getElementById('hourly-strip').innerHTML = h.time.slice(0, 48).map((t, i) => {
      const code = CFG.WMO_CODES[h.weather_code[i]] || { icon: 'fa-cloud' };
      return `
        <div class="hour-pill ${i === state.hourIdx ? 'active-hour' : ''}">
          <div>${t.slice(11, 16)}</div>
          <i class="fa-solid ${code.icon}" style="color:#00f0ff;margin:4px 0;"></i>
          <strong>${conv.temp(h.temperature_2m[i])}°</strong>
          <div style="color:#60a5fa">${h.precipitation_probability[i] ?? 0}% · ${h.precipitation[i] ?? 0}mm</div>
        </div>
      `;
    }).join('');

    // 14-day table
    document.getElementById('daily-14d-list').innerHTML = d.time.map((dtStr, i) => {
      const code = CFG.WMO_CODES[d.weather_code[i]] || { icon: 'fa-cloud', desc: '' };
      return `
        <div class="daily-row">
          <strong>${dtStr}</strong>
          <span><i class="fa-solid ${code.icon}" style="color:#00f0ff;width:18px;"></i> ${code.desc}</span>
          <span>${conv.temp(d.temperature_2m_max[i])}° / ${conv.temp(d.temperature_2m_min[i])}°</span>
          <span style="color:#60a5fa">${d.precipitation_probability_max[i] ?? 0}%</span>
          <span>${formatVal(d.precipitation_sum[i], ' mm', 1)}</span>
        </div>
      `;
    }).join('');
  }

  /* ======================== 9 NWP MODELS ======================== */
  function renderNwpSection() {
    const eff = getEffectiveModelResults();
    const conv = getConverters();
    const i = state.hourIdx;

    const cardsHtml = CFG.NWP_MODELS.map(m => {
      const r = eff[m.id];
      const badge = r?.status === 'live'
        ? '<span class="data-badge live">LIVE</span>'
        : r?.status === 'demo'
          ? '<span class="data-badge demo">DEMO ARCHIVE</span>'
          : r?.status === 'out_of_domain'
            ? '<span class="data-badge warn">OUT OF DOMAIN</span>'
            : '<span class="data-badge warn">UNAVAILABLE</span>';

      const tVal = (r?.status === 'live' || r?.status === 'demo') && r.hourly.temperature_2m[i] != null
        ? `${conv.temp(r.hourly.temperature_2m[i])}${conv.tempUnit}` : 'N/A';
      const wVal = (r?.status === 'live' || r?.status === 'demo') && r.hourly.wind_speed_10m[i] != null
        ? `${conv.wind(r.hourly.wind_speed_10m[i])}` : 'N/A';
      const pVal = (r?.status === 'live' || r?.status === 'demo') && r.hourly.pressure_msl[i] != null
        ? `${conv.press(r.hourly.pressure_msl[i])}` : 'N/A';

      return `
        <div class="nwp-card ${m.id === state.selectedModelId ? 'selected' : ''}" data-model-id="${m.id}">
          <div class="nwp-card-top">
            <div>
              <div class="nwp-card-title" style="color:${m.color}">${m.name}</div>
              <div class="nwp-card-provider">${m.provider}</div>
            </div>
            ${badge}
          </div>
          <div class="nwp-card-specs">
            <span>Res: ${m.resolution}</span>
            <span>Range: ${m.range}</span>
          </div>
          <div class="nwp-card-metrics">
            <div><span>T2m</span><strong>${tVal}</strong></div>
            <div><span>Wind (${conv.windUnit})</span><strong>${wVal}</strong></div>
            <div><span>MSLP</span><strong>${pVal}</strong></div>
          </div>
        </div>
      `;
    }).join('');

    const gridEl = document.getElementById('nwp-cards-grid');
    gridEl.innerHTML = cardsHtml;
    gridEl.querySelectorAll('.nwp-card').forEach(card => {
      card.addEventListener('click', () => {
        state.selectedModelId = card.dataset.modelId;
        const dd = document.getElementById('global-model-select');
        if (dd) dd.value = state.selectedModelId;
        renderNwpSection();
        renderOverviewTimelineFields();
        Maps.sampleNwpMapGrid(state.selectedModelId);
      });
    });

    renderNwpInspector();
  }

  function renderNwpInspector() {
    const eff = getEffectiveModelResults();
    const r = eff[state.selectedModelId];
    if (!r) return;
    const m = r.model;
    const conv = getConverters();
    const i = state.hourIdx;

    document.getElementById('insp-provider').textContent = m.provider.toUpperCase();
    document.getElementById('insp-title').textContent = m.name;

    let actionHtml = '';
    if (r.status === 'out_of_domain') {
      actionHtml = `<button class="btn-sm" id="jump-arome-paris"><i class="fa-solid fa-plane"></i> Jump to Paris (Live AROME Domain)</button>`;
    }
    const statusBadge = r.status === 'live'
      ? '<span class="data-badge live">LIVE FEED</span>'
      : r.status === 'demo'
        ? '<span class="data-badge demo">DEMO ARCHIVE — NOT LIVE</span>'
        : `<span class="data-badge warn">${r.status.toUpperCase()}</span>`;

    document.getElementById('insp-badges').innerHTML = `${statusBadge} ${actionHtml}`;
    document.getElementById('jump-arome-paris')?.addEventListener('click', () => {
      selectLocation({ name: 'Paris', country: 'France', lat: 48.8566, lon: 2.3522, timezone: 'Europe/Paris', elevation: 35 });
    });

    document.getElementById('insp-meta-bar').innerHTML = `
      <span><strong>Resolution:</strong> ${m.resolution}</span>
      <span><strong>Range:</strong> ${m.range}</span>
      <span><strong>Init Run (UTC):</strong> ${formatUtcShort(r.initTimeUtc)}</span>
      <span><strong>Feed Note:</strong> ${r.statusReason}</span>
    `;

    const active = r.status === 'live' || r.status === 'demo';
    const mh = r.hourly;
    const valOrNa = (arr, fn) => (active && arr?.[i] != null) ? fn(arr[i]) : 'N/A';

    const params = [
      ['2m Temperature', valOrNa(mh.temperature_2m, v => `${conv.temp(v)} ${conv.tempUnit}`)],
      ['Precipitation', valOrNa(mh.precipitation, v => `${v.toFixed(2)} mm`)],
      ['Wind Speed (10m)', valOrNa(mh.wind_speed_10m, v => `${conv.wind(v)} ${conv.windUnit}`)],
      ['Wind Direction', valOrNa(mh.wind_direction_10m, v => degToCompass(v))],
      ['MSLP Pressure', valOrNa(mh.pressure_msl, v => `${conv.press(v)} ${conv.pressUnit}`)],
      ['500 hPa Geopotential', valOrNa(mh.geopotential_height_500hPa, v => `${Math.round(v)} gpm`)],
      ['850 hPa Temperature', valOrNa(mh.temperature_850hPa, v => `${conv.temp(v)} ${conv.tempUnit}`)],
      ['700 hPa Rel. Humidity', valOrNa(mh.relative_humidity_700hPa, v => `${Math.round(v)} %`)],
      ['CAPE (Instability)', valOrNa(mh.cape, v => `${Math.round(v)} J/kg`)],
      ['Cloud Cover / Snow', `${valOrNa(mh.cloud_cover, v => `${Math.round(v)}%`)} · ${valOrNa(mh.snowfall, v => `${v.toFixed(1)}cm`)}`]
    ];

    document.getElementById('insp-params-grid').innerHTML = params.map(([k, v]) => `
      <div class="insp-param"><span>${k}</span><strong>${v}</strong></div>
    `).join('');

    document.getElementById('insp-profile-ts').textContent = `Init ${formatUtcShort(r.initTimeUtc)}`;
    Charts.renderNwpProfile(r, conv);
  }

  /* ======================== COMPARISON ENGINE ======================== */
  function renderComparisonSection() {
    const eff = getEffectiveModelResults();
    const conv = getConverters();
    const stats = Charts.renderComparisonCharts(eff, conv, state.spaghettiMetric);

    document.getElementById('comp-models-active-count').textContent = `${stats.liveCount} / 9 Live (+ Demo if enabled)`;

    const sp = stats.spreads;
    const agreeBadge = (spread, lowThresh, modThresh) => {
      if (spread === null) return '<span class="agree-level agree-mod">INSUFFICIENT DATA</span>';
      if (spread <= lowThresh) return '<span class="agree-level agree-high">HIGH AGREEMENT</span>';
      if (spread <= modThresh) return '<span class="agree-level agree-mod">MODERATE SPREAD</span>';
      return '<span class="agree-level agree-low">STRONG DIVERGENCE</span>';
    };

    const cards = [
      {
        title: 'Max Temperature Spread',
        badge: agreeBadge(sp.tMax?.spread ?? null, 1.8, 3.8),
        body: sp.tMax
          ? `Range: ${conv.temp(sp.tMax.min)} to ${conv.temp(sp.tMax.max)} ${conv.tempUnit} (Δ ${sp.tMax.spread.toFixed(1)}°C across ${sp.tMax.count} models).`
          : 'Insufficient live models.'
      },
      {
        title: '48h Rainfall Accumulation',
        badge: agreeBadge(sp.rain?.spread ?? null, 3.0, 12.0),
        body: sp.rain
          ? `Range: ${sp.rain.min.toFixed(1)} to ${sp.rain.max.toFixed(1)} mm (mean ${sp.rain.mean.toFixed(1)} mm).`
          : 'Insufficient live models.'
      },
      {
        title: 'Peak Wind Speed Spread',
        badge: agreeBadge(sp.wind?.spread ?? null, 6.0, 14.0),
        body: sp.wind
          ? `Range: ${conv.wind(sp.wind.min)} to ${conv.wind(sp.wind.max)} ${conv.windUnit}.`
          : 'Insufficient live models.'
      },
      {
        title: 'Storm / CAPE Instability',
        badge: agreeBadge(sp.cape?.spread ?? null, 250, 700),
        body: sp.cape
          ? `Peak CAPE across reporting models spans ${Math.round(sp.cape.min)}–${Math.round(sp.cape.max)} J/kg. No unverified model winner declared.`
          : 'CAPE only published by subset of models.'
      }
    ];

    document.getElementById('agreement-cards-grid').innerHTML = cards.map(c => `
      <div class="agree-card">
        ${c.badge}
        <h4>${c.title}</h4>
        <p style="font-size:0.78rem;color:#94a3b8;margin-top:4px;">${c.body}</p>
      </div>
    `).join('');

    const tbody = document.querySelector('#comp-summary-table tbody');
    if (tbody) {
      tbody.innerHTML = stats.rows.map(row => {
        const st = row.result?.status || 'unavailable';
        const stLabel = st === 'live' ? 'LIVE' : st === 'demo' ? 'DEMO ARCHIVE' : st.toUpperCase();
        return `
          <tr>
            <td style="color:${row.model.color};font-weight:700;">${row.model.name}</td>
            <td>${stLabel}</td>
            <td>${formatUtcShort(row.result?.initTimeUtc)}</td>
            <td>${row.active ? `${conv.temp(row.tMin)} / ${conv.temp(row.tMax)} ${conv.tempUnit}` : 'N/A'}</td>
            <td>${row.active && row.rainSum != null ? `${row.rainSum.toFixed(1)} mm` : 'N/A'}</td>
            <td>${row.active && row.windMax != null ? `${conv.wind(row.windMax)} ${conv.windUnit}` : 'N/A'}</td>
            <td>${row.active && row.pressMean != null ? `${conv.press(row.pressMean)} ${conv.pressUnit}` : 'N/A'}</td>
            <td>${row.active && row.capeMax != null ? `${Math.round(row.capeMax)} J/kg` : 'N/A'}</td>
            <td>${row.active && row.snowSum != null ? `${row.snowSum.toFixed(1)} cm` : 'N/A'}</td>
          </tr>
        `;
      }).join('');
    }
  }

  /* ======================== RAIN & SEVERE WEATHER ======================== */
  function renderRainSection() {
    const f = state.forecast;
    const h = f.hourly;
    const total48h = h.precipitation.slice(0, 48).reduce((a, b) => a + (b || 0), 0);
    const maxProb = Math.max(...h.precipitation_probability.slice(0, 48).map(v => v || 0));
    const maxRate = Math.max(...h.precipitation.slice(0, 48).map(v => v || 0));
    const snow48h = h.snowfall.slice(0, 48).reduce((a, b) => a + (b || 0), 0);

    document.getElementById('rain-kpi-grid').innerHTML = [
      ['48h Expected Rain', `${total48h.toFixed(1)} mm`, 'Primary NWP blend'],
      ['Peak Rain Probability', `${maxProb}%`, 'Next 48 hours'],
      ['Peak Hourly Intensity', `${maxRate.toFixed(1)} mm/h`, maxRate > 7.5 ? 'Heavy rate detected' : 'Light/moderate'],
      ['48h Snowfall', `${snow48h.toFixed(1)} cm`, 'Frozen precipitation']
    ].map(([l, v, s]) => `
      <div class="kpi-box"><span>${l}</span><strong>${v}</strong><small>${s}</small></div>
    `).join('');

    Charts.renderRainCharts(f, getEffectiveModelResults());
  }

  function renderSevereSection() {
    const f = state.forecast;
    const h = f.hourly;
    const conv = getConverters();
    const maxCape = Math.max(...h.cape.slice(0, 48).map(v => v || 0));
    const maxGust = Math.max(...h.wind_gusts_10m.slice(0, 48).map(v => v || 0));
    const maxRainHr = Math.max(...h.precipitation.slice(0, 48).map(v => v || 0));
    const minVisKm = Math.min(...h.visibility.slice(0, 48).map(v => (v != null ? v / 1000 : 99)));
    const maxTemp = Math.max(...h.temperature_2m.slice(0, 48));

    const advisories = [];
    if (maxCape >= 1000) advisories.push({ sev: 'high', title: 'High Convective Instability (CAPE)', desc: `Peak CAPE reaches ${Math.round(maxCape)} J/kg over the next 48h — elevated potential for deep convection.` });
    else if (maxCape >= 300) advisories.push({ sev: 'mod', title: 'Moderate Convective Instability', desc: `CAPE peaks near ${Math.round(maxCape)} J/kg; monitor satellite RDT cells if moisture triggers.` });
    else advisories.push({ sev: 'low', title: 'Low Convective Potential', desc: `Peak CAPE remains low (${Math.round(maxCape)} J/kg) over the next 48 hours.` });

    if (maxGust >= 65) advisories.push({ sev: 'high', title: 'Strong Wind Gust Threshold', desc: `Peak 10m gusts reach ${conv.wind(maxGust)} ${conv.windUnit}.` });
    else if (maxGust >= 40) advisories.push({ sev: 'mod', title: 'Breezy / Moderate Gusts', desc: `Peak gusts up to ${conv.wind(maxGust)} ${conv.windUnit}.` });
    else advisories.push({ sev: 'low', title: 'Benign Boundary Layer Winds', desc: `Peak gusts remain below ${conv.wind(maxGust)} ${conv.windUnit}.` });

    if (maxRainHr >= 10) advisories.push({ sev: 'high', title: 'Heavy Hourly Rainfall Signal', desc: `Peak hourly QPF reaches ${maxRainHr.toFixed(1)} mm/h.` });
    else advisories.push({ sev: 'low', title: 'No Extreme Hourly Rainfall Signal', desc: `Maximum hourly QPF is ${maxRainHr.toFixed(1)} mm/h.` });

    if (minVisKm < 1.5) advisories.push({ sev: 'mod', title: 'Reduced Visibility / Fog Risk', desc: `Forecast visibility drops to ${minVisKm.toFixed(1)} km — check dew point depression and EUMETSAT Fog RGB.` });
    else if (maxTemp >= 40) advisories.push({ sev: 'high', title: 'Extreme Heat Threshold', desc: `Forecast 2m temperature reaches ${conv.temp(maxTemp)} ${conv.tempUnit}.` });
    else advisories.push({ sev: 'low', title: 'Visibility & Thermal Regime Normal', desc: `Minimum visibility ${minVisKm.toFixed(1)} km; max temperature ${conv.temp(maxTemp)} ${conv.tempUnit}.` });

    const activeCount = advisories.filter(a => a.sev !== 'low').length;
    const badge = document.getElementById('nav-alert-badge');
    if (badge) {
      badge.textContent = String(activeCount);
      badge.classList.toggle('hidden', activeCount === 0);
    }

    document.getElementById('severe-alerts-grid').innerHTML = advisories.map(a => `
      <div class="alert-card sev-${a.sev}">
        <div class="alert-card-head">
          <h4>${a.title}</h4>
          <span class="data-badge ${a.sev === 'high' ? 'warn' : a.sev === 'mod' ? 'info' : 'live'}">${a.sev.toUpperCase()}</span>
        </div>
        <p>${a.desc}</p>
      </div>
    `).join('');

    const eff = getEffectiveModelResults();
    Charts.renderSevereCharts(f, eff[state.selectedModelId], conv);
  }

  /* ======================== BACKGROUND PARTICLES ======================== */
  function initBackgroundParticles() {
    const canvas = document.getElementById('atmos-bg-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    window.addEventListener('resize', () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    });

    const particles = Array.from({ length: 58 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 0.25 + Math.random() * 0.55,
      vy: (Math.random() - 0.5) * 0.22,
      r: 1 + Math.random() * 1.8,
      a: 0.15 + Math.random() * 0.4
    }));

    function frame() {
      ctx.clearRect(0, 0, w, h);
      if (state.settings.bgAnim) {
        particles.forEach(p => {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x > w) p.x = 0;
          if (p.y < 0) p.y = h;
          if (p.y > h) p.y = 0;
          ctx.fillStyle = `rgba(0, 240, 255, ${p.a})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      requestAnimationFrame(frame);
    }
    frame();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
