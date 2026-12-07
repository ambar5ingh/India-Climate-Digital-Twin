import React from 'react';

export function MethodPage({ model }) {
  return (
    <main className="page active page-scroll">
      <div className="page-wrap">
        <div className="hero">
          <h1 className="hero-title">How the twin is <span className="gradient-text">built</span></h1>
          <p className="hero-sub">Observed climate from IMD gridded data is joined to CMIP6 projections for every district, so one timeline runs from 1951 to 2100.</p>
        </div>
        <div className="cards">
          <div className="card">
            <h2><span className="n">1</span>Observed climate, 1951–{model?.lastObs ?? '…'}</h2>
            <p>India Meteorological Department (IMD) Pune gridded daily data: rainfall at 0.25° (Pai et al., 2014) and maximum and minimum temperature at 1.0° (Srivastava et al., 2009). For each year, temperature is the mean of daily Tmax and Tmin; rainfall is the annual total.</p>
            <p>District values are area-weighted averages of the 0.25° cells whose centres fall inside the district. Temperature is first interpolated bilinearly from 1.0° to 0.25°. Small districts with no cell centre take the nearest cell.</p>
          </div>
          <div className="card">
            <h2><span className="n">2</span>Projections to 2100</h2>
            <p>CMIP6 monthly near-surface air temperature (tas) and precipitation (pr) under SSP2-4.5 and SSP5-8.5, one run from each of {model?.proj.models.length ?? 16} models. For every model the change is taken against its own 1995–2014 historical mean and sampled at each district.</p>
            <p>The ensemble median is smoothed with an 11-year running mean. It is added to the district's IMD 1995–2014 mean temperature, or applied as a percentage to its IMD 1995–2014 rainfall (the delta method).</p>
          </div>
          <div className="card">
            <h2><span className="n">3</span>Indicators</h2>
            <table className="facts">
              <tbody>
                <tr><td><b>Warming</b></td><td>Annual mean temperature minus the district's 1951–1980 mean (°C)</td></tr>
                <tr><td><b>Temperature</b></td><td>Annual mean of daily Tmax and Tmin (°C)</td></tr>
                <tr><td><b>Rainfall change</b></td><td>Annual rainfall relative to the 1951–1980 mean (%)</td></tr>
                <tr><td><b>Rainfall</b></td><td>Annual total rainfall (mm)</td></tr>
              </tbody>
            </table>
            <p className="hint">Observed years can be shown as 5-year centred means to reduce year-to-year noise. The All-India figures are area-weighted over all districts.</p>
          </div>
          <div className="card">
            <h2><span className="n">4</span>Limitations</h2>
            <ul>
              <li>Projections are not bias-corrected or dynamically downscaled, so neighbouring districts inside one global-model cell show similar changes.</li>
              <li>IMD temperature is on a 1° grid with few stations in the high Himalaya; districts such as Leh read warmer than local station records.</li>
              <li>The step between the last observed year and the first projected year is natural variability that the ensemble mean averages out.</li>
              <li>A prototype for discussion. Not an official product of the Government of India or IMD.</li>
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}

const SOURCES = [
  ['IMD gridded rainfall (0.25°)', 'Pai, D.S. et al. (2014). Mausam 65(1), 1–18. Daily, 1901 onwards.', 'https://www.imdpune.gov.in/'],
  ['IMD gridded temperature (1.0°)', 'Srivastava, A.K. et al. (2009). Atmospheric Science Letters 10, 249–254. Daily Tmax/Tmin, 1951 onwards.', 'https://www.imdpune.gov.in/'],
  ['CMIP6 projections', 'World Climate Research Programme CMIP6, ScenarioMIP. Accessed through the Pangeo public archive on Google Cloud.', 'https://pangeo-data.github.io/pangeo-cmip6-cloud/'],
  ['District and state boundaries', 'Local Government Directory based shapefiles (datta07/INDIAN-SHAPEFILES), simplified for the web.', 'https://github.com/datta07/INDIAN-SHAPEFILES'],
  ['NASA EOSDIS GIBS', 'VIIRS Black Marble, Blue Marble, MODIS true colour and MODIS NDVI imagery tiles.', 'https://nasa-gibs.github.io/gibs-api-docs/'],
  ['Esri World Imagery', 'Satellite basemap tiles.', 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9'],
  ['Google Earth Engine (optional)', 'Any Earth Engine map tile URL can be added at build time (VITE_GEE_TILE_URL).', 'https://earthengine.google.com/'],
  ['ISRO Bhuvan (optional)', 'A Bhuvan WMS layer, such as land use and land cover, can be added at build time (VITE_BHUVAN_WMS_URL).', 'https://bhuvan.nrsc.gov.in/'],
  ['Forest Survey of India', 'Not yet connected: FSI publishes no tile service. District forest cover from the India State of Forest Report can be added as data.', 'https://fsi.nic.in/'],
];

export function SourcesPage({ model }) {
  return (
    <main className="page active page-scroll">
      <div className="page-wrap">
        <div className="hero">
          <h1 className="hero-title">Data <span className="gradient-text">&amp; sources</span></h1>
          <p className="hero-sub">All data is open and bundled with the site as static files. The IMD series is refreshed each February by a GitHub Action.</p>
        </div>
        <div className="card">
          <table className="src-table">
            <thead><tr><th>Dataset</th><th>Details</th></tr></thead>
            <tbody>
              {SOURCES.map(([a, b, u]) => (
                <tr key={a}><td><a href={u} target="_blank" rel="noreferrer">{a}</a></td><td>{b}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {model && (
          <div className="card">
            <h2>CMIP6 models used</h2>
            <div className="chips">{model.proj.models.map((m) => <span key={m} className="chip">{m}</span>)}</div>
          </div>
        )}
      </div>
    </main>
  );
}
