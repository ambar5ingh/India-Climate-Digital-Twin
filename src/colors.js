// Continuous colour ramps for the district layer. Diverging ramps use a neutral
// grey midpoint (no change) and two hue arms; sequential ramps run one direction.

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export const RAMPS = {
  warming: [
    [-1.5, '#2166ac'], [-0.5, '#92c5de'], [0, '#ececec'], [0.5, '#fddbc7'],
    [1.5, '#f4a582'], [2.5, '#e8743b'], [3.5, '#d6604d'], [5, '#b2182b'], [6.5, '#67001f'],
  ],
  temp: [
    [5, '#2c4a8a'], [15, '#4f9ac0'], [20, '#9fd0c7'], [24, '#f6dc7a'],
    [27, '#f2a541'], [29, '#e8743b'], [32, '#b2182b'],
  ],
  rainChange: [
    [-40, '#8c510a'], [-20, '#c98b3a'], [-5, '#f0e2c0'], [0, '#ececec'],
    [5, '#a3d5cc'], [20, '#35978f'], [40, '#01665e'],
  ],
  rain: [
    [150, '#b86b25'], [500, '#d8b365'], [900, '#c7d9a0'], [1300, '#6fbfa6'],
    [2000, '#2b8cbe'], [3000, '#1d5aa8'], [4500, '#2a2d7c'],
  ],
};
const PARSED = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, v.map(([s, c]) => [s, hex(c)])]));

export function colorFor(metric, v) {
  if (v == null || Number.isNaN(v)) return [210, 216, 226, 200];
  const r = PARSED[metric];
  if (v <= r[0][0]) return [...r[0][1], 255];
  for (let i = 1; i < r.length; i++) {
    if (v <= r[i][0]) {
      const t = (v - r[i - 1][0]) / (r[i][0] - r[i - 1][0]);
      const a = r[i - 1][1], b = r[i][1];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 255];
    }
  }
  return [...r[r.length - 1][1], 255];
}

export function gradientCSS(metric) {
  const r = RAMPS[metric];
  const lo = r[0][0], hi = r[r.length - 1][0];
  return `linear-gradient(90deg, ${r.map(([s, c]) => `${c} ${(((s - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(', ')})`;
}

// metres of extrusion per unit of the metric, before the user's exaggeration
export function elevationFor(metric, v) {
  if (v == null || Number.isNaN(v)) return 0;
  switch (metric) {
    case 'warming': return Math.max(v, 0) * 80000 + 3000;
    case 'temp': return Math.max(v - 5, 0) * 11000;
    case 'rainChange': return Math.abs(v) * 6000 + 4000;
    case 'rain': return v * 110;
    default: return 0;
  }
}
