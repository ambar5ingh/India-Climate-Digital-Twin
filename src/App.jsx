import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { GeoJsonLayer } from '@deck.gl/layers';
import {
  loadAll, valueAt, districtSeries, indiaMean, SCENARIOS, METRICS, FIRST_YEAR, LAST_YEAR, REF,
} from './data.js';
import { colorFor, elevationFor, gradientCSS, RAMPS } from './colors.js';
import { BASEMAPS, OVERLAYS, buildStyle } from './basemaps.js';
import Chart from './Chart.jsx';

const INITIAL_VIEW = { center: [80.8, 21.6], zoom: 3.85, pitch: 52, bearing: -12 };

export default function App() {
  const [model, setModel] = useState(null);
  const [error, setError] = useState(null);
  const [year, setYear] = useState(2024);
  const [metric, setMetric] = useState('warming');
  const [scenario, setScenario] = useState('ssp585');
  const [smoothOn, setSmoothOn] = useState(true);
  const [exag, setExag] = useState(1);
  const [extrude, setExtrude] = useState(true);
  const [showStates, setShowStates] = useState(true);
  const [basemap, setBasemap] = useState('blackmarble');
  const [overlays, setOverlays] = useState({});
  const [globe, setGlobe] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null);
  const [about, setAbout] = useState(false);
  const [query, setQuery] = useState('');

  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    loadAll()
      .then((m) => { setModel(m); setYear(m.lastObs); })
      .catch((e) => setError(String(e)));
  }, []);

  // ---- map + deck overlay ----
  useEffect(() => {
    if (!mapDiv.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapDiv.current,
      style: buildStyle('none'),
      ...INITIAL_VIEW,
      maxPitch: 75,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: 'Boundaries: LGD / Survey of India via datta07/INDIAN-SHAPEFILES · Climate: IMD Pune, CMIP6',
    }), 'bottom-right');
    map.on('load', () => {
      const first = map.getStyle().layers[1]?.id;
      Object.entries(BASEMAPS).forEach(([k, b]) => {
        if (!b.tiles) return;
        map.addSource(`base-${k}`, { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution });
        map.addLayer({
          id: `base-${k}`, type: 'raster', source: `base-${k}`,
          layout: { visibility: 'none' },
          paint: { 'raster-opacity': k === 'blackmarble' ? 1 : 0.72, 'raster-saturation': -0.3, 'raster-brightness-max': k === 'blackmarble' ? 1 : 0.75 },
        }, first);
      });
      OVERLAYS.forEach((o) => {
        if (!o.tiles) return;
        map.addSource(`ov-${o.id}`, { type: 'raster', tiles: o.tiles, tileSize: 256, maxzoom: o.maxzoom, attribution: o.attribution });
        map.addLayer({ id: `ov-${o.id}`, type: 'raster', source: `ov-${o.id}`, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.7 } });
      });
      map.__ready = true;
      map.fire('twin-ready');
    });
    const overlay = new MapboxOverlay({ interleaved: true, layers: [] });
    map.addControl(overlay);
    mapRef.current = map;
    overlayRef.current = overlay;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // basemap + overlays visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      Object.keys(BASEMAPS).forEach((k) => {
        if (map.getLayer(`base-${k}`)) map.setLayoutProperty(`base-${k}`, 'visibility', k === basemap ? 'visible' : 'none');
      });
      OVERLAYS.forEach((o) => {
        if (map.getLayer(`ov-${o.id}`)) map.setLayoutProperty(`ov-${o.id}`, 'visibility', overlays[o.id] ? 'visible' : 'none');
      });
    };
    if (map.__ready) apply(); else map.once('twin-ready', apply);
  }, [basemap, overlays]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => map.setProjection({ type: globe ? 'globe' : 'mercator' });
    if (map.__ready) apply(); else map.once('twin-ready', apply);
  }, [globe]);

  const store = model && (smoothOn ? model.smoothSeries : model.series);

  const layers = useMemo(() => {
    if (!model) return [];
    const get = (f) => valueAt(model, store, scenario, metric, f.properties.id, year);
    return [
      new GeoJsonLayer({
        id: 'districts',
        data: model.districts,
        extruded: extrude,
        wireframe: false,
        filled: true,
        stroked: !extrude,
        getFillColor: (f) => colorFor(metric, get(f)),
        getElevation: (f) => elevationFor(metric, get(f)),
        elevationScale: exag,
        getLineColor: [10, 16, 28, 160],
        lineWidthMinPixels: 0.5,
        material: { ambient: 0.55, diffuse: 0.6, shininess: 24, specularColor: [60, 64, 70] },
        pickable: true,
        highlightedObjectIndex: selected ?? -1,
        highlightColor: [255, 255, 255, 230],
        onHover: (info) => setHover(info.object ? { x: info.x, y: info.y, f: info.object } : null),
        onClick: (info) => info.object && setSelected(info.object.properties.id),
        updateTriggers: { getFillColor: [year, metric, scenario, smoothOn], getElevation: [year, metric, scenario, smoothOn] },
        transitions: { getElevation: 220, getFillColor: 220 },
      }),
      showStates && new GeoJsonLayer({
        id: 'states',
        data: model.states,
        filled: false,
        stroked: true,
        getLineColor: [235, 240, 250, 150],
        lineWidthMinPixels: 1.1,
        pickable: false,
      }),
    ].filter(Boolean);
  }, [model, store, year, metric, scenario, exag, extrude, showStates, selected, smoothOn]);

  useEffect(() => { overlayRef.current?.setProps({ layers }); }, [layers]);

  // ---- playback ----
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setYear((y) => {
        if (y >= LAST_YEAR) { setPlaying(false); return y; }
        return y + 1;
      });
    }, 140);
    return () => clearInterval(t);
  }, [playing]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
      if (e.code === 'Space') { e.preventDefault(); setPlaying((p) => !p); }
      if (e.code === 'ArrowRight') setYear((y) => Math.min(LAST_YEAR, y + 1));
      if (e.code === 'ArrowLeft') setYear((y) => Math.max(FIRST_YEAR, y - 1));
      if (e.code === 'Escape') { setSelected(null); setAbout(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const flyTo = useCallback((id) => {
    const f = model.districts.features[id];
    setSelected(id);
    mapRef.current?.flyTo({ center: [f.properties.lon, f.properties.lat - 1.2], zoom: 6, pitch: 55, duration: 1800 });
  }, [model]);

  const resetView = () => { setSelected(null); mapRef.current?.flyTo({ ...INITIAL_VIEW, duration: 1500 }); };

  if (error) {
    return <div className="fatal"><h2>Could not load data</h2><p>{error}</p></div>;
  }

  const isProj = model && year > model.lastObs;
  const M = METRICS[metric];
  const fmt = (v, signed = metric === 'warming' || metric === 'rainChange') =>
    v == null ? '–' : `${signed && v > 0 ? '+' : ''}${v.toFixed(M.digits)}${M.unit === '%' ? '%' : ` ${M.unit}`}`;

  return (
    <div className="app">
      <div ref={mapDiv} className="map" />

      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden>
            <span style={{ height: 9 }} /><span style={{ height: 14 }} /><span style={{ height: 20 }} />
          </div>
          <div>
            <h1>India Climate Digital Twin</h1>
            <p>District-scale observed climate (IMD, 1951–{model?.lastObs ?? '…'}) and CMIP6 projections to 2100</p>
          </div>
        </div>
        <div className="top-actions">
          <div className="search">
            <input
              list="district-list"
              placeholder="Find a district…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                const f = model?.districts.features.find((x) => `${x.properties.name}, ${x.properties.state}` === e.target.value);
                if (f) { flyTo(f.properties.id); setQuery(''); }
              }}
            />
            <datalist id="district-list">
              {model?.districts.features.map((f) => <option key={f.properties.id} value={`${f.properties.name}, ${f.properties.state}`} />)}
            </datalist>
          </div>
          <button className="ghost" onClick={() => setAbout(true)}>Data &amp; methods</button>
        </div>
      </header>

      <aside className="panel left">
        <section>
          <h3>Indicator</h3>
          <div className="seg grid2">
            {Object.entries(METRICS).map(([k, v]) => (
              <button key={k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{v.label}</button>
            ))}
          </div>
          <p className="hint">{M.desc}</p>
        </section>
        <section>
          <h3>Emissions scenario <span className="tag">CMIP6</span></h3>
          <div className="seg">
            {Object.entries(SCENARIOS).map(([k, v]) => (
              <button key={k} className={scenario === k ? 'on' : ''} onClick={() => setScenario(k)}>
                <i className="dot" style={{ background: v.color }} />{v.label}
              </button>
            ))}
          </div>
          <p className="hint">{SCENARIOS[scenario].long}. Applies to years after {model?.lastObs ?? 'the observed record'}.</p>
        </section>
        <section>
          <h3>3D view</h3>
          <label className="row"><input type="checkbox" checked={extrude} onChange={(e) => setExtrude(e.target.checked)} /> Extrude districts by indicator</label>
          <label className="row slider">Height ×{exag.toFixed(1)}
            <input type="range" min="0.2" max="4" step="0.1" value={exag} onChange={(e) => setExag(+e.target.value)} disabled={!extrude} />
          </label>
          <label className="row"><input type="checkbox" checked={smoothOn} onChange={(e) => setSmoothOn(e.target.checked)} /> Smooth observed years (5-yr mean)</label>
          <label className="row"><input type="checkbox" checked={showStates} onChange={(e) => setShowStates(e.target.checked)} /> State boundaries</label>
          <label className="row"><input type="checkbox" checked={globe} onChange={(e) => setGlobe(e.target.checked)} /> Globe projection</label>
          <button className="ghost small" onClick={resetView}>Reset view</button>
        </section>
        <section>
          <h3>Base imagery &amp; layers</h3>
          <select value={basemap} onChange={(e) => setBasemap(e.target.value)}>
            {Object.entries(BASEMAPS).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}
          </select>
          {OVERLAYS.map((o) => (
            <label key={o.id} className={`row ${o.tiles ? '' : 'disabled'}`} title={o.note}>
              <input type="checkbox" disabled={!o.tiles} checked={!!overlays[o.id]}
                onChange={(e) => setOverlays((s) => ({ ...s, [o.id]: e.target.checked }))} />
              {o.label}{!o.tiles && <span className="tag muted">not configured</span>}
            </label>
          ))}
        </section>
      </aside>

      <aside className="panel right">
        {model && (selected != null
          ? <DistrictCard model={model} store={store} id={selected} metric={metric} scenario={scenario} year={year} fmt={fmt} onClose={() => setSelected(null)} />
          : <IndiaCard model={model} store={store} metric={metric} scenario={scenario} year={year} fmt={fmt} onPick={flyTo} />)}
      </aside>

      <div className="legend">
        <div className="legend-title">{M.label} ({M.unit}){metric === 'warming' || metric === 'rainChange' ? ` vs ${REF[0]}–${REF[1]}` : ''}</div>
        <div className="legend-bar" style={{ background: gradientCSS(metric) }} />
        <div className="legend-ticks">
          {RAMPS[metric].filter((_, i, a) => i === 0 || i === a.length - 1 || i % 2 === 0).map(([s]) => <span key={s}>{s > 0 && (metric === 'warming' || metric === 'rainChange') ? `+${s}` : s}</span>)}
        </div>
        {extrude && <div className="legend-note">Column height also encodes {metric === 'rainChange' ? 'the size of the change' : M.label.toLowerCase()}</div>}
      </div>

      <Timeline year={year} setYear={setYear} playing={playing} setPlaying={setPlaying} lastObs={model?.lastObs ?? 2024}
        scenario={scenario} isProj={isProj} indiaValue={model ? indiaMean(model, store, scenario, metric, year) : null} fmt={fmt} metricLabel={M.label} />

      {hover && model && (
        <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <b>{hover.f.properties.name}</b>
          <span className="muted">{hover.f.properties.state}</span>
          <div className="tip-val">{fmt(valueAt(model, store, scenario, metric, hover.f.properties.id, year))}</div>
          <span className="muted">{M.label} · {year}{isProj ? ` · ${SCENARIOS[scenario].label}` : ' · IMD'}</span>
        </div>
      )}

      {!model && <div className="loading"><div className="spinner" />Loading district climate data…</div>}
      {about && <About model={model} onClose={() => setAbout(false)} />}
    </div>
  );
}

function Timeline({ year, setYear, playing, setPlaying, lastObs, scenario, isProj, indiaValue, fmt, metricLabel }) {
  const pct = ((lastObs - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)) * 100;
  return (
    <div className="timeline">
      <button className="play" onClick={() => { if (year >= LAST_YEAR) setYear(FIRST_YEAR); setPlaying(!playing); }} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          : <svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z" /></svg>}
      </button>
      <div className="year-box">
        <div className="year">{year}</div>
        <div className={`mode ${isProj ? 'proj' : 'obs'}`}>{isProj ? `Projection · ${SCENARIOS[scenario].label}` : 'Observed · IMD'}</div>
      </div>
      <div className="track-wrap">
        <div className="track-labels">
          <span style={{ width: `${pct}%` }}>Observed (IMD gridded)</span>
          <span>CMIP6 projection</span>
        </div>
        <div className="track" style={{ '--obs': `${pct}%` }}>
          <input type="range" min={FIRST_YEAR} max={LAST_YEAR} step="1" value={year}
            onChange={(e) => { setPlaying(false); setYear(+e.target.value); }} aria-label="Year" />
        </div>
        <div className="track-ticks">
          {[1951, 1975, 2000, 2025, 2050, 2075, 2100].map((t) => (
            <button key={t} style={{ left: `${((t - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)) * 100}%` }} onClick={() => setYear(t)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="india-now">
        <div className="muted">All-India {metricLabel.toLowerCase()}</div>
        <div className="big">{fmt(indiaValue)}</div>
      </div>
    </div>
  );
}

function IndiaCard({ model, store, metric, scenario, year, fmt, onPick }) {
  const M = METRICS[metric];
  const ranked = useMemo(() => {
    const rows = model.districts.features.map((f) => ({ f, v: valueAt(model, store, scenario, metric, f.properties.id, year) }))
      .filter((r) => r.v != null);
    const desc = metric !== 'rainChange' && metric !== 'rain' ? true : metric === 'rain';
    rows.sort((a, b) => (desc ? b.v - a.v : a.v - b.v));
    return rows.slice(0, 6);
  }, [model, store, scenario, metric, year]);

  const obsT = model.indiaObs;
  const proj = model.indiaProj;
  const end245 = proj.ssp245[proj.ssp245.length - 1], end585 = proj.ssp585[proj.ssp585.length - 1];
  const lastObsVal = obsT.slice(-10).reduce((s, d) => s + d.value, 0) / 10;
  const rankTitle = metric === 'rainChange' ? 'Largest rainfall decline' : metric === 'rain' ? 'Wettest districts' : metric === 'temp' ? 'Hottest districts' : 'Fastest-warming districts';

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <div className="eyebrow">National overview</div>
          <h2>All-India warming</h2>
        </div>
      </div>
      <div className="stats">
        <div><div className="muted">Last decade (IMD)</div><div className="stat">{lastObsVal >= 0 ? '+' : ''}{lastObsVal.toFixed(2)}°C</div></div>
        <div><div className="muted">2100 · SSP2-4.5</div><div className="stat" style={{ color: SCENARIOS.ssp245.color }}>+{end245.p50.toFixed(1)}°C</div></div>
        <div><div className="muted">2100 · SSP5-8.5</div><div className="stat" style={{ color: SCENARIOS.ssp585.color }}>+{end585.p50.toFixed(1)}°C</div></div>
      </div>
      <Chart observed={obsT} projected={proj} year={year} unit="°C" digits={2} lastObs={model.lastObs} />
      <p className="hint">Annual mean temperature anomaly vs 1951–1980, land area of India. Shaded bands show the 10th–90th percentile of {model.proj.models.length} CMIP6 models.</p>
      <h4>{rankTitle} · {year}</h4>
      <ol className="rank">
        {ranked.map(({ f, v }) => (
          <li key={f.properties.id} onClick={() => onPick(f.properties.id)}>
            <span>{f.properties.name}<em>{f.properties.state}</em></span><b>{fmt(v)}</b>
          </li>
        ))}
      </ol>
      <p className="hint">Click a district on the map or in this list for its own record. {M.label} in {year}.</p>
    </div>
  );
}

function DistrictCard({ model, store, id, metric, scenario, year, fmt, onClose }) {
  const f = model.districts.features[id];
  const M = METRICS[metric];
  const b = model.baselines[id];
  const obsRaw = districtSeries(model, model.series, 'ssp245', metric, id).filter((d) => d.year <= model.lastObs);
  const obsS = districtSeries(model, store, 'ssp245', metric, id).filter((d) => d.year <= model.lastObs);
  const proj = Object.fromEntries(Object.keys(SCENARIOS).map((sc) => [sc,
    districtSeries(model, store, sc, metric, id).filter((d) => d.year > model.lastObs)]));
  const end = (sc) => proj[sc][proj[sc].length - 1]?.value;
  const zero = metric === 'warming' || metric === 'rainChange';
  const decade = (arr) => { const v = arr.slice(-10).filter((d) => d.value != null); return v.reduce((s, d) => s + d.value, 0) / v.length; };
  return (
    <div className="card">
      <div className="card-head">
        <div>
          <div className="eyebrow">{f.properties.state}</div>
          <h2>{f.properties.name}</h2>
        </div>
        <button className="close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="stats">
        <div><div className="muted">{year}{year > model.lastObs ? ` · ${SCENARIOS[scenario].label}` : ''}</div><div className="stat">{fmt(valueAt(model, store, scenario, metric, id, year))}</div></div>
        <div><div className="muted">2100 · SSP2-4.5</div><div className="stat" style={{ color: SCENARIOS.ssp245.color }}>{fmt(end('ssp245'))}</div></div>
        <div><div className="muted">2100 · SSP5-8.5</div><div className="stat" style={{ color: SCENARIOS.ssp585.color }}>{fmt(end('ssp585'))}</div></div>
      </div>
      <Chart observed={obsS} rawObserved={obsRaw} projected={proj} year={year} unit={M.unit === '%' ? '%' : M.unit === 'mm' ? ' mm' : '°C'}
        digits={M.digits} lastObs={model.lastObs} zeroLine={zero} />
      <table className="facts">
        <tbody>
          <tr><td>Mean temperature 1951–1980</td><td>{b.tRef?.toFixed(1)} °C</td></tr>
          <tr><td>Mean temperature 1995–2014</td><td>{b.tBase?.toFixed(1)} °C</td></tr>
          <tr><td>Annual rainfall 1951–1980</td><td>{b.pRef?.toFixed(0)} mm</td></tr>
          <tr><td>Last 10 observed years ({M.label.toLowerCase()})</td><td>{fmt(decade(obsRaw))}</td></tr>
          <tr><td>Area</td><td>{f.properties.area.toLocaleString('en-IN')} km²</td></tr>
        </tbody>
      </table>
      <p className="hint">Thin line: annual IMD values. Bold line: 5-year mean. Projections are the CMIP6 ensemble median (11-year mean), added to this district's 1995–2014 IMD mean.</p>
    </div>
  );
}

function About({ model, onClose }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="close" onClick={onClose} aria-label="Close">×</button>
        <h2>Data &amp; methods</h2>
        <h4>Observed climate, 1951–{model?.lastObs}</h4>
        <p>India Meteorological Department (IMD) Pune gridded daily data: rainfall at 0.25° (Pai et al., 2014, <i>Mausam</i> 65) and maximum / minimum temperature at 1.0° (Srivastava et al., 2009, <i>Atmos. Sci. Lett.</i> 10). Annual means and totals are area-averaged over the grid cells inside each district; temperature is first interpolated bilinearly to the 0.25° grid. Mean temperature is the average of daily Tmax and Tmin.</p>
        <h4>Projections to 2100</h4>
        <p>CMIP6 monthly near-surface air temperature (tas) and precipitation (pr) for SSP2-4.5 and SSP5-8.5 from the Pangeo public archive (Google Cloud). For each model the change is taken against its own 1995–2014 historical mean, sampled at each district, then the ensemble median is smoothed with an 11-year running mean and added to the district's IMD 1995–2014 mean (temperature) or applied as a percentage (rainfall). Models: {model?.proj.models.join(', ')}.</p>
        <p className="muted">Projections are not bias-corrected or dynamically downscaled; district values show the large-scale signal of the global models. The jump between the last observed year and the first projected year reflects year-to-year variability that the ensemble mean averages out.</p>
        <h4>Boundaries</h4>
        <p>District and state boundaries from Local Government Directory based shapefiles (github.com/datta07/INDIAN-SHAPEFILES), simplified for the web. Imagery basemaps are used so that the only boundaries shown are these.</p>
        <h4>Imagery and integration-ready layers</h4>
        <p>NASA EOSDIS GIBS (VIIRS Black Marble, Blue Marble, MODIS true colour and NDVI) and Esri World Imagery. Google Earth Engine and ISRO Bhuvan WMS layers switch on when a tile URL is supplied at build time; Forest Survey of India (FSI) forest cover can be added the same way once a tile service or GeoJSON export is available.</p>
        <p className="muted">Prototype for discussion. Not an official product of the Government of India.</p>
      </div>
    </div>
  );
}
