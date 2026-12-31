// Verify selected component pin nets across the schematic and PCB netlists.
// Invoke after replacing boardName/componentRefs/expectedNets with the target:
//   lceda-pro invoke --session <id> --code-file ".../verify_netlist_parity.js" --args '{"boardName":"Board1","componentRefs":["F1"],"expectedNets":{"F1":{"1":"VBUS_RAW","2":"+5V"}}}'

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const boardName = typeof cfg.boardName === 'string' ? cfg.boardName : '';
const componentRefs = Array.isArray(cfg.componentRefs) ? cfg.componentRefs.map(String) : [];
const expectedNets = cfg.expectedNets && typeof cfg.expectedNets === 'object' ? cfg.expectedNets : {};

if (!boardName) throw new Error('args.boardName is required');

const pcbs = await eda.dmt_Pcb.getAllPcbsInfo();
const pcbInfo = (pcbs || []).find(p => p.parentBoardName === boardName);
if (!pcbInfo) throw new Error(`No PCB found for board ${boardName}`);

const schematics = await eda.dmt_Schematic.getAllSchematicsInfo();
const schematicInfo = (schematics || []).find(s => s.parentBoardName === boardName);
const schematicPage = schematicInfo && Array.isArray(schematicInfo.page) ? schematicInfo.page[0] : null;
if (!schematicPage) throw new Error(`No schematic page found for board ${boardName}`);

async function activate(uuid, label) {
  const tabId = await eda.dmt_EditorControl.openDocument(uuid);
  if (!tabId) throw new Error(`Could not open ${label}`);
  if (!(await eda.dmt_EditorControl.activateDocument(tabId))) throw new Error(`Could not activate ${label}`);
  if (!(await eda.dmt_EditorControl.waitForDocumentReady(tabId, 30000))) throw new Error(`${label} did not become ready`);
  return tabId;
}

function indexComponents(netlistText, label) {
  if (!netlistText) throw new Error(`${label} netlist export returned empty data`);
  const parsed = JSON.parse(netlistText);
  const out = new Map();
  for (const component of Object.values(parsed.components || {})) {
    const ref = component && component.props && component.props.Designator;
    if (ref) out.set(String(ref), component);
  }
  return out;
}

function pinNetMap(component) {
  const map = new Map();
  for (const pin of Object.values((component && component.pinInfoMap) || {})) {
    if (pin && pin.number != null) map.set(String(pin.number), String(pin.net || ''));
  }
  return map;
}

let schematicComponents;
let pcbComponents;
let schematicTabId;
let pcbTabId;

try {
  schematicTabId = await activate(schematicPage.uuid, `schematic ${schematicInfo.name}/${schematicPage.name}`);
  const schFile = await eda.sch_ManufactureData.getNetlistFile(`${boardName}_schematic_netlist`, 'JLCEDA');
  if (!schFile) throw new Error('Schematic netlist export returned no file');
  schematicComponents = indexComponents(await schFile.text(), 'Schematic');

  pcbTabId = await activate(pcbInfo.uuid, `PCB ${pcbInfo.name}`);
  const pcbFile = await eda.pcb_ManufactureData.getNetlistFile(`${boardName}_pcb_netlist`, 'JLCEDA');
  if (!pcbFile) throw new Error('PCB netlist export returned no file');
  pcbComponents = indexComponents(await pcbFile.text(), 'PCB');
} finally {
  // Restore the target PCB as the active editor document.
  if (!pcbTabId) pcbTabId = await eda.dmt_EditorControl.openDocument(pcbInfo.uuid);
  if (pcbTabId) {
    await eda.dmt_EditorControl.activateDocument(pcbTabId);
    await eda.dmt_EditorControl.waitForDocumentReady(pcbTabId, 30000);
  }
}

const refs = componentRefs.length ? componentRefs : Array.from(new Set([...schematicComponents.keys(), ...pcbComponents.keys()]));
const results = [];
for (const ref of refs) {
  const sch = schematicComponents.get(ref);
  const pcb = pcbComponents.get(ref);
  const issues = [];
  if (!sch) issues.push('missing-from-schematic');
  if (!pcb) issues.push('missing-from-pcb');
  if (sch && pcb) {
    const schSupplier = sch.props && sch.props['Supplier Part'] ? String(sch.props['Supplier Part']) : '';
    const pcbSupplier = pcb.props && pcb.props['Supplier Part'] ? String(pcb.props['Supplier Part']) : '';
    if (schSupplier && pcbSupplier && schSupplier !== pcbSupplier) issues.push(`supplier-mismatch:${schSupplier}/${pcbSupplier}`);

    const schPins = pinNetMap(sch);
    const pcbPins = pinNetMap(pcb);
    const pinNumbers = new Set([...schPins.keys(), ...pcbPins.keys()]);
    const pinMismatches = [];
    for (const pin of pinNumbers) {
      const schNet = schPins.get(pin) || '';
      const pcbNet = pcbPins.get(pin) || '';
      if (schNet !== pcbNet) pinMismatches.push({ pin, schematicNet: schNet, pcbNet });
    }
    if (pinMismatches.length) issues.push('pin-net-mismatch');

    const expectations = expectedNets[ref] || {};
    const expectedMismatches = [];
    for (const [pin, expectedNet] of Object.entries(expectations)) {
      const schNet = schPins.get(String(pin)) || '';
      const pcbNet = pcbPins.get(String(pin)) || '';
      if (schNet !== String(expectedNet) || pcbNet !== String(expectedNet)) {
        expectedMismatches.push({ pin: String(pin), expected: String(expectedNet), schematicNet: schNet, pcbNet });
      }
    }
    if (expectedMismatches.length) issues.push('expected-net-mismatch');

    results.push({ ref, supplierPart: schSupplier || pcbSupplier || null, schematicPins: Object.fromEntries(schPins), pcbPins: Object.fromEntries(pcbPins), pinMismatches, expectedMismatches, issues });
  } else {
    results.push({ ref, issues });
  }
}

return {
  boardName,
  schematic: `${schematicInfo.name}/${schematicPage.name}`,
  pcb: pcbInfo.name,
  componentCount: results.length,
  passed: results.every(result => result.issues.length === 0),
  results
};
