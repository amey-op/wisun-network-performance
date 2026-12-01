import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import LivePanel from './LivePanel';
import { Info, InfoProvider } from './Info';
import OverviewPage from './OverviewPage';
import GuidePage from './GuidePage';
import Tour from './Tour';
import { txBus } from './txBus';
import CampusMap from './CampusMap';
import SlideDecks from './SlideDecks';
import FieldAnalysis from './FieldAnalysis';
import UploadControl from './UploadControl';
import { 
  Activity, 
  Radio, 
  MapPin, 
  Sliders, 
  Cpu, 
  Wifi, 
  ShieldCheck, 
  Layers, 
  Zap, 
  Compass, 
  HelpCircle, 
  ArrowUpRight,
  RefreshCw,
  Server,
  BarChart3,
  Database,
  Sun,
  Moon,
  Key,
  CheckCircle2,
  Satellite,
  Globe,
  Crosshair,
  Sparkles,
  BookOpen,
  FileText,
  Terminal,
  Award,
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  FlaskConical,
  UploadCloud
} from 'lucide-react';
import { 
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  BarChart, Bar, LineChart, Line, ScatterChart, Scatter, ZAxis 
} from 'recharts';

const API_BASE = import.meta.env.VITE_API_BASE || "/api";

export default function App() {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('app-theme') || 'dark';
  });
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'guide' | 'overview' | 'map' | 'tx-power-studio' | 'ai-optimizer' | 'presentation'
  const [tourOn, setTourOn] = useState(false);
  const [guideFocus, setGuideFocus] = useState(null);
  const go = (tab, focus) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
    if (focus === 'tx-control') setTimeout(() => document.querySelector('[data-tour="tx-control"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
  };
  const openGuide = (term) => { setGuideFocus({ term, n: Date.now() }); setActiveTab('guide'); if (term) setTimeout(() => document.getElementById(`term-${term}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250); };
  const closeTour = () => { setTourOn(false); try { localStorage.setItem('tour-seen', '1'); } catch { /* ignore */ } };
  const [stats, setStats] = useState(null);
  const [data, setData] = useState([]);
  const [livePackets, setLivePackets] = useState([]);
  const [campusNodes, setCampusNodes] = useState([]);
  const [txAnalytics, setTxAnalytics] = useState(null);

  // AI Optimizer State
  const [distance, setDistance] = useState(60);
  const [targetPDR, setTargetPDR] = useState(95.0);
  const [environment, setEnvironment] = useState('NLOS'); // 'LOS' | 'NLOS'
  const [prediction, setPrediction] = useState(null);
  const [loadingAi, setLoadingAi] = useState(false);


  // Sync theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app-theme', theme);

  }, [theme]);

  useEffect(() => {
    fetchInitialData();
    const interval = setInterval(fetchLivePackets, 1500);
    const live = setInterval(async () => {
      try {
        const st = await axios.get(`${API_BASE}/stats`);
        setStats(st.data);
      } catch { /* backend briefly unavailable */ }
    }, 3000);
    return () => { clearInterval(interval); clearInterval(live); };
  }, []);

  useEffect(() => {
    runAiInference();
  }, [distance, targetPDR, environment]);

  const fetchInitialData = async () => {
    try {
      const [statsRes, dataRes, nodesRes, txAnalyticsRes] = await Promise.all([
        axios.get(`${API_BASE}/stats`).catch(() => ({ data: null })),
        axios.get(`${API_BASE}/data`).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/campus-nodes`).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/tx-power-analytics`).catch(() => ({ data: null }))
      ]);

      if (statsRes.data) setStats(statsRes.data);
      if (dataRes.data) setData(dataRes.data);
      if (nodesRes.data) setCampusNodes(nodesRes.data);
      if (txAnalyticsRes.data) setTxAnalytics(txAnalyticsRes.data);
    } catch (err) {
      console.error("Failed to load initial metrics", err);
    }
  };

  const fetchLivePackets = async () => {
    try {
      const res = await axios.get(`${API_BASE}/live-packets`);
      if (res.data) setLivePackets(res.data);
    } catch (err) {
      // Background polling silently handles disconnection
    }
  };

  const runAiInference = async () => {
    setLoadingAi(true);
    try {
      const res = await axios.get(`${API_BASE}/predict`, {
        params: {
          distance: distance,
          target_pdr: targetPDR,
          environment: environment
        }
      });
      setPrediction(res.data);
    } catch (err) {
      console.error("AI inference failed", err);
    } finally {
      setLoadingAi(false);
    }
  };

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const tooltipStyle = useMemo(() => ({
    backgroundColor: theme === 'dark' ? '#18181c' : '#ffffff',
    borderColor: theme === 'dark' ? '#27272a' : '#e2e8f0',
    color: theme === 'dark' ? '#f4f4f5' : '#0f172a',
    borderRadius: '8px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    fontSize: '0.8rem'
  }), [theme]);

  // Aggregate PDR by Tx Power from dataset
  const pdrByTxPower = useMemo(() => {
    if (!data.length) return [];
    const powers = [10, 14, 20];
    return powers.map(p => {
      const subset = data.filter(d => d.tx_power_dbm === p);
      const avgPdr = subset.length ? subset.reduce((a, b) => a + b.pdr_percent, 0) / subset.length : 0;
      const avgEtx = subset.length && subset[0].etx ? subset.reduce((a, b) => a + (b.etx || 1.1), 0) / subset.length : 1.1;
      return {
        power: `${p} dBm`,
        pdr: roundFloat(avgPdr, 1),
        etx: roundFloat(avgEtx, 2),
        current: p === 10 ? '35 mA' : p === 14 ? '58 mA' : '125 mA'
      };
    });
  }, [data]);

  function roundFloat(val, dec = 1) {
    return Number(Math.round(Number(val + 'e' + dec)) + 'e-' + dec);
  }

  return (
    <InfoProvider onGuide={openGuide}>
    <div className="app-container">
      {/* Top Header */}
      <header className="app-header">
        <div className="brand-section">
          <div className="brand-icon">
            <Radio size={22} color="#fff" />
          </div>
          <div className="brand-text">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h1>Wi-SUN FAN 1.1 • Transmission Power & Link Characterization</h1>
              <span style={{ 
                background: 'rgba(37,99,235,0.15)', 
                color: 'var(--accent-blue)', 
                border: '1px solid rgba(37,99,235,0.3)',
                padding: '2px 8px', 
                borderRadius: '4px', 
                fontSize: '0.72rem', 
                fontWeight: 700, 
                letterSpacing: '0.04em' 
              }}>
                TEAM ILLUMINATI (TEAM 12)
              </span>
            </div>
            <p>Silicon Labs EFR32xG28 • Adaptive Tx Power (10 / 14 / 20 dBm) • RPL Mesh Optimization • IIIT Hyderabad</p>
          </div>
        </div>

        <div className="header-actions">
          <button 
            className="theme-toggle-btn" 
            onClick={toggleTheme} 
            title={`Switch to ${theme === 'dark' ? 'White' : 'Dark'} Mode`}
            aria-label="Toggle Theme"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <div className="status-indicator">
            <span className="status-dot"></span>
            <span>{livePackets.length > 0 ? "LIVE NETWORK DATA ACTIVE" : "WI-SUN DAEMON READY"}</span>
          </div>
        </div>
      </header>

      {/* Modern Navigation Tabs */}
      <nav className="tabs-header" data-tour="tabs">
        <button 
          className={`tab-btn ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => setActiveTab('home')}
        >
          <Compass size={15} />
          <span>Overview</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <Activity size={15} />
          <span>Live Telemetry & Signals</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'map' ? 'active' : ''}`}
          onClick={() => setActiveTab('map')}
        >
          <MapPin size={15} />
          <span>Campus Mesh Topology</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'tx-power-studio' ? 'active' : ''}`}
          onClick={() => setActiveTab('tx-power-studio')}
        >
          <BarChart3 size={15} />
          <span>Tx Power & Routing Studio</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'field-analysis' ? 'active' : ''}`}
          onClick={() => setActiveTab('field-analysis')}
        >
          <FlaskConical size={15} />
          <span>Field Analysis</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'upload-control' ? 'active' : ''}`}
          onClick={() => setActiveTab('upload-control')}
        >
          <UploadCloud size={15} />
          <span>Upload Control</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'ai-optimizer' ? 'active' : ''}`}
          onClick={() => setActiveTab('ai-optimizer')}
        >
          <Cpu size={15} />
          <span>AI Adaptive Optimizer</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'presentation' ? 'active' : ''}`}
          onClick={() => setActiveTab('presentation')}
        >
          <BookOpen size={15} />
          <span>Research & Slide Deck Hub</span>
        </button>

        <button 
          className={`tab-btn ${activeTab === 'guide' ? 'active' : ''}`}
          onClick={() => setActiveTab('guide')}
        >
          <HelpCircle size={15} />
          <span>Guide</span>
        </button>
      </nav>

      {/* KPI Header Strip */}
      {activeTab !== 'home' && activeTab !== 'guide' && activeTab !== 'field-analysis' && activeTab !== 'upload-control' && (
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-header">
            <span>Mesh Stations <Info term="mesh_stations" size={12} /></span>
            <Server size={15} />
          </div>
          <div className="kpi-value">{stats ? stats.total_nodes : '--'}</div>
          <div className="kpi-subtext positive">{stats ? `1 Root Gateway • ${stats.node_count} Live Node${stats.node_count === 1 ? '' : 's'}` : '--'}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-header">
            <span>Packets Processed <Info term="packets" size={12} /></span>
            <Database size={15} />
          </div>
          <div className="kpi-value">{stats ? stats.total_packets : '--'}</div>
          <div className="kpi-subtext">MAC frames tx+rx (live nodes)</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-header">
            <span>Mean Radio Tx Power <Info term="tx_power" size={12} /></span>
            <Radio size={15} />
          </div>
          <div className="kpi-value">{stats?.avg_tx_power_dbm ?? '--'}<span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}> dBm</span></div>
          <div className="kpi-subtext positive">Read from node (CoAP)</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-header">
            <span>Tx Power Conserved <Info term="power_saved" size={12} /></span>
            <Zap size={15} />
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent-emerald)' }}>
            {stats?.power_saved_pct ?? '--'}<span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}> %</span>
          </div>
          <div className="kpi-subtext positive">vs Constant 20 dBm (125 mA)</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-header">
            <span>Mean ETX Quality <Info term="etx" size={12} /></span>
            <GitBranch size={15} />
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent-blue)' }}>
            {stats?.avg_etx ?? '--'}
          </div>
          <div className="kpi-subtext positive">Expected Transmissions / Pkt</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-header">
            <span>Network PDR SLA <Info term="pdr" size={12} /></span>
            <ShieldCheck size={15} />
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent-emerald)' }}>
            {stats?.avg_pdr_percent ?? '--'}<span style={{ fontSize: '1rem', color: 'var(--text-muted)' }}> %</span>
          </div>
          <div className="kpi-subtext positive">MAC TX success (live)</div>
        </div>
      </section>
      )}

      {activeTab === 'home' && <OverviewPage go={go} startTour={() => setTourOn(true)} />}
      {activeTab === 'guide' && <GuidePage focus={guideFocus} startTour={() => setTourOn(true)} go={go} />}

      {/* TAB 1: TELEMETRY & LIVE STREAM */}
      {activeTab === 'overview' && (
        <div>
          <LivePanel />
          {/* Link Quality Grade Breakdown (KernelKrew & Poojitha benchmark methodology) */}
          <div className="panel" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Award size={18} color="var(--accent-emerald)" />
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Wi-SUN Link Quality Evaluation Grades <Info term="link_grade" size={12} />:</span>
              </div>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span className="grade-badge grade-badge-a">A</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Grade A (&gt;95% PDR, ETX &lt; 1.2): <strong>{stats?.grades?.A ?? 0}</strong> nodes
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span className="grade-badge grade-badge-b">B</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Grade B (85-95% PDR): <strong>{stats?.grades?.B ?? 0}</strong> nodes
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span className="grade-badge grade-badge-c">C</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Grade C (&lt;85% PDR): <strong>{stats?.grades?.C ?? 0}</strong> nodes
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid-2col">
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <Radio size={16} color="#10b981" />
                  <span>Border Router Live Telemetry Ingestion</span>
                </div>
                <span className="panel-tag">{livePackets.length} EVENTS</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                Real-time events from the border router collector: ping, D-Bus (RSL/LQI) and CoAP (Tx power, counters) from the node.
              </p>

              <div className="live-stream">
                {livePackets.length === 0 ? (
                  <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Waiting for br_collector.py ...
                  </div>
                ) : (
                  livePackets.slice(0, 10).map((pkt, idx) => (
                    <div key={idx} className="stream-item">
                      <div>
                        <span className="stream-time">[{pkt.received_at}]</span>
                        <span className="stream-data">{pkt.raw_data}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>
                          Tx: {pkt.parsed_tx_power} dBm
                        </span>
                        <span className="grade-badge grade-badge-a" style={{ width: '18px', height: '18px', fontSize: '0.68rem' }}>
                          {pkt.parsed_grade || 'A'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <BarChart3 size={16} color="#2563eb" />
                  <span>Packet Delivery Ratio (PDR) &amp; ETX by Tx Power</span>
                </div>
                <span className="panel-tag">EMPIRICAL DATA</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                Comparing reliability across 10 dBm, 14 dBm, and 20 dBm transmitter configurations.
              </p>

              <div style={{ height: '220px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pdrByTxPower} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="power" stroke="var(--text-muted)" fontSize={12} tickLine={false} />
                    <YAxis unit="%" stroke="var(--text-muted)" fontSize={12} domain={[0, 100]} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(0,0,0,0.03)' }} />
                    <Bar dataKey="pdr" fill="#2563eb" radius={[4, 4, 0, 0]} name="PDR %" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* TAB 2: CAMPUS MAP (add / move / delete nodes) */}
      {activeTab === 'map' && <CampusMap theme={theme} />}

      {activeTab === 'field-analysis' && <FieldAnalysis />}

      {activeTab === 'upload-control' && <UploadControl />}

      {/* TAB 3: TX POWER CHARACTERIZATION STUDIO */}
      {activeTab === 'tx-power-studio' && txAnalytics && (
        <div>
          <div className="grid-2col">
            {/* PDR Cliff vs Distance */}
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <ShieldCheck size={16} color="#10b981" />
                  <span>PDR Reliability Cliff vs Distance</span>
                </div>
                <span className="panel-tag">10 vs 14 vs 20 dBm</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                Illustrating the packet delivery drop-off cliff across varying campus distances.
              </p>

              <div style={{ height: '260px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={txAnalytics.distance_comparison} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="distance_m" stroke="var(--text-muted)" fontSize={12} unit="m" tickLine={false} />
                    <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={12} unit="%" tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '0.75rem', paddingTop: '10px' }} />
                    <Line type="monotone" dataKey="pdr_10dbm" stroke="#10b981" strokeWidth={2.5} name="10 dBm (35 mA)" dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="pdr_14dbm" stroke="#3b82f6" strokeWidth={2.5} name="14 dBm (58 mA)" dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="pdr_20dbm" stroke="#f59e0b" strokeWidth={2.5} name="20 dBm (125 mA)" dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* ETX vs Distance Degradation */}
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <GitBranch size={16} color="#8b5cf6" />
                  <span>Expected Transmission Count (ETX) vs Distance</span>
                </div>
                <span className="panel-tag">ROUTING EFFICIENCY</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                ETX = 1.0 represents perfect single-try transmissions; values &gt; 1.5 signify retransmission latency.
              </p>

              <div style={{ height: '260px', width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={txAnalytics.distance_comparison} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="distance_m" stroke="var(--text-muted)" fontSize={12} unit="m" tickLine={false} />
                    <YAxis domain={[1.0, 4.0]} stroke="var(--text-muted)" fontSize={12} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '0.75rem', paddingTop: '10px' }} />
                    <Line type="monotone" dataKey="etx_10dbm" stroke="#10b981" strokeWidth={2} name="ETX @ 10 dBm" dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="etx_14dbm" stroke="#3b82f6" strokeWidth={2} name="ETX @ 14 dBm" dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="etx_20dbm" stroke="#f59e0b" strokeWidth={2} name="ETX @ 20 dBm" dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* The Goldilocks Zone Matrix */}
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <Sliders size={16} color="#2563eb" />
                <span>Wi-SUN Transmission Power Level Decision Matrix</span>
              </div>
              <span className="panel-tag">TRADE-OFF EVALUATION</span>
            </div>

            <div className="data-table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Power Level</th>
                    <th>Effective Reach</th>
                    <th>Reliability (PDR)</th>
                    <th>ETX Range</th>
                    <th>Congestion &amp; Collisions</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {txAnalytics.goldilocks_matrix.map((row, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 700, color: idx === 0 ? 'var(--accent-emerald)' : idx === 1 ? 'var(--accent-blue)' : 'var(--accent-amber)' }}>
                        {row.level}
                      </td>
                      <td>{row.range_capacity}</td>
                      <td>{row.pdr_rating}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{row.etx_rating}</td>
                      <td>{row.interference_impact}</td>
                      <td style={{ fontWeight: 600, color: idx === 1 ? 'var(--accent-emerald)' : 'inherit' }}>{row.verdict}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AI ADAPTIVE TX POWER OPTIMIZER */}
      {activeTab === 'ai-optimizer' && (
        <div>
          <div className="panel" style={{ borderLeft: '4px solid var(--accent-blue)' }}>
            <div className="panel-header">
              <div className="panel-title">
                <Cpu size={18} color="var(--accent-blue)" />
                <span>AI Adaptive Transmission Power Control (ATPC) Inference</span>
              </div>
              <span className="panel-tag">RANDOM FOREST MULTI-OUTPUT REGRESSOR</span>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Trained on 2,500 empirical measurements to recommend the lowest transmit power (10, 14, or 20 dBm) that satisfies your PDR SLA while preventing RF collisions and maximizing battery lifespan.
            </p>
          </div>

          <div className="grid-2col">
            {/* Input Controls */}
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <Sliders size={16} color="#2563eb" />
                  <span>Deployment Link Parameters</span>
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', fontSize: '0.84rem' }}>
                  <span>Distance to Gateway / Parent:</span>
                  <strong style={{ color: 'var(--accent-blue)', fontFamily: 'var(--font-mono)' }}>{distance} meters</strong>
                </div>
                <input 
                  type="range" 
                  min="5" 
                  max="85" 
                  step="0.1" 
                  value={distance} 
                  onChange={(e) => setDistance(Number(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--accent-blue)' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  <span>5m</span>
                  <span>30m</span>
                  <span>60m</span>
                  <span>85m (farthest measured)</span>
                </div>
                <div className="preset-pills">
                  {[6.2, 20.1, 21.5, 28.0, 30.6, 36.5, 46.2, 52.0, 60.5, 65.0, 68.1, 83.1, 85.0].map((distPreset) => (
                    <button
                      key={distPreset}
                      type="button"
                      className={`preset-pill ${distance === distPreset ? 'active' : ''}`}
                      onClick={() => setDistance(distPreset)}
                    >
                      {distPreset}m
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', fontSize: '0.84rem' }}>
                  <span>Target Packet Delivery SLA:</span>
                  <strong style={{ color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>{targetPDR}%</strong>
                </div>
                <input 
                  type="range" 
                  min="80" 
                  max="99" 
                  step="0.5"
                  value={targetPDR} 
                  onChange={(e) => setTargetPDR(Number(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--accent-emerald)' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  <span>80% (Best Effort)</span>
                  <span>90% (Standard)</span>
                  <span>95% (High Reliability)</span>
                  <span>99% (Mission Critical)</span>
                </div>
                <div className="preset-pills">
                  {[85.0, 90.0, 95.0, 98.0, 99.0].map((slaPreset) => (
                    <button
                      key={slaPreset}
                      type="button"
                      className={`preset-pill ${targetPDR === slaPreset ? 'active' : ''}`}
                      onClick={() => setTargetPDR(slaPreset)}
                    >
                      {slaPreset}% SLA
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.84rem', fontWeight: 600, display: 'block', marginBottom: '0.6rem' }}>
                  Propagation RF Environment:
                </span>
                <div className="env-selector-grid">
                  <button 
                    type="button"
                    className={`env-selector-card ${environment === 'LOS' ? 'active-los' : ''}`}
                    onClick={() => setEnvironment('LOS')}
                  >
                    <div className="env-card-top">
                      <div className="env-card-title" style={{ color: environment === 'LOS' ? 'var(--accent-emerald)' : 'inherit' }}>
                        {environment === 'LOS' ? (
                          <CheckCircle2 size={16} color="var(--accent-emerald)" />
                        ) : (
                          <div style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid var(--border-strong)' }}></div>
                        )}
                        <span>Clear Line-of-Sight</span>
                      </div>
                      <span className="env-card-badge" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                        LOS (n = 2.2)
                      </span>
                    </div>
                    <div className="env-card-desc">
                      Sports Arena, Open Campus Plazas, Basketball Court. Low path loss, high fade margin.
                    </div>
                  </button>

                  <button 
                    type="button"
                    className={`env-selector-card ${environment === 'NLOS' ? 'active-nlos' : ''}`}
                    onClick={() => setEnvironment('NLOS')}
                  >
                    <div className="env-card-top">
                      <div className="env-card-title" style={{ color: environment === 'NLOS' ? 'var(--accent-blue)' : 'inherit' }}>
                        {environment === 'NLOS' ? (
                          <CheckCircle2 size={16} color="var(--accent-blue)" />
                        ) : (
                          <div style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid var(--border-strong)' }}></div>
                        )}
                        <span>Obstructed Non-LOS</span>
                      </div>
                      <span className="env-card-badge" style={{ background: 'rgba(37, 99, 235, 0.15)', color: '#3b82f6' }}>
                        NLOS (n = 3.4)
                      </span>
                    </div>
                    <div className="env-card-desc">
                      Vindhya / Nilgiri academic corridors, Himalaya walls. Heavy multipath & shadow fading.
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Inference Output Card */}
            {prediction && (
              <div className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <CheckCircle2 size={16} color="var(--accent-emerald)" />
                    <span>AI Model Recommended Configuration</span>
                  </div>
                  <span className="goldilocks-badge">
                    GRADE {prediction.link_grade} LINK
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div className="stat-box">
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Recommended Tx Power</span>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-blue)', marginTop: '0.25rem' }}>
                      {prediction.recommended_tx_power_dbm} dBm
                    </div>
                  </div>

                  <div className="stat-box">
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Battery Energy Saved</span>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-emerald)', marginTop: '0.25rem' }}>
                      {prediction.power_savings_pct}%
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      vs Fixed 20 dBm (125 mA)
                    </span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem', marginBottom: '1.25rem' }}>
                  <div className="stat-box" style={{ padding: '0.6rem 0.8rem' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>PREDICTED PDR</span>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{prediction.predicted_pdr_percent}%</div>
                  </div>
                  <div className="stat-box" style={{ padding: '0.6rem 0.8rem' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>EXPECTED RSL</span>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{prediction.expected_rsl_dbm} dBm</div>
                  </div>
                  <div className="stat-box" style={{ padding: '0.6rem 0.8rem' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>PREDICTED ETX</span>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{prediction.predicted_etx}</div>
                  </div>
                  <div className="stat-box" style={{ padding: '0.6rem 0.8rem' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>ROUND-TRIP DELAY</span>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{prediction.predicted_latency_ms} ms</div>
                  </div>
                </div>

                <button
                  type="button"
                  className="gd-btn"
                  style={{ width: '100%', padding: '0.75rem 1rem' }}
                  onClick={() => { txBus.value = prediction.recommended_tx_power_dbm; go('overview', 'tx-control'); }}
                >
                  <Zap size={15} /> Apply {prediction.recommended_tx_power_dbm} dBm on the node…
                </button>
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                  Opens the Transmit power card on Live Telemetry with this value selected. You confirm before anything is sent.
                </p>
              </div>
            )}
          </div>

          {/* All Candidate Power Levels Table */}
          {prediction && prediction.all_candidates && (
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <BarChart3 size={16} color="#2563eb" />
                  <span>Candidate Power Level Comparison for {distance}m ({environment})</span>
                </div>
              </div>

              <div className="data-table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Candidate Tx</th>
                      <th>Predicted PDR</th>
                      <th>Expected RSL</th>
                      <th>Predicted ETX</th>
                      <th>Power Savings</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prediction.all_candidates.map((cand, i) => (
                      <tr key={i} style={{ background: cand.tx_power === prediction.recommended_tx_power_dbm ? 'rgba(37,99,235,0.06)' : 'transparent' }}>
                        <td style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{cand.tx_power} dBm</td>
                        <td style={{ fontWeight: 600, color: cand.pdr >= targetPDR ? 'var(--accent-emerald)' : 'var(--accent-rose)' }}>
                          {cand.pdr}%
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{cand.rsl} dBm</td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{cand.etx}</td>
                        <td style={{ color: 'var(--accent-emerald)' }}>{roundFloat(((125.0 - cand.current_ma) / 125.0) * 100, 1)}%</td>
                        <td>
                          {cand.tx_power === prediction.recommended_tx_power_dbm ? (
                            <span style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 }}>
                              RECOMMENDED
                            </span>
                          ) : cand.pdr >= targetPDR ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Sub-optimal</span>
                          ) : (
                            <span style={{ color: 'var(--accent-rose)', fontSize: '0.75rem' }}>Fails SLA</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: RESEARCH & PRESENTATION SLIDE DECK HUB */}
      {activeTab === 'presentation' && (
        <div>
          <SlideDecks />
          {/* Team Header Panel */}
          <div className="panel" style={{ borderLeft: '4px solid var(--accent-blue)' }}>
            <div className="panel-header">
              <div className="panel-title">
                <Award size={18} color="var(--accent-blue)" />
                <span>Team Illuminati (Team 12) • Project Dossier &amp; Research Slides</span>
              </div>
              <span className="goldilocks-badge">COURSE: ESW • IIIT HYDERABAD</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginTop: '1rem' }}>
              <div className="stat-box">
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>PROFESSOR</span>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>Prof. Aftab Hussain</div>
              </div>
              <div className="stat-box">
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>TEACHING ASSISTANT</span>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>Kartik Gharde</div>
              </div>
              <div className="stat-box">
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>TEAM MEMBERS</span>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  Amey Patel • Yagna Saradava
                </div>
              </div>
              <div className="stat-box">
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>TEAM MEMBERS</span>
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  Vaibhav Lathiya • Daksh Panchotiya
                </div>
              </div>
            </div>
          </div>

        </div>
      )}
    {tourOn && <Tour onNavigate={(t) => { setActiveTab(t); }} onClose={closeTour} />}
    </div>
    </InfoProvider>
  );
}
