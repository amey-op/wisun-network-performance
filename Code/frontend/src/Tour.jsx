import { useEffect, useLayoutEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import './Guide.css';

export const TOUR_STEPS = [
  { tab: 'home', sel: '[data-tour="home-status"]', title: 'Start with the verdict', body: 'This box answers one question: is my network working? Green means yes. Amber or red tells you in plain words what’s wrong.' },
  { tab: 'home', sel: '[data-tour="home-cards"]', title: 'Four numbers that matter', body: 'Signal strength, delivery success, response time and transmit power — each with a verdict. Tap the (i) on any card to learn what it means.' },
  { tab: 'home', sel: '[data-tour="tabs"]', title: 'Pages', body: 'Overview is the simple view. Live Telemetry has the detailed numbers. The Guide explains everything in plain English.' },
  { tab: 'overview', sel: '[data-tour="banner"]', title: 'Connection status', body: 'Follow the chain from left to right: dashboard server → collector → border router → node. The first one that isn’t green is where the problem is.' },
  { tab: 'overview', sel: '[data-tour="node-metrics"]', title: 'Live node measurements', body: 'Real readings from your node. Tap “Show all metrics” for the full list; every label has an (i) explaining it.' },
  { tab: 'overview', sel: '[data-tour="tx-control"]', title: 'Change transmit power', body: 'Pick a power and apply it. The node reconnects to use it, and a progress card tells you when it’s back.' },
  { tab: 'overview', sel: '[data-tour="events"]', title: 'Connection log', body: 'Every time the node drops or returns, it’s recorded here with the time.' },
  { tab: 'overview', sel: '[data-tour="kb"]', title: 'The AI learns from real data', body: 'Every reading is logged. Enter the node’s true distance in Link geometry and it becomes training data for the Tx-power AI.' },
  { tab: 'guide', sel: '[data-tour="guide"]', title: 'You’re set', body: 'The Guide has a searchable glossary, everyday how-tos and troubleshooting. You can restart this tour any time from here.' },
];

export default function Tour({ onNavigate, onClose }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = TOUR_STEPS[i];

  useEffect(() => { onNavigate(step.tab); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    let alive = true, tries = 0;
    const place = () => {
      const el = document.querySelector(step.sel);
      if (!el) { if (alive && tries++ < 25) setTimeout(place, 120); else if (alive) setRect(null); return; }
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      setTimeout(() => { if (alive) { const r = el.getBoundingClientRect(); setRect({ top: r.top, left: r.left, width: r.width, height: r.height }); } }, 60);
    };
    setRect(null); place();
    const re = () => { const el = document.querySelector(step.sel); if (el) { const r = el.getBoundingClientRect(); setRect({ top: r.top, left: r.left, width: r.width, height: r.height }); } };
    window.addEventListener('resize', re); window.addEventListener('scroll', re, true);
    return () => { alive = false; window.removeEventListener('resize', re); window.removeEventListener('scroll', re, true); };
  }, [i, step.sel]);

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI((v) => Math.min(TOUR_STEPS.length - 1, v + 1)); if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const pad = 8;
  const vh = window.innerHeight, vw = window.innerWidth;
  const cardW = Math.min(360, vw - 24);
  let cardStyle = { width: cardW, left: Math.max(12, (vw - cardW) / 2), top: vh / 2 - 90 };
  if (rect) {
    const below = rect.top + rect.height + 16 + 210 < vh;
    const above = rect.top - 230 > 12;
    // below the target if it fits, else above, else pinned to the bottom of the screen
    cardStyle = { width: cardW, left: Math.min(Math.max(12, rect.left), vw - cardW - 12), top: below ? rect.top + rect.height + pad + 10 : above ? rect.top - 220 : vh - 230 };
  }
  const last = i === TOUR_STEPS.length - 1;
  return (
    <div className="gd-tour" role="dialog" aria-label="Guided tour">
      <div className="gd-tour-click" onClick={onClose} />
      {rect && <div className="gd-spot" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />}
      {!rect && <div className="gd-tour-dim" />}
      <div className="gd-tour-card" style={cardStyle}>
        <button className="gd-x" onClick={onClose} aria-label="Close tour"><X size={15} /></button>
        <div className="gd-kicker">Step {i + 1} of {TOUR_STEPS.length}</div>
        <h4>{step.title}</h4>
        <p>{step.body}</p>
        <div className="gd-dots">{TOUR_STEPS.map((_, k) => <span key={k} className={k === i ? 'on' : k < i ? 'done' : ''} />)}</div>
        <div className="gd-tour-actions">
          <button className="gd-btn ghost" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}><ArrowLeft size={14} /> Back</button>
          {last ? <button className="gd-btn" onClick={onClose}>Finish</button> : <button className="gd-btn" onClick={() => setI(i + 1)}>Next <ArrowRight size={14} /></button>}
        </div>
      </div>
    </div>
  );
}
