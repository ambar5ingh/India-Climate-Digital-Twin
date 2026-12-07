# India Climate Digital Twin

An interactive 3D twin of India's climate at district scale. Every district is a
column whose height and colour show how much it has warmed. Drag the timeline from
1951 to 2100: the past is India Meteorological Department (IMD) gridded observations,
the future is the CMIP6 multi-model ensemble under SSP2-4.5 or SSP5-8.5.

**Live site:** https://ambar5ingh.github.io/India-Climate-Digital-Twin/

Built with React, [deck.gl](https://deck.gl) and [MapLibre GL JS](https://maplibre.org).
No API keys or tokens are needed.

## What it shows

| Control | What it does |
| --- | --- |
| Indicator | Warming (°C vs 1951–1980), mean temperature, rainfall change (% vs 1951–1980), annual rainfall |
| Scenario | CMIP6 SSP2-4.5 or SSP5-8.5, for years after the last IMD year |
| Timeline | 1951 → 2100, with play/pause (Space, ← →) |
| District card | Click a district (or search) for its observed record, both projections and baseline facts |
| National card | All-India warming with the 10th–90th percentile model range and the fastest-warming districts |
| Imagery | NASA Black Marble, Blue Marble, MODIS true colour, Esri World Imagery; NASA MODIS NDVI overlay |
| 3D | Extrusion on/off, height exaggeration, optional globe projection |

## Data

All data is real and bundled as static JSON in `public/data/`, built by the scripts in `scripts/`.

| File | Source | How it is made |
| --- | --- | --- |
| `districts.geojson`, `states.geojson` | Local Government Directory based boundaries from [datta07/INDIAN-SHAPEFILES](https://github.com/datta07/INDIAN-SHAPEFILES), 790 districts | Simplified with mapshaper (`scripts/prep_districts.py`) |
| `imd_observed.json` | IMD Pune gridded daily data: rainfall 0.25° (Pai et al. 2014, *Mausam* 65) and Tmax/Tmin 1.0° (Srivastava et al. 2009, *Atmos. Sci. Lett.* 10), 1951 to the latest published year | `scripts/imd_observed.py`, run by the **Refresh IMD observed data** GitHub Action. Annual mean of (Tmax+Tmin)/2 and annual rainfall total, averaged over the 0.25° cells in each district (temperature first interpolated bilinearly to 0.25°) |
| `projections.json` | CMIP6 `Amon` `tas` and `pr`, historical + SSP2-4.5 + SSP5-8.5, 16 models (ACCESS-CM2, BCC-CSM2-MR, CanESM5, CMCC-ESM2, CNRM-CM6-1, EC-Earth3, GFDL-ESM4, IITM-ESM, INM-CM5-0, IPSL-CM6A-LR, MIROC6, MPI-ESM1-2-HR, MRI-ESM2-0, NorESM2-MM, UKESM1-0-LL, TaiESM1) from the [Pangeo CMIP6 archive](https://pangeo-data.github.io/pangeo-cmip6-cloud/) on Google Cloud | `scripts/cmip6_projections.py`. Change vs each model's 1995–2014 mean, sampled at each district, ensemble median, 11-year running mean |

**How the future is joined to the past (delta method).** A district's projected
temperature is its IMD 1995–2014 mean plus the CMIP6 ensemble-median change; projected
rainfall is its IMD 1995–2014 mean scaled by the CMIP6 percentage change. Warming and
rainfall change are then measured against the district's own IMD 1951–1980 mean.

**Limitations.** The projections are not bias-corrected or dynamically downscaled, so
neighbouring districts within one global-model grid cell show similar changes. The
step between the last observed year and the first projected year is year-to-year
variability that the ensemble mean averages out. IMD temperature is on a 1° grid, so
small districts inherit values from the surrounding region.

## Satellite and partner layers

| Layer | Status |
| --- | --- |
| NASA EOSDIS GIBS (Black Marble, Blue Marble, MODIS true colour, MODIS NDVI) | Live, no key |
| Esri World Imagery | Live, no key |
| Google Earth Engine | Optional. Earth Engine needs credentials, so export a map tile URL (e.g. `ee.Image.getMapId()` → `urlFormat`, or a published Earth Engine App / Cloud Storage XYZ export) and set the repository variable `VITE_GEE_TILE_URL` (Settings → Secrets and variables → Actions → Variables). The layer then appears in the panel. |
| ISRO Bhuvan (NRSC) | Optional. Set `VITE_BHUVAN_WMS_URL` to a Bhuvan WMS GetMap template with `{bbox-epsg-3857}`, e.g. `https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms?service=WMS&version=1.1.1&request=GetMap&layers=<layer>&styles=&format=image/png&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}`. Bhuvan must allow cross-origin requests from the site for tiles to load. |
| Forest Survey of India (FSI) | Not yet connected: FSI does not publish a tile service. District forest cover from the India State of Forest Report can be added as a GeoJSON attribute, or as a GEE layer. The MODIS NDVI overlay is a stand-in for green cover. |

Base maps are imagery only, so the only boundaries drawn are the bundled LGD-based ones.

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173/India-Climate-Digital-Twin/
```

Rebuild the data:

```bash
pip install -r scripts/requirements.txt
python scripts/prep_districts.py simplified.geojson public/data/districts.geojson
python scripts/cmip6_projections.py public/data/districts.geojson public/data/projections.json
python scripts/imd_observed.py public/data/districts.geojson public/data/imd_observed.json   # needs access to imdpune.gov.in
```

## Deployment

`.github/workflows/deploy.yml` builds with Vite (base path `/India-Climate-Digital-Twin/`)
and publishes to GitHub Pages on every push to `main`. `.github/workflows/refresh-data.yml`
re-downloads IMD data each February (or on demand from the Actions tab) and commits
the result, which triggers a redeploy. In the repository's Settings → Pages, the
source must be **GitHub Actions**.

## Disclaimer

A prototype for discussion. Not an official product of the Government of India or of
IMD. Cite IMD and the CMIP6 modelling groups when using the data.
