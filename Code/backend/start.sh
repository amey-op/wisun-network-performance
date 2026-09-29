#!/bin/bash
# Starts the dashboard backend + border-router collector using the project venv.
# Usage: ./start.sh        (Ctrl+C stops both)   Dashboard: http://localhost:8000/
cd "$(dirname "$0")"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt; }
.venv/bin/python api.py &
API=$!
sleep 3
.venv/bin/python br_collector.py 3 &
COL=$!
trap 'kill $API $COL 2>/dev/null' EXIT INT TERM
wait
