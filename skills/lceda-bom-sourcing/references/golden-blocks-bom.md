# Golden Sub-Circuit Safeguards & Compact LCSC BOM Reference (`lceda-pro` v1.0.0)

Pre-vetted hardware building blocks and copy-ready live `batchSearchDevices` templates to eliminate schematic respins, ERC failures, and hallucinated LCSC C-numbers.

> **Zero-Hallucination Rule**: Only C-numbers that were **live-verified via `eda.lib_Device`** in the current installation are listed below. For every other part, run the copy-ready `batchSearchDevices` snippet below and accept a candidate only when `supplierId` matches `/^C\d+$/i` and does not match `/^C99\d{7,}$/i`. Empty IDs and malformed groups fail closed. Verify current stock, basic/extended status, exact MPN, package, footprint, voltage, and power from live results before release.

---

## 1. Six Pre-Vetted Golden Sub-Circuit Checklists

### 1.1 USB-C Power Input & ESD Protection
- **Connector**: `TYPE-C-31-M-12` (16-pin SMD, live-verified **`C165948`**).
- **CC Pull-Downs (UFP/Sink)**: Two **independent** `5.1 kΩ` resistors (`CC1 → GND`, `CC2 → GND`). Never tie `CC1` and `CC2` together.
- **ESD Protection**: `USBLC6-2SC6` (`SOT-23-6`, live-verified **`C2827654`**) placed directly behind the USB-C receptacle, before routing `D+`/`D-` to the MCU.
- **Overcurrent Protection**: Series **`500 mA – 1 A` SMD PTC resettable fuse** (`0805` or `1206`) on `VBUS` before powering downstream audio amps or regulators.
- **High-Speed Signal Integrity**: Bridge `DP1↔DP2` and `DN1↔DN2` with minimal stub length; optional `22 Ω` series damping resistors close to MCU pins when traces exceed ~25 mm.
- **Mechanical Slots**: Mark both USB-C mounting slots as `Slot Region` keepouts so copper pours and vias stay clear.

### 1.2 Compact 3.3 V Power Stage
- **Compact Builds (`<= 50×50 mm`)**: Avoid bulky `SOT-223` `AMS1117-3.3` (live-verified **`C6186`**, high 1.1–1.3 V dropout & low-ESR MLCC oscillation risk). Prefer MLCC-stable **`SOT-23-5` / `DFN`** regulators:
  - `ME6211C33M5G` (500 mA, ultra-low dropout) or `AP2112K-3.3` (600 mA, `SOT-23-5`) for light/medium loads.
  - `SY8089AAAC` (`SOT-23-5` synchronous buck, 2 A) for high-efficiency Wi-Fi + bright TFT + peripherals.
- **Decoupling & Bulk Stability**:
  - Input: `10 µF` + `100 nF` immediately next to `VIN` pin.
  - Output: `22 µF` + `100 nF` immediately next to `VOUT` pin.
  - Shared `+5 V` rail with a `3 W` Class-D speaker amp: add **`47–100 µF` bulk cap** near the amp `VDD` to prevent brownouts during bass/peak transients.
- **Regulator topology check**: Do not group buck-converter requirements under LDO guidance. `SY8089AAAC` is a synchronous buck topology and needs its datasheet-specified inductor, input/output capacitors, and feedback network; verify the exact variant and reference circuit before placement. LDOs need their own stability/output-capacitor checks.
- **Passive part checks**: For every capacitor, record voltage rating and dielectric (prefer X5R/X7R where the design requires stable effective capacitance); for every resistor, record tolerance and power rating. Check DC-bias derating for MLCCs and thermal/pulse loading for resistors.

### 1.3 `ESP32-S3-WROOM-1-N16R8` Core Block
- **Octal PSRAM Pin Exclusion**: **Strictly avoid `GPIO35`, `GPIO36`, and `GPIO37`** (internally wired to 8 MB Octal PSRAM on `N16R8`). Also avoid strapping conflicts (`GPIO45`, `GPIO46`, `GPIO0`, `GPIO3`) for outputs that could prevent boot.
- **Reset (`EN`) RC Timing**: **Use `10 kΩ` pull-up + `1 µF` capacitor** (`τ = 10 ms`, NOT `100 nF`) to prevent cold-boot hangs on slow `+3V3` ramps.
- **Local Power Decoupling**: Place **`10 µF` bulk + `100 nF`** directly beside `U1` `3V3` pin (Wi-Fi TX bursts hit `350–500 mA`).
- **Native USB**: `USB_D- → GPIO19`, `USB_D+ → GPIO20`.
- **Recovery Debug Access**: Reserve small `TXD0 (GPIO43)`, `RXD0 (GPIO44)`, and `GND` test pads for flashing/recovery if firmware breaks native USB.
- **Antenna Keepout**: Zero copper, zero traces, zero vias, zero components beneath the PCB meander antenna across **all** layers.

### 1.4 Diagonal-Isolated I2S Audio (`INMP441` + `MAX98357A`)
- **Physical Layout**: Place MEMS mic and Class-D amp/speaker on **opposite diagonal corners**.
- **Microphone (`INMP441` bottom-port)**:
  - Tie `VDD` & `CHIPEN` to `+3V3` with local `100 nF` (+ optional ferrite bead π-filter); tie `L/R` to `GND` (Left channel).
  - Verify footprint includes an unobstructed **`Ø0.8–1.0 mm` NPTH acoustic hole** with copper-free & solder-mask-clear ring directly underneath.
- **Class-D Amp (`MAX98357AETE+T`, `TQFN-16-EP 3×3 mm`)**:
  - Power `VDD` from `+5 V` with `10 µF + 100 nF` immediately next to pins.
  - `SD_MODE#`: pulling to `+5 V` via `10 kΩ` locks **Left Channel Only** (ensure firmware outputs mono on Left); route to an MCU GPIO if software mute/shutdown is desired.
  - `GAIN_SLOT`: floating = `9 dB` (default safe indoor volume).
  - Ground the exposed pad (`EPAD`) cleanly with thermal vias to `Inner1 (GND)` (using dog-bone / shared local GND tie per free-fab rules).
  - Route `SPK_P`/`SPK_N` tightly coupled, thick, and far away from `INMP441` and `I2S` clocks.

### 1.5 Display Header (`1×8P` SPI TFT / OLED)
- Typical safe mapping on `ESP32-S3-N16R8`: `1:GND`, `2:+3V3`, `3:LCD_SCK (IO41)`, `4:LCD_MOSI (IO42)`, `5:LCD_RES (IO40)`, `6:LCD_DC (IO39)`, `7:LCD_CS (IO38)`, `8:LCD_BLK (IO48)`.
- **Backlight Current Check**: Confirm the display module's `BLK` pin is a logic-level enable; if it drives backlight LEDs directly (`> 40 mA`), insert a low-side NMOS (`AO3400A`) or NPN driver with gate resistor.
- Add local `100 nF` decoupling at pin 2 (`+3V3`) and crisp functional pin silkscreen (`GND 3V3 SCK MOSI RES DC CS BLK`).

### 1.6 Tactile Keys & Status LEDs
- **`RST`**: pulls `EN` to `GND` (parallel with `1 µF` RC cap).
- **`BOOT`**: pulls `GPIO0` to `GND` (hold on reset for ROM download mode).
- **`WAKE`**: pulls assigned GPIO (e.g., `GPIO21`) to `GND` (enable internal pull-up in firmware or add `10 kΩ` pull-up).
- **Power LED**: series `1 kΩ` (or `2.2 kΩ` for soft brightness) on `+3V3` rail with visible cathode bar silkscreen.

---

## 2. Live-Verified LCSC Anchor Parts

| Part | LCSC C-Number | Package / Footprint | Status |
| --- | --- | --- | --- |
| `TYPE-C-31-M-12` (16P USB-C) | **`C165948`** | `USB-C_SMD-TYPE-C-31-M-12_1` | Live-verified in v4.1.148 |
| `USBLC6-2SC6` (USB ESD) | **`C2827654`** | `SOT-23-6_L2.9-W1.6-P0.95-LS2.8-BL` | Live-verified in v4.1.148 |
| `AMS1117-3.3` (legacy LDO) | **`C6186`** | `SOT-223-3_L6.5-W3.4-P2.30-LS7.0-BR` | Live-verified (bulky; use compact LDO below when `<= 50×50 mm`) |

---

## 3. Copy-Ready Compact `batchSearchDevices` Query Script

Run this snippet in JLCEDA Pro (`lceda-pro invoke`) to fetch **real, current, in-stock compact `0402` / `SOT-23-5` / `PTC` JLCPCB Basic parts** and automatically strip `C99xxxxxxx` community pseudo-IDs:

```javascript
const sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
const groups = await eda.lib_Device.batchSearchDevices({
  uid: 'lcsc',
  queries: [
    { wd: '10k 0402 基础', limit: 3 },
    { wd: '5.1k 0402 基础', limit: 3 },
    { wd: '4.7k 0402 基础', limit: 3 },
    { wd: '1k 0402 基础', limit: 3 },
    { wd: '22R 0402 基础', limit: 3 },
    { wd: '100nF 0402 基础', limit: 3 },
    { wd: '1uF 0402 基础', limit: 3 },
    { wd: '10uF 0402 基础', limit: 3 },
    { wd: '22uF 0603 基础', limit: 3 },
    { wd: 'ME6211C33M5G 基础', limit: 3 },
    { wd: 'AP2112K-3.3', limit: 3 },
    { wd: 'SY8089AAAC', limit: 3 },
    { wd: 'AO3400A 基础', limit: 3 },
    { wd: 'SS34 基础', limit: 3 },
    { wd: '自恢复保险丝 0805 500mA', limit: 3 },
    { wd: '自恢复保险丝 1206 1A', limit: 3 },
    { wd: 'LED 0402 基础', limit: 3 }
  ]
});

if (!Array.isArray(groups)) throw new Error('batchSearchDevices did not return an array; refusing to treat malformed results as empty success.');
return groups.map(g => ({
  wd: g.wd,
  candidates: (g.devices || [])
    .filter(d => {
      const id = String(d && d.supplierId != null ? d.supplierId : '').trim();
      return /^C\d+$/i.test(id) && !/^C99\d{7,}$/i.test(id);
    })
    .map(d => ({
      uuid: d.uuid,
      libraryUuid: d.libraryUuid || sysLibUuid,
      title: d.displayTitle,
      supplierId: String(d.supplierId),
      footprint: d.footprint ? d.footprint.displayTitle : null
    }))
}));
```
