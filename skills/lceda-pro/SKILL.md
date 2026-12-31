---
name: lceda-pro
description: Master workflow to drive the local JLCEDA Pro / EasyEDA Pro desktop client (`lceda-pro`) via its native MCP server or CLI bridge for schematic/PCB automation, session management, runtime API discovery, visual inspection loops, and end-to-end hardware delivery. Use whenever working with JLCEDA Pro, EasyEDA Pro, `.eprj3`/`.epro2`/`.esch2`/`.epcb2` files, or `lceda-pro`. 中文触发词：嘉立创EDA、画板、原理图、PCB、铺铜、DRC、网表、打样。
---

# JLCEDA Pro (`lceda-pro`) Master Workflow

Drive the local JLCEDA Pro desktop client (v4.1.70+) through its **official built-in MCP server (`lceda-pro`)** — zero brittle third-party WebSocket `.eext` extensions, always version-matched to the installed client.

## Modular Skill Routing

Load companion skills in this plugin when a task enters their domain:
- **Component selection, LCSC C-numbers, golden sub-circuits, or Datasheet-to-Library authoring** -> `lceda-bom-sourcing` (read `lceda-bom-sourcing/references/golden-blocks-bom.md`; delegate heavy PDF datasheet parsing to the `datasheet-librarian` agent).
- **Schematic capture, compact 4L/dual-sided PCB layout, deterministic A* routing, silkscreen polish, DRC, or Gerber/BOM/CPL/STEP release** -> `lceda-pcb-design` (reuse the parameterized `lceda-pcb-design/scripts/` engine suite and load `lceda-pcb-design/references/compact-aesthetics-playbook.md` for compact `<= 50×50 mm`, dual-sided, or Wi-Fi+audio builds).
- **`.eprj3` project health audit, structural validation, netlist/footprint mismatch repair** -> `lceda-eprj3-doctor`.
- **Pre-release independent design review** -> invoke the `hardware-reviewer` agent before final manufacturing export.

## Core Execution Loop (6-Step Closed Loop)

1. **Bridge Health Check (`doctor`)**
   - Verify `connected: true` and `versionMatch: true`. Record the exact client version.
   - If disconnected, ask the user to launch the JLCEDA Pro desktop client (web/browser edition does not support the bridge).
2. **Session Reuse (`session list` -> `open`)**
   - Always call `session list` first and reuse an existing session ID for the target project instead of calling `open` repeatedly.
   - When opening a new project, use forward slashes (`C:/path/to/project.eprj3`). Default is headless; pass `--no-headless` when the user wants a visible window.
3. **Runtime API & Format Discovery (`doc api` / `doc external` / `doc format`)**
   - Never guess `eda.*` APIs or `.eprj3` fields from memory. Search by English keyword (`doc api --search <keyword>`) and read exact method signatures before calling `invoke`.
   - On any API error, re-query `doc api` before retrying.
4. **Execute & Check Real Results (`invoke` / `.eprj3` sync)**
   - Check top-level `ok` on every response. Remember: for `invoke`, `ok: true` only proves the JS snippet executed without throwing — always inspect the returned inner value.
   - For `.eprj3` folder projects, disk edits sync two-way with the editor; run `format validate` after any direct `.esch2`/`.epcb2`/`.epan2` edit before reloading/saving.
   - For an already-open project, re-use its session and verify the active document/board before editing. A session with `path: null` can still have a live project open; do not infer that it is empty.
5. **Visual & Rule Verification Loop (No Blind Claims)**
   - Never claim a schematic or PCB is "clean", "aligned", or "ready" without verification.
   - Run ERC and DRC/ratline diagnosis (PCB via `lceda-pcb-design/scripts/drc_diagnose_and_fix.js`; its legacy filename does not mean it fixes violations). The pre-fab gate is zero confirmed Blockers, zero DRC errors, zero ratlines, and an aesthetic score of at least 7.5/10. An 8.5/10 score is the excellence target. Capture and inspect only render outputs actually returned by `capture_2d_3d.js`; state missing 3D evidence plainly.
   - For non-trivial boards, invoke `hardware-reviewer` to perform an independent pre-fab & compactness/aesthetics audit and clear all Blocker findings.
   - Evidence must come from the final saved board state. Re-run DRC and recapture images after any repair; never carry forward an old screenshot, DRC JSON, or aesthetic score. `syncImportRequested` and `syncImportSucceeded` describe only schematic import, not netlist parity; use `verify_netlist_parity.js` for pin-level comparison.
6. **Clean Handoff**
   - Close sessions created by the agent (`session close --session <id>`); never kill user-opened windows unless requested.
   - Report client version, verified artifact paths, ERC/DRC counts, and any remaining warnings concisely.

## CLI Fallback Notes (Windows PowerShell)

Only if MCP tools are unavailable and you fall back to `lceda-pro` in PowerShell:
- Always pipe output (`| Out-String`) because `lceda-pro.exe` is a GUI-subsystem binary whose stdout is otherwise dropped by PowerShell.
- Local app data writes to `%USERPROFILE%\Documents\LCEDA-Pro`; inside a restricted sandbox this returns `FS_ERROR (EPERM)` and must run outside the sandbox.
