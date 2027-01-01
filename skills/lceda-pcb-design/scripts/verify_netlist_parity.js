// Compare all schematic pages associated with a board against the PCB netlist.
// This diagnoses parity only; expectedNets is checked even when a component is
// missing from one side. Duplicate designators/pins and failed tab restoration
// are surfaced explicitly instead of being silently overwritten.

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const boardName = typeof cfg.boardName === 'string' ? cfg.boardName.trim() : '';
const componentRefs = Array.isArray(cfg.componentRefs) ? cfg.componentRefs.map(String) : [];
const expectedNets = cfg.expectedNets && typeof cfg.expectedNets === 'object' ? cfg.expectedNets : {};

if (!boardName) throw new Error('args.boardName is required');

const pcbs = (await eda.dmt_Pcb.getAllPcbsInfo()) || [];
const matchingPcbs = pcbs.filter(p => p.parentBoardName === boardName);
if (matchingPcbs.length !== 1) throw new Error(`Expected one PCB for ${boardName}; found ${matchingPcbs.length}`);
const pcbInfo = matchingPcbs[0];

const schematics = (await eda.dmt_Schematic.getAllSchematicsInfo()) || [];
const matchingSchematics = schematics.filter(s => s.parentBoardName === boardName);
if (matchingSchematics.length !== 1) throw new Error(`Expected one schematic document for ${boardName}; found ${matchingSchematics.length}`);
const schematicInfo = matchingSchematics[0];
const schematicPages = Array.isArray(schematicInfo.page) ? schematicInfo.page.filter(p => p && p.uuid) : [];
if (!schematicPages.length) throw new Error(`No schematic pages found for board ${boardName}`);

async function activate(uuid, label) {
  const tabId = await eda.dmt_EditorControl.openDocument(uuid);
  if (!tabId) throw new Error(`Could not open ${label}`);
  if (!(await eda.dmt_EditorControl.activateDocument(tabId))) throw new Error(`Could not activate ${label}`);
  if (!(await eda.dmt_EditorControl.waitForDocumentReady(tabId, 30000))) throw new Error(`${label} did not become ready`);
  return tabId;
}

function parseNetlist(netlistText, label) {
  if (!netlistText) throw new Error(`${label} netlist export returned empty data`);
  let parsed;
  try {
    parsed = JSON.parse(netlistText);
  } catch (error) {
    throw new Error(`${label} netlist JSON parse failed: ${String(error && error.message ? error.message : error)}`);
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.components || typeof parsed.components !== 'object') {
    throw new Error(`${label} netlist has no components object`);
  }
  return parsed;
}

function addComponents(target, parsed, label, pageName) {
  const duplicateRefs = [];
  for (const component of Object.values(parsed.components)) {
    const ref = component && component.props && component.props.Designator;
    if (!ref) continue;
    const key = String(ref);
    if (target.has(key)) {
      duplicateRefs.push({ ref: key, firstPage: target.get(key).pageName, duplicatePage: pageName });
      continue;
    }
    target.set(key, { component, pageName, source: label });
  }
  return duplicateRefs;
}

function pinNetMap(component, ref, side) {
  const map = new Map();
  const duplicatePins = [];
  const pinInfo = component && component.pinInfoMap && typeof component.pinInfoMap === 'object'
    ? component.pinInfoMap : {};
  for (const pin of Object.values(pinInfo)) {
    if (!pin || pin.number == null) continue;
    const number = String(pin.number);
    if (map.has(number)) duplicatePins.push({ ref, side, pin: number });
    map.set(number, pin.net == null ? '' : String(pin.net));
  }
  return { map, duplicatePins };
}

const schematicComponents = new Map();
const pcbComponents = new Map();
const duplicateDesignators = [];
const pageSummaries = [];
let pcbTabId = null;
let primaryError = null;
let restoreError = null;

try {
  for (const page of schematicPages) {
    await activate(page.uuid, `schematic ${schematicInfo.name}/${page.name}`);
    const schFile = await eda.sch_ManufactureData.getNetlistFile(`${boardName}_${page.name}_schematic_netlist`, 'JLCEDA');
    if (!schFile) throw new Error(`Schematic netlist export returned no file for page ${page.name}`);
    const pageComponents = parseNetlist(await schFile.text(), `Schematic page ${page.name}`);
    const duplicates = addComponents(schematicComponents, pageComponents, 'schematic', String(page.name || page.uuid));
    duplicateDesignators.push(...duplicates);
    pageSummaries.push({ name: page.name || null, uuid: page.uuid, componentCount: Object.keys(pageComponents.components).length });
  }

  pcbTabId = await activate(pcbInfo.uuid, `PCB ${pcbInfo.name}`);
  const pcbFile = await eda.pcb_ManufactureData.getNetlistFile(`${boardName}_pcb_netlist`, 'JLCEDA');
  if (!pcbFile) throw new Error('PCB netlist export returned no file');
  const pcbNetlist = parseNetlist(await pcbFile.text(), 'PCB');
  duplicateDesignators.push(...addComponents(pcbComponents, pcbNetlist, 'PCB', String(pcbInfo.name || boardName)));
} catch (error) {
  primaryError = String(error && error.message ? error.message : error);
} finally {
  try {
    if (!pcbTabId) pcbTabId = await eda.dmt_EditorControl.openDocument(pcbInfo.uuid);
    if (pcbTabId) {
      if (!(await eda.dmt_EditorControl.activateDocument(pcbTabId))) throw new Error('PCB tab activation returned false');
      if (!(await eda.dmt_EditorControl.waitForDocumentReady(pcbTabId, 30000))) throw new Error('PCB tab did not become ready');
    } else {
      throw new Error('Could not open PCB tab for restoration');
    }
  } catch (error) {
    restoreError = String(error && error.message ? error.message : error);
  }
}

if (primaryError) throw new Error(`Netlist parity failed: ${primaryError}${restoreError ? `; PCB restore also failed: ${restoreError}` : ''}`);

const refs = componentRefs.length
  ? [...new Set(componentRefs)]
  : Array.from(new Set([...schematicComponents.keys(), ...pcbComponents.keys()]));
const results = [];
for (const ref of refs) {
  const schEntry = schematicComponents.get(ref);
  const pcbEntry = pcbComponents.get(ref);
  const issues = [];
  const detail = { ref, issues };
  if (!schEntry) issues.push('missing-from-schematic');
  if (!pcbEntry) issues.push('missing-from-pcb');

  const sch = schEntry && schEntry.component;
  const pcb = pcbEntry && pcbEntry.component;
  const schSupplier = sch && sch.props && sch.props['Supplier Part'] != null ? String(sch.props['Supplier Part']).trim() : '';
  const pcbSupplier = pcb && pcb.props && pcb.props['Supplier Part'] != null ? String(pcb.props['Supplier Part']).trim() : '';
  if (sch && pcb && schSupplier !== pcbSupplier && (schSupplier || pcbSupplier)) {
    issues.push(schSupplier && pcbSupplier ? `supplier-mismatch:${schSupplier}/${pcbSupplier}` : `supplier-missing-on-${schSupplier ? 'pcb' : 'schematic'}`);
  }

  const schPins = sch ? pinNetMap(sch, ref, 'schematic') : { map: new Map(), duplicatePins: [] };
  const pcbPins = pcb ? pinNetMap(pcb, ref, 'pcb') : { map: new Map(), duplicatePins: [] };
  const duplicatePins = [...schPins.duplicatePins, ...pcbPins.duplicatePins];
  if (duplicatePins.length) issues.push('duplicate-pin-number');
  const pinNumbers = new Set([...schPins.map.keys(), ...pcbPins.map.keys()]);
  const pinMismatches = [];
  for (const pin of pinNumbers) {
    const hasSch = schPins.map.has(pin);
    const hasPcb = pcbPins.map.has(pin);
    const schNet = schPins.map.get(pin) ?? null;
    const pcbNet = pcbPins.map.get(pin) ?? null;
    if (hasSch !== hasPcb || schNet !== pcbNet) pinMismatches.push({ pin, schematicHasPin: hasSch, pcbHasPin: hasPcb, schematicNet: schNet, pcbNet });
  }
  if (pinMismatches.length) issues.push('pin-net-mismatch');

  const expectations = expectedNets[ref] && typeof expectedNets[ref] === 'object' ? expectedNets[ref] : {};
  const expectedMismatches = [];
  for (const [pin, expectedNet] of Object.entries(expectations)) {
    const key = String(pin);
    const expected = String(expectedNet);
    const schHasPin = schPins.map.has(key);
    const pcbHasPin = pcbPins.map.has(key);
    const schNet = schPins.map.get(key) ?? null;
    const pcbNet = pcbPins.map.get(key) ?? null;
    if (!schHasPin || !pcbHasPin || schNet !== expected || pcbNet !== expected) {
      expectedMismatches.push({ pin: key, expected, schematicHasPin: schHasPin, pcbHasPin, schematicNet: schNet, pcbNet });
    }
  }
  if (expectedMismatches.length) issues.push('expected-net-mismatch');
  Object.assign(detail, {
    supplierPart: schSupplier || pcbSupplier || null,
    schematicPage: schEntry ? schEntry.pageName : null,
    schematicPins: Object.fromEntries(schPins.map),
    pcbPins: Object.fromEntries(pcbPins.map),
    duplicatePins,
    pinMismatches,
    expectedMismatches
  });
  results.push(detail);
}

return {
  boardName,
  schematic: schematicInfo.name,
  schematicPages: pageSummaries,
  pcb: pcbInfo.name,
  componentCount: results.length,
  duplicateDesignators,
  restoreError,
  passed: results.every(result => result.issues.length === 0) && duplicateDesignators.length === 0 && !restoreError,
  results
};
