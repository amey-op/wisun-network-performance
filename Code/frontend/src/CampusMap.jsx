import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Copy, Cpu, Router, Crosshair, Layers, LocateFixed, MapPin, Pencil, Plus, Ruler, Satellite, Compass, Trash2, X, Check, Info as InfoIco } from 'lucide-react';
import { darkMapStyle, lightMapStyle } from './mapStyles';
import { Info } from './Info';
import './CampusMap.css';

const API = 'http://127.0.0.1:8000/api';
const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const gradeColor = (n) => (n.type === 'border_router' ? '#2563eb' : n.status === 'planned' ? '#94a3b8' : n.status === 'offline' ? '#f43f5e' : n.link_grade === 'A' ? '#10b981' : n.link_grade === 'B' ? '#f59e0b' : '#f43f5e');

function loadMaps() {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) return resolve(window.google.maps);
    let s = document.getElementById('google-maps-api-script');
    if (s) { s.addEventListener('load', () => resolve(window.google.maps)); return undefined; }
    s = document.createElement('script');
    s.id = 'google-maps-api-script'; s.async = true;
    s.src = `https://maps.googleapis.com/maps/api/js?key=${KEY}&libraries=places`;
    s.onload = () => resolve(window.google.maps); s.onerror = reject;
    document.head.appendChild(s);
    return undefined;
  });
}
const f = (v, u = '') => (v == null ? '—' : `${v}${u}`);

function popupHtml(n) {
  const st = n.status === 'online' ? '#059669' : n.status === 'planned' ? '#64748b' : '#dc2626';
  return `<div style="font-family:'Plus Jakarta Sans',sans-serif;padding:4px 6px;min-width:210px;color:#0f172a;font-size:12.5px;line-height:1.5">
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><b style="font-size:14px">${n.name}</b>
    <span style="color:${st};font-weight:700;font-size:11px;text-transform:uppercase">${n.status}</span></div>
    <div style="color:#64748b;font-size:11.5px">${n.type === 'border_router' ? 'Border router' : 'Node'}${n.zone ? ' · ' + n.zone : ''}</div>
    <div style="font-family:monospace;font-size:11px;color:#334155;margin:2px 0 6px;word-break:break-all">${n.device_ip || 'no live device linked'}</div>
    ${n.live ? `<div style="background:#f1f5f9;border-radius:8px;padding:6px 8px;display:grid;grid-template-columns:1fr 1fr;gap:2px 12px">
      <span>Tx power</span><b>${f(n.tx_power_dbm, ' dBm')}</b><span>Signal</span><b>${f(n.rsl_dbm, ' dBm')}</b>
      <span>Delivery</span><b>${f(n.pdr_percent, '%')}</b><span>Tries/pkt</span><b>${f(n.etx)}</b>
      <span>Hops</span><b>${f(n.hop_count)}</b><span>Response</span><b>${n.rtt_ms != null ? Math.round(n.rtt_ms) + ' ms' : '—'}</b></div>`
      : '<div style="color:#64748b">Planned position — no live device linked.</div>'}
    <div style="margin-top:6px;color:#475569">Distance to border router: <b>${n.distance_m != null ? n.distance_m + ' m' : '—'}</b></div></div>`;
}

export default function CampusMap({ theme }) {
  const [data, setData] = useState({ center: [17.445568, 78.349861], nodes: [] });
  const [mapType, setMapType] = useState('hybrid');
  const [links, setLinks] = useState(true);
  const [mode, setMode] = useState(null);          // null | { preset?: liveDevice }
  const [form, setForm] = useState(null);          // { lat, lng, id?, name, type, device_ip, zone }
  const [confirmDel, setConfirmDel] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [toast, setToast] = useState('');
  const divRef = useRef(null), mapRef = useRef(null), markers = useRef({}), lines = useRef({}), info = useRef(null);
  const dataRef = useRef(data), modeRef = useRef(mode), dragging = useRef(null), fitted = useRef(false), linksRef = useRef(links);
  dataRef.current = data; modeRef.current = mode; linksRef.current = links;

  const flash = (t) => { setToast(t); setTimeout(() => setToast(''), 3500); };
  const load = useCallback(async () => { try { setData((await axios.get(`${API}/map-nodes`)).data); } catch { /* keep last */ } }, []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  /* ---- create the map ONCE ---- */
  useEffect(() => {
    let dead = false;
    loadMaps().then((maps) => {
      if (dead || !divRef.current) return;
      const map = new maps.Map(divRef.current, {
        center: { lat: dataRef.current.center[0], lng: dataRef.current.center[1] }, zoom: 18, mapTypeId: 'hybrid',
        streetViewControl: false, mapTypeControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'greedy',
      });
      mapRef.current = map; info.current = new maps.InfoWindow();
      map.addListener('click', (e) => {
        if (!modeRef.current) return;
        const p = modeRef.current.preset;
        setForm({ lat: e.latLng.lat(), lng: e.latLng.lng(), name: p?.name || '', type: p?.type || 'node', device_ip: p?.device_ip || '', zone: '', id: null });
        setMode(null);
      });
      setStatus('ready');
    }).catch(() => setStatus('error'));
    return () => { dead = true; };
  }, []);

  /* ---- reconcile markers / links with data (never re-creates the map) ---- */
  useEffect(() => {
    const map = mapRef.current; const maps = window.google?.maps;
    if (!map || !maps || status !== 'ready') return;
    const placed = data.nodes.filter((n) => n.placed && n.lat != null);
    const ids = new Set(placed.map((n) => n.id));
    Object.keys(markers.current).forEach((id) => { if (!ids.has(id)) { markers.current[id].setMap(null); delete markers.current[id]; lines.current[id]?.setMap(null); delete lines.current[id]; } });
    const br = placed.find((n) => n.type === 'border_router');
    placed.forEach((n) => {
      const pos = { lat: n.lat, lng: n.lng };
      const icon = { path: maps.SymbolPath.CIRCLE, fillColor: gradeColor(n), fillOpacity: n.status === 'planned' ? 0.55 : 1, strokeColor: '#fff', strokeWeight: 2, scale: n.type === 'border_router' ? 10 : 8 };
      let mk = markers.current[n.id];
      if (!mk) {
        mk = new maps.Marker({ position: pos, map, title: n.name, icon, draggable: true, label: { text: n.name, color: '#fff', fontSize: '11px', fontWeight: '700', className: 'cm-label' }, optimized: false });
        mk.addListener('click', () => { const cur = dataRef.current.nodes.find((x) => x.id === n.id); info.current.setContent(popupHtml(cur)); info.current.open(map, mk); });
        mk.addListener('dragstart', () => { dragging.current = n.id; info.current.close(); });
        mk.addListener('dragend', async (e) => {
          const p = { lat: e.latLng.lat(), lng: e.latLng.lng() };
          try { await axios.post(`${API}/map-nodes`, { id: n.id, ...p }); flash('Location saved'); } catch { flash('Could not save the new location'); }
          dragging.current = null; load();
        });
        markers.current[n.id] = mk;
      } else {
        mk.setIcon(icon); mk.setTitle(n.name); mk.setLabel({ text: n.name, color: '#fff', fontSize: '11px', fontWeight: '700', className: 'cm-label' });
        if (dragging.current !== n.id) mk.setPosition(pos);
      }
      // mesh link: node -> border router
      if (br && n.id !== br.id && linksRef.current) {
        const path = [{ lat: br.lat, lng: br.lng }, pos];
        const color = n.status === 'planned' ? '#94a3b8' : n.status === 'offline' ? '#f43f5e' : gradeColor(n);
        if (!lines.current[n.id]) lines.current[n.id] = new maps.Polyline({ map, path, geodesic: true, strokeColor: color, strokeOpacity: n.status === 'planned' ? 0.5 : 0.85, strokeWeight: 2.5 });
        else { lines.current[n.id].setPath(path); lines.current[n.id].setOptions({ strokeColor: color }); }
      } else if (lines.current[n.id]) { lines.current[n.id].setMap(null); delete lines.current[n.id]; }
    });
    if (!fitted.current && placed.length) {
      fitted.current = true;
      const b = new maps.LatLngBounds(); placed.forEach((n) => b.extend({ lat: n.lat, lng: n.lng }));
      map.fitBounds(b, 90); if (placed.length === 1) map.setZoom(19);
    }
  }, [data, status, links]);

  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    map.setMapTypeId(mapType);
    map.setOptions({ styles: mapType === 'roadmap' ? (theme === 'dark' ? darkMapStyle : lightMapStyle) : [] });
  }, [mapType, theme, status]);
  useEffect(() => { if (mapRef.current) mapRef.current.setOptions({ draggableCursor: mode ? 'crosshair' : null }); }, [mode]);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') { setMode(null); setForm(null); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const nodes = data.nodes;
  const unplaced = nodes.filter((n) => !n.placed);
  const placedNodes = nodes.filter((n) => n.placed);
  const brPlaced = placedNodes.some((n) => n.type === 'border_router');

  const locate = (n) => { const mk = markers.current[n.id]; if (!mk || !mapRef.current) return; mapRef.current.panTo(mk.getPosition()); mapRef.current.setZoom(19); new Promise((r) => setTimeout(r, 300)).then(() => { info.current.setContent(popupHtml(n)); info.current.open(mapRef.current, mk); }); };
  const fitAll = () => { const maps = window.google?.maps; if (!maps || !placedNodes.length) return; const b = new maps.LatLngBounds(); placedNodes.forEach((n) => b.extend({ lat: n.lat, lng: n.lng })); mapRef.current.fitBounds(b, 90); if (placedNodes.length === 1) mapRef.current.setZoom(19); };
  const save = async () => {
    try {
      await axios.post(`${API}/map-nodes`, { id: form.id || undefined, name: form.name.trim() || undefined, type: form.type, lat: form.lat, lng: form.lng, device_ip: form.device_ip || undefined, zone: form.zone });
      setForm(null); flash(form.id ? 'Node updated' : 'Node added'); fitted.current = false; load();
    } catch (e) { flash(e.response?.data?.detail || 'Could not save'); }
  };
  const del = async (n) => {
    try { await axios.delete(`${API}/map-nodes/${encodeURIComponent(n.id)}`); setConfirmDel(null); flash(n.live ? 'Removed from map (the device is still on the network)' : 'Node deleted'); load(); } catch { flash('Could not delete'); }
  };
  const useForAi = async (n) => {
    try { await axios.post(`${API}/node-config`, { ip: n.device_ip, distance_m: n.distance_m }); flash(`AI distance set to ${n.distance_m} m`); load(); } catch { flash('Could not update AI distance'); }
  };
  const freeDevices = unplaced;

  return (
    <div className="cm">
      <div className="cm-toolbar">
        <div className="cm-seg">
          <button className={mapType === 'hybrid' ? 'on' : ''} onClick={() => setMapType('hybrid')}><Satellite size={13} /> Satellite</button>
          <button className={mapType === 'roadmap' ? 'on' : ''} onClick={() => setMapType('roadmap')}><Compass size={13} /> Map</button>
        </div>
        <div className="cm-tools">
          <button className={`cm-btn ${links ? 'on' : ''}`} onClick={() => setLinks(!links)}><Layers size={14} /> Links {links ? 'on' : 'off'}</button>
          <button className="cm-btn" onClick={fitAll} disabled={!placedNodes.length}><Crosshair size={14} /> Fit all</button>
          <button className="cm-btn primary" onClick={() => setMode(mode ? null : {})}>{mode ? <><X size={14} /> Cancel</> : <><Plus size={14} /> Add node</>}</button>
        </div>
      </div>

      <div className="cm-grid">
        <div className="cm-mapwrap">
          <div ref={divRef} className="cm-map" />
          {status === 'loading' && <div className="cm-overlay">Loading map…</div>}
          {status === 'error' && <div className="cm-overlay bad">Google Maps could not load. Check your internet connection and API key.</div>}
          {mode && <div className="cm-hint"><MapPin size={15} /> {mode.preset ? `Click the map to place “${mode.preset.name}”` : 'Click the map where the new node is'} <span>Esc to cancel</span></div>}
          {status === 'ready' && !placedNodes.length && !mode && (
            <div className="cm-empty">
              <h4>Place your devices on the map</h4>
              <p>{unplaced.length ? `${unplaced.length} live device${unplaced.length > 1 ? 's' : ''} found on the network but not placed yet.` : 'No devices placed yet.'} Use <b>Place on map</b> in the list, or <b>Add node</b> to drop a planned node.</p>
            </div>
          )}
          {toast && <div className="cm-toast"><Check size={14} /> {toast}</div>}
        </div>

        <aside className="cm-side">
          {[['border_router', 'Border router'], ['node', 'Nodes']].map(([type, title]) => {
            const group = nodes.filter((n) => n.type === type);
            return (
              <div className="cm-card" key={type}>
                <div className="cm-card-title">{type === 'border_router' ? <Router size={14} /> : <Cpu size={14} />} {title} <span>{group.length}</span></div>
                {!group.length && <p className="cm-muted">{type === 'border_router' ? 'No border router detected.' : 'No nodes yet. Nodes appear here when they join the network.'}</p>}
                {group.map((n) => (
                  <div className="cm-item col" key={n.id}>
                    <div className="cm-row">
                      <span className={`cm-dot ${type === 'border_router' ? 'br' : n.status}`} />
                      <div className="grow"><b>{n.name}</b><small>{n.status}{n.zone ? ` · ${n.zone}` : ''}{n.placed ? '' : ' · not on map'}</small></div>
                      {n.placed && <button className="cm-icon" title="Show on map" onClick={() => locate(n)}><LocateFixed size={14} /></button>}
                      {n.placed && <button className="cm-icon" title="Edit" onClick={() => setForm({ id: n.id, lat: n.lat, lng: n.lng, name: n.name, type: n.type, device_ip: n.device_ip || '', zone: n.zone || '' })}><Pencil size={14} /></button>}
                      {n.placed && (confirmDel === n.id
                        ? <button className="cm-mini danger" onClick={() => del(n)}>Confirm</button>
                        : <button className="cm-icon danger" title="Remove from map" onClick={() => setConfirmDel(n.id)}><Trash2 size={14} /></button>)}
                    </div>
                    {n.device_ip ? (
                      <button className="cm-ip" title="Copy address" onClick={() => { navigator.clipboard?.writeText(n.device_ip); flash('Address copied'); }}>
                        <span>IPv6</span><code>{n.device_ip}</code><Copy size={12} />
                      </button>
                    ) : <div className="cm-ip none"><span>IPv6</span><code>no live device linked (planned)</code></div>}
                    {n.type === 'node' && n.live && <div className="cm-meta"><span>{n.hop_count} hop{n.hop_count === 1 ? '' : 's'} · via {n.parent_ip ? `…${n.parent_ip.slice(-9)}` : '—'}</span><span>{f(n.tx_power_dbm, ' dBm')} · {f(n.rsl_dbm, ' dBm')}</span></div>}
                    {!n.placed && <button className="cm-mini primary" onClick={() => setMode({ preset: n })}><MapPin size={12} /> Place on map</button>}
                    {confirmDel === n.id && <p className="cm-warn">{n.live ? 'Removes only the pin; the device stays on the network and returns to “not on map”.' : 'Deletes this planned node.'} <button onClick={() => setConfirmDel(null)}>Keep</button></p>}
                    {n.placed && <div className="cm-meta"><span><Ruler size={12} /> {type === 'border_router' ? 'Gateway' : n.distance_m != null ? `${n.distance_m} m to border router` : brPlaced ? '—' : 'place the border router for distance'}</span></div>}
                    {n.live && type === 'node' && n.distance_m != null && n.distance_m > 0 && n.config_distance_m !== n.distance_m && (
                      <button className="cm-mini" onClick={() => useForAi(n)} title="Tell the AI this node's distance to the border router">Use {n.distance_m} m as AI distance <Info term="distance" size={11} /></button>
                    )}
                    {n.live && type === 'node' && n.config_distance_m === n.distance_m && n.distance_m > 0 && <small className="cm-ok"><Check size={11} /> AI is using this distance</small>}
                  </div>
                ))}
              </div>
            );
          })}
          <p className="cm-tip"><InfoIco size={13} /> Drag a pin to move it — it saves automatically.</p>
        </aside>
      </div>

      {form && (
        <div className="cm-modal-bg" onClick={() => setForm(null)}>
          <div className="cm-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h4>{form.id ? 'Edit node' : 'Add node to map'}</h4>
            <p className="cm-muted">{form.lat.toFixed(6)}, {form.lng.toFixed(6)}</p>
            {form.device_ip && <p className="cm-muted" style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{form.type === 'border_router' ? 'Border router' : 'Node'} · {form.device_ip}</p>}
            <label>Name<input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Library rooftop" /></label>
            <label>Type
              <div className="cm-seg full"><button className={form.type === 'node' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'node' })}>Node</button><button className={form.type === 'border_router' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'border_router' })}>Border router</button></div>
            </label>
            <label>Linked live device
              <select value={form.device_ip} onChange={(e) => setForm({ ...form, device_ip: e.target.value })}>
                <option value="">None — planned node</option>
                {nodes.filter((n) => n.device_ip && (!n.placed || n.device_ip === form.device_ip)).map((n) => <option key={n.device_ip} value={n.device_ip}>{n.name} · {n.device_ip.slice(-9)}</option>)}
              </select>
            </label>
            <label>Zone / notes (optional)<input value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} placeholder="e.g. Rooftop, clear view" /></label>
            <div className="cm-modal-actions"><button className="cm-btn" onClick={() => setForm(null)}>Cancel</button><button className="cm-btn primary" onClick={save}>{form.id ? 'Save' : 'Add to map'}</button></div>
          </div>
        </div>
      )}

      <div className="cm-card" style={{ marginTop: '1.1rem' }}>
        <div className="cm-card-title">Station ledger <span>{nodes.length}</span></div>
        <div className="cm-table">
          <table>
            <thead><tr><th>Name</th><th>Type</th><th>IPv6 address</th><th>Status</th><th>Tx power</th><th>Signal</th><th>Delivery</th><th>Tries/pkt</th><th>Hops</th><th>Distance</th></tr></thead>
            <tbody>
              {nodes.map((n) => (
                <tr key={n.id}>
                  <td><b>{n.name}</b>{!n.placed && <small> · not on map</small>}</td>
                  <td>{n.type === 'border_router' ? 'Border router' : 'Node'}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '.72rem' }}>{n.device_ip || '—'}</td>
                  <td><span className={`cm-pill ${n.status}`}>{n.status}</span></td>
                  <td>{f(n.tx_power_dbm, ' dBm')}</td><td>{f(n.rsl_dbm, ' dBm')}</td><td>{f(n.pdr_percent, '%')}</td><td>{f(n.etx)}</td><td>{f(n.hop_count)}</td>
                  <td>{n.distance_m != null ? `${n.distance_m} m` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
