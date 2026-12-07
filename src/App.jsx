import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { GeoJsonLayer } from '@deck.gl/layers';
import {
  loadAll, valueAt, districtSeries, indiaMean, SCENARIOS, METRICS, FIRST_YEAR, LAST_YEAR, REF,
} from './data.js';
import { colorFor, elevationFor, gradientCSS, RAMPS } from './colors.js';
import { BASEMAPS, OVERLAYS } from './basemaps.js';
import Chart from './Chart.jsx';
import { MethodPage, SourcesPage } from './Pages.jsx';

const BASE = import.meta.env.BASE_URL;
const VIEW_2D = { center: [80.6, 22.6], zoom: 3.9, pitch: 0, bearing: 0 };
const VIEW_3D = { center: [80.8, 21.2], zoom: 3.8, pitch: 52, bearing: -12 };
const PAGES = [['dashboard', 'Dashboard'], ['method', 'Methodology'], ['sources', 'Data & sources']];
const signed = (m) => m === 'warming' || m === 'rainChange';

function usePage() {
  const get = () => (window.location.hash.replace('#/', '') || 'dashboard');
  const [page, setPage] = useState(get);
  useEffect(() => {
    const on = () => setPage(get());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return page;
}

export default function App() {
  const page = usePage();
  const [model, setModel] = useState(null);
  const [error, setError] = useState(null);
  const [year, setYear] = useState(2024);
  const [metric, setMetric] = useState('warming');
  const [scenario, setScenario] = useState('ssp245');
  const [stateFilter, setStateFilter] = useState('');
  const [smoothOn, setSmoothOn] = useState(true);
  const [exag, setExag] = useState(1);
  const [mode3d, setMode3d] = useState(false);
  const [showStates, setShowStates] = useState(true);
  const [basemap, setBasemap] = useState('none');
  const [overlays, setOverlays] = useState({});
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState('national');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [ctrlOpen, setCtrlOpen] = useState(true);
  const [hover, setHover] = useState(null);

  const mapDiv = useRef(null);
  const mapRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    loadAll().then((m) => { setModel(m); setYear(m.lastObs); }).catch((e) => setError(String(e)));
  }, []);

  // ---- map + deck overlay ----
  useEffect(() => {
    if (!mapDiv.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapDiv.current,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f4f7fb' } }] },
      ...VIEW_2D,
      maxPitch: 75,
      attributionControl: false,
    });
    map.on('load', () => {
      Object.entries(BASEMAPS).forEach(([k, b]) => {
        if (!b.tiles) return;
        map.addSource(`base-${k}`, { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom });
        map.addLayer({ id: `base-${k}`, type: 'raster', source: `base-${k}`, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9 } });
      });
      OVERLAYS.forEach((o) => {
        if (!o.tiles) return;
        map.addSource(`ov-${o.id}`, { type: 'raster', tiles: o.tiles, tileSize: 256, maxzoom: o.maxzoom });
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

  // keep the map sized when the dashboard page is shown again
  useEffect(() => { if (page === 'dashboard') setTimeout(() => mapRef.current?.resize(), 0); }, [page]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      Object.keys(BASEMAPS).forEach((k) => map.getLayer(`base-${k}`) && map.setLayoutProperty(`base-${k}`, 'visibility', k === basemap ? 'visible' : 'none'));
      OVERLAYS.forEach((o) => map.getLayer(`ov-${o.id}`) && map.setLayoutProperty(`ov-${o.id}`, 'visibility', overlays[o.id] ? 'visible' : 'none'));
    };
    if (map.__ready) apply(); else map.once('twin-ready', apply);
  }, [basemap, overlays]);

  // 2D <-> 3D
  const firstMode = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstMode.current) { firstMode.current = false; return; }
    map.easeTo({ ...(mode3d ? { pitch: VIEW_3D.pitch, bearing: VIEW_3D.bearing } : { pitch: 0, bearing: 0 }), duration: 1200 });
  }, [mode3d]);

  const store = model && (smoothOn ? model.smoothSeries : model.series);

  const selectDistrict = useCallback((id, fly = true) => {
    setSelected(id); setTab('district'); setDrawerOpen(true);
    if (fly && model) {
      const f = model.districts.features[id];
      mapRef.current?.flyTo({ center: [f.properties.lon + 1.2, f.properties.lat - (mode3d ? 1 : 0)], zoom: 5.8, duration: 1600 });
    }
  }, [model, mode3d]);

  const layers = useMemo(() => {
    if (!model) return [];
    const get = (f) => valueAt(model, store, scenario, metric, f.properties.id, year);
    const dim = (f) => stateFilter && f.properties.state !== stateFilter;
    return [
      new GeoJsonLayer({
        id: mode3d ? 'districts-3d' : 'districts-2d',
        data: model.districts,
        extruded: mode3d,
        filled: true,
        stroked: !mode3d,
        wireframe: false,
        getFillColor: (f) => {
          const c = colorFor(metric, get(f));
          return dim(f) ? [c[0], c[1], c[2], 60] : c;
        },
        getElevation: (f) => (dim(f) ? 0 : elevationFor(metric, get(f))),
        elevationScale: exag,
        getLineColor: [255, 255, 255, 220],
        lineWidthMinPixels: 0.6,
        material: { ambient: 0.5, diffuse: 0.5, shininess: 12, specularColor: [30, 34, 40] },
        pickable: true,
        highlightedObjectIndex: selected ?? -1,
        highlightColor: [15, 42, 92, 255],
        onHover: (info) => setHover(info.object ? { x: info.x, y: info.y, f: info.object } : null),
        onClick: (info) => info.object && selectDistrict(info.object.properties.id, false),
        updateTriggers: {
          getFillColor: [year, metric, scenario, smoothOn, stateFilter],
          getElevation: [year, metric, scenario, smoothOn, stateFilter],
        },
        transitions: { getElevation: 220, getFillColor: 220 },
      }),
      showStates && new GeoJsonLayer({
        id: 'states',
        data: model.states,
        filled: false,
        stroked: true,
        getLineColor: [15, 42, 92, 200],
        lineWidthMinPixels: 1.2,
        pickable: false,
      }),
    ].filter(Boolean);
  }, [model, store, year, metric, scenario, exag, mode3d, showStates, selected, smoothOn, stateFilter, selectDistrict]);

  useEffect(() => { overlayRef.current?.setProps({ layers }); }, [layers]);

  // ---- playback & keys ----
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setYear((y) => {
      if (y >= LAST_YEAR) { setPlaying(false); return y; }
      return y + 1;
    }), 140);
    return () => clearInterval(t);
  }, [playing]);

  const clearSelection = () => { setSelected(null); setTab('national'); };

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range') return;
      if (e.code === 'Space') { e.preventDefault(); setPlaying((p) => !p); }
      if (e.code === 'ArrowRight') setYear((y) => Math.min(LAST_YEAR, y + 1));
      if (e.code === 'ArrowLeft') setYear((y) => Math.max(FIRST_YEAR, y - 1));
      if (e.code === 'Escape') clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const resetView = () => {
    clearSelection();
    setStateFilter('');
    mapRef.current?.flyTo({ ...(mode3d ? VIEW_3D : VIEW_2D), duration: 1400 });
  };

  const states = useMemo(() => (model ? [...new Set(model.districts.features.map((f) => f.properties.state))].sort() : []), [model]);

  useEffect(() => {
    if (!model || !stateFilter) return;
    const fs = model.districts.features.filter((f) => f.properties.state === stateFilter);
    const lons = fs.map((f) => f.properties.lon), lats = fs.map((f) => f.properties.lat);
    mapRef.current?.fitBounds([[Math.min(...lons) - 1, Math.min(...lats) - 1], [Math.max(...lons) + 1, Math.max(...lats) + 1]],
      { padding: { left: 360, right: 420, top: 140, bottom: 170 }, maxZoom: 7, duration: 1400 });
  }, [stateFilter, model]);

  const M = METRICS[metric];
  const fmt = (v, isSigned = signed(metric), m = M) =>
    (v == null || !Number.isFinite(v) ? '–' : `${isSigned && v > 0 ? '+' : ''}${v.toFixed(m.digits)}${m.unit === '%' ? '%' : ` ${m.unit}`}`);
  const isProj = model && year > model.lastObs;

  const downloadCSV = () => {
    if (!model) return;
    const rows = [['district', 'state', 'year', 'source', ...Object.keys(METRICS).map((k) => `${k}_${METRICS[k].unit}`)]];
    model.districts.features.forEach((f) => {
      const id = f.properties.id;
      rows.push([f.properties.name, f.properties.state, year, isProj ? `CMIP6 ${SCENARIOS[scenario].label}` : 'IMD observed',
        ...Object.keys(METRICS).map((k) => { const v = valueAt(model, store, scenario, k, id, year); return v == null ? '' : v.toFixed(2); })]);
    });
    const csv = rows.map((r) => r.map((c) => (/[",]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `india-climate-twin-${year}-${isProj ? scenario : 'imd'}.csv`;
    a.click();
  };

  return (
    <>
      {!model && !error && (
        <div className="loading">
          <img src={`${BASE}mark.svg`} alt="" className="brand-mark big" />
          <div className="loading-title">India Climate Digital Twin</div>
          <div className="load-track"><div className="load-bar" /></div>
          <div className="load-text">Loading district climate data…</div>
        </div>
      )}
      <div className="bg-grid" />

      <header className="site-header">
        <a href="#/dashboard" className="brand">
          <img src={`${BASE}mark.svg`} alt="" className="brand-mark" />
          <span className="brand-text"><b>Climate Twin India</b><span>District climate digital twin</span></span>
        </a>
        <nav className="main-nav" aria-label="Pages">
          {PAGES.map(([k, l]) => <a key={k} href={`#/${k}`} className={page === k ? 'active' : ''}>{l}</a>)}
        </nav>
        <div className="header-meta">
          <span className="pill">{isProj ? `${SCENARIOS[scenario].label} · ${year}` : `IMD observed · ${year}`}</span>
          <button className="btn-ghost" onClick={downloadCSV} title="Download all districts for the selected year">Download CSV</button>
        </div>
      </header>

      {error && <main className="page active page-scroll"><div className="page-wrap"><div className="hero"><h1 className="hero-title">Could not load data</h1><p className="hero-sub">{error}</p></div></div></main>}

      <main className={`page ${page === 'dashboard' && !error ? 'active' : ''}`} id="page-dashboard">
        <section className="map-wrap">
          <div ref={mapDiv} className="map" aria-label="Map of Indian districts" />

          <aside className={`ctrl ${ctrlOpen ? '' : 'min'}`}>
            <div className="ctrl-head">
              <div><b>Explore the twin</b><span>Pick an indicator, scenario and year</span></div>
              <button className="ctrl-min" onClick={() => setCtrlOpen(!ctrlOpen)} aria-label={ctrlOpen ? 'Collapse panel' : 'Expand panel'}>{ctrlOpen ? '–' : '+'}</button>
            </div>
            {ctrlOpen && (
              <div className="ctrl-body">
                <div className="ctrl-group">
                  <div className="cg-t">What to map</div>
                  <label className="dd"><span className="dd-l">Indicator</span>
                    <select value={metric} onChange={(e) => setMetric(e.target.value)}>
                      {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v.label} ({v.unit})</option>)}
                    </select>
                  </label>
                  <p className="sub">{M.desc}</p>
                  <label className="dd"><span className="dd-l">Region</span>
                    <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
                      <option value="">All India</option>
                      {states.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                  <div className="dd"><span className="dd-l">Focus district</span>
                    <DistrictSearch model={model} onPick={(id) => selectDistrict(id)} />
                  </div>
                </div>

                <div className="ctrl-group">
                  <div className="cg-t">Scenario</div>
                  <div className="scen-grid">
                    {Object.entries(SCENARIOS).map(([k, v]) => (
                      <button key={k} className={`scen ${scenario === k ? 'active' : ''}`} onClick={() => setScenario(k)}>
                        <b><i className="dot" style={{ background: v.color }} />{v.label}</b>
                        <span>{k === 'ssp245' ? 'Intermediate emissions' : 'Very high emissions'}</span>
                      </button>
                    ))}
                  </div>
                  <p className="sub">CMIP6 ensemble, used for years after {model?.lastObs ?? 'the IMD record'}.</p>
                </div>

                <div className="ctrl-group">
                  <div className="cg-t">View</div>
                  <div className="seg">
                    <button className={!mode3d ? 'active' : ''} onClick={() => setMode3d(false)}>2D map</button>
                    <button className={mode3d ? 'active' : ''} onClick={() => setMode3d(true)}>3D extruded</button>
                  </div>
                  {mode3d && (
                    <label className="dd"><span className="dd-l">Column height<output>×{exag.toFixed(1)}</output></span>
                      <input type="range" min="0.2" max="4" step="0.1" value={exag} onChange={(e) => setExag(+e.target.value)} />
                    </label>
                  )}
                  <label className="check"><input type="checkbox" checked={smoothOn} onChange={(e) => setSmoothOn(e.target.checked)} /> Smooth observed years (5-year mean)</label>
                  <label className="check"><input type="checkbox" checked={showStates} onChange={(e) => setShowStates(e.target.checked)} /> State boundaries</label>
                </div>

                <details className="ctrl-more">
                  <summary>Imagery &amp; layers</summary>
                  <label className="dd"><span className="dd-l">Base imagery</span>
                    <select value={basemap} onChange={(e) => setBasemap(e.target.value)}>
                      {Object.entries(BASEMAPS).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}
                    </select>
                  </label>
                  {OVERLAYS.map((o) => (
                    <label key={o.id} className={`check ${o.tiles ? '' : 'disabled'}`} title={o.note}>
                      <input type="checkbox" disabled={!o.tiles} checked={!!overlays[o.id]}
                        onChange={(e) => setOverlays((s) => ({ ...s, [o.id]: e.target.checked }))} />
                      {o.label}{!o.tiles && <em>not configured</em>}
                    </label>
                  ))}
                </details>
              </div>
            )}
            <div className="ctrl-foot">
              <b>{stateFilter || 'All India'}</b> · {model?.nD ?? '…'} districts · IMD {FIRST_YEAR}–{model?.lastObs ?? '…'} · CMIP6 to {LAST_YEAR}
            </div>
          </aside>

          {model && <Kpis model={model} store={store} scenario={scenario} year={year} stateFilter={stateFilter} />}

          {model && drawerOpen && (
            <aside className="drawer">
              <div className="tabs" role="tablist">
                {selected != null && <button className={tab === 'district' ? 'active' : ''} onClick={() => setTab('district')}>District</button>}
                <button className={tab === 'national' ? 'active' : ''} onClick={() => setTab('national')}>National</button>
                <button className={tab === 'rank' ? 'active' : ''} onClick={() => setTab('rank')}>Rankings</button>
                <button className="drawer-x" onClick={() => setDrawerOpen(false)} aria-label="Close">×</button>
              </div>
              <div className="panel-body">
                {tab === 'district' && selected != null && <DistrictPane model={model} store={store} id={selected} metric={metric} scenario={scenario} year={year} fmt={fmt} onClear={clearSelection} />}
                {tab === 'national' && <NationalPane model={model} year={year} />}
                {tab === 'rank' && <RankPane model={model} store={store} metric={metric} scenario={scenario} year={year} fmt={fmt} stateFilter={stateFilter} onPick={selectDistrict} />}
              </div>
            </aside>
          )}
          {!drawerOpen && <button className="drawer-open" onClick={() => setDrawerOpen(true)}>Show details</button>}

          <div className="map-legend">
            <div className="t">{M.label} ({M.unit}){signed(metric) ? ` vs ${REF[0]}–${REF[1]}` : ''}</div>
            <div className="ramp" style={{ background: gradientCSS(metric) }} />
            <div className="ticks">
              {RAMPS[metric].filter((_, i, a) => i === 0 || i === a.length - 1 || i % 2 === 0).map(([s]) => <span key={s}>{s > 0 && signed(metric) ? `+${s}` : s}</span>)}
            </div>
            <div className="note">{mode3d ? `Column height also shows ${metric === 'rainChange' ? 'the size of the change' : M.label.toLowerCase()}.` : 'Switch to 3D to extrude districts by this indicator.'}</div>
          </div>

          <div className="map-tools">
            <button onClick={() => setMode3d(!mode3d)} className="primary">{mode3d ? '2D view' : '3D view'}</button>
            <button onClick={resetView}>Reset view</button>
          </div>

          <Timeline year={year} setYear={setYear} playing={playing} setPlaying={setPlaying} lastObs={model?.lastObs ?? 2025}
            scenario={scenario} isProj={isProj} indiaValue={model ? indiaMean(model, store, scenario, metric, year) : null} fmt={fmt} metricLabel={M.label} />

          {hover && model && (
            <div className="map-tip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
              <b>{hover.f.properties.name}</b>, {hover.f.properties.state}
              <div className="m">{fmt(valueAt(model, store, scenario, metric, hover.f.properties.id, year))}</div>
              <span>{M.label} · {year}{isProj ? ` · ${SCENARIOS[scenario].label}` : ' · IMD'}</span>
            </div>
          )}
          <div className="attrib">Boundaries: LGD via datta07/INDIAN-SHAPEFILES · Climate: IMD Pune gridded data, CMIP6 (Pangeo) · Imagery: NASA GIBS, Esri</div>
        </section>
      </main>

      {page === 'method' && <MethodPage model={model} />}
      {page === 'sources' && <SourcesPage model={model} />}
    </>
  );
}

function DistrictSearch({ model, onPick }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const results = useMemo(() => {
    if (!model || q.trim().length < 2) return [];
    const s = q.trim().toLowerCase();
    return model.districts.features.filter((f) => f.properties.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, model]);
  const pick = (f) => { onPick(f.properties.id); setQ(''); };
  return (
    <div className="search-wrap">
      <input className="search" placeholder="Search a district…" value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHi((h) => Math.min(h + 1, results.length - 1));
          if (e.key === 'ArrowUp') setHi((h) => Math.max(h - 1, 0));
          if (e.key === 'Enter' && results[hi]) pick(results[hi]);
        }} aria-label="Search a district" />
      {results.length > 0 && (
        <div className="search-results">
          {results.map((f, i) => (
            <button key={f.properties.id} className={i === hi ? 'hi' : ''} onMouseDown={() => pick(f)}>
              {f.properties.name} <span>{f.properties.state}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpis({ model, store, scenario, year, stateFilter }) {
  const ids = model.districts.features.filter((f) => !stateFilter || f.properties.state === stateFilter).map((f) => f.properties.id);
  const avg = (metric, yr) => {
    let s = 0, w = 0;
    ids.forEach((d) => { const v = valueAt(model, store, scenario, metric, d, yr); if (v != null) { s += v * model.area[d]; w += model.area[d]; } });
    return w ? s / w : null;
  };
  const vals = ids.map((d) => ({ d, v: valueAt(model, store, scenario, 'warming', d, year) })).filter((r) => r.v != null);
  const hottest = vals.reduce((a, b) => (b.v > a.v ? b : a), vals[0]);
  const over15 = vals.filter((r) => r.v >= 1.5).length;
  const w = avg('warming', year), r = avg('rainChange', year), t = avg('temp', year);
  const w2050 = avg('warming', 2050), w2100 = avg('warming', 2100);
  const sg = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v.toFixed(d)}`);
  const K = [
    { k: `Warming · ${year}`, v: sg(w, 2), u: '°C', accent: true },
    { k: 'Mean temperature', v: t?.toFixed(1), u: '°C' },
    { k: 'Rainfall change', v: sg(r, 0), u: '%' },
    { k: 'Districts ≥ +1.5 °C', v: over15, u: `of ${vals.length}` },
    { k: 'Most warming', v: sg(hottest?.v), u: `°C · ${model.districts.features[hottest?.d]?.properties.name ?? ''}` },
    { k: `2050 · ${SCENARIOS[scenario].label}`, v: sg(w2050), u: '°C' },
    { k: `2100 · ${SCENARIOS[scenario].label}`, v: sg(w2100), u: '°C' },
  ];
  return (
    <div className="kpis">
      {K.map((x) => (
        <div key={x.k} className={`kpi ${x.accent ? 'accent' : ''}`}>
          <div className="k">{x.k}</div>
          <div className="v">{x.v}<small>{x.u}</small></div>
        </div>
      ))}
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
        <div className="k">All-India {metricLabel.toLowerCase()}</div>
        <div className="v">{fmt(indiaValue)}</div>
      </div>
    </div>
  );
}

function NationalPane({ model, year }) {
  const obsT = model.indiaObs;
  const proj = model.indiaProj;
  const end245 = proj.ssp245[proj.ssp245.length - 1], end585 = proj.ssp585[proj.ssp585.length - 1];
  const lastDec = obsT.slice(-10).reduce((s, d) => s + d.value, 0) / 10;
  return (
    <>
      <div className="d-head"><div><h2>All-India warming</h2><div className="d-sub">Land area of India · change vs 1951–1980</div></div></div>
      <div className="section">
        <h3>Headline</h3>
        <div className="mini-kpis">
          <div className="mk"><div className="k">Last decade (IMD)</div><div className="v">{lastDec >= 0 ? '+' : ''}{lastDec.toFixed(2)}<small>°C</small></div></div>
          <div className="mk"><div className="k">2100 · SSP2-4.5</div><div className="v" style={{ color: SCENARIOS.ssp245.color }}>+{end245.p50.toFixed(1)}<small>°C</small></div></div>
          <div className="mk"><div className="k">2100 · SSP5-8.5</div><div className="v" style={{ color: SCENARIOS.ssp585.color }}>+{end585.p50.toFixed(1)}<small>°C</small></div></div>
        </div>
      </div>
      <div className="section">
        <h3>Temperature change, 1951–2100</h3>
        <Chart observed={obsT} projected={proj} year={year} unit="°C" digits={2} lastObs={model.lastObs} />
        <p className="hint">Shaded bands: 10th–90th percentile of {model.proj.models.length} CMIP6 models. Dashed line: selected year.</p>
      </div>
    </>
  );
}

function RankPane({ model, store, metric, scenario, year, fmt, stateFilter, onPick }) {
  const M = METRICS[metric];
  const [dir, setDir] = useState('top');
  const rows = useMemo(() => {
    const r = model.districts.features
      .filter((f) => !stateFilter || f.properties.state === stateFilter)
      .map((f) => ({ f, v: valueAt(model, store, scenario, metric, f.properties.id, year) }))
      .filter((x) => x.v != null);
    r.sort((a, b) => (dir === 'top' ? b.v - a.v : a.v - b.v));
    return r.slice(0, 25);
  }, [model, store, scenario, metric, year, dir, stateFilter]);
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), 1e-6);
  return (
    <>
      <div className="d-head"><div><h2>Rankings</h2><div className="d-sub">{M.label} · {year}{year > model.lastObs ? ` · ${SCENARIOS[scenario].label}` : ' · IMD'}{stateFilter ? ` · ${stateFilter}` : ''}</div></div></div>
      <div className="seg small">
        <button className={dir === 'top' ? 'active' : ''} onClick={() => setDir('top')}>Highest</button>
        <button className={dir === 'bottom' ? 'active' : ''} onClick={() => setDir('bottom')}>Lowest</button>
      </div>
      <ol className="rank">
        {rows.map(({ f, v }) => (
          <li key={f.properties.id} onClick={() => onPick(f.properties.id)}>
            <span className="nm">{f.properties.name}<em>{f.properties.state}</em></span>
            <span className="bar"><i style={{ width: `${(Math.abs(v) / max) * 100}%`, background: `rgb(${colorFor(metric, v).slice(0, 3).join(',')})` }} /></span>
            <b>{fmt(v)}</b>
          </li>
        ))}
      </ol>
    </>
  );
}

function DistrictPane({ model, store, id, metric, scenario, year, fmt, onClear }) {
  const f = model.districts.features[id];
  const M = METRICS[metric];
  const b = model.baselines[id];
  const obsRaw = districtSeries(model, model.series, 'ssp245', metric, id).filter((d) => d.year <= model.lastObs);
  const obsS = districtSeries(model, store, 'ssp245', metric, id).filter((d) => d.year <= model.lastObs);
  const proj = Object.fromEntries(Object.keys(SCENARIOS).map((sc) => [sc, districtSeries(model, store, sc, metric, id).filter((d) => d.year > model.lastObs)]));
  const at = (sc, y) => valueAt(model, store, sc, metric, id, y);
  const wRaw = districtSeries(model, model.series, 'ssp245', 'warming', id).filter((d) => d.year <= model.lastObs);
  const lastDec = (() => { const v = wRaw.slice(-10).filter((d) => d.value != null); return v.reduce((s, d) => s + d.value, 0) / v.length; })();
  return (
    <>
      <div className="d-head">
        <div>
          <h2>{f.properties.name}</h2>
          <div className="d-sub">{f.properties.state} · {f.properties.area.toLocaleString('en-IN')} km² · {f.properties.lat.toFixed(2)}°N {f.properties.lon.toFixed(2)}°E</div>
        </div>
        <button className="btn-ghost" onClick={onClear}>Clear</button>
      </div>
      <div className="section">
        <h3>Key indicators · {M.label.toLowerCase()}</h3>
        <div className="mini-kpis">
          <div className="mk"><div className="k">{year}{year > model.lastObs ? ` · ${SCENARIOS[scenario].label}` : ''}</div><div className="v">{fmt(at(scenario, year))}</div></div>
          <div className="mk"><div className="k">2050 · {SCENARIOS[scenario].label}</div><div className="v">{fmt(at(scenario, 2050))}</div></div>
          <div className="mk"><div className="k">2100 · {SCENARIOS[scenario].label}</div><div className="v">{fmt(at(scenario, 2100))}</div></div>
        </div>
      </div>
      <div className="section">
        <h3>{M.label}, 1951–2100</h3>
        <Chart observed={obsS} rawObserved={obsRaw} projected={proj} year={year} unit={M.unit === '%' ? '%' : M.unit === 'mm' ? ' mm' : '°C'}
          digits={M.digits} lastObs={model.lastObs} zeroLine={signed(metric)} />
        <p className="hint">Thin line: annual IMD values. Bold line: 5-year mean. Projections: CMIP6 ensemble median (11-year mean) added to this district's 1995–2014 IMD mean.</p>
      </div>
      <div className="section">
        <h3>Climate baseline (IMD)</h3>
        <table className="facts">
          <tbody>
            <tr><td>Mean temperature 1951–1980</td><td>{b.tRef?.toFixed(1)} °C</td></tr>
            <tr><td>Mean temperature 1995–2014</td><td>{b.tBase?.toFixed(1)} °C</td></tr>
            <tr><td>Annual rainfall 1951–1980</td><td>{b.pRef?.toFixed(0)} mm</td></tr>
            <tr><td>Annual rainfall 1995–2014</td><td>{b.pBase?.toFixed(0)} mm</td></tr>
            <tr><td>Warming, last 10 observed years</td><td>{fmt(lastDec, true, METRICS.warming)}</td></tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
