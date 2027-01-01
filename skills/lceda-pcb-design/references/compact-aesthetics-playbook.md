# Compact High-Density & Industrial PCB Aesthetics Playbook (`lceda-pro` v0.4.0)

Canonical reference for board-architecture decisions, dimensional DFM values, compact layout, aesthetics, and verified JLCEDA Pro v4.1.148+ API behavior. Other skills and repo rules should link here instead of restating numeric layout targets.

Load this playbook whenever designing compact (`<= 50×50 mm`), dual-sided, Wi-Fi/BLE + audio, or dense QFN/USB-C boards.

## 0. Board Architecture Exit Conditions

- Choose **2-layer, single-sided** for low-pin-count/simple boards, hand-solder prototypes, low assembly cost, or when through-hole access and reworkability matter more than routing density.
- Choose **4-layer `JLC04161H`** when dense routing, high-speed/reference-plane needs, or RF/EMI constraints justify the added layer and fabrication cost. Four layers do not by themselves justify dual-sided SMT.
- Ask only when the tradeoff cannot be inferred from the stated electrical, mechanical, assembly, or cost constraints. Otherwise document the chosen stackup and why it fits.
- Use `0603` for hand-solder/rework-friendly builds; use `0402` when automated SMT and density justify it. Confirm component power, voltage, and thermal margins before compacting packages.
- Numerical stackup, via, clearance, routing, grid, and silkscreen values in this document are the canonical defaults. Apply only the relevant rows and preserve stricter design-specific limits.

### Canonical Electrical and Fabrication Defaults

| Profile | Stackup / copper | Routing defaults | Via defaults | Use and limits |
| --- | --- | --- | --- | --- |
| **2L standard** | 1.6 mm FR-4, 1 oz outer copper | Signal nominal 8 mil; 6 mil spacing target, 4 mil absolute escape floor | 12/24 mil drill/diameter | Simple or hand-solder boards. Size power traces from current, temperature rise, and copper geometry; do not apply signal defaults to high-current nets. |
| **4L `JLC04161H`** | 1.6 mm, 1 oz outer / 0.5 oz inner; Top–GND–PWR–Bottom | 5–6 mil nominal signal; 4 mil fine-pitch escape; 0.09 mm minimum line and **Track-to-Track** clearance | 8/18 mil drill/diameter, dog-bone fanout, no via-in-pad on this free-fab profile | Use when routing density or reference planes justify the added layers. Check the current fabrication profile before release. |

These are baseline profile values, not substitutes for load calculations or high-speed design. Derive power widths from current and thermal limits. Derive differential impedance from the selected stackup calculator. Keep pad-to-pad, track-to-hole, drill-to-copper, slot, and copper-to-edge clearances at their labeled rule-table defaults unless the fabrication rule explicitly permits a change. The `apply_4layer_jlc_rules.js` script changes only the Track-to-Track cell to the 0.09 mm floor.

`apply_4layer_jlc_rules.js` also has an explicit 2L standard preset. Pass `layers: 2` or `layers: 4`; the script does not infer or silently force the stackup. The 2L preset is a starting point only and still needs current fabricator constraints and net-specific electrical sizing.

### Unspecified Board Outline and Pre-Route Compactness Gate

When the user has not specified an outline, estimate the first board-area target from the summed placed-component projection area (include package/courtyard bounds and note that dual-sided component areas are summed across both faces):

| Architecture | Initial area target | Review if empty board area exceeds |
| --- | ---: | ---: |
| 4L dual-sided | `1.2–1.6 × A_comp` | 25% |
| 4L single-sided | `1.6–2.0 × A_comp` | 25% |
| 2L single-sided | `1.7–2.1 × A_comp` | 35% |

Use a first-pass aspect ratio around `1.2:1–1.5:1`, then reserve real space for edge connectors, antenna keepout, controls, and mounting holes. `100 × 100 mm` is a fabrication limit, never a default target. These area ratios are planning estimates: enclosures, displays, thermal requirements, antenna clearance, and connector geometry take precedence.

After placement and a save that refreshes the actual component bounds, derive `[minX,minY,maxX,maxY]` from placed courtyard/package geometry. Start with a `1.0–1.5 mm` edge allowance plus separately sized mounting-hole corners; draw/review the outline before routing. If the first compact outline produces unresolved ratlines or via congestion, expand by about `2 mm` per edge and retry at most two or three times, recording each attempt. Do not keep retrying without changing an evidenced constraint.

---

## 1. Compact Form-Factor & Dual-Sided "Micro-Storage" Playbook

### Area Budget Formulas

| Board Architecture | Target Board Area Formula | Empty Wasteland Limit | Reference Example |
| --- | --- | --- | --- |
| **4-Layer Dual-Sided Consumer** | **1.2×–1.6×** of Top major-component footprint area (or exact mating display/enclosure size) | **<= 20%** | `36–40 × 32–34 mm` for ESP32-S3 + INMP441 + MAX98357A + USB-C + 8P LCD |
| **4-Layer Single-Sided Compact** | **1.6×–2.0×** of total footprint area | **<= 25%** | `46–50 × 38–42 mm` |
| **2-Layer Single-Sided Standard** | **1.7×–2.1×** of total footprint area | **<= 30%** | Simple MCU + USB + headers |

Balanced density is mandatory across all four quadrants—never leave "one side crammed with routing collisions, other side empty desert".

### Top vs. Bottom Role Split (Dual-Sided Micro-Storage)

- **Top (Front / User-Facing)**: Core MCU/RF module (`ESP32-S3-WROOM-1`), edge connectors (`USB-C`, speaker header, display header), MEMS microphone acoustic inlet, primary UI indicators.
- **Bottom (Back / High-Density SMT)**: LDO / synchronous buck, Class-D audio amp, ESD diode array, tactile buttons (`RST`/`BOOT`/`WAKE`), and all `0402`/`0603` passives tucked cleanly directly beneath the MCU/module footprint.
- **Mechanical Safety**: Never place heavy/tall components or hot power inductors directly back-to-back across opposite faces where board thickness or thermal coupling conflicts with enclosure clearance.

### Compact Package Downsizing Table

Proactively downsize bulky packages when compactness is requested or board target is `<= 50×50 mm`:

| Function | Avoid (Bulky Default) | Prefer (Compact SMT-Ready) | Space Saved |
| --- | --- | --- | --- |
| **Passives (R / C)** | `0805` / `0603` (for dense boards) | **`0402`** JLCPCB Basic Parts (use `0603` only for hand-solder prototypes or >10µF bulk caps) | ~55% area |
| **3.3 V LDO** | `SOT-223` (`AMS1117-3.3`) | **`SOT-23-5` / `DFN-4`** (`ME6211C33`, `AP2112K-3.3`, or `SY8089` buck for >600 mA) | ~75% area |
| **Tactile Switches** | Large `6×6 mm` TH buttons | Compact `3×4 mm` / `3×2.5 mm` SMD side/top switches | ~60% area |
| **Board-to-Wire** | `2.54 mm` headers (unless display-mating) | `PH2.0` / `GH1.25` / `SH1.0` SMD right-angle connectors | ~40–65% area |

### Acoustic & RF Physical Isolation

- **Microphone vs. Speaker/Amp**: Place MEMS mic (`INMP441`) and Class-D amp/speaker (`MAX98357A` / `SPK`) on **opposite diagonal corners** to maximize acoustic path separation and prevent feedback/啸叫 and Class-D switching coupling. Keep a copper-free ring (no pour, no solder mask blockage) directly beneath bottom-port acoustic holes (`Ø0.8–1.0 mm` NPTH).
- **RF Antenna Keepout**: Place Wi-Fi/BLE PCB meander antenna at the top or corner edge with a **100% copper-free keepout across ALL copper layers** (Top, Inner1, Inner2, Bottom)—no pours, no traces, no vias, no components.

---

## 2. Industrial PCB Aesthetics Checklist (Phil's Lab & Robert Feranec Standards)

Beauty in PCB design is engineering discipline made visible. Verify every item below:

1. **Dual-Grid Discipline & Polarity Uniformity**
   - Snap ICs and connectors to a **`50 mil`** grid; snap passives to a **`20–25 mil`** grid.
   - Group related resistors/capacitors into crisp aligned rows or matrices with identical orientation (`0°` or `90°`), uniform pitch, and consistent Pin-1 / cathode / `+` polarity direction.
2. **Routing Harmony & Layer Bias**
   - **Orthogonal layer bias**: `Top = Horizontal`, `Bottom = Vertical` (with short local jumps as needed).
   - **Clean angles only**: short `45°` miters (`7–15 mil` chamfer in dense areas, `20–40 mil` in open aisles) or smooth arcs. **Zero `90°` corners, zero acute angles, zero long cross-board diagonal slashes.**
   - **Parallel evenly-spaced buses**: route `SPI`, `I2C`, `I2S`, and `USB D+/D-` as tightly coupled parallel bundles with aligned bend points.
   - **Stepped trace widths**: `4.0 mil` fine-pitch neck-down at `0.5 mm` pad exits → `5.5–8 mil` standard signal → `12–30 mil` power trunks.
   - **Solid reference planes**: keep `Inner1 (GND)` unbroken beneath high-speed/USB/I2S/RF signals to preserve low-impedance return paths.
3. **Orderly Via Geometry**
   - **Thermal vias**: arrange QFN/module EPAD ground vias in a symmetrical `3×3` or `4×4` geometric matrix.
   - **Bus transition vias**: align layer-change vias in clean straight or staggered rows—never randomly scattered.
   - **Perimeter GND stitching vias**: evenly spaced grid (`3–5 mm` pitch) around board edges and antenna keepout border.
   - **Shared GND vias**: allowed in ultra-dense passive clusters to preserve routing channels without blocking signal escapes.
4. **Silkscreen "Three-No Rule" + Industrial Finish**
   - **No pad/via/slot overlap**, **no text trapped under component bodies**, **no colliding characters**.
   - Uniform font: `25–35 mil` (`0.65–0.90 mm`) height, `4–5 mil` (`0.10–0.15 mm`) stroke; max **two readable orientations** (left-to-right horizontal, bottom-to-top vertical).
   - On ultra-compact boards, hide cramped `0402`/`0603` refdes rather than piling text up—keep Pin-1 dots and polarity marks (`+`, cathode bars) crisp and visible.
   - **Always add functional pin labels** beside headers/buttons (`GND 3V3 SCK MOSI RES DC CS BLK`, `RST`, `BOOT`, `WAKE`, `SPK+`, `SPK-`) plus board title, actual dimensions/layer badge, and revision (for example `Board / W×H 2L or 4L / Rev 1.0`).
   - **Physical finish**: rounded board corners (`R1.5–R2.0 mm`); recommend matte black solder mask + ENIG immersion gold for sleek commercial aesthetics.

---

## 3. JLCPCB 4-Layer Free-Fab (`JLC04161H-3313/7628`) & Deterministic Routing Engine Spec

### JLCPCB 4-Layer Free-Fabrication Limits

| Parameter | Limit / Default | Free-Fab Note |
| --- | --- | --- |
| **Board Size** | `<= 100 × 100 mm` (aim `<= 50 × 50 mm` for compact builds) | Required for JLCPCB free prototype coupon (`<= 5 pcs`) |
| **Stackup** | `JLC04161H-3313` or `-7628` (`1.6 mm`, outer `1 oz`, inner `0.5 oz`) | Order: `Top (Sig) - Inner1 (GND) - Inner2 (PWR) - Bottom (Sig)` |
| **Min Trace / Clearance** | **`3.5 mil (0.09 mm)`** floor (`4.0 mil` fine-pitch escape, `5.0–6.0 mil` nominal) | Prefer `>= 4.0 mil` where space allows for higher yield |
| **Vias (Dog-Bone Fanout)** | **`0.20 mm (8 mil)` drill / `0.45 mm (18 mil)` outer diameter** | Standard free-fab minimum |
| **Via Tenting / Plugging** | **Free epoxy-plugged vias (`过孔塞油`)** on 4-layer JLCPCB | Prevents solder wicking and exposed-copper bridges |
| **Via-in-Pad (`盘中孔`)** | **DISALLOWED on 4-layer free-fab** (paid surcharge on 4L; free only on 6L+) | Use **dog-bone fanout** beside pads instead of dropping vias on SMD pads |
| **Impedance Control** | Use JLCPCB online calculator against `JLC04161H` for 90 Ω USB / 50 Ω RF | Note: strict impedance test certification is a paid option |

### Deterministic 4-Step Routing Algorithm Spec (ZERO Auto-Router)

1. **Staggered Fine-Pitch Escape Fanout (`4.0 mil`)**: For `0.5 mm` pitch `USB-C` and `QFN` pads, emit staggered straight-out escape stubs (`24–46 mil`, alternating lengths per pin index) at `4.0 mil` width *before* pathfinding so neighboring pins never wall each other in.
2. **Strict Obstacle-Respecting Orthogonal A***:
   - Fine grid (`5–6 mil`). In 2L mode the search layers are `Top` and `Bottom`; in 4L mode it searches `Top`, `Inner1`, `Inner2`, and `Bottom`, with through-via transitions and layer-aware occupancy/clearance. All four copper layers must be activated before routing. Each signal pair is assigned to traverse one inner layer; assignments alternate between Inner1 and Inner2 (a lone pair must traverse both). Review per-layer track counts after routing; the clean gate fails if either inner layer has no signal tracks.
   - Dedicated `viaBlock` exclusion map around all TH pads, mounting slots, acoustic holes, RF keepout, and placed vias (`>= 26–34 mil` center-to-center guard).
   - Real footprint-aware pad half-extents (`hw`, `hh`).
   - **Permanently lock unused `__NONET__` pads as `-1` obstacles**—never allow a track to graze an unconnected IC pin.
   - **NO relaxed pad-grazing retry pass**: if a route blocks, widen the aisle, stagger escape lengths, or shift the blocking component instead of forcing DRC violations.
   - Apply short `45°` miters (`7–12 mil`) on every interior right-angle bend and remove collinear redundant vertices.
3. **Dedicated Plane Via Drops**: For every `+3V3` and `GND` SMD pad, drop a short stub + local via straight down into `Inner2 (+3V3)` or `Inner1 (GND)` respecting `viaBlock`. Connect QFN/module EPADs and USB shell ground pads explicitly.
4. **Safe Multi-Layer Polygon Pours**: Build pour boundary polygons that explicitly cut out **BOTH** the full RF antenna keepout (`Y >= antenna_bottom` across all 4 layers) **AND** mechanical `USB-C` mounting slot regions (`Slot Region`), preventing pour-to-slot DRC errors.

---

## 4. Verified JLCEDA Pro v4.1.148+ API Gotchas

- **`batchSearchDevices` omits `libraryUuid`**: Fetch the system library UUID via `await eda.lib_LibrariesList.getSystemLibraryUuid()` before passing `{ uuid, libraryUuid }` to `sch_PrimitiveComponent.create(...)`. Always filter out community pseudo-parts matching `/^C99\d{7,}$/`.
- **Dual-sided placement & stale pad coordinates**: Flip components to Bottom layer with `await eda.pcb_PrimitiveComponent.modify(id, { layer: 2, x, y, rotation })`. **Always call `await eda.pcb_Document.save()` before `pcb_PrimitivePad.getAll()`** so pad coordinates reflect the new layer/rotation/position.
- **4-Layer stackup activation**: `await eda.pcb_Layer.setTheNumberOfCopperLayers(4)` activates copper layers `1` (Top), `15` (Inner1), `16` (Inner2), and `2` (Bottom).
- **Updating DRC rule limits safely**: Read `const { config } = await eda.pcb_Drc.getCurrentRuleConfiguration()`, mutate in place, and commit via `await eda.pcb_Drc.overwriteCurrentRuleConfiguration(config)` (pass `config`, NOT the outer `{ config, name }` wrapper):
  - Track min width: `config.Physics.Track.copperThickness1oz.form.data[layerKey].minValue = 0.09`
  - Via min sizes: `config.Physics['Via Size'].viaSize.form.viaInnerdiameterMin = 0.20`, `viaOuterdiameterMin = 0.45`
  - Safe spacing: in v4.1.148+, `config.Spacing['Safe Spacing'].copperThickness1oz` is a labeled `row`/`column` matrix under `tables`. Change only the `Track`-to-`Track` cell to `0.09 mm`; preserve pad, hole, drill, slot, and edge clearances. For 2 oz copper, explicitly select `copperThickness2oz` and keep its profile separate.
- **Copper pour rebuild**: Always call `await pour.rebuildCopperRegion()` immediately after `eda.pcb_PrimitivePour.create(...)` so copper regions materialize and DRC/ratlines reflect actual connectivity.
- **Board outline layer**: Always draw board outlines on layer `11` (`BOARD_OUTLINE`) using `eda.pcb_PrimitivePolyline.create('', 11, polygon, 10, false)` — never `pcb_PrimitiveLine`.
- **No `getState_Size()` on pads — use `getState_Pad()` + `getState_Hole()`**: `PCB_PrimitivePad` exposes `getState_Pad()` returning `["RECT", w, h, r]`, `["OVAL", w, h]`, `["ELLIPSE", w, h]`, or `["POLYGON", [x1, y1, "L", x2, y2, ...]]`. Rotate `RECT`/`OVAL`/`ELLIPSE` extents by `getState_Rotation()`.
- **`ELLIPSE`/`OVAL` mixed-unit TH pad quirk (v4.1.148)**: Through-hole pads can return `["ELLIPSE", 1.524, 60]` (`1.524 mm = 60 mil`) or `["OVAL", 1.2, 70.9]` (`1.2 mm = 47.24 mil`) where `shape[1]` is in mm while `shape[2]` is in mil. Guard with `if ((kind === 'ELLIPSE' || kind === 'OVAL') && rw > 0 && rw < 6 && rh >= 15) rw *= 39.3700787;` and union TH bboxes with `holeBox` inflated by `+10 mil` annular ring.
- **`waitForDocumentReady` requires 2 arguments**: Call `await eda.dmt_EditorControl.waitForDocumentReady(docUuid, timeoutMs)` — passing only `timeoutMs` throws `INVALID_PARAM`.
- **Pure in-memory Rip-up & Retry (zero zombie primitives)**: Run A\* routing and Rip-up & Retry entirely in JS memory (`fixedLines`/`fixedVias` + `activePairs`), and call `pcb_PrimitiveVia.create` / `pcb_PrimitiveLine.create` once after convergence so deleted rip-up attempts never leave overlapping ghost traces or duplicate vias.
- **2L/4L spacing table & `SOT-23-6` center pins**: `config.Spacing['Safe Spacing'].copperThickness1oz.tables["1"].content` stores the actual clearance matrix (`Track↔Track = 0.102 mm / 4.0 mil`, `Track↔Pad = 0.152 mm / 6.0 mil`, `Pour = 0.254 mm / 10.0 mil`, `Hole = 0.176 mm / 6.93 mil`). On `0.95 mm` pitch `SOT-23-6` (`USBLC6-2SC6`), include the part in `finePitchBoxes` (`4.0 mil` straight escape) so adjacent `padHalo`s don't seal the center `+5V`/`GND` pins.
