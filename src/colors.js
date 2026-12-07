// Continuous colour ramps for the district layer. Diverging ramps use a neutral
// grey midpoint (no change) and two hue arms; sequential ramps run one direction.

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

export const RAMPS = {
  warming: [
    [-1.5, '#2f6fbf'], [-0.5, '#7fa8d8'], [0, '#a7a7a7'], [0.5, '#f6dc7a'],
    [1.5, '#f2a541'], [2.5, '#e8743b'], [3.5, '#d1432f'], [5, '#a3122c'], [6.5, '#5e0b3a'],
  ],
  temp: [
    [5, '#2c4a8a'], [15, '#4f9ac0'], [20, '#9fd0c7'], [24, '#f6dc7a'],
    [27, '#f2a541'], [29, '#e8743b'], [32, '#b2182b'],
  ],
  rainChange: [
    [-40, '#8c510a'], [-20, '#c98b3a'], [-5, '#d9c9a3'], [0, '#a7a7a7'],
    [5, '#a3d5cc'], [20, '#35978f'], [40, '#01665e'],
  ],
  rain: [
    [150, '#b86b25'], [500, '#d8b365'], [900, '#c7d9a0'], [1300, '#6fbfa6'],
    [2000, '#2b8cbe'], [3000, '#1d5aa8'], [4500, '#2a2d7c'],
  ],
};
const PARSED = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, v.map(([s, c]) => [s, hex(c)])]));

export function colorFor(metric, v) {
  if (v == null || Number.isNaN(v)) return [70, 78, 92, 120];
  const r = PARSED[metric];
  if (v <= r[0][0]) return [...r[0][1], 235];
  for (let i = 1; i < r.length; i++) {
    if (v <= r[i][0]) {
      const t = (v - r[i - 1][0]) / (r[i][0] - r[i - 1][0]);
      const a = r[i - 1][1], b = r[i][1];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 235];
    }
  }
  return [...r[r.length - 1][1], 235];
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
    case 'warming': return Math.max(v, 0) * 110000 + 4000;
    case 'temp': return Math.max(v - 5, 0) * 11000;
    case 'rainChange': return Math.abs(v) * 6000 + 4000;
    case 'rain': return v * 110;
    default: return 0;
  }
}
