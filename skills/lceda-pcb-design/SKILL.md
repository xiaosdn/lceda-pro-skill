---
name: lceda-pcb-design
description: End-to-end schematic capture, modular PCB layout, JLCPCB DFM/SMT design rules, zero-DRC closure, and manufacturing package export (Gerber, BOM, CPL, STEP) for JLCEDA Pro (`lceda-pro`). Use when designing a circuit, laying out or routing a PCB, running ERC/DRC, or preparing files for JLCPCB fabrication and SMT assembly. 中文触发词：嘉立创EDA、原理图、PCB布局、正交布线、铺铜、丝印、打样、嘉立创规则。
---

# JLCEDA Pro Schematic-to-Fabrication Workflow

Turn natural-language hardware requirements into a clean, manufacturable, zero-DRC JLCEDA Pro project ready for JLCPCB fabrication and SMT assembly.

## Phase 1: Architecture & Schematic Capture

1. **Freeze Spec Before Drawing**
   - Write down the power tree (input voltage -> regulators -> rails & current budget), MCU/IC pin allocation table, and key interfaces (USB, UART, I2C, SPI, ADC, RF) before placing parts.
   - Confirm verified LCSC C-numbers using `lceda-bom-sourcing`.
2. **Modular Schematic Drawing Standard (Human-Engineered Orthogonal Wiring — NO "Net-Port Soup")**
   - **Partition into spaced horizontal/vertical functional bands** (e.g., `1. Power Input & Protection` → `2. Charger / Regulator` → `3. Core IC / MCU / Oscillator` → `4. Output / Peripherals`), each titled with a clean `eda.sch_PrimitiveText` section header.
   - **Signal & Current Flow Convention**: Arrange components for **left-to-right signal flow** and **top-to-bottom current flow** (`+V` rail at top → load/LED/pull-up → transistor/IC → `GND` at bottom). Rotate passives/LEDs/MOSFETs so pins naturally face their connected rails instead of twisting wires around bodies.
   - **Real Orthogonal Wires First (`eda.sch_PrimitiveWire.create(pts, net)`)**: Connect all components inside each functional block with continuous, clean orthogonal green wires. Pass the net name directly on `eda.sch_PrimitiveWire.create(pts, net)` rather than spamming detached stubs.
   - **NEVER Spam Giant Diamond `NetPort`s (`createNetPort`)**: Do **not** attach `createNetPort` symbols onto adjacent pins inside the same sheet/block (they overlap symbol outlines and produce unreadable "net-port soup"). Reserve `createNetPort` strictly for true cross-sheet or hierarchical interfaces.
   - **Power & Ground Flag Hygiene**: Place `Power` flags (`+5V`, `+3V3`, `VBAT`) pointing **UP** (`rotation = 0`) above supply buses, and `Ground` flags (`GND`) pointing **DOWN** (`rotation = 0`) below return pins (only invert `180°` for top-edge shield pins when clear of overhead buses). Keep generous spacing so no upper `GND` flag collides with a lower `Power` flag, no designator/value text overlaps another symbol, and no horizontal bus cuts across unrelated pins (e.g., USB-C top shell `GND` pins).
   - **Standardize Net Naming**: Uppercase, consistent rails (`GND` not mixed with `gnd`), explicit functional names (rename auto-generated `$1Nxx` nets), avoid trailing indices like `P1_1` that can collide into `P1_1(1)` when duplicated.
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
| [apply_4layer_jlc_rules.js](./scripts/apply_4layer_jlc_rules.js) | Applies an explicit 2L or 4L rule preset (1 oz or 2 oz); only changes labeled track fields and the Track-to-Track cell; unsupported schemas return `ok:false` with field diagnostics | `layers` (required: `2` or `4`), `copperThicknessOz`, `minTrackMm`, `minViaHoleMm`, `minViaDiaMm`, `minSpacingMm` |
| [route_ortho_astar.js](./scripts/route_ortho_astar.js) | Layer-aware orthogonal A* over Top/Inner1/Inner2/Bottom in 4L mode; requires every signal pair to route on an assigned inner layer, models through-via transitions, and checks clearance on every copper layer. 2L mode stays Top/Bottom. Reports per-layer track counts and fails the clean gate if either inner layer has no signal tracks. | `layers` (required), `boardWidth`, `boardHeight`, `grid`, `viaHole`, `viaDia`, `planeNets`, `netOrder`, `netWidths`, `antennaKeepout`, `slotKeepouts`, `finePitchBoxes`, `maxRipupRounds`, `pourPours` |
| [drc_diagnose_and_fix.js](./scripts/drc_diagnose_and_fix.js) | Legacy filename: optionally imports schematic changes and rebuilds pours, then diagnoses DRC violations and ratlines. It does **not** repair violations or route nets; independent stages report errors separately. | `syncNetlist`, `rebuildPours` |
| [verify_netlist_parity.js](./scripts/verify_netlist_parity.js) | Activates the matching schematic and PCB, exports both JLCEDA netlists, and compares selected components' supplier parts and pin nets (then restores the PCB tab) | `boardName`, `componentRefs`, `expectedNets` |
| [silkscreen_tidy.js](./scripts/silkscreen_tidy.js) | Hides cramped passive refdes, normalizes rotation, clamps/nudges text bounding boxes using explicit board bounds, and places functional labels | `boardBounds` (`[minX,minY,maxX,maxY]`) or `boardWidth`/`boardHeight`, `margin`, `fontSize`, `lineWidth`, `hidePassiveRefdes`, `keepoutBoxes`, `labels` |
| [capture_2d_3d.js](./scripts/capture_2d_3d.js) | Captures and validates 2D image data; optional 3D RayTracer render is opt-in and reports render/dispose failures separately | `include3D` (default `false`), `width`, `height`, `timeoutMs` |
| [export_fab_pack.js](./scripts/export_fab_pack.js) | After independent review, checks DRC and ratlines, then exports Gerber ZIP, BOM CSV, CPL CSV, optional STEP/PDF into a verified project subdirectory; refuses overwrite. Manufacture APIs are version-sensitive/Beta. | `boardName`, `outputDir` (required), `includeBom`, `includePnp`, `includeStep`, `includePdf` |

## Phase 2: Compact Floorplanning & Manual-Grade Rule-Driven Routing (NO Auto-Router)

> **Reference Playbook**: For compact (`<= 50×50 mm`), dual-sided, Wi-Fi/BLE + audio, or dense QFN/USB-C builds, read [compact-aesthetics-playbook.md](./references/compact-aesthetics-playbook.md) for area formulas, Phil's Lab / Robert Feranec aesthetics checklists, JLCPCB `JLC04161H` limits, deterministic fine-pitch routing specs, and verified JLCEDA Pro v4.1.148+ API gotchas.

1. **Floorplan from actual constraints**: estimate board area from real footprint bounds, preserve mechanical and antenna clearances, separate noisy/hot and sensitive parts, and align related passives. Use stackup, grid, area, via, and silkscreen defaults in the [canonical playbook](./references/compact-aesthetics-playbook.md); do not duplicate numeric rule tables here.
2. **Choose 2L/4L and packages without a forced upgrade**: use 2L single-sided for simple low-pin-count or hand-solder/low-cost builds. Use 4L when routing density, reference-plane, impedance, or RF constraints justify it. Select 0402/0603 and dual-sided placement from assembly, rework, enclosure, and thermal constraints.
3. **Manual-grade routing (no auto-router)**: never call `autoRouting` / `startAutoRouting`. Route from saved live pad coordinates with `route_ortho_astar.js`. On 4L, the search state includes all four copper layers and transitions through legal through-via candidates; every signal pair is assigned an Inner1 or Inner2 routing obligation, and the result must show tracks on both inner layers. On 2L, only Top/Bottom are available. If a net cannot be connected without violating obstacles, report the failure and adjust layout or constraints rather than relaxing clearance. Take widths, clearances, grid, and via defaults from the canonical playbook or an explicit project override.
4. **Copper and silkscreen**: preserve RF antenna and mechanical slot keepouts on every applicable copper layer. Rebuild pours after edits. Keep text off pads, vias, slots, and covered body areas; include functional pin and polarity labels where space permits.
5. **Zero-DRC & Aesthetic Review Gate (2D + 3D)**
   - Run [silkscreen_tidy.js](./scripts/silkscreen_tidy.js) to hide cramped passive refdes, normalize rotations to `0°/90°`, clamp/nudge labels out of pads/slots/edges, and stamp crisp functional pin labels + title/revision.
   - Run [drc_diagnose_and_fix.js](./scripts/drc_diagnose_and_fix.js) (`rebuildPours: true`) until **0 errors** and **0 unrouted nets** remain (review every warning).
   - **2D + 3D Aesthetic Review**: run [capture_2d_3d.js](./scripts/capture_2d_3d.js) and archive only images actually returned and inspected. Review 3D height/overhang when a 3D render is available. Score five dimensions (each /2, total /10). **Pre-fab gate: ≥7.5/10 and zero confirmed Blockers, DRC errors, and ratlines. Excellence target: ≥8.5/10.**
     1. **Compactness & Quadrant Balance** (tight area target, no empty wasteland)
      2. **Grid Alignment & Polarity Uniformity** (canonical grid defaults, crisp passive arrays)
     3. **Trace Flow & Bus Parallelism** (clean H/V + short `45°`/arcs, zero long diagonals or spaghetti)
     4. **Via Geometry** (orderly thermal matrices, aligned bus transitions, uniform edge stitching)
     5. **Silkscreen Polish** (Three-No rule, readable functional labels, board title/Rev)
   - Fix confirmed Blockers before manufacturing export. Treat 7.5–8.49 as a passing baseline only when all electrical and DFM gates are clear; label any missing visual or manufacturing evidence explicitly.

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

`export_fab_pack.js` provides a guarded convenience path for Gerber/BOM/CPL/STEP/PDF. First verify each manufacture API signature with the installed client's `doc api`; the APIs are version-sensitive and may be Beta. Its export result is not a substitute for reviewing BOM/CPL contents, the independent hardware review, or fabricator-specific acceptance.
