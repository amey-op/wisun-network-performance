# Resources and References

## Datasets
All collected data is in [`datasets/`](datasets/) (see its README).

## Analysis and diagrams

| Folder | Content |
|---|---|
| [`power_analysis/`](power_analysis/) | Power profile against TX power: measured transmit current, energy per packet, energy saved per place |
| [`analysis/`](analysis/) | Parameters and good/bad ranges used in the analysis |
| [`diagrams/`](diagrams/) | Border router and mesh architecture diagram and the script that draws it |

## References

| Source | Author / organisation | Link | How it was used |
|---|---|---|---|
| Wi-SUN Linux Border Router with CPCd over UART | Silicon Labs | https://docs.silabs.com/wisun/latest/wisun-linux-border-router/cpcd-uart-with-wsbrd | Building and configuring `cpcd` + `wsbrd` on the Raspberry Pi with the xG28 RCP |
| `wisun-br-linux` | Silicon Labs | https://github.com/SiliconLabs/wisun-br-linux | Border router source, `wsbrd.conf` options, D-Bus interface (routing graph, node list) read by the collector |
| Simplicity Studio 5 / Wi-SUN SDK (RCP and *Wi-SUN Node Monitoring* examples) | Silicon Labs | https://www.silabs.com/developers/simplicity-studio | Firmware for the RCP and the nodes; CoAP resources for statistics and TX power |
| Wi-SUN FAN overview | Wi-SUN Alliance | https://wi-sun.org/ | Background on FAN 1.1, RPL routing and PHY modes |
| ThingSpeak REST API | MathWorks | https://www.mathworks.com/help/thingspeak/ | Uploading samples from the Pi and reading them on the laptop; command channel |
| aiocoap | Python library | https://aiocoap.readthedocs.io/ | CoAP requests to the nodes |
| scikit-learn RandomForestRegressor | scikit-learn | https://scikit-learn.org/ | TX-power models |

## AI Usage
Code generation and data analysis were assisted by Claude (Anthropic) via Claude Code, following the team's
instructions; see the AI Usage Declaration in the main [README](../README.md).
