import time
import sys
import json
import requests

try:
    import serial
    import serial.tools.list_ports
except ImportError:
    print("Error: 'pyserial' is not installed. Please run: pip install pyserial requests", flush=True)
    sys.exit(1)

BACKEND_URL = "http://127.0.0.1:8000/api/live-packet"
BAUD_RATE = 115200

def find_default_com_port():
    ports = list(serial.tools.list_ports.comports())
    if not ports:
        return None
    for p in ports:
        if "JLink" in p.description or "J-Link" in p.description or "Silicon Labs" in p.description:
            return p.device
    return ports[0].device

def parse_packet_data(raw_str):
    cleaned = raw_str.strip()
    try:
        data_json = json.loads(cleaned)
        if isinstance(data_json, dict):
            return data_json
    except Exception:
        pass

    # Try parsing pure float or lux pattern from VEML6035 CoAP / UDP payload
    import re
    match = re.search(r"(\d+(?:\.\d+)?)", cleaned)
    if match:
        try:
            val = float(match.group(1))
            return {"sensor": "VEML6035", "lux": val, "raw": cleaned}
        except Exception:
            pass
    return {"message": cleaned}

def main():
    print("==================================================", flush=True)
    print("   Wi-SUN Serial-to-Internet Live Bridge         ", flush=True)
    print("==================================================", flush=True)
    
    ports = list(serial.tools.list_ports.comports())
    print("\nAvailable Ports:", flush=True)
    for p in ports:
        print(f"  * {p.device}: {p.description}", flush=True)
    
    if len(sys.argv) > 1:
        selected_port = sys.argv[1]
    else:
        selected_port = find_default_com_port() or "COM8"

    ser = None
    while True:
        try:
            if ser is None or not ser.is_open:
                print(f"[*] Trying to connect to {selected_port}...", flush=True)
                try:
                    ser = serial.Serial(selected_port, BAUD_RATE, timeout=1)
                    print(f"[+] SUCCESS: Connected to Border Router on {selected_port}!", flush=True)
                    print(f"[*] Forwarding live packets to {BACKEND_URL}...", flush=True)
                except serial.SerialException as se:
                    print(f"[-] {selected_port} is busy or locked by another app (e.g. VS Code terminal). Retrying in 3s...", flush=True)
                    time.sleep(3)
                    continue

            if ser and ser.is_open and ser.in_waiting > 0:
                line = ser.readline().decode('utf-8', errors='ignore').strip()
                if line:
                    timestamp = time.time()
                    print(f"[{time.strftime('%H:%M:%S')}] RECV FROM BR: {line}", flush=True)
                    
                    payload = {
                        "source": "Wi-SUN Node",
                        "raw_data": line,
                        "timestamp": timestamp,
                        "parsed_value": json.dumps(parse_packet_data(line))
                    }
                    
                    try:
                        res = requests.post(BACKEND_URL, json=payload, timeout=2)
                        if res.status_code == 200:
                            print(f"   ↳ [SUCCESS] Live Packet Delivered to Frontend Dashboard!", flush=True)
                    except Exception as req_err:
                        print(f"   ↳ [WARN] Backend connection error: {req_err}", flush=True)

            time.sleep(0.01)
        except KeyboardInterrupt:
            print("\nExiting bridge. Closing serial port...", flush=True)
            if ser:
                ser.close()
            break
        except Exception as loop_err:
            time.sleep(1)

if __name__ == "__main__":
    main()
