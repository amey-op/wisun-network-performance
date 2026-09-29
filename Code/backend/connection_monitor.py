"""Connection self-test for the dashboard.

Tracks whether ANY data source (serial bridge, direct UDP from a node, or the
simulator) is feeding the backend, and serves a standalone page at
/connection-test that shows it live. No npm/frontend build needed.

Sources:
  http    POST /api/live-packet   (serial_bridge.py, simulate_source.py, curl)
  udp     direct UDP listener     (set UDP_PORT=1234 -> node's `wisun udp_client` hits it)
"""
import os
import socket
import threading
import time
from collections import deque

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter()

STALE_AFTER_S = 10.0  # no packet for this long -> STALE

_lock = threading.Lock()
_started = time.time()
_state = {
    "total": 0,
    "by_channel": {},
    "last_ts": None,
    "last_channel": None,
    "last_raw": None,
    "recent_ts": deque(maxlen=200),
    "log": deque(maxlen=50),
}
_udp = {"enabled": False, "port": None, "error": None}


def record(raw: str, channel: str, source: str = "?"):
    now = time.time()
    with _lock:
        _state["total"] += 1
        _state["by_channel"][channel] = _state["by_channel"].get(channel, 0) + 1
        _state["last_ts"] = now
        _state["last_channel"] = channel
        _state["last_raw"] = raw
        _state["recent_ts"].append(now)
        _state["log"].appendleft(
            {"t": time.strftime("%H:%M:%S", time.localtime(now)), "channel": channel,
             "source": source, "raw": raw[:300]}
        )


def recent_log(n=50):
    with _lock:
        return list(_state["log"])[:n]


def _udp_loop(port: int):
    try:
        s = socket.socket(socket.AF_INET6, socket.SOCK_DGRAM)
        s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)  # accept IPv4 too
        s.bind(("::", port))
    except OSError as e:
        _udp["error"] = f"bind failed on UDP {port}: {e}"
        return
    _udp["enabled"] = True
    while True:
        data, addr = s.recvfrom(2048)
        record(data.decode("utf-8", errors="replace").strip(), "udp", addr[0])


def start_udp_listener():
    port = int(os.environ.get("UDP_PORT", "0") or 0)
    if not port:
        return
    _udp["port"] = port
    threading.Thread(target=_udp_loop, args=(port,), daemon=True).start()


@router.get("/api/connection-status")
def connection_status():
    now = time.time()
    with _lock:
        last = _state["last_ts"]
        age = None if last is None else round(now - last, 1)
        rate = sum(1 for t in _state["recent_ts"] if now - t <= 10) / 10.0
        if last is None:
            state = "NO_DATA"
        elif age > STALE_AFTER_S:
            state = "STALE"
        else:
            state = "LIVE"
        return {
            "state": state,
            "backend_uptime_s": round(now - _started, 1),
            "total_packets": _state["total"],
            "by_channel": dict(_state["by_channel"]),
            "last_packet_age_s": age,
            "last_channel": _state["last_channel"],
            "last_raw": _state["last_raw"],
            "packets_per_s_10s": round(rate, 2),
            "udp_listener": dict(_udp),
            "log": list(_state["log"]),
        }


@router.post("/api/connection-test/ping")
def test_ping():
    """Button on the page: proves browser -> backend -> ingest path works."""
    record("TEST PING from /connection-test page", "http", "browser")
    return {"ok": True}


PAGE = """<!doctype html><meta charset=utf-8><title>Wi-SUN connection test</title>
<style>
body{font:15px system-ui;margin:24px;background:#0f1419;color:#e6e6e6;max-width:900px}
.badge{display:inline-block;padding:6px 14px;border-radius:6px;font-weight:700}
.LIVE{background:#1a7f37}.STALE{background:#b08800}.NO_DATA{background:#8a2a2a}.DOWN{background:#555}
table{border-collapse:collapse;width:100%;margin-top:8px}td,th{padding:4px 8px;border-bottom:1px solid #2a323b;text-align:left;font:13px monospace}
.card{background:#182029;padding:14px;border-radius:8px;margin:12px 0}
button{padding:6px 12px}
</style>
<h2>Wi-SUN connection test</h2>
<div class=card>
  Backend: <span id=be class="badge DOWN">checking</span>
  &nbsp; Data: <span id=st class="badge DOWN">-</span>
  &nbsp; <button onclick="fetch('/api/connection-test/ping',{method:'POST'})">Send test ping</button>
  <p id=summary></p>
</div>
<div class=card><b>Last packets</b>
<table id=log><tr><th>time<th>via<th>from<th>raw</table></div>
<script>
const q=id=>document.getElementById(id);
async function tick(){
  try{
    const d=await (await fetch('/api/connection-status')).json();
    q('be').textContent='reachable';q('be').className='badge LIVE';
    q('st').textContent=d.state;q('st').className='badge '+d.state;
    const u=d.udp_listener;
    q('summary').innerHTML=`total ${d.total_packets} &middot; ${d.packets_per_s_10s}/s &middot; last packet `+
      (d.last_packet_age_s==null?'never':d.last_packet_age_s+'s ago via '+d.last_channel)+
      ` &middot; by channel ${JSON.stringify(d.by_channel)}<br>UDP listener: `+
      (u.enabled?'listening on '+u.port:(u.error||'off (set UDP_PORT=1234 to enable)'));
    q('log').innerHTML='<tr><th>time<th>via<th>from<th>raw</tr>'+d.log.map(r=>
      `<tr><td>${r.t}<td>${r.channel}<td>${r.source}<td>${r.raw.replace(/</g,'&lt;')}`).join('');
  }catch(e){q('be').textContent='UNREACHABLE';q('be').className='badge NO_DATA';q('st').textContent='-';q('st').className='badge DOWN'}
}
tick();setInterval(tick,1000);
</script>"""


@router.get("/connection-test", response_class=HTMLResponse)
def connection_page():
    return PAGE
