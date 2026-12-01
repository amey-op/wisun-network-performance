"""Set a node TX power over CoAP from the Pi: set, save, read back, reconnect (so it takes effect).
Usage: ~/32_WISUN/backend/.venv/bin/python ~/32_WISUN/bin/set_tx_power.py <node-ipv6> <dBm>"""
import asyncio, sys
from aiocoap import Context, Message, GET, PUT


async def main(ip, dbm):
    ctx = await Context.create_client_context()

    async def req(code, path, payload):
        try:
            r = await asyncio.wait_for(ctx.request(Message(code=code, uri=f"coap://[{ip}]:5683{path}", payload=payload.encode())).response, 15)
            return r.payload.decode(errors="replace").strip()
        except Exception as e:
            return f"FAILED ({type(e).__name__})"
    print("set      :", await req(PUT, "/settings/parameter", f"tx_power_ddbm 0 {int(round(dbm * 10))}"))
    print("save     :", await req(PUT, "/settings/parameter", "save"))
    print("readback :", await req(GET, "/settings/parameter", "tx_power_ddbm 0"))
    print("reboot   :", await req(PUT, "/settings/parameter", "reboot 1000"))  # TX power applies on (re)boot

asyncio.run(main(sys.argv[1], float(sys.argv[2])))
