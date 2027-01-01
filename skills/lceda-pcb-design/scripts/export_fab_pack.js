// Export a checked fabrication package from the active PCB document.
// The manufacture-data APIs are version-sensitive/Beta; verify their exact
// signatures with this installed client's `doc api` before first use.
// Required args: {"boardName":"Board1","outputDir":"C:/.../projects/Board1/fab"}

const cfg = (typeof __CLI__ !== 'undefined' && __CLI__ && __CLI__.args) || {};
const boardName = typeof cfg.boardName === 'string' ? cfg.boardName.trim() : '';
const outputDirRaw = typeof cfg.outputDir === 'string' ? cfg.outputDir.trim() : '';
const includeStep = cfg.includeStep !== false;
const includePdf = cfg.includePdf === true;
const includePnp = cfg.includePnp !== false;
const pnpUnit = cfg.pnpUnit === 'mil' ? 'mil' : 'mm';
const includeBom = cfg.includeBom !== false;
const errors = [];
const files = [];

if (!boardName) throw new Error('args.boardName is required.');
if (!outputDirRaw) throw new Error('args.outputDir must be an absolute project path.');
const outputDir = outputDirRaw.replace(/\\/g, '/').replace(/\/$/, '');
if (!/^(?:[A-Za-z]:\/|\/)/.test(outputDir)) throw new Error('args.outputDir must be an absolute path.');

function normalizedPath(value) {
  const path = String(value).replace(/\\/g, '/').replace(/\/$/, '');
  return /^[A-Za-z]:\//.test(path) ? path.toLowerCase() : path;
}
function insideRoot(candidate, root) {
  const child = normalizedPath(candidate);
  const parent = normalizedPath(root);
  return child !== parent && child.startsWith(parent + '/');
}
function messageOf(error) {
  return String(error && error.message ? error.message : error);
}

let projectRoots;
try {
  if (typeof eda.sys_FileSystem.getProjectsPaths !== 'function') throw new Error('getProjectsPaths is unavailable in this client.');
  projectRoots = await eda.sys_FileSystem.getProjectsPaths();
} catch (error) {
  throw new Error(`Cannot verify an allowed project output root (getProjectsPaths may be unavailable online): ${messageOf(error)}`);
}
if (!Array.isArray(projectRoots) || !projectRoots.some(root => typeof root === 'string' && insideRoot(outputDir, root))) {
  throw new Error('outputDir must be a child directory of one of getProjectsPaths() roots; refusing a write outside the project area.');
}

const drc = await eda.pcb_Drc.checkDetailed(true, false);
const violations = Array.isArray(drc && drc.violations) ? drc.violations : [];
const ratlineResult = await eda.pcb_Document.getRatlines();
const ratlineItems = Array.isArray(ratlineResult && ratlineResult.items)
  ? ratlineResult.items
  : (Array.isArray(ratlineResult) ? ratlineResult : []);
const ratlineCount = Number.isFinite(ratlineResult && ratlineResult.total)
  ? ratlineResult.total
  : ratlineItems.length;
if (!drc || drc.state !== 'passed' || violations.length || ratlineCount !== 0) {
  return {
    ok: false,
    blockedByPreflight: true,
    boardName,
    drcState: drc && drc.state ? drc.state : null,
    drcTotal: violations.length,
    ratlineCount,
    errors: [{ stage: 'preflight', error: 'Manufacturing export requires passed DRC and zero ratlines.' }]
  };
}

if (typeof eda.sys_FileSystem.createDirectoryInFileSystem !== 'function' || typeof eda.sys_FileSystem.existsPathInFileSystem !== 'function' || typeof eda.sys_FileSystem.saveFileToFileSystem !== 'function') {
  throw new Error('Required SYS_FileSystem create/exists/save methods are unavailable; check installed `doc api`.');
}
if (!(await eda.sys_FileSystem.createDirectoryInFileSystem(outputDir))) {
  throw new Error(`Could not create output directory: ${outputDir}`);
}

async function saveStage(stage, filename, produce) {
  try {
    const target = `${outputDir}/${filename}`;
    if (await eda.sys_FileSystem.existsPathInFileSystem(target)) {
      errors.push({ stage, path: target, error: 'File already exists; refusing to overwrite.' });
      return;
    }
    const file = await produce();
    if (!file) throw new Error('Export API returned no file.');
    if (!(await eda.sys_FileSystem.saveFileToFileSystem(target, file))) throw new Error('saveFileToFileSystem returned false.');
    if (!(await eda.sys_FileSystem.existsPathInFileSystem(target))) throw new Error('Export API reported success, but the file was not found on disk.');
    files.push({ stage, path: target, size: Number.isFinite(file.size) ? file.size : null, sourceName: file.name || null });
  } catch (error) {
    errors.push({ stage, path: `${outputDir}/${filename}`, error: messageOf(error) });
  }
}

await saveStage('gerber', `${boardName}_Gerber.zip`, () => eda.pcb_ManufactureData.getGerberFile(`${boardName}_Gerber`));
if (includeBom) await saveStage('bom', `${boardName}_BOM.csv`, () => eda.pcb_ManufactureData.getBomFile(`${boardName}_BOM`, 'csv'));
if (includePnp) await saveStage('pickAndPlace', `${boardName}_CPL.csv`, () => eda.pcb_ManufactureData.getPickAndPlaceFile(`${boardName}_CPL`, 'csv', pnpUnit));
if (includeStep) await saveStage('step', `${boardName}.step`, () => eda.pcb_ManufactureData.get3DFile(`${boardName}_3D`, 'step', ['Component Model'], 'Outfit', true));
if (includePdf) await saveStage('pcbPdf', `${boardName}_PCB.pdf`, () => eda.pcb_ManufactureData.getPdfFile(`${boardName}_PCB`));

return {
  ok: errors.length === 0 && files.some(file => file.stage === 'gerber'),
  boardName,
  outputDir,
  preflight: { drcState: drc.state, drcTotal: violations.length, ratlineCount },
  exportedCount: files.length,
  files,
  errors,
  note: 'Export APIs are version-sensitive and Beta. This does not replace BOM/CPL content review, independent hardware review, STEP inspection, or fabricator-specific acceptance.'
};
