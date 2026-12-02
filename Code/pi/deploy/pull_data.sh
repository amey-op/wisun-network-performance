#!/bin/bash
# Run on the laptop: download the logs the Pi collected into backend/pi_data/ (nothing in backend/ is overwritten).
# The Pi logs every sample itself, even when no laptop is connected, so this is the complete record.
# Usage: ./pull_data.sh <pi-ip-or-hostname>
PI="${1:?usage: $0 <pi-ip>}"
DEST="$(dirname "$0")/../backend/pi_data"
mkdir -p "$DEST"
rsync -av "esw-wisun@$PI:backend/real_telemetry.csv" "esw-wisun@$PI:backend/sensor_readings.csv" "$DEST/"
