import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Expand, Presentation as DeckIcon } from 'lucide-react';
import './SlideDecks.css';

const BASE = '/slides/progress-2026-09-17';
const SLIDES = [
  ['Title', 'Performance Analysis in Wi-SUN Network — Progress Update'],
  ['Hardware progress', 'PCB schematic status in EasyEDA; routing and integration risks.'],
  ['Circuit diagrams & components', 'BRD4401C MCU, HLK-5M05 power supply, battery switch, J-Link header, expansion header.'],
  ['Border router and node', 'xG28 Explorer Kit as RCP border router; xG28 radio board running Node Monitoring.'],
  ['Network setup & communication', 'CPCd + wsbrd on Linux, node configured with matching Wi-SUN parameters.'],
  ['Results & observations', 'RCP binding, border router start-up and node join verified.'],
  ['Photo / diagram', 'Setup photograph.'],
  ['Project status', 'Phases 1–3 completed; challenges encountered.'],
  ['Timeline (1)', 'Phase 1–3 summary.'],
  ['Next steps', 'PCB layout and Gerbers, build the node, deploy on campus, gather data, analyse.'],
  ['Thank you', 'Team Illuminati.'],
];
const pad = (n) => String(n).padStart(2, '0');

export default function SlideDecks() {
  const [i, setI] = useState(0);
  const boxRef = useRef(null);
  const go = useCallback((d) => setI((v) => Math.min(SLIDES.length - 1, Math.max(0, v + d))), []);
  useEffect(() => {
    const k = (e) => {
      if (!boxRef.current?.matches(':hover, :focus-within') && document.fullscreenElement !== boxRef.current) return;
      if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [go]);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : boxRef.current?.requestFullscreen?.());

  return (
    <div className="sd panel" ref={boxRef} tabIndex={-1}>
      <div className="panel-header">
        <div className="panel-title"><DeckIcon size={16} color="#8b5cf6" /><span>Presentation 3: Progress Update (17-09-2026)</span></div>
        <div className="sd-actions">
          <a className="sd-btn" href="/slides/Progress%20Update%2017-09-2026.pdf" download><Download size={14} /> Download PDF</a>
          <button className="sd-btn" onClick={full}><Expand size={14} /> Full screen</button>
        </div>
      </div>
      <div className="sd-body">
        <div className="sd-stage">
          <button className="sd-nav l" onClick={() => go(-1)} disabled={i === 0} aria-label="Previous slide"><ChevronLeft size={22} /></button>
          <img key={i} src={`${BASE}/slide-${pad(i + 1)}.png`} alt={`Slide ${i + 1}: ${SLIDES[i][0]}`} className="sd-img" />
          <button className="sd-nav r" onClick={() => go(1)} disabled={i === SLIDES.length - 1} aria-label="Next slide"><ChevronRight size={22} /></button>
        </div>
        <div className="sd-cap"><b>{i + 1} / {SLIDES.length} · {SLIDES[i][0]}</b><span>{SLIDES[i][1]}</span></div>
        <div className="sd-thumbs">
          {SLIDES.map(([t], k) => (
            <button key={t + k} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Go to slide ${k + 1}: ${t}`}>
              <img src={`${BASE}/slide-${pad(k + 1)}.png`} alt="" loading="lazy" /><span>{k + 1}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
