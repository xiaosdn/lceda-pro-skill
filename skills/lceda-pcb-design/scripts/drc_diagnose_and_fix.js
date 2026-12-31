// Legacy filename retained for existing commands. This script syncs optional
// schematic changes, rebuilds optional pours, then diagnoses DRC and ratlines;
// it does not repair DRC violations or route missing connections automatically.
// Invoke: {"syncNetlist":false,"rebuildPours":true}

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const syncImportRequested = cfg.syncNetlist === true;
const rebuildPoursRequested = cfg.rebuildPours === true;
const errors = [];
let syncImportSucceeded = false;
let syncImportResult = null;
let rebuiltPours = 0;
let drc = null;
let ratlineResult = null;

function messageOf(error) {
  return String(error && error.message ? error.message : error);
}

if (syncImportRequested) {
  try {
    syncImportResult = await eda.pcb_Document.importChanges();
    syncImportSucceeded = !!syncImportResult;
  } catch (error) {
    errors.push({ stage: 'syncImport', error: messageOf(error) });
  }
}

if (rebuildPoursRequested) {
  let pours = [];
  try {
    pours = (await eda.pcb_PrimitivePour.getAll()) || [];
  } catch (error) {
    errors.push({ stage: 'getPours', error: messageOf(error) });
  }
  for (let index = 0; index < pours.length; index++) {
    const pour = pours[index];
    try {
      if (typeof pour?.rebuildCopperRegion !== 'function') {
        errors.push({ stage: 'rebuildPour', index, error: 'Pour has no rebuildCopperRegion method.' });
        continue;
      }
      await pour.rebuildCopperRegion();
      rebuiltPours++;
    } catch (error) {
      errors.push({ stage: 'rebuildPour', index, id: pour?.getState_PrimitiveId?.() || null, error: messageOf(error) });
    }
  }
}

let saveAttempted = false;
let saveSucceeded = false;
if (syncImportSucceeded || rebuiltPours > 0) {
  saveAttempted = true;
  try {
    await eda.pcb_Document.save();
    saveSucceeded = true;
  } catch (error) {
    errors.push({ stage: 'save', error: messageOf(error) });
  }
}

try {
  drc = await eda.pcb_Drc.checkDetailed({ includeGroups: true });
  if (!drc) errors.push({ stage: 'drc', error: 'checkDetailed returned no result.' });
} catch (error) {
  errors.push({ stage: 'drc', error: messageOf(error) });
}

try {
  ratlineResult = await eda.pcb_Document.getRatlines();
  if (ratlineResult == null) errors.push({ stage: 'ratlines', error: 'getRatlines returned no result.' });
} catch (error) {
  errors.push({ stage: 'ratlines', error: messageOf(error) });
}

const violations = Array.isArray(drc?.violations) ? drc.violations : [];
const groups = {};
for (const violation of violations) {
  const key = `${violation.errorType || 'Unknown'} | ${violation.obj1Type || '?'} <-> ${violation.obj2Type || '?'}`;
  if (!groups[key]) groups[key] = { count: 0, samples: [] };
  groups[key].count++;
  if (groups[key].samples.length < 5) {
    groups[key].samples.push({
      rule: violation.ruleName || null,
      id1: violation.obj1 || null,
      id2: violation.obj2 || null,
      x: Math.round((violation.position?.x || 0) * 10) / 10,
      y: Math.round((violation.position?.y || 0) * 10) / 10,
      minDist: violation.minDistance != null ? Math.round(violation.minDistance * 1000) / 1000 : null,
      clearance: violation.clearance != null ? Math.round(violation.clearance * 1000) / 1000 : null,
      layers: Array.isArray(violation.layerIds) ? violation.layerIds : []
    });
  }
}

const ratlineItems = Array.isArray(ratlineResult?.items)
  ? ratlineResult.items
  : (Array.isArray(ratlineResult) ? ratlineResult : []);
const ratlineCount = Number.isFinite(ratlineResult?.total)
  ? ratlineResult.total
  : (ratlineResult == null ? null : ratlineItems.length);
const ratlines = ratlineItems.map(ratline => ({
  net: ratline?.net || null,
  start: ratline?.start ? [Math.round(ratline.start.x * 10) / 10, Math.round(ratline.start.y * 10) / 10] : null,
  end: ratline?.end ? [Math.round(ratline.end.x * 10) / 10, Math.round(ratline.end.y * 10) / 10] : null,
  length: ratline?.length != null ? Math.round(ratline.length * 10) / 10 : null
}));

return {
  ok: errors.length === 0 && !!drc && ratlineResult != null,
  boardClean: !!drc && drc.state === 'passed' && violations.length === 0 && ratlineCount === 0,
  syncImportRequested,
  syncImportSucceeded,
  syncImportResult,
  // Deprecated compatibility alias. This is the importChanges() result, not netlist parity.
  synced: syncImportSucceeded,
  rebuildPoursRequested,
  rebuiltPours,
  saveAttempted,
  saveSucceeded,
  drcAvailable: !!drc,
  drcTotal: drc ? violations.length : null,
  drcState: drc?.state || null,
  groups,
  ratlinesAvailable: ratlineResult != null,
  ratlineCount,
  ratlines,
  errors
};
