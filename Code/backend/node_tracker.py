"""Works out which nodes are really on the network.

wsbrd keeps listing a node long after it has gone (cached RPL state), so its list is only a hint. A node counts as
online while it answers pings. After OFFLINE_AFTER missed probes in a row it is called offline and probed less and
less often (so a dead node no longer costs a cycle's worth of timeouts), and as soon as it answers again it is
back online. When wsbrd finally drops it from its list, it is forgotten.
"""
OFFLINE_AFTER = 3          # consecutive missed probes before "offline"
SLOW_AFTER = 13            # after this many misses, probe only every SLOW_EVERY seconds
FAST_EVERY, SLOW_EVERY = 30, 60   # an offline node is re-checked at least once a minute (a dead probe costs only ~5 s)


class NodeTracker:
    def __init__(self):
        self.nodes = {}    # ip -> {first, last_reply, fails, next, up}

    def sync(self, listed, now):
        """Adopt wsbrd's list; returns [("discovered"|"left", ip)]."""
        ev = []
        for ip in listed:
            if ip not in self.nodes:
                self.nodes[ip] = {"first": now, "last_reply": None, "fails": 0, "next": 0.0, "up": None}
                ev.append(("discovered", ip))
        for ip in list(self.nodes):
            if ip not in listed:
                del self.nodes[ip]
                ev.append(("left", ip))
        return ev

    def due(self, now):
        return [ip for ip, n in self.nodes.items() if n["next"] <= now]

    def record(self, ip, replied, now):
        """Store a probe result; returns [("online"|"offline", ip)] on a state change."""
        n, ev = self.nodes[ip], []
        if replied:
            if n["up"] is not True:
                ev.append(("online", ip))
            n.update(up=True, fails=0, last_reply=now, next=0.0)
        else:
            n["fails"] += 1
            if n["fails"] >= OFFLINE_AFTER and n["up"] is not False:
                n["up"] = False
                ev.append(("offline", ip))
            n["next"] = now if n["fails"] < OFFLINE_AFTER else now + (FAST_EVERY if n["fails"] < SLOW_AFTER else SLOW_EVERY)
        return ev

    def counts(self):
        """(listed by wsbrd, actually online)."""
        return len(self.nodes), sum(1 for n in self.nodes.values() if n["up"] is True)
