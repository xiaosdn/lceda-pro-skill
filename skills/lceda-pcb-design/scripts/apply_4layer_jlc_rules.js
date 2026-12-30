// Reusable JLCEDA Pro script: activate 4-layer stackup and apply JLCPCB 1oz free-fab DRC rules.
// Invoke via:
//   lceda-pro invoke --session <id> --code-file "<path>/apply_4layer_jlc_rules.js" --args '{"layers":4}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const layers = Number.isInteger(cfg.layers) ? cfg.layers : 4;
const minTrackMm = typeof cfg.minTrackMm === 'number' ? cfg.minTrackMm : 0.09;
const minViaHoleMm = typeof cfg.minViaHoleMm === 'number' ? cfg.minViaHoleMm : 0.20;
const minViaDiaMm = typeof cfg.minViaDiaMm === 'number' ? cfg.minViaDiaMm : 0.45;
const minSpacingMm = typeof cfg.minSpacingMm === 'number' ? cfg.minSpacingMm : 0.09;

// 1. Activate requested copper layer count (4 => layers 1, 15, 16, 2)
await eda.pcb_Layer.setTheNumberOfCopperLayers(layers);

// 2. Read current rule configuration (returns { config, name })
const cur = await eda.pcb_Drc.getCurrentRuleConfiguration();
if (!cur || !cur.config) {
  throw new Error('Failed to read current DRC rule configuration');
}
const ruleConfig = cur.config;

// 3. Track min width (1 oz)
const trackData = ruleConfig.Physics &&
  ruleConfig.Physics.Track &&
  ruleConfig.Physics.Track.copperThickness1oz &&
  ruleConfig.Physics.Track.copperThickness1oz.form &&
  ruleConfig.Physics.Track.copperThickness1oz.form.data;
if (trackData && typeof trackData === 'object') {
  for (const k of Object.keys(trackData)) {
    if (trackData[k] && typeof trackData[k] === 'object') {
      trackData[k].minValue = minTrackMm;
    }
  }
}

// 4. Via size minimums (dog-bone free-fab 0.20 / 0.45 mm on 4L)
const viaForm = ruleConfig.Physics &&
  ruleConfig.Physics['Via Size'] &&
  ruleConfig.Physics['Via Size'].viaSize &&
  ruleConfig.Physics['Via Size'].viaSize.form;
if (viaForm && typeof viaForm === 'object') {
  viaForm.viaInnerdiameterMin = minViaHoleMm;
  viaForm.viaOuterdiameterMin = minViaDiaMm;
}

// 5. Safe spacing 1 oz: lower fine-pitch limits in (minSpacingMm, 0.21] down to minSpacingMm
const spacingForm = ruleConfig.Spacing &&
  ruleConfig.Spacing['Safe Spacing'] &&
  ruleConfig.Spacing['Safe Spacing'].copperThickness1oz &&
  ruleConfig.Spacing['Safe Spacing'].copperThickness1oz.form;
if (spacingForm && typeof spacingForm === 'object') {
  const walk = (obj) => {
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v === 'number' && v > minSpacingMm && v <= 0.21) {
        obj[k] = minSpacingMm;
      } else if (v && typeof v === 'object') {
        walk(v);
      }
    }
  };
  walk(spacingForm);
}

// 6. Commit ruleConfig (NOTE: pass ruleConfig, NOT outer { config, name })
const applied = await eda.pcb_Drc.overwriteCurrentRuleConfiguration(ruleConfig);
await eda.pcb_Document.save();

return {
  ok: !!applied,
  layers,
  applied: !!applied,
  ruleName: cur.name || null,
  minTrackMm,
  minViaHoleMm,
  minViaDiaMm,
  minSpacingMm
};
