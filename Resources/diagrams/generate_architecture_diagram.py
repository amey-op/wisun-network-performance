import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.patches import FancyBboxPatch

def create_architecture_diagram_light():
    # 20x11 inches @ 300 DPI = 6000x3300 pixels (Ultra HD presentation quality)
    fig = plt.figure(figsize=(20, 11), dpi=300)
    ax = fig.add_subplot(111)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')

    # Executive Light Mode Palette
    BG_COLOR = "#FFFFFF"         # Pure clean white background for slides
    fig.patch.set_facecolor(BG_COLOR)
    ax.set_facecolor(BG_COLOR)

    CARD_BG = "#F8FAFC"          # Slate-50 soft card fill
    TEXT_TITLE = "#0F172A"       # Slate-900 strong dark title
    TEXT_MAIN = "#1E293B"        # Slate-800 clear dark text
    TEXT_MUTED = "#475569"       # Slate-600 crisp body text
    
    ACCENT_BLUE = "#0284C7"      # Sky-600
    ACCENT_PURPLE = "#7C3AED"    # Violet-600
    ACCENT_GREEN = "#059669"     # Emerald-600
    ACCENT_AMBER = "#D97706"     # Amber-600
    BOX_INNER = "#FFFFFF"        # Pure white inner components

    def draw_card(x, y, w, h, title, subtitle="", border_color="#CBD5E1", bg_color=CARD_BG, title_color=ACCENT_BLUE):
        box = FancyBboxPatch((x, y), w, h,
                             boxstyle="round,pad=0.2,rounding_size=1.2",
                             facecolor=bg_color, edgecolor=border_color, linewidth=2.0, zorder=1)
        ax.add_patch(box)
        if title:
            ax.text(x + 2.2, y + h - 3.0, title, fontsize=12.5, fontweight='bold', color=title_color, zorder=2)
        if subtitle:
            ax.text(x + 2.2, y + h - 5.2, subtitle, fontsize=8.6, color=TEXT_MUTED, zorder=2)

    def draw_component(x, y, w, h, title, items=[], border_color="#CBD5E1", bg_color=BOX_INNER, title_color=TEXT_TITLE, badge="", badge_color=ACCENT_AMBER):
        box = FancyBboxPatch((x, y), w, h,
                             boxstyle="round,pad=0.2,rounding_size=0.8",
                             facecolor=bg_color, edgecolor=border_color, linewidth=1.4, zorder=2)
        ax.add_patch(box)
        
        # Title
        ax.text(x + 1.8, y + h - 2.8, title, fontsize=9.8, fontweight='bold', color=title_color, zorder=3)
        
        # Badge on far right
        if badge:
            badge_len = len(badge) * 0.72 + 1.6
            bx = x + w - badge_len - 1.2
            by = y + h - 3.5
            bbox_badge = FancyBboxPatch((bx, by), badge_len, 2.0,
                                        boxstyle="round,pad=0.1,rounding_size=0.4",
                                        facecolor="#F1F5F9", edgecolor=border_color, linewidth=1.0, zorder=3)
            ax.add_patch(bbox_badge)
            ax.text(bx + badge_len/2.0, by + 1.0, badge, fontsize=7.0, fontweight='bold', 
                    color=badge_color, ha='center', va='center', zorder=4)

        # Bullets
        curr_y = y + h - 5.2
        for item in items:
            ax.text(x + 2.0, curr_y, f"• {item}", fontsize=7.8, color=TEXT_MUTED, zorder=3)
            curr_y -= 2.05

    # Header Section
    ax.text(50, 97.2, "Wi-SUN Linux Border Router & Mesh Architecture", 
            ha='center', va='center', fontsize=18, fontweight='bold', color=TEXT_TITLE)
    ax.text(50, 94.4, "Silicon Labs EFR32xG28 | CPCd + wsbrd | FAN 1.1 IPv6 Mesh | IIIT Hyderabad ESW Project", 
            ha='center', va='center', fontsize=10.2, color=ACCENT_BLUE)

    # ==========================================
    # CONTAINER 1: LINUX HOST SYSTEM (Left)
    # ==========================================
    draw_card(2.5, 4.0, 36.0, 87.0, "LINUX HOST SYSTEM", "Raspberry Pi 5 / Host PC (Debian / Ubuntu)", 
              border_color="#38BDF8", bg_color="#F0F9FF", title_color="#0369A1")

    # Sub 1: Application Layer
    draw_component(4.2, 69.5, 32.5, 13.5, "Application & Monitoring Layer", 
                   ["serial_bridge.py (pyserial HTTP POST)", 
                    "Web Dashboard / Backend API (:8000)", 
                    "wsbrd_cli (Interactive diagnostics tool)",
                    "Direct IPv6 application access"],
                   border_color="#7DD3FC", title_color="#0369A1", badge="USER SPACE", badge_color="#0284C7")

    # Connectors
    ax.annotate("", xy=(11.5, 58.0), xytext=(11.5, 69.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_GREEN, lw=1.8, ls="--"))
    ax.text(12.8, 63.8, "D-Bus IPC\nMessaging", fontsize=7.5, color=ACCENT_GREEN, fontweight='bold')

    ax.annotate("", xy=(28.5, 58.0), xytext=(28.5, 69.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_BLUE, lw=2.2))
    ax.text(29.8, 63.8, "IPv6 Sockets\n(UDP/CoAP)", fontsize=7.5, color=ACCENT_BLUE, fontweight='bold')

    # Sub 2: tun0 Interface
    draw_component(4.2, 46.5, 32.5, 11.5, "tun0 Virtual Network Interface",
                   ["Created in Linux kernel via TUN/TAP driver", 
                    "Assigned Subnet: fd12:3456::/64 (MTU: 1280)", 
                    "Enables ping, curl, and standard Linux routing"],
                   border_color="#86EFAC", title_color="#15803D", badge="KERNEL NET", badge_color="#15803D")

    # Connector from tun0 to wsbrd
    ax.annotate("", xy=(20.5, 37.0), xytext=(20.5, 46.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_GREEN, lw=2.4))
    ax.text(21.8, 41.8, "Mesh IP Packets Hand-off", fontsize=7.5, color=ACCENT_GREEN, fontweight='bold')

    # Sub 3: wsbrd Daemon
    draw_component(4.2, 22.5, 32.5, 14.5, "wsbrd (Wi-SUN Border Router)",
                   ["Central Network Brain & RPL DAG Mesh Root", 
                    "802.1X / EAP-TLS Authenticator (X.509 certs)", 
                    "Built-in DHCPv6 Server for node IP assignment", 
                    "Config: /etc/wsbrd.conf (Domain NA, Mode 2)"],
                   border_color="#D8B4FE", title_color="#7E22CE", badge="DAEMON", badge_color="#7E22CE")

    # IPC Connector between wsbrd and cpcd
    ax.annotate("", xy=(20.5, 17.0), xytext=(20.5, 22.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_AMBER, lw=2.4))
    ax.text(21.8, 19.8, "IPC Socket (cpcd_0) via libcpc.so", fontsize=7.5, color=ACCENT_AMBER, fontweight='bold')

    # Sub 4: cpcd Daemon
    draw_component(4.2, 5.5, 32.5, 11.5, "cpcd (Co-Processor Comm Daemon)",
                   ["Framing, sequencing & CRC error checking", 
                    "ECDH Link Encryption (Secured serial bus)", 
                    "Multiplexes endpoints (Wi-SUN, BLE, etc.)", 
                    "Config: /usr/local/etc/cpcd.conf (921,600 baud)"],
                   border_color="#FDE68A", title_color="#B45309", badge="DAEMON", badge_color="#B45309")

    # ==========================================
    # PHYSICAL BRIDGE: USB-UART CABLE
    # ==========================================
    bridge_box = FancyBboxPatch((40.5, 5.5), 11.5, 23.0,
                                boxstyle="round,pad=0.2,rounding_size=0.8",
                                facecolor="#FEF3C7", edgecolor="#F59E0B", linewidth=2.0, zorder=2)
    ax.add_patch(bridge_box)
    ax.text(46.25, 25.5, "PHYSICAL LINK", ha='center', fontsize=9.2, fontweight='bold', color="#92400E")
    ax.text(46.25, 23.3, "USB to UART Bridge", ha='center', fontsize=7.8, color=TEXT_MAIN)
    ax.text(46.25, 20.7, "/dev/ttyACM0", ha='center', fontsize=8.2, fontweight='bold', color="#0284C7")
    ax.text(46.25, 18.2, "921,600 Baud Rate", ha='center', fontsize=7.6, color=TEXT_MUTED)
    ax.text(46.25, 15.8, "RTS / CTS Flow Control", ha='center', fontsize=7.6, color=TEXT_MUTED)
    ax.text(46.25, 13.2, "ECDH Encrypted Bus", ha='center', fontsize=7.6, fontweight='bold', color="#15803D")
    ax.text(46.25, 8.8, "◄─ Bidirectional ─►", ha='center', fontsize=7.5, color="#B45309", fontweight='bold')

    # Arrows connecting to Bridge
    ax.annotate("", xy=(40.5, 11.5), xytext=(36.7, 11.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_AMBER, lw=2.8))
    ax.annotate("", xy=(54.0, 11.5), xytext=(52.0, 11.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_AMBER, lw=2.8))

    # ==========================================
    # CONTAINER 2: BORDER ROUTER RCP HARDWARE
    # ==========================================
    draw_card(54.0, 4.0, 19.5, 41.5, "BORDER ROUTER RCP", "xG28 Explorer Kit (BRD2705A)", 
              border_color="#FBBF24", bg_color="#FFFBEB", title_color="#B45309")

    draw_component(55.5, 24.5, 16.5, 13.0, "RCP Firmware",
                   ["Project: Wi-SUN - RCP", 
                    "CPC Secondary Service", 
                    "Encrypted UART responder", 
                    "Pure RF transceiver logic"],
                   border_color="#FDE68A", title_color="#92400E", badge="EFR32", badge_color="#B45309")

    draw_component(55.5, 6.5, 16.5, 16.0, "Sub-GHz RF & MAC",
                   ["IEEE 802.15.4g/e MAC", 
                    "868 / 915 MHz RF Frontend", 
                    "+20 dBm (100 mW) Tx Power", 
                    "Rx Sensitivity: -100 dBm", 
                    "Hardware Frequency Hopping"],
                   border_color="#FDE68A", title_color="#92400E", badge="RADIO", badge_color="#B45309")

    # Antenna atop RCP
    ax.plot([63.75, 63.75], [45.5, 49.0], color="#1E293B", lw=3)
    ax.plot([61.5, 66.0], [49.0, 49.0], color="#1E293B", lw=2.5)
    ax.plot([63.75, 61.5], [49.0, 51.0], color="#1E293B", lw=2)
    ax.plot([63.75, 66.0], [49.0, 51.0], color="#1E293B", lw=2)
    ax.text(63.75, 52.5, "Sub-GHz Antenna (868/915 MHz)", ha='center', fontsize=7.5, color="#B45309", fontweight='bold')

    # ==========================================
    # WIRELESS MESH CLOUD (Center Top)
    # ==========================================
    mesh_box = FancyBboxPatch((53.0, 57.0), 21.5, 34.0,
                              boxstyle="round,pad=0.2,rounding_size=1.2",
                              facecolor="#FAF5FF", edgecolor="#A855F7", linewidth=2.0, zorder=2)
    ax.add_patch(mesh_box)
    ax.text(63.75, 87.8, "Wi-SUN FAN 1.1 MESH", ha='center', fontsize=12.0, fontweight='bold', color="#6B21A8")
    ax.text(63.75, 85.2, "Field Area Network Over-The-Air", ha='center', fontsize=8.2, color=TEXT_MUTED)

    w_items = [
        "Sub-GHz Band: 868 / 915 MHz",
        "High Range & Concrete Penetration",
        "Modulation: OFDM / FSK Mode 2",
        "Channel Plan: 1 (Frequency Hopping)",
        "Network Name: 'Wi-SUN Network'",
        "Security: 802.1X EAP-TLS X.509",
        "RPL Routing (Tree Topology)",
        "IPv6 6LoWPAN Header Compression"
    ]
    wy = 81.8
    for wi in w_items:
        ax.text(54.6, wy, f"• {wi}", fontsize=7.6, color=TEXT_MAIN)
        wy -= 2.4

    # Wireless Waves Arrows
    ax.annotate("", xy=(63.75, 57.0), xytext=(63.75, 53.8),
                arrowprops=dict(arrowstyle="<->", color="#7C3AED", lw=2.8, ls=":"))
    ax.annotate("", xy=(76.5, 73.0), xytext=(74.5, 73.0),
                arrowprops=dict(arrowstyle="<->", color="#7C3AED", lw=2.8, ls=":"))

    # ==========================================
    # CONTAINER 3: REMOTE WI-SUN MESH NODE (Right)
    # ==========================================
    draw_card(76.5, 4.0, 21.0, 87.0, "REMOTE MESH NODE", "Dual-Band Radio Board (BRD4401C)", 
              border_color="#34D399", bg_color="#F0FDF4", title_color="#065F46")

    # Antenna atop Node
    ax.plot([94.5, 94.5], [91.0, 93.5], color="#1E293B", lw=3)
    ax.plot([92.5, 96.5], [93.5, 93.5], color="#1E293B", lw=2.5)
    ax.plot([94.5, 92.5], [93.5, 95.5], color="#1E293B", lw=2)
    ax.plot([94.5, 96.5], [93.5, 95.5], color="#1E293B", lw=2)
    ax.text(94.5, 96.6, "Sub-GHz RF\nAntenna", ha='center', fontsize=7.4, color="#059669", fontweight='bold')

    # Sub 1: Node App
    draw_component(78.0, 67.5, 18.0, 16.0, "Node Application Layer",
                   ["Wi-SUN Node Monitoring App", 
                    "CoAP Server (Resource: /data)", 
                    "UDP Socket Client (Port 5555)", 
                    "Automatic Beacon Discovery", 
                    "Sends periodic telemetry & lux"],
                   border_color="#A7F3D0", title_color="#065F46", badge="APP", badge_color="#059669")

    ax.annotate("", xy=(87.0, 59.0), xytext=(87.0, 67.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_GREEN, lw=2.2))

    # Sub 2: Wi-SUN Stack
    draw_component(78.0, 39.5, 18.0, 19.5, "Wi-SUN FAN 1.1 Stack",
                   ["Full Function Node (FFN/Router)", 
                    "RPL Mesh Routing Client", 
                    "6LoWPAN Header Compression", 
                    "IPv6 DHCPv6 Client Engine", 
                    "EAP-TLS Supplicant (Certs)", 
                    "+20 dBm Sub-GHz RF Radio",
                    "BLE 2.4 GHz (Commissioning)"],
                   border_color="#A7F3D0", title_color="#065F46", badge="STACK", badge_color="#059669")

    ax.annotate("", xy=(87.0, 30.0), xytext=(87.0, 39.5),
                arrowprops=dict(arrowstyle="<->", color=ACCENT_AMBER, lw=2.2))
    ax.text(88.0, 34.8, "I2C (0x10)\nQwiic Bus", fontsize=7.4, color="#B45309", fontweight='bold')

    # Sub 3: Hardware & Sensor
    draw_component(78.0, 5.5, 18.0, 24.5, "Sensor & Hardware",
                   ["VEML6035 Ambient Light Sensor", 
                    "I2CSPM Driver (Qwiic Header)", 
                    "HLK-5M05 Isolated AC-DC Unit", 
                    "(Mains 220V AC to 5V DC supply)", 
                    "SW1 Battery / Mains Power Switch", 
                    "10-pin J-Link SWD Debug Header",
                    "Custom PCB Carrier Board"],
                   border_color="#FDE68A", title_color="#92400E", badge="HW", badge_color="#B45309")

    # Bottom Footer Summary
    footer_str = "Data Flow: [VEML6035 Sensor] ──I2C──► [Node App] ──Sub-GHz RF (FAN 1.1)──► [RCP Board] ──UART (921600)──► [cpcd] ──IPC Socket──► [wsbrd] ──tun0──► [Dashboard/Linux]"
    ax.text(50, 1.6, footer_str, ha='center', va='center', fontsize=8.4, fontweight='bold', color="#0369A1")

    plt.tight_layout()
    output_path = "/home/amey-patel/Desktop/ESW PROJECT/wisun_software_architecture.png"
    plt.savefig(output_path, facecolor=fig.get_facecolor(), edgecolor='none', bbox_inches='tight', dpi=300)
    plt.close()
    print(f"SUCCESS: Light mode diagram saved to {output_path}")

if __name__ == "__main__":
    create_architecture_diagram_light()
