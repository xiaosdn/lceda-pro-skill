---
name: lceda-pcb-design
description: End-to-end schematic capture, modular PCB layout, JLCPCB DFM/SMT design rules, zero-DRC closure, and manufacturing package export (Gerber, BOM, CPL, STEP) for JLCEDA Pro (`lceda-pro`). Use when designing a circuit, laying out or routing a PCB, running ERC/DRC, or preparing files for JLCPCB fabrication and SMT assembly.
---

# JLCEDA Pro Schematic-to-Fabrication Workflow

Turn natural-language hardware requirements into a clean, manufacturable, zero-DRC JLCEDA Pro project ready for JLCPCB fabrication and SMT assembly.

## Phase 1: Architecture & Schematic Capture

1. **Freeze Spec Before Drawing**
   - Write down the power tree (input voltage -> regulators -> rails & current budget), MCU/IC pin allocation table, and key interfaces (USB, UART, I2C, SPI, ADC, RF) before placing parts.
   - Confirm verified LCSC C-numbers using `lceda-bom-sourcing`.
2. **Modular Schematic Hygiene (No "Net-Label Soup")**
   - Partition schematics into clear functional blocks: Power Input & Protection, Regulators, MCU/Core, Peripherals/Sensors, Connectors/Debug.
   - Route clean orthogonal wires inside each block; use net labels only for inter-block connections, rails (`+5V`, `+3V3`, `GND`), and buses.
   - Standardize net naming: uppercase, consistent rails (`GND` not mixed with `gnd`), avoid trailing indices like `P1_1` that can collide into `P1_1(1)` when duplicated.
3. **Mandatory Electrical Safeguards**
   - Decoupling capacitors (typically 100nF + bulk 4.7uF–10uF) on every power pin/rail.
   - I2C pull-ups (typically 2.2k–4.7k), reset pull-up/RC, boot pin strapping, USB-C CC1/CC2 5.1k pull-downs (for UFP/sink), ESD protection on external connectors.
   - No floating input pins; explicitly mark unused pins as NC where appropriate.
4. **Schematic ERC Gate**
   - Run ERC and resolve all single-node nets, unconnected inputs, duplicate designators, and power-pin conflicts before syncing to PCB.

### Built-In Script Toolkit (`./scripts/`)

Reuse these parameterized async JLCEDA Pro scripts via `lceda-pro invoke --session <id> --code-file "<script>" --args '{...}'` (or paste into MCP `invoke`) instead of rewriting routing/tidy/capture boilerplate from scratch:

| Script | Purpose | Key `--args` Parameters |
| --- | --- | --- |
| [apply_4layer_jlc_rules.js](./scripts/apply_4layer_jlc_rules.js) | Activates 4-layer stackup (`1, 15, 16, 2`) and applies JLCPCB 1 oz free-fab DRC rules (`0.09 mm` track/gap, `0.20/0.45 mm` via) | `layers`, `minTrackMm`, `minViaHoleMm`, `minViaDiaMm`, `minSpacingMm` |
| [route_ortho_astar.js](./scripts/route_ortho_astar.js) | Deterministic 2L/4L orthogonal A* router with staggered `4.0 mil` fine-pitch escapes, locked `__NONET__` pads, `viaBlock` map, **Rip-up & Retry**, plane via drops, and antenna/slot cutout pours (**NO auto-router, NO relaxed pad-grazing**) | `boardWidth`, `boardHeight`, `grid`, `viaHole`, `viaDia`, `planeNets`, `netOrder`, `netWidths`, `antennaKeepout`, `slotKeepouts`, `finePitchBoxes`, `maxRipupRounds`, `pourPours` |
| [drc_diagnose_and_fix.js](./scripts/drc_diagnose_and_fix.js) | Optional netlist import & pour rebuild, groups DRC violations by type with exact `(x, y)` coordinates + object IDs, and dumps full ratlines; outputs separate import-request/result flags | `syncNetlist`, `rebuildPours` |
| [verify_netlist_parity.js](./scripts/verify_netlist_parity.js) | Activates the matching schematic and PCB, exports both JLCEDA netlists, and compares selected components' supplier parts and pin nets (then restores the PCB tab) | `boardName`, `componentRefs`, `expectedNets` |
| [silkscreen_tidy.js](./scripts/silkscreen_tidy.js) | Automates Three-No silkscreen cleanup via `PCB_PrimitiveAttribute.modify` (hides cramped `R/C` refdes, normalizes rotation to `0°/90°`, clamps/nudges out of keepout boxes) and places functional labels | `boardWidth`, `boardHeight`, `margin`, `fontSize`, `lineWidth`, `hidePassiveRefdes`, `keepoutBoxes`, `labels` |
| [capture_2d_3d.js](./scripts/capture_2d_3d.js) | Captures 2D canvas render PNG + optional 3D `PCB_RayTracerEngine.exportImage` PNG (disposes raytracer cleanly in `finally`) | `include3D`, `width`, `height`, `timeoutMs` |

## Phase 2: Compact Floorplanning & Manual-Grade Rule-Driven Routing (NO Auto-Router)

> **Reference Playbook**: For compact (`<= 50×50 mm`), dual-sided, Wi-Fi/BLE + audio, or dense QFN/USB-C builds, read [compact-aesthetics-playbook.md](./references/compact-aesthetics-playbook.md) for area formulas, Phil's Lab / Robert Feranec aesthetics checklists, JLCPCB `JLC04161H` limits, deterministic fine-pitch routing specs, and verified JLCEDA Pro v4.1.148+ API gotchas.

1. **Senior-Engineer Compact Floorplanning (No Oversized Boards or Empty Wasteland)**
   - **Size the board tightly from real footprint bboxes**:
     - **4-layer dual-sided micro-storage** (default for dense/Wi-Fi+audio/screen-backed consumer boards): target **`1.2×–1.6×`** of Top major-component footprint area (empty wasteland `<= 20%`, e.g., `36–40 × 32–34 mm` for ESP32-S3 + audio + display).
     - **Single-sided compact** (`2L` or `4L`): target **`1.7×–2.1×`** of total footprint area (empty wasteland `<= 30%`, balanced density across all quadrants—never "one side crammed, other side empty").
   - **Auto-Select 4-Layer + Dual-Sided Micro-Storage**: For Wi-Fi/BLE + audio, dense QFN/USB-C, or screen-backed pocket boards, default to a **4-layer stackup (`Top-GND-PWR-Bottom`)** and place MCU/module + edge connectors + mic on **Top** while tucking LDO/buck, audio amp, ESD, switches, and `0402`/`0603` passives cleanly behind the MCU on **Bottom** (avoid opposing heavy/hot components).
   - **Compact Package Downsizing**: On `<= 50×50 mm` builds, prefer `0402` passives (when SMT-assembled) and `SOT-23-5`/`DFN` LDOs or bucks (`ME6211`/`AP2112K`/`SY8089`) over bulky `SOT-223` (`AMS1117`).
   - **Acoustic & RF Physical Isolation**:
     - Place **Microphone (`INMP441` / MEMS)** and **Speaker Amp (`MAX98357A` / `SPK`)** on **opposite diagonal corners** (maximize physical separation to prevent acoustic feedback / 啸叫 and Class-D noise coupling). Keep bottom-port MEMS acoustic holes copper-free.
     - Place **Wi-Fi/BLE antenna** at top/corner edge with **100% copper-free keepout across ALL copper layers** (or overhanging the board edge).
   - **Dual-Grid Alignment & Polarity Uniformity**: Snap ICs/connectors to **`50 mil`** grid and passives to **`20–25 mil`** grid; align passive arrays into crisp straight rows/columns with **uniform orientation** (`0°` or `90°`, Pin-1/cathode/`+` polarity facing the same direction). Place decoupling caps `<= 2 mm` from IC power pins with a dedicated GND via beside the cap's GND pad.
   - **Clean Silkscreen (Three-No Rule + Functional Labels)**:
     - **NEVER overlap pads, vias, or mounting slots**, **NEVER trap text under component bodies**, and keep text colliding-free in max **2 readable orientations** (`L→R` horizontal, `B→T` vertical). Hide cramped `0402`/`0603` refdes rather than piling text up.
     - Always add crisp **functional pin labels** next to headers/buttons (`GND 3V3 SCK MOSI RES DC CS BLK`, `RST`, `BOOT`, `WAKE`, `SPK+`, `SPK-`) plus board title, size/layer badge, and revision (`Rev 1.0`).
   - **Orderly Via Aesthetics**: Arrange QFN/module EPAD thermal vias in a symmetrical `3×3` or `4×4` matrix, align bus transition vias in rows, and place perimeter GND stitching vias on a clean geometric grid—never scatter vias randomly.
2. **Auto-Apply Built-In Default Design Rules (Zero User Setup Required)**
   - **Do NOT ask the user to configure routine DRC/routing parameters.** Automatically apply this hardcoded JLCPCB-ready rule profile at the start of every PCB layout (override only if the user explicitly specifies custom constraints such as high-voltage creepage, > 5 A high current, or 50 Ohm RF):

   | Rule Category | Default Hardcoded Value (Auto-Apply) |
   | --- | --- |
   | **Board Stackup** | **2-layer** 1.6 mm FR-4 1 oz for simple boards; **auto-upgrade to 4-layer `JLC04161H-3313/7628`** (`Top-GND-PWR-Bottom`, `<= 100×100 mm` free-fab, outer `1 oz` / inner `0.5 oz`) for Wi-Fi/BLE + audio, USB HS, dense QFN, or `<= 50×50 mm` compact builds |
   | **Net Class: `PWR_MAIN`** (`VIN`, `VBUS`, `+12V`, `+5V`, motor/high-current rails) | Width: **30 mil (0.762 mm)** (2L) / **12–20 mil** or inner plane (4L) (or >= 40 mil pour if > 2 A); Clearance: **8 mil (0.20 mm)** (fine-pitch exit **4.0 mil**); Multi-via transition (>= 2 vias) |
   | **Net Class: `PWR_LOGIC`** (`+3V3`, `+1V8`, `VDD`, `VDDA`) | **Dedicated `Inner2` solid plane** on 4-layer (short local via drops); on 2-layer: **20 mil (0.508 mm)** (min 15 mil into tight pins), Clearance: **6 mil (0.152 mm)** |
   | **Net Class: `GND`** (`GND`, `AGND`, `PGND`) | Solid **`Inner1` + Bottom/Top** copper pours; Thermal relief spokes >= **10 mil**; Clearance to pour: **8 mil (0.20 mm)**; Stitching vias: **3–5 mm** grid along perimeter & return paths |
   | **Net Class: `DIFF_90`** (USB `D+`/`D-`, differential pairs) | Width/Gap: **8 mil / 6 mil** (2L) or **JLCPCB `JLC04161H` 90 Ω** preset (4L); Length mismatch <= **1 mm**; Unbroken GND plane beneath; Max **0–2 vias** |
   | **Net Class: `ANALOG_CLK`** (XTAL, ADC, op-amp, feedback `FB`) | Width: **8 mil (0.20 mm)** (6 mil dense 4L); Clearance: **10 mil (0.254 mm)**; Shortest direct route, isolated from SW/Class-D switching nodes, guard GND ring for crystals |
   | **Net Class: `SIGNAL_STD`** (UART, I2C, SPI, I2S, GPIO) | **2L**: **8 mil** nominal / **6 mil** clearance (floor **4 mil**); **4L compact (`JLC04161H`)**: **5.0–6.0 mil** nominal / **4.0 mil** fine-pitch escape (absolute floor **3.5 mil / 0.09 mm**) |
   | **Vias & Fanout (Free-Fab)** | **2L standard**: `0.30 / 0.60 mm` (`12 / 24 mil`); **4L compact**: **`0.20 / 0.45 mm` (`8 / 18 mil`)** with **free epoxy-plugged vias (`过孔塞油`)**. Use **dog-bone fanout** — **NO Via-in-Pad (`盘中孔`) on 4-layer free-fab** (paid on 4L; free only on 6L+) |
   | **Copper-to-Edge / Keep-Out** | Copper >= **0.35 mm (14 mil)** from board outline; SMT parts >= **1.5–2.0 mm** from edge (**>= 3.0 mm** on V-cut edges); Keep antenna zone 100% copper-free on **all** layers; cut out **USB-C mounting slot regions** from pours |
   | **Board Outline & Mechanics** | Corner fillet: **R1.5–R2.0 mm**; M3 mounting holes: **3.2 mm NPTH** with **6.0 mm** courtyard keep-out (when mounting holes are included) |
   | **Silkscreen** | Font height: **25–35 mil (0.65–0.90 mm)**, stroke width: **4–5 mil (0.10–0.15 mm)**; Max 2 readable orientations; **0 overlap** on pads/vias/slots or under bodies; Mandatory Pin-1 dot, polarity marks, and functional pin labels |
   | **Routing Geometry & Finish** | **Short `45°` miters or smooth arcs only** (0 right angles / acute angles, 0 long diagonal slashes); **Teardrops enabled** on pads & vias where supported; Remove isolated copper islands; recommend matte black + ENIG for flagship look |
3. **Manual-Grade Precision Routing (STRICTLY NO AUTO-ROUTER)**
   - **NEVER use `autoRouting` / `startAutoRouting`** — built-in auto-routers produce ugly long diagonal shortcuts, erratic detours, and fine-pitch clearance collisions.
   - Always `save()` after moving/flipping components, then query exact pad `(x, y, layer, net)` coordinates and route deterministically via `PCB_PrimitiveLine` + `PCB_PrimitiveVia` using disciplined orthogonal routing channels (**Top = Horizontal / local short hops**, **Bottom = Vertical / cross-zone trunks**).
   - **Staggered fine-pitch escape fanouts (`4.0 mil`)**: exit `0.5 mm` pitch pads (`USB-C`, `QFN`) straight out with alternating escape lengths (`24–46 mil`) at **`4.0 mil`** before starting pathfinding or widening power tracks.
   - **Strict obstacle-respecting `5–6 mil` orthogonal A***: build a fine `5–6 mil` obstacle grid using real footprint pad half-extents, a dedicated **`viaBlock`** guard map around TH pads/slots/acoustic holes/placed vias, and **lock unused `__NONET__` pads as permanent `-1` obstacles**. **NO relaxed pad-grazing pass** — if blocked, widen the aisle, stagger escapes, or shift components rather than forcing clearance errors.
   - **No long diagonal slashes**: use clean **horizontal/vertical trunks with short `45°` miters (`7–15 mil` dense / `20–40 mil` open) or smooth arcs** — never slash a long `45°` diagonal line across open board space. Zero `90°` or acute corners.
   - Route strictly in priority order: **(1) Critical Power & Hot Loops -> (2) Crystal & Analog -> (3) Differential Pairs (USB D+/D- tightly coupled parallel) -> (4) Parallel Signal Buses (SPI/I2C/I2S evenly spaced bundles) -> (5) Control/Key Signals -> (6) Local `+3V3`/`GND` Plane Via Drops + Multi-Layer Safe Copper Pours (cutting out BOTH RF antenna keepout AND USB-C mounting slot zones)**.
   - **Zero unrouted ratlines**: every net must be 100% connected before finishing.
4. **Zero-DRC & 5-Dimension Aesthetic Score Gate (2D + 3D)**
   - Run [silkscreen_tidy.js](./scripts/silkscreen_tidy.js) to hide cramped passive refdes, normalize rotations to `0°/90°`, clamp/nudge labels out of pads/slots/edges, and stamp crisp functional pin labels + title/revision.
   - Run [drc_diagnose_and_fix.js](./scripts/drc_diagnose_and_fix.js) (`rebuildPours: true`) until **0 errors** and **0 unrouted nets** remain (review every warning).
   - **Mandatory 2D + 3D Aesthetic Polish Pass**: run [capture_2d_3d.js](./scripts/capture_2d_3d.js), save base64 PNGs to disk, and inspect **both 2D and 3D raytracer renders** via `read_file` (checking visual polish plus 3D component height & double-sided opposition). Score across 5 dimensions (each /2, total **/10**, **target >= 8.5/10**):
     1. **Compactness & Quadrant Balance** (tight area target, no empty wasteland)
     2. **Grid Alignment & Polarity Uniformity** (`50/25 mil` grid, crisp passive arrays)
     3. **Trace Flow & Bus Parallelism** (clean H/V + short `45°`/arcs, zero long diagonals or spaghetti)
     4. **Via Geometry** (orderly thermal matrices, aligned bus transitions, uniform edge stitching)
     5. **Silkscreen Polish** (Three-No rule, readable functional labels, board title/Rev)
   - Fix any weak dimension before invoking `hardware-reviewer` for independent pre-fab & aesthetic sign-off prior to manufacturing export.

## Live Board Repair & Evidence Refresh

When repairing an existing board, verify each reported defect against the **active saved project**, not only the last screenshot or audit:

1. Reuse the open session and confirm the active project/PCB tab. Read live component, pad, attribute, region, and pour state before editing. The session can be live even when `session list` reports `path: null`.
2. **RF antenna keepout:** inspect region geometry on every copper layer. Confirm it covers the complete antenna/meander and feed zone and carries no-fill, no-wire, and no-pour constraints (plus no-inner-layer constraints when applicable). Rebuild pours on affected layers, then inspect a fresh 2D image. A polygon merely drawn on a mechanical layer is not proof of copper clearance.
3. **Series protection:** verify the fuse's real LCSC part and current ratings; confirm it exists in both schematic and PCB, and inspect the PCB pad nets to prove the intended input-to-load series path (for example `VBUS_RAW -> F1 -> +5V`). If the schematic netlist cannot be read or parity cannot be checked, report that limitation instead of treating board pads alone as schematic verification.
4. **Connector silkscreen:** obtain pad numbers and coordinates from the live component API. Place one short centered label per pad, check text width against pitch, move the reference designator away from labels/pads, and visually inspect a fresh export. A long label string centered over the connector can still be offset by a full pin pitch.
5. Run [verify_netlist_parity.js](./scripts/verify_netlist_parity.js) for affected parts (for a fuse, pass expected input and output pin nets), then save edits, rebuild pours, and run a fresh detailed DRC plus ratline query. Interpret the returned DRC counts and state; do not trust a stale editor DRC panel. `syncImportSucceeded` describes only a schematic-change import, not electrical parity.
6. Replace the case's 2D/3D evidence and DRC JSON from that same saved state. Re-run the hardware review after visual or electrical changes; invalidate any earlier score. Update README and acceptance status in the same pass, leaving unresolved checks explicit.

## Phase 3: Manufacturing Release Package

Confirm with the user before final release export, then generate and verify on disk:
- **Gerber + Drill (`.zip`)**
- **BOM (`.csv`/`.xlsx`)** with LCSC C-numbers, designators, values, and footprints
- **Pick-and-Place / CPL (`.csv`)** with rotation/side checked
- **3D STEP (`.step`)** (optional, for enclosure/mechanical fit checks)
- **PDF Schematic & Top/Bottom Assembly Drawings**
