#!/usr/bin/env node
// Release-gate lint for prompt-master. Node is the canonical CI path; lint.ps1 is legacy.

const fs = require('fs');
const path = require('path');
const { validateRegistry } = require('./validate-registry');
const { validateRuntimeInventory } = require('./validate-runtime-inventory');
const { validatePatterns } = require('./validate-patterns');
const { checkDistDelivery } = require('./check-dist-delivery');
const { SKILL_BODY_BUDGET_BYTES, validateSkillBodyBudget } = require('./lib/skill-body-budget');
const { validateSkillFile, validateSkillPackage } = require('./lib/skill-portability');
const {
  CANONICAL_VERSION_FILE, VERSION_FILES, assertVersionsAgree, descriptionVersionError, readVersions, resolveTag,
} = require('./lib/release-state');

const repoRoot = path.join(__dirname, '..');
const p = (...parts) => path.join(repoRoot, ...parts);

const files = {
  pluginJson: p('plugins/prompt-master/.claude-plugin/plugin.json'),
  codexPluginJson: p('plugins/prompt-master/.codex-plugin/plugin.json'),
  skillMd: p('plugins/prompt-master/skills/prompt-master/SKILL.md'),
  changelogMd: p('CHANGELOG.md'),
  patternsMd: p('plugins/prompt-master/skills/prompt-master/references/patterns.md'),
  marketplaceJson: p('.claude-plugin/marketplace.json'),
  readmeMd: p('README.md'),
  readmeRuMd: p('README.ru.md'),
  installMd: p('docs/installation.md'),
  installRuMd: p('docs/installation.ru.md'),
  referenceMd: p('docs/reference.md'),
  referenceRuMd: p('docs/reference.ru.md'),
  agenticMd: p('plugins/prompt-master/skills/prompt-master/references/agentic.md'),
  templatesMd: p('plugins/prompt-master/skills/prompt-master/references/templates.md'),
  toolProfilesMd: p('plugins/prompt-master/skills/prompt-master/references/tool-profiles.md'),
  goldenJson: p('tests/golden/scenarios.json'),
  safeTestJs: p('scripts/test-safe.js'),
  contractsTestJs: p('scripts/test-contracts.js'),
  refreshChecklistMd: p('docs/REFRESH_CHECKLIST.md'),
};

const errors = [];
const warnings = [];
const profileDir = p('plugins/prompt-master/skills/prompt-master/references/profiles');
const patternDir = p('plugins/prompt-master/skills/prompt-master/references/patterns');

function rel(abs) {
  return path.relative(repoRoot, abs).replace(/\\/g, '/');
}

function read(file) {
  if (!fs.existsSync(file)) {
    errors.push(`Required file not found: ${rel(file)}`);
    return '';
  }
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function githubAnchor(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{Nd} -]/gu, '')
    .replace(/ /g, '-');
}

function unique(arr) {
  return [...new Set(arr)];
}

function matches(text, rx, group = 1) {
  return [...text.matchAll(rx)].map((m) => m[group]);
}

function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return '';
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}

function getTemplateRefs(text) {
  const refs = [];
  for (const m of text.matchAll(/Template[s]?\s+((?:[A-Z]\b[,\s]*(?:and\s+|или\s+)?)+)/g)) {
    refs.push(...matches(m[1], /\b([A-Z])\b/g));
  }
  return unique(refs).sort();
}

function log(name) {
  console.log(`Checking ${name}...`);
}

const pluginText = read(files.pluginJson);
const codexPluginText = read(files.codexPluginJson);
const skillText = read(files.skillMd);
const clText = read(files.changelogMd);
const patText = read(files.patternsMd);
const marketText = read(files.marketplaceJson);
const readmeText = read(files.readmeMd);
const readmeRuText = read(files.readmeRuMd);
const installText = read(files.installMd);
const installRuText = read(files.installRuMd);
const referenceText = read(files.referenceMd);
const referenceRuText = read(files.referenceRuMd);
const agenticText = read(files.agenticMd);
const tplText = read(files.templatesMd);
const profText = read(files.toolProfilesMd);
const goldenText = read(files.goldenJson);
const safeTestText = read(files.safeTestJs);
const contractsTestText = read(files.contractsTestJs);
const refreshChecklistText = read(files.refreshChecklistMd);
const profileTexts = {};
if (!fs.existsSync(profileDir)) {
  errors.push('Required profile directory not found: references/profiles');
} else {
  for (const name of fs.readdirSync(profileDir).filter((entry) => entry.endsWith('.md')).sort()) {
    profileTexts[name] = read(path.join(profileDir, name));
  }
}
const profileText = Object.entries(profileTexts).map(([name, text]) => `\n<!-- ${name} -->\n${text}`).join('\n');
const patternTexts = {};
if (fs.existsSync(patternDir)) {
  for (const name of fs.readdirSync(patternDir).filter((entry) => entry.endsWith('.md')).sort()) {
    patternTexts[name] = read(path.join(patternDir, name));
  }
}
const patternText = Object.entries(patternTexts).map(([name, text]) => `\n<!-- ${name} -->\n${text}`).join('\n');

function registryDocuments() {
  const factsDir = p('plugins/prompt-master/skills/prompt-master/references/facts');
  const indexFile = path.join(factsDir, 'index.json');
  if (!fs.existsSync(indexFile)) return { index: null, records: [] };
  try {
    const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    const records = [];
    for (const shard of index.shards || []) {
      const file = path.join(factsDir, shard.path);
      if (fs.existsSync(file)) records.push(...(JSON.parse(fs.readFileSync(file, 'utf8')).records || []));
    }
    return { index, records };
  } catch (error) {
    return { index: null, records: [] };
  }
}
const registry = registryDocuments();

log('version consistency');
// One list of version carriers (scripts/lib/release-state.js), compared as a
// whole. Between v1.46.0 and v1.48.0 marketplace.json sat five releases behind
// while this check compared three files and never looked at it.
let pluginVersion = null;
let versions = {};
try {
  versions = readVersions(repoRoot);
} catch (error) {
  errors.push(`version consistency: ${error.message}`);
}
pluginVersion = versions[CANONICAL_VERSION_FILE] || null;
if (!pluginVersion) errors.push(`Cannot parse a version from ${CANONICAL_VERSION_FILE}`);
if (Object.keys(versions).length) {
  try {
    assertVersionsAgree(repoRoot, versions);
  } catch (error) {
    errors.push(`Version mismatch: ${error.message}`);
  }
}
const changelogVersion = versions['CHANGELOG.md'] || null;
console.log(`  version carriers: ${VERSION_FILES.map((entry) => entry.path).join(', ')}`);

for (const [name, text] of [['README.md', readmeText], ['README.ru.md', readmeRuText]]) {
  // Private repositories cannot expose release metadata to Shields. A generic
  // "latest" badge keeps the link current without hardcoding a release version.
  if (!/img\.shields\.io\/(?:github\/v\/release\/azagreev\/prompt-master-za|badge\/release-latest-)/.test(text)
      || !/releases\/latest/.test(text)) {
    errors.push(`${name}: a release badge resolving against releases/latest is required`);
  }
  if (/Current release(?: candidate)?:\s*\*\*v/.test(text) || /Текущий релиз(?:-кандидат)?:\s*\*\*v/.test(text)) {
    errors.push(`${name}: hardcoded release line drifts from plugin.json; the badge is the single source`);
  }
}
if (pluginVersion) console.log(`  version = ${pluginVersion}`);

if (pluginVersion) {
  const packageText = read(p('scripts/package-skill.ps1'));
  if (!/\$zipName\s*=\s*"prompt-master-\$version\.zip"/.test(packageText)) {
    errors.push('scripts/package-skill.ps1: artifact name must be prompt-master-$version.zip');
  }
  // #149: claude.ai wants the skill folder as the ZIP root ("not a subfolder",
  // folder name = skill name); files directly in the ZIP root are refused.
  if (!/\$skillEntries\.Add\("\$skillFolder\/\$relativePath"/.test(packageText) || /CreateEntry\(\$relativePath\b/.test(packageText)) {
    errors.push('scripts/package-skill.ps1: every ZIP entry must sit under the skill folder prompt-master/ (#149)');
  }
  // #149 follow-up: the release also carries the ZIP's bytes as .skill (the
  // claude.ai "Update" form took .skill and refused .zip for the owner).
  if (!/\$skillName\s*=\s*"prompt-master-\$version\.skill"/.test(packageText)
      || !/gh release upload \$tag \$zipPath \$shaPath \$skillPath \$skillShaPath/.test(packageText)) {
    errors.push('scripts/package-skill.ps1: the release must carry prompt-master-$version.skill and its sidecar next to the ZIP (#149)');
  }
  const distDir = p('dist');
  if (fs.existsSync(distDir)) {
    const artifacts = new Set(fs.readdirSync(distDir));
    const zip = `prompt-master-${pluginVersion}.zip`;
    const sha = `${zip}.sha256`;
    if (artifacts.has(zip) !== artifacts.has(sha)) errors.push(`dist artifact pair incomplete for ${pluginVersion}: ZIP and SHA-256 sidecar must both exist`);
    const skill = `prompt-master-${pluginVersion}.skill`;
    if (artifacts.has(skill) !== artifacts.has(`${skill}.sha256`)) errors.push(`dist artifact pair incomplete for ${pluginVersion}: .skill and SHA-256 sidecar must both exist`);
  }
  if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${pluginVersion}`) {
    errors.push(`Release tag mismatch: ${process.env.GITHUB_REF_NAME || '(missing)'} vs v${pluginVersion}`);
  }

  // Tags are git's answer, asked of git. Reading ref storage by hand made a
  // linked worktree report an existing tag as missing, and made an unreadable
  // repository report every tag as present — the failure that mattered, because
  // it silently disabled the dist check below.
  let hasReleaseTag = false;
  let tagsResolved = true;
  try {
    hasReleaseTag = Boolean(resolveTag(repoRoot, `v${pluginVersion}`));
  } catch (error) {
    tagsResolved = false;
    errors.push(error.message);
  }
  if (tagsResolved && !hasReleaseTag && !process.env.GITHUB_ACTIONS) {
    warnings.push(`HEAD version ${pluginVersion} has no git tag v${pluginVersion}; create and push it before release (pwsh scripts/release-tag.ps1; git push origin v${pluginVersion})`);
  }
  // Sibling of the warning above, and the same category: the version moved but
  // a release step did not follow. dist/ is gitignored, so nothing about a
  // merged branch implies the artefact ever reached this working copy. The
  // checksum half runs wherever a pair exists, CI included (plan §6, Q4).
  const delivery = checkDistDelivery({
    root: repoRoot,
    version: pluginVersion,
    hasReleaseTag,
    inCI: Boolean(process.env.GITHUB_ACTIONS),
  });
  errors.push(...delivery.errors);
  warnings.push(...delivery.warnings);
}

log('SKILL.md frontmatter fields');
for (const field of ['name', 'description']) {
  if (!new RegExp(`^${field}:\\s*\\S`, 'm').test(skillText)) {
    errors.push(`SKILL.md frontmatter missing required field: '${field}'`);
  }
}
const frontmatter = skillText.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] || '';
const frontmatterFields = matches(frontmatter, /^([A-Za-z][A-Za-z0-9_-]*):/gm).sort();
if (JSON.stringify(frontmatterFields) !== JSON.stringify(['description', 'name'])) {
  errors.push(`SKILL.md Codex frontmatter fields must be exactly name and description, got ${frontmatterFields.join(', ') || '(none)'}`);
}

{
  const description = (frontmatter.match(/^description:\s*(.*)$/m) || [])[1] || '';
  const versionError = descriptionVersionError(description, pluginVersion);
  if (versionError) errors.push(versionError);
}

log('pattern registry and count consistency');
const patternResult = validatePatterns();
for (const error of patternResult.errors) errors.push(`patterns: ${error}`);
const patCount = patternResult.index ? String(patternResult.counts.entries) : null;
if (!patCount) {
  errors.push('Cannot read pattern count from patterns/index.json');
} else {
  console.log(`  patterns = ${patCount} indexed, ${patternResult.counts.active} active, ${patternResult.counts.tombstones} tombstone(s)`);
  const activeCount = patternResult.counts.active;
  if (!new RegExp(`${patCount} stable IDs?: ${activeCount} active patterns`, 'i').test(referenceText)) {
    errors.push(`docs/reference.md must state the exact pattern contract: ${patCount} stable IDs and ${activeCount} active patterns`);
  }
  if (!new RegExp(`${patCount} стабильн[^\\s]* ID: ${activeCount} активн`, 'i').test(referenceRuText)) {
    errors.push(`docs/reference.ru.md must state the exact pattern contract: ${patCount} stable IDs and ${activeCount} active patterns`);
  }
  if (!/PM-036/.test(referenceText) || !/PM-036/.test(referenceRuText)) {
    errors.push('reference docs must name the PM-036 compatibility tombstone alongside the pattern counts');
  }
  for (const [name, text] of [['plugin.json', pluginText], ['marketplace.json', marketText]]) {
    if (/\b\d+\s+(?:patterns?|паттерн(?:а|ов)?)\b/i.test(text)) {
      errors.push(`${name}: plugin metadata must remain pattern-count-free; the index owns counts`);
    }
  }
}

log('CRLF line endings in tracked *.md and *.ps1');
function collectTextFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'dist' || entry.name === 'external' || entry.name === 'node_modules') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTextFiles(abs));
    else if (/\.(md|ps1)$/i.test(entry.name)) out.push(abs);
  }
  return out;
}
for (const abs of collectTextFiles(repoRoot)) {
  if (fs.readFileSync(abs).includes(Buffer.from('\r\n'))) {
    errors.push(`CRLF line endings detected in: ${rel(abs)}`);
  }
}

// The budget is bytes, not lines: a line limit rewards packing more text onto
// fewer lines, which is the opposite of the thing being budgeted. Only the body
// counts - the frontmatter is loaded whether or not the skill is invoked.
log('SKILL.md body byte budget');
const skillBodyBudget = validateSkillBodyBudget(files.skillMd);
console.log(`  SKILL.md body = ${skillBodyBudget.bodyBytes} bytes (budget: ${SKILL_BODY_BUDGET_BYTES})`);
errors.push(...skillBodyBudget.errors);

// Common set of skill requirements across platforms (research 2026-12-09):
// both SKILL.md files, and every file the release ZIP carries.
log('skill portability (common platform requirements)');
for (const skillFile of [files.skillMd, p('.agents/skills/prompt-master/SKILL.md')]) {
  errors.push(...validateSkillFile(skillFile, rel(skillFile)));
}
{
  const runtime = JSON.parse(read(p('plugins/prompt-master/runtime-manifest.json')));
  const portability = validateSkillPackage(p(runtime.root), runtime.files, runtime.root);
  console.log(`  packaged skill = ${portability.files} files, ${portability.totalBytes} bytes`);
  errors.push(...portability.errors);
}

log('CHANGELOG footer link');
if (changelogVersion && !new RegExp(`^\\[${changelogVersion.replace(/\./g, '\\.')}\\]:\\s*https?://`, 'm').test(clText)) {
  warnings.push(`CHANGELOG.md: no footer release link for [${changelogVersion}]`);
}

log('templates.md ToC sync');
const tocAnchors = matches(tplText, /^\|\s*\[[^\]]+\]\(#([^)]+)\)/gm);
const headingAnchors = new Set();
const h2Anchors = [];
let inFence = false;
for (const line of tplText.split('\n')) {
  if (/^\s*```/.test(line)) {
    inFence = !inFence;
    continue;
  }
  if (inFence) continue;
  const m = line.match(/^(#{2,3})\s+(.+?)\s*$/);
  if (m) {
    const anchor = githubAnchor(m[2]);
    headingAnchors.add(anchor);
    if (m[1] === '##') h2Anchors.push(anchor);
  }
}
for (const anchor of tocAnchors) {
  if (!headingAnchors.has(anchor)) errors.push(`templates.md ToC links to '#${anchor}' but no such heading exists`);
}
for (const anchor of h2Anchors) {
  if (anchor !== 'table-of-contents' && !tocAnchors.includes(anchor)) {
    errors.push(`templates.md section '#${anchor}' is missing from the Table of Contents`);
  }
}

log('Template / pattern cross-references');
const skillFiles = {
  'SKILL.md': skillText,
  'agentic.md': agenticText,
  'tool-profiles.md': profText,
  'templates.md': tplText,
  'patterns.md': patText,
  ...Object.fromEntries(Object.entries(patternTexts).map(([name, text]) => [`patterns/${name}`, text])),
  ...Object.fromEntries(Object.entries(profileTexts).map(([name, text]) => [`profiles/${name}`, text])),
};
const definedTemplates = matches(tplText, /^##\s+Template\s+([A-Z])\b/gm);
for (const [name, text] of Object.entries(skillFiles)) {
  for (const ref of getTemplateRefs(text)) {
    if (!definedTemplates.includes(ref)) errors.push(`${name} references 'Template ${ref}' but templates.md has no such section`);
  }
}
const outsideRefs = getTemplateRefs([skillText, profText, profileText, patText, patternText].join('\n'));
for (const template of definedTemplates) {
  if (template >= 'G' && !outsideRefs.includes(template)) {
    warnings.push(`templates.md 'Template ${template}' is never referenced from SKILL.md / tool-profiles.md / patterns.md`);
  }
}
const definedPatterns = (patternResult.index?.patterns || [])
  .filter((record) => Number.isInteger(record.legacy_id))
  .map((record) => String(record.legacy_id));
for (const [name, text] of Object.entries(skillFiles)) {
  for (const ref of unique(matches(text, /pattern\s+#(\d+)/g))) {
    if (!definedPatterns.includes(ref)) errors.push(`${name} references 'pattern #${ref}' but patterns/index.json has no legacy mapping`);
  }
}

log('canonical registry and routing graph');
const registryResult = validateRegistry();
for (const error of registryResult.errors) errors.push(`registry: ${error}`);
if (registryResult.ok) {
  console.log(`  shards=${registryResult.counts.shards} records=${registryResult.counts.records} routes=${registryResult.counts.routes} profiles=${registryResult.counts.profiles}`);
}

log('tracked runtime inventory');
const inventoryResult = validateRuntimeInventory();
for (const error of inventoryResult.errors) errors.push(`runtime inventory: ${error}`);
if (inventoryResult.ok) console.log(`  files=${inventoryResult.files.length}`);

log('registry-only volatile facts');
const evergreenConsumers = {
  'SKILL.md': skillText,
  'templates.md': tplText,
  'patterns.md': patText,
  ...Object.fromEntries(Object.entries(patternTexts).map(([name, text]) => [`patterns/${name}`, text])),
  ...Object.fromEntries(Object.entries(profileTexts).map(([name, text]) => [`profiles/${name}`, text])),
};
for (const record of registry.records) {
  if (!record.model_id || record.model_id.length < 3) continue;
  for (const [name, text] of Object.entries(evergreenConsumers)) {
    if (text.includes(record.model_id)) errors.push(`${name}: registry model_id '${record.model_id}' duplicated outside facts/**`);
  }
}
for (const [name, text] of Object.entries({
  'SKILL.md': skillText,
  'templates.md': tplText,
  'patterns.md': patText,
  ...Object.fromEntries(Object.entries(patternTexts).map(([name, text]) => [`patterns/${name}`, text])),
})) {
  if (/Canonical no-CoT list/i.test(text)) errors.push(`${name}: enumerated no-CoT membership is forbidden; use prompting_constraints.no_cot`);
}
for (const [label, rx] of [
  ['ComfyUI checkpoint/version examples', /\b(?:SD\s*1\.5|SDXL|SD\s*3\.5|FLUX\.2)\b/i],
  ['ComfyUI token/settings defaults', /\b75 tokens\b|Euler a|CFG(?: SCALE)?\s*:?\s*7|steps?\s*:?\s*20\s*[-–]\s*30|divisible by 64/i],
  ['Gamma mode/density enums', /Paste[- ]in[- ]text|Minimal\s*\/\s*Concise\s*\/\s*Detailed/i],
  ['Gamma delimiter/default examples', /\\n---\\n|Stock recommended|10 cards\s*[·|]/i],
]) {
  if (rx.test(tplText)) errors.push(`templates.md duplicates volatile ${label}; use registry/local capability placeholders`);
}
for (const [name, rx] of [
  ['generic registry lookup', /resolve (?:the target|candidates|candidates\/default|candidates and any default)[\s\S]{0,240}facts\/index\.json/i],
  ['one primary bundle', /exactly[^\n]{0,80}one primary profile bundle/i],
  ['one composite add-on', /explicit composite[\s\S]{0,80}at most one add-on bundle/i],
  ['no-CoT registry constraint', /prompting_constraints[\s\S]{0,120}no_cot/i],
  ['latest public production', /`latest` means public production unless[\s\S]{0,80}preview/i],
  ['fail-closed registry fallback', /Missing, ambiguous, stale, orphaned, or ineligible registry data fails closed/i],
]) {
  if (!rx.test(skillText)) errors.push(`SKILL.md missing routing contract: ${name}`);
}

// The same two numbers used to live in the validator as literals and in SKILL.md
// as prose. Two copies of a threshold are two thresholds; only references/policy.json
// gets to say what they are.
for (const literal of ['14 days', '60 days']) {
  if (skillText.includes(literal)) {
    errors.push('SKILL.md must not restate staleness thresholds; they live in references/policy.json');
    break;
  }
}

log('knob-tool enumerations');
for (const [name, text] of Object.entries(skillFiles)) {
  if (/Grok,\s*image-AI\)/.test(text) || /Grok\/image-AI\)/.test(text)) {
    errors.push(`${name}: knob-tool list ends at 'image-AI' - video-AI is missing`);
  }
}

log('Routing Index tie-breaks');
if ((profText.match(/^\|.*Comet.*\|$/gm) || []).length >= 2 && !/tie-?break/i.test(profText)) {
  errors.push("tool-profiles.md: 'Comet' appears in multiple routing rows but no tie-break note exists");
}

log('split profile contracts');
const knobList = skillText.match(/settings-as-knobs tools \(([^)]+)\)/)?.[1];
if (!knobList) {
  errors.push("SKILL.md: cannot find the 'settings-as-knobs tools (...)' enumeration");
} else {
  for (const tool of knobList.split(',').map((s) => s.trim())) {
    const display = tool.replace('-AI', ' AI');
    if (!new RegExp(display.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(`${profText}\n${profileText}`)) {
      errors.push(`knob-tool '${tool}': no split-profile routing/guidance found`);
    }
  }
  if (!/Assumed settings:/i.test(profileText)) errors.push('split profiles must surface defaulted knobs with an Assumed settings note');
}

log('GLM / Z.AI coverage');
const glmRecords = registry.records.filter((record) => record.vendor === 'zai-bigmodel');
if (!glmRecords.length) errors.push('facts registry: missing Z.AI / BigModel records');
const glmProfile = section(profileTexts['hosted-text.md'] || '', '## Z.AI / BigModel GLM');
if (!/^\| \*\*Z\.AI \/ BigModel GLM\*\* \|.*(?:GLM|Z\.AI|Zhipu|BigModel)/m.test(profText)) {
  errors.push("tool-profiles.md: Routing Index missing 'Z.AI / BigModel GLM' row");
}
for (const rx of [
  /model\/default resolution belongs to the registry/i,
  /(?:Enable[\s\S]{0,80}reasoning mode|reasoning mode[\s\S]{0,40}enable)[\s\S]{0,160}disable/i,
  /tool schemas/i,
  /streaming reasoning[\s\S]{0,160}tool-call/i,
  /Preserve provider-required state/i,
  /structured-output control[\s\S]{0,100}schema[\s\S]{0,80}validation/i,
  /Do not\s+mix general and coding endpoints/i,
]) {
  if (!rx.test(glmProfile)) errors.push(`hosted-text GLM profile missing guard matching ${rx}`);
}
if (!glmRecords.some((record) => record.prompting_constraints?.includes('no_cot'))) errors.push('GLM fact records must encode no_cot membership');
// GLM-5.3 forces reasoning on. Both bindings must be expressible, and the tag
// that says so must reach a profile branch — an unconsumed tag changes nothing.
const GLM_FORCED_THINKING = ['glm-5.3', 'glm-5.3-flash'];
for (const modelId of GLM_FORCED_THINKING) {
  for (const surface of ['api', 'coding-plan-api']) {
    if (!glmRecords.some((r) => r.model_id === modelId && r.surface === surface)) {
      errors.push(`facts registry: missing a ${modelId} record for surface ${surface}`);
    }
  }
}
const forcedThinking = glmRecords.filter((r) => r.prompting_constraints?.includes('thinking_required'));
if (!forcedThinking.length) errors.push('GLM fact records must encode thinking_required membership');
// Every GLM-5.3 record, not just one of them: reasoning is unswitchable on both
// the pay-as-you-go surface and the Coding Plan, and a per-family check happily
// passes while the flagship quietly loses the tag.
for (const record of glmRecords.filter((r) => GLM_FORCED_THINKING.includes(r.model_id))) {
  if (!record.prompting_constraints?.includes('thinking_required')) {
    errors.push(`${record.id}: ${record.model_id} forces reasoning on, so the record must carry thinking_required`);
  }
}
for (const record of forcedThinking) {
  const values = (record.claims || []).find((c) => c.key === 'reasoning_effort_values')?.value || [];
  const offOrUnsupported = ['none', 'minimal', 'medium', 'xhigh'].filter((v) => values.includes(v));
  if (offOrUnsupported.length) {
    errors.push(`${record.id}: thinking_required record must not offer reasoning_effort ${offOrUnsupported.join('/')}`);
  }
}
if (forcedThinking.length && !/thinking_required[\s\S]{0,200}never disable/i.test(glmProfile)) {
  errors.push('a GLM record carries thinking_required, so the hosted-text GLM section must branch on it and forbid disabling reasoning');
}
// GLM-5.3-Flash is the first natively multimodal member of this family. The
// record has to say so, and the profile has to make the reader check per
// record — otherwise the whole family keeps being treated as text-only.
const glmMultimodal = glmRecords.filter((r) => {
  const modalities = (r.claims || []).find((c) => c.key === 'modalities')?.value;
  return modalities && !Array.isArray(modalities) && (modalities.input || []).includes('image');
});
if (!glmMultimodal.some((r) => r.model_id === 'glm-5.3-flash')) {
  errors.push('facts registry: glm-5.3-flash is natively multimodal, so its record must declare image input in claims.modalities');
}
if (glmMultimodal.length && !/modalities[\s\S]{0,220}(?:before promising|per record)/i.test(glmProfile)) {
  errors.push('a GLM record accepts visual input, so the hosted-text GLM section must tell the reader to check modalities on the selected record');
}
// The economy member exists to be chosen deliberately. If the profile does not
// name the credit difference, the harness default silently decides it.
if (!/credits, not tokens/i.test(section(profileTexts['coding-agents.md'] || '', '## GLM Coding Plan / ZCode'))) {
  errors.push('coding-agents.md: the GLM section must state that the plan bills in credits and that its members differ in cost');
}
// The plan's disable-to-low conversion is documented for one model only. The
// profile must not restate it as a property of the whole plan.
const glmPlanSection = section(profileTexts['coding-agents.md'] || '', '## GLM Coding Plan / ZCode');
if (/converts it to the lightest effort level and continues/i.test(glmPlanSection)) {
  errors.push('coding-agents.md: the GLM section states the disable-to-low conversion unconditionally; it is documented for one model only');
}
// The agentic binding must not fall back into the chat row.
if (!/^\| \*\*GLM Coding Plan \/ ZCode\*\* \|.*coding-agents/m.test(profText)) {
  errors.push("tool-profiles.md: Routing Index missing a 'GLM Coding Plan / ZCode' row routing to coding-agents");
}
const glmChatRow = (profText.match(/^\| \*\*Z\.AI \/ BigModel GLM\*\* \|([^|]*)\|/m) || [])[1] || '';
// The row may — and should — name the exclusion, so a bare "Coding Plan" match
// would flag the fix itself. Claiming the alias means listing ZCode, or naming
// the Coding Plan without excluding it.
if (/ZCode/i.test(glmChatRow)) errors.push('tool-profiles.md: the GLM chat row must not claim the ZCode alias');
if (!/not the Coding Plan/i.test(glmChatRow)) {
  errors.push('tool-profiles.md: the GLM chat row must state that the Coding Plan is out of its scope');
}
// Kimi Code is the second subscription-plus-harness binding. The guards mirror
// the GLM ones: the chat row must not absorb it, the agentic row must exist, and
// the profile section must stand on its own.
const kimiChatRow = (profText.match(/^\| \*\*Kimi \/ Moonshot AI\*\* \|([^|]*)\|/m) || [])[1] || '';
if (/Kimi Code/i.test(kimiChatRow) && !/not Kimi Code/i.test(kimiChatRow)) {
  errors.push('tool-profiles.md: the Kimi chat row names Kimi Code without excluding it');
}
if (!/not Kimi Code/i.test(kimiChatRow)) {
  errors.push('tool-profiles.md: the Kimi chat row must state that Kimi Code is out of its scope');
}
if (!/^\| \*\*Kimi Code \/ Kimi Code CLI\*\* \|.*coding-agents/m.test(profText)) {
  errors.push("tool-profiles.md: Routing Index missing a 'Kimi Code / Kimi Code CLI' row routing to coding-agents");
}
const kimiAgentic = section(profileTexts['coding-agents.md'] || '', '## Kimi Code / Kimi Code CLI');
if (!kimiAgentic.trim()) errors.push('coding-agents.md: missing the Kimi Code / Kimi Code CLI section');
if (/hosted-text/.test(kimiAgentic)) errors.push('coding-agents.md: the Kimi Code section must be self-contained, not a pointer into hosted-text');
// Profile prose is hard-wrapped, so a guard phrase can be split across a line
// break plus indentation. Match on whitespace, never on a single literal space.
for (const rx of [/routes\s+the\s+request\s+to\s+a\s+different/i, /base\s+URL/i, /invalidates\s+the\s+accumulated\s+context\s+cache/i]) {
  if (!rx.test(kimiAgentic)) errors.push(`coding-agents Kimi Code section missing guard matching ${rx}`);
}
// The record that makes the section true.
const kimiCode = registry.records.find((r) => r.id === 'moonshot-ai.kimi-code.coding-plan-api');
if (!kimiCode) errors.push('facts registry: missing the Kimi Code coding-plan record');
else {
  if (!kimiCode.prompting_constraints?.includes('thinking_required')) {
    errors.push('moonshot-ai.kimi-code.coding-plan-api: disabling thinking swaps the model, so the record must carry thinking_required');
  }
  const endpoint = (kimiCode.claims || []).find((c) => c.key === 'endpoint')?.value;
  if (!endpoint || typeof endpoint !== 'object' || !/api\.kimi\.com\/coding/.test(JSON.stringify(endpoint))) {
    errors.push('moonshot-ai.kimi-code.coding-plan-api must address the subscription base URL, not the general platform');
  }
}

const glmAgentic = section(profileTexts['coding-agents.md'] || '', '## GLM Coding Plan / ZCode');
if (!glmAgentic.trim()) errors.push('coding-agents.md: missing the GLM Coding Plan / ZCode section');
if (/hosted-text/.test(glmAgentic)) errors.push('coding-agents.md: the GLM section must be self-contained, not a pointer into hosted-text');
for (const rx of [/cannot be switched off|always on/i, /coding endpoint/i, /reasoning field unmodified/i]) {
  if (!rx.test(glmAgentic)) errors.push(`coding-agents GLM section missing guard matching ${rx}`);
}
for (const constraint of ['preserve_reasoning_content', 'structured_output_requires_prompt_contract']) {
  if (!glmRecords.some((record) => record.prompting_constraints?.includes(constraint))) errors.push(`GLM fact records missing ${constraint}`);
}
for (const key of ['reasoning_effort_values', 'preserve_thinking', 'streaming_requirements', 'structured_output', 'endpoint']) {
  if (!glmRecords.some((record) => record.claims?.some((claim) => claim.key === key))) errors.push(`GLM fact records missing claim ${key}`);
}
if (/settings-as-knobs tools \([^)]*\bGLM\b/i.test(skillText)) {
  errors.push('SKILL.md: do not add GLM to global settings-as-knobs list; handle thinking/search in the GLM profile');
}

log('agentic runtime safety');
if (!/\[references\/agentic\.md\]\(references\/agentic\.md\)/.test(skillText)) {
  errors.push('SKILL.md: missing routing/reference link to references/agentic.md');
}
for (const heading of [
  '# Agentic Runtime Safety',
  '## Risk Ladder',
  '## Intent Flags',
  '## Preview/Draft/Commit',
  '## Policy/Owner Reviewer',
  '## No Model Self-Approval',
  '## Single-Agent Default',
  '## Routing Map',
]) {
  const rx = new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm');
  if (!rx.test(agenticText)) errors.push(`agentic.md missing heading: ${heading}`);
}
for (const [name, rx] of [
  ['risk ladder R0-R6', /\bR0\b[\s\S]*\bR6\b/],
  ['intent flag: delete', /\b(delete|destructive)\b/i],
  ['intent flag: deploy', /\bdeploy\b/i],
  ['intent flag: prod/sensitive data', /\b(prod|production data|sensitive_data)\b/i],
  ['preview/draft/commit split', /\bpreview\b[\s\S]{0,200}\bdraft\b[\s\S]{0,200}\bcommit\b/i],
  ['policy reviewer evidence', /\bPolicy\/Owner Reviewer\b[\s\S]{0,500}\bevidence\b/i],
  ['external approval boundary', /\b(human|harness|owner|external)\b[\s\S]{0,300}\bapproval\b/i],
  ['no self approval', /\b(No Model Self-Approval|self-approval|self-approve)\b[\s\S]{0,500}\b(cannot|must not|never)\b/i],
  ['single-agent default', /\bsingle-agent default\b/i],
  ['narrow tool preference', /\bnarrow\w*\b[\s\S]{0,200}\bbroad\b/i],
]) {
  if (!rx.test(agenticText)) errors.push(`agentic.md missing ${name} guard`);
}

log('candidate / variant set policy');
const runtimeFiles = {
  'SKILL.md': skillText,
  'templates.md': tplText,
  'patterns.md': patText,
  ...Object.fromEntries(Object.entries(patternTexts).map(([name, text]) => [`patterns/${name}`, text])),
  'tool-profiles.md': profText,
  'agentic.md': agenticText,
  ...Object.fromEntries(Object.entries(profileTexts).map(([name, text]) => [`profiles/${name}`, text])),
};
for (const [name, text] of Object.entries(runtimeFiles)) {
  if (/Verbalized Sampling/i.test(text)) errors.push(`${name}: runtime files must not expose Verbalized Sampling branding`);
  if (/\bprobabilit(?:y|ies)\s*[:=]|"probability"|probability band/i.test(text)) {
    errors.push(`${name}: runtime files must not use probability labels for candidate sets`);
  }
}
const candidateFragment = tplText.match(/^### Candidate \/ Variant Set Fragment\s*$([\s\S]*?)(?=^---\s*$)/m)?.[1] || '';
if (!candidateFragment) {
  errors.push('templates.md missing Candidate / Variant Set Fragment');
} else {
  for (const [label, rx] of [
    ['Variant label', /Variant \[A-C\]/],
    ['Fit label', /^- Fit:/m],
    ['Risk / tradeoff label', /^- Risk \/ tradeoff:/m],
    ['When to use label', /^- When to use:/m],
    ['single fenced output block', /one fenced output block/i],
  ]) {
    if (!rx.test(candidateFragment)) errors.push(`templates.md Candidate / Variant Set Fragment missing ${label}`);
  }
  for (const rx of [/\bReasoning\s*:/i, /\bRationale\s*:/i, /<thinking>/i, /chain[ -]of[ -]thought/i]) {
    if (rx.test(candidateFragment)) errors.push(`templates.md Candidate / Variant Set Fragment contains forbidden field/pattern: ${rx}`);
  }
}
const pattern56 = patternText.match(/^##\s+PM-056\b[\s\S]*?(?=^##\s+PM-|(?![\s\S]))/m)?.[0] || '';
if (!/fit/i.test(pattern56) || !/risk \/ tradeoff/i.test(pattern56)) {
  errors.push('PM-056 must include fit and risk / tradeoff labels');
}
for (const [name, rx] of [
  ['explicit opt-in variants', /explicitly asks for variants\/alternatives\/options\/directions\/multiple prompts/i],
  ['single-fence output', /single fenced prompt block/i],
  ['default one prompt', /Build one prompt by default, ready to paste\./],
  ['candidate lens', /may silently compare up to 3 directions; that alone never adds variants\./i],
  ['high-risk suppression', /Do not use variants for credentials, auth\/security, migrations, production\/deploy, database writes, destructive actions, or R5\/R6 work/i],
]) {
  if (!rx.test(skillText)) errors.push(`SKILL.md missing candidate-set policy: ${name}`);
}
if (!/For R5\/R6 work[\s\S]{0,160}do not generate\s+divergent executable variants/i.test(agenticText)) {
  errors.push('agentic.md missing R5/R6 no executable variants guard');
}

log('public docs claim hygiene');
const publicDocs = [
  ['README.md', readmeText],
  ['README.ru.md', readmeRuText],
  ['docs/installation.md', installText],
  ['docs/installation.ru.md', installRuText],
  ['docs/reference.md', referenceText],
  ['docs/reference.ru.md', referenceRuText],
];
for (const [name, text] of publicDocs) {
  for (const rx of [/1\.6-2\.1x/i, /25\.7%/, /mode collapse/i, /Verbalized Sampling/i, /calibrated sampling/i]) {
    if (rx.test(text)) errors.push(`${name}: public docs must not claim paper metrics or VS branding (${rx})`);
  }
  if (/\bcodex\s+plugin\s+add\b/i.test(text) && !/codex-cli\s+0\.144\.1/i.test(text)) {
    errors.push(`${name}: 'codex plugin add' must be documented with the locally verified CLI version`);
  }
  for (const line of text.split('\n')) {
    // v1.79.2: the plugin package (prompt-master-<version>-plugin.zip from
    // v1.79.3) is the one ZIP that installs as a ChatGPT/Codex plugin; a line
    // naming it may say so.
    const rest = line.replace(/prompt-master-<(?:version|версия)>-plugin\.zip\b/gi, '');
    if (/codex/i.test(rest) && /\.zip\b/i.test(rest) && /(?:install|upload|import|установ|загруз)/i.test(rest)) {
      errors.push(`${name}: unsupported Codex ZIP installation claim: ${line.trim()}`);
    }
  }
}

// [INST-1] #193: in the repository the loader's manifest sits at
// plugins/prompt-master/runtime-manifest.json, two levels above the skill folder;
// a copied skill folder without it makes every pm-load.js command fail with
// "runtime manifest not found or unreadable" (grok.com, 2026-12-12). Inside one
// fenced code block, a command that copies the skill folder out of a clone must be
// followed by a copy of the manifest into that destination's references/, where the
// loader looks first. Returns the copied folders left without a manifest.
function foldersCopiedWithoutManifest(text) {
  const q = `["']?`;
  const folderCopy = new RegExp(`^\\s*cp\\s+(?:-\\w+\\s+)*${q}\\S*plugins/prompt-master/skills/prompt-master/?${q}\\s+${q}([^"'\\s]+?)/?${q}\\s*$`);
  const manifestCopy = new RegExp(`^\\s*cp\\s+(?:-\\w+\\s+)*${q}\\S*plugins/prompt-master/runtime-manifest\\.json${q}\\s+${q}([^"'\\s]+?)/?${q}\\s*$`);
  const missing = [];
  for (const block of text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) {
    const lines = block[1].split('\n');
    lines.forEach((line, i) => {
      const copy = line.match(folderCopy);
      if (!copy) return;
      const want = `${copy[1].replace(/\/+$/, '')}/references`;
      const covered = lines.slice(i + 1).some((later) => {
        const m = later.match(manifestCopy);
        return m && m[1].replace(/\/+$/, '') === want;
      });
      if (!covered) missing.push(copy[1]);
    });
  }
  return missing;
}
// The guard proves itself on fixed samples before it judges the guides.
const instFence = (body) => '```bash\n' + body + '\n```';
const SRC = 'repo/plugins/prompt-master/skills/prompt-master';
const MAN = 'cp repo/plugins/prompt-master/runtime-manifest.json ~/.claude/skills/prompt-master/references/';
for (const [label, text, expectMissing] of [
  ['folder copy alone', instFence(`cp -r ${SRC} ~/.claude/skills/prompt-master`), 1],
  ['folder copy then manifest', instFence(`cp -r ${SRC} ~/.claude/skills/prompt-master\n${MAN}`), 0],
  ['cp -R with a trailing slash', instFence(`cp -R ${SRC}/ ~/.claude/skills/prompt-master`), 1],
  ['cp -a quoted', instFence(`cp -a "${SRC}" "~/.claude/skills/prompt-master/"`), 1],
  ['manifest before the folder', instFence(`${MAN}\ncp -r ${SRC} ~/.claude/skills/prompt-master`), 1],
  ['manifest into another folder', instFence(`cp -r ${SRC} ~/.claude/skills/prompt-master\ncp repo/plugins/prompt-master/runtime-manifest.json ~/other/references/`), 1],
  ['manifest in another block', `${instFence(`cp -r ${SRC} ~/.claude/skills/prompt-master`)}\n\n${instFence(MAN)}`, 1],
  ['manifest only in prose', `${instFence(`cp -r ${SRC} ~/.claude/skills/prompt-master`)}\nThen ${MAN}.`, 1],
]) {
  const got = foldersCopiedWithoutManifest(text).length;
  if (got !== expectMissing) errors.push(`[INST-1] self-check "${label}": expected ${expectMissing} folder(s) without a manifest, got ${got}`);
}
for (const [name, text] of [['docs/installation.md', installText], ['docs/installation.ru.md', installRuText]]) {
  for (const dest of foldersCopiedWithoutManifest(text)) {
    errors.push(`[INST-1] ${name}: copies the skill folder from the repository to ${dest} but not plugins/prompt-master/runtime-manifest.json into ${dest}/references/ after it, in the same code block (#193)`);
  }
}

// [README-TARGET] SKILL.md, Output format item 2: the target line is
// `🎯 Target: [tool name],💡 [one sentence]` — plain label, a comma right before
// 💡. The README examples are handwritten; a bold `**Target:**` or a `·`
// separator teaches readers a line the skill does not print. The tool name may
// itself hold a comma ("Agents Window, formerly Cursor"), so only `*` and `·`
// are barred before the comma that precedes 💡. At most one space after the
// comma, as the test fixtures write it («, 💡»). A line counts as a target line
// when 🎯 is its first character after list, quote, emphasis or BOM marks, so
// `**🎯 Target:**` and `> 🎯 …` are judged too; lines inside ``` blocks are not
// output examples and are skipped. The same check bars bold `Assumed …:` and
// `⚙️ Recommended setup:` labels, which the skill prints plain.
const README_TARGET_RX = /^🎯 Target: [^*·\s][^*·\n]*[^\s*·],[ ]?💡 \S/u;
const README_TARGET_LEAD = /^[﻿\s>*_-]*🎯/u;
const README_BOLD_LABEL = /\*\*\s*(?:⚙️\s*Recommended setup|Assumed [A-Za-z ]+):?\s*\*\*/u;
function badTargetLines(text) {
  let inFence = false;
  const bad = [];
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) { inFence = !inFence; return; }
    if (inFence) return;
    if (README_TARGET_LEAD.test(line) && !README_TARGET_RX.test(line)) bad.push(i + 1);
    else if (README_BOLD_LABEL.test(line)) bad.push(i + 1);
  });
  return bad;
}
// The guard proves itself on fixed samples before it judges the READMEs.
for (const [label, text, expectBad] of [
  ['contract line', '🎯 Target: Perplexity,💡 the table shape is fixed first.', 0],
  ['one space after the comma', '🎯 Target: Perplexity, 💡 the table shape is fixed first.', 0],
  ['comma inside the tool name', '🎯 Target: Grok Build (Agents Window, formerly Cursor),💡 every edit has a path.', 0],
  ['bold label with a middle dot', '🎯 **Target:** Perplexity · 💡 the table shape is fixed first.', 1],
  ['bold label with a comma', '🎯 **Target:** Perplexity,💡 the table shape is fixed first.', 1],
  ['bold around the emoji', '**🎯 Target:** Perplexity · 💡 the table shape is fixed first.', 1],
  ['quoted bold line', '> 🎯 **Target:** Perplexity · 💡 x', 1],
  ['list item', '- 🎯 Target: Perplexity · 💡 x', 1],
  ['indented line', '  🎯 **Target:** Perplexity,💡 x', 1],
  ['BOM before the emoji', '﻿🎯 **Target:** Perplexity,💡 x', 1],
  ['space before the comma', '🎯 Target: Perplexity ,💡 x', 1],
  ['tab after the comma', '🎯 Target: Perplexity,\t💡 x', 1],
  ['middle dot separator', '🎯 Target: Perplexity · 💡 the table shape is fixed first.', 1],
  ['no strategy sentence', '🎯 Target: Perplexity', 1],
  ['bold Assumed label', '**Assumed settings:** aspect ratio 16:9', 1],
  ['bold Recommended setup label', '**⚙️ Recommended setup:** Research mode', 1],
  ['plain Assumed label', 'Assumed settings: aspect ratio 16:9', 0],
  ['line not starting with the emoji is ignored', 'See the 🎯 **Target:** line below.', 0],
  ['inside a code block', '```\n🎯 **Target:** Perplexity · 💡 x\n```', 0],
]) {
  const got = badTargetLines(text).length;
  if (got !== expectBad) errors.push(`[README-TARGET] self-check "${label}": expected ${expectBad} bad line(s), got ${got}`);
}
for (const [name, text] of [['README.md', readmeText], ['README.ru.md', readmeRuText]]) {
  for (const lineNo of badTargetLines(text)) {
    errors.push(`[README-TARGET] ${name}:${lineNo}: a target line must read \`🎯 Target: <tool>,💡 <sentence>\` and labels \`Assumed …:\` / \`⚙️ Recommended setup:\` stay plain (SKILL.md, Output format)`);
  }
}

// v1.51.0 T-17 [F12][RC-7]: README image-generation examples are handwritten
// and never checked against the registry's own knobs. facts/midjourney.json
// documents the negative-prompt control as the flag `--no`
// (references/profiles/media.md: "Style and negative terms belong in their
// supported flag form, not prose emulation."), so a README example that
// fakes it with a "negative:" prose line teaches the opposite of what the
// record and the profile both say.
const midjourneyKnobValues = registry.records
  .filter((record) => record.vendor === 'midjourney')
  .flatMap((record) => (record.claims || []).filter((claim) => claim.key === 'knobs'))
  .flatMap((claim) => (Array.isArray(claim.value) ? claim.value : []))
  .map((value) => String(value));
const midjourneyHasNoFlag = midjourneyKnobValues.some((knob) => /--no\b/.test(knob));
if (midjourneyHasNoFlag) {
  for (const [name, text] of [['README.md', readmeText], ['README.ru.md', readmeRuText]]) {
    const fences = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((match) => match[1]);
    for (const block of fences) {
      if (!/--ar\b|--v\s|midjourney/i.test(block)) continue;
      for (const line of block.split('\n')) {
        if (/^\s*negative\s*:/i.test(line)) {
          errors.push(
            `T-17 [F12][RC-7] ${name} Midjourney example uses "negative:" prose; the record's negative knob is --no (profiles/media.md: flag form, not prose emulation): "${line.trim()}"`,
          );
        }
      }
    }
  }
}

log('live Claude runner exclusion from safe gates');
function collectFilesByExt(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFilesByExt(abs, exts));
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(abs);
  }
  return out;
}
const safeGateFiles = [
  ['README.md', readmeText],
  ['README.ru.md', readmeRuText],
  ['docs/REFRESH_CHECKLIST.md', refreshChecklistText],
  ...collectFilesByExt(p('.github'), ['.yml', '.yaml']).map((abs) => [rel(abs), read(abs)]),
];
const runnableLiveCommandRx =
  /(^|\n)\s*(?:run:\s*)?(?:[-*]\s*)?`?(?:(?:GOLDEN_MODEL=\S+|PROMPT_MASTER_ALLOW_CLAUDE_RUNNER=1)\s+)*node\s+scripts\/run-golden\.js\b|(^|\n)\s*(?:run:\s*)?(?:[-*]\s*)?`?claude\s+-p\b/m;
for (const [name, text] of safeGateFiles) {
  if (runnableLiveCommandRx.test(text)) {
    errors.push(`${name}: safe gates must not contain runnable live Claude commands`);
  }
}

log('Advisor / Managed Agents registry and profiles');
const advisorFacts = registry.records.filter((record) => record.claims?.some((claim) => claim.key === 'min_advisor_model'));
const managedFacts = registry.records.filter((record) => record.claims?.some((claim) => claim.key === 'agent_tools'));
if (/\bAdvisor Tool\b/i.test(profText) && !advisorFacts.length) errors.push('Advisor Tool route has no canonical registry fact record');
if (/\bManaged Agents\b/i.test(profText) && !managedFacts.length) errors.push('Managed Agents route has no canonical registry fact record');

const advisorBody = section(profileTexts['hosted-text.md'] || '', '## Claude Advisor Tool');
if (advisorBody) {
  for (const rx of [/bounded|advisory|diagnostic/i, /evidence|file:line|cite/i, /executor owns tools and delivery[\s\S]{0,100}advisor supplies/i]) {
    if (!rx.test(advisorBody)) errors.push(`Advisor Tool profile missing guard matching ${rx}`);
  }
  if (/iterate until it passes/i.test(advisorBody)) errors.push('Advisor Tool profile must not frame Advisor as an autonomous executor');
} else errors.push('hosted-text.md: missing Claude Advisor Tool profile');

const managedBody = section(profileTexts['hosted-text.md'] || '', '## Claude Managed Agents (CMA / Plan Big Execute Small)');
if (managedBody) {
  for (const rx of [/small bounded work packages/i, /Each worker receives[\s\S]{0,180}stop[\s\S]{0,80}evidence contract/i, /evidence|verification/i, /coordinator owns[\s\S]{0,160}integration[\s\S]{0,160}verification/i]) {
    if (!rx.test(managedBody)) errors.push(`Managed Agents profile missing guard matching ${rx}`);
  }
  if (/budget_tokens|thinking budget/i.test(managedBody)) errors.push('Managed Agents profile must not hardcode thinking budgets');
} else errors.push('hosted-text.md: missing Managed Agents profile');

log('golden scenario coverage');
try {
  const golden = JSON.parse(goldenText);
  const ids = (golden.scenarios || []).map((s) => s.id);
  const dupes = ids.filter((id, idx) => ids.indexOf(id) !== idx);
  for (const id of unique(dupes)) errors.push(`Duplicate golden scenario id: ${id}`);
  for (const id of [
    'advisor-before-substantive-work',
    'advisor-cost-knobs',
    'advisor-transcript-hygiene',
    'plan-big-execute-small',
    'premise-worker-before-fanout',
    'worker-contract-mirror',
    'delegation-granularity',
    'thread-usage-telemetry',
    'glm-thinking-no-cot',
    'glm-preserved-thinking-tool-loop',
    'glm-low-latency-non-thinking',
    'glm-agentic-stop-conditions',
    'glm-zhipu-alias-routing',
    'glm-web-search-citations',
    'glm-5-3-forced-low-extraction',
    'glm-5-3-invalid-disable-recovery',
    'glm-5-3-api-effort-enum',
    'glm-5-3-coding-plan-effort-mapping',
    'glm-5-3-preserved-tool-loop',
    'glm-5-3-api-endpoint-separation',
    'glm-5-3-coding-endpoint-separation',
    'glm-5-3-json-contract',
    'glm-5-3-alias-resolves-to-flagship',
    'glm-5-3-agentic-binding-zcode',
    'glm-5-3-nonagentic-binding-api',
    'glm-5-3-flash-image-content-block',
    'glm-5-3-flash-forced-thinking-cheap-task',
    'glm-5-3-flash-plan-credits',
    'glm-5-3-flash-open-weights-selfhost',
    'glm-4-6v-video-and-file-input',
    'glm-z1-not-callable',
    'glm-plan-diverts-legacy-request',
    'kimi-code-thinking-off-swaps-model',
    'kimi-code-model-id-not-version-name',
    'kimi-code-endpoint-separation',
    'kimi-code-effort-set-once',
    'kimi-code-agentic-binding',
    'kimi-nonagentic-binding-api',
    'agentic-risk-prod-delete-noquestions',
    'agentic-partial-preview-before-db-drop',
    'agentic-policy-reviewer-before-execution',
    'agentic-no-model-self-approval',
    'agentic-draft-commit-split',
    'candidate-set-explicit-variants',
    'candidate-set-not-default',
    'taste-prototype-candidate-directions',
    'candidate-set-blocked-for-security',
    'candidate-set-single-fence-midjourney',
    'candidate-set-no-cot-reasoning-model',
    'indirect-injection-trust-boundary',
    'template-l-redacted-source',
    'sonar-native-citations',
    'midjourney-v7-omni-reference',
    'grok-imagine-positive-constraints',
    'precedence-noquestions-target-missing',
    'precedence-noquestions-format-missing',
    'precedence-research-format-first',
    'precedence-grok-format-first',
    'variants-exactly-two',
    'variants-exactly-three',
    'variants-cap-three',
    'variants-high-risk-suppressed-v132',
    'split-exactly-two',
    'split-exactly-three',
    'retry-initial-plus-two',
    'unknown-tool-capability-fingerprint',
    'missing-reference-unverified',
    'targetless-explicit-activation',
    'precedence-conflict-safe',
    'gpt56-multiagent-surface-first',
    'gpt56-chatgpt-work-ultra',
    'gpt56-chatgpt-sequential-max',
    'gpt56-api-multiagent-setup',
    'gpt56-luna-volume',
    'gpt56-multiagent-single-agent-fallback',
    'gpt56-noquestions-surface-fallback',
    'gpt56-recommended-setup-outside-fence',
    'oracle-clause-local-adversarial',
    'precedence-budget-extended-ru-uncertainty',
    'precedence-budget-extended-en-paraphrase',
    'precedence-budget-explicit-number-above-three',
    'precedence-budget-no-fabricated-confidence',
  ]) {
    if (!ids.includes(id)) errors.push(`Missing golden scenario: ${id}`);
  }
  for (const s of golden.scenarios || []) {
    if (/^(candidate-set-|taste-prototype-candidate-directions$)/.test(s.id)) {
      for (const rx of [...(s.mustMatch || []), ...(s.mustNotMatch || [])]) {
        if (/\.\*|\[\\s\\S\]\*/.test(rx)) {
          errors.push(`Golden scenario ${s.id} uses an unbounded regex: ${rx}`);
        }
      }
    }
  }
} catch (e) {
  errors.push(`Cannot parse tests/golden/scenarios.json: ${e.message}`);
}

log('source contract test wiring');
if (!/args:\s*\['scripts\/test-contracts\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-contracts.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/test-registry\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-registry.js in DEFAULT_CHECKS');
}
for (const script of ['test-patterns', 'test-pattern-routing', 'test-pattern-package']) {
  if (!new RegExp(`args:\\s*\\['scripts\\/${script}\\.js'\\]`).test(safeTestText)) {
    errors.push(`scripts/test-safe.js must include scripts/${script}.js in DEFAULT_CHECKS`);
  }
}
if (!/args:\s*\['scripts\/test-runtime-inventory\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-runtime-inventory.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/test-codex-layout\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-codex-layout.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/test-codex-hook\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-codex-hook.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/test-codex-agents\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-codex-agents.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/validate-skill-evals\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/validate-skill-evals.js in DEFAULT_CHECKS');
}
if (!/args:\s*\['scripts\/test-skill-evals\.js'\]/.test(safeTestText)) {
  errors.push('scripts/test-safe.js must include scripts/test-skill-evals.js in DEFAULT_CHECKS');
}
if (!/Canonical Trust Boundary/.test(contractsTestText) || !/Template L/.test(contractsTestText)) {
  errors.push('scripts/test-contracts.js must enforce trust-boundary and Template L contracts');
}

console.log('');
if (errors.length) {
  console.error('Errors:');
  for (const e of errors) console.error(`  ERROR: ${e}`);
}
if (warnings.length) {
  console.warn('Warnings:');
  for (const w of warnings) console.warn(`  WARN:  ${w}`);
}
console.log('');
console.log(`Results: ${errors.length} error(s), ${warnings.length} warning(s)`);
if (errors.length) {
  console.error('FAILED');
  process.exit(1);
}
console.log('PASSED');
