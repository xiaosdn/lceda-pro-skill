// Apply the JLC04161H 4-layer rule profile and report every field changed.
// Safe Spacing is a labeled matrix in v4.1.148+, not a numeric `form` tree.
// Only the Track-to-Track cell is reduced to the 0.09 mm copper-gap floor;
// pad, hole, slot, edge, and drill clearances retain the client's values.
// Invoke with: {"layers":4,"copperThicknessOz":1}

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const layers = Number.isInteger(cfg.layers) ? cfg.layers : 4;
const copperThicknessOz = cfg.copperThicknessOz == null ? 1 : Number(cfg.copperThicknessOz);
const minTrackMm = typeof cfg.minTrackMm === 'number' ? cfg.minTrackMm : 0.09;
const minViaHoleMm = typeof cfg.minViaHoleMm === 'number' ? cfg.minViaHoleMm : 0.20;
const minViaDiaMm = typeof cfg.minViaDiaMm === 'number' ? cfg.minViaDiaMm : 0.45;
const minSpacingMm = typeof cfg.minSpacingMm === 'number' ? cfg.minSpacingMm : 0.09;
const changedFields = [];
let stage = 'validate arguments';

function setIfChanged(target, key, value, path) {
  if (target[key] !== value) changedFields.push({ path, before: target[key], after: value });
  target[key] = value;
}

try {
  if (layers !== 4) throw new Error('This script applies the 4-layer JLC04161H profile; args.layers must be 4.');
  if (copperThicknessOz !== 1 && copperThicknessOz !== 2) {
    throw new Error('args.copperThicknessOz must be 1 or 2.');
  }
  if (![minTrackMm, minViaHoleMm, minViaDiaMm, minSpacingMm].every(Number.isFinite)) {
    throw new Error('Track, via, and spacing limits must be finite numbers.');
  }
  if (minTrackMm < 0.09 || minSpacingMm < 0.09 || minViaHoleMm < 0.20 || minViaDiaMm < 0.45) {
    throw new Error('Requested values are below the JLC04161H free-fab floors (0.09 mm trace/gap, 0.20/0.45 mm via).');
  }
  if (minViaDiaMm <= minViaHoleMm) throw new Error('minViaDiaMm must exceed minViaHoleMm.');

  const thicknessKey = `copperThickness${copperThicknessOz}oz`;
  stage = 'read current DRC rules';
  const current = await eda.pcb_Drc.getCurrentRuleConfiguration();
  const ruleConfig = current && current.config;
  if (!ruleConfig) throw new Error('Could not read the current DRC rule configuration.');

  stage = 'validate track rule schema';
  const trackData = ruleConfig.Physics?.Track?.[thicknessKey]?.form?.data;
  const trackRows = Object.entries(trackData || {}).filter(([, value]) =>
    value && typeof value === 'object' && typeof value.minValue === 'number'
  );
  if (!trackRows.length) throw new Error(`Unsupported/missing Physics.Track.${thicknessKey}.form.data schema.`);

  stage = 'validate via rule schema';
  const viaForm = ruleConfig.Physics?.['Via Size']?.viaSize?.form;
  if (!viaForm || typeof viaForm.viaInnerdiameterMin !== 'number' || typeof viaForm.viaOuterdiameterMin !== 'number') {
    throw new Error('Unsupported/missing Physics["Via Size"].viaSize.form schema.');
  }

  stage = 'validate labeled safe-spacing matrix';
  const spacingEntry = ruleConfig.Spacing?.['Safe Spacing']?.[thicknessKey];
  const rowIndex = Array.isArray(spacingEntry?.row) ? spacingEntry.row.indexOf('Track') : -1;
  const columnIndex = Array.isArray(spacingEntry?.column) ? spacingEntry.column.indexOf('Track') : -1;
  const tables = spacingEntry?.tables;
  const tableEntries = Object.entries(tables || {});
  if (rowIndex < 0 || columnIndex < 0 || !tableEntries.length) {
    throw new Error(`Unsupported/missing Spacing["Safe Spacing"].${thicknessKey} labeled matrix.`);
  }
  for (const [tableId, table] of tableEntries) {
    const cell = table?.content?.[rowIndex]?.[columnIndex];
    if (typeof cell !== 'number') throw new Error(`Safe-spacing table ${tableId} has no numeric Track-to-Track cell.`);
  }

  stage = 'apply track, via, and Track-to-Track limits';
  for (const [key, value] of trackRows) {
    setIfChanged(value, 'minValue', minTrackMm, `Physics.Track.${thicknessKey}.form.data.${key}.minValue`);
  }
  setIfChanged(viaForm, 'viaInnerdiameterMin', minViaHoleMm, 'Physics["Via Size"].viaSize.form.viaInnerdiameterMin');
  setIfChanged(viaForm, 'viaOuterdiameterMin', minViaDiaMm, 'Physics["Via Size"].viaSize.form.viaOuterdiameterMin');
  for (const [tableId, table] of tableEntries) {
    setIfChanged(table.content[rowIndex], columnIndex, minSpacingMm,
      `Spacing["Safe Spacing"].${thicknessKey}.tables.${tableId}.content[Track][Track]`);
  }

  stage = 'activate 4-layer stackup';
  await eda.pcb_Layer.setTheNumberOfCopperLayers(4);
  stage = 'save rule configuration';
  const appliedResult = await eda.pcb_Drc.overwriteCurrentRuleConfiguration(ruleConfig);
  if (appliedResult === false) throw new Error('overwriteCurrentRuleConfiguration returned false.');
  await eda.pcb_Document.save();

  return {
    ok: true,
    layers,
    copperThicknessOz,
    applied: true,
    ruleName: current.name || null,
    minTrackMm,
    minViaHoleMm,
    minViaDiaMm,
    trackToTrackSpacingMm: minSpacingMm,
    changedFieldCount: changedFields.length,
    changedFields
  };
} catch (error) {
  return {
    ok: false,
    layers,
    copperThicknessOz,
    failedStage: stage,
    changedFieldCount: changedFields.length,
    changedFields,
    error: String(error && error.message ? error.message : error)
  };
}
