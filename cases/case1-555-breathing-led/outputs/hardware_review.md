# Independent Pre-Fabrication Hardware Audit — Case 1 (Li-ion Type-C 555 Breathing LED Board)

**Reviewed Artifacts**
- 2D PCB Render: [pcb_2d.png](pcb_2d.png)
- DRC Report: [drc_report.json](drc_report.json) (`drcTotal: 0`, `ratlineCount: 0`, `rebuiltPours: 4`, `drcState: "passed"`)
- Netlist Parity Report: [netlist_report.json](netlist_report.json) (`componentCount: 19`, `passed: true`, 0 pin mismatches)

**Board Summary:** `35.0 × 25.0 mm` (`1378 × 984 mil`, `875 mm²`), 4-layer FR-4 1 oz `JLC04161H` (`Top=1`, `In1_GND=15`, `In2_GND=16`, `Bot_GND=2`), single-sided Top SMD assembly, 100% deterministic orthogonal A* routing (`8/18 mil` vias, `5.0 mil` signal, `10.0 mil` power).

---

## 1. BLOCKERS (Must fix before fabrication)

- **[B-01] `U2` (`NE555DR`, `C7593`) — Supply Voltage Below Datasheet Minimum**
  - **Net / File:** `VBAT` → `U2.4` (`RESET`), `U2.8` (`VCC`) in [netlist_report.json](netlist_report.json)
  - **Failure Mechanism:** TI `NE555DR` (bipolar) specifies a minimum operating supply of **`4.5 V`** (`4.5–16 V`). Single-cell Li-ion `VBAT` runs **`3.0–4.2 V`**. Even at 100% full charge (`4.20 V`), `U2` operates **`0.30 V` below minimum spec**; at nominal `3.7 V` it is **`0.80 V` below spec** (and **`1.50 V` below spec** at `3.0 V`). Oscillation, threshold accuracy, and startup are unguaranteed across temperature and silicon lots.
  - **Fix:** Replace `NE555DR` with a pin-compatible low-voltage **CMOS 555** timer (e.g., `TLC555CDR` rated `2.0–15 V`, or `LMC555CM` rated `1.5–15 V`), and verify its LCSC C-number and footprint before export.

- **[B-02] `Q1` (`S8050`, `C727135`) + `LED2` (Blue `0603`, `C72041`) + `R5` (`100 kΩ`) — Zero Turn-On Headroom & RC Ramp Stall**
  - **Net / File:** `TIMING` → `Q1.1` (B), `VBAT` → `Q1.3` (C), `LED_A` → `Q1.2` (E) → `LED2` → `LED_K` → `R6` (`100 Ω`) → `GND` in [netlist_report.json](netlist_report.json)
  - **Failure Mechanism (Headroom):** In a 555 astable oscillator, `TIMING` ramps between `1/3 VBAT` and `2/3 VBAT`. With `Q1` wired as an NPN emitter-follower (`V_E = V(TIMING) - V_BE`, assuming `V_BE ≈ 0.65 V`):
    - At `VBAT = 4.2 V`: `V(TIMING)max = 2.80 V` → `V(LED_A)max = 2.15 V` vs `LED2` `Vf ≈ 2.8 V` (typ. Everlight `19-217/BHC-ZL1M2RY/3T`, 2.7–3.1 V) → **`-0.65 V` deficit**.
    - At `VBAT = 3.7 V`: `V(TIMING)max = 2.47 V` → `V(LED_A)max = 1.82 V` → **`-0.98 V` deficit**.
    - At `VBAT = 3.3 V`: `V(TIMING)max = 2.20 V` → `V(LED_A)max = 1.55 V` → **`-1.25 V` deficit**.
    - Even if powered from `5.0 V`, `2/3 × 5.0 - 0.65 = 2.68 V < 2.8 V` (`-0.12 V` deficit). **`LED2` will stay dark** (no visible breathing).
  - **Failure Mechanism (Base-Current Loading):** Near the upper `2/3 VBAT` trip point, `R5 = 100 kΩ` supplies only **`(4.2 - 2.8) / 100 kΩ = 14 µA`** (or `12.3 µA` at `3.7 V`). If a lower-`Vf` LED is substituted to fix the headroom issue at `5 mA` with `S8050` (`h_FE ≈ 200`), base draw is **`I_B ≈ 25 µA > 14 µA`**, stalling the RC ramp below `2/3 VBAT` so the oscillator locks steady ON.
  - **Fix:** Replace the single-BJT emitter-follower with a high-impedance buffer (e.g., low-`Vgs(th)` N-MOSFET / op-amp voltage-to-current stage) OR change topology to **CMOS 555 PWM / low-side NMOS driver (`AO3400A`)** switching `LED2` directly from `VBAT` (or `+5 V` boost), keeping `R6` sized for desired peak `I_LED` (`(4.2 - 2.8) / 100 Ω ≈ 14 mA` max on full cell; verify dimming linearity across discharge). If retaining an emitter-follower, you must both lower `R5` (e.g., `10 kΩ`, `C3 = 100 µF` so `I_charge ≈ 140 µA >> I_B`) or add a Darlington/MOSFET stage **and** use a rail ≥ `4.8–5.0 V` for blue `LED2` or switch to a low-`Vf` red LED (still marginal at `3.7 V`!).

- **[B-03] `F1` (`0805L050WR`, `C207022`) — PTC Hold Current Under-Rated for `600 mA` Charge Current**
  - **Net / File:** `VBUS_RAW` → `F1` → `+5V` → `U1.4`/`U1.8`; `R3` (`2 kΩ`, `C22975`) on `U1.2` (`PROG`) in [netlist_report.json](netlist_report.json)
  - **Failure Mechanism:** `TP4056` fast-charge current with `R3 = 2 kΩ` is **`I_CHG = 1200 V / 2000 Ω = 600 mA`**. Littelfuse `0805L050WR` (`C207022`) is rated **`I_hold = 500 mA`** (`I_trip = 1.0 A`, `V_max = 6 VDC`) at 20 °C, and thermal derating at 40–60 °C (sitting directly adjacent to a hot linear charger `U1`) reduces hold current further to **`~350–420 mA`**. Under normal CC charging, `F1` runs above its rated hold current and risks nuisance tripping, resistance drift, or intermittent cycling.
  - **Fix:** Either increase **`R3` to `3.0–3.9 kΩ`** (`I_CHG ≈ 308–400 mA`, which also cuts `TP4056` thermal dissipation roughly in half!) **OR** upgrade `F1` to a **`750 mA–1.0 A` hold** SMD PTC fuse (verified LCSC part) and widen `+5V`/`VBUS_RAW` traces accordingly.

- **[B-04] `LED1` (`C2286`) & `LED2` (`C72041`) — Pin 1 / Pin 2 Polarity Conflict Requires Pre-Fab Footprint Verification**
  - **Net / File:** `LED1`: `"1":"$1N32", "2":"CHRG_N"`; `LED2`: `"1":"LED_A", "2":"LED_K"` in [netlist_report.json](netlist_report.json) and outline marks in [pcb_2d.png](pcb_2d.png)
  - **Failure Mechanism:** In `netlist_report.json`, **both LEDs route the Anode-side net to Pin 1 and Cathode-side net to Pin 2**. However, standard EasyEDA/LCSC library bindings for **both `C2286` (KT-0603R)** and **`C72041` (19-217/BHC-ZL1M2RY/3T)** map **`Pin 1 = Cathode (-)` and `Pin 2 = Anode (+)`** (consistent with cathode chamfer markings visible on the **right** side of `LED1` in `pcb_2d.png` while `R4` connects to its **left** pad). If Pin 1 is Cathode on the actual bound footprints, **both `LED1` and `LED2` will be reverse-biased and fail to illuminate**.
  - **Fix:** Open the exact `C2286` and `C72041` Symbol/Footprint pad definitions and JLCPCB CPL 3D orientation preview; confirm physical cathode mark aligns with `CHRG_N` (`LED1`) and `LED_K` (`LED2`). Swap pins in the schematic symbol if inverted and add explicit `A`/`K` or `+`/`-` silkscreen marks outside both LED bodies.

---

## 2. WARNINGS (Strongly recommended)

- **[W-01] `U1.9` (`EP`, `TP4056` Exposed Thermal Pad) — Zero Thermal Vias**
  - **Location:** `U1` center pad (`9 GND`) in [pcb_2d.png](pcb_2d.png)
  - **Risk:** At `600 mA` charging a depleted Li-ion cell (`3.0–3.3 V`), linear dissipation in `U1` is **`(5.0 - 3.3) × 0.6 = 1.02 W`** (up to `1.2 W` at `3.0 V`). `pcb_2d.png` shows a solid copper `EP` pad with **zero internal thermal vias** to `In1_GND`/`In2_GND`/`Bot_GND`, choking heat transfer and triggering early thermal foldback / heating nearby `F1` and `C1`/`C2`.
  - **Fix:** Lower charge current via `R3 = 3.0–3.9 kΩ` **and** add an orderly array of thermal vias connecting `EP` to all GND planes (use **flanking dog-bone `0.20/0.45 mm` free plugged vias** directly touching the pad perimeter/expanded copper wings to stay on JLCPCB's 4-layer free-fab tier without paying for 4L via-in-pad / `盘中孔`).

- **[W-02] No ESD / TVS Protection on `USB1` (`VBUS_RAW`, `CC1`, `CC2`)**
  - **Risk:** External Type-C plug hot-plug transients and ESD strikes connect directly to `F1`, `R1`/`R2`, and `U1`.
  - **Fix:** Place a `5 V` TVS diode (e.g., `SMBJ5.0A` / `SOD-323` `ESD5V0` array) at `VBUS_RAW` immediately behind `USB1` and optional low-cap ESD diodes on `CC1`/`CC2`.

- **[W-03] No Reverse-Polarity Protection on `J1` (`VBAT`, `C131337`)**
  - **Risk:** Commercial 2-pin JST PH Li-Po packs have **no universal `+`/`-` pinout standard**. Plugging a reversed pack directly into `J1` will immediately destroy `U1` (`TP4056`) and poses a Li-ion short/venting hazard.
  - **Fix:** Add a low-`Rds(on)` P-MOSFET ideal/reverse-polarity guard or clearly document/silkscreen the matching wire color (`RED +` / `BLK -`) right beside `J1` (existing `+`/`-` silkscreen is good).

- **[W-04] `U1.1` (`TEMP`) Tied Directly to `GND` — Battery Temperature Cutoff Disabled**
  - **Risk:** Standard hobby shortcut, but provides zero over-/under-temperature charge suspension (`0–45 °C`). Acceptable only if intentionally omitting an NTC thermistor pack; document clearly if used with unprotected cells.

- **[W-05] `U1.4` (`VCC`) Missing Local `100 nF` High-Frequency Decoupling**
  - **Location:** `U1` (`+5V` net has only `C1` `10 µF`)
  - **Fix:** Add a `100 nF` (`0402`/`0603`) ceramic decoupling cap directly across `U1.4` (`VCC`) and `U1.3` (`GND`) alongside `C1`.

- **[W-06] Power Trace Width (`10 mil`) Marginal for `600 mA` & Verify Inner-Layer `VBUS_RAW` Path**
  - **Location:** `VBUS_RAW`, `+5V`, and long bottom `VBAT` trace in [pcb_2d.png](pcb_2d.png)
  - **Risk:** `10 mil` (`0.254 mm`) on 1 oz outer copper carries `600 mA` with `~18–20 °C` rise (IPC-2221). Also verify the `VBUS_RAW` segment leaving `USB1` toward `F1` is full power width on its inner/bottom layer and not necked to `5 mil` over a long run.
  - **Fix:** Widen `VBUS_RAW`, `+5V`, and `VBAT` trunks to **`15–20 mil`** (`0.38–0.51 mm`) or use short Top-layer copper pours between `USB1 → F1 → U1 → J1`.

- **[W-07] Verify Inner GND Reference Plane Continuity Under `U2`**
  - **Location:** Faint olive/inner-layer trace visible running vertically underneath `U2` in [pcb_2d.png](pcb_2d.png)
  - **Risk:** Low impact for a low-frequency 555 circuit, but routing non-GND signals on `In1_GND` (`15`) or `In2_GND` (`16`) breaks the claimed solid inner GND planes. Confirm routing is restricted to `Top`/`Bot` (or document which layer carries that jumper).

- **[W-08] Silkscreen Defects — Trapped `U2` Label, Missing Passive Designators, Tight Labels**
  - **Location:** [pcb_2d.png](pcb_2d.png)
  - **Findings:**
    - **`U2`** text sits directly inside the IC body outline (100% hidden once soldered).
    - **All 11 passive designators (`R1–R6`, `C1–C5`) are missing** from silkscreen, hindering assembly verification, rework, and debugging.
    - **`PTC`** (`F1`), **`CHRG`** (`LED1`), and **`USB1`** (near bottom shield slot) sit tightly against footprint outlines/copper clearances.
    - **`LED1`/`LED2`** lack explicit `A`/`K` or `+`/`-` labels.
    - Verify font size/stroke of bottom badge (`555 LED 4L JLC04161H / 35x25mm Rev 1.0`) is ≥ `0.8 mm` height / `0.15 mm` stroke for legible JLCPCB printing.

- **[W-09] `J1` (`C131337`) Is Through-Hole & `LED2`/`USB1`/`F1` May Be Extended Parts**
  - **Risk:** `J1` (`B2B-PH-K-S`) requires hand/wave soldering (adds THT assembly cost/lead time if ordering JLCPCB PCBA). Extended parts add `$3` feeder fees each; verify live stock and Basic/Preferred status at order time (also check `Q1` `S8050` for a JLCPCB Basic equivalent).

---

## 3. Info Notes

- **[I-01]** `U1.6` (`STDBY#`) left NC — valid electrically; no full-charge green indicator LED present.
- **[I-02]** `USB1` `D+`/`D-`/`SBU` pins (`A6/A7/A8/B6/B7/B8`) left NC — valid for power-only 5 V sink.
- **[I-03]** `U2.7` (`DISCH`) left NC — valid for 50% duty-cycle astable configuration driven from `U2.3` (`OUT`) via `R5`.
- **[I-04]** Net `$1N32` (`R4` ↔ `LED1`) is an auto-generated name; rename to `CHRG_LED_A` for schematic clarity.
- **[I-05]** No mechanical mounting holes (e.g., M2) present on the `35 × 25 mm` outline; confirm enclosure retention relies on edge slots/adhesive.
- **[I-06]** `ESP32-S3`, `LCD_BLK`, UART/I2C/SPI/crystal/SWD guardrails: N/A (not present on this board).

---

## 4. PASS CHECKLIST

- [x] **Schematic ERC clean:** `sch_Drc.check(true, true) === false` (0 errors).
- [x] **PCB DRC clean:** `drcTotal: 0`, `ratlineCount: 0`, `rebuiltPours: 4`, `drcState: "passed"` ([drc_report.json](drc_report.json)).
- [x] **Netlist parity clean:** `19/19` components passed, 0 pin mismatches ([netlist_report.json](netlist_report.json)).
- [x] **USB-C sink CC resistors:** Independent `R1` (`5.1 kΩ`, `C23186`) on `CC1` (`A5`) and `R2` (`5.1 kΩ`, `C23186`) on `CC2` (`B5`) to `GND`.
- [x] **`TP4056` core wiring:** `U1.4` (`VCC`) & `U1.8` (`CE`) tied to `+5V`, `U1.3` & `U1.9` (`EP`) tied to `GND`, `U1.5` (`BAT`) tied to `VBAT`, `C1`/`C2` `10 µF` decoupling present.
- [x] **`NE555` control bypass:** `U2.5` (`CONT`) bypassed via `C5` (`100 nF`) to `GND`; `U2.4` (`RESET`) tied high to `VBAT`.
- [x] **Real LCSC C-numbers:** All 19 BOM items carry valid LCSC C-numbers (zero placeholder `C99xxxxxxx` parts).
- [x] **Manual-grade routing:** 100% deterministic orthogonal A* routing (zero auto-router), clean `45°` miters, zero `90°`/acute corners, zero diagonal slashes.
- [x] **JLCPCB 4L free-fab vias:** `8/18 mil` (`0.20/0.45 mm`) vias used throughout (no paid 4L via-in-pad).
- [x] **Orderly perimeter stitching:** 14 evenly spaced GND stitching vias around all four edges.
- [x] **Board identification & polarity:** Single horizontal silkscreen orientation (0°), `USB-C 5V`, `J1` `-`/`+`, `U1`/`U2`/`J1` Pin-1 dots, and `555 LED 4L JLC04161H / 35x25mm Rev 1.0` badge present.

---

## 5. Aesthetics & Compactness Score: **6.4 / 10**

| Dimension | Score | Notes |
|---|---:|---|
| 1. Compactness / Balance | **1.2 / 2.0** | `875 mm²` board vs `~206 mm²` major component body area (`~4.2×`, above the `1.7–2.1×` single-sided and `1.2–1.6×` 4L dual-sided targets). Noticeable open copper wasteland in upper-left, lower-middle, and upper-right zones; left-to-right signal flow is logical. |
| 2. Grid Alignment | **1.3 / 2.0** | Functional zoning (`USB1 → U1 → U2 → Q1/LED2`) is clean, but `U1`/`U2` centers are staggered vertically and passives mix horizontal/vertical orientations without strict row/column snap alignment. |
| 3. Trace Flow & Bus Parallelism | **1.6 / 2.0** | Crisp orthogonal H/V runs with `45°` miters, zero ratlines, zero spaghetti. Minor deductions for `10 mil` power trunk width, inner-layer trace jog beneath `U2`, and unverified `VBUS_RAW` inner-layer segment width. |
| 4. Via Geometry | **1.4 / 2.0** | Excellent 14 evenly spaced perimeter stitching vias and free-fab `8/18 mil` drills. Major deduction for **zero thermal vias** on `U1.9` (`EP`) and irregular GND-via clustering next to `USB1` pads. |
| 5. Silkscreen Polish | **0.9 / 2.0** | Single readable orientation (0°) and crisp board badge, but **`U2` label is trapped under the body**, **all 11 passive designators (`R1–R6`, `C1–C5`) are missing**, `PTC`/`CHRG`/`USB1` sit tight against outlines/slots, and `LED1`/`LED2` lack `A`/`K` markings. |
| **Total** | **6.4 / 10** | Below the `8.0 / 10` sign-off bar. |

### Concrete Tightening & Polish Actions (to reach ≥ 8.5 / 10)
1. **Tighten board outline** from `35 × 25 mm` to **`~28 × 20 mm`** (pull `U1`, `J1`, `U2`, and `Q1`/`LED2` closer along a uniform horizontal midline; eliminate lower-middle and upper-right copper voids).
2. **Snap passives onto an aligned `0.5 mm` grid** (consistent orientation around `U1` and `U2`, matching `R1`/`R2` stack cleanliness).
3. **Add thermal + via hygiene:** place flanking free plugged GND thermal vias around `U1.9` (`EP`) (or `3×3` matrix if authorizing paid 4L `POFV`), and align `USB1` GND fanout vias into a clean straight column.
4. **Widen power trunks** (`VBUS_RAW`, `+5V`, `VBAT`) to **`15–20 mil`** and confirm zero signal splits inside `In1_GND`/`In2_GND`.
5. **Fix silkscreen completely:** move `U2` outside the IC body, restore/place all 11 passive designators (`R1–R6`, `C1–C5`) at `0.8 mm` height, nudge `PTC`/`CHRG`/`USB1` clear of pads/outlines, and add `A`/`K` (or `+`/`-`) marks beside `LED1`/`LED2`.

---

## 6. Manufacturing Readiness

**NOT READY FOR FABRICATION.**
- **Exported & Verified:** `pcb_2d.png`, `drc_report.json`, `netlist_report.json`.
- **Missing Deliverables (must export and inspect after blocker fixes):**
  - **Gerber / Drill (`RS-274X` + Excellon)** — unverified solder-mask expansion, paste aperture (`U1.9` EP windowing), board edge routing, and Type-C NPTH drill slots.
  - **BOM CSV** — unverified final LCSC stock, unit pricing, Basic vs Extended feeder fee count.
  - **CPL (Pick-and-Place CSV)** — **mandatory** to verify rotation/pin-1 orientation for `USB1`, `U1`, `U2`, `Q1`, `LED1`, and `LED2` against JLCPCB SMT preview.
  - **3D Render PNG (`capture_2d_3d.js`) & STEP (`AP214`/`AP242`)** — unverified component heights, `USB1` overhang depth past board edge, `J1` plug-insertion clearance, and 3D silkscreen readability.

---

## VERDICT

### **`FAIL (BLOCKERS PRESENT)`**

Resolve **`B-01`** (swap `NE555DR` for CMOS 555 rated for Li-ion `VBAT`), **`B-02`** (fix `Q1`/`LED2` blue LED headroom deficit and `R5` base-current loading), **`B-03`** (align `F1` PTC hold rating vs `R3` charge current), and **`B-04`** (verify/correct `LED1`/`LED2` Pin 1/2 polarity vs `C2286`/`C72041`), then address thermal vias (`W-01`), silkscreen polish (`W-08`), and board tightening (`6.4/10` → `≥8.5/10`) before exporting Gerber/BOM/CPL/3D/STEP for final pre-fab sign-off.
