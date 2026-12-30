// Reusable JLCEDA Pro script: deterministic 2L/4L orthogonal A* precision router with Rip-up & Retry.
// ZERO built-in auto-router. ZERO relaxed pad-grazing passes. Unused __NONET__ pads locked as -1.
// Invoke via:
//   lceda-pro invoke --session <id> --timeout 180000 --code-file "<path>/route_ortho_astar.js" --args '{"boardWidth":1575,"boardHeight":1340}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const W = typeof cfg.boardWidth === 'number' ? cfg.boardWidth : 1575;
const H = typeof cfg.boardHeight === 'number' ? cfg.boardHeight : 1340;
const GRID = typeof cfg.grid === 'number' ? cfg.grid : 5;
const GX = Math.floor(W / GRID) + 1;
const GY = Math.floor(H / GRID) + 1;
const VIA_HOLE = typeof cfg.viaHole === 'number' ? cfg.viaHole : 8;   // 0.20 mm
const VIA_DIA = typeof cfg.viaDia === 'number' ? cfg.viaDia : 18;     // 0.45 mm
const PLANE_NETS = Array.isArray(cfg.planeNets) ? cfg.planeNets : ['GND', '+3V3'];
const PLANE_NET_SET = new Set(PLANE_NETS);
const MAX_RIPUP_ROUNDS = Number.isInteger(cfg.maxRipupRounds) ? cfg.maxRipupRounds : 3;
const DEFAULT_SIGNAL_WIDTH = typeof cfg.defaultSignalWidth === 'number' ? cfg.defaultSignalWidth : 5.5;
const FINE_ESCAPE_WIDTH = typeof cfg.fineEscapeWidth === 'number' ? cfg.fineEscapeWidth : 4.0;
const NET_WIDTHS = (cfg.netWidths && typeof cfg.netWidths === 'object') ? cfg.netWidths : {};
const ANTENNA_KEEPOUT = Array.isArray(cfg.antennaKeepout) && cfg.antennaKeepout.length === 4 ? cfg.antennaKeepout : null;
const SLOT_KEEPOUTS = Array.isArray(cfg.slotKeepouts) ? cfg.slotKeepouts : [];
const FINE_PITCH_BOXES = Array.isArray(cfg.finePitchBoxes) ? cfg.finePitchBoxes : [];
const POUR_DEFS = Array.isArray(cfg.pourPours) ? cfg.pourPours : [
  { net: 'GND', layer: 15, name: 'IN1_GND' },
  { net: '+3V3', layer: 16, name: 'IN2_3V3' },
  { net: 'GND', layer: 2, name: 'BOT_GND' },
  { net: 'GND', layer: 1, name: 'TOP_GND' }
];
const SHOULD_CLEAR = cfg.clearExisting !== false;

// 1. Optional clean slate
if (SHOULD_CLEAR) {
  await eda.pcb_Document.clearRouting();
  const oldPours = await eda.pcb_PrimitivePour.getAll();
  if (oldPours && oldPours.length) {
    await eda.pcb_PrimitivePour.delete(oldPours.map(p => p.getState_PrimitiveId()));
  }
}

// 2. Read fresh pad coordinates directly from canvas
const rawPads = await eda.pcb_PrimitivePad.getAll();
if (!rawPads || !rawPads.length) {
  throw new Error('No pads found on PCB canvas. Sync schematic and save first.');
}

function findFineBox(p) {
  for (const box of FINE_PITCH_BOXES) {
    if (p.x >= box.x1 && p.x <= box.x2 && p.y >= box.y1 && p.y <= box.y2) {
      if (box.layer == null || box.layer === p.layer) return box;
    }
  }
  return null;
}

const pads = rawPads.map(p => {
  const x = p.getState_X();
  const y = p.getState_Y();
  const layer = p.getState_Layer();
  const net = p.getState_Net() || '__NONET__';
  const isTH = layer === 12;
  let hw = isTH ? 36 : 22;
  let hh = isTH ? 36 : 22;
  const sz = typeof p.getState_Size === 'function' ? p.getState_Size() : null;
  if (Array.isArray(sz) && sz.length >= 2) {
    hw = Math.max(6, Math.min(isTH ? 48 : 42, sz[0] / 2));
    hh = Math.max(6, Math.min(isTH ? 48 : 42, sz[1] / 2));
  }
  const fbox = findFineBox({ x, y, layer });
  if (fbox) {
    hw = Math.min(hw, 14);
    hh = Math.min(hh, 6);
  }
  return { x, y, ex: x, ey: y, layer, net, hw, hh, isTH, fbox, gx: Math.round(x / GRID), gy: Math.round(y / GRID) };
});

// Compute staggered escape points for fine-pitch pads
const boxCounters = new Map();
for (const p of pads) {
  if (!p.fbox || p.net === '__NONET__' || PLANE_NET_SET.has(p.net)) continue;
  const b = p.fbox;
  const idx = boxCounters.get(b) || 0;
  boxCounters.set(b, idx + 1);
  const baseLen = typeof b.baseLen === 'number' ? b.baseLen : 28;
  const stepLen = typeof b.stepLen === 'number' ? b.stepLen : 12;
  const len = baseLen + (idx % 3) * stepLen;
  let dir = b.dir || 'AUTO';
  if (dir === 'AUTO') {
    const cx = (b.x1 + b.x2) / 2;
    const cy = (b.y1 + b.y2) / 2;
    if (Math.abs(p.x - cx) >= Math.abs(p.y - cy)) dir = p.x >= cx ? 'R' : 'L';
    else dir = p.y >= cy ? 'U' : 'D';
  }
  if (dir === 'R') p.ex = p.x + len;
  else if (dir === 'L') p.ex = p.x - len;
  else if (dir === 'U') p.ey = p.y + len;
  else if (dir === 'D') p.ey = p.y - len;
  p.gx = Math.round(p.ex / GRID);
  p.gy = Math.round(p.ey / GRID);
}

// Map net names -> IDs
const netNames = [...new Set(pads.map(p => p.net))];
const netToId = {};
netNames.forEach((n, i) => { netToId[n] = i + 1; });

// Occupancy grids:
//  occNet: 0=free, -1=permanent keepout, >0=netId
//  occOwner: 0=none/fixed, >0=pairId (for deterministic rip-up & retry)
//  padOcc: 0=free, -1=unused __NONET__ pad (locked!), >0=netId
const occNet = [new Int32Array(GX * GY), new Int32Array(GX * GY)];
const occOwner = [new Int32Array(GX * GY), new Int32Array(GX * GY)];
const padOcc = [new Int32Array(GX * GY), new Int32Array(GX * GY)];
const staticViaBlock = new Uint8Array(GX * GY);
const dynViaBlock = new Int32Array(GX * GY); // 0=free, >0=pairId

function markRect(arr, lIdx, x1, y1, x2, y2, val) {
  const gx1 = Math.max(0, Math.floor(x1 / GRID));
  const gy1 = Math.max(0, Math.floor(y1 / GRID));
  const gx2 = Math.min(GX - 1, Math.ceil(x2 / GRID));
  const gy2 = Math.min(GY - 1, Math.ceil(y2 / GRID));
  for (let gy = gy1; gy <= gy2; gy++) {
    const row = gy * GX;
    for (let gx = gx1; gx <= gx2; gx++) {
      if (val === -1 || arr[lIdx][row + gx] === 0) arr[lIdx][row + gx] = val;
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

// 3. Static keepouts: board edges, RF antenna, mechanical slots
const edgeM = 18;
markRect(occNet, 0, 0, 0, W, edgeM, -1); markRect(occNet, 1, 0, 0, W, edgeM, -1);
markRect(occNet, 0, 0, H - edgeM, W, H, -1); markRect(occNet, 1, 0, H - edgeM, W, H, -1);
markRect(occNet, 0, 0, 0, edgeM, H, -1); markRect(occNet, 1, 0, 0, edgeM, H, -1);
markRect(occNet, 0, W - edgeM, 0, W, H, -1); markRect(occNet, 1, W - edgeM, 0, W, H, -1);

if (ANTENNA_KEEPOUT) {
  const [x1, y1, x2, y2] = ANTENNA_KEEPOUT;
  markRect(occNet, 0, x1, y1, x2, y2, -1);
  markRect(occNet, 1, x1, y1, x2, y2, -1);
  markViaRect(staticViaBlock, x1 - 10, y1 - 10, x2 + 10, y2 + 10, 1);
}
for (const [x1, y1, x2, y2] of SLOT_KEEPOUTS) {
  markRect(occNet, 0, x1, y1, x2, y2, -1);
  markRect(occNet, 1, x1, y1, x2, y2, -1);
  markViaRect(staticViaBlock, x1 - 18, y1 - 18, x2 + 18, y2 + 18, 1);
}

// 4. Mark pads with strict clearance (lock unused __NONET__ pads as -1 permanently!)
for (const p of pads) {
  const val = p.net === '__NONET__' ? -1 : netToId[p.net];
  const clr = p.fbox ? 3 : 7;
  if (p.layer === 1 || p.layer === 12) markRect(padOcc, 0, p.x - p.hw - clr, p.y - p.hh - clr, p.x + p.hw + clr, p.y + p.hh + clr, val);
  if (p.layer === 2 || p.layer === 12) markRect(padOcc, 1, p.x - p.hw - clr, p.y - p.hh - clr, p.x + p.hw + clr, p.y + p.hh + clr, val);
  if (p.isTH) markViaRect(staticViaBlock, p.x - 42, p.y - 42, p.x + 42, p.y + 42, 1);
}

// 5. Commit staggered fine-pitch escape fanout stubs (4.0 mil)
const escapeIds = [];
for (const p of pads) {
  if ((p.ex !== p.x || p.ey !== p.y) && p.net !== '__NONET__' && !PLANE_NET_SET.has(p.net)) {
    const line = await eda.pcb_PrimitiveLine.create(p.net, p.layer, p.x, p.y, p.ex, p.ey, FINE_ESCAPE_WIDTH, false);
    if (line && typeof line.getState_PrimitiveId === 'function') escapeIds.push(line.getState_PrimitiveId());
    const lIdx = p.layer === 2 ? 1 : 0;
    const nid = netToId[p.net];
    markRect(occNet, lIdx, Math.min(p.x, p.ex) - 4, Math.min(p.y, p.ey) - 4, Math.max(p.x, p.ex) + 4, Math.max(p.y, p.ey) + 4, nid);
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
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (!cellFree(0, gx + dx, gy + dy, nid) || !cellFree(1, gx + dx, gy + dy, nid)) return false;
    }
  }
  return true;
}

// Strict A* (probe=false => hard obstacle; probe=true => high penalty on rip-up-able owners, NEVER on -1 or pads!)
function astarRoute(pA, pB, nid, probe) {
  const N = GX * GY * 2;
  const gScore = new Float32Array(N); gScore.fill(1e9);
  const parent = new Int32Array(N); parent.fill(-1);
  const closed = new Uint8Array(N);
  const heap = new MinHeap();

  const startLayers = pA.layer === 12 ? [0, 1] : [pA.layer === 2 ? 1 : 0];
  const endLayers = new Set(pB.layer === 12 ? [0, 1] : [pB.layer === 2 ? 1 : 0]);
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
  while (heap.size > 0 && iters < 140000) {
    iters++;
    const cur = heap.pop(); const idx = cur.idx;
    if (closed[idx]) continue; closed[idx] = 1;
    const lIdx = idx >= GX * GY ? 1 : 0;
    const rem = idx - lIdx * GX * GY;
    const gy = Math.floor(rem / GX); const gx = rem - gy * GX;
    if (gx === egx && gy === egy && endLayers.has(lIdx)) { foundIdx = idx; break; }

    const cg = gScore[idx];
    for (const [dx, dy] of dirs) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < 4 || nx >= GX - 4 || ny < 4 || ny >= GY - 4) continue;
      const nIdx = (lIdx * GY + ny) * GX + nx;
      if (closed[nIdx]) continue;
      const flat = ny * GX + nx;
      const pVal = padOcc[lIdx][flat];
      const nearPad = (Math.abs(nx - egx) <= 2 && Math.abs(ny - egy) <= 2) || (Math.abs(nx - sgx) <= 2 && Math.abs(ny - sgy) <= 2);
      if (!nearPad && pVal !== 0 && pVal !== nid) continue; // NEVER graze pads or __NONET__ (-1)!

      const oNet = occNet[lIdx][flat];
      let extra = 0;
      if (oNet !== 0 && oNet !== nid) {
        if (!probe || oNet === -1 || occOwner[lIdx][flat] === 0) continue;
        extra = 45.0; // rip-up cost for existing routed pair
      }
      const stepCost = (lIdx === 0 ? (dx !== 0 ? 1.0 : 1.35) : (dy !== 0 ? 1.0 : 1.35)) + extra;
      const ng = cg + stepCost;
      if (ng < gScore[nIdx]) {
        gScore[nIdx] = ng; parent[nIdx] = idx;
        heap.push({ idx: nIdx, f: ng + Math.abs(egx - nx) + Math.abs(egy - ny) });
      }
    }
    const nl = 1 - lIdx;
    const vIdx = (nl * GY + gy) * GX + gx;
    if (!closed[vIdx] && !staticViaBlock[gy * GX + gx]) {
      const canVia = probe ? (padOcc[0][gy * GX + gx] === 0 || padOcc[0][gy * GX + gx] === nid) && (padOcc[1][gy * GX + gx] === 0 || padOcc[1][gy * GX + gx] === nid) : viaFree(gx, gy, nid);
      if (canVia) {
        const extra = (probe && dynViaBlock[gy * GX + gx] > 0) ? 55.0 : 0;
        const ng = cg + 14.0 + extra;
        if (ng < gScore[vIdx]) {
          gScore[vIdx] = ng; parent[vIdx] = idx;
          heap.push({ idx: vIdx, f: ng + Math.abs(egx - gx) + Math.abs(egy - gy) });
        }
      }
    }
  }
  if (foundIdx === -1) return null;
  const path = [];
  let cur = foundIdx;
  while (cur !== -1) {
    const lIdx = cur >= GX * GY ? 1 : 0;
    const rem = cur - lIdx * GX * GY;
    const gy = Math.floor(rem / GX); const gx = rem - gy * GX;
    path.push({ l: lIdx, gx, gy }); cur = parent[cur];
  }
  path.reverse();
  return path;
}

// Track active committed pairs so rip-up can delete primitives & rebuild occupancy cleanly
const activePairs = new Map(); // pairId -> { pair, lineIds, viaIds, cells, viaBoxes }

async function commitPair(pair, path) {
  const { pairId, net, nid, pA, pB, width } = pair;
  const runs = [], vias = [];
  const lineIds = [], viaIds = [];
  const cells = [], viaBoxes = [];
  let curRun = { l: path[0].l, pts: [[pA.ex, pA.ey]] };
  const trackClr = width >= 8 ? 7 : 5;

  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1], curr = path[i];
    if (curr.l !== prev.l) {
      const vx = prev.gx * GRID, vy = prev.gy * GRID;
      curRun.pts.push([vx, vy]); runs.push(curRun); vias.push([vx, vy]);
      markOwnerRect(0, vx - 14, vy - 14, vx + 14, vy + 14, nid, pairId);
      markOwnerRect(1, vx - 14, vy - 14, vx + 14, vy + 14, nid, pairId);
      cells.push([0, vx - 14, vy - 14, vx + 14, vy + 14], [1, vx - 14, vy - 14, vx + 14, vy + 14]);
      markViaRect(dynViaBlock, vx - 26, vy - 26, vx + 26, vy + 26, pairId);
      viaBoxes.push([vx - 26, vy - 26, vx + 26, vy + 26]);
      curRun = { l: curr.l, pts: [[vx, vy]] };
    } else {
      const cx = curr.gx * GRID, cy = curr.gy * GRID;
      curRun.pts.push([cx, cy]);
      markOwnerRect(curr.l, cx - trackClr, cy - trackClr, cx + trackClr, cy + trackClr, nid, pairId);
      cells.push([curr.l, cx - trackClr, cy - trackClr, cx + trackClr, cy + trackClr]);
    }
  }
  curRun.pts.push([pB.ex, pB.ey]); runs.push(curRun);

  for (const [vx, vy] of vias) {
    const v = await eda.pcb_PrimitiveVia.create(net, vx, vy, VIA_HOLE, VIA_DIA);
    if (v && typeof v.getState_PrimitiveId === 'function') viaIds.push(v.getState_PrimitiveId());
  }

  for (const run of runs) {
    // Compress collinear points
    const pts = [run.pts[0]];
    for (let i = 1; i < run.pts.length - 1; i++) {
      const a = pts[pts.length - 1], b = run.pts[i], c = run.pts[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue;
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) > 1e-3) pts.push(b);
    }
    const last = run.pts[run.pts.length - 1];
    if (Math.hypot(last[0] - pts[pts.length - 1][0], last[1] - pts[pts.length - 1][1]) >= 1) pts.push(last);

    // Apply short 45-degree miters
    const mitered = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
      const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      const dot = (v1x * v2x + v1y * v2y) / (l1 * l2 || 1);
      if (Math.abs(dot) < 0.05 && l1 > 8 && l2 > 8) {
        const m = Math.min(8, l1 * 0.3, l2 * 0.3);
        mitered.push([p1[0] + (v1x / l1) * m, p1[1] + (v1y / l1) * m]);
        mitered.push([p1[0] + (v2x / l2) * m, p1[1] + (v2y / l2) * m]);
      } else { mitered.push(p1); }
    }
    mitered.push(pts[pts.length - 1]);

    const layerId = run.l === 0 ? 1 : 2;
    for (let i = 0; i < mitered.length - 1; i++) {
      const a = mitered[i], b = mitered[i + 1];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.5) {
        const nearFine = FINE_PITCH_BOXES.some(fb =>
          (a[0] >= fb.x1 - 40 && a[0] <= fb.x2 + 40 && a[1] >= fb.y1 - 40 && a[1] <= fb.y2 + 40) ||
          (b[0] >= fb.x1 - 40 && b[0] <= fb.x2 + 40 && b[1] >= fb.y1 - 40 && b[1] <= fb.y2 + 40)
        );
        const w = nearFine ? Math.min(width, FINE_ESCAPE_WIDTH) : width;
        const ln = await eda.pcb_PrimitiveLine.create(net, layerId, a[0], a[1], b[0], b[1], w, false);
        if (ln && typeof ln.getState_PrimitiveId === 'function') lineIds.push(ln.getState_PrimitiveId());
      }
    }
  }
  activePairs.set(pairId, { pair, lineIds, viaIds, cells, viaBoxes });
}

async function ripupPair(pairId) {
  const rec = activePairs.get(pairId);
  if (!rec) return null;
  if (rec.lineIds.length) await eda.pcb_PrimitiveLine.delete(rec.lineIds);
  if (rec.viaIds.length) await eda.pcb_PrimitiveVia.delete(rec.viaIds);
  activePairs.delete(pairId);
  return rec.pair;
}

function rebuildDynamicOcc() {
  for (let l = 0; l < 2; l++) {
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

// 6. Build MST connection pairs sorted by explicit netOrder or auto shortest-span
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

const allPairs = [];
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
    allPairs.push({ pairId: nextPairId++, net, nid, pA, pB, width });
  }
}

// 7. Route with strict Rip-up & Retry loop
let queue = allPairs.slice();
let failedPairs = [];
let ripupCount = 0;

for (let round = 0; round <= MAX_RIPUP_ROUNDS; round++) {
  const nextFailed = [];
  const rippedBack = [];

  for (const pair of queue) {
    const path = astarRoute(pair.pA, pair.pB, pair.nid, false);
    if (path) {
      await commitPair(pair, path);
      continue;
    }
    if (round < MAX_RIPUP_ROUNDS) {
      // Probe path allowed to cross lower/existing routed owners (never pads or -1)
      const probePath = astarRoute(pair.pA, pair.pB, pair.nid, true);
      if (probePath) {
        const blockers = new Set();
        for (const node of probePath) {
          const flat = node.gy * GX + node.gx;
          const o = occOwner[node.l][flat];
          if (o > 0 && o !== pair.pairId) blockers.add(o);
          const vo = dynViaBlock[flat];
          if (vo > 0 && vo !== pair.pairId) blockers.add(vo);
        }
        if (blockers.size > 0 && blockers.size <= 4) {
          for (const bid of blockers) {
            const ripped = await ripupPair(bid);
            if (ripped) { rippedBack.push(ripped); ripupCount++; }
          }
          rebuildDynamicOcc();
          const retryPath = astarRoute(pair.pA, pair.pB, pair.nid, false);
          if (retryPath) {
            await commitPair(pair, retryPath);
            continue;
          }
        }
      }
    }
    nextFailed.push(pair);
  }

  failedPairs = nextFailed;
  if (rippedBack.length === 0 && failedPairs.length === 0) break;
  if (round < MAX_RIPUP_ROUNDS && (rippedBack.length > 0)) {
    queue = failedPairs.concat(rippedBack);
  } else {
    failedPairs = failedPairs.concat(rippedBack);
    break;
  }
}

// 8. Drop dedicated local plane vias for SMD pads on planeNets
const planeViaCounts = {};
for (const targetNet of PLANE_NETS) {
  const nid = netToId[targetNet] || 999;
  const tPads = pads.filter(p => p.net === targetNet && (p.layer === 1 || p.layer === 2));
  let count = 0;
  for (const tp of tPads) {
    let placed = false;
    for (const dist of [4, 5, 6, 7, 8, 9, 10]) {
      const offsets = [[dist, 0], [-dist, 0], [0, dist], [0, -dist], [dist, dist], [-dist, -dist], [dist, -dist], [-dist, dist]];
      for (const [dx, dy] of offsets) {
        const gx = tp.gx + dx, gy = tp.gy + dy;
        if (viaFree(gx, gy, nid)) {
          const vx = gx * GRID, vy = gy * GRID;
          await eda.pcb_PrimitiveLine.create(targetNet, tp.layer, tp.x, tp.y, vx, vy, 5.5, false);
          await eda.pcb_PrimitiveVia.create(targetNet, vx, vy, VIA_HOLE, VIA_DIA);
          markRect(occNet, 0, vx - 14, vy - 14, vx + 14, vy + 14, nid);
          markRect(occNet, 1, vx - 14, vy - 14, vx + 14, vy + 14, nid);
          markViaRect(staticViaBlock, vx - 26, vy - 26, vx + 26, vy + 26, 1);
          count++; placed = true; break;
        }
      }
      if (placed) break;
    }
  }
  planeViaCounts[targetNet] = count;
}

// 9. Build safe pour polygon cutting out RF antenna keepout and left/right edge slots
const pourMargin = 18;
function buildSafePourPolygon() {
  // Base clockwise rectangle starting bottom-left; notch out antenna (top) & left-edge slots
  const pts = [pourMargin, pourMargin, 'L', W - pourMargin, pourMargin, W - pourMargin, H - pourMargin];
  if (ANTENNA_KEEPOUT) {
    const [ax1, ay1, ax2] = ANTENNA_KEEPOUT;
    pts.push(ax2, H - pourMargin, ax2, ay1, ax1, ay1, ax1, H - pourMargin);
  }
  pts.push(pourMargin, H - pourMargin);
  // Notch out left-edge slots (e.g. USB-C mechanical mounting slots)
  const leftSlots = SLOT_KEEPOUTS.filter(s => s[0] <= pourMargin + 20).sort((a, b) => b[3] - a[3]);
  for (const [, sy1, sx2, sy2] of leftSlots) {
    pts.push(pourMargin, sy2, sx2, sy2, sx2, sy1, pourMargin, sy1);
  }
  pts.push(pourMargin, pourMargin);
  return eda.pcb_MathPolygon.createPolygon(pts);
}

const safePoly = buildSafePourPolygon();
for (const pdef of POUR_DEFS) {
  const pour = await eda.pcb_PrimitivePour.create(pdef.net, pdef.layer, safePoly, 'solid', false, pdef.name, 0, 8, false);
  if (pour && typeof pour.rebuildCopperRegion === 'function') {
    await pour.rebuildCopperRegion();
  }
}

await eda.pcb_Document.zoomToBoardOutline();
await eda.pcb_Document.save();

const lines = await eda.pcb_PrimitiveLine.getAll();
const vias = await eda.pcb_PrimitiveVia.getAll();
const ratlines = await eda.pcb_Document.getRatlines();
const rCount = (ratlines && ratlines.total != null) ? ratlines.total : (Array.isArray(ratlines) ? ratlines.length : 0);
const drc = await eda.pcb_Drc.checkDetailed(true, false);
const vList = (drc && drc.violations) ? drc.violations : [];
const drcByType = {};
for (const v of vList) drcByType[v.errorType] = (drcByType[v.errorType] || 0) + 1;

return {
  boardSizeMil: [W, H],
  routedPairs: activePairs.size,
  totalPairs: allPairs.length,
  failedPairs: failedPairs.map(f => ({ net: f.net, a: [f.pA.x, f.pA.y], b: [f.pB.x, f.pB.y] })),
  ripupCount,
  escapeCount: escapeIds.length,
  planeViaCounts,
  lineCount: (lines || []).length,
  viaCount: (vias || []).length,
  ratlineCount: rCount,
  drcTotal: vList.length,
  drcByType
};
