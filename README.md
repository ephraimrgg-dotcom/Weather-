# AETHERWX — Next-Generation Meteorological Intelligence Workstation

A modular, futuristic meteorological workstation built with HTML5, CSS3, Vanilla JavaScript, Leaflet.js, and Chart.js, powered by live **Open-Meteo NWP & Forecast APIs**, **EUMETSAT EUMETView WMS**, and **RainViewer Global Radar**.

## Implemented Sections & Capabilities
1. **Overview**: Synoptic hero telemetry (defaulting to **Lahore, Pakistan**), upper-air snapshot (500 hPa Z, 850 hPa T, 700 hPa RH, CAPE), 48-hour meteogram, live mini-radar map, and 7-day outlook.
2. **Live Weather**: 10 station metrics (temperature, feels-like, humidity, wind speed & direction, MSLP pressure, visibility, dew point, UV index, sunrise/sunset, current condition), 48-hour hourly forecast, and 14-day outlook.
3. **NWP Models (9 Systems)**: Live multi-model query and deep inspector for:
   - **ECMWF IFS** (`ecmwf_ifs025`)
   - **GFS** (`gfs_seamless`)
   - **ICON** (`icon_seamless`)
   - **UKMO** (`ukmo_seamless`)
   - **GEM** (`gem_seamless`)
   - **JMA GSM** (`jma_seamless`)
   - **ARPEGE** (`meteofrance_arpege_seamless`)
   - **ACCESS-G** (`bom_access_global` — transparently flagged as discontinued on Open-Meteo since June 2025, with an optional clearly-badged *Demo Archive Preview* toggle)
   - **AROME** (`meteofrance_arome_france_hd` — France & Western Europe mesoscale domain; live inside domain with one-click jump to Paris, and transparently marked out-of-domain elsewhere)
4. **Model Comparison**: Objective spread/consensus engine across Rainfall Accumulation, Tmax/Tmin, Wind Speed, MSLP & CAPE, plus 48h spaghetti ensemble charts and tabular matrix (no unverified model winner claims).
5. **Satellite Imagery (EUMETSAT)**: Official `view.eumetsat.int/geoserver/wms` integration with Meteosat Full Disk (0°), Europe & Africa, and IODC (South Asia / Lahore) sectors, 6 channels (IR 10.8 µm, VIS 0.6 µm, WV 6.2 µm, Natural Colour RGB, Cloud Top Height, Storm/Convection RGB + RDT), real `GetCapabilities` ISO8601 timestamps, animation playback, and pan/zoom controls.
6. **Interactive Maps**: Leaflet.js multi-layer workstation with Dark Ops / OpenStreetMap base layers, live gridded NWP overlays (Temperature, Rainfall, Wind vectors, Cloud Cover, Pressure), EUMETSAT IR WMS, RainViewer radar, floating glass toolbar, and fullscreen mode.
7. **Rain Forecast**: 48h precipitation intensity & probability, 14-day sums, snowfall, and 9-model QPF cumulative spread.
8. **Severe Weather**: Automated NWP diagnostic hazard advisories (CAPE, gusts, heavy rainfall, visibility, heat) with 48h instability charts.
9. **Settings**: Unit preferences (`°C`/`°F`, `km/h`/`m/s`/`kt`, `hPa`/`inHg`), background particle toggle, and live feed provenance diagnostics.

## Running Locally
Because ES/CORS requests and Leaflet/WMS layers behave cleanly over HTTP, serve the directory with any static web server:
```powershell
python -m http.server 8080
```
Then open `http://localhost:8080` in your browser.
