/**
 * AETHERWX Chart.js Visualization & Multi-Model Agreement Engine
 */
window.AetherCharts = (() => {
  const instances = {};

  const BASE_SCALES = {
    x: {
      ticks: { color: '#94a3b8', font: { family: "'JetBrains Mono', monospace", size: 10 }, maxTicksLimit: 10 },
      grid: { color: 'rgba(148, 163, 184, 0.08)' }
    },
    y: {
      ticks: { color: '#94a3b8', font: { family: "'JetBrains Mono', monospace", size: 10 } },
      grid: { color: 'rgba(148, 163, 184, 0.08)' }
    }
  };

  function makeChart(canvasId, config) {
    const el = document.getElementById(canvasId);
    if (!el) return null;
    if (instances[canvasId]) {
      instances[canvasId].destroy();
    }
    instances[canvasId] = new Chart(el.getContext('2d'), config);
    return instances[canvasId];
  }

  function shortHourLabel(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr.endsWith('Z') ? isoStr : isoStr + 'Z');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${dd}d ${hh}Z`;
  }

  function localHourLabel(isoStr) {
    if (!isoStr) return '';
    return isoStr.slice(11, 16);
  }

  /** Overview 48h Temp & Precip chart */
  function renderOverview48h(forecast, conv) {
    const h = forecast.hourly;
    const labels = h.time.slice(0, 48).map((t, i) => i % 3 === 0 ? `${t.slice(8, 10)}/${t.slice(11, 16)}` : t.slice(11, 16));
    const temps = h.temperature_2m.slice(0, 48).map(v => conv.temp(v));
    const precip = h.precipitation.slice(0, 48);

    makeChart('chart-overview-48h', {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: `Temp (${conv.tempUnit})`,
            data: temps,
            borderColor: '#00f0ff',
            backgroundColor: 'rgba(0, 240, 255, 0.14)',
            borderWidth: 2.2,
            tension: 0.35,
            fill: true,
            pointRadius: 0,
            yAxisID: 'y'
          },
          {
            type: 'bar',
            label: 'Precip (mm)',
            data: precip,
            backgroundColor: 'rgba(41, 121, 255, 0.6)',
            borderRadius: 4,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1', font: { size: 11 } } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left', title: { display: true, text: conv.tempUnit, color: '#00f0ff' } },
          y1: { ...BASE_SCALES.y, position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'mm', color: '#60a5fa' } }
        }
      }
    });
  }

  /** Live Weather 48h Temp, Dew Point & Rain Probability */
  function renderLive48h(forecast, conv) {
    const h = forecast.hourly;
    const labels = h.time.slice(0, 48).map(t => `${t.slice(8, 10)}d ${localHourLabel(t)}`);

    makeChart('chart-live-48h', {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Temperature (${conv.tempUnit})`,
            data: h.temperature_2m.slice(0, 48).map(v => conv.temp(v)),
            borderColor: '#00f0ff',
            tension: 0.35,
            borderWidth: 2.3,
            pointRadius: 0,
            yAxisID: 'y'
          },
          {
            label: `Dew Point (${conv.tempUnit})`,
            data: h.dew_point_2m.slice(0, 48).map(v => conv.temp(v)),
            borderColor: '#8b5cf6',
            borderDash: [5, 4],
            tension: 0.35,
            borderWidth: 1.8,
            pointRadius: 0,
            yAxisID: 'y'
          },
          {
            label: 'Rain Prob (%)',
            data: h.precipitation_probability.slice(0, 48),
            borderColor: '#2979ff',
            backgroundColor: 'rgba(41, 121, 255, 0.14)',
            fill: true,
            tension: 0.3,
            borderWidth: 1.5,
            pointRadius: 0,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left' },
          y1: { ...BASE_SCALES.y, position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  /** 14-Day Daily Temp Envelope + Precip Probability */
  function renderDaily14d(forecast, conv) {
    const d = forecast.daily;
    const labels = d.time.map(t => t.slice(5));
    makeChart('chart-daily-14d', {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Max (${conv.tempUnit})`,
            data: d.temperature_2m_max.map(v => conv.temp(v)),
            borderColor: '#f59e0b',
            tension: 0.3,
            borderWidth: 2.2
          },
          {
            label: `Min (${conv.tempUnit})`,
            data: d.temperature_2m_min.map(v => conv.temp(v)),
            borderColor: '#00f0ff',
            tension: 0.3,
            borderWidth: 2.2
          },
          {
            type: 'bar',
            label: 'Rain Prob Max (%)',
            data: d.precipitation_probability_max,
            backgroundColor: 'rgba(41, 121, 255, 0.38)',
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left' },
          y1: { ...BASE_SCALES.y, position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  /** Single NWP Model 48h Upper-Air & Surface Profile */
  function renderNwpProfile(modelData, conv) {
    if (!modelData || (modelData.status !== 'live' && modelData.status !== 'demo')) {
      makeChart('chart-nwp-profile', {
        type: 'line',
        data: { labels: ['No Data'], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            title: { display: true, text: modelData?.statusReason || 'Unavailable', color: '#94a3b8' }
          }
        }
      });
      return;
    }

    const h = modelData.hourly;
    const labels = modelData.times.map(shortHourLabel);

    makeChart('chart-nwp-profile', {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `2m Temp (${conv.tempUnit})`,
            data: h.temperature_2m.map(v => v !== null ? conv.temp(v) : null),
            borderColor: '#00f0ff',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 0,
            yAxisID: 'y'
          },
          {
            label: `850 hPa Temp (${conv.tempUnit})`,
            data: h.temperature_850hPa.map(v => v !== null ? conv.temp(v) : null),
            borderColor: '#8b5cf6',
            borderDash: [4, 4],
            borderWidth: 1.8,
            tension: 0.3,
            pointRadius: 0,
            yAxisID: 'y'
          },
          {
            label: '500 hPa Height (gpm)',
            data: h.geopotential_height_500hPa,
            borderColor: '#f59e0b',
            borderWidth: 1.8,
            tension: 0.3,
            pointRadius: 0,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1', font: { size: 11 } } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left' },
          y1: { ...BASE_SCALES.y, position: 'right', grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  /** Compute objective agreement & divergence stats across active models */
  function computeModelComparisonStats(modelResults) {
    const models = window.AetherConfig.NWP_MODELS;
    const rows = models.map(m => {
      const r = modelResults[m.id];
      const active = r && (r.status === 'live' || r.status === 'demo');
      if (!active) return { model: m, result: r, active: false };

      const clean = (arr) => (arr || []).filter(v => v !== null && v !== undefined);
      const temps = clean(r.hourly.temperature_2m);
      const rains = clean(r.hourly.precipitation);
      const winds = clean(r.hourly.wind_speed_10m);
      const press = clean(r.hourly.pressure_msl);
      const capes = clean(r.hourly.cape);
      const snows = clean(r.hourly.snowfall);

      return {
        model: m,
        result: r,
        active: true,
        tMin: temps.length ? Math.min(...temps) : null,
        tMax: temps.length ? Math.max(...temps) : null,
        rainSum: rains.length ? rains.reduce((a, b) => a + b, 0) : null,
        windMax: winds.length ? Math.max(...winds) : null,
        windMean: winds.length ? winds.reduce((a, b) => a + b, 0) / winds.length : null,
        pressMean: press.length ? press.reduce((a, b) => a + b, 0) / press.length : null,
        capeMax: capes.length ? Math.max(...capes) : null,
        snowSum: snows.length ? snows.reduce((a, b) => a + b, 0) : null
      };
    });

    const liveRows = rows.filter(r => r.active && !r.result.isDemo);
    const spreadOf = (vals) => {
      const v = vals.filter(x => x !== null && x !== undefined);
      if (v.length < 2) return null;
      return {
        min: Math.min(...v),
        max: Math.max(...v),
        spread: Math.max(...v) - Math.min(...v),
        mean: v.reduce((a, b) => a + b, 0) / v.length,
        count: v.length
      };
    };

    return {
      rows,
      liveCount: liveRows.length,
      spreads: {
        tMax: spreadOf(liveRows.map(r => r.tMax)),
        tMin: spreadOf(liveRows.map(r => r.tMin)),
        rain: spreadOf(liveRows.map(r => r.rainSum)),
        wind: spreadOf(liveRows.map(r => r.windMax)),
        pressure: spreadOf(liveRows.map(r => r.pressMean)),
        cape: spreadOf(liveRows.map(r => r.capeMax))
      }
    };
  }

  /** Render the 4 Model Comparison Engine Bar/Mixed Charts + Spaghetti */
  function renderComparisonCharts(modelResults, conv, spaghettiMetric = 'temperature_2m') {
    const stats = computeModelComparisonStats(modelResults);
    const activeRows = stats.rows.filter(r => r.active);
    const labels = activeRows.map(r => r.result.isDemo ? `${r.model.name} (DEMO)` : r.model.name);
    const colors = activeRows.map(r => r.model.color);

    // 1. Rainfall Accumulation
    makeChart('chart-comp-rain', {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: '48h Total Rainfall (mm)',
          data: activeRows.map(r => r.rainSum !== null ? Number(r.rainSum.toFixed(1)) : 0),
          backgroundColor: colors.map(c => c + 'bb'),
          borderColor: colors,
          borderWidth: 1.5,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: BASE_SCALES.x, y: { ...BASE_SCALES.y, beginAtZero: true } }
      }
    });

    // 2. Max & Min Temp
    makeChart('chart-comp-temp', {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: `Max Temp (${conv.tempUnit})`,
            data: activeRows.map(r => r.tMax !== null ? conv.temp(r.tMax) : null),
            backgroundColor: 'rgba(245, 158, 11, 0.72)',
            borderRadius: 5
          },
          {
            label: `Min Temp (${conv.tempUnit})`,
            data: activeRows.map(r => r.tMin !== null ? conv.temp(r.tMin) : null),
            backgroundColor: 'rgba(0, 240, 255, 0.72)',
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: BASE_SCALES
      }
    });

    // 3. Peak & Mean Wind Speed
    makeChart('chart-comp-wind', {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: `Peak Wind (${conv.windUnit})`,
            data: activeRows.map(r => r.windMax !== null ? conv.wind(r.windMax) : null),
            backgroundColor: 'rgba(139, 92, 246, 0.75)',
            borderRadius: 5
          },
          {
            label: `Mean Wind (${conv.windUnit})`,
            data: activeRows.map(r => r.windMean !== null ? conv.wind(r.windMean) : null),
            backgroundColor: 'rgba(41, 121, 255, 0.68)',
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: { x: BASE_SCALES.x, y: { ...BASE_SCALES.y, beginAtZero: true, grace: '15%' } }
      }
    });

    // 4. MSLP Pressure & Peak CAPE (Storm Development)
    makeChart('chart-comp-pressure-cape', {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: `Mean MSLP (${conv.pressUnit})`,
            data: activeRows.map(r => r.pressMean !== null ? conv.press(r.pressMean) : null),
            borderColor: '#00f0ff',
            borderWidth: 2.2,
            yAxisID: 'y'
          },
          {
            type: 'bar',
            label: 'Peak CAPE (J/kg)',
            data: activeRows.map(r => r.capeMax !== null ? Math.round(r.capeMax) : null),
            backgroundColor: 'rgba(244, 63, 94, 0.65)',
            borderRadius: 5,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left', beginAtZero: false, grace: '12%' },
          y1: { ...BASE_SCALES.y, position: 'right', beginAtZero: true, grace: '20%', grid: { drawOnChartArea: false } }
        }
      }
    });

    renderSpaghettiChart(modelResults, conv, spaghettiMetric);
    return stats;
  }

  function renderSpaghettiChart(modelResults, conv, metric) {
    const models = window.AetherConfig.NWP_MODELS;
    const firstActive = models.map(m => modelResults[m.id]).find(r => r && (r.status === 'live' || r.status === 'demo'));
    const labels = firstActive ? firstActive.times.map(shortHourLabel) : [];

    const mapVal = (v) => {
      if (v === null || v === undefined) return null;
      if (metric === 'temperature_2m') return conv.temp(v);
      if (metric === 'wind_speed_10m') return conv.wind(v);
      if (metric === 'pressure_msl') return conv.press(v);
      return v;
    };

    const datasets = models
      .map(m => {
        const r = modelResults[m.id];
        if (!r || (r.status !== 'live' && r.status !== 'demo')) return null;
        const raw = r.hourly[metric] || [];
        if (!raw.some(v => v !== null && v !== undefined)) return null;
        return {
          label: r.isDemo ? `${m.name} (DEMO)` : m.name,
          data: raw.map(mapVal),
          borderColor: m.color,
          borderDash: r.isDemo ? [5, 5] : [],
          borderWidth: 2,
          tension: 0.3,
          pointRadius: 0
        };
      })
      .filter(Boolean);

    makeChart('chart-comp-spaghetti', {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1', font: { size: 11 } } } },
        scales: BASE_SCALES
      }
    });
  }

  /** Rain Forecast & Severe Weather Charts */
  function renderRainCharts(forecast, modelResults) {
    const h = forecast.hourly;
    const labels48 = h.time.slice(0, 48).map(t => `${t.slice(8, 10)}d ${localHourLabel(t)}`);

    makeChart('chart-rain-48h', {
      type: 'bar',
      data: {
        labels: labels48,
        datasets: [
          {
            label: 'Precip (mm)',
            data: h.precipitation.slice(0, 48),
            backgroundColor: 'rgba(0, 240, 255, 0.65)',
            borderRadius: 4,
            yAxisID: 'y'
          },
          {
            type: 'line',
            label: 'Probability (%)',
            data: h.precipitation_probability.slice(0, 48),
            borderColor: '#8b5cf6',
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.3,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left', beginAtZero: true },
          y1: { ...BASE_SCALES.y, position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false } }
        }
      }
    });

    const d = forecast.daily;
    makeChart('chart-rain-14d', {
      type: 'bar',
      data: {
        labels: d.time.map(t => t.slice(5)),
        datasets: [{
          label: 'Daily Precip Sum (mm)',
          data: d.precipitation_sum,
          backgroundColor: 'rgba(41, 121, 255, 0.72)',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: { x: BASE_SCALES.x, y: { ...BASE_SCALES.y, beginAtZero: true, grace: '15%' } }
      }
    });

    // Cumulative 48h precipitation across models
    const models = window.AetherConfig.NWP_MODELS;
    const firstActive = models.map(m => modelResults[m.id]).find(r => r && (r.status === 'live' || r.status === 'demo'));
    const mLabels = firstActive ? firstActive.times.map(shortHourLabel) : [];
    const datasets = models.map(m => {
      const r = modelResults[m.id];
      if (!r || (r.status !== 'live' && r.status !== 'demo')) return null;
      let acc = 0;
      const cum = r.hourly.precipitation.map(v => {
        acc += (v || 0);
        return Number(acc.toFixed(2));
      });
      return {
        label: r.isDemo ? `${m.name} (DEMO)` : m.name,
        data: cum,
        borderColor: m.color,
        borderDash: r.isDemo ? [5, 5] : [],
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25
      };
    }).filter(Boolean);

    makeChart('chart-rain-models', {
      type: 'line',
      data: { labels: mLabels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: { x: BASE_SCALES.x, y: { ...BASE_SCALES.y, beginAtZero: true } }
      }
    });
  }

  function renderSevereCharts(forecast, primaryModelResult, conv) {
    const h = forecast.hourly;
    const labels = h.time.slice(0, 48).map(t => `${t.slice(8, 10)}d ${localHourLabel(t)}`);

    makeChart('chart-severe-cape', {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'CAPE (J/kg)',
            data: h.cape.slice(0, 48),
            borderColor: '#f43f5e',
            backgroundColor: 'rgba(244, 63, 94, 0.16)',
            fill: true,
            pointRadius: 0,
            tension: 0.3,
            yAxisID: 'y'
          },
          {
            label: `Wind Gusts (${conv.windUnit})`,
            data: h.wind_gusts_10m.slice(0, 48).map(v => conv.wind(v)),
            borderColor: '#f59e0b',
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.3,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: BASE_SCALES.x,
          y: { ...BASE_SCALES.y, position: 'left', beginAtZero: true },
          y1: { ...BASE_SCALES.y, position: 'right', beginAtZero: true, grid: { drawOnChartArea: false } }
        }
      }
    });

    if (primaryModelResult && (primaryModelResult.status === 'live' || primaryModelResult.status === 'demo')) {
      const mh = primaryModelResult.hourly;
      makeChart('chart-severe-upper', {
        type: 'line',
        data: {
          labels: primaryModelResult.times.map(shortHourLabel),
          datasets: [
            {
              label: '500 hPa Geopotential Height (gpm)',
              data: mh.geopotential_height_500hPa,
              borderColor: '#00f0ff',
              borderWidth: 2,
              pointRadius: 0,
              yAxisID: 'y'
            },
            {
              label: `850 hPa Temp (${conv.tempUnit})`,
              data: mh.temperature_850hPa.map(v => v !== null ? conv.temp(v) : null),
              borderColor: '#8b5cf6',
              borderWidth: 2,
              pointRadius: 0,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: { legend: { labels: { color: '#cbd5e1' } } },
          scales: {
            x: BASE_SCALES.x,
            y: { ...BASE_SCALES.y, position: 'left' },
            y1: { ...BASE_SCALES.y, position: 'right', grid: { drawOnChartArea: false } }
          }
        }
      });
    }
  }

  return {
    renderOverview48h,
    renderLive48h,
    renderDaily14d,
    renderNwpProfile,
    computeModelComparisonStats,
    renderComparisonCharts,
    renderSpaghettiChart,
    renderRainCharts,
    renderSevereCharts
  };
})();
