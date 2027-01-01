# Independent Pre-Fabrication Hardware Audit — Case 1 Rev 1.1 (Li-ion Type-C 555 Breathing LED)

**Target:** `30.0 × 20.0 mm` (`1181 × 787 mil`, `600 mm²`), 4-layer `JLC04161H` FR-4 1 oz, 20 components (Top-side only)
**Artifacts Verified:** [pcb_2d.png](pcb_2d.png), [drc_report.json](drc_report.json), [netlist_report.json](netlist_report.json), [fab_export_report.json](fab_export_report.json), [Case1_555_Rev1_1_BOM.csv](fab/Case1_555_Rev1_1_BOM.csv), [Case1_555_Rev1_1_CPL.csv](fab/Case1_555_Rev1_1_CPL.csv)

---

## Rev 1.0 Defect Closure Verification

| ID | Verification Result | Evidence |
|---|---|---|
| **B-01** (`U2` CMOS 555) | **CLOSED** | `U2` is `LMC555CMX/NOPB` (`C90760`, TI CMOS 555, `1.5–15 V`, `~150 µA`). Verified in BOM, CPL, and `netlist_report.json` (`1=GND, 2/6=TIMING, 3=NE_OUT, 4/8=VBAT, 5=NE_CTRL, 7=NC`). |
| **B-02** (`Q1` + `R6` + `LED2` linear breathing) | **CLOSED** | `Q1` is `AO3400A` (`C20917`, Basic, `1=G=TIMING, 2=S=LED_S, 3=D=LED_K`), `R6=150 Ω` (`C22808`), `LED2=KT-0603R` (`C2286`, `V_f ≈ 1.9 V`). Zero gate-current loading on `100 kΩ / 10 µF` RC node. Math across `VBAT = 3.3–4.2 V` (typ `V_GS ≈ 1.2 V` at a few mA): **4.2 V**: `V_G = 1.40–2.80 V` → `I_LED ≈ 2.3–10.7 mA`, `V_DS,min ≈ 0.70 V > 0`; **3.7 V**: `V_G = 1.23–2.47 V` → `I_LED ≈ 1.2–8.5 mA`, `V_DS,min ≈ 0.53 V > 0`; **3.3 V**: `V_G = 1.10–2.20 V` → `I_LED ≈ 0.3–6.7 mA` (even at worst-case `V_GS = 1.6 V`, `I_peak ≈ 4.0 mA`), `V_DS,min ≈ 0.40 V > 0`. |
| **B-03** (`R3` vs `F1` & `TP4056` thermals) | **CLOSED** | `R3 = 3.9 kΩ` (`C23018`, Basic) sets `I_CHG = 1200 / 3900 = 307.7 mA`. Total input draw (`~321 mA`) sits safely under `F1` (`0805L050WR`, `C207022`, `500 mA` hold). Worst-case `TP4056` dissipation at `VBAT = 3.3 V` is `(4.89 - 3.3) × 0.308 ≈ 0.49 W` (`0.52 W` ideal `5.0 V`), well within ESOP-8 thermal budget. |
| **B-04** (`LED1`/`LED2` polarity) | **CLOSED** | Both `LED1` and `LED2` use `LED0603-R-RD` (`C2286`) at `Rotation = 180°` in `CPL.csv`, placing `Pad 1` (Anode, `-0.851 mm` / `-33.5 mil` from center, square silkscreen, `+` mark) on the **left** and `Pad 2` (Cathode, chamfered silkscreen) on the **right**. Confirmed in `netlist_report.json` (`LED1: 1=CHRG_LED_A, 2=CHRG_N`; `LED2: 1=VBAT, 2=LED_K`) and visually in `pcb_2d.png`. |
| **W-01** (`U1.9 EP` thermal vias) | **PARTIALLY CLOSED** | `U1.9 EP` avoids paid via-in-pad and connects to GND via a flanking via at the top-right corner of `U1` plus nearby GND vias, though thermal spreading relies on a single tightly flanking via (see `W-03`). |
| **W-05** (`C6` 100 nF on `U1.4 +5V`) | **CLOSED** | `C6` (`100 nF`, `C14663`, Basic) added directly adjacent to `U1` on `+5V`/`GND`. |
| **W-06** (Power trunk widths) | **CLOSED** | `+5V` and `VBAT` visibly routed at `~15 mil`; `VBUS_RAW` at `~10 mil`. |
| **W-08** (Silkscreen cleanup) | **PARTIALLY CLOSED** | All 20 designators visible, `U1`/`U2` outside IC bodies, single horizontal orientation, polarity marks & board badge present; however 6 silkscreen-to-feature overlaps remain (see `W-01`). |
| **I-04** (`$1N32` net rename) | **CLOSED** | Renamed cleanly to `CHRG_LED_A` in `netlist_report.json`. |

---

## 1. BLOCKERS (Must fix before fabrication)

**None (0 Blockers).** All 4 Rev 1.0 blockers are closed, DRC reports 0 errors, 0 unrouted ratlines, and 100% schematic-to-PCB netlist parity across all 20 components.

---

## 2. WARNINGS (Strongly recommended)

1. **`W-01` — Silkscreen Overlaps on Via & Component Outlines (`pcb_2d.png`)**
   - **Finding:**
     - The final `E` of the `BREATHE` silkscreen label sits directly on top of a via (`X ≈ 1105 mil, Y ≈ 570 mil`) and will be clipped by the solder-mask opening/drill.
     - Designators `C1`, `C6`, `C5` overlap their own left silkscreen outlines; `Q1` and `J1` overlap their own right silkscreen outlines.
     - The top-right GND flanking via of `U1` sits directly on `U1`'s silkscreen corner.
   - **Fix:** Shift `BREATHE` left by `~25–30 mil`; nudge `C1`, `C6`, `C5` left by `~20 mil`, `Q1` right by `~20 mil`, and `J1` up/inside by `~20 mil`.

2. **`W-02` — Missing VBUS Surge/TVS Clamp & Battery Reverse-Polarity Protection (`USB1`, `J1`)**
   - **Finding:** There is no 5 V TVS diode (e.g., `SMF5.0A` / `PESD5V0S1BL`) on `VBUS_RAW`/`+5V` to clamp USB cable hot-plug inductive ringing (`TP4056` abs max `VCC = 8 V`), and no reverse-polarity protection on `J1` (`B2B-PH-K-S`). Third-party JST-PH LiPo packs frequently ship with inverted red/black wiring, which will immediately destroy `TP4056` and `LMC555`.
   - **Fix:** For Rev 1.2 or production, add a compact `SOD-323`/`DFN1006` 5 V TVS on `VBUS_RAW` and optionally a P-FET (`AO3401A`) or clear silkscreen polarity arrow/box on `J1` (current `-`/`+` silkscreen below `J1` helps mitigate human error).

3. **`W-03` — Sparse Thermal Vias Around `U1.9 EP` (`U1`)**
   - **Finding:** `U1.9 EP` (`TP4056` exposed pad) has only **1** closely flanking GND via (top-right corner) plus a narrow spoke to pin 3 (`GND`), rather than a 3–4 via flanking row. At `~0.49–0.62 W` worst-case dissipation (`308 mA` CC charge), this is survivable on 4L 1 oz copper, but thermal impedance is higher than necessary.
   - **Fix:** Add 2–3 additional flanking GND vias along the bottom/left GND copper next to `U1` (keeping them outside the exposed pad to preserve 4L free-fab compliance).

4. **`W-04` — Minor BOM/CPL Metadata Hygiene (`BOM.csv`, `CPL.csv`)**
   - **Finding:**
     - `U2` has `Comment = "3MHz"` and `Value = "3MHz"` instead of `LMC555CMX/NOPB`.
     - `R3` and `R4` have blank `Value` columns (MPN in `Comment`).
     - `USB1` (`TYPE-C-31-M-12`, `C165948`) is tagged `SMD = "No"` in `CPL.csv` due to its 4 through-hole shield tabs.
   - **Fix:** Populate clean `Value` fields (`3.9kΩ`, `1kΩ`, `LMC555CMX/NOPB`) for human readability; during JLCPCB PCBA upload, confirm `C165948` is matched as SMT (pin-in-paste) and verify its `270°` rotation in JLCPCB's 3D placement preview.

---

## 3. INFO NOTES

- **`I-01` — Breathing Floor at High Battery Voltage (`4.2 V`):** With a low-`V_th` `AO3400A` sample (`V_GS(th) = 0.65 V` min) at `VBAT = 4.2 V` (`V_G,min = 1.40 V`), `LED2` will breathe between `~4.5 mA` and `~12 mA` rather than extinguishing completely at the trough. Typical `V_th = 1.05 V` yields a pleasing `~1–2 mA` to `~10 mA` soft glow.
- **`I-02` — Effective MLCC Bias & Breathing Period:** `C3` (`CL10A106KP8NNNC`, 0603 X5R `10 µF / 10 V`) loses ~20–30% capacitance at `1.2–2.8 V` DC bias (`C_eff ≈ 7–8 µF`), giving an actual breathing period of `~1.0–1.1 s` (vs `1.39 s` nominal) — visually natural.
- **`I-03` — 3D Render Not Provided:** Only `pcb_2d.png` and `Case1_555_Rev1_1.step` (`1,293,754 B`) were supplied; visual 3D clearance inspection (e.g., `J1` vertical header vs `USB1` shell) was verified mathematically via CPL coordinates (`J1` is top-entry vertical, `~4.2 mm` below `USB1` shield tabs, no plug collision) rather than from a rendered 3D PNG.

---

## 4. PASS CHECKLIST

- [x] **DRC & Connectivity:** `0` DRC errors, `0` unrouted ratlines, `4` copper pours rebuilt cleanly (`drc_report.json`).
- [x] **Netlist Parity:** `20/20` components matched between Schematic (`Schematic1_1`) and PCB (`PCB1`), `0` pin mismatches, `0` duplicate designators (`netlist_report.json`).
- [x] **USB-C Compliance:** Independent `5.1 kΩ` pull-downs (`R1`, `R2`, `C23186`) on `CC1`/`CC2`; `500 mA` PTC fuse `F1` (`C207022`) inline on `VBUS_RAW → +5V`.
- [x] **Power Decoupling:** `C1` (`10 µF`) + `C6` (`100 nF`) on `+5V`/`U1.4`, `C2` (`10 µF`) on `VBAT`/`J1`, `C4` (`100 nF`) on `VBAT`/`U2.8`, `C5` (`100 nF`) on `U2.5 CONT`.
- [x] **BOM & LCSC Integrity:** All 14 unique BOM lines / 20 parts have real, verified LCSC C-numbers (9 of 14 line items are JLCPCB Basic Parts); all passive power/voltage ratings are well within margin.
- [x] **Single-Sided SMT & 4L Free-Fab:** All 20 parts on Top layer; `30 × 20 mm` qualifies for JLCPCB 4L promo; zero paid via-in-pad (`盘中孔`).
- [x] **Fab Package Completeness:** `Gerber.zip` (70,706 B), `BOM.csv` (2,284 B, 20 parts), `CPL.csv` (9,778 B, 20 parts, mm), and `STEP` (1,293,754 B) all exported cleanly after 0-DRC preflight.

---

## 5. Aesthetics & Compactness Score: **8.3 / 10**

| Dimension | Score | Notes |
|---|---:|---|
| 1. Compactness & Quadrant Balance | **1.9 / 2.0** | `30 × 20 mm` (`600 mm²`, 31.4% smaller than Rev 1.0); all 4 quadrants evenly utilized, zero wasteland. |
| 2. Grid Alignment | **1.8 / 2.0** | Crisp shared axes (`Y = 12.319 mm` for `USB1/U1/U2/Q1`; `Y = 6.223 mm` for `R3/C5/R5/C3/R6`; `Y = 18.161 mm` for `F1/R4/LED1`; `X = 9.398 / 11.811 mm` columns). |
| 3. Trace Flow & Bus Parallelism | **1.8 / 2.0** | Clean left-to-right functional flow, strict 45° routing, visibly wider `15 mil` power trunks, zero spaghetti. |
| 4. Via Geometry | **1.5 / 2.0** | Clean bottom perimeter stitching row and zero via-in-pad, but sparse `U1.9` flanking vias and 3 asymmetrically clustered vias near `LED2`/`BREATHE`. |
| 5. Silkscreen Polish | **1.3 / 2.0** | Readable horizontal orientation, complete labels & `30x20mm Rev 1.1` badge; penalized for `BREATHE` via clipping and 5 designators overlapping outlines (`C1/C6/C5/Q1/J1`). |
| **Total** | **8.3 / 10** | Exceeds `7.5/10` pre-fab threshold; nudging the 6 silkscreen overlaps + adding 2 `U1` flanking vias would push it to `~9.0/10`. |

---

## 6. Manufacturing Readiness & Verdict

- **Manufacturing Readiness:** Ready for JLCPCB 4-layer (`JLC04161H`) fabrication and Top-side SMT assembly. Confirm `USB1` (`C165948`) rotation (`270°`) and `LED1`/`LED2` (`C2286`, `180°`) polarity in JLCPCB's online 3D SMT placement viewer before checkout.
- **VERDICT:** **`PASS WITH WARNINGS`**
