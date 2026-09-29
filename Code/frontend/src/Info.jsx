import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BookOpen, HelpCircle, Info as InfoIcon, X } from 'lucide-react';
import { GLOSSARY } from './glossary';
import './Guide.css';

const Ctx = createContext({ open: () => {}, guide: () => {} });
export const useInfo = () => useContext(Ctx);

/** (i) button: click to see a plain-language explanation of `term`. */
export function Info({ term, size = 13, label }) {
  const { open } = useInfo();
  const t = GLOSSARY[term];
  if (!t) return null;
  return (
    <button type="button" className="gd-info" aria-label={label || `What is ${t.name}?`} title={`What is ${t.name}?`}
      onClick={(e) => { e.stopPropagation(); open(term); }}>
      <InfoIcon size={size} />
    </button>
  );
}

function Modal({ term, onClose, onOpen, onGuide }) {
  const t = GLOSSARY[term];
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  if (!t) return null;
  return (
    <div className="gd-modal-bg" onClick={onClose}>
      <div className="gd-modal" role="dialog" aria-modal="true" aria-label={t.name} onClick={(e) => e.stopPropagation()}>
        <button className="gd-x" onClick={onClose} aria-label="Close"><X size={16} /></button>
        <div className="gd-kicker"><HelpCircle size={13} /> In plain words</div>
        <h3>{t.name}</h3>
        <p className="gd-lead">{t.short}</p>
        <p>{t.plain}</p>
        {t.normal && <div className="gd-callout good"><b>What’s normal</b>{t.normal}</div>}
        {t.why && <div className="gd-callout"><b>Why it matters here</b>{t.why}</div>}
        {t.related?.length > 0 && (
          <div className="gd-related"><span>Related</span>
            {t.related.filter((r) => GLOSSARY[r]).map((r) => <button key={r} onClick={() => onOpen(r)}>{GLOSSARY[r].name.replace(/ \(.*\)/, '')}</button>)}
          </div>
        )}
        <button className="gd-link" onClick={() => onGuide(term)}><BookOpen size={14} /> See it in the Guide</button>
      </div>
    </div>
  );
}

export function InfoProvider({ children, onGuide }) {
  const [term, setTerm] = useState(null);
  const open = useCallback((t) => setTerm(t), []);
  const guide = useCallback((t) => { setTerm(null); onGuide(t); }, [onGuide]);
  return (
    <Ctx.Provider value={{ open, guide }}>
      {children}
      {term && <Modal term={term} onClose={() => setTerm(null)} onOpen={setTerm} onGuide={guide} />}
    </Ctx.Provider>
  );
}
