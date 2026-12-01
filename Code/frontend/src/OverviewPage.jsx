import { useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowRight, BookOpen, Compass, Gauge, Loader2, Radio, SlidersHorizontal, Thermometer, Timer, Wifi, X, Zap, CheckCircle2, AlertTriangle, WifiOff } from 'lucide-react';
import { Info } from './Info';
import { etxVerdict, MA, pdrVerdict, rslVerdict, rttVerdict, txVerdict } from './verdicts';
import './Guide.css';

const API = import.meta.env.VITE_API_BASE || '/api';
const num = (v, dp = 0) => (v == null ? '—' : Number(v).toFixed(dp));

function Health({ icon: I, title, term, value, unit, verdict, extra }) {
  return (
    <div className={`gd-health ${verdict.tone}`}>
      <div className="gd-health-top"><span><I size={14} /> {title}</span><Info term={term} /></div>
      <div className="gd-health-val">{value}{unit && value !== '—' && <small>{unit}</small>}</div>
      <span className={`gd-pill ${verdict.tone}`}>{verdict.label}</span>
      <p>{verdict.text}</p>
      {extra && <div className="gd-health-extra">{extra}</div>}
    </div>
  );
}

function Diagram({ node, br }) {
  const rsl = node?.metrics?.rsl_dbm;
  const v = rslVerdict(rsl);
  const up = node?.alive;
  const stroke = !up ? 'var(--accent-rose)' : v.tone === 'good' ? 'var(--accent-emerald)' : v.tone === 'warn' ? 'var(--accent-amber)' : 'var(--text-muted)';
  return (
    <svg viewBox="0 0 760 170" className="gd-diagram" role="img" aria-label="Node connected to border router connected to laptop">
      <defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill={stroke} /></marker></defs>
      <g>
        <rect x="10" y="40" width="190" height="90" rx="16" fill="var(--bg-surface-elevated)" stroke="var(--border-strong)" />
        <text x="105" y="76" textAnchor="middle" fill="var(--text-primary)" fontSize="16" fontWeight="700">Wi-SUN Node</text>
        <text x="105" y="98" textAnchor="middle" fill="var(--text-muted)" fontSize="12">{node?.info?.board || 'BRD4401C'}</text>
        <text x="105" y="116" textAnchor="middle" fill={up ? 'var(--accent-emerald)' : 'var(--accent-rose)'} fontSize="12" fontWeight="700">{node ? (up ? '● online' : '● offline') : 'not seen'}</text>
      </g>
      <g>
        <rect x="285" y="40" width="190" height="90" rx="16" fill="var(--bg-surface-elevated)" stroke="var(--border-strong)" />
        <text x="380" y="76" textAnchor="middle" fill="var(--text-primary)" fontSize="16" fontWeight="700">Border router</text>
        <text x="380" y="98" textAnchor="middle" fill="var(--text-muted)" fontSize="12">Explorer Kit + wsbrd</text>
        <text x="380" y="116" textAnchor="middle" fill={br?.alive ? 'var(--accent-emerald)' : 'var(--accent-rose)'} fontSize="12" fontWeight="700">{br ? (br.alive ? '● online' : '● offline') : 'not seen'}</text>
      </g>
      <g>
        <rect x="560" y="40" width="190" height="90" rx="16" fill="var(--bg-surface-elevated)" stroke="var(--border-strong)" />
        <text x="655" y="76" textAnchor="middle" fill="var(--text-primary)" fontSize="16" fontWeight="700">This laptop</text>
        <text x="655" y="98" textAnchor="middle" fill="var(--text-muted)" fontSize="12">collector + dashboard</text>
        <text x="655" y="116" textAnchor="middle" fill="var(--accent-emerald)" fontSize="12" fontWeight="700">● running</text>
      </g>
      <line x1="205" y1="85" x2="280" y2="85" stroke={stroke} strokeWidth="3" strokeDasharray={up ? '0' : '6 6'} markerEnd="url(#ah)" markerStart="url(#ah)" />
      <text x="242" y="72" textAnchor="middle" fill="var(--text-secondary)" fontSize="11">radio link</text>
      <text x="242" y="108" textAnchor="middle" fill={stroke} fontSize="13" fontWeight="700">{rsl != null ? `${rsl} dBm` : '—'}</text>
      <line x1="480" y1="85" x2="555" y2="85" stroke="var(--accent-emerald)" strokeWidth="3" markerEnd="url(#ah)" />
      <text x="517" y="72" textAnchor="middle" fill="var(--text-secondary)" fontSize="11">USB / CPC</text>
    </svg>
  );
}

export default function OverviewPage({ go, startTour }) {
  const [net, setNet] = useState(null);
  const [err, setErr] = useState(false);
  const [welcome, setWelcome] = useState(() => { try { return !localStorage.getItem('tour-seen'); } catch { return true; } });
  useEffect(() => {
    const load = async () => { try { setNet((await axios.get(`${API}/network`)).data); setErr(false); } catch { setErr(true); } };
    load(); const t = setInterval(load, 2000); return () => clearInterval(t);
  }, []);
  const dismiss = () => { setWelcome(false); try { localStorage.setItem('tour-seen', '1'); } catch { /* ignore */ } };

  const devices = net?.devices || [];
  const br = devices.find((d) => d.role === 'border_router');
  const node = devices.find((d) => d.role === 'node');
  const m = node?.metrics || {};
  const rsl = rslVerdict(m.rsl_dbm), pdr = pdrVerdict(m.mac_tx_success_pct), etx = etxVerdict(m.etx), rtt = rttVerdict(node?.alive ? node?.rtt_last_ms : null), tx = txVerdict(m.tx_power_dbm);

  let head = { tone: 'good', Icon: CheckCircle2, title: 'Everything is working', text: 'Your node is connected and the link is healthy.' };
  if (err) head = { tone: 'bad', Icon: WifiOff, title: 'Can’t reach the dashboard backend', text: 'The page can’t talk to the server on this laptop. Ask for the backend to be restarted (./start.sh in the backend folder).' };
  else if (!net) head = { tone: 'none', Icon: Loader2, title: 'Loading…', text: 'Fetching the live network.' };
  else if (!br || !br.alive) head = { tone: 'bad', Icon: WifiOff, title: 'Border router is not responding', text: 'Nothing can be measured until the border router (wsbrd / cpcd) is running.' };
  else if (!node) head = { tone: 'warn', Icon: AlertTriangle, title: 'No node has joined yet', text: 'The border router is up. Power on the node and wait for it to join the network.' };
  else if (!node.alive) head = { tone: 'bad', Icon: WifiOff, title: 'The node is offline', text: node.last_reply_age_s != null ? `It last answered ${Math.round(node.last_reply_age_s)} s ago. If you just changed Tx power it may still be reconnecting.` : 'It is not answering.' };
  else if (rsl.tone === 'bad' || pdr.tone === 'bad') head = { tone: 'bad', Icon: AlertTriangle, title: 'Connected, but the link is poor', text: 'Many packets may be lost. Check the cards below to see why.' };
  else if (rsl.tone === 'warn' || pdr.tone === 'warn') head = { tone: 'warn', Icon: AlertTriangle, title: 'Working, but not perfect', text: 'The link is usable; one or more measurements are below the ideal.' };

  return (
    <div className="gd-page">
      {welcome && (
        <div className="gd-welcome">
          <Compass size={22} />
          <div><b>New here?</b> Take a 1-minute guided tour — it walks through the dashboard and explains every number.</div>
          <button className="gd-btn" onClick={() => { dismiss(); startTour(); }}>Start the tour</button>
          <button className="gd-x static" onClick={dismiss} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <div className={`gd-hero ${head.tone}`} data-tour="home-status">
        <div className="gd-hero-icon"><head.Icon size={28} className={head.Icon === Loader2 ? 'lp-spin' : ''} /></div>
        <div><h2>{head.title}</h2><p>{head.text}</p></div>
      </div>

      <div className="gd-h2">Your node at a glance <span>· updates every few seconds · tap <Info term="wisun" size={12} /> on anything you don’t recognise</span></div>
      <div className="gd-health-grid" data-tour="home-cards">
        <Health icon={Wifi} title="Signal strength" term="rsl" value={num(m.rsl_dbm)} unit=" dBm" verdict={rsl}
          extra={<>RSL in {num(m.rsl_dbm)} dBm (router hears node) · RSL out {num(m.rsl_out_dbm)} dBm (node hears router)</>} />
        <Health icon={CheckCircle2} title="Delivery success" term="pdr" value={num(m.mac_tx_success_pct, 1)} unit="%" verdict={pdr}
          extra={<>Tries per packet: <b>{num(m.etx, 2)}</b> · {etx.label} <Info term="etx" size={12} /></>} />
        <Health icon={Timer} title="Response time" term="rtt" value={node?.alive ? num(node?.rtt_last_ms) : '—'} unit=" ms" verdict={rtt}
          extra={<>Average {num(node?.rtt_avg_ms)} ms · lost {num(node?.loss_pct, 1)}% of pings <Info term="ping_loss" size={12} /></>} />
        <Health icon={Zap} title="Transmit power" term="tx_power" value={num(m.tx_power_dbm)} unit=" dBm" verdict={tx}
          extra={m.tx_power_dbm != null && MA[m.tx_power_dbm] ? <>≈ {MA[m.tx_power_dbm]} mA while transmitting <Info term="current_draw" size={12} /></> : <>Energy estimate available at 0, 5, 10, 14, 20 dBm</>} />
        {(m.temp_c != null || m.humidity_pct != null) && (
          <div className="gd-health good">
            <div className="gd-health-top"><span><Thermometer size={14} /> Room conditions</span></div>
            <div className="gd-health-val">{num(m.temp_c, 1)}<small> °C</small></div>
            <span className="gd-pill good">Si7021 sensor</span>
            <p>Temperature and humidity measured by the sensor on the node.</p>
            <div className="gd-health-extra">Humidity: <b>{num(m.humidity_pct, 1)} %</b></div>
          </div>
        )}
      </div>

      <div className="gd-h2">How your network is connected</div>
      <div className="gd-card"><Diagram node={node} br={br} />
        <p className="gd-caption">The node talks to the <b>border router</b> <Info term="border_router" size={12} /> over the Wi-SUN radio. The router connects to this laptop, where the <b>collector</b> <Info term="collector" size={12} /> reads everything and feeds this dashboard. The number on the radio link is the signal strength.</p>
      </div>

      <div className="gd-h2">What would you like to do?</div>
      <div className="gd-actions">
        <button className="gd-action" onClick={() => go('overview')}><Gauge size={20} /><b>See detailed numbers</b><span>All the live measurements, graphs and the connection log.</span><ArrowRight size={16} /></button>
        <button className="gd-action" onClick={() => go('overview', 'tx-control')}><SlidersHorizontal size={20} /><b>Change transmit power</b><span>Set the node to 10, 14, 20 dBm or any value and watch it reconnect.</span><ArrowRight size={16} /></button>
        <button className="gd-action" onClick={() => go('guide')}><BookOpen size={20} /><b>Learn what it all means</b><span>Plain-English guide, glossary and troubleshooting.</span><ArrowRight size={16} /></button>
        <button className="gd-action" onClick={startTour}><Compass size={20} /><b>Take the guided tour</b><span>A 1-minute walkthrough of the whole dashboard.</span><ArrowRight size={16} /></button>
      </div>
    </div>
  );
}
