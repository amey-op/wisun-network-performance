import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer, ScatterChart, Scatter, LineChart, Line, BarChart, Bar, ComposedChart,
  XAxis, YAxis, ZAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, LabelList,
} from 'recharts';
import { FlaskConical, Radio, Activity, Zap, GitBranch, Cpu, Table2, Clock } from 'lucide-react';
import './FieldAnalysis.css';
import powerData from './powerData.json';
import { MA, maSaving } from './verdicts';

const API = import.meta.env.VITE_API_BASE || '/api';
// series slots (validated palette): LOS = slot 1, NLOS = slot 2, third series = slot 3
const C = { LOS: 'var(--fa-s1)', NLOS: 'var(--fa-s2)', third: 'var(--fa-s3)' };
const POWER_COLOR = { 10: 'var(--fa-s3)', 14: 'var(--fa-s1)', 20: 'var(--fa-s2)' };
const axis = { stroke: 'var(--text-muted)', fontSize: 11, tickLine: false };
const grid = <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />;
const fmt = (v, u = '') => (v == null ? '—' : `${v}${u}`);


// a point with its place name next to it (2px surface ring keeps overlapping points apart)
const point = (diamond, { label = false, pos = 'top', size = 9 } = {}) => (props) => {
  const { cx, cy, fill, payload } = props;
  if (cx == null || cy == null) return null;
  const hollow = String(payload?.verdict || '').startsWith('unclear');      // signal did not follow the power
  const look = hollow
    ? { fill: 'var(--bg-surface)', stroke: fill, strokeWidth: 3 }
    : { fill, stroke: 'var(--bg-surface)', strokeWidth: 2.5 };
  const k = size + 2;                                                        // diamonds read smaller, so a bit bigger
  const mark = diamond
    ? <path d={`M${cx},${cy - k} L${cx + k},${cy} L${cx},${cy + k} L${cx - k},${cy} Z`} strokeLinejoin="round" {...look} />
    : <circle cx={cx} cy={cy} r={size} {...look} />;
  if (!label) return mark;
  const where = payload?.labelPos || pos;
  const t = where === 'right' ? { x: cx + size + 6, y: cy + 4, a: 'start' }
    : where === 'left' ? { x: cx - size - 6, y: cy + 4, a: 'end' }
    : where === 'bottom' ? { x: cx, y: cy + size + 16, a: 'middle' }
    : { x: cx, y: cy - size - 7, a: 'middle' };
  return (<g>{mark}<text x={t.x} y={t.y} textAnchor={t.a} fontSize={12} fontWeight={600} fill="var(--text-primary)"
    paintOrder="stroke" stroke="var(--bg-surface)" strokeWidth={3}>{payload?.place}</text></g>);
};

function Tip({ active, payload, rows }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="fa-tip">
      {rows(p).map(([k, v]) => (<div key={k}><span>{k}</span><b>{v}</b></div>))}
    </div>
  );
}

function Card({ icon: Icon, title, takeaway, table, children, wide }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <div className={`panel fa-card ${wide ? 'fa-wide' : ''}`}>
      <div className="panel-header">
        <div className="panel-title"><Icon size={16} /><span>{title}</span></div>
        {table && (
          <button className={`fa-tbtn ${showTable ? 'on' : ''}`} onClick={() => setShowTable(!showTable)}>
            <Table2 size={13} /> {showTable ? 'Chart' : 'Table'}
          </button>
        )}
      </div>
      {takeaway && <p className="fa-takeaway">{takeaway}</p>}
      {showTable && table ? <DataTable {...table} /> : children}
    </div>
  );
}

function DataTable({ cols, rows }) {
  return (
    <div className="fa-table-wrap">
      <table className="fa-table">
        <thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c[0]}>{fmt(r[c[0]])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

// ---- power profile: current drawn while transmitting, measured with the Energy Profiler (power_analysis/POWER_ANALYSIS.md)
const PP = powerData;
const POWER_SHADE = { 20: '#0b5cad', 14: '#2a78d6', 10: '#5b9be3', 5: '#86b6ec', 0: '#b3d2f4' };

function PowerProfile() {
  const bp = PP.by_power;                                  // 20 dBm first
  const lo = bp[bp.length - 1];
  const burst = useMemo(() => {
    const n = Math.max(...Object.values(PP.bursts).map((a) => a.length));
    return Array.from({ length: n }, (_, i) => {
      const row = { ms: i * PP.burst_step_ms };
      Object.keys(PP.bursts).forEach((p) => { row[`p${p}`] = PP.bursts[p][i] ?? null; });
      return row;
    });
  }, []);
  return (
    <>
      <Card wide icon={Zap} title="Power profile: the transmit bursts at every power"
        takeaway={`Each peak is the node transmitting one packet (LL4 captures, 10 ms samples). The flat top is the current the radio draws while transmitting: it falls from ${bp[0].peak} mA at 20 dBm to ${lo.peak} mA at 0 dBm, on a baseline of about 10–12 mA. Lower power means a lower peak, so less energy per packet.`}>
        <div className="fa-chart" style={{ height: 290 }}>
          <ResponsiveContainer>
            <LineChart data={burst} margin={{ top: 10, right: 16, bottom: 18, left: 0 }}>
              {grid}
              <XAxis dataKey="ms" type="number" domain={[0, 'dataMax']} unit=" ms" {...axis} />
              <YAxis domain={[0, 110]} unit=" mA" {...axis} />
              <Tooltip content={<Tip rows={(p) => [['Time', `${p.ms} ms`], ...bp.map((r) => [`${r.tx} dBm`, p[`p${r.tx}`] == null ? '—' : `${p[`p${r.tx}`]} mA`])]} />} />
              <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
              {bp.map((r) => (
                <Line key={r.tx} type="monotone" dataKey={`p${r.tx}`} name={`${r.tx} dBm · ${r.peak} mA`} stroke={POWER_SHADE[r.tx]} strokeWidth={2}
                  strokeDasharray={r.tx === 5 ? '6 3' : r.tx === 0 ? '2 3' : undefined} dot={false} connectNulls isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card wide icon={Zap} title="Peak height and power saved against 20 dBm"
        takeaway="The height of the transmit peak at each power, and roughly how much less power the radio uses while transmitting than at 20 dBm.">
        <div className="fa-peaks">
          {bp.map((r) => (
            <div key={r.tx} className="fa-peak-row">
              <b className="fa-peak-tx">{r.tx} dBm</b>
              <div className="fa-peak-track"><div className="fa-peak-bar" style={{ width: `${(r.peak / bp[0].peak) * 100}%`, background: POWER_SHADE[r.tx] }} /></div>
              <span className="fa-peak-val">{r.peak} mA</span>
              <span className="fa-peak-save">{r.tx === 20 ? 'reference' : `≈ ${Math.round(r.peak_saving)} % less`}</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

// ---- how close the AI is: measured against predicted, one row per place (each place predicted without its own data)
function AiCheck({ held, maePdr, maeRsl }) {
  const [metric, setMetric] = useState('pdr');
  const [tx, setTx] = useState(10);
  const pdr = metric === 'pdr';
  const [mk, pk] = pdr ? ['measured_pdr', 'predicted_pdr'] : ['measured_rsl', 'predicted_rsl'];
  const rows = held.filter((r) => r.tx === tx).sort((x, y) => x.distance_m - y.distance_m);
  const off = (r) => Math.abs(r[pk] - r[mk]);
  const avg = rows.length ? rows.reduce((t, r) => t + off(r), 0) / rows.length : null;
  const len = (v) => Math.max(2, Math.min(100, pdr ? v : ((v + 110) / 80) * 100));      // signal: −110 dBm = empty, −30 dBm = full
  const tone = (x) => (x <= (pdr ? 3 : 4) ? 'var(--accent-emerald)' : x <= (pdr ? 8 : 10) ? 'var(--accent-amber)' : 'var(--accent-rose)');
  const unit = pdr ? 'pts' : 'dB';
  return (
    <Card wide icon={Cpu} title="How close is the AI's prediction?"
      takeaway={`For every place, the AI predicts the result without ever having seen that place's data. Blue is what was measured, orange is what the AI predicted, and the number on the right is how far off it was. Over all places it is off by about ${maePdr} points of delivery and ${maeRsl} dB of signal.`}>
      <div className="fa-ai-controls">
        <div className="fa-seg">
          <button className={pdr ? 'on' : ''} onClick={() => setMetric('pdr')}>Delivery (%)</button>
          <button className={!pdr ? 'on' : ''} onClick={() => setMetric('rsl')}>Signal (dBm)</button>
        </div>
        <div className="fa-seg">
          {[10, 14, 20].map((p) => <button key={p} className={tx === p ? 'on' : ''} onClick={() => setTx(p)}>{p} dBm</button>)}
        </div>
        {avg != null && <span className="fa-ai-avg">At {tx} dBm the AI is off by <b>{avg.toFixed(1)} {unit}</b> on average</span>}
      </div>
      <div className="fa-ai-legend"><span><i style={{ background: 'var(--fa-s1)' }} /> Measured</span><span><i style={{ background: 'var(--fa-s2)' }} /> AI prediction</span></div>
      <div className="fa-ai-list">
        {rows.map((r) => {
          const x = off(r);
          return (
            <div key={`${r.place}-${r.tx}`} className="fa-ai-row">
              <span className="fa-ai-place"><b>{r.place}</b><small>{r.distance_m} m · {r.environment}</small></span>
              <div className="fa-ai-bars">
                <div className="fa-ai-bar" style={{ width: `${len(r[mk])}%`, background: 'var(--fa-s1)' }}><span>{r[mk].toFixed(1)}{pdr ? ' %' : ' dBm'}</span></div>
                <div className="fa-ai-bar" style={{ width: `${len(r[pk])}%`, background: 'var(--fa-s2)' }}><span>{r[pk].toFixed(1)}{pdr ? ' %' : ' dBm'}</span></div>
              </div>
              <span className="fa-ai-off" style={{ color: tone(x) }}>off by {x.toFixed(1)} {unit}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}


// ---- static nodes: for every node (with its distance) a bar per TX power it ran at, showing the signal or the delivery it gave
function StaticNodes({ places }) {
  const [metric, setMetric] = useState('rsl');
  const nodes = useMemo(() => {
    const g = {};
    places.filter((p) => p.kind === 'static' && p.rows >= 20).forEach((p) => {
      const n = (g[p.place] = g[p.place] || { place: p.place, distance: p.distance_m, env: p.environment, by: {} });
      n.by[p.tx] = { rsl: p.rsl, pdr: p.pdr, rows: p.rows };
    });
    return Object.values(g).sort((x, y) => x.distance - y.distance || x.place.localeCompare(y.place));
  }, [places]);
  const powers = [20, 14, 10, 5, 0].filter((tx) => nodes.some((n) => n.by[tx]));
  const sig = metric === 'rsl';
  const OFFSET = 100;                                              // signal bars grow with strength: −100 dBm = empty
  const data = nodes.map((n) => {
    const row = { label: `${n.place}|${n.distance} m · ${n.env}`, place: n.place };
    powers.forEach((tx) => { const v = n.by[tx]?.[metric]; row[`p${tx}`] = v == null ? null : sig ? v + OFFSET : v; row[`v${tx}`] = v; row[`r${tx}`] = n.by[tx]?.rows; });
    return row;
  });
  // what the LOS nodes show: signal falls with the power, delivery stays flat
  const facts = nodes.filter((n) => n.env === 'LOS').map((n) => {
    const t = Object.keys(n.by).map(Number).sort((x, y) => y - x);
    if (t.length < 2) return null;
    const hi = n.by[t[0]], lo = n.by[t[t.length - 1]];
    return `${n.place} (${n.distance} m): at ${t[t.length - 1]} dBm the signal is ${Math.abs(lo.rsl - hi.rsl).toFixed(0)} dB ${lo.rsl < hi.rsl ? 'lower' : 'higher'} than at ${t[0]} dBm, but delivery is ${lo.pdr.toFixed(1)} % against ${hi.pdr.toFixed(1)} %`;
  }).filter(Boolean);
  const single = nodes.filter((n) => Object.keys(n.by).length === 1).map((n) => `${n.place} (${n.distance} m, ${n.env}) ${n.by[Object.keys(n.by)[0]].pdr.toFixed(1)} %`);
  const Tick = ({ x, y, payload }) => {
    const [a, b] = String(payload.value).split('|');
    return (<g transform={`translate(${x},${y})`}><text textAnchor="middle" dy={14} fontSize={12} fontWeight={600} fill="var(--text-primary)">{a}</text><text textAnchor="middle" dy={30} fontSize={11} fill="var(--text-muted)">{b}</text></g>);
  };
  return (
    <Card wide icon={Radio} title="Static nodes: the powers we used and what they gave"
      takeaway="These nodes were left in place for days. Each group is one node, with its distance from the border router, and each bar is a TX power it ran at. Switch between the signal it gave and the delivery it gave.">
      <div className="fa-ai-controls">
        <div className="fa-seg">
          <button className={sig ? 'on' : ''} onClick={() => setMetric('rsl')}>Signal (dBm)</button>
          <button className={!sig ? 'on' : ''} onClick={() => setMetric('pdr')}>Delivery (%)</button>
        </div>
      </div>
      <div className="fa-chart" style={{ height: 320 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 22, right: 16, bottom: 22, left: 0 }} barGap={3}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="label" tick={<Tick />} interval={0} tickLine={false} height={52} stroke="var(--text-muted)" />
            <YAxis domain={sig ? [0, 80] : [0, 100]} ticks={sig ? [0, 20, 40, 60, 80] : [0, 25, 50, 75, 100]} tickFormatter={(v) => (sig ? `${v - OFFSET} dBm` : `${v} %`)} {...axis} />
            <Tooltip cursor={{ fill: 'var(--bg-surface-hover)' }} content={<Tip rows={(p) => [['Node', p.label.split('|').join(' · ')], ...powers.filter((tx) => p[`v${tx}`] != null).map((tx) => [`${tx} dBm`, `${p[`v${tx}`].toFixed(1)}${sig ? ' dBm' : ' %'} (${p[`r${tx}`].toLocaleString()} readings)`])]} />} />
            <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
            {powers.map((tx) => (
              <Bar key={tx} dataKey={`p${tx}`} name={`${tx} dBm`} fill={POWER_SHADE[tx]} radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                <LabelList dataKey={`v${tx}`} position="top" fill="var(--text-secondary)" fontSize={10} formatter={(v) => (v == null ? '' : sig ? v.toFixed(0) : v.toFixed(1))} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="fa-static-notes">
        <b>Why these nodes are LOS:</b> when the power is lowered the signal falls, but delivery stays flat, so the link has signal to spare.
        <ul>{facts.map((f) => <li key={f}>{f}.</li>)}</ul>
        {single.length > 0 && <p>Only run at one power, so they cannot be compared across powers: {single.join(', ')}.</p>}
        <p className="fa-static-foot">8063's signal also jumped about 20 dB on 29 Nov evening with the power unchanged (the node or its surroundings changed), and its first "14 dBm" period was set before the node rebooted, so it reads like 20 dBm.</p>
      </div>
    </Card>
  );
}

// ---- signal to spare (fade margin) at each TX power, line of sight against obstructed, with the delivery it gave
function SpareSignal({ places }) {
  const data = useMemo(() => [20, 14, 10, 5, 0].map((tx) => {
    const row = { tx: `${tx} dBm` };
    ['LOS', 'NLOS'].forEach((env) => {
      const v = places.filter((p) => p.kind === 'test' && p.environment === env && p.tx === tx && p.rows >= 3 && p.fade_margin_db != null && p.pdr != null);
      row[`${env}_n`] = v.length;
      row[`${env}_fade`] = v.length ? v.reduce((t, p) => t + p.fade_margin_db, 0) / v.length : null;
      row[`${env}_pdr`] = v.length ? v.reduce((t, p) => t + p.pdr, 0) / v.length : null;
    });
    return row;
  }), [places]);
  const tableRows = data.map((r) => ({ tx: r.tx, LOS_fade: r.LOS_fade?.toFixed(1), LOS_pdr: r.LOS_pdr?.toFixed(1), NLOS_fade: r.NLOS_fade?.toFixed(1), NLOS_pdr: r.NLOS_pdr?.toFixed(1), n: `${r.LOS_n} LOS · ${r.NLOS_n} NLOS` }));
  const topLabel = (env) => ({ x, y, width, index }) => {
    const r = data[index];
    if (r?.[`${env}_pdr`] == null) return null;
    return (<text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--text-primary)">{r[`${env}_pdr`].toFixed(0)} %</text>);
  };
  return (
    <Card icon={Activity} title="Signal to spare and delivery at each power"
      takeaway="Bar height is how much signal the link has to spare (the fade margin, in dB). The number on top of each bar is the delivery at that power. Lowering the power uses up the spare signal, but on line-of-sight links delivery barely moves. Obstructed links deliver less even with similar signal to spare."
      table={{ cols: [['tx', 'TX power'], ['LOS_fade', 'LOS spare (dB)'], ['LOS_pdr', 'LOS delivery (%)'], ['NLOS_fade', 'NLOS spare (dB)'], ['NLOS_pdr', 'NLOS delivery (%)'], ['n', 'Places averaged']], rows: tableRows }}>
      <div className="fa-chart" style={{ height: 300 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 26, right: 16, bottom: 4, left: 0 }} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="tx" {...axis} />
            <YAxis domain={[0, 30]} unit=" dB" {...axis} />
            <Tooltip cursor={{ fill: 'var(--bg-surface-hover)' }} content={<Tip rows={(p) => [['Power', p.tx],
              ['Line of sight', p.LOS_fade == null ? 'not measured' : `${p.LOS_fade.toFixed(1)} dB to spare · ${p.LOS_pdr.toFixed(1)} % delivered (${p.LOS_n} places)`],
              ['Obstructed', p.NLOS_fade == null ? 'not measured' : `${p.NLOS_fade.toFixed(1)} dB to spare · ${p.NLOS_pdr.toFixed(1)} % delivered (${p.NLOS_n} places)`]]} />} />
            <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="LOS_fade" name="Line of sight" fill={C.LOS} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}><LabelList content={topLabel('LOS')} /></Bar>
            <Bar dataKey="NLOS_fade" name="Obstructed" fill={C.NLOS} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}><LabelList content={topLabel('NLOS')} /></Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function Stat({ label, value, sub }) {
  return (<div className="fa-stat"><div className="fa-stat-label">{label}</div><div className="fa-stat-value">{value}</div><div className="fa-stat-sub">{sub}</div></div>);
}

const POWERS = [0, 5, 10, 14, 20];
const grade = (v) => (v == null ? 'none' : v >= 95 ? 'good' : v >= 85 ? 'fair' : 'poor');

function Heatmap({ a, tests }) {
  const [mode, setMode] = useState('pdr');                 // 'pdr' = per interval, 'pdr_cumulative' = node's recorded value
  const cell = (t, tx) => a.places.find((p) => p.place === t && p.tx === tx);
  const rows = tests.map((t) => {
    const any = a.places.find((p) => p.place === t);
    return { t, env: any?.environment, dist: any?.distance_m };
  });
  const tableRows = rows.map((r) => Object.fromEntries([['point', `${r.t} · ${r.dist} m (${r.env})`],
    ...POWERS.map((tx) => [tx, (a.no_join?.[r.t] || []).includes(tx) || !cell(r.t, tx) ? "didn't join" : cell(r.t, tx)?.[mode] ?? null])]));
  return (
    <Card wide icon={Table2} title="MAC success at every point and power"
      takeaway="One cell per test point and TX power. Per interval is the accurate value at that power; Recorded is the node's own running average since it started (what the old summaries used), which still carried earlier powers. Grey “didn’t join” means the node never connected at that power."
      table={{ cols: [['point', 'Point'], ...POWERS.map((tx) => [tx, `${tx} dBm`])], rows: tableRows }}>
      <div className="fa-seg">
        <button className={mode === 'pdr' ? 'on' : ''} onClick={() => setMode('pdr')}>Per interval</button>
        <button className={mode === 'pdr_cumulative' ? 'on' : ''} onClick={() => setMode('pdr_cumulative')}>Recorded (running average)</button>
      </div>
      <div className="fa-heat">
        <div />
        {POWERS.map((tx) => <div key={tx} className="fa-heat-col">{tx} dBm</div>)}
        {rows.map((r) => (
          <React.Fragment key={r.t}>
            <div className={`fa-heat-row ${r.env}`}><b>{r.t}</b> · {r.dist} m <span className={`fa-pill ${r.env}`}>{r.env}</span></div>
            {POWERS.map((tx) => {
              const c = cell(r.t, tx);
              const nj = (a.no_join?.[r.t] || []).includes(tx);
              const v = c?.[mode];
              const none = nj || !c;                                   // set to this power and never joined, or nothing recorded
              const g = none ? 'none' : grade(v);
              return (
                <div key={tx} className={`fa-heat-cell ${g}`} title={c && !nj ? `${r.t} at ${tx} dBm: ${v}% (${c.rows} rows, RSL ${c.rsl} dBm, hops ${c.hops})` : `${r.t} at ${tx} dBm: the node did not join`}>
                  {none ? "didn't join" : v == null ? '—' : v.toFixed(1)}
                  {c && !nj && <small>{c.rows} rows</small>}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div className="fa-heat-legend">
        <span><i className="good" /> ≥ 95 % good</span><span><i className="fair" /> 85–95 % fair</span>
        <span><i className="poor" /> &lt; 85 % poor</span><span><i className="none" /> didn't join</span>
      </div>
    </Card>
  );
}

function PointCarousel({ tests, byPlace }) {
  const list = tests.filter((t) => byPlace(t).length);
  const [i, setI] = useState(0);
  const go = (k) => setI((x) => (x + k + list.length) % list.length);
  useEffect(() => {
    const onKey = (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!list.length) return null;
  const t = list[i];
  const rows = byPlace(t);
  const env = rows[0].environment;
  const col = C[env];
  const dot = { r: 7, strokeWidth: 2.5, stroke: 'var(--bg-surface)', fill: col };
  return (
    <Card wide icon={GitBranch} title="Each test point: delivery, signal and hops at every power"
      takeaway="Use the arrows (or ← → keys) to step through the points. Solid: per-interval delivery at that power. Dashed: the node's own running average, which still carried earlier powers. Below: signal (RSL) and the number of hops, where the mesh routed through another node."
      table={{ cols: [['tx', 'TX dBm'], ['rows', 'Rows'], ['pdr', 'Delivery %'], ['pdr_cumulative', 'Running avg %'], ['rsl', 'RSL dBm'], ['etx', 'ETX'], ['hops', 'Hops'], ['latency_ms', 'RTT ms']], rows }}>
      <div className="fa-car-head">
        <button className="fa-arrow" onClick={() => go(-1)} aria-label="Previous point">‹</button>
        <div className="fa-car-title">
          <b>{t}</b> <span className={`fa-pill ${env}`}>{env}</span> <span>{rows[0].distance_m} m from the border router</span>
          <span className="fa-car-count">{i + 1} / {list.length}</span>
        </div>
        <button className="fa-arrow" onClick={() => go(1)} aria-label="Next point">›</button>
      </div>
      <div className="fa-car-dots">
        {list.map((p, k) => (<button key={p} className={k === i ? 'on' : ''} onClick={() => setI(k)}>{p}</button>))}
      </div>
      <div className="fa-legend-row">
        <span><i style={{ background: col }} /> Delivery, per interval</span>
        <span><i className="dash" style={{ borderColor: 'var(--text-muted)' }} /> Running average (node's own value)</span>
      </div>
      <div style={{ height: 300 }}>
        <ResponsiveContainer>
          <LineChart data={rows} syncId="point" margin={{ top: 22, right: 30, bottom: 4, left: 0 }}>
            {grid}
            <XAxis dataKey="tx" {...axis} unit=" dBm" padding={{ left: 30, right: 30 }} />
            <YAxis domain={[40, 100]} unit="%" {...axis} ticks={[40, 55, 70, 85, 100]} />
            <ReferenceLine y={95} stroke="var(--text-muted)" strokeDasharray="4 4" label={{ value: '95 % target', fill: 'var(--text-muted)', fontSize: 10, position: 'insideBottomLeft' }} />
            <Tooltip content={<Tip rows={(p) => [['Power', `${p.tx} dBm`], ['Delivery', `${p.pdr}%`], ['Running avg', `${p.pdr_cumulative}%`], ['RSL', `${p.rsl} dBm`], ['Hops', p.hops], ['Rows', p.rows]]} />} />
            <Line dataKey="pdr_cumulative" stroke="var(--text-muted)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 4, fill: 'var(--text-muted)', strokeWidth: 0 }} isAnimationActive={false} />
            <Line dataKey="pdr" stroke={col} strokeWidth={2.5} dot={dot} activeDot={{ ...dot, r: 9 }} isAnimationActive={false}
              label={{ position: 'top', fill: 'var(--text-primary)', fontSize: 12, fontWeight: 600, formatter: (v) => `${Number(v).toFixed(1)}%` }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="fa-tl-label">Signal RSL (dBm)</div>
      <div style={{ height: 130 }}>
        <ResponsiveContainer>
          <LineChart data={rows} syncId="point" margin={{ top: 18, right: 30, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="tx" {...axis} unit=" dBm" padding={{ left: 30, right: 30 }} />
            <YAxis domain={['dataMin - 4', 'dataMax + 4']} {...axis} width={60} tickFormatter={(v) => Math.round(v)} />
            <Tooltip content={<Tip rows={(p) => [['Power', `${p.tx} dBm`], ['RSL', `${p.rsl} dBm`], ['Fade margin', `${p.fade_margin_db} dB`]]} />} />
            <Line dataKey="rsl" stroke={C.third} strokeWidth={2.5} dot={{ r: 6, strokeWidth: 2.5, stroke: 'var(--bg-surface)', fill: C.third }} isAnimationActive={false}
              label={{ position: 'top', fill: 'var(--text-secondary)', fontSize: 11, formatter: (v) => Number(v).toFixed(1) }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="fa-hops">
        <span>Hops</span>
        {rows.map((r) => (<div key={r.tx} className={r.hops > 1.2 ? 'multi' : ''}><small>{r.tx} dBm</small><b>{Math.round(r.hops * 10) / 10}</b></div>))}
      </div>
    </Card>
  );
}

export default function FieldAnalysis() {
  const [a, setA] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let stop = false;
    const load = () => axios.get(`${API}/field-analysis`, { timeout: 120000 })
      .then((r) => { if (!stop) { if (r.data.error) setErr(r.data.error); else setA(r.data); } })
      .catch(() => { if (!stop) setTimeout(load, 5000); });         // backend still starting: try again
    load();
    return () => { stop = true; };
  }, []);

  const d = useMemo(() => {
    if (!a) return null;
    const places = a.places;
    const tests = [...new Set(places.filter((p) => p.kind === 'test').map((p) => p.place))]
      .sort((x, y) => (x.startsWith('LL') - y.startsWith('LL')) || (Number(x.replace(/\D/g, '')) - Number(y.replace(/\D/g, ''))));   // T1…T9, then LL1…LL4
    const byPlace = (name) => places.filter((p) => p.place === name && [0, 5, 10, 14, 20].includes(p.tx) && p.rows >= 3).sort((x, y) => x.tx - y.tx);
    const pl = a.path_loss;
    const fit = pl.fit.map((r) => ({ distance_m: r.distance_m, LOS: r.LOS, NLOS: r.NLOS }));
    const plPts = (env) => pl.points.filter((p) => p.environment === env).map((p) => ({ ...p, labelPos: p.place === 'T6' ? 'left' : undefined }));
    const fadeCurve = a.fade.curve;
    const fadePts = (env) => a.fade.points.filter((p) => p.environment === env && p.fade_margin_db >= 0 && p.fade_margin_db <= 60);
    const held = a.held_out;
    const mae = (k1, k2) => (held.reduce((s, r) => s + Math.abs(r[k1] - r[k2]), 0) / held.length).toFixed(1);
    return { tests, byPlace, fit, plPts, fadeCurve, fadePts, held, maeRsl: mae('measured_rsl', 'predicted_rsl'), maePdr: mae('measured_pdr', 'predicted_pdr') };
  }, [a]);

  if (err) return (
    <>
      <div className="panel fa-msg">{err}</div>
      <div className="fa-root"><div className="grid-2col fa-grid"><PowerProfile /></div></div>
    </>
  );
  if (!a || !d) return (
    <>
      <div className="panel fa-msg"><Clock size={16} /> Building the analysis from {`~100,000`} measured samples… (first time takes a few minutes)</div>
      <div className="fa-root"><div className="grid-2col fa-grid"><PowerProfile /></div></div>
    </>
  );

  const diag = a.diagnosis;

  return (
    <div className="fa-root">
      <div className="panel fa-intro">
        <div className="panel-title"><FlaskConical size={16} /><span>Field Analysis: overview</span></div>
        <p>Real measurements from {a.period[0]} to {a.period[1]}: the static nodes and the test route. Delivery is the MAC success at each power.</p>
        <div className="fa-stats">
          <Stat label="Data" value={`${a.rows.toLocaleString()} samples`} sub={`${a.places.filter((p) => p.kind === 'static').reduce((t, p) => t + p.rows, 0).toLocaleString()} from the static nodes · ${a.places.filter((p) => p.kind === 'test').reduce((t, p) => t + p.rows, 0).toLocaleString()} from ${d.tests.length} test points (T1–T9, LL1–LL4)`} />
          <Stat label="Power saved at 10 dBm" value={`≈ ${Math.round(maSaving(10))} % less`} sub={`transmit current than 20 dBm (${MA[10]} against ${MA[20]} mA)`} />
          <Stat label="AI estimate error" value={`±${d.maeRsl} dB · ±${d.maePdr} pts`} sub="signal and delivery, predicted for places it has not seen" />
        </div>
      </div>

      <div className="grid-2col fa-grid">
        <Card wide icon={Activity} title="Diagnosis: lower the power 20 → 10 dBm, what drops?"
          takeaway="Signal (RSL) falls at every point when the power is cut. Where delivery holds, the link had margin to spare and sees the border router clearly (LOS). Where delivery falls with it, the link is at its limit (NLOS). Points where the signal did not follow the power are marked unclear."
          table={{ cols: [['place', 'Point'], ['environment', 'Labelled'], ['distance_m', 'Distance m'], ['to_tx', 'Lowered to dBm'], ['rsl_drop_db', 'RSL drop dB'], ['pdr_drop_pts', 'Delivery drop pts'], ['verdict', 'Verdict']], rows: diag }}>
          <div className="fa-chart" style={{ height: 320 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 16, right: 24, bottom: 24, left: 4 }}>
                {grid}
                <XAxis type="number" dataKey="rsl_drop_db" name="RSL drop" unit=" dB" {...axis} domain={[-2, 20]} ticks={[0, 5, 10, 15, 20]}
                  label={{ value: 'Signal (RSL) drop, dB', position: 'insideBottom', offset: -12, fill: 'var(--text-secondary)', fontSize: 11 }} />
                <YAxis type="number" dataKey="pdr_drop_pts" name="Delivery drop" unit=" pts" {...axis} domain={[-25, 25]} ticks={[-20, -10, 0, 10, 20]}
                  label={{ value: 'Delivery drop, points', angle: -90, position: 'insideLeft', fill: 'var(--text-secondary)', fontSize: 11 }} />
                <ReferenceLine y={3} stroke="var(--text-muted)" strokeDasharray="4 4" label={{ value: 'above: delivery fell · below: held · hollow = unclear', fill: 'var(--text-muted)', fontSize: 10, position: 'insideTopRight' }} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} content={<Tip rows={(p) => [['Point', `${p.place} (${p.environment}, ${p.distance_m} m)`], ['Power', `20 → ${p.to_tx} dBm`], ['RSL drop', `${p.rsl_drop_db} dB`], ['Delivery drop', `${p.pdr_drop_pts} pts`], ['Verdict', p.verdict]]} />} />
                <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
                {['LOS', 'NLOS'].map((env) => (
                  <Scatter key={env} name={`Labelled ${env}`} data={diag.filter((x) => x.environment === env).map((x) => ({ ...x, labelPos: env === 'LOS' ? 'bottom' : 'top' }))} fill={C[env]} stroke="var(--bg-surface)" strokeWidth={2}
                    shape={point(env === 'NLOS', { label: true, size: 10 })} />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card icon={Radio} title="Path loss vs distance"
          table={{ cols: [['place', 'Place'], ['kind', 'Type'], ['environment', 'Env'], ['distance_m', 'Distance m'], ['path_loss_db', 'Path loss dB']], rows: a.path_loss.points }}>
          <div className="fa-chart" style={{ height: 290 }}>
            <ResponsiveContainer>
              <ComposedChart margin={{ top: 10, right: 44, bottom: 20, left: 0 }}>
                {grid}
                <XAxis type="number" dataKey="distance_m" domain={[0, 90]} unit=" m" {...axis} allowDuplicatedCategory={false}
                  label={{ value: 'Distance to border router', position: 'insideBottom', offset: -10, fill: 'var(--text-secondary)', fontSize: 11 }} />
                <YAxis type="number" domain={[40, 110]} unit=" dB" {...axis} />
                <Tooltip content={<Tip rows={(p) => p.place ? [['Place', `${p.place} (${p.kind})`], ['Distance', `${p.distance_m} m`], ['Env', p.environment], ['Path loss', `${p.path_loss_db} dB`]] : [['Distance', `${p.distance_m} m`], ['LOS fit', `${p.LOS} dB`], ['NLOS fit', `${p.NLOS} dB`]]} />} />
                <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
                <Line data={d.fit} dataKey="LOS" name="LOS fit" stroke={C.LOS} strokeWidth={2} dot={false} legendType="none" />
                <Line data={d.fit} dataKey="NLOS" name="NLOS fit" stroke={C.NLOS} strokeWidth={2} strokeDasharray="6 4" dot={false} legendType="none" />
                <Scatter data={d.plPts('LOS')} dataKey="path_loss_db" name="LOS" fill={C.LOS} shape={point(false, { label: true, pos: 'right' })} />
                <Scatter data={d.plPts('NLOS')} dataKey="path_loss_db" name="NLOS" fill={C.NLOS} shape={point(true, { label: true, pos: 'right' })} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <SpareSignal places={a.places} />

        <Heatmap a={a} tests={d.tests} />

        <PointCarousel tests={d.tests} byPlace={d.byPlace} />

        <PowerProfile />

        <AiCheck held={d.held} maePdr={d.maePdr} maeRsl={d.maeRsl} />

        <StaticNodes places={a.places} />
      </div>
    </div>
  );
}
