#!/usr/bin/env python3
"""Upload-scheduler controls for the `wisun` helper.  Nodes can be given as the last hex group (66da) or a full address.

  wisun roles                    mode, weights, which node is testing / normal / ignored, scheduler on or off
  wisun test 66da [4113 ...]     testing queue (gets 2 of every 3 upload slots in mixed mode)
  wisun normal 66da [...]        normal queue
  wisun ignore 8870 [...]        never polled, stored or uploaded
  wisun mode mixed               testing nodes get 2:1 slots, empty queue lends its slot to the other
  wisun mode testing-only        ONLY testing nodes upload (normal nodes + border router paused); Pi still stores all
  wisun sched on|off             switch the whole scheduler on / back to the old uploader (no restart needed)
"""
import ipaddress
import os
import re
import subprocess
import sys

HOME = os.path.expanduser("~/32_WISUN")
CONF = f"{HOME}/scheduler/c/nodes.conf"
BIN = f"{HOME}/scheduler/c/queue-scheduler"
FLAG = f"{HOME}/backend/use_scheduler"
ROLE = {"test": "testing", "normal": "normal", "ignore": "ignore"}


def read_conf():
    mode, weights, roles = "mixed", "2 1", {}
    for line in open(CONF):
        w = line.split("#")[0].split()
        if not w:
            continue
        if w[0] == "mode" and len(w) == 2:
            mode = w[1]
        elif w[0] == "weights":
            weights = " ".join(w[1:])
        elif w[0] in ("test", "normal", "ignore") and len(w) == 2:
            roles[str(ipaddress.IPv6Address(w[1]))] = w[0]
    return mode, weights, roles


def live_nodes():
    try:
        out = subprocess.run(["wsbrd_cli", "status"], capture_output=True, text=True, timeout=10).stdout
    except Exception:
        return []
    found = re.findall(r"^[\s|`\-]*(fd12:[0-9a-f:]+)\s*$", out, re.M)
    return [str(ipaddress.IPv6Address(a)) for a in found[1:]]      # first address is the border router


def resolve(arg, known):
    try:
        return str(ipaddress.IPv6Address(arg))
    except ValueError:
        pass
    hits = [a for a in known if a.endswith(":" + arg.lower().lstrip(":"))]
    if len(hits) != 1:
        sys.exit(f"'{arg}': " + ("no such node (see: wisun nodes)" if not hits else "ambiguous, use the full address"))
    return hits[0]


def show():
    mode, weights, roles = read_conf()
    on = os.path.exists(FLAG)
    print(f"scheduler : {'ON' if on else 'OFF (old uploader)'}")
    print(f"mode      : {mode}   weights testing:normal = {weights.replace(' ', ':')}")
    live = live_nodes()
    for a in dict.fromkeys(live + list(roles)):
        r = roles.get(a, "normal (default)")
        r = {"test": "TESTING"}.get(r, r)
        print(f"  {a.split(':')[-1]:<6} {a:<34} {r:<16}{'' if a in live else '  (not listed by the border router now)'}")
    if not on:
        print("(roles only take effect while the scheduler is ON: wisun sched on)")


def main(argv):
    if not argv or argv[0] == "roles":
        return show()
    cmd, rest = argv[0], argv[1:]
    if cmd in ROLE:
        if not rest:
            sys.exit(f"usage: wisun {cmd} <node> [node ...]")
        known = list(dict.fromkeys(live_nodes() + list(read_conf()[2])))
        addrs = [resolve(a, known) for a in rest]
        rc = subprocess.call([BIN, CONF, "assign", ROLE[cmd], *addrs])
        if rc:
            sys.exit(rc)
        if cmd == "ignore":
            print("ignored nodes are no longer polled, stored on the Pi or uploaded (takes effect within ~10 s)")
    elif cmd == "mode":
        if rest not in (["mixed"], ["testing-only"]):
            sys.exit("usage: wisun mode mixed|testing-only")
        rc = subprocess.call([BIN, CONF, "mode", rest[0]])
        if rc:
            sys.exit(rc)
        if rest[0] == "testing-only":
            print("only testing nodes upload now; normal nodes and the border router are paused (the Pi still stores everything)")
    elif cmd == "sched":
        if rest == ["on"]:
            open(FLAG, "a").close()
        elif rest == ["off"]:
            try:
                os.remove(FLAG)
            except FileNotFoundError:
                pass
        else:
            sys.exit("usage: wisun sched on|off")
        print("scheduler", "ON" if os.path.exists(FLAG) else "OFF", "(applies within a second)")
        return
    else:
        sys.exit(__doc__)
    show()


main(sys.argv[1:])
