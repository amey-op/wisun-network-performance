import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Compass, Search } from 'lucide-react';
import { GLOSSARY, GROUPS, TERM_ORDER } from './glossary';
import './Guide.css';

const SECTIONS = [
  ['start', 'The 30-second version'], ['flow', 'How it fits together'], ['pages', 'What each page is for'],
  ['tasks', 'Everyday tasks'], ['glossary', 'Glossary'], ['trouble', 'Troubleshooting'],
];

const TROUBLE = [
  ['Backend unreachable', 'The page cannot reach the server on this laptop.', 'The backend program (api.py) is not running. Restart it with ./start.sh in the backend folder.'],
  ['No data from the collector / Stalled', 'The server is up but nothing is feeding it live data.', 'The collector (br_collector.py) stopped, or the border router service (wsbrd) is down. Restarting ./start.sh restarts the collector.'],
  ['Border router not responding', 'The gateway is not answering.', 'Check that the Explorer Kit is plugged in and that cpcd and wsbrd are running on the laptop.'],
  ['No nodes joined', 'The border router is fine but no node is in the network.', 'Power the node, make sure its network settings match (name, domain, channel plan) and wait up to a minute.'],
  ['Node offline', 'The node stopped answering pings.', 'If you just changed Tx power, wait 20–60 s. Otherwise check the node’s power and that it is within radio range.'],
  ['Node is reconnecting', 'A Tx power change is being applied.', 'Nothing to do. The Transmit power card shows each step and confirms when the node is back.'],
  ['Signal “Weak” / delivery below 95%', 'Packets are being lost.', 'Move the node closer, remove obstacles, or raise Tx power (costs more energy).'],
];

function Term({ id, active }) {
  const t = GLOSSARY[id];
  const [open, setOpen] = useState(active);
  const ref = useRef(null);
  useEffect(() => { if (active) { setOpen(true); ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, [active]);
  return (
    <div ref={ref} id={`term-${id}`} className={`gd-term ${active ? 'flash' : ''}`}>
      <button className="gd-term-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div><b>{t.name}</b><span>{t.short}</span></div><ChevronDown size={16} className={open ? 'rot' : ''} />
      </button>
      {open && (
        <div className="gd-term-body">
          <p>{t.plain}</p>
          {t.normal && <div className="gd-callout good"><b>What’s normal</b>{t.normal}</div>}
          {t.why && <div className="gd-callout"><b>Why it matters here</b>{t.why}</div>}
        </div>
      )}
    </div>
  );
}

function FlowDiagram() {
  const box = (x, y, w, t1, t2) => (
    <g key={t1}><rect x={x} y={y} width={w} height="64" rx="12" fill="var(--bg-surface-elevated)" stroke="var(--border-strong)" />
      <text x={x + w / 2} y={y + 28} textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="700">{t1}</text>
      <text x={x + w / 2} y={y + 47} textAnchor="middle" fill="var(--text-muted)" fontSize="10.5">{t2}</text></g>
  );
  const arrow = (x1, x2, y, label) => (
    <g key={label}><line x1={x1} y1={y} x2={x2} y2={y} stroke="var(--accent-blue)" strokeWidth="2" markerEnd="url(#fa)" />
      <text x={(x1 + x2) / 2} y={y - 7} textAnchor="middle" fill="var(--text-secondary)" fontSize="10">{label}</text></g>
  );
  return (
    <svg viewBox="0 0 900 240" className="gd-diagram" role="img" aria-label="Data flow from node to dashboard and AI">
      <defs><marker id="fa" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--accent-blue)" /></marker></defs>
      {box(10, 30, 150, 'Wi-SUN node', 'xG28 + firmware')}
      {arrow(160, 230, 62, 'radio')}
      {box(230, 30, 160, 'Border router', 'Explorer Kit + wsbrd')}
      {arrow(390, 450, 62, 'USB / IPv6')}
      {box(450, 30, 160, 'Collector', 'pings, CoAP, D-Bus')}
      {arrow(610, 670, 62, 'HTTP')}
      {box(670, 30, 220, 'Backend API', 'keeps history, serves data')}
      {box(670, 150, 220, 'This dashboard', 'what you are looking at')}
      <line x1="780" y1="94" x2="780" y2="148" stroke="var(--accent-blue)" strokeWidth="2" markerEnd="url(#fa)" />
      {box(450, 150, 160, 'AI knowledge base', 'real_telemetry.csv')}
      <line x1="670" y1="182" x2="612" y2="182" stroke="var(--accent-blue)" strokeWidth="2" markerEnd="url(#fa)" />
      <text x="640" y="172" textAnchor="middle" fill="var(--text-secondary)" fontSize="10">logs</text>
      <path d="M 890 182 L 890 226 L 30 226 L 30 100" fill="none" stroke="var(--accent-amber)" strokeWidth="1.6" strokeDasharray="5 5" markerEnd="url(#fa)" />
      <text x="460" y="220" textAnchor="middle" fill="var(--accent-amber)" fontSize="10.5">your “Apply Tx power” button travels the opposite way, through CoAP, to the node</text>
    </svg>
  );
}

export default function GuidePage({ focus, startTour, go }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const list = useMemo(() => TERM_ORDER.filter((k) => {
    const t = GLOSSARY[k];
    if (group !== 'all' && t.group !== group) return false;
    const s = q.trim().toLowerCase();
    return !s || `${t.name} ${t.short} ${t.plain}`.toLowerCase().includes(s);
  }), [q, group]);
  useEffect(() => { if (focus?.term) { setQ(''); setGroup('all'); } }, [focus]);
  const jump = (id) => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="gd-page gd-guide">
      <nav className="gd-toc" aria-label="Guide sections" data-tour="guide">
        <div className="gd-toc-title">Guide</div>
        {SECTIONS.map(([id, t]) => <button key={id} onClick={() => jump(id)}>{t}</button>)}
        <button className="gd-btn" style={{ marginTop: '.8rem' }} onClick={startTour}><Compass size={14} /> Guided tour</button>
      </nav>

      <div className="gd-guide-main">
        <section id="sec-start" className="gd-card">
          <h2>The 30-second version</h2>
          <p>Your project asks: <b>how strongly should a Wi-SUN radio transmit?</b> Too weak and messages get lost. Too strong and it wastes battery and disturbs other devices. This dashboard measures a real node while you change its transmit power, so you can find the sweet spot.</p>
          <ol className="gd-steps">
            <li><b>Look at Overview</b> — one sentence tells you if the network is healthy, with four simple cards.</li>
            <li><b>Open Live Telemetry</b> when you want the detailed numbers, or to change Tx power.</li>
            <li><b>Tap the <span className="gd-inline-i">i</span> next to anything</b> you don’t understand — a plain-English explanation appears.</li>
          </ol>
        </section>

        <section id="sec-flow" className="gd-card">
          <h2>How it fits together</h2>
          <FlowDiagram />
          <p className="gd-caption">The node’s measurements travel left to right. Every few seconds the collector pings the node and asks it for statistics, then hands them to the backend, which shows them here and also logs them for the AI.</p>
        </section>

        <section id="sec-pages" className="gd-card">
          <h2>What each page is for</h2>
          <div className="gd-pages">
            {[
              ['Overview', 'Start here. A plain-language verdict and four health cards.', 'home'],
              ['Live Telemetry & Signals', 'Real, detailed measurements of your border router and node, the Tx power control and the connection log.', 'overview'],
              ['Campus Mesh Topology', 'Map of where the devices are.', 'map'],
              ['Tx Power & Routing Studio', 'Research charts comparing 10 / 14 / 20 dBm.', 'tx-power-studio'],
              ['AI Adaptive Optimizer', 'Ask the AI for the best Tx power for a given distance and target.', 'ai-optimizer'],
              ['Research & Slide Deck Hub', 'Project background and presentation material.', 'presentation'],
            ].map(([t, d, id]) => <button key={id} className="gd-page-card" onClick={() => go(id)}><b>{t}</b><span>{d}</span></button>)}
          </div>
        </section>

        <section id="sec-tasks" className="gd-card">
          <h2>Everyday tasks</h2>
          <div className="gd-tasks">
            <div><h4>Check the network is healthy</h4><p>Open <b>Overview</b>. If the top box is green and says “Everything is working”, you’re done.</p></div>
            <div><h4>Change the node’s transmit power</h4><ol><li>Open <b>Live Telemetry &amp; Signals</b>.</li><li>In <b>Transmit power</b> pick a preset or use the slider.</li><li>Click <b>Apply</b>, then confirm.</li><li>Wait — a progress card shows each step and a timer. It says “Reconnected” when the node is back with the new power (about 20–60 s).</li></ol></div>
            <div><h4>Teach the AI about your setup</h4><ol><li>Measure the real distance between the node and the border router.</li><li>Enter it in <b>Link geometry</b> and choose LOS (clear view) or NLOS (obstructed).</li><li>From then on, live readings are added to the AI’s knowledge automatically.</li></ol></div>
            <div><h4>Run a Tx-power experiment</h4><ol><li>Set the distance in Link geometry.</li><li>Apply 10 dBm, wait for “Reconnected”, and let it run a few minutes.</li><li>Repeat for 14 and 20 dBm and compare delivery success, signal strength and tries per packet.</li></ol></div>
          </div>
        </section>

        <section id="sec-glossary" className="gd-card">
          <h2>Glossary <span className="gd-count">{list.length} terms</span></h2>
          <div className="gd-search"><Search size={15} /><input placeholder="Search — e.g. “ETX”, “dBm”, “parent”…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search glossary" /></div>
          <div className="gd-filters">
            <button className={group === 'all' ? 'on' : ''} onClick={() => setGroup('all')}>All</button>
            {Object.entries(GROUPS).map(([k, v]) => <button key={k} className={group === k ? 'on' : ''} onClick={() => setGroup(k)}>{v}</button>)}
          </div>
          <div className="gd-terms">
            {list.map((k) => <Term key={k} id={k} active={focus?.term === k} />)}
            {!list.length && <p className="gd-caption">Nothing matches “{q}”.</p>}
          </div>
        </section>

        <section id="sec-trouble" className="gd-card">
          <h2>Troubleshooting</h2>
          <p className="gd-caption" style={{ marginTop: 0 }}>The status banner at the top of Live Telemetry uses these messages.</p>
          <div className="gd-trouble">
            {TROUBLE.map(([m, meaning, fix]) => <div key={m}><b>{m}</b><span>{meaning}</span><em>{fix}</em></div>)}
          </div>
        </section>
      </div>
    </div>
  );
}
