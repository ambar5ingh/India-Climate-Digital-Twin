// Data loading and the climate model of the twin.
//
// Observed: IMD gridded data aggregated to districts (public/data/imd_observed.json)
// Projected: CMIP6 ensemble-median change vs 1995-2014 (public/data/projections.json),
//            added to each district's IMD 1995-2014 mean ("delta method").

const BASE = import.meta.env.BASE_URL;

export const FIRST_YEAR = 1951;
export const LAST_YEAR = 2100;
export const REF = [1951, 1980]; // reference period for anomalies
export const PROJ_BASE = [1995, 2014]; // CMIP6 baseline period

export const SCENARIOS = {
  ssp245: { label: 'SSP2-4.5', long: 'Middle of the road: emissions peak mid-century', color: '#e08a00' },
  ssp585: { label: 'SSP5-8.5', long: 'Fossil-fuelled development: very high emissions', color: '#c62828' },
};

export const METRICS = {
  warming: { label: 'Warming', unit: '°C', desc: 'Annual mean temperature change vs 1951–1980', digits: 1 },
  temp: { label: 'Temperature', unit: '°C', desc: 'Annual mean of daily Tmax and Tmin', digits: 1 },
  rainChange: { label: 'Rainfall change', unit: '%', desc: 'Annual rainfall change vs 1951–1980', digits: 0 },
  rain: { label: 'Rainfall', unit: 'mm', desc: 'Annual total rainfall', digits: 0 },
};

async function getJSON(name) {
  const r = await fetch(`${BASE}data/${name}`);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}

function mean(arr, years, [a, b]) {
  let s = 0, n = 0;
  for (let i = 0; i < years.length; i++) {
    if (years[i] >= a && years[i] <= b && arr[i] != null) { s += arr[i]; n++; }
  }
  return n ? s / n : null;
}

function smooth(arr, w) {
  if (w <= 1) return arr;
  const h = Math.floor(w / 2);
  return arr.map((_, i) => {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(arr.length - 1, i + h); j++) {
      if (arr[j] != null) { s += arr[j]; n++; }
    }
    return n ? s / n : null;
  });
}

export async function loadAll() {
  const [districts, states, obs, proj] = await Promise.all([
    getJSON('districts.geojson'),
    getJSON('states.geojson'),
    getJSON('imd_observed.json'),
    getJSON('projections.json'),
  ]);
  return buildModel(districts, states, obs, proj);
}

function buildModel(districts, states, obs, proj) {
  const lastObs = obs.years[obs.years.length - 1];
  const years = [];
  for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) years.push(y);
  const nY = years.length;
  const nD = districts.features.length;

  // series[scenario][metric] = Float32Array(nD * nY), row-major by district
  const series = {};
  const smoothSeries = {};
  for (const sc of Object.keys(SCENARIOS)) {
    series[sc] = {}; smoothSeries[sc] = {};
    for (const m of Object.keys(METRICS)) {
      series[sc][m] = new Float32Array(nD * nY).fill(NaN);
      smoothSeries[sc][m] = new Float32Array(nD * nY).fill(NaN);
    }
  }
  const baselines = [];

  for (let d = 0; d < nD; d++) {
    const T = obs.T[d], P = obs.P[d];
    const tRef = mean(T, obs.years, REF), pRef = mean(P, obs.years, REF);
    const tBase = mean(T, obs.years, PROJ_BASE), pBase = mean(P, obs.years, PROJ_BASE);
    baselines.push({ tRef, pRef, tBase, pBase });
    for (const sc of Object.keys(SCENARIOS)) {
      const dT = proj.scenarios[sc].dT[d], dP = proj.scenarios[sc].dP[d];
      const tSeries = years.map((y) => {
        if (y <= lastObs) return T[y - obs.years[0]] ?? null;
        const k = y - proj.years[0];
        return tBase != null && dT[k] != null ? tBase + dT[k] : null;
      });
      const pSeries = years.map((y) => {
        if (y <= lastObs) return P[y - obs.years[0]] ?? null;
        const k = y - proj.years[0];
        return pBase != null && dP[k] != null ? pBase * (1 + dP[k] / 100) : null;
      });
      // smoothing applies to the observed part only (projections are already 11-yr means)
      const nObs = lastObs - FIRST_YEAR + 1;
      const tS = smooth(tSeries.slice(0, nObs), 5).concat(tSeries.slice(nObs));
      const pS = smooth(pSeries.slice(0, nObs), 5).concat(pSeries.slice(nObs));
      const put = (store, t, p) => {
        for (let i = 0; i < nY; i++) {
          const o = d * nY + i;
          const tv = t[i], pv = p[i];
          if (tv != null) {
            store.temp[o] = tv;
            if (tRef != null) store.warming[o] = tv - tRef;
          }
          if (pv != null) {
            store.rain[o] = pv;
            if (pRef) store.rainChange[o] = (pv / pRef - 1) * 100;
          }
        }
      };
      put(series[sc], tSeries, pSeries);
      put(smoothSeries[sc], tS, pS);
    }
  }

  // All-India series (area weighted) for the headline chart
  const area = districts.features.map((f) => f.properties.area);
  const aSum = area.reduce((a, b) => a + b, 0);
  const indiaObsT = obs.india.T;
  const indiaRef = mean(indiaObsT, obs.years, REF);
  const indiaBase = mean(indiaObsT, obs.years, PROJ_BASE);
  const indiaObs = obs.years.map((y, i) => ({ year: y, value: indiaObsT[i] - indiaRef }));
  const indiaProj = {};
  for (const sc of Object.keys(SCENARIOS)) {
    const q = proj.scenarios[sc].dT_india;
    indiaProj[sc] = proj.years
      .map((y, k) => ({
        year: y,
        p10: indiaBase + q.p10[k] - indiaRef,
        p50: indiaBase + q.p50[k] - indiaRef,
        p90: indiaBase + q.p90[k] - indiaRef,
      }))
      .filter((r) => r.year > lastObs);
  }

  return {
    districts, states, obs, proj, years, nY, nD, lastObs, series, smoothSeries, baselines,
    area, aSum, indiaObs, indiaProj, indiaRef,
  };
}

export function valueAt(model, store, scenario, metric, d, year) {
  const v = store[scenario][metric][d * model.nY + (year - FIRST_YEAR)];
  return Number.isNaN(v) ? null : v;
}

export function districtSeries(model, store, scenario, metric, d) {
  const out = [];
  const arr = store[scenario][metric];
  for (let i = 0; i < model.nY; i++) {
    const v = arr[d * model.nY + i];
    out.push({ year: FIRST_YEAR + i, value: Number.isNaN(v) ? null : v });
  }
  return out;
}

export function indiaMean(model, store, scenario, metric, year) {
  const arr = store[scenario][metric];
  const i = year - FIRST_YEAR;
  let s = 0, w = 0;
  for (let d = 0; d < model.nD; d++) {
    const v = arr[d * model.nY + i];
    if (!Number.isNaN(v)) { s += v * model.area[d]; w += model.area[d]; }
  }
  return w ? s / w : null;
}
