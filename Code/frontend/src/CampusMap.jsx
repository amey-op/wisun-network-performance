import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Copy, Cpu, Router, Crosshair, Layers, LocateFixed, MapPin, Pencil, Plus, Ruler, Satellite, Compass, Trash2, X, Check, Flag, Play, Square, Info as InfoIco } from 'lucide-react';
import { darkMapStyle, lightMapStyle } from './mapStyles';
import { Info } from './Info';
import './CampusMap.css';

const API = import.meta.env.VITE_API_BASE || '/api';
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
const TEST_COLOR = '#f97316';
const distM = (a, b) => {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const fmtM = (d) => (d == null ? '—' : d < 100 ? `${d.toFixed(1)} m` : `${Math.round(d)} m`);
/* Test route: border router -> T1 -> T2 ... in order, with the distance of every hop of the route. */
function routeStats(nodes) {
  const br = nodes.find((n) => n.type === 'border_router' && n.placed && n.lat != null);
  const pts = nodes.filter((n) => n.test && n.lat != null).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const stats = {}; let prev = br;
  pts.forEach((p) => { stats[p.id] = { fromPrev: prev ? distM(prev, p) : null, prevName: prev ? prev.name : null }; prev = p; });
  return { br, pts, stats };
}

function popupHtml(n, rs) {
  if (n.test) {
    const s = rs?.stats[n.id] || {};
    return `<div style="font-family:'Plus Jakarta Sans',sans-serif;padding:4px 6px;min-width:200px;color:#0f172a;font-size:12.5px;line-height:1.6">
      <b style="font-size:14px">${n.name}</b> <span style="color:${TEST_COLOR};font-weight:700;font-size:11px">TEST POINT · ${n.point_env || 'LOS'}</span>
      <div>From border router: <b>${n.distance_m != null ? n.distance_m + ' m' : '—'}</b></div>
      <div>From ${s.prevName || 'previous'}: <b>${fmtM(s.fromPrev)}</b></div>${n.zone ? `<div style="color:#64748b">${n.zone}</div>` : ''}</div>`;
  }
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
  const [measure, setMeasure] = useState(null);    // null | { a, b }  (two clicked points)
  const [session, setSession] = useState({});      // { node_ip, active, last_export } from the backend
  const [busy, setBusy] = useState(false);
  const divRef = useRef(null), mapRef = useRef(null), markers = useRef({}), lines = useRef({}), info = useRef(null);
  const dataRef = useRef(data), modeRef = useRef(mode), dragging = useRef(null), fitted = useRef(false), linksRef = useRef(links);
  const measureRef = useRef(measure), route = useRef({ sig: '', objs: [] }), measureObjs = useRef([]);
  dataRef.current = data; modeRef.current = mode; linksRef.current = links; measureRef.current = measure;

  const flash = (t) => { setToast(t); setTimeout(() => setToast(''), 3500); };
  const load = useCallback(async () => {
    try { setData((await axios.get(`${API}/map-nodes`)).data); } catch { /* keep last */ }
    try { setSession((await axios.get(`${API}/test-session`)).data); } catch { /* keep last */ }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  /* ---- create the map ONCE ---- */
  useEffect(() => {
    let dead = false;
    window.gm_authFailure = () => { if (!dead) setStatus('error'); };   // Google: bad key or quota used up
    loadMaps().then((maps) => {
      if (dead || !divRef.current) return;
      try {
      const map = new maps.Map(divRef.current, {
        center: { lat: dataRef.current.center[0], lng: dataRef.current.center[1] }, zoom: 18, mapTypeId: 'hybrid',
        streetViewControl: false, mapTypeControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'greedy',
      });
      mapRef.current = map; info.current = new maps.InfoWindow();
      map.addListener('click', (e) => {
        const ll = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        if (measureRef.current) { setMeasure((m) => (!m ? m : !m.a || m.b ? { a: ll, b: null } : { a: m.a, b: ll })); return; }
        if (!modeRef.current) return;
        const p = modeRef.current.preset;
        if (modeRef.current.test) {
          const seqs = dataRef.current.nodes.filter((n) => n.test).map((n) => n.seq || 0);
          const seq = (seqs.length ? Math.max(...seqs) : 0) + 1;
          setForm({ ...ll, name: `T${seq}`, type: 'node', device_ip: '', zone: '', id: null, test: true, seq, environment: 'LOS' });
        } else {
          setForm({ ...ll, name: p?.name || '', type: p?.type || 'node', device_ip: p?.device_ip || '', zone: '', id: null });
        }
        setMode(null);
      });
      setStatus('ready');
      } catch (e) { console.warn('map could not start:', e); setStatus('error'); }
    }).catch(() => setStatus('error'));
    return () => { dead = true; };
  }, []);

  /* ---- reconcile markers / links with data (never re-creates the map) ---- */
  useEffect(() => {
    const map = mapRef.current; const maps = window.google?.maps;
    if (!map || !maps || status !== 'ready') return;
    try {
    const placed = data.nodes.filter((n) => n.placed && n.lat != null);
    const ids = new Set(placed.map((n) => n.id));
    Object.keys(markers.current).forEach((id) => { if (!ids.has(id)) { markers.current[id].setMap(null); delete markers.current[id]; lines.current[id]?.setMap(null); delete lines.current[id]; } });
    const br = placed.find((n) => n.type === 'border_router');
    placed.forEach((n) => {
      const pos = { lat: n.lat, lng: n.lng };
      const icon = n.test
        ? { path: maps.SymbolPath.CIRCLE, fillColor: TEST_COLOR, fillOpacity: 0.95, strokeColor: '#fff', strokeWeight: 2, scale: 9 }
        : { path: maps.SymbolPath.CIRCLE, fillColor: gradeColor(n), fillOpacity: n.status === 'planned' ? 0.55 : 1, strokeColor: '#fff', strokeWeight: 2, scale: n.type === 'border_router' ? 10 : 8 };
      let mk = markers.current[n.id];
      if (!mk) {
        mk = new maps.Marker({ position: pos, map, title: n.name, icon, draggable: true, label: { text: n.name, color: '#fff', fontSize: '11px', fontWeight: '700', className: 'cm-label' }, optimized: false });
        mk.addListener('click', () => { const cur = dataRef.current.nodes.find((x) => x.id === n.id); info.current.setContent(popupHtml(cur, routeStats(dataRef.current.nodes))); info.current.open(map, mk); });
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
      if (br && n.id !== br.id && !n.test && linksRef.current) {
        const path = [{ lat: br.lat, lng: br.lng }, pos];
        const color = n.status === 'planned' ? '#94a3b8' : n.status === 'offline' ? '#f43f5e' : gradeColor(n);
        if (!lines.current[n.id]) lines.current[n.id] = new maps.Polyline({ map, path, geodesic: true, strokeColor: color, strokeOpacity: n.status === 'planned' ? 0.5 : 0.85, strokeWeight: 2.5 });
        else { lines.current[n.id].setPath(path); lines.current[n.id].setOptions({ strokeColor: color }); }
      } else if (lines.current[n.id]) { lines.current[n.id].setMap(null); delete lines.current[n.id]; }
    });
    // test route: dashed orange line BR -> T1 -> T2 ..., with the length of each leg written on it
    const rs = routeStats(data.nodes);
    const chain = [...(rs.br ? [rs.br] : []), ...rs.pts];
    const sig = chain.map((n) => `${n.id}:${n.lat.toFixed(7)},${n.lng.toFixed(7)}`).join('|');
    if (sig !== route.current.sig && !dragging.current) {
      route.current.objs.forEach((o) => o.setMap(null));
      route.current = { sig, objs: [] };
      if (chain.length > 1) {
        route.current.objs.push(new maps.Polyline({ map, path: chain.map((n) => ({ lat: n.lat, lng: n.lng })), geodesic: true, strokeOpacity: 0,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: TEST_COLOR, scale: 3 }, offset: '0', repeat: '12px' }] }));
        for (let i = 1; i < chain.length; i += 1) {
          const a = chain[i - 1], b = chain[i];
          route.current.objs.push(new maps.Marker({ map, position: { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }, clickable: false, optimized: false,
            icon: { path: maps.SymbolPath.CIRCLE, scale: 0 }, label: { text: fmtM(distM(a, b)), color: '#fff', fontSize: '11px', fontWeight: '800', className: 'cm-seglabel' } }));
        }
      }
    }
    if (!fitted.current && placed.length) {
      fitted.current = true;
      const b = new maps.LatLngBounds(); placed.forEach((n) => b.extend({ lat: n.lat, lng: n.lng }));
      map.fitBounds(b, 90); if (placed.length === 1) map.setZoom(19);
    }
    } catch (e) { console.warn('map drawing failed, map disabled:', e); setStatus('error'); }
  }, [data, status, links]);

  useEffect(() => {
    const map = mapRef.current; if (!map || status !== 'ready') return;
    try {
      map.setMapTypeId(mapType);
      map.setOptions({ styles: mapType === 'roadmap' ? (theme === 'dark' ? darkMapStyle : lightMapStyle) : [] });
    } catch (e) { console.warn('map style failed:', e); }
  }, [mapType, theme, status]);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') { setMode(null); setForm(null); setMeasure(null); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  useEffect(() => { try { if (mapRef.current) mapRef.current.setOptions({ draggableCursor: mode || measure ? 'crosshair' : null }); } catch { /* map broken */ } }, [mode, measure]);
  /* measure tool: two dots and a line between them */
  useEffect(() => {
    const map = mapRef.current; const maps = window.google?.maps;
    try { measureObjs.current.forEach((o) => o.setMap(null)); } catch { /* map broken */ }
    measureObjs.current = [];
    if (!map || !maps || !measure?.a || status !== 'ready') return;
    try {
    const dot = (p) => new maps.Marker({ map, position: p, clickable: false, icon: { path: maps.SymbolPath.CIRCLE, scale: 5, fillColor: '#facc15', fillOpacity: 1, strokeColor: '#000', strokeWeight: 1.5 } });
    measureObjs.current.push(dot(measure.a));
    if (measure.b) {
      measureObjs.current.push(dot(measure.b));
      measureObjs.current.push(new maps.Polyline({ map, path: [measure.a, measure.b], geodesic: true, strokeColor: '#facc15', strokeWeight: 3, clickable: false }));
      measureObjs.current.push(new maps.Marker({ map, clickable: false, optimized: false, position: { lat: (measure.a.lat + measure.b.lat) / 2, lng: (measure.a.lng + measure.b.lng) / 2 },
        icon: { path: maps.SymbolPath.CIRCLE, scale: 0 }, label: { text: fmtM(distM(measure.a, measure.b)), color: '#facc15', fontSize: '13px', fontWeight: '800', className: 'cm-seglabel' } }));
    }
    } catch (e) { console.warn('measure drawing failed:', e); }
  }, [measure, status]);

  const nodes = data.nodes;
  const unplaced = nodes.filter((n) => !n.placed);
  const placedNodes = nodes.filter((n) => n.placed);
  const brPlaced = placedNodes.some((n) => n.type === 'border_router');

  const locate = (n) => { const mk = markers.current[n.id]; if (!mk || !mapRef.current) return; mapRef.current.panTo(mk.getPosition()); mapRef.current.setZoom(19); new Promise((r) => setTimeout(r, 300)).then(() => { info.current.setContent(popupHtml(n)); info.current.open(mapRef.current, mk); }); };
  const fitAll = () => { const maps = window.google?.maps; if (!maps || !placedNodes.length) return; const b = new maps.LatLngBounds(); placedNodes.forEach((n) => b.extend({ lat: n.lat, lng: n.lng })); mapRef.current.fitBounds(b, 90); if (placedNodes.length === 1) mapRef.current.setZoom(19); };
  const save = async () => {
    try {
      await axios.post(`${API}/map-nodes`, { id: form.id || undefined, name: form.name.trim() || undefined, type: form.type, lat: form.lat, lng: form.lng, device_ip: form.device_ip || undefined, zone: form.zone,
        ...(form.test ? { test: true, seq: form.seq, environment: form.environment } : {}) });
      setForm(null); flash(form.id ? 'Node updated' : 'Node added'); fitted.current = false; load();
    } catch (e) { flash(e.response?.data?.detail || 'Could not save'); }
  };
  const del = async (n) => {
    try { await axios.delete(`${API}/map-nodes/${encodeURIComponent(n.id)}`); setConfirmDel(null); flash(n.live ? 'Removed from map (the device is still on the network)' : 'Node deleted'); load(); } catch { flash('Could not delete'); }
  };
  const useForAi = async (n) => {
    try { await axios.post(`${API}/node-config`, { ip: n.device_ip, distance_m: n.distance_m }); flash(`AI distance set to ${n.distance_m} m`); load(); } catch { flash('Could not update AI distance'); }
  };
  const rs = routeStats(nodes);
  const liveNodes = nodes.filter((n) => n.live && n.type === 'node' && !n.test && n.device_ip);
  const testNode = liveNodes.find((n) => n.device_ip === session.node_ip);   // never guessed: you choose it
  const active = session.active;
  const pickTestNode = async (ip) => {
    if (active) {   // switching the node during a test: restart the test at the same point for the new node
      setBusy(true);
      try { await axios.post(`${API}/test-point/start`, { point_id: active.point_id, ip }); flash(`Restarted ${active.point} for …${ip.slice(-4)} (previous part exported)`); load(); }
      catch (e) { flash(e.response?.data?.detail || 'Could not switch the node'); }
      setBusy(false); return;
    }
    try { setSession((await axios.post(`${API}/test-node`, { ip })).data); } catch { flash('Could not save the node under test'); }
  };
  const exportMsg = (e) => `${e.point} exported (${Object.entries(e.per_tx_power || {}).map(([tx, st]) => `${tx} dBm: ${st.rows} rows`).join(', ') || 'no rows'})${typeof e.thingspeak_cleared === 'object' ? ', ThingSpeak cleared' : ''}`;
  const startTest = async (pt) => {
    if (!testNode) { flash('First choose the node under test'); return; }
    setBusy(true);
    try {
      const r = (await axios.post(`${API}/test-point/start`, { point_id: pt.id, ip: testNode.device_ip })).data;
      flash(`${r.exported_previous ? exportMsg(r.exported_previous) + ' · ' : ''}Testing ${testNode.name} at ${r.point}: ${r.distance_m} m, ${r.environment}`); load();
    } catch (e) { flash(e.response?.data?.detail || 'Could not start the test here'); }
    setBusy(false);
  };
  const finishTest = async () => {
    setBusy(true);
    try { const r = (await axios.post(`${API}/test-session/finish`)).data; flash(exportMsg(r)); load(); }
    catch (e) { flash(e.response?.data?.detail || 'Could not finish the test'); }
    setBusy(false);
  };
  const mins = (s) => `${Math.floor(s / 60)} min ${s % 60} s`;
  const editTest = (n) => setForm({ id: n.id, lat: n.lat, lng: n.lng, name: n.name, type: 'node', device_ip: '', zone: n.zone || '', test: true, seq: n.seq, environment: n.point_env || 'LOS' });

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
          <button className={`cm-btn ${measure ? 'on' : ''}`} onClick={() => { setMeasure(measure ? null : { a: null, b: null }); setMode(null); }}><Ruler size={14} /> {measure ? 'Stop measuring' : 'Measure'}</button>
          <button className="cm-btn" onClick={() => { setMode(mode?.test ? null : { test: true }); setMeasure(null); }}>{mode?.test ? <><X size={14} /> Cancel</> : <><Flag size={14} /> Add test point</>}</button>
          <button className="cm-btn primary" onClick={() => { setMode(mode && !mode.test ? null : {}); setMeasure(null); }}>{mode && !mode.test ? <><X size={14} /> Cancel</> : <><Plus size={14} /> Add node</>}</button>
        </div>
      </div>

      <div className="cm-grid">
        <div className="cm-mapwrap">
          <div ref={divRef} className="cm-map" />
          {status === 'loading' && <div className="cm-overlay">Loading map…</div>}
          {status === 'error' && <div className="cm-overlay bad">Google Maps could not load. Check your internet connection and API key.</div>}
          {mode && <div className="cm-hint"><MapPin size={15} /> {mode.test ? 'Click the map where the next test point is' : mode.preset ? `Click the map to place “${mode.preset.name}”` : 'Click the map where the new node is'} <span>Esc to cancel</span></div>}
          {measure && <div className="cm-hint"><Ruler size={15} /> {!measure.a ? 'Click the first point' : !measure.b ? 'Click the second point' : <>Distance: <b style={{ marginLeft: 4 }}>{fmtM(distM(measure.a, measure.b))}</b>  · click again to measure another</>} <span>Esc to stop</span></div>}
          {status === 'ready' && !placedNodes.length && !mode && (
            <div className="cm-empty">
              <h4>Place your devices on the map</h4>
              <p>{unplaced.length ? `${unplaced.length} live device${unplaced.length > 1 ? 's' : ''} found on the network but not placed yet.` : 'No devices placed yet.'} Use <b>Place on map</b> in the list, or <b>Add node</b> to drop a planned node.</p>
            </div>
          )}
          {toast && <div className="cm-toast"><Check size={14} /> {toast}</div>}
        </div>

        <aside className="cm-side">
          <div className="cm-card">
            <div className="cm-card-title"><Flag size={14} /> Test route <span>{rs.pts.length}</span></div>
            {!rs.br && <p className="cm-muted">Place the border router first; distances are measured from it.</p>}
            {!rs.pts.length ? <p className="cm-muted">Use <b>Add test point</b> to mark each spot you will test from (T1, T2, …).</p> : (
              <>
                <div className="cm-test-node">Node under test:{' '}
                  {liveNodes.length
                    ? <select value={testNode?.device_ip || ''} disabled={busy} className={testNode ? '' : 'cm-need'} onChange={(e) => e.target.value && pickTestNode(e.target.value)}>
                        {!testNode && <option value="">Choose the node under test…</option>}
                        {liveNodes.map((n) => <option key={n.device_ip} value={n.device_ip}>{n.name} · …{n.device_ip.slice(-4)} · {n.hop_count ?? '?'} hop{n.hop_count === 1 ? '' : 's'}</option>)}
                      </select>
                    : <b>none online</b>}
                  {liveNodes.length > 1 && <small>the other node only relays</small>}
                </div>
                {active ? (
                  <div className="cm-session">
                    <div><b>Testing at {active.point}</b> · {active.distance_m} m · {active.environment}</div>
                    <small>{mins(active.elapsed_s || 0)} · rows of …{active.ip.slice(-4)} that will be exported (Pi, every ~15 s):{' '}
                      {active.pi_rows_per_tx
                        ? (Object.entries(active.pi_rows_per_tx).map(([tx, n]) => <b key={tx} className={n >= 5 ? 'cm-ok' : ''}>{tx} dBm: {n}{n >= 5 ? ' ✓' : ''} </b>))
                        : <span className="cm-muted">Pi not reachable (VPN off?)</span>}
                      {active.pi_rows_per_tx && !Object.keys(active.pi_rows_per_tx).length && 'none yet'}</small>
                    <small className="cm-muted">Laptop copy via ThingSpeak (slower): {Object.entries(active.rows_per_tx || {}).map(([tx, n]) => `${tx} dBm: ${n}`).join(', ') || 'none yet'}</small>
                    <button className="cm-mini danger" disabled={busy} onClick={finishTest}><Square size={11} /> {busy ? 'Exporting…' : 'Finish & export'}</button>
                  </div>
                ) : session.last_export && (
                  <div className="cm-session done"><small>Last export: <b>{exportMsg(session.last_export)}</b></small><code>{session.last_export.folder.split('/backend/')[1] || session.last_export.folder}</code></div>
                )}
                {rs.pts.map((n, i) => {
                  const st = rs.stats[n.id] || {};
                  const here = active && active.point_id === n.id;
                  return (
                    <div className={`cm-item col cm-test ${here ? 'active' : ''}`} key={n.id}>
                      <div className="cm-row">
                        <span className="cm-test-no">{i + 1}</span>
                        <div className="grow"><b>{n.name}</b> <span className={`cm-pill ${n.point_env === 'NLOS' ? 'offline' : 'online'}`}>{n.point_env || 'LOS'}</span>{here && <span className="cm-pill active">testing here</span>}
                          <small>{n.distance_m != null ? `${n.distance_m} m from border router` : '—'} · {fmtM(st.fromPrev)} from {st.prevName || 'previous'}</small></div>
                        <button className="cm-icon" title="Show on map" onClick={() => locate(n)}><LocateFixed size={14} /></button>
                        <button className="cm-icon" title="Edit" onClick={() => editTest(n)}><Pencil size={14} /></button>
                        {confirmDel === n.id
                          ? <button className="cm-mini danger" onClick={() => del(n)}>Confirm</button>
                          : <button className="cm-icon danger" title="Delete test point" onClick={() => setConfirmDel(n.id)}><Trash2 size={14} /></button>}
                      </div>
                      {n.zone && <small className="cm-muted">{n.zone}</small>}
                      {!here && <button className="cm-mini primary" disabled={!testNode || busy} onClick={() => startTest(n)}><Play size={12} /> {active ? 'Finish, export & test here' : 'Start test here'}</button>}
                    </div>
                  );
                })}
                <p className="cm-tip">Start test here moves the node’s pin there and labels its data. Finish &amp; export saves that test into <code>backend/test_runs/</code>; starting the next point does this automatically.</p>
              </>
            )}
          </div>
          {[['border_router', 'Border router'], ['node', 'Nodes']].map(([type, title]) => {
            const group = nodes.filter((n) => n.type === type && !n.test);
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
            <h4>{form.test ? (form.id ? 'Edit test point' : 'Add test point') : form.id ? 'Edit node' : 'Add node to map'}</h4>
            <p className="cm-muted">{form.lat.toFixed(6)}, {form.lng.toFixed(6)}</p>
            {form.device_ip && <p className="cm-muted" style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{form.type === 'border_router' ? 'Border router' : 'Node'} · {form.device_ip}</p>}
            <label>Name<input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Library rooftop" /></label>
            {form.test ? (<>
              <label>Line of sight to the border router
                <div className="cm-seg full"><button className={form.environment === 'LOS' ? 'on' : ''} onClick={() => setForm({ ...form, environment: 'LOS' })}>LOS (clear view)</button><button className={form.environment === 'NLOS' ? 'on' : ''} onClick={() => setForm({ ...form, environment: 'NLOS' })}>NLOS (blocked)</button></div>
              </label>
              <label>Order on the route<input type="number" min="1" value={form.seq ?? ''} onChange={(e) => setForm({ ...form, seq: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            </>) : (<>
            <label>Type
              <div className="cm-seg full"><button className={form.type === 'node' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'node' })}>Node</button><button className={form.type === 'border_router' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'border_router' })}>Border router</button></div>
            </label>
            <label>Linked live device
              <select value={form.device_ip} onChange={(e) => setForm({ ...form, device_ip: e.target.value })}>
                <option value="">None — planned node</option>
                {nodes.filter((n) => n.device_ip && (!n.placed || n.device_ip === form.device_ip)).map((n) => <option key={n.device_ip} value={n.device_ip}>{n.name} · {n.device_ip.slice(-9)}</option>)}
              </select>
            </label>
            </>)}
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
                  <td>{n.test ? `Test point (${n.point_env || 'LOS'})` : n.type === 'border_router' ? 'Border router' : 'Node'}</td>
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
