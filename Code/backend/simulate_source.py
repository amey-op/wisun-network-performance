"""Fake data source: proves the dashboard <-> backend path without any hardware.

  python simulate_source.py                  # POST to the backend once a second
  python simulate_source.py --udp 127.0.0.1:1234   # send UDP instead (needs UDP_PORT=1234 on backend)
"""
import argparse
import random
import socket
import time

import requests

ap = argparse.ArgumentParser()
ap.add_argument("--backend", default="http://127.0.0.1:8000")
ap.add_argument("--udp", help="host:port to send raw UDP to instead of HTTP")
ap.add_argument("--interval", type=float, default=1.0)
args = ap.parse_args()

sock = None
if args.udp:
    host, port = args.udp.rsplit(":", 1)
    sock = (socket.socket(socket.AF_INET, socket.SOCK_DGRAM), (host, int(port)))

n = 0
while True:
    n += 1
    raw = f"seq={n} tx=14dBm rsl={random.uniform(-85, -60):.1f}dBm lux={random.uniform(50, 800):.0f}"
    try:
        if sock:
            sock[0].sendto(raw.encode(), sock[1])
        else:
            requests.post(f"{args.backend}/api/live-packet",
                          json={"source": "simulator", "raw_data": raw, "timestamp": time.time()}, timeout=2)
        print("sent:", raw, flush=True)
    except Exception as e:
        print("send failed:", e, flush=True)
    time.sleep(args.interval)
