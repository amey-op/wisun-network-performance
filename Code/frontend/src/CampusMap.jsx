import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Crosshair, Layers, LocateFixed, MapPin, Pencil, Plus, Ruler, Satellite, Compass, Trash2, X, Check, Info as InfoIco } from 'lucide-react';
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
    <div style="color:#64748b;font-size:11.5px;margin-bottom:6px">${n.type === 'border_router' ? 'Border router' : 'Node'}${n.zone ? ' · ' + n.zone : ''}</div>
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
          {freeDevices.length > 0 && (
            <div className="cm-card">
              <div className="cm-card-title"><LocateFixed size={14} /> Live devices not on the map</div>
              {freeDevices.map((n) => (
                <div className="cm-item" key={n.id}>
                  <span className={`cm-dot ${n.status}`} />
                  <div><b>{n.name}</b><small>{n.type === 'border_router' ? 'Border router' : 'Node'} · {n.status}</small></div>
                  <button className="cm-mini primary" onClick={() => { setMode({ preset: n }); }}>Place on map</button>
                </div>
              ))}
            </div>
          )}

          <div className="cm-card">
            <div className="cm-card-title"><MapPin size={14} /> On the map <span>{placedNodes.length}</span></div>
            {!placedNodes.length && <p className="cm-muted">Nothing placed yet.</p>}
            {placedNodes.map((n) => (
              <div className="cm-item col" key={n.id}>
                <div className="cm-row">
                  <span className={`cm-dot ${n.type === 'border_router' ? 'br' : n.status}`} />
                  <div className="grow"><b>{n.name}</b><small>{n.type === 'border_router' ? 'Border router' : 'Node'} · {n.status}{n.zone ? ` · ${n.zone}` : ''}</small></div>
                  <button className="cm-icon" title="Show on map" onClick={() => locate(n)}><LocateFixed size={14} /></button>
                  <button className="cm-icon" title="Edit name / details" onClick={() => setForm({ id: n.id, lat: n.lat, lng: n.lng, name: n.name, type: n.type, device_ip: n.device_ip || '', zone: n.zone || '' })}><Pencil size={14} /></button>
                  {confirmDel === n.id
                    ? <button className="cm-mini danger" onClick={() => del(n)}>Confirm delete</button>
                    : <button className="cm-icon danger" title="Delete" onClick={() => setConfirmDel(n.id)}><Trash2 size={14} /></button>}
                </div>
                {confirmDel === n.id && <p className="cm-warn">{n.live ? 'This only removes the pin. The device stays on the Wi-SUN network and reappears under “not on the map”.' : 'This deletes the planned node.'} <button onClick={() => setConfirmDel(null)}>Keep</button></p>}
                <div className="cm-meta">
                  <span><Ruler size={12} /> {n.type === 'border_router' ? 'Gateway' : n.distance_m != null ? `${n.distance_m} m to border router` : brPlaced ? '—' : 'place the border router for distance'}</span>
                  {n.live && n.type !== 'border_router' && <span>{f(n.tx_power_dbm, ' dBm')} · {f(n.rsl_dbm, ' dBm')}</span>}
                </div>
                {n.live && n.type !== 'border_router' && n.distance_m != null && n.distance_m > 0 && n.config_distance_m !== n.distance_m && (
                  <button className="cm-mini" onClick={() => useForAi(n)} title="Tell the AI this node's distance to the border router">Use {n.distance_m} m as AI distance <Info term="distance" size={11} /></button>
                )}
                {n.live && n.type !== 'border_router' && n.config_distance_m === n.distance_m && n.distance_m > 0 && <small className="cm-ok"><Check size={11} /> AI is using this distance</small>}
              </div>
            ))}
          </div>
          <p className="cm-tip"><InfoIco size={13} /> Drag a pin to move it — the new position is saved automatically.</p>
        </aside>
      </div>

      {form && (
        <div className="cm-modal-bg" onClick={() => setForm(null)}>
          <div className="cm-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h4>{form.id ? 'Edit node' : 'Add node to map'}</h4>
            <p className="cm-muted">{form.lat.toFixed(6)}, {form.lng.toFixed(6)}</p>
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
            <thead><tr><th>Name</th><th>Type</th><th>Status</th><th>Tx power</th><th>Signal</th><th>Delivery</th><th>Tries/pkt</th><th>Hops</th><th>Distance</th></tr></thead>
            <tbody>
              {nodes.map((n) => (
                <tr key={n.id}>
                  <td><b>{n.name}</b>{!n.placed && <small> · not on map</small>}</td>
                  <td>{n.type === 'border_router' ? 'Border router' : 'Node'}</td>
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
