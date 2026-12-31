## Pre-Fabrication Hardware Audit — Case 2 (XiaoZhi AI Voice Assistant ESP32-S3, 2-Layer)

**Audited Artifacts:**
- [pcb_2d.png](pcb_2d.png) (`54.0 × 44.0 mm`, 2L FR-4, 27 top-side SMD/THT components)
- [drc_report.json](drc_report.json) (`drcTotal: 0`, `drcState: "passed"`, `ratlineCount: 0`, `rebuiltPours: 2`, `synced: false`)
- Cross-checked against `skills/lceda-bom-sourcing/references/golden-blocks-bom.md`
- **3D Render Status:** Unavailable — `PCB_RayTracerEngine` timed out after 90 s in headless mode. Mechanical height/overhang checks (`U1` antenna, `USB1`, `SW1-3`, `J1`, `SPK1`) could not be visually verified in 3D.

---

### 1. BLOCKERS (Must Fix Before Fabrication) — **2**

1. **[RF-01] `U1` (`ESP32-S3-WROOM-1`) antenna keepout zone flooded with copper pour**
   - **Location:** `pcb_2d.png`, `X ≈ 18–35 mm`, `Y ≈ 40.3–44.0 mm` (immediately above Pins 1/40 up to the top board edge).
   - **Failure mechanism:** The module PCB meander antenna overhangs above `Y = 44 mm` by `~3 mm`, leaving `~3.3–3.7 mm` of the `~6.3 mm` antenna keepout region (including the feed/base) directly over FR-4 with **solid `TopLayer` (and likely `BottomLayer`) GND copper pour** underneath. This severely detunes the 2.4 GHz PCB antenna and degrades Wi-Fi/BLE range and throughput.
   - **Concrete fix:** Add an all-layer copper/trace/via keepout cutout polygon covering `X ≈ 16–37 mm`, `Y ≈ 40.3–44.0 mm` (or shift `U1` north so the full keepout hangs off-board, if enclosure allows), rebuild pours on both layers, and re-run DRC.

2. **[PWR-01] Missing `500 mA – 1 A` SMD PTC resettable fuse on `VBUS`**
   - **Location:** `USB1` → `U2` (`AMS1117-3.3`) / `U3` (`MAX98357A`) `+5 V` rail (only `U1-4, USB1, MK1, SPK1, J1, SW1-3, LED1, R1-5, C1-10` = 27 components present; no `F1`).
   - **Failure mechanism:** Zero overcurrent protection on `VBUS` ahead of the 3 W Class-D amp and LDO. A shorted speaker wire or downstream fault draws unrestricted USB host current and risks connector/trace damage.
   - **Concrete fix:** Insert a series `0805`/`1206` `500 mA – 1 A` SMD PTC resettable fuse (verify an in-stock LCSC C-number via live `eda.lib_Device` search) between `USB1` `VBUS` and downstream loads. Consider a Schottky diode if external `+5 V`/`+3V3` back-feed is possible.

---

### 2. WARNINGS (Strongly Recommended) — **11**

1. **[SLK-01 — HIGH] `J1` (8P SPI LCD) pin labels misaligned with physical pads**
   - `pcb_2d.png`, `X ≈ 17.4–35.2 mm`, `Y ≈ 4.3 mm`: The string `GND 3V3 SCK MOSI RES DC CS BLK` is narrower than the `7 × 2.54 mm = 17.78 mm` span and shifted right — **`GND` sits directly over Pin 2** instead of Pin 1, leaving Pin 1 blank and `BLK` left of Pin 8. High risk of off-by-one power miswiring during bring-up. Place 8 individual centered labels aligned to each pad coordinate.

2. **[PWR-02] `U2` (`AMS1117-3.3`, `SOT-223`) MLCC stability, dropout, and thermal margin**
   - Output caps `C3`/`C4` look like low-ESR SMD MLCCs (no tantalum/electrolytic outline or damping resistor), risking `AMS1117` loop oscillation on load transients.
   - `1.1–1.3 V` dropout causes `+3V3` droop if `VBUS` sags to `4.4–4.5 V` during speaker transients.
   - Bare `SOT-223` Pin 4 (`+3V3`) tab has no expanded copper pour/thermal island; `~0.35–0.55 W` continuous (`~0.9 W` TX peak) gives `ΔT ≈ 35–65 °C`. Prefer MLCC-stable `ME6211C33M5G` / `AP2112K-3.3` (`SOT-23-5`) or `SY8089AAAC` buck, or add a small series ESR resistor / tantalum cap and copper pour on `Pin 4`.

3. **[PWR-03] Missing `47–100 µF` bulk cap on shared `+5 V` audio rail & `C8`/`C9` distance from `U3`**
   - `C8` and `C9` (`X ≈ 44.0–46.8, Y ≈ 19.8`) are small `0603`/similar caps placed `~5 mm` north of `U3` (`MAX98357A`, `X ≈ 42.0, Y ≈ 13.5`) with no large bulk capacitor (`47–100 µF`). Peak 3 W bass transients on `8.0 mil` `+5 V` traces can brown out the `ESP32-S3`. Move `U3` decoupling tightly next to `VDD` pins and add a `47–100 µF` bulk cap on `+5 V` near `U3`.

4. **[PWR-04] `U1` `3V3` local decoupling & `C10` placement distance**
   - Only `C5` (`X ≈ 14.1, Y ≈ 35.0`) sits close to `U1`'s left edge (`Pin 2 = 3V3`, `Pin 3 = EN`); confirm `U1` has **both `>= 10 µF` and `100 nF`** immediately beside `Pin 2` (`3V3`).
   - `C10` (`X ≈ 39.3, Y ≈ 4.3`) sits `~20 mm` away from `J1` `Pin 2` (`+3V3`) and `~10 mm` from `U3` — verify its net and add a local `100 nF` right at `J1` `Pin 2` if `C10` is not serving it.

5. **[THM-01] `U3` (`MAX98357A`, `TQFN-16`) lacks clustered thermal via array**
   - Only scattered perimeter vias sit around `U3` (`X ≈ 41.5–44.5, Y ≈ 12.0–15.0`). Add a tight dog-bone/perimeter cluster of free-fab `0.30/0.60 mm` GND vias around `U3` `EPAD` for 2L 1 oz heat spreading.

6. **[DBG-01] No `TXD0` (`GPIO43`) / `RXD0` (`GPIO44`) / `GND` recovery test pads**
   - `U1` Pins 36 (`RXD0`) and 37 (`TXD0`) are left unconnected. Add 3 small edge test pads so firmware that breaks native USB can be recovered without tack-soldering onto castellations.

7. **[SLK-02] Additional silkscreen defects (`U1`, `SW1`/`SW2`, `C1`/`C2`, polarity/Pin-1 marks)**
   - `U1` refdes (`X ≈ 17.5, Y ≈ 43.5`) is clipped by the top board edge / antenna outline.
   - `SW1` (`2.2, 13.7`) and `SW2` (`2.2, 7.1`) touch/crowd the top-left switch pads and outlines.
   - **`C1` refdes is missing/hidden/occluded**; vertical `C2` (`11.9, 13.2`) crowds the `C1`/`C2` body gap.
   - `SPK+/-` above `SPK1` does not identify which pin (`1` vs `2`) is `+` vs `-`.
   - `LED1` lacks a cathode polarity bar/dot.
   - `U3`, `MK1`, and `J1` lack explicit silkscreen Pin-1 dots (or square Pin-1 pad on `J1`).

8. **[SI-01] `BottomLayer` GND plane slitting & missing perimeter stitching via fence**
   - Parallel vertical `BottomLayer` bus trunks (`X ≈ 20–36, Y ≈ 5–33`) cut underneath `U1` and `U2`, and dense tracks leave large `TopLayer` pour voids behind `USB1`/`U4` and around `U3`. Add bridging stitching vias across those return-path splits and a uniform `4–6 mm` pitch perimeter GND stitching ring.

9. **[VER-01] Unverified schematic/BOM values & LCSC manufacturability**
   - Cannot confirm from `pcb_2d.png` + `drc_report.json` alone — verify before fab against BOM/schematic:
     - `U1` `EN` RC network: **`1 µF` (NOT `100 nF`)** + `10 kΩ` pull-up (`R4`/`C5`).
     - `USB1` `CC1`/`CC2`: two **independent `5.1 kΩ`** pull-downs (`R1`/`R2`, never tied together).
     - `R3` LED resistor value (`1–2.2 kΩ`) and `R5` `SD_MODE#` (`10 kΩ` to `+5 V` for mono Left).
     - `J1` `LCD_BLK` current: confirm logic-level enable; if `> 40 mA`, add low-side NMOS (`AO3400A`).
     - `MK1` (`INMP441`): verify center hole is **unplated (`NPTH`) `Ø0.8–1.0 mm`** with `BottomLayer` copper & solder mask pullback clear in Gerber drill/mask layers.
     - Valid, in-stock LCSC `Cxxxxxx` numbers and footprints for all 27 parts (no `C99xxxxxxx` placeholders; Basic-part check).

10. **[DFM-01] `USB1` bottom-right slot corner copper spoke/sliver**
    - At `X ≈ 4.5, Y ≈ 18.0`, a thin red diagonal sliver/thermal spoke touches the bottom-right mounting slot area. Inspect Gerber/copper pour around all 4 slots to confirm clean `Slot Region` isolation and mechanical strength.

11. **[MEC-01] 3D raytracer render unavailable (headless timeout > 90 s)**
    - Cannot visually verify component height clearances, `U1` antenna overhang (`~3 mm` past `Y = 44`), `USB1` left overhang, `J1` header/screen clearance, or `SPK1` plug clearance. Inspect in the interactive 3D viewer or STEP export before ordering enclosures/boards.

---

### 3. INFO — **4**

1. `drc_report.json` reports `"synced": false` — confirm schematic-to-PCB netlist parity (`Update PCB` + fresh ERC) before exporting manufacturing files.
2. Zero corner mechanical mounting holes (e.g., M2/M2.5) on this `54 × 44 mm` board; acceptable for breadboard/snap-fit prototypes, plan mounting for enclosures.
3. Board area ratio is `~2.72×` (`2376 mm²` / `~872 mm²` major components; single-sided compact target is `1.7×–2.1×`). Intentional roomy spacing per user request, but empty copper wastelands in top-right (`SW3`/`LED1`/`R3`), top-left (`MK1`), and bottom-right (`C10`) leave headroom to tighten to `~48 × 38 mm` if desired.
4. `U1` Octal PSRAM pins `GPIO35/36/37` (Pins `28/29/30`) and strapping pins `GPIO3/45/46` (Pins `15/16/26`) appear cleanly unconnected in `pcb_2d.png`.

---

### 4. PASS CHECKLIST

- **DRC & Ratlines:** `0` DRC errors (`drcState: "passed"`), `0` unrouted ratlines, `2` pours rebuilt, `43/43` GND pads connected.
- **Routing Discipline:** 100% deterministic orthogonal A* + `45°` miters (zero auto-router artifacts, no long diagonal cross-board slashes), bus-aligned vertical trunks, short `SPK_P/N` pair (`~4 mm`) and short `USB D+/D-` path (`~8–10 mm`).
- **Diagonal Acoustic Isolation:** `MK1` (`INMP441`, top-left) and `SPK1`/`U3` (bottom-right) separated across opposite corners (`~47.5 mm` center-to-center).
- **2L Free-Fab Vias:** `12/24 mil` (`0.30/0.60 mm`) free vias, zero via-in-pad traps; neat `3×3` segmented `U1` EPAD with peripheral GND drop vias.
- **Core ESD & Pin Guardrails:** `U4` (`USBLC6-2SC6`) positioned directly behind `USB1`; `U1` Pins `28/29/30` (`GPIO35/36/37`) and `15/16/26` (`GPIO3/46/45`) left unconnected.
- **Board Banner & Orientation:** Crisp `XiaoZhi ESP32-S3 2L  54x44mm  Rev 1.0` legend, `MIC`/`BOOT`/`RST`/`WAKE` labels, `U1`/`U4` Pin-1 dots, max 2 silkscreen orientations (`0°`/`90°`).

---

### 5. Aesthetics & Compactness Score: **6.3 / 10**

| Dimension | Score | Notes |
| --- | :---: | --- |
| Compactness & Balance | **1.2 / 2** | `2.72×` ratio (`54×44 mm`); large empty corners around `SW3`/`LED1`, `MK1`, and `C10`. Great diagonal mic-speaker isolation. |
| Grid Alignment | **1.5 / 2** | Strong logical zoning (`SW1/SW2` column, `U1` centered, `J1` centered, paired caps); `R3`/`LED1`, `C10`, and `C8/C9` sit slightly adrift. |
| Trace Flow & Bus Parallelism | **1.5 / 2** | Clean `45°` orthogonal routing, parallel vertical trunks, short USB & SPK pairs; deducted for `BottomLayer` GND slitting, pour voids, and `C8/C9` distance. |
| Via Geometry | **1.2 / 2** | Clean `12/24 mil` dog-bone vias and `U1` `3×3` EPAD grid; missing perimeter stitching ring and `U3` thermal via cluster. |
| Silkscreen Polish | **0.9 / 2** | Good banner & key labels, max 2 orientations; penalized for misaligned `J1` pin labels, missing `C1`, clipped `U1`, crowded `SW1/SW2`/`C2`, missing `LED1`/`SPK1`/`U3`/`J1` polarity/Pin-1 marks. |

**Concrete tightening & polish actions (to reach `>= 8.5 / 10`):**
1. Cut out `U1` antenna keepout (`Y ≈ 40.3–44.0 mm`) on **both** layers and add `F1` PTC fuse on `VBUS`.
2. Replace individual `J1` pin labels centered on each `2.54 mm` pad, restore `C1` refdes, pull `U1`/`SW1`/`SW2` refdes clear of outlines/edges, and add `LED1` cathode bar, `SPK+`/`SPK-` per-pin tags, and `U3`/`MK1`/`J1` Pin-1 markers.
3. Pull `C8`/`C9` + `47–100 µF` bulk cap tight against `U3` `VDD`, add `U3` thermal vias, pull `R3`/`LED1` & `SW3` inward (shrinking board to `~48 × 38 mm` if desired), and add a uniform `5 mm` perimeter GND stitching via fence.

---

### 6. Summary & VERDICT

- **Counts:** **2 Blockers** / **11 Warnings** / **4 Info**
- **Aesthetics & Compactness Score:** **6.3 / 10**
- **VERDICT:** **`FAIL (BLOCKERS PRESENT)`**

**Recommendation:** **Hold prototype fabrication until both Blockers (`RF-01` antenna keepout pour cutout and `PWR-01` `VBUS` PTC fuse) and the high-risk `J1` silkscreen misalignment (`SLK-01`) are fixed**, then verify schematic/BOM guardrails (`EN 1 µF`, `AMS1117` stability/swap, `MK1` NPTH mask clearance, LCSC C-numbers, live netlist sync) and re-export 2D + 3D/STEP checks before ordering.
