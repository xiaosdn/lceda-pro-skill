import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scriptRoot = path.join(root, 'skills/lceda-pcb-design/scripts');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const source = name => fs.readFileSync(path.join(scriptRoot, name), 'utf8');
const run = (name, eda, args) => new AsyncFunction('eda', '__CLI__', source(name))(eda, { args });

function makeRules() {
  const labels = ['Track', 'SMD Pad', 'TH Pad', 'Via', 'Hole'];
  const matrix = { row: labels, column: labels, tables: { '1': { content: labels.map((_, row) => labels.slice(0, row + 1).map(() => 0.22)) } } };
  const profile = () => ({ form: { data: { '1': { minValue: 0.22 } } } });
  return {
    Physics: { Track: { copperThickness1oz: profile(), copperThickness2oz: profile() }, 'Via Size': { viaSize: { form: { viaInnerdiameterMin: 0.3, viaOuterdiameterMin: 0.6 } } } },
    Spacing: { 'Safe Spacing': { copperThickness1oz: structuredClone(matrix), copperThickness2oz: structuredClone(matrix) } }
  };
}

function ruleEda(config) {
  return {
    pcb_Drc: { getCurrentRuleConfiguration: async () => ({ config, name: 'mock' }), overwriteCurrentRuleConfiguration: async () => true },
    pcb_Layer: { setTheNumberOfCopperLayers: async layers => layers },
    pcb_Document: { save: async () => true }
  };
}

const rules2 = makeRules();
const result2 = await run('apply_4layer_jlc_rules.js', ruleEda(rules2), { layers: 2 });
assert.equal(result2.ok, true);
assert.equal(result2.layers, 2);
assert.equal(rules2.Physics.Track.copperThickness1oz.form.data['1'].minValue, 0.15);
assert.equal(rules2.Physics['Via Size'].viaSize.form.viaInnerdiameterMin, 0.3);
assert.equal(rules2.Spacing['Safe Spacing'].copperThickness1oz.tables['1'].content[0][0], 0.15);
assert.equal(rules2.Spacing['Safe Spacing'].copperThickness1oz.tables['1'].content[1][1], 0.22);

const rules4 = makeRules();
const result4 = await run('apply_4layer_jlc_rules.js', ruleEda(rules4), { layers: 4, copperThicknessOz: 1 });
assert.equal(result4.ok, true);
assert.equal(result4.changedFieldCount, 4);
assert.equal(rules4.Spacing['Safe Spacing'].copperThickness1oz.tables['1'].content[1][1], 0.22);

let overwriteCalls = 0;
const broken = makeRules();
delete broken.Spacing['Safe Spacing'].copperThickness1oz.row;
const brokenResult = await run('apply_4layer_jlc_rules.js', {
  ...ruleEda(broken),
  pcb_Drc: { getCurrentRuleConfiguration: async () => ({ config: broken }), overwriteCurrentRuleConfiguration: async () => { overwriteCalls++; return true; } }
}, { layers: 4 });
assert.equal(brokenResult.ok, false);
assert.equal(overwriteCalls, 0);

let drcCalled = false;
let ratlinesCalled = false;
const drcResult = await run('drc_diagnose_and_fix.js', {
  pcb_Document: { importChanges: async () => { throw new Error('expected import failure'); }, save: async () => true, getRatlines: async () => { ratlinesCalled = true; return { total: 0, items: [] }; } },
  pcb_PrimitivePour: { getAll: async () => [{ rebuildCopperRegion: async () => { throw new Error('expected pour failure'); } }] },
  pcb_Drc: { checkDetailed: async () => { drcCalled = true; return { state: 'passed', violations: [] }; } }
}, { syncNetlist: true, rebuildPours: true });
assert.equal(drcResult.ok, false);
assert.equal(drcCalled, true);
assert.equal(ratlinesCalled, true);
assert.deepEqual(drcResult.errors.map(item => item.stage), ['syncImport', 'rebuildPour']);

const schematicPages = [
  { uuid: 'p1', name: 'P1' },
  { uuid: 'p2', name: 'P2' }
];
let exportedPage = 0;
const component = (ref, supplier, pins) => ({ props: { Designator: ref, ...(supplier == null ? {} : { 'Supplier Part': supplier }) }, pinInfoMap: pins });
const netlist = (components) => JSON.stringify({ components: Object.fromEntries(components.map((item, index) => [String(index), item])) });
const schPages = [
  netlist([component('R1', 'C123', { a: { number: '1', net: 'VIN' }, b: { number: '2', net: '' } })]),
  netlist([component('U1', 'C456', { a: { number: '1', net: 'VIN' } })])
];
const parity = await run('verify_netlist_parity.js', {
  dmt_Pcb: { getAllPcbsInfo: async () => [{ parentBoardName: 'Board1', uuid: 'pcb', name: 'PCB1' }] },
  dmt_Schematic: { getAllSchematicsInfo: async () => [{ parentBoardName: 'Board1', name: 'Schematic1', page: schematicPages }] },
  dmt_EditorControl: { openDocument: async uuid => uuid, activateDocument: async () => true, waitForDocumentReady: async () => true },
  sch_ManufactureData: { getNetlistFile: async () => ({ text: async () => schPages[exportedPage++] }) },
  pcb_ManufactureData: { getNetlistFile: async () => ({ text: async () => netlist([component('R1', 'C123', { a: { number: '1', net: 'VIN' }, b: { number: '2', net: '' } }), component('U1', null, { a: { number: '1', net: 'VIN' } })]) }) }
}, { boardName: 'Board1', componentRefs: ['R1', 'U1', 'MISSING'], expectedNets: { MISSING: { 1: 'VCC' } } });
assert.equal(parity.schematicPages.length, 2);
assert.equal(parity.results.find(item => item.ref === 'U1').issues.includes('supplier-missing-on-pcb'), true);
assert.equal(parity.results.find(item => item.ref === 'MISSING').issues.includes('expected-net-mismatch'), true);
assert.equal(parity.passed, false);

const noChange = await run('silkscreen_tidy.js', {
  pcb_PrimitiveAttribute: { getAll: async () => [{ getState_Key: () => 'Designator', getState_Value: () => 'U1', getState_PrimitiveId: () => 'u1', getState_Rotation: () => 0, getState_X: () => 0, getState_Y: () => 500 }], modify: async () => { throw new Error('should not modify without a requested change'); } },
  pcb_PrimitiveString: { create: async () => true },
  pcb_Document: { save: async () => { throw new Error('should not save without changes'); } }
}, { boardBounds: [-200, 0, 1000, 800], margin: 25, labels: [] });
assert.equal(noChange.saved, false);

console.log(JSON.stringify({ ok: true, tests: ['2L/4L rules', 'unsupported rule schema fails closed', 'DRC errors isolated', 'multi-page parity and missing-part checks', 'silkscreen no-op does not save'] }));
