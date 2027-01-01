// Reusable JLCEDA Pro script: deterministic 2L/4L orthogonal A* precision router with pure in-memory Rip-up & Retry.
// ZERO built-in auto-router. ZERO relaxed pad-grazing passes. Unused __NONET__ pads locked as -1.
// Features:
//  - Real pad geometry via getState_Pad() (RECT/OVAL/ELLIPSE with rotation & mixed mm/mil TH pad guard, POLYGON world coords)
//  - TH pad bbox unioned with holeBox inflated by +10 mil annular ring
//  - 2L searches Top/Bottom; 4L searches Top/Inner1/Inner2/Bottom and assigns every signal pair an inner-layer routing obligation
//  - 3-stage pure in-memory routing: (A) priorityNets critical corridors -> (B) planeNets (GND/+3V3) fanout vias & bridges -> (C) remaining signals with Rip-up & Retry
//  - Single canvas commit after convergence (zero ghost traces!), safe copper pours (ANTENNA_KEEPOUT notched out), and full DRC diagnostics
//
// Invoke via:
//   lceda-pro invoke --session <id> --timeout 180000 --code-file "<path>/route_ortho_astar.js" --args '{"layers":4,"boardWidth":1575,"boardHeight":1340}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || (typeof globalThis !== 'undefined' && globalThis.__CLI__ && globalThis.__CLI__.args) || {};
const COPPER_LAYERS = Number(cfg.layers);
if (COPPER_LAYERS !== 2 && COPPER_LAYERS !== 4) throw new Error('args.layers must explicitly be 2 or 4.');
const ACTIVE_LAYER_IDS = COPPER_LAYERS === 4 ? [1, 15, 16, 2] : [1, 2];
const LAYER_COUNT = ACTIVE_LAYER_IDS.length;
const layerIndex = new Map(ACTIVE_LAYER_IDS.map((id, index) => [id, index]));
const layerId = index => ACTIVE_LAYER_IDS[index];
const padLayerIndices = layer => layer === 12 ? ACTIVE_LAYER_IDS.map((_, index) => index) : (layerIndex.has(layer) ? [layerIndex.get(layer)] : []);
if (!eda.pcb_Layer || typeof eda.pcb_Layer.setTheNumberOfCopperLayers !== 'function') throw new Error('Cannot activate/verify the requested copper stack: pcb_Layer.setTheNumberOfCopperLayers is unavailable.');
const layerActivation = await eda.pcb_Layer.setTheNumberOfCopperLayers(COPPER_LAYERS);
if (layerActivation !== true) throw new Error(`JLCEDA Pro did not confirm activation of the ${COPPER_LAYERS}-layer stack; refusing to route.`);
const W = typeof cfg.boardWidth === 'number' ? cfg.boardWidth : 1575;
const H = typeof cfg.boardHeight === 'number' ? cfg.boardHeight : 1340;
const GRID = typeof cfg.grid === 'number' ? cfg.grid : 5;
const GX = Math.floor(W / GRID) + 1;
const GY = Math.floor(H / GRID) + 1;
const VIA_HOLE = typeof cfg.viaHole === 'number' ? cfg.viaHole : 8;   // 0.20 mm
const VIA_DIA = typeof cfg.viaDia === 'number' ? cfg.viaDia : 18;     // 0.45 mm
const PLANE_NETS = Array.isArray(cfg.planeNets) ? cfg.planeNets : (COPPER_LAYERS === 2 ? ['GND'] : ['GND', '+3V3']);
const PLANE_NET_SET = new Set(PLANE_NETS);
const PRIORITY_NETS = new Set(Array.isArray(cfg.priorityNets) ? cfg.priorityNets : []);
const MAX_RIPUP_ROUNDS = Number.isInteger(cfg.maxRipupRounds) ? cfg.maxRipupRounds : 15;
const MAX_ROUTE_MS = cfg.maxRouteMs == null ? 90000 : Number(cfg.maxRouteMs);
const MAX_ASTAR_ITERS = cfg.maxAstarIterations == null ? 200000 : Number(cfg.maxAstarIterations);
if (!Number.isInteger(MAX_ROUTE_MS) || MAX_ROUTE_MS < 1000 || MAX_ROUTE_MS > 150000) throw new Error('args.maxRouteMs must be an integer from 1000 to 150000.');
if (!Number.isInteger(MAX_ASTAR_ITERS) || MAX_ASTAR_ITERS < 1000 || MAX_ASTAR_ITERS > 500000) throw new Error('args.maxAstarIterations must be an integer from 1000 to 500000.');
const routeDeadline = Date.now() + MAX_ROUTE_MS;
let routeTimedOut = false;
const DEFAULT_SIGNAL_WIDTH = typeof cfg.defaultSignalWidth === 'number' ? cfg.defaultSignalWidth : 5.0;
const FINE_ESCAPE_WIDTH = typeof cfg.fineEscapeWidth === 'number' ? cfg.fineEscapeWidth : 4.0;
const NET_WIDTHS = (cfg.netWidths && typeof cfg.netWidths === 'object') ? cfg.netWidths : {};
const ANTENNA_KEEPOUT = Array.isArray(cfg.antennaKeepout) && cfg.antennaKeepout.length === 4 ? cfg.antennaKeepout : null;
const SLOT_KEEPOUTS = Array.isArray(cfg.slotKeepouts) ? cfg.slotKeepouts : [];
const FINE_PITCH_BOXES = Array.isArray(cfg.finePitchBoxes) ? cfg.finePitchBoxes : [];
const PAD_CLEARANCE = typeof cfg.padClearance === 'number' ? cfg.padClearance : 6.5;   // >= 0.152 mm (6 mil)
const TRACK_CLEARANCE = typeof cfg.trackClearance === 'number' ? cfg.trackClearance : 5.0; // >= 0.102 mm (4 mil)
const POUR_CLEARANCE = typeof cfg.pourClearance === 'number' ? cfg.pourClearance : 10;   // >= 0.254 mm (10 mil)
const STITCH_PITCH_MIL = typeof cfg.stitchPitchMil === 'number' ? cfg.stitchPitchMil : 0;
const THERMAL_VIA_CLUSTERS = Array.isArray(cfg.thermalViaClusters) ? cfg.thermalViaClusters : [];
const defaultPourDefs = COPPER_LAYERS === 2 ? [
  { net: 'GND', layer: 2, name: 'BOT_GND' },
  { net: 'GND', layer: 1, name: 'TOP_GND' }
] : [
  { net: 'GND', layer: 15, name: 'IN1_GND' },
  { net: '+3V3', layer: 16, name: 'IN2_3V3' },
  { net: 'GND', layer: 2, name: 'BOT_GND' },
  { net: 'GND', layer: 1, name: 'TOP_GND' }
];
const POUR_DEFS = Array.isArray(cfg.pourPours) ? cfg.pourPours : defaultPourDefs;
if (COPPER_LAYERS === 2 && POUR_DEFS.some(p => p.layer === 15 || p.layer === 16)) {
  throw new Error('2L routing cannot create inner-layer pours 15/16. Remove them from args.pourPours.');
}
const SHOULD_CLEAR = cfg.clearExisting !== false;
const operationWarnings = [];

// 1. Optional clean slate
if (SHOULD_CLEAR) {
  await eda.pcb_Document.clearRouting();
  const oldPours = await eda.pcb_PrimitivePour.getAll();
  if (oldPours && oldPours.length) {
    await eda.pcb_PrimitivePour.delete(oldPours.map(p => p.getState_PrimitiveId()));
  }
}

// 2. Read real pad geometry directly from JLCEDA Pro v4.1.148+ getState_Pad() / getState_Hole()
const rawPads = await eda.pcb_PrimitivePad.getAll();
if (!rawPads || !rawPads.length) {
  throw new Error('No pads found on PCB canvas. Sync schematic and save first.');
}

function findFineBox(x, y, layer) {
  for (const box of FINE_PITCH_BOXES) {
    if (x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2) {
      if (box.layer == null || box.layer === layer) return box;
    }
  }
  return null;
}

function getHoleBBox(p, x, y, rotDeg) {
  const hole = typeof p.getState_Hole === 'function' ? p.getState_Hole() : null;
  if (!Array.isArray(hole) || hole.length < 2) return null;
  const kind = String(hole[0] || '').toUpperCase();
  if (kind === 'ROUND' && typeof hole[1] === 'number') {
    const r = hole[1] / 2;
    return { x1: x - r, y1: y - r, x2: x + r, y2: y + r };
  }
  if (kind === 'SLOT' && typeof hole[1] === 'number' && typeof hole[2] === 'number') {
    const rad = (rotDeg || 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const bw = hole[1] * c + hole[2] * s;
    const bh = hole[1] * s + hole[2] * c;
    return { x1: x - bw / 2, y1: y - bh / 2, x2: x + bw / 2, y2: y + bh / 2 };
  }
  return null;
}

function getPadBBox(p, x, y, rotDeg, holeBox) {
  const rad = (rotDeg || 0) * Math.PI / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  let res = null;
  const shape = typeof p.getState_Pad === 'function' ? p.getState_Pad() : null;
  if (Array.isArray(shape) && shape.length >= 2) {
    const kind = String(shape[0] || '').toUpperCase();
    if ((kind === 'RECT' || kind === 'OVAL' || kind === 'ELLIPSE') && typeof shape[1] === 'number' && typeof shape[2] === 'number') {
      let rw = shape[1];
      let rh = shape[2];
      // JLCEDA Pro v4.1.148 mixed-unit TH pad quirk: ["ELLIPSE", 1.524, 60] or ["OVAL", 1.2, 70.9]
      // where shape[1] is in mm while shape[2] is in mil.
      if ((kind === 'ELLIPSE' || kind === 'OVAL') && rw > 0 && rw < 6 && rh >= 15) {
        rw *= 39.3700787;
      }
      const bw = rw * c + rh * s;
      const bh = rw * s + rh * c;
      res = { x1: x - bw / 2, y1: y - bh / 2, x2: x + bw / 2, y2: y + bh / 2 };
    } else if (kind === 'POLYGON' && Array.isArray(shape[1])) {
      const arr = shape[1];
      let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
      let i = 0;
      while (i < arr.length) {
        if (typeof arr[i] === 'string') { i++; continue; }
        if (i + 1 < arr.length && typeof arr[i] === 'number' && typeof arr[i + 1] === 'number') {
          const px = arr[i], py = arr[i + 1];
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          i += 2;
        } else { i++; }
      }
      if (minX < maxX && minY < maxY) {
        res = { x1: minX, y1: minY, x2: maxX, y2: maxY };
      }
    }
  }
  if (!res) res = { x1: x - 20, y1: y - 20, x2: x + 20, y2: y + 20 };
  if (holeBox && p.getState_Layer() === 12) {
    res.x1 = Math.min(res.x1, holeBox.x1 - 10);
    res.y1 = Math.min(res.y1, holeBox.y1 - 10);
    res.x2 = Math.max(res.x2, holeBox.x2 + 10);
    res.y2 = Math.max(res.y2, holeBox.y2 + 10);
  }
  return { x1: res.x1, y1: res.y1, x2: res.x2, y2: res.y2, hw: (res.x2 - res.x1) / 2, hh: (res.y2 - res.y1) / 2 };
}

const pads = rawPads.map((p, idx) => {
  const x = p.getState_X();
  const y = p.getState_Y();
  const layer = p.getState_Layer();
  const rot = typeof p.getState_Rotation === 'function' ? (p.getState_Rotation() || 0) : 0;
  const net = p.getState_Net() || '__NONET__';
  const isTH = layer === 12;
  const holeBox = getHoleBBox(p, x, y, rot);
  const bbox = getPadBBox(p, x, y, rot, holeBox);
  const fbox = findFineBox(x, y, layer);
  return {
    idx,
    x, y, ex: x, ey: y,
    layer, rot, net,
    hw: bbox.hw, hh: bbox.hh,
    x1: bbox.x1, y1: bbox.y1, x2: bbox.x2, y2: bbox.y2,
    holeBox,
    isTH, fbox,
    gx: Math.round(x / GRID), gy: Math.round(y / GRID)
  };
});

// Compute staggered escape points for fine-pitch pads
const boxCounters = new Map();
for (const p of pads) {
  if (!p.fbox || p.net === '__NONET__' || (PLANE_NET_SET.has(p.net) && !p.fbox.includePlaneNets)) continue;
  const b = p.fbox;
  const idx = boxCounters.get(b) || 0;
  boxCounters.set(b, idx + 1);
  const baseLen = typeof b.baseLen === 'number' ? b.baseLen : 32;
  const stepLen = typeof b.stepLen === 'number' ? b.stepLen : 12;
  const len = baseLen + (idx % 3) * stepLen;
  let dir = b.dir || 'AUTO';
  if (dir === 'AUTO') {
    const cx = (b.x1 + b.x2) / 2;
    const cy = (b.y1 + b.y2) / 2;
    if (Math.abs(p.x - cx) >= Math.abs(p.y - cy)) dir = p.x >= cx ? 'R' : 'L';
    else dir = p.y >= cy ? 'U' : 'D';
  }
  let ex = p.x, ey = p.y;
  if (dir === 'R') ex = Math.round((p.x2 + len) / GRID) * GRID;
  else if (dir === 'L') ex = Math.round((p.x1 - len) / GRID) * GRID;
  else if (dir === 'U') ey = Math.round((p.y2 + len) / GRID) * GRID;
  else if (dir === 'D') ey = Math.round((p.y1 - len) / GRID) * GRID;
  p.ex = Math.max(GRID * 5, Math.min(W - GRID * 5, ex));
  p.ey = Math.max(GRID * 5, Math.min(H - GRID * 5, ey));
  p.gx = Math.round(p.ex / GRID);
  p.gy = Math.round(p.ey / GRID);
}

const netNames = [...new Set(pads.map(p => p.net))];
const netToId = {};
netNames.forEach((n, i) => { netToId[n] = i + 1; });

// Pure in-memory occupancy grids (verified Pass 4 Safe Spacing: 0 formulas)
const occNet = Array.from({ length: LAYER_COUNT }, () => new Int32Array(GX * GY));
const occOwner = Array.from({ length: LAYER_COUNT }, () => new Int32Array(GX * GY));
const padOcc = Array.from({ length: LAYER_COUNT }, () => new Int32Array(GX * GY));
const staticViaBlock = new Uint8Array(GX * GY);
const dynViaBlock = new Int32Array(GX * GY);

const fixedLines = [];
const fixedVias = [];
const activePairs = new Map();

function hasNearbyVia(vx, vy, minDist) {
  for (const cv of fixedVias) {
    if (Math.hypot(cv.x - vx, cv.y - vy) < minDist) return true;
  }
  for (const rec of activePairs.values()) {
    for (const rv of rec.vias) {
      if (Math.hypot(rv.x - vx, rv.y - vy) < minDist) return true;
    }
  }
  return false;
}

function markPadRect(arr, lIdx, x1, y1, x2, y2, val) {
  const gx1 = Math.max(0, Math.floor(x1 / GRID));
  const gy1 = Math.max(0, Math.floor(y1 / GRID));
  const gx2 = Math.min(GX - 1, Math.ceil(x2 / GRID));
  const gy2 = Math.min(GY - 1, Math.ceil(y2 / GRID));
  const target = arr[lIdx];
  for (let gy = gy1; gy <= gy2; gy++) {
    const row = gy * GX;
    for (let gx = gx1; gx <= gx2; gx++) {
      const cur = target[row + gx];
      if (val === -1) target[row + gx] = -1;
      else if (cur === 0 || cur === val) target[row + gx] = val;
      else target[row + gx] = -1;
    }
  }
}

function markRect(arr, lIdx, x1, y1, x2, y2, val) {
  const gx1 = Math.max(0, Math.floor(x1 / GRID));
  const gy1 = Math.max(0, Math.floor(y1 / GRID));
  const gx2 = Math.min(GX - 1, Math.ceil(x2 / GRID));
  const gy2 = Math.min(GY - 1, Math.ceil(y2 / GRID));
  const target = arr[lIdx];
  for (let gy = gy1; gy <= gy2; gy++) {
    const row = gy * GX;
    for (let gx = gx1; gx <= gx2; gx++) {
      if (val === -1 || target[row + gx] === 0) target[row + gx] = val;
    }
  }
}

function markOwnerRect(lIdx, x1, y1, x2, y2, nid, pairId) {
  const gx1 = Math.max(0, Math.floor(x1 / GRID));
  const gy1 = Math.max(0, Math.floor(y1 / GRID));
  const gx2 = Math.min(GX - 1, Math.ceil(x2 / GRID));
  const gy2 = Math.min(GY - 1, Math.ceil(y2 / GRID));
  for (let gy = gy1; gy <= gy2; gy++) {
    const row = gy * GX;
    for (let gx = gx1; gx <= gx2; gx++) {
      if (occNet[lIdx][row + gx] === 0) {
        occNet[lIdx][row + gx] = nid;
        occOwner[lIdx][row + gx] = pairId;
      }
    }
  }
}

function markViaRect(arr, x1, y1, x2, y2, val) {
  const gx1 = Math.max(0, Math.floor(x1 / GRID));
  const gy1 = Math.max(0, Math.floor(y1 / GRID));
  const gx2 = Math.min(GX - 1, Math.ceil(x2 / GRID));
  const gy2 = Math.min(GY - 1, Math.ceil(y2 / GRID));
  for (let gy = gy1; gy <= gy2; gy++) {
    const row = gy * GX;
    for (let gx = gx1; gx <= gx2; gx++) {
      if (val === 1 || arr[row + gx] === 0) arr[row + gx] = val;
    }
  }
}

function markSegFixed(lIdx, x1, y1, x2, y2, halfClr, nid) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.ceil(dist / 3));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sx = x1 + (x2 - x1) * t;
    const sy = y1 + (y2 - y1) * t;
    markRect(occNet, lIdx, sx - halfClr, sy - halfClr, sx + halfClr, sy + halfClr, nid);
  }
}

// 3. Static keepouts: board edges, RF antenna, mechanical slots
const edgeM = 18;
for (let l = 0; l < LAYER_COUNT; l++) {
  markRect(occNet, l, 0, 0, W, edgeM, -1);
  markRect(occNet, l, 0, H - edgeM, W, H, -1);
  markRect(occNet, l, 0, 0, edgeM, H, -1);
  markRect(occNet, l, W - edgeM, 0, W, H, -1);
}

if (ANTENNA_KEEPOUT) {
  const [x1, y1, x2, y2] = ANTENNA_KEEPOUT;
  for (let l = 0; l < LAYER_COUNT; l++) markRect(occNet, l, x1, y1, x2, y2, -1);
  markViaRect(staticViaBlock, x1 - 12, y1 - 12, x2 + 12, y2 + 12, 1);
}
for (const [x1, y1, x2, y2] of SLOT_KEEPOUTS) {
  for (let l = 0; l < LAYER_COUNT; l++) markRect(occNet, l, x1, y1, x2, y2, -1);
  markViaRect(staticViaBlock, x1 - 18, y1 - 18, x2 + 18, y2 + 18, 1);
}

// 4. Real pad bboxes with DRC-compliant clearance (lock __NONET__ pads as -1 permanently!)
const baseTrackHalf = DEFAULT_SIGNAL_WIDTH / 2;
const padHalo = PAD_CLEARANCE + baseTrackHalf;
const finePadHalo = PAD_CLEARANCE + FINE_ESCAPE_WIDTH / 2;
const viaEdgeHalo = VIA_DIA / 2 + PAD_CLEARANCE + 2.0;
const viaMinCenter = Math.ceil(VIA_DIA + PAD_CLEARANCE + 2);
const viaCheckR = Math.ceil((VIA_DIA / 2 + PAD_CLEARANCE) / GRID);
const viaCheckR2 = viaCheckR * viaCheckR + 1;

for (const p of pads) {
  const val = p.net === '__NONET__' ? -1 : netToId[p.net];
  const halo = p.fbox ? finePadHalo : padHalo;
  for (const l of padLayerIndices(p.layer)) markPadRect(padOcc, l, p.x1 - halo, p.y1 - halo, p.x2 + halo, p.y2 + halo, val);
  markViaRect(staticViaBlock, p.x1 - viaEdgeHalo, p.y1 - viaEdgeHalo, p.x2 + viaEdgeHalo, p.y2 + viaEdgeHalo, 1);
  if (p.holeBox) {
    const hh = VIA_DIA / 2 + 8.5;
    markViaRect(staticViaBlock, p.holeBox.x1 - hh, p.holeBox.y1 - hh, p.holeBox.x2 + hh, p.holeBox.y2 + hh, 1);
    const hVal = p.net === '__NONET__' ? -1 : netToId[p.net];
    for (let l = 0; l < LAYER_COUNT; l++) markPadRect(padOcc, l, p.holeBox.x1 - 8, p.holeBox.y1 - 8, p.holeBox.x2 + 8, p.holeBox.y2 + 8, hVal);
  }
}

// 5. Fine-pitch staggered escape fanout stubs (4.0 mil) — PURE IN-MEMORY
let escapeCount = 0;
for (const p of pads) {
  if ((p.ex !== p.x || p.ey !== p.y) && p.net !== '__NONET__' && (!PLANE_NET_SET.has(p.net) || (p.fbox && p.fbox.includePlaneNets))) {
    fixedLines.push({ net: p.net, layer: p.layer, x1: p.x, y1: p.y, x2: p.ex, y2: p.ey, w: FINE_ESCAPE_WIDTH });
    escapeCount++;
    const lIdx = layerIndex.get(p.layer) ?? 0;
    const nid = netToId[p.net];
    const ec = Math.ceil(FINE_ESCAPE_WIDTH / 2 + TRACK_CLEARANCE + baseTrackHalf) + 1;
    markSegFixed(lIdx, p.x, p.y, p.ex, p.ey, ec, nid);
  }
}

class MinHeap {
  constructor() { this.a = []; }
  push(node) {
    const a = this.a; a.push(node); let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      const t = a[p]; a[p] = a[i]; a[i] = t; i = p;
    }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length > 0) {
      a[0] = last; let i = 0;
      while (true) {
        let l = 2 * i + 1, r = 2 * i + 2, s = i;
        if (l < a.length && a[l].f < a[s].f) s = l;
        if (r < a.length && a[r].f < a[s].f) s = r;
        if (s === i) break;
        const t = a[i]; a[i] = a[s]; a[s] = t; i = s;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

function cellFree(lIdx, gx, gy, nid) {
  if (gx < 4 || gx >= GX - 4 || gy < 4 || gy >= GY - 4) return false;
  const idx = gy * GX + gx;
  const v1 = occNet[lIdx][idx]; if (v1 !== 0 && v1 !== nid) return false;
  const v2 = padOcc[lIdx][idx]; if (v2 !== 0 && v2 !== nid) return false;
  return true;
}

function viaFree(gx, gy, nid) {
  if (gx < 5 || gx >= GX - 5 || gy < 5 || gy >= GY - 5) return false;
  const vIdx = gy * GX + gx;
  if (staticViaBlock[vIdx] || dynViaBlock[vIdx]) return false;
  if (hasNearbyVia(gx * GRID, gy * GRID, viaMinCenter)) return false;
  for (let dy = -viaCheckR; dy <= viaCheckR; dy++) {
    for (let dx = -viaCheckR; dx <= viaCheckR; dx++) {
      if (dx * dx + dy * dy > viaCheckR2) continue;
      for (let l = 0; l < LAYER_COUNT; l++) if (!cellFree(l, gx + dx, gy + dy, nid)) return false;
    }
  }
  return true;
}

function segFree(lIdx, x1, y1, x2, y2, nid) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.ceil(dist / 2.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const gx = Math.round((x1 + (x2 - x1) * t) / GRID);
    const gy = Math.round((y1 + (y2 - y1) * t) / GRID);
    if (gx < 4 || gx >= GX - 4 || gy < 4 || gy >= GY - 4) return false;
    const flat = gy * GX + gx;
    const oNet = occNet[lIdx][flat];
    if (oNet !== 0 && oNet !== nid) return false;
    const pVal = padOcc[lIdx][flat];
    if (pVal !== 0 && pVal !== nid) return false;
  }
  return true;
}

function isInsideOwnPad(p, lIdx, gx, gy) {
  if (!p || p.x1 == null) return false;
  const px = gx * GRID, py = gy * GRID;
  if (px < p.x1 - 2 || px > p.x2 + 2 || py < p.y1 - 2 || py > p.y2 + 2) return false;
  const flat = gy * GX + gx;
  const pVal = padOcc[lIdx][flat];
  return pVal === 0 || pVal === netToId[p.net];
}

function buildMiteredRuns(pA, pB, path) {
  const runs = [], vias = [];
  let curRun = { l: path[0].l, pts: [[pA.ex, pA.ey]] };
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1], curr = path[i];
    if (curr.l !== prev.l) {
      const vx = prev.gx * GRID, vy = prev.gy * GRID;
      curRun.pts.push([vx, vy]); runs.push(curRun); vias.push({ x: vx, y: vy });
      curRun = { l: curr.l, pts: [[vx, vy]] };
    } else {
      curRun.pts.push([curr.gx * GRID, curr.gy * GRID]);
    }
  }
  curRun.pts.push([pB.ex, pB.ey]); runs.push(curRun);

  const segs = [];
  for (const run of runs) {
    const pts = [run.pts[0]];
    for (let i = 1; i < run.pts.length - 1; i++) {
      const a = pts[pts.length - 1], b = run.pts[i], c = run.pts[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue;
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) > 1e-3) pts.push(b);
    }
    const last = run.pts[run.pts.length - 1];
    if (Math.hypot(last[0] - pts[pts.length - 1][0], last[1] - pts[pts.length - 1][1]) >= 1) pts.push(last);

    const mitered = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
      const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      const dot = (v1x * v2x + v1y * v2y) / (l1 * l2 || 1);
      if (Math.abs(dot) < 0.05 && l1 > 8 && l2 > 8) {
        const m = Math.min(7, l1 * 0.25, l2 * 0.25);
        mitered.push([p1[0] + (v1x / l1) * m, p1[1] + (v1y / l1) * m]);
        mitered.push([p1[0] + (v2x / l2) * m, p1[1] + (v2y / l2) * m]);
      } else { mitered.push(p1); }
    }
    mitered.push(pts[pts.length - 1]);

    const outputLayerId = layerId(run.l);
    for (let i = 0; i < mitered.length - 1; i++) {
      const a = mitered[i], b = mitered[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.5) {
        segs.push({ layer: outputLayerId, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      }
    }
  }
  return { segs, vias };
}

function astarRoute(pA, pB, nid, probe, allowExtraWidth, requiredInnerMask = 0) {
  const maskStates = requiredInnerMask ? 4 : 1;
  const N = GX * GY * LAYER_COUNT * maskStates;
  const gScore = new Float32Array(N); gScore.fill(1e9);
  const parent = new Int32Array(N); parent.fill(-1);
  const closed = new Uint8Array(N);
  const heap = new MinHeap();

  const startLayers = padLayerIndices(pA.layer);
  const endLayers = new Set(padLayerIndices(pB.layer));
  if (!startLayers.length || !endLayers.size) return null;
  const sgx = Math.max(4, Math.min(GX - 5, pA.gx));
  const sgy = Math.max(4, Math.min(GY - 5, pA.gy));
  const egx = Math.max(4, Math.min(GX - 5, pB.gx));
  const egy = Math.max(4, Math.min(GY - 5, pB.gy));

  for (const sl of startLayers) {
    const idx = (sl * GY + sgy) * GX + sgx;
    gScore[idx] = 0;
    heap.push({ idx, f: Math.abs(egx - sgx) + Math.abs(egy - sgy) });
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let foundIdx = -1, iters = 0;
  while (heap.size > 0 && iters < MAX_ASTAR_ITERS && Date.now() < routeDeadline) {
    iters++;
    const cur = heap.pop(); const idx = cur.idx;
    if (closed[idx]) continue; closed[idx] = 1;
    const state = Math.floor(idx / (GX * GY));
    const usedMask = maskStates === 1 ? 0 : Math.floor(state / LAYER_COUNT);
    const lIdx = state % LAYER_COUNT;
    const rem = idx % (GX * GY);
    const gy = Math.floor(rem / GX); const gx = rem - gy * GX;
    if (gx === egx && gy === egy && endLayers.has(lIdx) && (usedMask & requiredInnerMask) === requiredInnerMask) { foundIdx = idx; break; }

    const cg = gScore[idx];
    for (const [dx, dy] of dirs) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < 4 || nx >= GX - 4 || ny < 4 || ny >= GY - 4) continue;
      const nextMask = maskStates === 1 ? 0 : (usedMask | (lIdx === 1 ? 1 : (lIdx === 2 ? 2 : 0)));
      const nIdx = ((nextMask * LAYER_COUNT + lIdx) * GY + ny) * GX + nx;
      if (closed[nIdx]) continue;
      const flat = ny * GX + nx;

      const isEndpoint = (nx === egx && ny === egy && endLayers.has(lIdx)) || (nx === sgx && ny === sgy && startLayers.includes(lIdx));
      const pVal = padOcc[lIdx][flat];
      if (!isEndpoint && pVal !== 0 && pVal !== nid) {
        if (!isInsideOwnPad(pA, lIdx, nx, ny) && !isInsideOwnPad(pB, lIdx, nx, ny)) continue;
      }

      const oNet = occNet[lIdx][flat];
      let extra = 0;
      if (oNet !== 0 && oNet !== nid) {
        if (!probe || oNet === -1 || occOwner[lIdx][flat] === 0) continue;
        extra = 45.0;
      }
      if (allowExtraWidth && !isEndpoint) {
        const px1 = nx + dy, py1 = ny - dx;
        const px2 = nx - dy, py2 = ny + dx;
        if (px1 >= 4 && px1 < GX - 4 && py1 >= 4 && py1 < GY - 4) {
          const pv = padOcc[lIdx][py1 * GX + px1];
          const ov = occNet[lIdx][py1 * GX + px1];
          if ((pv !== 0 && pv !== nid) || (ov === -1)) continue;
        }
        if (px2 >= 4 && px2 < GX - 4 && py2 >= 4 && py2 < GY - 4) {
          const pv = padOcc[lIdx][py2 * GX + px2];
          const ov = occNet[lIdx][py2 * GX + px2];
          if ((pv !== 0 && pv !== nid) || (ov === -1)) continue;
        }
      }
      const horizontalPreferred = lIdx % 2 === 0;
      const stepCost = (horizontalPreferred ? (dx !== 0 ? 1.0 : 1.35) : (dy !== 0 ? 1.0 : 1.35)) + extra;
      const ng = cg + stepCost;
      if (ng < gScore[nIdx]) {
        gScore[nIdx] = ng; parent[nIdx] = idx;
        heap.push({ idx: nIdx, f: ng + Math.abs(egx - nx) + Math.abs(egy - ny) });
      }
    }
    if (!staticViaBlock[gy * GX + gx]) {
      const canVia = probe
        ? Array.from({ length: LAYER_COUNT }, (_, l) => padOcc[l][gy * GX + gx] === 0 || padOcc[l][gy * GX + gx] === nid).every(Boolean)
        : viaFree(gx, gy, nid);
      if (canVia) for (let nl = 0; nl < LAYER_COUNT; nl++) {
        if (nl === lIdx) continue;
        const vIdx = ((usedMask * LAYER_COUNT + nl) * GY + gy) * GX + gx;
        if (closed[vIdx]) continue;
        const extra = (probe && dynViaBlock[gy * GX + gx] > 0) ? 55.0 : 0;
        const ng = cg + 14.0 + 4.0 * Math.abs(nl - lIdx) + extra;
        if (ng < gScore[vIdx]) {
          gScore[vIdx] = ng; parent[vIdx] = idx;
          heap.push({ idx: vIdx, f: ng + Math.abs(egx - gx) + Math.abs(egy - gy) });
        }
      }
    }
  }
  if (Date.now() >= routeDeadline) routeTimedOut = true;
  if (foundIdx === -1) return null;
  const path = [];
  let cur = foundIdx;
  while (cur !== -1) {
    const state = Math.floor(cur / (GX * GY));
    const lIdx = state % LAYER_COUNT;
    const rem = cur % (GX * GY);
    const gy = Math.floor(rem / GX); const gx = rem - gy * GX;
    path.push({ l: lIdx, gx, gy }); cur = parent[cur];
  }
  path.reverse();
  return path;
}

const vcFixed = Math.ceil(VIA_DIA / 2 + PAD_CLEARANCE + baseTrackHalf) + 1;
const tcFixed = Math.ceil(DEFAULT_SIGNAL_WIDTH / 2 + TRACK_CLEARANCE + baseTrackHalf) + 1;

function commitFixedVia(net, nid, vx, vy) {
  if (hasNearbyVia(vx, vy, viaMinCenter)) return false;
  fixedVias.push({ net, x: vx, y: vy });
  for (let l = 0; l < LAYER_COUNT; l++) markRect(occNet, l, vx - vcFixed, vy - vcFixed, vx + vcFixed, vy + vcFixed, nid);
  markViaRect(staticViaBlock, vx - viaMinCenter, vy - viaMinCenter, vx + viaMinCenter, vy + viaMinCenter, 1);
  return true;
}

function commitPairInMemory(pair, path) {
  const { pairId, net, nid, pA, pB, width } = pair;
  const { segs, vias } = buildMiteredRuns(pA, pB, path);
  const cells = [], viaBoxes = [];
  const trackClr = Math.ceil(width / 2 + TRACK_CLEARANCE + baseTrackHalf) + 1;

  for (const v of vias) {
    for (let l = 0; l < LAYER_COUNT; l++) {
      markOwnerRect(l, v.x - vcFixed, v.y - vcFixed, v.x + vcFixed, v.y + vcFixed, nid, pairId);
      cells.push([l, v.x - vcFixed, v.y - vcFixed, v.x + vcFixed, v.y + vcFixed]);
    }
    markViaRect(dynViaBlock, v.x - viaMinCenter, v.y - viaMinCenter, v.x + viaMinCenter, v.y + viaMinCenter, pairId);
    viaBoxes.push([v.x - viaMinCenter, v.y - viaMinCenter, v.x + viaMinCenter, v.y + viaMinCenter]);
  }

  const lines = [];
  for (const s of segs) {
    const nearFine = FINE_PITCH_BOXES.some(fb =>
      (s.x1 >= fb.x1 - 55 && s.x1 <= fb.x2 + 55 && s.y1 >= fb.y1 - 55 && s.y1 <= fb.y2 + 55) ||
      (s.x2 >= fb.x1 - 55 && s.x2 <= fb.x2 + 55 && s.y2 >= fb.y1 - 55 && s.y2 <= fb.y2 + 55)
    );
    const w = nearFine ? Math.min(width, FINE_ESCAPE_WIDTH) : width;
    lines.push({ net, layer: s.layer, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, w });
    const lIdx = layerIndex.get(s.layer);
    const dist = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const steps = Math.max(2, Math.ceil(dist / 5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sx = s.x1 + (s.x2 - s.x1) * t;
      const sy = s.y1 + (s.y2 - s.y1) * t;
      markOwnerRect(lIdx, sx - trackClr, sy - trackClr, sx + trackClr, sy + trackClr, nid, pairId);
      cells.push([lIdx, sx - trackClr, sy - trackClr, sx + trackClr, sy + trackClr]);
    }
  }
  activePairs.set(pairId, { pair, lines, vias: vias.map(v => ({ net, x: v.x, y: v.y })), cells, viaBoxes });
}

function ripupPairInMemory(pairId) {
  const rec = activePairs.get(pairId);
  if (!rec) return null;
  activePairs.delete(pairId);
  return rec.pair;
}

function rebuildDynamicOcc() {
  for (let l = 0; l < LAYER_COUNT; l++) {
    const netArr = occNet[l];
    const ownArr = occOwner[l];
    for (let i = 0; i < ownArr.length; i++) {
      if (ownArr[i] > 0) {
        netArr[i] = 0;
        ownArr[i] = 0;
      }
    }
  }
  dynViaBlock.fill(0);
  for (const [pid, rec] of activePairs.entries()) {
    const nid = rec.pair.nid;
    for (const [lIdx, x1, y1, x2, y2] of rec.cells) {
      markOwnerRect(lIdx, x1, y1, x2, y2, nid, pid);
    }
    for (const [x1, y1, x2, y2] of rec.viaBoxes) {
      markViaRect(dynViaBlock, x1, y1, x2, y2, pid);
    }
  }
}

function runRipupLoop(pairsToRoute, maxRounds) {
  let queue = pairsToRoute.slice();
  let failed = [];
  let ripups = 0;

  for (let round = 0; round <= maxRounds && Date.now() < routeDeadline; round++) {
    const nextFailed = [];
    const rippedBack = [];

    for (let queueIndex = 0; queueIndex < queue.length; queueIndex++) {
      const pair = queue[queueIndex];
      if (Date.now() >= routeDeadline) {
        routeTimedOut = true;
        nextFailed.push(...queue.slice(queueIndex).map(p => ({ ...p, blockerPairIds: [] })));
        break;
      }
      const needExtra = pair.width >= 7;
      const path = astarRoute(pair.pA, pair.pB, pair.nid, false, needExtra, pair.requiredInnerMask || 0);
      if (path) {
        commitPairInMemory(pair, path);
        continue;
      }
      let blockerPairIds = [];
      if (round < maxRounds && !routeTimedOut) {
        const probePath = astarRoute(pair.pA, pair.pB, pair.nid, true, false, pair.requiredInnerMask || 0);
        if (probePath) {
          const blockers = new Set();
          for (const node of probePath) {
            const flat = node.gy * GX + node.gx;
            const o = occOwner[node.l][flat];
            if (o > 0 && o !== pair.pairId) blockers.add(o);
            const vo = dynViaBlock[flat];
            if (vo > 0 && vo !== pair.pairId) blockers.add(vo);
          }
          blockerPairIds = Array.from(blockers).sort((a, b) => a - b);
          if (blockers.size > 0 && blockers.size <= 8) {
            for (const bid of blockers) {
              const ripped = ripupPairInMemory(bid);
              if (ripped) { rippedBack.push(ripped); ripups++; }
            }
            rebuildDynamicOcc();
            const retryPath = astarRoute(pair.pA, pair.pB, pair.nid, false, needExtra, pair.requiredInnerMask || 0);
            if (retryPath) {
              commitPairInMemory(pair, retryPath);
              continue;
            }
          }
        }
      }
      nextFailed.push({ ...pair, blockerPairIds });
    }

    failed = nextFailed;
    if (rippedBack.length === 0 && failed.length === 0) break;
    if (!routeTimedOut && round < maxRounds && rippedBack.length > 0) {
      queue = failed.concat(rippedBack);
    } else {
      failed = failed.concat(rippedBack);
      break;
    }
  }
  return { failed, ripups };
}

// Build MST pairs split into priorityPairs (Stage 6A) and normalPairs (Stage 6C)
const byNet = {};
for (const p of pads) {
  if (p.net === '__NONET__' || PLANE_NET_SET.has(p.net)) continue;
  if (!byNet[p.net]) byNet[p.net] = [];
  byNet[p.net].push(p);
}

let netOrder = Array.isArray(cfg.netOrder) && cfg.netOrder.length
  ? cfg.netOrder.filter(n => byNet[n])
  : [];
const remainingNets = Object.keys(byNet).filter(n => !netOrder.includes(n));
remainingNets.sort((a, b) => byNet[a].length - byNet[b].length);
netOrder = netOrder.concat(remainingNets);

const priorityPairs = [];
const normalPairs = [];
let nextPairId = 1;
for (const net of netOrder) {
  const nPads = byNet[net];
  if (!nPads || nPads.length < 2) continue;
  const nid = netToId[net];
  const width = typeof NET_WIDTHS[net] === 'number' ? NET_WIDTHS[net] : DEFAULT_SIGNAL_WIDTH;
  const connected = [nPads[0]];
  const remaining = nPads.slice(1);
  while (remaining.length > 0) {
    let bestD = 1e9, bi = 0, bj = 0;
    for (let i = 0; i < connected.length; i++) {
      for (let j = 0; j < remaining.length; j++) {
        const d = Math.abs(connected[i].ex - remaining[j].ex) + Math.abs(connected[i].ey - remaining[j].ey);
        if (d < bestD) { bestD = d; bi = i; bj = j; }
      }
    }
    const pA = connected[bi];
    const pB = remaining.splice(bj, 1)[0];
    connected.push(pB);
    const pair = { pairId: nextPairId++, net, nid, pA, pB, width };
    if (PRIORITY_NETS.has(net)) priorityPairs.push(pair);
    else normalPairs.push(pair);
  }
}

const allSignalPairs = priorityPairs.concat(normalPairs);
if (COPPER_LAYERS === 4) {
  for (let i = 0; i < allSignalPairs.length; i++) {
    // Force actual routed copper on both inner layers. With a single signal
    // pair, that pair must traverse both; otherwise distribute obligations.
    allSignalPairs[i].requiredInnerMask = allSignalPairs.length === 1 ? 3 : (i % 2 === 0 ? 1 : 2);
  }
}

// 6A. Pre-bridge directly adjacent same-net SMD pins (e.g., QFN parallel +5V pins 20 mil apart),
//     then route PRIORITY_NETS FIRST before plane vias lock tight corridors, and freeze them!
let ripupCount = 0;
const priorityFailed = [];
const allSigPairs = priorityPairs.concat(normalPairs);
const directBridgedIds = new Set();
for (const pair of allSigPairs) {
  const { pA, pB, net, nid } = pair;
  if (COPPER_LAYERS === 2 && pA.layer === pB.layer && layerIndex.has(pA.layer)) {
    const d = Math.hypot(pA.x - pB.x, pA.y - pB.y);
    if (d <= 28) {
      // Straight center-to-center bridge directly between adjacent same-net pads (no U-turn!)
      fixedLines.push({ net, layer: pA.layer, x1: pA.x, y1: pA.y, x2: pB.x, y2: pB.y, w: Math.max(FINE_ESCAPE_WIDTH, 5.0) });
      markSegFixed(layerIndex.get(pA.layer), pA.x, pA.y, pB.x, pB.y, tcFixed, nid);
      directBridgedIds.add(pair.pairId);
    }
  }
}
const priorityPairsActive = priorityPairs.filter(p => !directBridgedIds.has(p.pairId));
const normalPairsActive = normalPairs.filter(p => !directBridgedIds.has(p.pairId));

if (priorityPairsActive.length > 0) {
  const resA = runRipupLoop(priorityPairsActive, 8);
  ripupCount += resA.ripups;
  priorityFailed.push(...resA.failed);
  for (let l = 0; l < LAYER_COUNT; l++) {
    const ownArr = occOwner[l];
    for (let i = 0; i < ownArr.length; i++) ownArr[i] = 0;
  }
  for (let i = 0; i < dynViaBlock.length; i++) {
    if (dynViaBlock[i] > 0) {
      staticViaBlock[i] = 1;
      dynViaBlock[i] = 0;
    }
  }
  for (const rec of activePairs.values()) {
    for (const l of rec.lines) fixedLines.push(l);
    for (const v of rec.vias) fixedVias.push(v);
  }
  activePairs.clear();
}

// 6B. Route plane-net (GND/+3V3) fanout vias & cluster bridges cleanly around priority corridors
const planeViaCounts = {};
const planeBridgeCounts = {};
const planeViaFailed = [];

function findPlaneViaTarget(tp, nid, maxRadiusCells) {
  const lIdx = layerIndex.get(tp.layer) ?? 0;
  for (let dist = 4; dist <= Math.min(20, maxRadiusCells); dist++) {
    const offsets = [[dist, 0], [-dist, 0], [0, dist], [0, -dist], [dist, dist], [-dist, -dist], [dist, -dist], [-dist, dist]];
    for (const [dx, dy] of offsets) {
      const gx = tp.gx + dx, gy = tp.gy + dy;
      if (!viaFree(gx, gy, nid)) continue;
      const vx = gx * GRID, vy = gy * GRID;
      if (segFree(lIdx, tp.ex, tp.ey, vx, vy, nid)) {
        return { gx, gy, vx, vy, mode: 'direct' };
      }
    }
  }
  for (let dist = 5; dist <= maxRadiusCells; dist += 2) {
    const cands = [];
    for (let dx = -dist; dx <= dist; dx += 2) cands.push([dx, -dist], [dx, dist]);
    for (let dy = -dist + 2; dy <= dist - 2; dy += 2) cands.push([-dist, dy], [dist, dy]);
    for (const [dx, dy] of cands) {
      const gx = tp.gx + dx, gy = tp.gy + dy;
      if (!viaFree(gx, gy, nid)) continue;
      const vx = gx * GRID, vy = gy * GRID;
      const fakeTarget = { x: vx, y: vy, ex: vx, ey: vy, x1: vx - 2, y1: vy - 2, x2: vx + 2, y2: vy + 2, layer: tp.layer, net: tp.net, gx, gy };
      const path = astarRoute(tp, fakeTarget, nid, false, false);
      if (path) return { gx, gy, vx, vy, mode: 'astar', path };
    }
  }
  return null;
}

for (const targetNet of PLANE_NETS) {
  const nid = netToId[targetNet] || 999;
  const tPads = pads.filter(p => p.net === targetNet && (p.layer === 1 || p.layer === 2 || p.layer === 12));
  const hasVia = new Set();
  let count = 0;
  let bridges = 0;

  for (const tp of tPads) {
    const lIdx = layerIndex.get(tp.layer) ?? 0;
    const target = findPlaneViaTarget(tp, nid, 44);
    if (!target) continue;
    if (target.mode === 'direct') {
      fixedLines.push({ net: targetNet, layer: tp.layer, x1: tp.ex, y1: tp.ey, x2: target.vx, y2: target.vy, w: DEFAULT_SIGNAL_WIDTH });
      markSegFixed(lIdx, tp.ex, tp.ey, target.vx, target.vy, tcFixed, nid);
      commitFixedVia(targetNet, nid, target.vx, target.vy);
    } else {
      const { segs, vias } = buildMiteredRuns(tp, { ex: target.vx, ey: target.vy }, target.path);
      for (const s of segs) {
        fixedLines.push({ net: targetNet, layer: s.layer, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, w: DEFAULT_SIGNAL_WIDTH });
        markSegFixed(layerIndex.get(s.layer), s.x1, s.y1, s.x2, s.y2, tcFixed, nid);
      }
      for (const v of vias) commitFixedVia(targetNet, nid, v.x, v.y);
      commitFixedVia(targetNet, nid, target.vx, target.vy);
    }
    hasVia.add(tp.idx);
    count++;
  }

  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const tp of tPads) {
      if (hasVia.has(tp.idx)) continue;
      const lIdx = layerIndex.get(tp.layer) ?? 0;
      let best = null, bestD = 260;
      for (const nb of tPads) {
        if (!hasVia.has(nb.idx) || nb.layer !== tp.layer) continue;
        const d = Math.hypot(nb.ex - tp.ex, nb.ey - tp.ey);
        if (d < bestD && segFree(lIdx, tp.ex, tp.ey, nb.ex, nb.ey, nid)) {
          bestD = d; best = nb;
        }
      }
      if (best) {
        fixedLines.push({ net: targetNet, layer: tp.layer, x1: tp.ex, y1: tp.ey, x2: best.ex, y2: best.ey, w: DEFAULT_SIGNAL_WIDTH });
        markSegFixed(lIdx, tp.ex, tp.ey, best.ex, best.ey, tcFixed, nid);
        hasVia.add(tp.idx);
        bridges++;
        progressed = true;
      }
    }
  }

  for (const tp of tPads) {
    if (hasVia.has(tp.idx)) continue;
    const targets = tPads
      .filter(nb => hasVia.has(nb.idx))
      .sort((a, b) => Math.hypot(a.x - tp.x, a.y - tp.y) - Math.hypot(b.x - tp.x, b.y - tp.y))
      .slice(0, 6);
    for (const nb of targets) {
      const path = astarRoute(tp, nb, nid, false, false);
      if (path) {
        const { segs, vias } = buildMiteredRuns(tp, nb, path);
        for (const s of segs) {
          fixedLines.push({ net: targetNet, layer: s.layer, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, w: DEFAULT_SIGNAL_WIDTH });
          markSegFixed(layerIndex.get(s.layer), s.x1, s.y1, s.x2, s.y2, tcFixed, nid);
        }
        for (const v of vias) commitFixedVia(targetNet, nid, v.x, v.y);
        hasVia.add(tp.idx);
        bridges++;
        break;
      }
    }
  }

  for (const tp of tPads) {
    if (!hasVia.has(tp.idx)) {
      planeViaFailed.push({ net: targetNet, x: Math.round(tp.x), y: Math.round(tp.y), L: tp.layer });
    }
  }
  planeViaCounts[targetNet] = count;
  planeBridgeCounts[targetNet] = bridges;
}

// 6C. Route remaining signal pairs with pure in-memory Rip-up & Retry
const resC = runRipupLoop(normalPairsActive, MAX_RIPUP_ROUNDS);
ripupCount += resC.ripups;
const failedPairs = priorityFailed.concat(resC.failed);

// 6D. Optional thermal via clusters (e.g., QFN EPAD perimeter dog-bone vias) & perimeter GND stitching fence
let thermalViaCount = 0;
let stitchViaCount = 0;
const gndNid = netToId['GND'] || 999;

for (const cl of THERMAL_VIA_CLUSTERS) {
  const cNet = cl.net || 'GND';
  const cNid = netToId[cNet] || gndNid;
  const baseR = typeof cl.radiusMil === 'number' ? cl.radiusMil : 80;
  const targetCnt = Number.isInteger(cl.count) ? cl.count : 4;
  let placed = 0;
  const radii = [baseR, baseR + 18, baseR + 36, baseR + 54];
  for (const rMil of radii) {
    if (placed >= targetCnt) break;
    for (let i = 0; i < 16 && placed < targetCnt; i++) {
      const ang = (2 * Math.PI * i) / 16;
      const tx = cl.x + Math.cos(ang) * rMil;
      const ty = cl.y + Math.sin(ang) * rMil;
      const gx = Math.round(tx / GRID), gy = Math.round(ty / GRID);
      if (viaFree(gx, gy, cNid)) {
        if (commitFixedVia(cNet, cNid, gx * GRID, gy * GRID)) {
          thermalViaCount++;
          placed++;
        }
      }
    }
  }
}

if (STITCH_PITCH_MIL > 0 && PLANE_NET_SET.has('GND')) {
  const inset = 50;
  const pts = [];
  for (let x = inset; x <= W - inset; x += STITCH_PITCH_MIL) {
    pts.push([x, inset]);
    pts.push([x, H - inset]);
  }
  for (let y = inset + STITCH_PITCH_MIL; y <= H - inset - STITCH_PITCH_MIL; y += STITCH_PITCH_MIL) {
    pts.push([inset, y]);
    pts.push([W - inset, y]);
  }
  for (const [sx, sy] of pts) {
    if (ANTENNA_KEEPOUT) {
      const [ax1, ay1, ax2, ay2] = ANTENNA_KEEPOUT;
      if (sx >= ax1 - 30 && sx <= ax2 + 30 && sy >= ay1 - 30 && sy <= ay2 + 30) continue;
    }
    let inSlot = false;
    for (const [x1, y1, x2, y2] of SLOT_KEEPOUTS) {
      if (sx >= x1 - 30 && sx <= x2 + 30 && sy >= y1 - 30 && sy <= y2 + 30) { inSlot = true; break; }
    }
    if (inSlot) continue;
    const gx = Math.round(sx / GRID), gy = Math.round(sy / GRID);
    if (viaFree(gx, gy, gndNid)) {
      if (commitFixedVia('GND', gndNid, gx * GRID, gy * GRID)) stitchViaCount++;
    }
  }
}

// 7. SINGLE clean canvas commit for all vias & lines
for (const v of fixedVias) {
  await eda.pcb_PrimitiveVia.create(v.net, v.x, v.y, VIA_HOLE, VIA_DIA);
}
for (const rec of activePairs.values()) {
  for (const v of rec.vias) {
    await eda.pcb_PrimitiveVia.create(v.net, v.x, v.y, VIA_HOLE, VIA_DIA);
  }
}
for (const l of fixedLines) {
  await eda.pcb_PrimitiveLine.create(l.net, l.layer, l.x1, l.y1, l.x2, l.y2, l.w, false);
}
for (const rec of activePairs.values()) {
  for (const l of rec.lines) {
    await eda.pcb_PrimitiveLine.create(l.net, l.layer, l.x1, l.y1, l.x2, l.y2, l.w, false);
  }
}

// 8. Enforce native NO_POURS/NO_WIRES/NO_FILLS regions on antenna and slot
// rectangles across every pour layer. The pour polygon stays rectangular;
// arbitrary interior cutouts cannot be represented safely as a single simple
// polygon, so the native keepout region carries the copper subtraction.
const oldRegs = await eda.pcb_PrimitiveRegion.getAll();
const antRegIds = (oldRegs || []).filter(r => {
  const rn = r.getState_RegionName ? r.getState_RegionName() : '';
  const rt = r.getState_RuleType ? r.getState_RuleType() : [];
  const hasKeepoutRules = Array.isArray(rt) && rt.includes(7) && rt.includes(5);
  return rn === 'ANT_KEEPOUT' || /^SLOT_KEEPOUT_\d+$/.test(rn) || (SHOULD_CLEAR && (ANTENNA_KEEPOUT || SLOT_KEEPOUTS.length) && hasKeepoutRules);
}).map(r => r.getState_PrimitiveId());
if (antRegIds.length) {
  await eda.pcb_PrimitiveRegion.delete(antRegIds);
}
function normalizeRect(rect) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return null;
  const [x1, y1, x2, y2] = rect;
  const normalized = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
  return normalized[0] < normalized[2] && normalized[1] < normalized[3] ? normalized : null;
}
async function createKeepout(rect, name, stage) {
  const normalized = normalizeRect(rect);
  if (!normalized) {
    operationWarnings.push({ stage, name, error: 'Keepout must be a finite non-empty [x1,y1,x2,y2] rectangle.' });
    return;
  }
  const [x1, y1, x2, y2] = normalized;
  const polygon = eda.pcb_MathPolygon.createPolygon([x1, y1, 'L', x2, y1, x2, y2, x1, y2, x1, y1]);
  for (const layer of [...new Set(POUR_DEFS.map(p => p.layer))]) {
    try {
      await eda.pcb_PrimitiveRegion.create(layer, polygon, [7, 5, 6, 8], name, 0, false);
    } catch (error) {
      operationWarnings.push({ stage, name, layer, error: String(error && error.message ? error.message : error) });
    }
  }
}
if (ANTENNA_KEEPOUT) await createKeepout(ANTENNA_KEEPOUT, 'ANT_KEEPOUT', 'createAntennaKeepout');
for (let index = 0; index < SLOT_KEEPOUTS.length; index++) {
  await createKeepout(SLOT_KEEPOUTS[index], `SLOT_KEEPOUT_${index + 1}`, 'createSlotKeepout');
}

// The native keepout regions above carve all requested rectangles, including
// interior slots and antennas on any board edge, without a self-intersecting
// hand-built outer polygon.
const pourMargin = 16;
function buildSafePourPolygon() {
  return eda.pcb_MathPolygon.createPolygon([
    pourMargin, pourMargin, 'L', W - pourMargin, pourMargin,
    W - pourMargin, H - pourMargin, pourMargin, H - pourMargin,
    pourMargin, pourMargin
  ]);
}

const safePoly = buildSafePourPolygon();
for (const pdef of POUR_DEFS) {
  const pour = await eda.pcb_PrimitivePour.create(pdef.net, pdef.layer, safePoly, 'solid', false, pdef.name, 0, POUR_CLEARANCE, false);
  if (pour && typeof pour.rebuildCopperRegion === 'function') {
    await pour.rebuildCopperRegion();
  }
}
if (typeof eda.pcb_PrimitivePour.rebuildAllCopperRegions === 'function') {
  try {
    await eda.pcb_PrimitivePour.rebuildAllCopperRegions();
  } catch (e) {
    operationWarnings.push({ stage: 'rebuildAllCopperRegions', error: String(e && e.message ? e.message : e) });
  }
}

await eda.pcb_Document.zoomToBoardOutline();
await eda.pcb_Document.save();

const lines = await eda.pcb_PrimitiveLine.getAll();
const vias = await eda.pcb_PrimitiveVia.getAll();
const ratlines = await eda.pcb_Document.getRatlines();
const rItems = (ratlines && ratlines.items) ? ratlines.items : (Array.isArray(ratlines) ? ratlines : []);
const rCount = (ratlines && ratlines.total != null) ? ratlines.total : rItems.length;
const drc = await eda.pcb_Drc.checkDetailed(true, false);
const vList = (drc && drc.violations) ? drc.violations : [];
const drcByType = {};
for (const v of vList) drcByType[v.errorType] = (drcByType[v.errorType] || 0) + 1;

const totalPairs = priorityPairs.length + normalPairs.length;
const routedPairs = totalPairs - failedPairs.length;
const signalTrackCountsByLayer = Object.fromEntries(ACTIVE_LAYER_IDS.map(id => [id, (lines || []).filter(line => line.getState_Layer() === id).length]));
const missingInnerSignalLayers = COPPER_LAYERS === 4 ? [15, 16].filter(id => signalTrackCountsByLayer[id] === 0) : [];
if (missingInnerSignalLayers.length) {
  operationWarnings.push({ stage: 'layerCoverage', error: `4L mode requires signal tracks on both inner layers; no tracks found on layer(s): ${missingInnerSignalLayers.join(', ')}.` });
}
if (routeTimedOut && !operationWarnings.some(item => item.stage === 'routing')) {
  operationWarnings.push({ stage: 'routing', error: `Elapsed time exceeded ${MAX_ROUTE_MS} ms; remaining pairs were not retried.` });
}

return {
  boardSizeMil: [W, H],
  routedPairs,
  totalPairs,
  priorityCount: priorityPairs.length,
  failedPairs: failedPairs.map(f => ({ net: f.net, a: [Math.round(f.pA.x), Math.round(f.pA.y), f.pA.layer], b: [Math.round(f.pB.x), Math.round(f.pB.y), f.pB.layer], blockerPairIds: f.blockerPairIds || [] })),
  ripupCount,
  escapeCount,
  thermalViaCount,
  stitchViaCount,
  planeViaCounts,
  planeBridgeCounts,
  planeViaFailed,
  lineCount: (lines || []).length,
  viaCount: (vias || []).length,
  copperLayers: COPPER_LAYERS,
  stackupActivationAccepted: layerActivation === true,
  signalLayers: ACTIVE_LAYER_IDS,
  activeCopperLayers: ACTIVE_LAYER_IDS,
  signalTrackCountsByLayer,
  missingInnerSignalLayers,
  requiredInnerLayerRouting: COPPER_LAYERS === 4,
  maxRouteMs: MAX_ROUTE_MS,
  routeTimedOut,
  ratlineCount: rCount,
  drcTotal: vList.length,
  drcByType,
  operationWarnings,
  routeClean: failedPairs.length === 0 && rCount === 0 && vList.length === 0 && operationWarnings.length === 0
};
