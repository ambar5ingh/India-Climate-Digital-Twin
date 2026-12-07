import React, { useMemo, useRef, useState } from 'react';
import { SCENARIOS } from './data.js';

// Time-series chart: observed line, two scenario lines (optionally with p10-p90 bands),
// a marker for the selected year, and a crosshair tooltip.
export default function Chart({ observed, projected, year, unit, digits = 1, height = 170, lastObs, zeroLine = true, rawObserved }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 340, H = height, m = { l: 34, r: 10, t: 10, b: 22 };

  const { x, y, yTicks, all } = useMemo(() => {
    const vals = [];
    const push = (v) => v != null && Number.isFinite(v) && vals.push(v);
    observed.forEach((d) => push(d.value));
    (rawObserved || []).forEach((d) => push(d.value));
    Object.values(projected).forEach((s) => s.forEach((d) => { push(d.value ?? d.p50); push(d.p10); push(d.p90); }));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (zeroLine) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const pad = (hi - lo) * 0.08 || 1;
    lo -= pad; hi += pad;
    const x = (yr) => m.l + ((yr - 1951) / (2100 - 1951)) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const step = niceStep((hi - lo) / 4);
    const yTicks = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) yTicks.push(+t.toFixed(6));
    return { x, y, yTicks, all: vals };
  }, [observed, projected, H, zeroLine, rawObserved]);

  if (!all.length) return <div className="chart-empty">No data</div>;

  const path = (pts, key = 'value') => {
    let d = '', pen = false;
    for (const p of pts) {
      const v = p[key];
      if (v == null || !Number.isFinite(v)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${x(p.year).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const band = (pts) => {
    const top = pts.map((p) => `${x(p.year).toFixed(1)},${y(p.p90).toFixed(1)}`);
    const bot = pts.slice().reverse().map((p) => `${x(p.year).toFixed(1)},${y(p.p10).toFixed(1)}`);
    return `M${top.join('L')}L${bot.join('L')}Z`;
  };

  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const yr = Math.round(1951 + ((px - m.l) / (W - m.l - m.r)) * (2100 - 1951));
    if (yr < 1951 || yr > 2100) return setHover(null);
    setHover(yr);
  };
  const fmt = (v) => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 && zeroLine ? '+' : ''}${v.toFixed(digits)}${unit}`);
  const at = (arr, yr) => arr.find((d) => d.year === yr);
  const hv = hover && {
    obs: at(observed, hover),
    sc: Object.fromEntries(Object.entries(projected).map(([k, s]) => [k, at(s, hover)])),
  };

  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} role="img" aria-label="Time series chart">
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className={t === 0 && zeroLine ? 'grid zero' : 'grid'} />
            <text x={m.l - 5} y={y(t) + 3} className="tick" textAnchor="end">{t}</text>
          </g>
        ))}
        {[1960, 1980, 2000, 2020, 2040, 2060, 2080, 2100].map((t) => (
          <text key={t} x={x(t)} y={H - 6} className="tick" textAnchor="middle">{t}</text>
        ))}
        <rect x={x(lastObs)} y={m.t} width={x(2100) - x(lastObs)} height={H - m.t - m.b} className="proj-zone" />
        {Object.entries(projected).map(([k, s]) => s[0]?.p10 != null && (
          <path key={`b${k}`} d={band(s)} fill={SCENARIOS[k].color} opacity="0.14" />
        ))}
        {rawObserved && <path d={path(rawObserved)} className="line-raw" />}
        <path d={path(observed)} className="line-obs" />
        {Object.entries(projected).map(([k, s]) => (
          <path key={k} d={path(s, s[0]?.p50 != null ? 'p50' : 'value')} stroke={SCENARIOS[k].color} className="line-proj" />
        ))}
        <line x1={x(year)} x2={x(year)} y1={m.t} y2={H - m.b} className="year-marker" />
        {hover && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={H - m.b} className="crosshair" />}
      </svg>
      {hv && (
        <div className="chart-tip" style={{ left: `${Math.min(70, ((x(hover) / W) * 100))}%` }}>
          <b>{hover}</b>
          {hv.obs && hv.obs.value != null && <div><i className="sw obs" /> Observed {fmt(hv.obs.value)}</div>}
          {Object.entries(hv.sc).map(([k, d]) => d && (
            <div key={k}><i className="sw" style={{ background: SCENARIOS[k].color }} /> {SCENARIOS[k].label} {fmt(d.p50 ?? d.value)}
              {d.p10 != null && <span className="muted"> ({fmt(d.p10)} to {fmt(d.p90)})</span>}</div>
          ))}
        </div>
      )}
      <div className="chart-legend">
        <span><i className="sw obs" /> IMD observed</span>
        {Object.keys(projected).map((k) => (
          <span key={k}><i className="sw" style={{ background: SCENARIOS[k].color }} /> {SCENARIOS[k].label}</span>
        ))}
      </div>
    </div>
  );
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}
