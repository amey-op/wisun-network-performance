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
    ...POWERS.map((tx) => [tx, (a.no_join?.[r.t] || []).includes(tx) ? 'no join' : cell(r.t, tx)?.[mode] ?? null])]));
  return (
    <Card wide icon={Table2} title="MAC success at every point and power"
      takeaway="One cell per test point and TX power. Per interval is the accurate value at that power; Recorded is the node's own running average since it started (what the old summaries used), which still carried earlier powers. 'no join': the node was set to that power and never rejoined; '—': not tested."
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
              const g = nj ? 'poor' : grade(v);
              return (
                <div key={tx} className={`fa-heat-cell ${g}`} title={c ? `${r.t} at ${tx} dBm: ${v}% (${c.rows} rows, RSL ${c.rsl} dBm, hops ${c.hops})` : nj ? 'set to this power, never rejoined' : 'not tested'}>
                  {nj ? 'no join' : v == null ? '—' : v.toFixed(1)}
                  {c && <small>{c.rows} rows</small>}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div className="fa-heat-legend">
        <span><i className="good" /> ≥ 95 % good</span><span><i className="fair" /> 85–95 % fair</span>
        <span><i className="poor" /> &lt; 85 % poor / no join</span><span><i className="none" /> not tested</span>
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
  const [node, setNode] = useState('8063');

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
    const energy = [10, 14, 20].map((tx) => {
      const L = a.energy.find((e) => e.environment === 'LOS' && e.tx === tx) || {};
      const N = a.energy.find((e) => e.environment === 'NLOS' && e.tx === tx) || {};
      return { tx: `${tx} dBm · ${L.current_ma || N.current_ma} mA`, LOS: L.pdr_mean, NLOS: N.pdr_mean, LOS_worst: L.pdr_worst, NLOS_worst: N.pdr_worst };
    });
    const held = a.held_out;
    const mae = (k1, k2) => (held.reduce((s, r) => s + Math.abs(r[k1] - r[k2]), 0) / held.length).toFixed(1);
    return { tests, byPlace, fit, plPts, fadeCurve, fadePts, energy, held, maeRsl: mae('measured_rsl', 'predicted_rsl'), maePdr: mae('measured_pdr', 'predicted_pdr') };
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

  const exp = a.path_loss.exponent;
  const nlosPl = a.path_loss.fit.find((r) => r.distance_m === 30)?.NLOS;
  const diag = a.diagnosis;
  const tl = (a.timelines[node] || []).map((r) => ({ ...r, label: r.t.slice(5, 13).replace('T', ' ') }));

  return (
    <div className="fa-root">
      <div className="panel fa-intro">
        <div className="panel-title"><FlaskConical size={16} /><span>Field Analysis: overview</span></div>
        <p>Real measurements from {a.period[0]} to {a.period[1]}: the static nodes and the test route. Delivery is the MAC success at each power.</p>
        <div className="fa-stats">
          <Stat label="Data" value={`${a.rows.toLocaleString()} samples`} sub={`${d.tests.length} test points, T1–T9 and LL1–LL4`} />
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

        <Card icon={Radio} title="Path loss vs distance" takeaway={`LOS points follow a log-distance curve (n = ${exp.LOS}). NLOS points lose about ${nlosPl} dB whether 20 m or 65 m away: the near points look up past the building edge and trees, so obstruction matters more than distance.`}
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

        <Card icon={Activity} title="Delivery vs fade margin (the cliff)" takeaway="Fade margin is how far the signal is above the radio's −96 dBm sensitivity. LOS links stay near 100 % down to small margins; NLOS links (multipath, obstruction) need far more margin for the same delivery. Lines: the AI model's learned curves; dots: measured (each place × power weighted equally)."
          table={{ cols: [['environment', 'Env'], ['fade_margin_db', 'Fade margin dB'], ['pdr', 'Delivery %'], ['groups', 'Place×power groups']], rows: a.fade.points }}>
          <div className="fa-chart" style={{ height: 290 }}>
            <ResponsiveContainer>
              <ComposedChart margin={{ top: 10, right: 16, bottom: 20, left: 0 }}>
                {grid}
                <XAxis type="number" dataKey="fade_margin_db" domain={[0, 60]} unit=" dB" {...axis}
                  label={{ value: 'Fade margin (RSL above −96 dBm)', position: 'insideBottom', offset: -10, fill: 'var(--text-secondary)', fontSize: 11 }} />
                <YAxis type="number" domain={[40, 100]} unit="%" {...axis} />
                <Tooltip content={<Tip rows={(p) => p.environment ? [['Env', p.environment], ['Fade margin', `${p.fade_margin_db} dB`], ['Delivery', `${p.pdr}%`], ['Groups', p.groups]] : [['Fade margin', `${p.fade_margin_db} dB`], ['LOS model', `${p.LOS}%`], ['NLOS model', `${p.NLOS}%`]]} />} />
                <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
                <Line data={d.fadeCurve} dataKey="LOS" name="LOS model" stroke={C.LOS} strokeWidth={2} dot={false} legendType="none" />
                <Line data={d.fadeCurve} dataKey="NLOS" name="NLOS model" stroke={C.NLOS} strokeWidth={2} strokeDasharray="6 4" dot={false} legendType="none" />
                <Scatter data={d.fadePts('LOS')} dataKey="pdr" name="LOS" fill={C.LOS} shape={point(false, { size: 7 })} />
                <Scatter data={d.fadePts('NLOS')} dataKey="pdr" name="NLOS" fill={C.NLOS} shape={point(true, { size: 7 })} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Heatmap a={a} tests={d.tests} />

        <PointCarousel tests={d.tests} byPlace={d.byPlace} />

        <PowerProfile />

        <Card icon={Zap} title="Energy vs reliability" takeaway={`Mean delivery over all measured places at each power. LOS gains nothing above 10 dBm, so 10 dBm saves ${maSaving(10)} % of the transmit current. NLOS needs 14–20 dBm and still has weak spots (worst values in the table).`}
          table={{ cols: [['tx', 'Power · current'], ['LOS', 'LOS mean %'], ['LOS_worst', 'LOS worst %'], ['NLOS', 'NLOS mean %'], ['NLOS_worst', 'NLOS worst %']], rows: d.energy }}>
          <div className="fa-chart" style={{ height: 270 }}>
            <ResponsiveContainer>
              <BarChart data={d.energy} margin={{ top: 10, right: 16, bottom: 4, left: 0 }} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="tx" {...axis} />
                <YAxis domain={[50, 100]} unit="%" {...axis} />
                <Tooltip cursor={{ fill: 'var(--bg-surface-hover)' }} content={<Tip rows={(p) => [['Power', p.tx], ['LOS', `${p.LOS}% (worst ${p.LOS_worst}%)`], ['NLOS', `${p.NLOS}% (worst ${p.NLOS_worst}%)`]]} />} />
                <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="LOS" fill={C.LOS} radius={[4, 4, 0, 0]} maxBarSize={36}><LabelList dataKey="LOS" position="top" fill="var(--text-secondary)" fontSize={10} /></Bar>
                <Bar dataKey="NLOS" fill={C.NLOS} radius={[4, 4, 0, 0]} maxBarSize={36}><LabelList dataKey="NLOS" position="top" fill="var(--text-secondary)" fontSize={10} /></Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card icon={Cpu} title="AI model vs measured (unseen places)" takeaway={`Each place is predicted by a model trained without that place. Points on the diagonal are perfect. Average error: ${d.maePdr} points of delivery, ${d.maeRsl} dB of RSL. The NLOS points are the hardest: their delivery depends on more than signal strength.`}
          table={{ cols: [['place', 'Place'], ['environment', 'Env'], ['tx', 'TX dBm'], ['measured_pdr', 'Measured %'], ['predicted_pdr', 'Predicted %'], ['measured_rsl', 'Measured RSL'], ['predicted_rsl', 'Predicted RSL']], rows: d.held }}>
          <div className="fa-chart" style={{ height: 270 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 10, right: 16, bottom: 20, left: 0 }}>
                {grid}
                <XAxis type="number" dataKey="measured_pdr" domain={[40, 100]} unit="%" {...axis}
                  label={{ value: 'Measured delivery', position: 'insideBottom', offset: -10, fill: 'var(--text-secondary)', fontSize: 11 }} />
                <YAxis type="number" dataKey="predicted_pdr" domain={[40, 100]} unit="%" {...axis} />
                <ReferenceLine segment={[{ x: 40, y: 40 }, { x: 100, y: 100 }]} stroke="var(--text-muted)" strokeDasharray="4 4" />
                <Tooltip content={<Tip rows={(p) => [['Place', `${p.place} (${p.environment})`], ['Power', `${p.tx} dBm`], ['Measured', `${p.measured_pdr}%`], ['Predicted', `${p.predicted_pdr}%`]]} />} />
                <Legend verticalAlign="top" height={28} iconSize={12} wrapperStyle={{ fontSize: 12 }} />
                {['LOS', 'NLOS'].map((env) => (
                  <Scatter key={env} name={env} data={d.held.filter((h) => h.environment === env)} fill={C[env]} shape={point(env === 'NLOS', { size: 8 })} />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card wide icon={Clock} title="Static nodes over time" takeaway="Hourly averages. 8063: the signal fell about 9 dB when the power really dropped to 10 dBm (applied with a reboot), but did not move at the earlier '14 dBm' command, and its jump on 29 Nov evening happened at a constant 20 dBm, so it was a physical change, not the power. Also see 6a4b's week at 0 dBm and 695a's route-cost (rank) jump on 1 Dec while its signal stayed the same."
          table={{ cols: [['t', 'Hour'], ['tx', 'TX dBm'], ['rsl', 'RSL dBm'], ['pdr', 'Delivery %'], ['rank', 'Rank'], ['hops', 'Hops']], rows: tl }}>
          <div className="fa-node-pick">
            {Object.keys(a.timelines).map((n) => (
              <button key={n} className={`fa-tbtn ${node === n ? 'on' : ''}`} onClick={() => setNode(n)}>{n}</button>
            ))}
          </div>
          {[['rsl', 'Signal RSL (dBm)', C.LOS], ['tx', 'TX power (dBm)', C.third], ['rank', 'RPL rank (route cost)', C.NLOS]].map(([k, label, col]) => (
            <div key={k} className="fa-tl">
              <div className="fa-tl-label">{label}</div>
              <div style={{ height: k === 'rsl' ? 150 : 90 }}>
                <ResponsiveContainer>
                  <LineChart data={tl} syncId="static" margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="label" {...axis} fontSize={10} minTickGap={40} hide={k !== 'rank'} />
                    <YAxis {...axis} fontSize={10} domain={['auto', 'auto']} width={44} />
                    <Tooltip content={<Tip rows={(p) => [['Hour', p.label], ['TX', `${p.tx} dBm`], ['RSL', `${p.rsl} dBm`], ['Delivery', `${p.pdr}%`], ['Rank', p.rank], ['Hops', p.hops]]} />} />
                    <Line dataKey={k} stroke={col} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--bg-surface)', fill: col }} type={k === 'tx' ? 'stepAfter' : 'monotone'} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
