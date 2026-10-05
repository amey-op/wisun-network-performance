import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Expand, Presentation as DeckIcon } from 'lucide-react';
import DECKS from './slides.json';
import './SlideDecks.css';

const pad = (n) => String(n).padStart(2, '0');
const src = (deck, i) => `/slides/${deck.dir}/slide-${pad(i + 1)}.png`;

export default function SlideDecks() {
  const [d, setD] = useState(DECKS.length - 1);   // newest deck first
  const [i, setI] = useState(0);
  const boxRef = useRef(null);
  const deck = DECKS[d];
  const n = deck.slides.length;
  const go = useCallback((step) => setI((v) => Math.min(n - 1, Math.max(0, v + step))), [n]);
  const pick = (k) => { setD(k); setI(0); };

  useEffect(() => {
    const key = (e) => {
      if (!boxRef.current?.matches(':hover, :focus-within') && document.fullscreenElement !== boxRef.current) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go]);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : boxRef.current?.requestFullscreen?.());

  return (
    <div className="sd panel" ref={boxRef} tabIndex={-1}>
      <div className="panel-header">
        <div className="panel-title"><DeckIcon size={16} color="#8b5cf6" /><span>Project presentations</span></div>
        <div className="sd-actions">
          <a className="sd-btn" href={`/slides/${encodeURIComponent(deck.pdf)}`} download><Download size={14} /> Download PDF</a>
          <button className="sd-btn" onClick={full}><Expand size={14} /> Full screen</button>
        </div>
      </div>

      <div className="sd-decks" role="tablist" aria-label="Presentations">
        {DECKS.map((x, k) => (
          <button key={x.dir} role="tab" aria-selected={k === d} className={k === d ? 'on' : ''} onClick={() => pick(k)}>
            <b>Presentation {k + 1}</b><span>{x.title} · {x.date}</span>
          </button>
        ))}
      </div>

      <div className="sd-body">
        <div className="sd-stage">
          <button className="sd-nav l" onClick={() => go(-1)} disabled={i === 0} aria-label="Previous slide"><ChevronLeft size={22} /></button>
          <img key={`${deck.dir}-${i}`} src={src(deck, i)} alt={`Slide ${i + 1}: ${deck.slides[i]}`} className="sd-img" />
          <button className="sd-nav r" onClick={() => go(1)} disabled={i === n - 1} aria-label="Next slide"><ChevronRight size={22} /></button>
        </div>
        <div className="sd-cap"><b>{i + 1} / {n} · {deck.slides[i]}</b></div>
        <div className="sd-thumbs">
          {deck.slides.map((t, k) => (
            <button key={`${deck.dir}-${k}`} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Go to slide ${k + 1}: ${t}`}>
              <img src={src(deck, k)} alt="" loading="lazy" /><span>{k + 1}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
