import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const checked = { json: [], asyncScripts: [], markdownLinks: [], frontmatter: [] };
const asyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

for (const relative of ['plugin.json', 'mcp_config.json', '.mcp.json', '.claude-plugin/plugin.json']) {
  try {
    JSON.parse(read(relative));
    checked.json.push(relative);
  } catch (error) {
    errors.push(`${relative}: invalid JSON (${error.message})`);
  }
}

const scriptDir = path.join(root, 'skills/lceda-pcb-design/scripts');
const scripts = fs.readdirSync(scriptDir).filter(file => file.endsWith('.js')).sort();
for (const filename of scripts) {
  const relative = `skills/lceda-pcb-design/scripts/${filename}`;
  try {
    new asyncFunction('eda', '__CLI__', read(relative));
    checked.asyncScripts.push(relative);
  } catch (error) {
    errors.push(`${relative}: async script syntax error (${error.message})`);
  }
}

const plugin = JSON.parse(read('plugin.json'));
const countMatch = String(plugin.description || '').match(/内置\s+(\d+)\s+个可复用 JS 脚本/);
if (!countMatch || Number(countMatch[1]) !== scripts.length) {
  errors.push(`plugin.json script count does not match disk (${countMatch ? countMatch[1] : 'missing'} vs ${scripts.length})`);
}

const skillFiles = [
  'skills/lceda-pro/SKILL.md',
  'skills/lceda-pcb-design/SKILL.md',
  'skills/lceda-bom-sourcing/SKILL.md',
  'skills/lceda-eprj3-doctor/SKILL.md'
];
for (const relative of skillFiles) {
  const contents = read(relative);
  if (!/^---\r?\n/.test(contents) || !/^name:\s*\S+/m.test(contents) || !/^description:\s*.+/m.test(contents)) {
    errors.push(`${relative}: expected YAML frontmatter with name and description`);
  } else {
    checked.frontmatter.push(relative);
  }
}

const markdownFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.md')) markdownFiles.push(full);
  }
}
walk(root);
for (const source of markdownFiles) {
  const contents = fs.readFileSync(source, 'utf8');
  const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of contents.matchAll(linkPattern)) {
    const target = match[1].split('#')[0].trim();
    if (!target || /^[a-z]+:\/\//i.test(target) || target.startsWith('mailto:') || target.startsWith('<')) continue;
    const candidate = path.resolve(path.dirname(source), target);
    if (!candidate.startsWith(root + path.sep) && candidate !== root) continue;
    if (!fs.existsSync(candidate)) errors.push(`${path.relative(root, source)}: broken relative link ${target}`);
    else checked.markdownLinks.push(`${path.relative(root, source)} -> ${target}`);
  }
}

const result = {
  ok: errors.length === 0,
  counts: { json: checked.json.length, asyncScripts: checked.asyncScripts.length, frontmatter: checked.frontmatter.length, markdownLinks: checked.markdownLinks.length },
  json: checked.json,
  asyncScripts: checked.asyncScripts,
  errors
};
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (errors.length) process.exitCode = 1;
