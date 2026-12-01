import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { UploadCloud, Power, FlaskConical, Ban, Users, Clock, Loader2, AlertTriangle } from 'lucide-react';
import './UploadControl.css';

const API = import.meta.env.VITE_API_BASE || '/api';
const ROLES = [
  { id: 'testing', label: 'Testing', icon: FlaskConical, tip: 'Gets 2 of every 3 upload slots (mixed mode), or all of them (testing-only).' },
  { id: 'normal', label: 'Normal', icon: Users, tip: 'Shares the remaining slots with the other normal nodes.' },
  { id: 'ignore', label: 'Ignore', icon: Ban, tip: 'Not polled, not stored on the Pi, not uploaded.' },
];
const short = (ip) => ip.split(':').pop();
const label = (c) => (c.ip ? `${c.action} → ${short(c.ip)}` : c.action === 'on' ? 'scheduler on' : c.action === 'off' ? 'scheduler off' : `mode ${c.action}`);

export default function UploadControl() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    try { setS((await axios.get(`${API}/scheduler`)).data); setErr(null); }
    catch { setErr('Cannot reach the dashboard API.'); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  const send = async (action, ip, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      const r = await axios.post(`${API}/scheduler/command`, { action, ip });
      setMsg({ text: r.data.ahead ? `Queued (${r.data.ahead} ahead). ThingSpeak allows one command every ~17 s.` : 'Queued. It is sent within a few seconds, then the Pi applies it and confirms.' });
    } catch (e) { setMsg({ bad: true, text: e.response?.data?.detail || 'Could not queue the command.' }); }
    load();
  };

  if (!s) return <section className="uc"><div className="uc-card">{err || 'Loading…'}</div></section>;
  const pend = (pred) => s.pending.find(pred);
  const age = s.report_age_s;

  return (
    <section className="uc" aria-label="Upload control">
      <div className="uc-title"><UploadCloud size={15} /> Upload control · what the Pi sends to ThingSpeak</div>
      {!s.relay && <div className="uc-card uc-warn"><AlertTriangle size={16} /> This dashboard has no ThingSpeak Commands channel configured, so it can only show, not change. On the Pi use <code>wisun roles</code>, <code>wisun test 66da</code>, <code>wisun mode testing-only</code>.</div>}
      {msg && <div className={`uc-card ${msg.bad ? 'uc-warn' : 'uc-note'}`}>{msg.text}</div>}

      <div className="uc-card">
        <div className="uc-row">
          <div>
            <h4>Scheduler</h4>
            <p>{!s.known ? 'Waiting for the first report from the Pi…' : s.enabled ? 'ON — the Pi uploads one node every 20 s by queue (testing / normal).' : 'OFF — the old uploader is active (all nodes in turn; roles below are ignored).'}</p>
          </div>
          <button className={`uc-pill ${s.enabled ? 'on' : 'off'}`} disabled={!s.known || !s.relay}
            onClick={() => send(s.enabled ? 'off' : 'on', null, s.enabled ? 'Switch the scheduler OFF and go back to the old uploader?' : null)}>
            <Power size={14} /> {s.enabled ? 'On' : 'Off'}
          </button>
        </div>
        <div className="uc-sep" />
        <div className="uc-row">
          <div>
            <h4>Upload mode</h4>
            <p>{s.mode === 'testing-only' ? 'Only testing nodes upload. Normal nodes and the border router are paused (the Pi still stores everything).' : 'Mixed: testing nodes get 2 of every 3 slots; if a queue is empty the other one uses the slot.'}</p>
          </div>
          <div className="uc-seg" role="group" aria-label="Upload mode">
            {[['mixed', 'Mixed 2:1'], ['testing-only', 'Testing only']].map(([m, t]) => (
              <button key={m} className={s.mode === m ? 'active' : ''} disabled={!s.known || !s.relay}
                onClick={() => s.mode !== m && send(m, null, m === 'testing-only' ? 'Testing only: normal nodes and the border router stop uploading to ThingSpeak until you switch back. Continue?' : null)}>{t}</button>
            ))}
          </div>
        </div>
        <div className="uc-meta"><Clock size={12} /> {age == null ? 'no report from the Pi yet' : `Pi reported ${age < 90 ? `${age} s` : `${Math.round(age / 60)} min`} ago`}
          {age != null && age > 300 && ' — stale: the Pi may be idle (testing-only with no testing node), offline, or the puller is stopped'}</div>
      </div>

      <div className="uc-card">
        <h4>Nodes</h4>
        <div className="uc-nodes">
          {s.nodes.map((n) => {
            const p = pend((c) => c.ip === n.ip);
            return (
              <div className={`uc-node ${n.role}`} key={n.ip}>
                <div className="uc-node-id"><span className={`uc-dot ${n.alive ? 'ok' : ''}`} title={n.alive ? 'online' : 'not answering'} /><b>{short(n.ip)}</b><small>{n.ip}</small></div>
                <div className="uc-seg" role="group" aria-label={`Role of ${short(n.ip)}`}>
                  {ROLES.map((r) => (
                    <button key={r.id} title={r.tip} className={`${n.role === r.id ? 'active' : ''} ${p && p.action === r.id ? 'pending' : ''}`}
                      disabled={!s.known || !s.relay}
                      onClick={() => n.role !== r.id && send(r.id, n.ip, r.id === 'ignore' ? `Ignore ${short(n.ip)}? It will no longer be polled, stored on the Pi or uploaded.` : null)}>
                      <r.icon size={13} /> {r.label}
                    </button>
                  ))}
                </div>
                {p && <div className="uc-pend"><Loader2 size={12} className="uc-spin" /> {p.state}</div>}
              </div>
            );
          })}
          {!s.nodes.length && <p className="uc-muted">No nodes seen yet.</p>}
        </div>
      </div>

      {s.pending.length > 0 && (
        <div className="uc-card"><h4>In progress</h4>
          <ul className="uc-list">{s.pending.map((c, i) => <li key={i}><Loader2 size={12} className="uc-spin" /> {label(c)} — {c.state}</li>)}</ul>
          <p className="uc-muted">Each command goes through ThingSpeak (one every ~17 s), the Pi applies it within ~10 s, and the dashboard sees the confirmation with the Pi's next upload.</p>
        </div>
      )}
    </section>
  );
}
