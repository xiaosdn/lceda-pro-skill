---
name: lceda-eprj3-doctor
description: Deep structural and electrical health audit for JLCEDA Pro `.eprj3` projects (`format validate`, net naming collisions, orphan footprints, missing LCSC C-numbers, single-node nets, and schematic-to-PCB consistency). Use when debugging broken `.eprj3` files, auditing an existing project, or running a pre-fab health check. 中文触发词：嘉立创EDA、工程体检、格式校验、网名冲突、孤立封装、网表一致性、制造检查。
---

# JLCEDA Pro `.eprj3` Project Doctor

Perform a systematic "CT scan" on any `.eprj3` project folder or live JLCEDA Pro session to catch hidden defects before they cause board respins.

## Audit Checklist (Run in Order)

1. **Format & Schema Gate (`format validate`)**
   - First record the installed client edition/build and inspect `format validate --help`; validator flags and schema coverage can differ by version. Run validation on every `.esch2`, `.epcb2`, and `.epan2` file and preserve the raw result.
   - Check both the CLI envelope and nested `value.ok`, `value.summary`, and `value.problems`. Do not treat top-level `ok:true` as a pass when `value.ok:false`.
   - When a project was saved by a newer client than the validator knows, classify each finding: JSON/header corruption and broken references are actionable; unknown/extra fields or schema-version mismatches need comparison with the installed `doc format`, the file's client version, and live editor behavior. Do not waive required-field or reference errors just because other records are version noise. Use lenient/max-problem options only when the installed `--help` confirms them, and record the chosen mode.
   - Fix confirmed structural errors using the line/field/hint reported by the validator; never rewrite a native project merely to silence an unverified version mismatch.
2. **Netlist & Naming Hygiene**
   - Scan for accidental duplicate suffixes like `_1(1)`, case-mismatch rails (`GND` vs `gnd`, `3V3` vs `+3V3`), and single-node floating nets.
   - Verify power and ground nets form closed loops across all schematic sheets.
3. **BOM & Footprint Integrity**
   - Check every placed component for:
     - Valid footprint binding (no orphan/missing footprints).
     - Verified LCSC C-number (`Cxxxxxx`) for SMT parts (flag DNP/mechanical parts explicitly).
     - Unique designators (`R1`, `C1`, `U1` — no duplicates or `U?` unannotated parts).
4. **Schematic <-> PCB Synchronization**
   - Confirm netlist parity between schematic and PCB (no unrouted ratlines, no stale nets or unplaced parts left outside the board outline).
5. **ERC / DRC & Manufacturability Summary**
   - Run native ERC and DRC and classify findings into:
     - **Blocker**: shorts, unrouted nets, missing footprints, `format validate` errors, clearance violations below JLCPCB minimum.
     - **Warning**: silkscreen-on-pad, minor acid traps, unverified extended parts, tight edge clearance.
     - **Info**: style improvements, test-point suggestions.

## Repair Protocol

- Present the audit table first (count of Blockers / Warnings / Info + exact affected designators/nets/files).
- Fix Blockers systematically, re-run `format validate` + ERC/DRC after repairs, and confirm zero Blockers remain.
