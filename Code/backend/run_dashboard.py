"""One-command launcher for the Wi-SUN dashboard on any computer (Linux, macOS or Windows).

    python run_dashboard.py          then open  http://localhost:8000/      (Ctrl+C stops everything)

It does what start_remote.sh does, without needing bash:
  1. reads the ThingSpeak channel IDs and keys from thingspeak.env (next to this file),
  2. creates a Python virtual environment (.venv) on the first run and installs requirements.txt,
  3. starts the dashboard backend (api.py), which also serves the built frontend from ../frontend/dist,
  4. starts the ThingSpeak puller (thingspeak_pull.py), which feeds the Pi's data into the dashboard.
The Raspberry Pi does not need to be reachable from this computer, only the internet.
"""
import os
import subprocess
import sys
import time
import venv

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)


def load_env(path):
    env = {}
    if not os.path.exists(path):
        return env
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def venv_python():
    sub = "Scripts" if os.name == "nt" else "bin"
    return os.path.join(HERE, ".venv", sub, "python.exe" if os.name == "nt" else "python")


def main():
    cfg = load_env(os.path.join(HERE, "thingspeak.env"))
    if not cfg.get("THINGSPEAK_LINK_CHANNEL_ID"):
        sys.exit("thingspeak.env is missing or has no THINGSPEAK_LINK_CHANNEL_ID. Copy it into this folder first.")

    py = venv_python()
    if not os.path.exists(py):
        print("First run: creating the Python environment and installing packages (needs internet, a few minutes)...", flush=True)
        venv.create(os.path.join(HERE, ".venv"), with_pip=True)
        subprocess.check_call([py, "-m", "pip", "install", "-q", "-r", "requirements.txt"])

    env = dict(os.environ, **cfg)
    env.update(REMOTE="1", ALIVE_WINDOW_S="360", DEVICE_FORGET_S="900", PYTHONUNBUFFERED="1")
    if cfg.get("THINGSPEAK_CMD_CHANNEL_ID"):
        env["TX_RELAY"] = "thingspeak"          # TX-power changes travel through ThingSpeak to the Pi

    procs = [subprocess.Popen([py, "api.py"], env=env)]
    time.sleep(3)
    procs.append(subprocess.Popen([py, "thingspeak_pull.py", "10"], env=env))
    print("\nDashboard: http://localhost:8000/   (Ctrl+C to stop)\n", flush=True)
    try:
        while all(p.poll() is None for p in procs):
            time.sleep(1)
        print("A process stopped, shutting down.", flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()


if __name__ == "__main__":
    main()
