/**
 * AETHERWX configuration.
 * Model IDs and metadata domains match the identifiers used by the existing API service.
 * API endpoints and service-layer code are intentionally untouched.
 */
(() => {
  'use strict';

  const NWP_MODELS = [
    { id: 'ecmwf_ifs025', metaDomain: 'ecmwf_ifs025', name: 'ECMWF IFS', provider: 'ECMWF', resolution: '0.25°', range: '10 days', color: '#22d3ee', domainType: 'global' },
    { id: 'gfs_seamless', metaDomain: 'gfs_seamless', name: 'GFS', provider: 'NOAA / NCEP', resolution: '0.25°', range: '16 days', color: '#f87171', domainType: 'global' },
    { id: 'icon_seamless', metaDomain: 'icon_seamless', name: 'ICON', provider: 'DWD', resolution: 'Global blend', range: '7.5 days', color: '#34d399', domainType: 'global' },
    { id: 'ukmo_seamless', metaDomain: 'ukmo_seamless', name: 'UKMO', provider: 'UK Met Office', resolution: 'Global blend', range: '7 days', color: '#a78bfa', domainType: 'global' },
    { id: 'gem_seamless', metaDomain: 'gem_seamless', name: 'GEM', provider: 'Environment and Climate Change Canada', resolution: 'Global blend', range: '10 days', color: '#fbbf24', domainType: 'global' },
    { id: 'jma_seamless', metaDomain: 'jma_seamless', name: 'JMA GSM', provider: 'Japan Meteorological Agency', resolution: 'Global blend', range: '11 days', color: '#fb923c', domainType: 'global' },
    { id: 'meteofrance_arpege_seamless', metaDomain: 'meteofrance_arpege_seamless', name: 'ARPEGE', provider: 'Météo-France', resolution: 'Global blend', range: '4 days', color: '#c084fc', domainType: 'global' },
    { id: 'bom_access_global', metaDomain: 'bom_access_global', name: 'ACCESS-G', provider: 'Bureau of Meteorology', resolution: 'Global', range: 'Discontinued', color: '#94a3b8', domainType: 'global', discontinuedNote: 'ACCESS-G is discontinued on the configured Open-Meteo feed; live data is not available.' },
    { id: 'meteofrance_arome_france_hd', metaDomain: 'meteofrance_arome_france_hd', name: 'AROME', provider: 'Météo-France', resolution: '1.3 km', range: 'Short range', color: '#f472b6', domainType: 'regional', domainDesc: 'France and nearby Western Europe', domainBounds: { minLat: 40, maxLat: 55, minLon: -6, maxLon: 12 } }
  ];

  const WMO_CODES = {
    0:{desc:'Clear sky',icon:'fa-sun'}, 1:{desc:'Mainly clear',icon:'fa-sun'},
    2:{desc:'Partly cloudy',icon:'fa-cloud-sun'}, 3:{desc:'Overcast',icon:'fa-cloud'},
    45:{desc:'Fog',icon:'fa-smog'}, 48:{desc:'Depositing rime fog',icon:'fa-smog'},
    51:{desc:'Light drizzle',icon:'fa-cloud-rain'}, 53:{desc:'Moderate drizzle',icon:'fa-cloud-rain'},
    55:{desc:'Dense drizzle',icon:'fa-cloud-showers-heavy'}, 56:{desc:'Light freezing drizzle',icon:'fa-cloud-rain'},
    57:{desc:'Dense freezing drizzle',icon:'fa-cloud-showers-heavy'}, 61:{desc:'Slight rain',icon:'fa-cloud-rain'},
    63:{desc:'Moderate rain',icon:'fa-cloud-rain'}, 65:{desc:'Heavy rain',icon:'fa-cloud-showers-heavy'},
    66:{desc:'Light freezing rain',icon:'fa-cloud-rain'}, 67:{desc:'Heavy freezing rain',icon:'fa-cloud-showers-heavy'},
    71:{desc:'Slight snowfall',icon:'fa-snowflake'}, 73:{desc:'Moderate snowfall',icon:'fa-snowflake'},
    75:{desc:'Heavy snowfall',icon:'fa-snowflake'}, 77:{desc:'Snow grains',icon:'fa-snowflake'},
    80:{desc:'Slight rain showers',icon:'fa-cloud-sun-rain'}, 81:{desc:'Moderate rain showers',icon:'fa-cloud-showers-heavy'},
    82:{desc:'Violent rain showers',icon:'fa-cloud-showers-heavy'}, 85:{desc:'Slight snow showers',icon:'fa-snowflake'},
    86:{desc:'Heavy snow showers',icon:'fa-snowflake'}, 95:{desc:'Thunderstorm',icon:'fa-cloud-bolt'},
    96:{desc:'Thunderstorm with slight hail',icon:'fa-cloud-bolt'}, 99:{desc:'Thunderstorm with heavy hail',icon:'fa-cloud-bolt'}
  };

  // WMS endpoint and layer identifiers are centralized here; the app's existing
  // satellite/map modules continue to construct requests using these values.
  const EUMETSAT = {
    wmsBase: 'https://view.eumetsat.int/geoserver/wms',
    overlays: '',
    channels: {
      ir108: { label: 'Infrared 10.8 µm', fesLayer: 'msg_fes:ir108', iodcLayer: 'msg_iodc:ir108' },
      vis006: { label: 'Visible 0.6 µm', fesLayer: 'msg_fes:vis006', iodcLayer: 'msg_iodc:vis006' },
      wv062: { label: 'Water Vapour 6.2 µm', fesLayer: 'msg_fes:wv062', iodcLayer: 'msg_iodc:wv062' },
      natural: { label: 'Natural Colour RGB', fesLayer: 'msg_fes:natural', iodcLayer: 'msg_iodc:natural' },
      cth: { label: 'Cloud Top Height', fesLayer: 'msg_fes:cth', iodcLayer: 'msg_iodc:cth' },
      convection: { label: 'Storm and Convection Product', fesLayer: 'msg_fes:convection', iodcLayer: 'msg_iodc:convection' }
    }
  };

  window.AetherConfig = Object.freeze({
    DEFAULT_LOCATION: Object.freeze({ name: 'Lahore', country: 'Pakistan', lat: 31.5497, lon: 74.3436, timezone: 'Asia/Karachi', elevation: 217 }),
    NWP_MODELS,
    WMO_CODES,
    EUMETSAT
  });
})();
