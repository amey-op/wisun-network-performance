"""Field layout shared by thingspeak_push.py (Pi) and thingspeak_pull.py (laptop).

Channel "LINK"   (Wi-SUN Link Quality):   field1..field8 = LINK_FIELDS     one entry = one sample of ONE node
Channel "HEALTH" (Wi-SUN Node Health):    field1..field8 = HEALTH_FIELDS   same created_at as its LINK entry
Channel "BR"     (Wi-SUN Border Router):  field1..field6 = BR_FIELDS       one entry = one border-router sample

Many nodes share the same channels: every entry carries node_id (the node's 48-bit MAC as a number), and each
entry has its own created_at (ThingSpeak requires unique timestamps), so the laptop can tell the nodes apart.
"""
import ipaddress

# rsl_in = what the border router hears of the node (uplink); rsl_out = what the node hears of the border router
# (downlink); rpl_rank = the node's RPL rank (lower = closer to the border router, whose rank is 128)
LINK_FIELDS = ["rsl_in_dbm", "rsl_out_dbm", "rpl_rank", "rtt_ms", "tx_power_dbm", "etx", "mac_tx_success_pct", "node_id"]
HEALTH_FIELDS = ["temp_c", "humidity_pct", "rx_availability_percentage", "retry_count", "tx_failed_count",
                 "neighbor_count", "hops", "uptime_s"]
BR_FIELDS = ["rtt_ms", "nodes_listed", "nodes_online", "tx_duration_ms", "duty_cycle_level", "br_id"]
MIN_VALID_ID = 10 ** 12      # real 48-bit MACs are far above this; anything lower (e.g. an old field) is ignored


def node_id(ip):
    """48-bit MAC (from the EUI-64 interface id of the address) as an integer."""
    b = ipaddress.IPv6Address(ip).packed[8:]
    return int.from_bytes(bytes([b[0] ^ 2, b[1], b[2], b[5], b[6], b[7]]), "big")


def ip_from_node_id(nid, prefix="fd12:3456::"):
    m = int(nid).to_bytes(6, "big")
    iid = bytes([m[0] ^ 2, m[1], m[2], 0xFF, 0xFE, m[3], m[4], m[5]])
    return str(ipaddress.IPv6Address(ipaddress.IPv6Address(prefix).packed[:8] + iid))


def dhms_to_s(v):
    """'0-00:08:33' (d-hh:mm:ss) -> seconds."""
    try:
        d, rest = str(v).split("-")
        h, m, s = rest.split(":")
        return int(d) * 86400 + int(h) * 3600 + int(m) * 60 + int(s)
    except Exception:
        return None


def s_to_dhms(sec):
    sec = int(sec)
    return f"{sec // 86400}-{sec % 86400 // 3600:02d}:{sec % 3600 // 60:02d}:{sec % 60:02d}"


def sample_values(ip, rtt, hops, metrics):
    """All values one node sample can contribute, by name."""
    v = dict(metrics)
    v["rtt_ms"] = rtt
    v["hops"] = hops
    v["uptime_s"] = dhms_to_s(metrics.get("running"))
    v["node_id"] = node_id(ip)
    return v
