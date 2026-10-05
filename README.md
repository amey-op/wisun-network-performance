# Performancs analysis of Wi-Sun Networks

### Team Details
- Team Number: 12
- Team Name: ILLUMINATI
- Course/Module: esw

---

# Repository Instructions

This repository is intended to serve as the project starter for GitHub Classroom. All team members must follow the structure and documentation requirements below to ensure the project is easy to evaluate, reproduce, and review.

## 1. Repository Structure

Maintain the following folders in the root directory:

- `Code/` - Contains all project source code, scripts, notebooks, and related implementation files.
- `Resources/` - Contains supporting material such as references, research papers, documents, datasets, and resource documentation.
- `Demos/` - Contains demonstration videos, images, screenshots, or a README file with public links to the media.
- `Presentation/` - Contains the final presentation in PDF format used for evaluation.

## 2. Project Requirements

1. The `Code` folder must contain all code developed for the project, including any supporting files required to run or reproduce the work.
2. The `Demos` folder must include either:
   - demo videos,
   - images/screenshots, or
   - a README file containing publicly accessible links to the demonstration material.
3. The `Presentation` folder must include the final presentation in PDF format.
4. All files should be organized in a clean and logical structure.
5. Project documentation must be clear, concise, and professional.

## 3. Documentation Standards

Each project should include documentation that helps a reviewer understand:

- the problem being addressed,
- the approach taken,
- the implementation details,
- setup and execution steps,
- assumptions and constraints,
- results or outcomes,
- references and external resources used.

A clear guide for setup and execution should be provided in a file such as `setup.md` or equivalent documentation within the project.

## 4. Reproducibility

The project must be reproducible. This means that another user should be able to understand and run the project with the provided instructions.

- Include setup steps.
- Specify required tools, dependencies, and environment details.
- Explain how to execute the application or code.
- Document any assumptions made during implementation.

## 5. AI Usage and Transparency

Any use of AI tools must be clearly declared.

- State where AI was used.
- Include the prompt(s) used, where applicable.
- Provide links to the relevant AI chat or conversation, if available.
- Clearly mention the role of AI in the project workflow.

This is required to ensure transparency and reproducibility.

## 6. Submission Checklist

Before submission, confirm that the repository contains:

- clean and organized code,
- complete project documentation,
- setup or run instructions,
- demo material and presentation,
- properly referenced resources,
- AI usage disclosure, if applicable.

---

This starter repository is intended to help teams maintain consistency, professionalism, and evaluation readiness throughout the project lifecycle.

---

# Link to MidEval video
## https://drive.google.com/file/d/1bkGA7WjEMqApzHAsKB4sdjB_QnvEjpNY/view?usp=sharing

# Project Documentation (Team ILLUMINATI)

## 1. Problem Statement
Wi-SUN field networks usually run at a fixed, guessed transmit (Tx) power. A high Tx power extends range but drains
energy, adds interference and can make the mesh reorganise; a low one saves energy but risks packet loss at distance.
This project measures a real Wi-SUN network while Tx power is changed, and uses the data to find the lowest Tx power
that still gives reliable delivery.

## 2. Approach
- Border router: Silicon Labs xG28 Explorer Kit flashed as an RCP, driven on Linux by `cpcd` + `wsbrd`.
- Node: xG28 Dual Band +20 dBm Radio Board (BRD4401C) on a Wi-SUN starter kit, running the Wi-SUN Node Monitoring firmware.
- A collector reads live data from the border router (signal strength, link quality, topology), pings the node, and
  reads the node's own statistics and Tx power over CoAP.
- A FastAPI backend stores the data and a React dashboard shows it, lets the user change the node's Tx power
  (with reconnect tracking), place devices on a campus map, and explains every metric in a built-in guide.
- Real readings are logged and used to retrain a Tx-power recommendation model.

## 3. What is in this repository
| Folder | Content |
|---|---|
| `Code/backend/` | FastAPI server, live-data collector, AI model code, start script |
| `Code/frontend/` | React + Vite dashboard (Overview, Live Telemetry, Campus Map, Tx Power Studio, AI Optimizer, Presentations, Guide) |
| `Code/setup.md` | Full setup and troubleshooting guide |
| `Presentation/` | Presentation 1 (13-08-2026), Progress Updates (03-09-2026, 17-09-2026) as PDF |

## 4. How to Run
Full details are in [`Code/setup.md`](Code/setup.md). In short:

**Requirements:** Linux, Python 3.10+, Node.js 18+ and npm. For live data: the border router running on this machine
(`cpcd` + `wsbrd`) and a node running Wi-SUN Node Monitoring that has joined the network. The map needs a Google Maps API key.

**Install (once):**
```bash
cd Code/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cd ../frontend
cp .env.example .env      # add your Google Maps API key
npm install
npm run build
```

**Start the border router (live data only, needs sudo):**
```bash
sudo cpcd --conf /usr/local/etc/cpcd.conf
sudo wsbrd -F /etc/wsbrd.conf
```

**Run the dashboard:**
```bash
cd Code/backend
./start.sh
```
Open http://localhost:8000/ . Without a border router the dashboard still opens, but the live panels stay empty.

**Expected behaviour:** the Overview page shows a green "Everything is working" verdict, and Live Telemetry shows the
node's Tx power, signal strength, delivery success and response time updating every few seconds. Changing Tx power
shows a progress card until the node reconnects and confirms the new value.

## 5. Assumptions and Constraints
- Live data needs the hardware above and a Linux machine running `cpcd`/`wsbrd`.
- The node's Tx power is applied when it (re)joins the network, so a change takes roughly 20–60 s.
- Node distance and line-of-sight are entered by the user; real readings only train the AI after a true distance is set.
- The Tx Power & Routing Studio charts and the starting dataset of the AI Optimizer are simulated
  (`Code/backend/experiment_results.csv`, generated by `generate_mock_data.py`); the Overview, Live Telemetry,
  Campus Map and connection status use real measurements.

## 6. Results and Status
- Border router and node set up, joined and verified (see presentations).
- Live monitoring dashboard working with real data, including remote Tx power control.
- Campus deployment, data collection and final analysis are the remaining steps.

## 7. AI Usage Declaration
The code in the `Code/` folder was generated by an AI assistant (Claude, via Claude Code) following our
instructions. We reviewed it, ran it on our hardware, and tested and verified that it works as described.
The prompts were our own task instructions to the assistant (for example: build the dashboard, connect it to the
border router and node, add Tx power control, the campus map, the guide and the presentation viewer).

## 8. References
- Silicon Labs, Wi-SUN Linux Border Router with CPCd over UART: https://docs.silabs.com/wisun/latest/wisun-linux-border-router/cpcd-uart-with-wsbrd
- Silicon Labs `wisun-br-linux`: https://github.com/SiliconLabs/wisun-br-linux
- Silicon Labs Simplicity Studio / Wi-SUN SDK example projects (RCP, Node Monitoring)
