// Reusable JLCEDA Pro script: automate PCB silkscreen hygiene (Three-No Rule + functional labels).
// Invoke via:
//   lceda-pro invoke --session <id> --code-file "<path>/silkscreen_tidy.js" --args '{"boardWidth":1575,"boardHeight":1340,"hidePassiveRefdes":true}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const W = typeof cfg.boardWidth === 'number' ? cfg.boardWidth : null;
const H = typeof cfg.boardHeight === 'number' ? cfg.boardHeight : null;
const MARGIN = typeof cfg.margin === 'number' ? cfg.margin : 25;
const FONT_SIZE = typeof cfg.fontSize === 'number' ? cfg.fontSize : 28;
const LINE_WIDTH = typeof cfg.lineWidth === 'number' ? cfg.lineWidth : 4.5;
const HIDE_PASSIVES = cfg.hidePassiveRefdes !== false;
const KEEPOUTS = Array.isArray(cfg.keepoutBoxes) ? cfg.keepoutBoxes : [];
const LABELS = Array.isArray(cfg.labels) ? cfg.labels : [];

function normalizeRotation(rot) {
  const r = ((Math.round(rot || 0) % 360) + 360) % 360;
  // Max two readable orientations: 0 (L->R) or 90 (B->T)
  if (r === 180) return 0;
  if (r === 270) return 90;
  if (r === 0 || r === 90) return r;
  return (r < 45 || r >= 315 || (r >= 135 && r < 225)) ? 0 : 90;
}

function insideBox(x, y, box) {
  return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
}

let modifiedAttrs = 0;
let hiddenPassives = 0;
let clampedCount = 0;

const attrs = await eda.pcb_PrimitiveAttribute.getAll();
for (const a of (attrs || [])) {
  const key = typeof a.getState_Key === 'function' ? a.getState_Key() : '';
  const val = typeof a.getState_Value === 'function' ? String(a.getState_Value() || '') : '';
  if (key !== 'Designator' && key !== 'Name') continue;

  const id = a.getState_PrimitiveId();
  const curRot = typeof a.getState_Rotation === 'function' ? a.getState_Rotation() : 0;
  let x = typeof a.getState_X === 'function' ? a.getState_X() : 0;
  let y = typeof a.getState_Y === 'function' ? a.getState_Y() : 0;
  const opts = {};

  // Hide cramped R/C refdes on dense boards (keep U/J/USB/SPK/MK/SW/LED visible)
  if (key === 'Designator' && HIDE_PASSIVES && /^(R|C)\d+$/i.test(val.trim())) {
    opts.valueVisible = false;
    hiddenPassives++;
  } else if (key === 'Designator') {
    opts.fontSize = FONT_SIZE;
    opts.lineWidth = LINE_WIDTH;
    const normRot = normalizeRotation(curRot);
    if (normRot !== curRot) opts.rotation = normRot;

    // Clamp inside board outline
    const ox = x, oy = y;
    if (W != null) x = Math.max(MARGIN, Math.min(W - MARGIN, x));
    if (H != null) y = Math.max(MARGIN, Math.min(H - MARGIN, y));

    // Nudge out of explicit keepout boxes (slots, pads, antenna)
    for (const box of KEEPOUTS) {
      if (insideBox(x, y, box)) {
        const dLeft = Math.abs(x - box[0]);
        const dRight = Math.abs(box[2] - x);
        const dBot = Math.abs(y - box[1]);
        const dTop = Math.abs(box[3] - y);
        const m = Math.min(dLeft, dRight, dBot, dTop);
        if (m === dTop) y = box[3] + 22;
        else if (m === dBot) y = box[1] - 22;
        else if (m === dRight) x = box[2] + 22;
        else x = box[0] - 22;
      }
    }
    if (W != null) x = Math.max(MARGIN, Math.min(W - MARGIN, x));
    if (H != null) y = Math.max(MARGIN, Math.min(H - MARGIN, y));

    if (x !== ox || y !== oy) {
      opts.x = x;
      opts.y = y;
      clampedCount++;
    }
  }

  if (Object.keys(opts).length > 0) {
    await eda.pcb_PrimitiveAttribute.modify(id, opts);
    modifiedAttrs++;
  }
}

// Create requested functional silkscreen labels (Top Silkscreen layer = 3 by default)
let createdLabels = 0;
for (const lbl of LABELS) {
  await eda.pcb_PrimitiveString.create(
    lbl.layer || 3,
    lbl.x,
    lbl.y,
    lbl.text,
    lbl.fontFamily || 'default',
    lbl.fontSize || FONT_SIZE,
    lbl.lineWidth || LINE_WIDTH,
    lbl.alignMode || 5, // CENTER
    normalizeRotation(lbl.rotation || 0),
    false,
    0,
    lbl.layer === 4, // mirror on Bottom Silkscreen
    false
  );
  createdLabels++;
}

await eda.pcb_Document.save();

return {
  modifiedAttrs,
  hiddenPassives,
  clampedCount,
  createdLabels
};
