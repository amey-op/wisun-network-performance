#!/bin/bash
# Laptop, border router elsewhere: dashboard backend + the ThingSpeak puller (instead of br_collector.py).
# Needs the two channel IDs + read keys, e.g. in thingspeak.env:
#   THINGSPEAK_LINK_CHANNEL_ID=...  THINGSPEAK_LINK_READ_KEY=...
#   THINGSPEAK_HEALTH_CHANNEL_ID=...  THINGSPEAK_HEALTH_READ_KEY=...
# Usage: ./start_remote.sh        (Ctrl+C stops both)   Dashboard: http://localhost:8000/
cd "$(dirname "$0")"
[ -f thingspeak.env ] && { set -a; . ./thingspeak.env; set +a; }
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt; }
# TX-power changes go through ThingSpeak when THINGSPEAK_CMD_* is set (the laptop cannot reach the node)
[ -n "$THINGSPEAK_CMD_CHANNEL_ID" ] && export TX_RELAY=thingspeak
REMOTE=1 ALIVE_WINDOW_S=360 DEVICE_FORGET_S=900 .venv/bin/python api.py &
API=$!
sleep 3
.venv/bin/python thingspeak_pull.py 10 &
PULL=$!
trap 'kill $API $PULL 2>/dev/null' EXIT INT TERM
wait
