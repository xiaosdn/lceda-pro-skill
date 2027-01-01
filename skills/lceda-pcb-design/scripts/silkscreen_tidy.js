// Reusable JLCEDA Pro script: clean refdes placement and add functional labels.
// Board and keepout coordinates use the same units as the project (normally mil).
// Invoke with boardBounds:[minX,minY,maxX,maxY] for offset/negative-origin boards.

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const W = typeof cfg.boardWidth === 'number' ? cfg.boardWidth : null;
const H = typeof cfg.boardHeight === 'number' ? cfg.boardHeight : null;
const rawBounds = Array.isArray(cfg.boardBounds) && cfg.boardBounds.length === 4
  ? cfg.boardBounds
  : (W != null && H != null ? [0, 0, W, H] : null);
if (rawBounds && (!rawBounds.every(Number.isFinite) || rawBounds[2] <= rawBounds[0] || rawBounds[3] <= rawBounds[1])) {
  throw new Error('args.boardBounds must be [minX,minY,maxX,maxY] with positive width and height.');
}
const BOUNDS = rawBounds;
const MARGIN = typeof cfg.margin === 'number' ? cfg.margin : 25;
const FONT_SIZE = typeof cfg.fontSize === 'number' ? cfg.fontSize : 28;
const LINE_WIDTH = typeof cfg.lineWidth === 'number' ? cfg.lineWidth : 6;
const APPLY_STYLE = cfg.applyStyle === true;
const HIDE_PASSIVES = cfg.hidePassiveRefdes !== false;
const RAW_KEEPOUTS = Array.isArray(cfg.keepoutBoxes) ? cfg.keepoutBoxes : [];
const LABELS = Array.isArray(cfg.labels) ? cfg.labels : [];
const warnings = [];

if (!Number.isFinite(MARGIN) || MARGIN < 0 || !Number.isFinite(FONT_SIZE) || FONT_SIZE <= 0 || !Number.isFinite(LINE_WIDTH) || LINE_WIDTH <= 0) {
  throw new Error('margin must be non-negative; fontSize and lineWidth must be positive finite numbers.');
}
if (BOUNDS && (BOUNDS[2] - BOUNDS[0] <= 2 * MARGIN || BOUNDS[3] - BOUNDS[1] <= 2 * MARGIN)) {
  throw new Error('Board width and height must both exceed twice the requested edge margin.');
}

function normalizeRotation(rot) {
  const r = ((Math.round(Number(rot) || 0) % 360) + 360) % 360;
  if (r === 180) return 0;
  if (r === 270) return 90;
  if (r === 0 || r === 90) return r;
  return (r < 45 || r >= 315 || (r >= 135 && r < 225)) ? 0 : 90;
}
function normalizeRect(box, index) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) {
    warnings.push({ stage: 'validateKeepout', index, error: 'Expected finite [x1,y1,x2,y2].' });
    return null;
  }
  const rect = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])];
  if (rect[0] === rect[2] || rect[1] === rect[3]) {
    warnings.push({ stage: 'validateKeepout', index, error: 'Keepout has zero width or height.' });
    return null;
  }
  return rect;
}
const KEEPOUTS = RAW_KEEPOUTS.map(normalizeRect).filter(Boolean);

function insideBounds(x, y, halfW, halfH) {
  if (!BOUNDS) return true;
  return x - halfW >= BOUNDS[0] + MARGIN && x + halfW <= BOUNDS[2] - MARGIN &&
    y - halfH >= BOUNDS[1] + MARGIN && y + halfH <= BOUNDS[3] - MARGIN;
}
function overlapsKeepout(x, y, halfW, halfH, box) {
  return x + halfW >= box[0] && x - halfW <= box[2] && y + halfH >= box[1] && y - halfH <= box[3];
}
function textHalfSize(text, rotation) {
  const width = Math.max(FONT_SIZE, String(text || '').length * FONT_SIZE * 0.65);
  const height = FONT_SIZE * 0.9;
  return rotation === 90 ? [height / 2, width / 2] : [width / 2, height / 2];
}
function nudgeOutsideKeepouts(x, y, text, rotation) {
  let [halfW, halfH] = textHalfSize(text, rotation);
  if (BOUNDS) {
    x = Math.max(BOUNDS[0] + MARGIN + halfW, Math.min(BOUNDS[2] - MARGIN - halfW, x));
    y = Math.max(BOUNDS[1] + MARGIN + halfH, Math.min(BOUNDS[3] - MARGIN - halfH, y));
  }
  for (let pass = 0; pass < KEEPOUTS.length + 1; pass++) {
    const box = KEEPOUTS.find(candidate => overlapsKeepout(x, y, halfW, halfH, candidate));
    if (!box) return { x, y, ok: insideBounds(x, y, halfW, halfH) };
    const gap = 22;
    const candidates = [
      { x, y: box[1] - gap - halfH },
      { x, y: box[3] + gap + halfH },
      { x: box[0] - gap - halfW, y },
      { x: box[2] + gap + halfW, y }
    ].filter(p => insideBounds(p.x, p.y, halfW, halfH) && !KEEPOUTS.some(k => overlapsKeepout(p.x, p.y, halfW, halfH, k)));
    if (!candidates.length) return { x, y, ok: false };
    candidates.sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - (Math.abs(b.x - x) + Math.abs(b.y - y)));
    x = candidates[0].x;
    y = candidates[0].y;
  }
  return { x, y, ok: !KEEPOUTS.some(k => overlapsKeepout(x, y, halfW, halfH, k)) && insideBounds(x, y, halfW, halfH) };
}

let modifiedAttrs = 0;
let hiddenPassives = 0;
let movedAttrs = 0;
const attrs = await eda.pcb_PrimitiveAttribute.getAll();
for (const attr of (attrs || [])) {
  const key = typeof attr.getState_Key === 'function' ? attr.getState_Key() : '';
  if (key !== 'Designator') continue;
  const value = typeof attr.getState_Value === 'function' ? String(attr.getState_Value() || '') : '';
  const id = attr.getState_PrimitiveId();
  const curRot = typeof attr.getState_Rotation === 'function' ? attr.getState_Rotation() : 0;
  const x0 = typeof attr.getState_X === 'function' ? attr.getState_X() : 0;
  const y0 = typeof attr.getState_Y === 'function' ? attr.getState_Y() : 0;
  const opts = {};

  if (HIDE_PASSIVES && /^(R|C)\d+$/i.test(value.trim())) {
    const currentlyVisible = typeof attr.getState_ValueVisible === 'function' ? attr.getState_ValueVisible() : null;
    if (currentlyVisible !== false) {
      opts.valueVisible = false;
      hiddenPassives++;
    }
  } else {
    const normRot = normalizeRotation(curRot);
    if (normRot !== curRot) opts.rotation = normRot;
    if (APPLY_STYLE) {
      opts.fontSize = FONT_SIZE;
      opts.lineWidth = LINE_WIDTH;
    }
    const result = nudgeOutsideKeepouts(x0, y0, value, normRot);
    if (!result.ok) {
      warnings.push({ stage: 'placeRefdes', designator: value, error: 'Text bounds cannot fit outside keepouts within board margins.' });
    } else if (result.x !== x0 || result.y !== y0) {
      opts.x = result.x;
      opts.y = result.y;
      movedAttrs++;
    }
  }

  if (Object.keys(opts).length) {
    await eda.pcb_PrimitiveAttribute.modify(id, opts);
    modifiedAttrs++;
  }
}

let createdLabels = 0;
const seenRequestedLabels = new Set();
for (const label of LABELS) {
  if (!label || typeof label.text !== 'string' || !label.text.trim() || !Number.isFinite(label.x) || !Number.isFinite(label.y)) {
    warnings.push({ stage: 'createLabel', error: 'Each label needs non-empty text and finite x/y.' });
    continue;
  }
  const layer = label.layer ?? 3;
  const rotation = normalizeRotation(label.rotation ?? 0);
  const key = `${layer}|${label.text}|${label.x}|${label.y}|${rotation}`;
  if (seenRequestedLabels.has(key)) continue;
  seenRequestedLabels.add(key);
  await eda.pcb_PrimitiveString.create(
    layer, label.x, label.y, label.text,
    label.fontFamily ?? 'default',
    label.fontSize ?? FONT_SIZE,
    label.lineWidth ?? LINE_WIDTH,
    label.alignMode ?? 5,
    rotation,
    false,
    0,
    layer === 4,
    false
  );
  createdLabels++;
}

if (modifiedAttrs || createdLabels) await eda.pcb_Document.save();
return { modifiedAttrs, hiddenPassives, movedAttrs, createdLabels, saved: !!(modifiedAttrs || createdLabels), warnings, note: 'Requested functional labels are de-duplicated within this invocation; cross-run label replacement is not claimed without a verified primitive string lookup/delete API.' };
