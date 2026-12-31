# Repository Agent Instructions

For work in this repository, read [`rules/AGENTS.md`](rules/AGENTS.md) first and load only the relevant skill from `skills/*/SKILL.md`.

- Treat [`skills/lceda-pcb-design/references/compact-aesthetics-playbook.md`](skills/lceda-pcb-design/references/compact-aesthetics-playbook.md) as the canonical source for stackup, routing, clearance, grid, and silkscreen defaults. Other instructions should link to it instead of repeating numeric tables.
- Choose 2L/4L and component package sizes from electrical, mechanical, assembly, rework, and cost constraints. Do not force a 4L or 0402 design when a simpler build better fits the request.
- `drc_diagnose_and_fix.js` is a legacy filename for sync/pour rebuild/diagnosis; it does not repair violations or route nets.
- Before claiming a clean or ready board, inspect fresh live DRC/ratline and schematic-to-PCB netlist results. A pre-fab pass needs zero confirmed Blockers, zero DRC errors, zero ratlines, and a reviewer score of at least 7.5/10. Treat 8.5/10 as the excellence target.
- Keep project examples and evidence honest. Do not treat a 2D render as 3D/STEP evidence or a format-validator schema mismatch as a pass.
