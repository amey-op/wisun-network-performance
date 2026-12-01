import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { AreaChart, Area, LineChart, Line, ResponsiveContainer, YAxis, Tooltip } from 'recharts';
import {
  Activity, AlertTriangle, ArrowRight, Brain, Check, CheckCircle2, ChevronDown, ChevronUp, Clock, Copy, Cpu, Database,
  Droplets, Gauge, Loader2, Radio, RefreshCw, Router, Send, Server, SlidersHorizontal, Thermometer, Wifi, WifiOff, Zap,
} from 'lucide-react';
import { Info } from './Info';
import { txBus } from './txBus';
import './LivePanel.css';

const API = import.meta.env.VITE_API_BASE || '/api';
const PRESETS = [0, 5, 10, 14, 20];
import { MA } from './verdicts';                    // measured TX burst current per power (Energy Profiler)
const RECONNECT_TIMEOUT_S = 120;
const fmt = (v, u = '', dp) => (v === null || v === undefined ? '—' : `${dp != null && typeof v === 'number' ? v.toFixed(dp) : v}${u}`);
const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour12: false });
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ------------------------------------------------------------------ connection banner */
function Link({ icon: Icon, name, value, sub, tone, term }) {
  return (
    <div className="lp-link">
      <div className="lp-link-top"><span className={`lp-dot ${tone}`} /><Icon size={13} />{name}{term && <Info term={term} size={12} />}</div>
      <div className="lp-link-val">{value}</div>
      <div className="lp-link-sub">{sub}</div>
    </div>
  );
}

function ConnectionBanner({ net, conn, err, tracking }) {
  const devs = net?.devices || [];
  const br = devs.find((d) => d.role === 'border_router');
  const nodes = devs.filter((d) => d.role === 'node');
  const up = nodes.filter((d) => d.alive).length;
  const collectorAge = conn?.last_packet_age_s;
  const collectorOk = !err && collectorAge != null && collectorAge < 12;

  let tone = 'ok', title = 'All links up', text = `${up} of ${nodes.length} node${nodes.length === 1 ? '' : 's'} responding through the border router.`, Icon = Wifi;
  if (err) { tone = 'bad'; title = 'Backend unreachable'; text = 'The dashboard cannot reach the backend API. Is api.py running on the Pi?'; Icon = WifiOff; }
  else if (!collectorOk) { tone = 'warn'; title = 'No data from the collector'; text = collectorAge == null ? 'Waiting for br_collector.py to send the first reading.' : `Last reading ${Math.round(collectorAge)} s ago — br_collector.py may have stopped.`; Icon = AlertTriangle; }
  else if (tracking) { tone = 'warn'; title = 'Node is reconnecting'; text = 'Waiting for the node to leave and rejoin the Wi-SUN network — progress below.'; Icon = Loader2; }
  else if (!br || !br.alive) { tone = 'bad'; title = 'Border router not responding'; text = 'wsbrd / cpcd may be down.'; Icon = WifiOff; }
  else if (nodes.length === 0) { tone = 'warn'; title = 'No nodes joined'; text = 'The border router is up but no node has joined the network yet.'; Icon = Router; }
  else if (up < nodes.length) { tone = 'bad'; title = up === 0 ? 'Node offline' : 'Some nodes offline'; text = `${nodes.length - up} of ${nodes.length} node${nodes.length === 1 ? '' : 's'} not responding.`; Icon = WifiOff; }

  const node = nodes[0];
  return (
    <div className={`lp-banner ${tone}`} data-tour="banner" role="status" aria-live="polite">
      <div className="lp-banner-head">
        <div className="lp-banner-icon"><Icon size={22} className={Icon === Loader2 ? 'lp-spin' : ''} /></div>
        <div><h3>{title}</h3><p>{text}</p></div>
      </div>
      <div className="lp-chain">
        <Link icon={Server} name="Backend API" term="backend" tone={err ? 'bad' : 'ok'} value={err ? 'Unreachable' : 'Connected'} sub={location.host} />
        <ArrowRight size={14} className="lp-arrow" />
        <Link icon={Activity} name="Collector" term="collector" tone={collectorOk ? 'ok' : 'warn'} value={collectorOk ? 'Streaming' : 'Stalled'}
          sub={collectorAge == null ? 'no data yet' : `last data ${collectorAge.toFixed(1)} s ago`} />
        <ArrowRight size={14} className="lp-arrow" />
        <Link icon={Radio} name="Border router" term="border_router" tone={br?.alive ? 'ok' : 'bad'} value={br ? (br.alive ? 'Online' : 'No reply') : 'Not seen'}
          sub={net?.border_router_info?.network_name ? `${net.border_router_info.network_name} · PAN ${net.border_router_info.panid}` : '—'} />
        <ArrowRight size={14} className="lp-arrow" />
        <Link icon={Cpu} name={nodes.length > 1 ? `Nodes (${up}/${nodes.length})` : 'Node'} term="node" tone={tracking ? 'warn' : node?.alive ? 'ok' : 'bad'}
          value={tracking ? 'Reconnecting…' : node ? (node.alive ? 'Online' : 'Offline') : 'None joined'}
          sub={node ? (node.alive ? `${fmt(node.rtt_last_ms, ' ms', 0)} RTT · ${node.hops} hop${node.hops > 1 ? 's' : ''}` : `last reply ${fmt(node.last_reply_age_s, ' s ago')}`) : '—'} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ reconnect tracker */
function Tracker({ tr, now, onClose }) {
  const elapsed = Math.max(0, (now - tr.startedAt) / 1000);
  const { phase } = tr;
  const idx = { sending: 0, saved: 2, offline: 3, done: 5, failed: -1 }[phase];
  const tone = phase === 'done' ? 'ok' : phase === 'failed' ? 'bad' : 'info';
  const steps = [
    ['Command sent', 'CoAP PUT to node'],
    ['Saved on node', tr.readback ? `read back: ${tr.readback}` : 'writing to NVM'],
    ['Node disconnects', phase === 'offline' || idx >= 3 ? 'left the network' : 'waiting for it to drop'],
    ['Rejoining network', phase === 'offline' ? `re-authenticating… ${mmss(elapsed - (tr.droppedAtSec ?? 0))}` : phase === 'done' ? `rejoined in ${mmss(tr.totalSec)}` : 'pending'],
    ['Verified', tr.finalDbm != null ? `now transmitting ${tr.finalDbm} dBm` : 'reading Tx power back'],
  ];
  const state = (i) => (phase === 'failed' ? (i < Math.max(idx, tr.failedAt ?? 0) ? 'done' : i === (tr.failedAt ?? 0) ? 'fail' : '') : i < idx ? 'done' : i === idx ? 'active' : '');
  const title = phase === 'done' ? (tr.mismatch ? 'Reconnected — check Tx power' : 'Reconnected') : phase === 'failed' ? 'Reconnect failed' : 'Applying Tx power…';
  const text = phase === 'done'
    ? (tr.mismatch ? `Node is back after ${mmss(tr.totalSec)}, but reports ${tr.finalDbm} dBm instead of the requested ${tr.requested} dBm.`
      : `Node rejoined in ${mmss(tr.totalSec)} and is now transmitting at ${tr.finalDbm} dBm.`)
    : phase === 'failed' ? tr.error
    : phase === 'offline' ? 'The node is off the network. Waiting for it to rejoin — this usually takes 20–60 s.'
    : phase === 'saved' ? 'Saved. Waiting for the node to disconnect and reconnect with the new setting.'
    : 'Sending the new Tx power to the node…';
  return (
    <div className={`lp-track ${tone}`} role="status" aria-live="polite">
      <div className="lp-track-head">
        <div><h5>{title}</h5><p>{text}</p></div>
        <div style={{ textAlign: 'right' }}>
          <div className="lp-timer">{mmss(phase === 'done' ? tr.totalSec : elapsed)}</div>
          {(phase === 'done' || phase === 'failed') && <button className="lp-btn ghost sm" style={{ marginTop: 6 }} onClick={onClose}>Dismiss</button>}
        </div>
      </div>
      {phase !== 'done' && phase !== 'failed' && <div className="lp-bar indet"><div /></div>}
      <ol className="lp-steps">
        {steps.map(([t, sub], i) => {
          const st = phase === 'done' ? 'done' : state(i);
          return (
            <li key={t} className={`lp-step ${st}`}>
              <span className="ic">{st === 'done' ? <Check size={13} /> : st === 'active' ? <Loader2 size={13} className="lp-spin" /> : st === 'fail' ? <AlertTriangle size={12} /> : <span style={{ fontSize: 10 }}>{i + 1}</span>}</span>
              <div><b>{t}</b><span className="sub">{sub}</span></div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ tx power control */
function TxControl({ d, nodes, busy, onSelect, onRequest }) {
  const cur = d.metrics?.tx_power_dbm;
  const [sel, setSel] = useState(null);
  const [all, setAll] = useState(false);
  const online = (nodes || []).filter((n) => n.alive);
  useEffect(() => { if (txBus.value != null) { setSel(txBus.value); txBus.value = null; } }, []);
  const value = sel ?? (cur != null ? Math.round(cur) : 14);
  const same = all ? online.every((n) => n.metrics?.tx_power_dbm != null && Math.abs(n.metrics.tx_power_dbm - value) < 0.05)
    : cur != null && Math.abs(cur - value) < 0.05;
  const disabled = busy || (all ? online.length === 0 : !d.alive) || same;
  return (
    <div className="lp-card lp-col" data-tour="tx-control">
      <div className="lp-panel-title"><Zap size={15} color="#a78bfa" /> Transmit power <Info term="tx_power" size={13} /></div>
      <p className="lp-help">Applies to the node&apos;s radio. The node saves the value, disconnects and rejoins the network to apply it.</p>
      {nodes && nodes.length > 1 && (
        <div className="lp-field">
          <div>
            <label htmlFor="tx-node">Node</label>
            <select id="tx-node" className="lp-input" value={d.ip} onChange={(e) => onSelect(e.target.value)} disabled={busy || all}>
              {nodes.map((n) => <option key={n.ip} value={n.ip}>…{n.ip.slice(-9)} · {n.alive ? `${fmt(n.metrics?.tx_power_dbm)} dBm` : 'offline'}</option>)}
            </select>
          </div>
        </div>
      )}
      {online.length > 1 && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '.85rem' }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} disabled={busy} /> Apply to all {online.length} online nodes
        </label>
      )}
      <div className="lp-presets" role="group" aria-label="Tx power presets">
        {PRESETS.map((p) => (
          <button key={p} className={`lp-preset ${value === p ? 'sel' : ''} ${cur === p ? 'cur' : ''}`} onClick={() => setSel(p)} disabled={busy}>
            {p}<small>{MA[p] ? `${MA[p]} mA` : 'dBm'}</small>
          </button>
        ))}
      </div>
      <input className="lp-slider" type="range" min="0" max="20" step="1" value={value} onChange={(e) => setSel(Number(e.target.value))} disabled={busy} aria-label="Tx power dBm" />
      <button className="lp-btn lp-push" disabled={disabled} onClick={() => onRequest(value, all)}>
        {busy ? <><Loader2 size={15} className="lp-spin" /> Reconnecting…</> : <><Send size={15} /> {same ? `Already at ${value} dBm` : all ? `Apply ${value} dBm to ${online.length} nodes` : `Apply ${value} dBm`}</>}
      </button>
      {!d.alive && !busy && !all && <div className="lp-msg">Node is offline — Tx power can be changed once it is reachable.</div>}
    </div>
  );
}

function LinkGeometry({ d, onSaved }) {
  const cfg = d.config || {};
  const [dist, setDist] = useState(cfg.distance_m || '');
  const [env, setEnv] = useState(cfg.environment || 'LOS');
  const [state, setState] = useState('');
  useEffect(() => { setDist(cfg.distance_m || ''); setEnv(cfg.environment || 'LOS'); }, [cfg.distance_m, cfg.environment]);
  const save = async () => {
    setState('saving');
    try { await axios.post(`${API}/node-config`, { ip: d.ip, distance_m: Number(dist), environment: env }); setState('saved'); onSaved(); setTimeout(() => setState(''), 2500); }
    catch { setState('error'); }
  };
  return (
    <div className="lp-card">
      <div className="lp-panel-title"><SlidersHorizontal size={15} color="#60a5fa" /> Link geometry <Info term="distance" size={13} /></div>
      <p className="lp-help">Tell the AI where this node is. Real readings only become training data once a true distance is set.</p>
      <div className="lp-field">
        <div><label htmlFor={`dist-${d.ip}`}>Distance to BR (m)</label><input id={`dist-${d.ip}`} className="lp-input" type="number" min="0" placeholder="e.g. 25" value={dist} onChange={(e) => setDist(e.target.value)} /></div>
        <div><label>Environment <Info term="los_nlos" size={11} /></label><div className="lp-seg">{['LOS', 'NLOS'].map((v) => <button key={v} className={env === v ? 'on' : ''} onClick={() => setEnv(v)}>{v}</button>)}</div></div>
      </div>
      <button className="lp-btn ghost" disabled={dist === '' || Number(dist) <= 0 || state === 'saving'} onClick={save}>
        {state === 'saving' ? <Loader2 size={14} className="lp-spin" /> : state === 'saved' ? <Check size={14} /> : null}
        {state === 'saved' ? 'Saved' : 'Save geometry'}
      </button>
      {state === 'error' && <div className="lp-msg">Could not save — is the backend running?</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ device card */
function DeviceCard({ d, tracking }) {
  const [copied, setCopied] = useState(false);
  const m = d.metrics || {}, i = d.info || {};
  const isBr = d.role === 'border_router';
  const chip = tracking ? ['info', 'Reconnecting'] : d.alive ? ['ok', 'Online'] : ['bad', 'Offline'];
  const rslTone = m.rsl_dbm == null ? '' : m.rsl_dbm > -70 ? 'good' : m.rsl_dbm > -85 ? 'warn' : 'bad';
  const pdrTone = m.mac_tx_success_pct == null ? '' : m.mac_tx_success_pct >= 95 ? 'good' : m.mac_tx_success_pct >= 85 ? 'warn' : 'bad';
  const copy = () => { navigator.clipboard?.writeText(d.ip); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const envData = (d.history || []).filter((h) => h.temp_c != null || h.humidity_pct != null)
    .map((h, k) => ({ k, temp: h.temp_c, rh: h.humidity_pct }));
  const Stat = ({ label, value, unit, sub, tone = '', icon: I, term }) => (
    <div className={`lp-stat ${tone}`}><div className="lp-stat-label">{I && <I size={12} />}{label}{term && <Info term={term} size={12} />}</div>
      <div className="lp-stat-val">{value}{unit && value !== '—' && <small>{unit}</small>}</div><div className="lp-stat-sub">{sub || ' '}</div></div>
  );
  return (
    <div className="lp-card lp-col">
      <div className="lp-card-head">
        <div className="lp-title">
          <div className={`lp-avatar ${isBr ? 'br' : ''}`}>{isBr ? <Router size={19} /> : <Cpu size={19} />}</div>
          <div><h4>{isBr ? 'Border Router' : 'Wi-SUN Node'}</h4>
            <small>{d.ip} <button className="lp-copy" onClick={copy} title="Copy address" aria-label="Copy address">{copied ? <Check size={12} /> : <Copy size={12} />}</button></small></div>
        </div>
        <span className={`lp-chip ${chip[0]}`}><span className={`lp-dot ${chip[0] === 'info' ? 'warn' : chip[0]}`} />{chip[1]}</span>
      </div>
      <div className="lp-meta">
        {isBr ? `${d.metrics?.joined_nodes ?? 0} node${d.metrics?.joined_nodes === 1 ? '' : 's'} joined · Explorer Kit RCP via CPC` :
          [i.board, i.chip, i.device_type, i.stack_version && `stack ${i.stack_version}`].filter(Boolean).join(' · ') || 'Waiting for device info…'}
        {!isBr && !d.alive && d.last_reply_age_s != null && ` · last reply ${Math.round(d.last_reply_age_s)} s ago`}
      </div>

      {isBr ? (
        <div className="lp-hero">
          <Stat label="Joined nodes" term="node" value={fmt(m.joined_nodes)} icon={Router} tone="accent" />
          <Stat label="Transmit airtime" term="airtime" value={fmt(m.tx_duration_ms)} unit="ms" sub="cumulative, duty-cycle basis" icon={Clock} />
          <Stat label="Duty-cycle level" term="duty_cycle" value={fmt(m.duty_cycle_level)} sub="0 = no restriction" icon={Gauge} />
        </div>
      ) : (
        <>
          <div className="lp-hero" data-tour="node-metrics">
            <Stat label="Transmit power" term="tx_power" value={fmt(m.tx_power_dbm)} unit="dBm" sub={m.tx_power_dbm != null && MA[m.tx_power_dbm] ? `≈ ${MA[m.tx_power_dbm]} mA active` : 'read from node'} icon={Zap} tone="accent" />
            <Stat label="Signal strength" term="rsl" value={fmt(m.rsl_dbm)} unit="dBm" sub={`RSL in (router hears node) · RSL out ${fmt(m.rsl_out_dbm, ' dBm')} (node hears router)`} icon={Wifi} tone={rslTone} />
            <Stat label="Delivery success" term="pdr" value={fmt(m.mac_tx_success_pct, '', 1)} unit="%" sub={`${fmt(m.tx_count)} frames sent`} icon={CheckCircle2} tone={pdrTone} />
            <Stat label="Tries per packet" term="etx" value={fmt(m.etx, '', 2)} sub="1.00 = perfect link" icon={Activity} />
            <Stat label="Response time" term="rtt" value={fmt(d.rtt_last_ms, '', 0)} unit="ms" sub={`avg ${fmt(d.rtt_avg_ms, ' ms', 0)} · loss ${fmt(d.loss_pct, '%')}`} icon={Clock} />
            <Stat label="Link quality" term="lqi" value={fmt(m.lqi)} sub="0–255, higher is cleaner" icon={Gauge} />
            <Stat label="Network rank" term="rpl_rank" value={fmt(m.rpl_rank)} sub="lower = closer to the router (router = 128)" icon={Activity} />
            {m.temp_c != null && <Stat label="Temperature" value={fmt(m.temp_c, '', 1)} unit="°C" sub="Si7021 sensor on the node" icon={Thermometer} tone="accent" />}
            {m.humidity_pct != null && <Stat label="Humidity" value={fmt(m.humidity_pct, '', 1)} unit="%" sub="relative humidity" icon={Droplets} tone="accent" />}
          </div>
          <div className="lp-spark" aria-label="Ping round-trip history">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.history.map((h, k) => ({ k, rtt: h.rtt_ms }))} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
                <defs><linearGradient id={`g-${d.ip}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.5} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs>
                <YAxis hide domain={[0, 'dataMax + 20']} />
                <Tooltip formatter={(v) => [`${v} ms`, 'RTT']} labelFormatter={() => ''} contentStyle={{ background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 12 }} />
                <Area type="monotone" dataKey="rtt" stroke="#818cf8" strokeWidth={1.8} fill={`url(#g-${d.ip})`} isAnimationActive={false} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {envData.length > 1 && (
            <>
              <div className="lp-spark" aria-label="Temperature and humidity history">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={envData} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
                    <YAxis yAxisId="t" hide domain={['dataMin - 1', 'dataMax + 1']} />
                    <YAxis yAxisId="h" hide orientation="right" domain={['dataMin - 2', 'dataMax + 2']} />
                    <Tooltip formatter={(v, n) => (n === 'temp' ? [`${v} °C`, 'Temperature'] : [`${v} %`, 'Humidity'])} labelFormatter={() => ''} contentStyle={{ background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 12 }} />
                    <Line yAxisId="t" type="monotone" dataKey="temp" stroke="#f59e0b" strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls />
                    <Line yAxisId="h" type="monotone" dataKey="rh" stroke="#38bdf8" strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="lp-stat-sub" style={{ textAlign: 'center' }}>Temperature (orange) · Humidity (blue)</div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ side cards */
const EVENT_ICON = { online: CheckCircle2, offline: WifiOff, config: SlidersHorizontal, error: AlertTriangle };
function Events({ events }) {
  return (
    <div className="lp-card" data-tour="events">
      <div className="lp-panel-title"><Activity size={15} color="#34d399" /> Connection log</div>
      <p className="lp-help">State changes seen by the collector, newest first.</p>
      {events?.length ? (
        <ul className="lp-events">
          {events.map((e, k) => { const I = EVENT_ICON[e.kind] || Activity; return (
            <li key={k} className={`lp-event ${e.kind}`}><span className="ic"><I size={13} /></span><div>{e.text}<time>{clock(e.t)}</time></div></li>); })}
        </ul>
      ) : <div className="lp-empty">No events yet.</div>}
    </div>
  );
}

function Knowledge({ kb, reload }) {
  const [busy, setBusy] = useState(false);
  if (!kb) return null;
  const pct = Math.min(100, ((kb.trainable_rows - kb.rows_at_last_retrain) / 50) * 100);
  const retrain = async () => { setBusy(true); try { await axios.post(`${API}/knowledge-base/retrain`); await reload(); } finally { setBusy(false); } };
  return (
    <div className="lp-card" data-tour="kb">
      <div className="lp-panel-title"><Brain size={15} color="#f472b6" /> AI knowledge base <Info term="ai" size={13} /></div>
      <p className="lp-help">Live readings are logged automatically and used to retrain the Tx-power model.</p>
      <div className="lp-kb-num">{kb.real_rows}<small style={{ fontSize: '.75rem', color: 'var(--text-muted)', marginLeft: 6, fontWeight: 500 }}>real samples logged</small></div>
      <div className="lp-kb-row"><span><Database size={11} /> Usable for training</span><b>{kb.trainable_rows}</b></div>
      <div className="lp-kb-row"><span>Original dataset</span><b>{kb.original_rows}</b></div>
      <div className="lp-kb-row"><span>Last retrain</span><b>{kb.last_retrain || 'not yet'}</b></div>
      <div className="lp-bar" style={{ margin: '.7rem 0' }} title="Progress to next automatic retrain (50 new usable samples)"><div style={{ width: `${pct}%` }} /></div>
      {kb.real_rows > 0 && kb.trainable_rows === 0 && <div className="lp-msg">Set the node&apos;s distance under <b>Link geometry</b> to make samples trainable.</div>}
      {kb.last_error && <div className="lp-msg" style={{ color: 'var(--accent-rose)' }}>{kb.last_error}</div>}
      <button className="lp-btn ghost" style={{ marginTop: '.7rem' }} onClick={retrain} disabled={busy}>
        {busy ? <Loader2 size={14} className="lp-spin" /> : <RefreshCw size={14} />} Retrain now
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ confirm modal */
function ConfirmModal({ from, to, count = 1, onCancel, onConfirm }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onCancel(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onCancel]);
  return (
    <div className="lp-modal-bg" onClick={onCancel}>
      <div className="lp-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h4><Zap size={18} color="#a78bfa" /> Change transmit power?</h4>
        <div className="lp-diff"><div><small>current</small>{fmt(from)}<span style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}> dBm</span></div><ArrowRight size={18} color="var(--text-muted)" /><div><small>new</small>{to}<span style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}> dBm</span></div></div>
        {count > 1
          ? <p><b>{count} online nodes</b> will each save the setting and may <b>disconnect from the network</b> briefly, then rejoin. They are changed one after another, about 20 seconds apart. Each node card updates when that node is back.</p>
          : <p>The node will save the setting and <b>disconnect from the network</b>, then rejoin. Expect it to be offline for roughly 20–60 seconds. The dashboard will track the reconnection and confirm when it is back.</p>}
        <div className="lp-modal-actions"><button className="lp-btn ghost" onClick={onCancel}>Cancel</button><button className="lp-btn" onClick={onConfirm}>Apply &amp; reconnect</button></div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ main */
export default function LivePanel() {
  const [net, setNet] = useState(null);
  const [conn, setConn] = useState(null);
  const [kb, setKb] = useState(null);
  const [err, setErr] = useState(false);
  const [tr, setTr] = useState(null);           // active / last reconnect tracker
  const [ask, setAsk] = useState(null);         // pending confirmation {ip, dbm, all}
  const [selIp, setSelIp] = useState(null);     // node chosen in the Transmit power panel
  const [allMsg, setAllMsg] = useState(null);    // result of an 'apply to all' request
  const [now, setNow] = useState(Date.now());
  const trRef = useRef(null); trRef.current = tr;

  const load = useCallback(async () => {
    try {
      const [n, c, k] = await Promise.all([axios.get(`${API}/network`), axios.get(`${API}/connection-status`), axios.get(`${API}/knowledge-base`)]);
      setNet(n.data); setConn(c.data); setKb(k.data); setErr(false);
    } catch { setErr(true); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 1500); return () => clearInterval(t); }, [load]);

  const active = tr && tr.phase !== 'done' && tr.phase !== 'failed';
  useEffect(() => { if (!active) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [active]);

  /* drive the reconnect state machine from live data */
  useEffect(() => {
    const t = trRef.current;
    if (!net || !t || t.phase === 'done' || t.phase === 'failed' || t.phase === 'sending') return;
    const d = net.devices.find((x) => x.ip === t.ip);
    const elapsed = (Date.now() - t.startedAt) / 1000;
    if (!d) return;
    const dropped = !d.alive || (d.connected_s != null && t.baseConnected != null && d.connected_s < t.baseConnected - 1);
    let next = t;
    if (dropped && !t.sawDrop) next = { ...t, sawDrop: true, phase: 'offline', droppedAtSec: elapsed };
    const fresh = d.alive && d.coap_age_s != null && d.coap_age_s < 8 && (d.connected_s == null || d.connected_s < elapsed + 2);
    if (next.sawDrop && fresh) {
      const got = d.metrics?.tx_power_dbm;
      next = { ...next, phase: 'done', totalSec: elapsed, finalDbm: got, mismatch: got != null && Math.abs(got - t.requested) > 0.05 };
    } else if (!next.sawDrop && elapsed > 30 && d.alive && d.coap_age_s != null && d.coap_age_s < 8 && d.metrics?.tx_power_dbm === t.requested) {
      next = { ...next, phase: 'done', totalSec: elapsed, finalDbm: d.metrics.tx_power_dbm };
    } else if (elapsed > RECONNECT_TIMEOUT_S) {
      next = { ...next, phase: 'failed', failedAt: next.sawDrop ? 3 : 2, error: next.sawDrop ? `Node has not rejoined after ${RECONNECT_TIMEOUT_S} s. Check the node and border router.` : 'The node never disconnected, so the new Tx power may not be applied. Try again.' };
    }
    if (next !== t) setTr(next);
  }, [net]);

  const start = async (ip, dbm) => {
    const d = net.devices.find((x) => x.ip === ip);
    setAsk(null);
    setTr({ ip, requested: dbm, phase: 'sending', startedAt: Date.now(), baseConnected: d?.connected_s ?? null, sawDrop: false });
    setNow(Date.now());
    try {
      const r = await axios.post(`${API}/node/tx-power`, { ip, dbm });
      const mm = (r.data.steps.readback || '').match(/(\d+)"?\s*$/);
      setTr((t) => (t ? { ...t, phase: 'saved', readback: mm ? `${mm[1] / 10} dBm` : '' } : t));
    } catch (e) {
      setTr((t) => (t ? { ...t, phase: 'failed', failedAt: 0, error: e.response?.data?.detail || 'Could not reach the node.' } : t));
    }
  };

  const startAll = async (dbm) => {
    const ips = (net?.devices || []).filter((x) => x.role === 'node' && x.alive).map((x) => x.ip);
    setAsk(null);
    setAllMsg({ text: `Sending ${dbm} dBm to ${ips.length} nodes…` });
    try {
      await axios.post(`${API}/nodes/tx-power`, { dbm, ips });
      setAllMsg({ text: `Tx power ${dbm} dBm queued for ${ips.length} nodes. They are changed one after another (about 20 s apart); each node card updates when that node is back.` });
    } catch (e) {
      setAllMsg({ text: e.response?.data?.detail || 'Could not queue the change.', bad: true });
    }
    setTimeout(() => setAllMsg(null), 120000);
  };

  const devices = net?.devices || [];
  const nodes = devices.filter((d) => d.role === 'node');
  const br = devices.find((d) => d.role === 'border_router');
  const primary = nodes[0];
  const target = nodes.find((x) => x.ip === selIp) || nodes.find((x) => x.alive) || primary;   // node the controls act on
  const tracking = !!active;

  return (
    <section className="lp" aria-label="Live network">
      <div className="lp-section-title">Live network · real measurements <Info term="wisun" size={12} /></div>
      <ConnectionBanner net={net} conn={conn} err={err} tracking={tracking} />
      {!net && !err && <div className="lp-skel" />}
      {net && (
        <>
          {tr && <Tracker tr={tr} now={now} onClose={() => setTr(null)} />}
          {allMsg && <div className="lp-card"><div className="lp-msg" style={allMsg.bad ? { color: '#f87171' } : undefined}>{allMsg.text}</div></div>}
          <div className="lp-top">
            <div className="lp-stack">
              {primary && <DeviceCard key={primary.ip} d={primary} tracking={tracking && tr.ip === primary.ip} />}
              {nodes.slice(1).map((d) => <DeviceCard key={d.ip} d={d} tracking={tracking && tr.ip === d.ip} />)}
              {!devices.length && <div className="lp-card lp-empty">No devices yet — start <code>br_collector.py</code> next to a running wsbrd.</div>}
            </div>
            {target && <TxControl d={target} nodes={nodes} busy={tracking} onSelect={setSelIp} onRequest={(dbm, all) => setAsk({ ip: target.ip, dbm, all })} />}
          </div>
          <div className="lp-trio">
            {target && <LinkGeometry key={target.ip} d={target} onSaved={load} />}
            <Events events={net.events} />
            <Knowledge kb={kb} reload={load} />
          </div>
        </>
      )}
      {ask && <ConfirmModal from={ask.all ? null : devices.find((d) => d.ip === ask.ip)?.metrics?.tx_power_dbm} to={ask.dbm} count={ask.all ? nodes.filter((n) => n.alive).length : 1} onCancel={() => setAsk(null)} onConfirm={() => (ask.all ? startAll(ask.dbm) : start(ask.ip, ask.dbm))} />}
    </section>
  );
}
