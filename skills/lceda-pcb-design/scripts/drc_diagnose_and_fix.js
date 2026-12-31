// Reusable JLCEDA Pro script: diagnose DRC violations grouped by type and list all ratlines.
// Invoke via:
//   lceda-pro invoke --session <id> --code-file "<path>/drc_diagnose_and_fix.js" --args '{"syncNetlist":false,"rebuildPours":true}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const syncImportRequested = cfg.syncNetlist === true;
let syncImportSucceeded = false;
let rebuiltPours = 0;

if (syncImportRequested) {
  syncImportSucceeded = !!(await eda.pcb_Document.importChanges());
}

if (cfg.rebuildPours === true) {
  const pours = await eda.pcb_PrimitivePour.getAll();
  for (const p of (pours || [])) {
    if (typeof p.rebuildCopperRegion === 'function') {
      await p.rebuildCopperRegion();
      rebuiltPours++;
    }
  }
}

if (syncImportSucceeded || rebuiltPours > 0) {
  await eda.pcb_Document.save();
}

const drc = await eda.pcb_Drc.checkDetailed({ includeGroups: true });
const vList = (drc && drc.violations) ? drc.violations : [];
const groups = {};
for (const v of vList) {
  const key = `${v.errorType} | ${v.obj1Type || '?'} <-> ${v.obj2Type || '?'}`;
  if (!groups[key]) groups[key] = { count: 0, samples: [] };
  groups[key].count++;
  if (groups[key].samples.length < 5) {
    groups[key].samples.push({
      rule: v.ruleName || null,
      id1: v.obj1 || null,
      id2: v.obj2 || null,
      x: Math.round((v.position?.x || 0) * 10) / 10,
      y: Math.round((v.position?.y || 0) * 10) / 10,
      minDist: v.minDistance != null ? Math.round(v.minDistance * 1000) / 1000 : null,
      clearance: v.clearance != null ? Math.round(v.clearance * 1000) / 1000 : null,
      layers: v.layerIds || []
    });
  }
}

const ratlines = await eda.pcb_Document.getRatlines();
const ratItems = (ratlines && ratlines.items) ? ratlines.items : (Array.isArray(ratlines) ? ratlines : []);
const ratCount = (ratlines && ratlines.total != null) ? ratlines.total : ratItems.length;

return {
  syncImportRequested,
  syncImportSucceeded,
  // Deprecated compatibility alias. This is the importChanges() result, not netlist parity.
  synced: syncImportSucceeded,
  rebuiltPours,
  drcTotal: vList.length,
  drcState: drc ? drc.state : null,
  groups,
  ratlineCount: ratCount,
  ratlines: ratItems.map(r => ({
    net: r.net,
    start: [Math.round(r.start.x * 10) / 10, Math.round(r.start.y * 10) / 10],
    end: [Math.round(r.end.x * 10) / 10, Math.round(r.end.y * 10) / 10],
    length: r.length != null ? Math.round(r.length * 10) / 10 : null
  }))
};
