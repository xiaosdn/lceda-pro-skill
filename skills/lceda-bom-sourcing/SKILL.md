---
name: lceda-bom-sourcing
description: LCSC/JLCPCB component sourcing (Basic/Preferred parts with verified C-numbers) and PDF datasheet-driven Symbol/Footprint/Device library authoring for JLCEDA Pro (`lceda-pro`). Use when selecting parts, checking BOM manufacturability, replacing unverified parts, or creating new component libraries from a datasheet. 中文触发词：嘉立创EDA、立创基础库、器件选型、BOM、料号、数据手册、封装、建库。
---

# JLCEDA Pro BOM Sourcing & Datasheet Library Authoring

Prevent AI part-number hallucinations and ensure every component placed in JLCEDA Pro maps to a real, in-stock, SMT-ready LCSC/JLCPCB part.

> **Golden Sub-Circuits & Query Templates**: Read [golden-blocks-bom.md](./references/golden-blocks-bom.md) for pre-vetted USB-C/LDO/ESP32-S3/I2S-audio/Display/Key safeguard checklists, live-verified anchor C-numbers (`C165948`, `C2827654`, `C6186`), and copy-ready compact `0402`/`SOT-23-5`/`PTC` `batchSearchDevices` query snippets.

## Part Selection Rules (JLCPCB SMT-First)

1. **Basic Parts First (`基础库`), then Preferred/Extended (`常规库/扩展库`)**
   - For standard passives (resistors, capacitors, common LEDs, diodes, LDOs, MOSFETs, crystals, USB-C receptacles), prioritize JLCPCB **Basic Parts** to avoid per-reel extended part loading fees during PCBA.
   - **Compact Package Selection**: For compact, miniature, or dual-sided boards (`<= 50×50 mm`), proactively pick **`0402`** JLCPCB Basic passives, compact **`SOT-23-5`/`DFN`** LDOs or synchronous bucks (`ME6211`/`AP2112K`/`SY8089` instead of bulky `SOT-223` `AMS1117` unless specifically requested), and low-profile SMD tactile switches and fine-pitch connectors (`PH2.0`/`GH1.25`). Use `0603`/`0805` only for hand-solder prototypes or high-capacitance bulk caps.
2. **Mandatory Verified LCSC C-Number (`Cxxxxxx`)**
   - Never invent or guess an LCSC C-number from memory. Prefer **`eda.lib_Device.batchSearchDevices`** for fast batch lookups (paired with **`await eda.lib_LibrariesList.getSystemLibraryUuid()`** since `batchSearchDevices` results omit `libraryUuid`).
   - **Always filter out `C99xxxxxxx` community pseudo-C-numbers** (non-official user-uploaded duplicates). Verify real `supplierId` and stock status against live library APIs or user-supplied BOM/LCSC data.
   - If a part cannot be verified as in-stock with a real C-number, explicitly flag it as `[UNVERIFIED-PART]` and ask or propose a verified substitute before final BOM export.
3. **Footprint & Pinout Cross-Check**
   - Verify that the selected Symbol's pin numbers match the Footprint's pad numbers and the Datasheet's package variant (e.g., QFN-32 vs LQFP-32, SOT-23-3 vs SOT-23-5, thermal pad EPAD numbering).
   - Check voltage rating (capacitors >= 2x operating voltage for ceramic derating), power rating (resistors >= 2x dissipation), and current rating (inductors saturation current >= 1.3x peak current).

## Datasheet-Driven Library Authoring Workflow

When a required IC or connector is missing from the library and the user provides a PDF datasheet:

1. **Extract Structured Specs**
   - Delegate PDF extraction to the `datasheet-librarian` agent (or read the datasheet pages directly) to extract:
     - Exact part number, ordering code, and package name.
     - Complete pin table: `Pin #`, `Pin Name`, `Type` (Power / Ground / Input / Output / IO / Passive / NC), `Description`.
     - Recommended PCB land pattern (pad width, pad length, pitch, courtyard, thermal pad & via array).
     - Application circuit requirements (mandatory decoupling caps, pull-ups, boot strapping pins, exposed pad grounding).
2. **Build Symbol -> Footprint -> Device**
   - Discover the exact library creation APIs in the installed `lceda-pro` version via `doc api` before calling `invoke`.
   - Group symbol pins logically by function (power top, ground bottom, inputs left, outputs/interfaces right) rather than raw package order.
   - Add Pin 1 polarity dot, courtyard outline, and readable silkscreen refdes outside the component body.
3. **Double-Check Before Placing**
   - Verify total pin count, duplicate pin numbers, missing EPAD pin, and footprint pad pitch against the datasheet table before instantiating the device on the schematic.
