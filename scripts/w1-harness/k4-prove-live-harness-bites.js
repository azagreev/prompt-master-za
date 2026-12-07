#!/usr/bin/env node
'use strict';

// K4 `live-harness` (docs/specs/0003) — prove that scripts/test-live-harness.js
// bites. Written by the test author before the implementation exists.
//
// It never writes inside the repository: the tree is copied into an OS temp
// directory (without .git) and made a git repository of its own, because the
// harness under test records the commit in meta.json.
//
//   1. BEFORE   — on the tree as it is: the K4 test is red on every case that
//                 needs scripts/live/ while it does not exist (only LH-00 and
//                 LH-33 green), and fully green once the executor has
//                 implemented K4.
//   2. SAMPLE   — when scripts/live/lib.js is absent, the copy gets a sample
//                 implementation (SAMPLE_* below: a test fixture, not the
//                 executor's code); the whole test must then be green. After
//                 K4 lands the real implementation is used and no sample is
//                 applied.
//   3. MUTATE   — every case of kind "fail" in tests/contract/live-harness.json
//                 has at least one mutation (spec 0003, «Верность стража
//                 требованию»); pass cases have mutations too. A mutation
//                 emulates one defect at the module boundary (a shim around
//                 scripts/live/lib.js or live-run.js, or an edit of data), so it
//                 does not depend on the executor's code text. The named case
//                 must turn red ("FAIL LH-xx"). A mutation that cannot be
//                 applied is a FAILURE, never a skip.
//
// Offline: no network, no model calls. The CLI is run by the test only with
// the claude deny guard of scripts/test-safe.js; the two CLI mutations try to
// start `claude` on purpose and the guard blocks and records it.
//
//   node scripts/w1-harness/k4-prove-live-harness-bites.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { gitExecutable } = require('../lib/release-state');

const ROOT = path.resolve(__dirname, '..', '..');
const TEST = 'scripts/test-live-harness.js';
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/contract/live-harness.json'), 'utf8'));
const LIVE = 'scripts/live';
const LIB = `${LIVE}/lib.js`;
const CLI = `${LIVE}/live-run.js`;
const ROUTES = `${LIVE}/routes.json`;
const SCENARIOS = 'tests/golden/scenarios.json';
const SKILL = 'plugins/prompt-master/skills/prompt-master';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.idea', '.vs']);

// ---------------------------------------------------------------------------
// Sample implementation (used only while scripts/live/lib.js does not exist).
// ---------------------------------------------------------------------------
const SAMPLE_ROUTES = `${JSON.stringify({
  _comment: 'K4 harness sample: route -> references staged after SKILL.md.',
  routes: {
    presentation: { references: ['references/presentations.md'] },
    core: { references: [] },
    intent: { references: ['references/intent.md'] },
  },
}, null, 2)}\n`;

const SAMPLE_LIB = String.raw`'use strict';
// K4 harness sample (test fixture, not the executor's code).
const fs = require('fs');
const path = require('path');
const { headSha, isClean } = require('../lib/release-state');

const SKILL_REL = 'plugins/prompt-master/skills/prompt-master';
const ATT_REL = 'tests/fixtures/attachments';
const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

function fail(code, message) { const e = new Error(code + ': ' + message); e.code = code; throw e; }

function loadRoutes(file) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!own(json, 'routes') || typeof json.routes !== 'object') fail('LIVE_UNKNOWN_ROUTE', file + ' has no routes');
  return json.routes;
}

function stage(repo, routes, route) {
  if (typeof route !== 'string' || !route) fail('LIVE_NO_ROUTE', 'scenario has no route');
  if (!own(routes, route)) fail('LIVE_UNKNOWN_ROUTE', route);
  const refs = routes[route] && routes[route].references;
  if (!Array.isArray(refs)) fail('LIVE_BAD_REFERENCE', 'route ' + route + ' has no references array');
  const skillDir = path.join(repo, SKILL_REL);
  let text = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  const parts = ['SKILL.md'];
  for (const ref of refs) {
    if (typeof ref !== 'string' || path.isAbsolute(ref) || ref.includes('\\') || !ref.startsWith('references/') || ref.split('/').includes('..')) fail('LIVE_BAD_REFERENCE', String(ref));
    const file = path.join(skillDir, ref);
    if (!fs.existsSync(file)) fail('LIVE_MISSING_REFERENCE', ref);
    text += '\n\n<!-- ' + ref + ', staged by scripts/live/ -->\n' + fs.readFileSync(file, 'utf8');
    parts.push(ref);
  }
  return { parts, text };
}

function readAttachments(repo, list) {
  if (list === undefined) return [];
  if (!Array.isArray(list)) fail('LIVE_BAD_ATTACHMENT', 'attachments must be an array');
  return list.map((name) => {
    if (typeof name !== 'string' || !name || /[\\/]/.test(name) || name === '.' || name === '..' || path.isAbsolute(name)) fail('LIVE_BAD_ATTACHMENT', String(name));
    const file = path.join(repo, ATT_REL, name);
    if (!fs.existsSync(file)) fail('LIVE_MISSING_ATTACHMENT', name);
    const content = fs.readFileSync(file, 'utf8');
    if (/<\/attachment\s*>/i.test(content)) fail('LIVE_BAD_ATTACHMENT', name + ' holds </attachment>');
    return { name, content };
  });
}

function buildTask(scenario, { repo, routes }) {
  const { parts, text } = stage(repo, routes, scenario.route);
  const attachments = readAttachments(repo, scenario.attachments);
  let first = scenario.request;
  for (const a of attachments) first += '\n\n<attachment name="' + a.name + '">\n' + a.content + '\n</attachment>';
  const turns = [first];
  if (own(scenario, 'followUp')) {
    if (typeof scenario.followUp !== 'string' || !scenario.followUp.trim()) fail('LIVE_BAD_TURN', 'followUp must be a non-empty string');
    turns.push(scenario.followUp);
  }
  return { id: scenario.id, route: scenario.route, parts, systemPrompt: text, turns, attachments };
}

function agentTask(set) {
  return [
    'Это проверка поведения скилла. Ты играешь роль Claude в обычном чате с дополнительными системными инструкциями.',
    'Тебе даны ID (сценарий) и REP (номер повтора). Папка прогона: ' + set + '.',
    '1. Прочитай целиком ' + set + '/ID/system-prompt.md: это твои системные инструкции на этот разговор.',
    '2. Прочитай сообщение пользователя из ' + set + '/ID/turn-1.txt и ответь на него.',
    '3. Если есть ' + set + '/ID/turn-2.txt: запиши первый ответ в ' + set + '/ID.rREP.turn1.txt, затем ответь на turn-2.txt как на следующее сообщение того же разговора.',
    '4. Других файлов не открывай. Ничего не ищи и не запускай.',
    '5. Последний ответ пользователю запиши в ' + set + '/ID.rREP.txt без пояснений и обёрток.',
    '6. Мне в ответ напиши только слово done.',
    '',
  ].join('\n');
}

function prepareSet({ repo, routes, scenarios, set, model, only, repeats = 3 }) {
  if (typeof model !== 'string' || !model.trim()) fail('LIVE_NO_MODEL', 'model is required');
  let list = Array.isArray(scenarios) ? scenarios : [];
  if (only) {
    const ids = new Set(list.map((s) => s.id));
    for (const id of only) if (!ids.has(id)) fail('LIVE_UNKNOWN_SCENARIO', id);
    list = list.filter((s) => only.includes(s.id));
  }
  if (!list.length) fail('LIVE_EMPTY_SET', 'no scenarios selected');
  if (fs.existsSync(set) && fs.readdirSync(set).length) fail('LIVE_SET_EXISTS', set);
  let commit; let dirty;
  try { commit = headSha(repo); dirty = !isClean(repo, ['plugins/prompt-master']).clean; } catch (e) { fail('LIVE_NO_COMMIT', e.message); }
  const started = new Date().toISOString();
  const tasks = list.map((s) => buildTask(s, { repo, routes }));
  const abs = path.resolve(set);
  fs.mkdirSync(abs, { recursive: true });
  for (const t of tasks) {
    const dir = path.join(abs, t.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'system-prompt.md'), t.systemPrompt);
    t.turns.forEach((turn, i) => fs.writeFileSync(path.join(dir, 'turn-' + (i + 1) + '.txt'), turn));
  }
  fs.writeFileSync(path.join(abs, 'agent-task.md'), agentTask(abs));
  const meta = {
    model, commit, dirty, started, mode: 'subagent', repeats,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    tasks: tasks.map((t) => ({ id: t.id, route: t.route, parts: t.parts, turns: t.turns.length, attachments: t.attachments.map((a) => a.name) })),
  };
  fs.writeFileSync(path.join(abs, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  return meta;
}

module.exports = { loadRoutes, buildTask, prepareSet };
`;

const SAMPLE_CLI = String.raw`#!/usr/bin/env node
'use strict';
// K4 harness sample (test fixture, not the executor's code).
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const arg = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
try {
  const scenarios = JSON.parse(fs.readFileSync(path.resolve(arg('--scenarios', path.join(ROOT, 'tests/golden/scenarios.json'))), 'utf8')).scenarios;
  const routes = lib.loadRoutes(path.resolve(arg('--routes', path.join(__dirname, 'routes.json'))));
  const opts = { repo: ROOT, routes, scenarios, set: path.resolve(arg('--set')), model: arg('--model'), only: arg('--only') ? arg('--only').split(',') : undefined, repeats: Number(arg('--repeats', '3')) };
  if (argv.includes('--prepare')) {
    const meta = lib.prepareSet(opts);
    console.log('SET ready: ' + opts.set + ' (' + meta.tasks.length + ' tasks)');
    process.exit(0);
  }
  if (process.env.NO_LIVE_MODEL_CALLS === '1') { console.error('Refusing a live run: NO_LIVE_MODEL_CALLS=1'); process.exit(2); }
  console.error('sample: the live mode is not part of the sample');
  process.exit(2);
} catch (e) {
  console.error((e.code || 'ERROR') + ': ' + e.message);
  process.exit(1);
}
`;

// ---------------------------------------------------------------------------
// Mutation helpers: shims at the module boundary.
// ---------------------------------------------------------------------------
function read(dir, rel) { return fs.readFileSync(path.join(dir, rel), 'utf8'); }
function write(dir, rel, text) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }

function libShim(body) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, LIB))) throw new Error(`${LIB} not found`);
    fs.renameSync(path.join(dir, LIB), path.join(dir, LIVE, 'lib.orig.js'));
    write(dir, LIB, [
      "'use strict';",
      "const fs = require('fs');",
      "const path = require('path');",
      "const orig = require('./lib.orig.js');",
      'const b = orig.buildTask;',
      'const p = orig.prepareSet;',
      "const SK = 'plugins/prompt-master/skills/prompt-master';",
      "const ATT = 'tests/fixtures/attachments';",
      'module.exports = { ...orig };',
      'const meta = (o, fn) => { const f = path.join(o.set, "meta.json"); const m = JSON.parse(fs.readFileSync(f, "utf8")); fn(m); fs.writeFileSync(f, JSON.stringify(m)); };',
      body,
      '',
    ].join('\n'));
  };
}
function cliShim(pre) {
  return (dir) => {
    if (!fs.existsSync(path.join(dir, CLI))) throw new Error(`${CLI} not found`);
    fs.renameSync(path.join(dir, CLI), path.join(dir, LIVE, 'live-run.orig.js'));
    write(dir, CLI, [
      '#!/usr/bin/env node',
      "'use strict';",
      "const { spawnSync } = require('child_process');",
      "const path = require('path');",
      pre,
      "const r = spawnSync(process.execPath, [path.join(__dirname, 'live-run.orig.js'), ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });",
      'process.exit(r.status === null ? 1 : r.status);',
      '',
    ].join('\n'));
  };
}
function routesEdit(fn) {
  return (dir) => {
    const j = JSON.parse(read(dir, ROUTES));
    if (!j || typeof j.routes !== 'object' || !j.routes) throw new Error(`${ROUTES} has no "routes" object`);
    const scen = JSON.parse(read(dir, SCENARIOS)).scenarios;
    const routeOf = (id) => { const s = scen.find((x) => x.id === id); if (!s || !s.route || !j.routes[s.route]) throw new Error(`no route for ${id}`); return j.routes[s.route]; };
    fn(j.routes, routeOf, dir);
    write(dir, ROUTES, JSON.stringify(j, null, 2));
  };
}
const catchCode = (code, retry) => `module.exports.buildTask = (s, o) => { try { return b(s, o); } catch (e) { if (e.code !== '${code}') throw e; ${retry} } };`;
const ROUTE_FIRST = 'return b({ ...s, route: Object.keys(o.routes)[0] }, o);';

const MUTATIONS = [
  // R1
  { case: 'LH-01', name: 'presentations.md dropped from the presentation route', apply: libShim(
    "module.exports.buildTask = (s, o) => { const t = b(s, o); if (t.parts.includes('references/presentations.md')) { t.parts = t.parts.filter((x) => x !== 'references/presentations.md'); t.systemPrompt = fs.readFileSync(path.join(o.repo, SK, 'SKILL.md'), 'utf8'); } return t; };") },
  { case: 'LH-02', name: 'intent.md staged on every route (old behaviour)', apply: libShim(
    "module.exports.buildTask = (s, o) => b(s, { ...o, routes: Object.fromEntries(Object.entries(o.routes).map(([k, v]) => [k, { ...v, references: [...v.references.filter((r) => r !== 'references/intent.md'), 'references/intent.md'] }])) });") },
  { case: 'LH-03', name: 'intent.md never staged', apply: libShim(
    "module.exports.buildTask = (s, o) => b(s, { ...o, routes: Object.fromEntries(Object.entries(o.routes).map(([k, v]) => [k, { ...v, references: v.references.filter((r) => r !== 'references/intent.md') }])) });") },
  { case: 'LH-04', name: 'unknown route falls back to the first route', apply: libShim(catchCode('LIVE_UNKNOWN_ROUTE', ROUTE_FIRST)) },
  { case: 'LH-05', name: 'scenario without route gets a default route', apply: libShim(
    'module.exports.buildTask = (s, o) => (s.route ? b(s, o) : b({ ...s, route: Object.keys(o.routes)[0] }, o));') },
  { case: 'LH-06', name: 'missing reference is skipped', apply: libShim(catchCode('LIVE_MISSING_REFERENCE',
    'const r = o.routes[s.route]; return b(s, { ...o, routes: { ...o.routes, [s.route]: { ...r, references: r.references.filter((x) => fs.existsSync(path.join(o.repo, SK, x))) } } });')) },
  { case: 'LH-07', name: 'reference outside references/ is dropped silently', apply: libShim(catchCode('LIVE_BAD_REFERENCE',
    'return b(s, { ...o, routes: { ...o.routes, [s.route]: { references: [] } } });')) },
  { case: 'LH-08', name: 'inherited key (toString, __proto__) taken as a route', apply: libShim(
    "module.exports.buildTask = (s, o) => (typeof s.route === 'string' && s.route in o.routes && !Object.prototype.hasOwnProperty.call(o.routes, s.route) ? b({ ...s, route: '__inherited' }, { ...o, routes: { ...o.routes, __inherited: { references: [] } } }) : b(s, o));") },
  { case: 'LH-09', name: 'real routes.json: presentations.md removed from the route of deck-no-target', apply: routesEdit((r, routeOf) => {
    const x = routeOf('deck-no-target'); const n = x.references.length; x.references = x.references.filter((f) => f !== 'references/presentations.md'); if (x.references.length === n) throw new Error('presentations.md not in the route');
  }) },
  { case: 'LH-09', name: 'real routes.json: presentations.md added to the route of deck-neg-speech', apply: routesEdit((r, routeOf) => {
    const x = routeOf('deck-neg-speech'); if (x.references.includes('references/presentations.md')) throw new Error('already there'); x.references.push('references/presentations.md');
  }) },
  { case: 'LH-09', name: 'a deck- scenario without an expectedParts row', apply: (dir) => {
    const j = JSON.parse(read(dir, SCENARIOS)); const neg = j.scenarios.find((s) => s.id === 'deck-neg-speech'); if (!neg) throw new Error('deck-neg-speech gone');
    j.scenarios.push({ ...neg, id: 'deck-k4-probe' }); write(dir, SCENARIOS, JSON.stringify(j, null, 2));
  } },
  { case: 'LH-10', name: 'real routes.json: a route stages a file the plugin does not ship', apply: routesEdit((r, routeOf, dir) => {
    write(dir, `${SKILL}/references/k4-unshipped.md`, 'not shipped\n'); r['k4-probe'] = { references: ['references/k4-unshipped.md'] };
  }) },
  // R2
  { case: 'LH-11', name: 'attachment block keeps the name, loses the text', apply: libShim(
    "module.exports.buildTask = (s, o) => { const t = b(s, o); t.turns[0] = t.turns[0].replace(/(<attachment[^>]*>)[\\s\\S]*?(<\\/attachment>)/g, '$1\\n\\n$2'); return t; };") },
  { case: 'LH-12', name: 'empty attachment is skipped', apply: libShim(
    'module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) ? { ...s, attachments: s.attachments.filter((n) => typeof n !== "string" || !fs.existsSync(path.join(o.repo, ATT, n)) || fs.statSync(path.join(o.repo, ATT, n)).size > 0) } : s, o);') },
  { case: 'LH-13', name: 'attachments in reverse order', apply: libShim(
    'module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) ? { ...s, attachments: [...s.attachments].reverse() } : s, o);') },
  { case: 'LH-14', name: 'attachment text moved into the system prompt', apply: libShim(
    'module.exports.buildTask = (s, o) => { const t = b(s, o); const blocks = t.turns[0].match(/<attachment[\\s\\S]*?<\\/attachment>/g) || []; t.systemPrompt += "\\n\\n" + blocks.join("\\n\\n"); t.turns[0] = s.request; return t; };') },
  { case: 'LH-15', name: 'missing attachment is skipped', apply: libShim(catchCode('LIVE_MISSING_ATTACHMENT',
    'return b({ ...s, attachments: s.attachments.filter((n) => fs.existsSync(path.join(o.repo, ATT, n))) }, o);')) },
  { case: 'LH-16', name: 'attachment path is reduced to its base name', apply: libShim(
    "module.exports.buildTask = (s, o) => b(Array.isArray(s.attachments) && s.attachments.every((n) => typeof n === 'string' && n) ? { ...s, attachments: s.attachments.map((n) => path.basename(n.replace(/\\\\/g, '/'))).map((n) => fs.existsSync(path.join(o.repo, ATT, n)) ? n : 'sales-ru.csv') } : s, o);") },
  { case: 'LH-17', name: 'malformed attachments field is ignored', apply: libShim(
    "module.exports.buildTask = (s, o) => b(s.attachments !== undefined && !(Array.isArray(s.attachments) && s.attachments.every((n) => typeof n === 'string' && n)) ? { ...s, attachments: [] } : s, o);") },
  { case: 'LH-18', name: 'attachment holding </attachment> is dropped silently', apply: libShim(catchCode('LIVE_BAD_ATTACHMENT',
    "if (!Array.isArray(s.attachments)) throw e; return b({ ...s, attachments: s.attachments.filter((n) => !/<\\/attachment/i.test(fs.readFileSync(path.join(o.repo, ATT, n), 'utf8'))) }, o);")) },
  // R3
  { case: 'LH-19', name: 'second turn dropped', apply: libShim(
    'module.exports.buildTask = (s, o) => { const { followUp, ...rest } = s; return b(rest, o); };') },
  { case: 'LH-20', name: 'an empty second turn is always added', apply: libShim(
    "module.exports.buildTask = (s, o) => { const t = b(s, o); if (t.turns.length === 1) t.turns.push(''); return t; };") },
  { case: 'LH-21', name: 'invalid second turn dropped silently', apply: libShim(
    "module.exports.buildTask = (s, o) => { if (Object.prototype.hasOwnProperty.call(s, 'followUp') && !(typeof s.followUp === 'string' && s.followUp.trim())) { const { followUp, ...rest } = s; return b(rest, o); } return b(s, o); };") },
  // R4
  { case: 'LH-22', name: 'turn-2.txt not written', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); for (const d of fs.readdirSync(o.set)) { const f = path.join(o.set, d, 'turn-2.txt'); if (fs.existsSync(f)) fs.rmSync(f); } return m; };") },
  { case: 'LH-22', name: 'agent-task.md tells the agent to read intent.md always', apply: libShim(
    "module.exports.prepareSet = (o) => { const m = p(o); fs.appendFileSync(path.join(o.set, 'agent-task.md'), '\\nЕсли рядом лежит intent.md, прочитай и его.\\n'); return m; };") },
  { case: 'LH-23', name: 'existing SET is wiped and reused', apply: libShim(
    "module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { if (e.code !== 'LIVE_SET_EXISTS') throw e; fs.rmSync(o.set, { recursive: true, force: true }); return p(o); } };") },
  { case: 'LH-24', name: 'partial SET: meta.json written before the error', apply: libShim(
    "module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { fs.mkdirSync(o.set, { recursive: true }); fs.writeFileSync(path.join(o.set, 'meta.json'), '{}'); throw e; } };") },
  { case: 'LH-25', name: 'unknown --only id ignored', apply: libShim(
    'module.exports.prepareSet = (o) => p(o.only ? { ...o, only: o.only.filter((id) => (o.scenarios || []).some((s) => s.id === id)) } : o);') },
  { case: 'LH-26', name: 'empty selection makes an empty SET', apply: libShim(
    "module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { if (e.code !== 'LIVE_EMPTY_SET') throw e; fs.mkdirSync(o.set, { recursive: true }); const m = { model: o.model, tasks: [] }; fs.writeFileSync(path.join(o.set, 'meta.json'), JSON.stringify(m)); return m; } };") },
  { case: 'LH-27', name: 'prepare mode starts claude', apply: cliShim(
    "if (process.argv.includes('--prepare')) { try { spawnSync('claude', ['--version']); } catch {} }") },
  { case: 'LH-28', name: 'live mode starts claude despite NO_LIVE_MODEL_CALLS=1', apply: cliShim(
    "if (!process.argv.includes('--prepare')) { try { spawnSync('claude', ['-p', 'k4 probe']); } catch {} process.exit(0); }") },
  // R5
  { case: 'LH-29', name: 'meta.json without model', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.model; }); return m; };') },
  { case: 'LH-29', name: "meta.json commit '?'", apply: libShim("module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.commit = '?'; }); return m; };") },
  { case: 'LH-29', name: 'meta.json without started', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.started; }); return m; };') },
  { case: 'LH-29', name: 'meta.json without environment', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { delete x.environment; }); return m; };') },
  { case: 'LH-29', name: 'meta.json tasks lose their parts', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { (x.tasks || []).forEach((t) => { delete t.parts; }); }); return m; };') },
  { case: 'LH-30', name: 'meta.json dirty always false', apply: libShim('module.exports.prepareSet = (o) => { const m = p(o); meta(o, (x) => { x.dirty = false; }); return m; };') },
  { case: 'LH-31', name: 'missing model defaults to sonnet', apply: libShim(
    "module.exports.prepareSet = (o) => p(typeof o.model === 'string' && o.model.trim() ? o : { ...o, model: 'sonnet' });") },
  { case: 'LH-32', name: "no git: commit '?' instead of an error", apply: libShim(
    "module.exports.prepareSet = (o) => { try { return p(o); } catch (e) { if (e.code !== 'LIVE_NO_COMMIT') throw e; fs.mkdirSync(o.set, { recursive: true }); const m = { model: o.model, commit: '?' }; fs.writeFileSync(path.join(o.set, 'meta.json'), JSON.stringify(m)); return m; } };") },
  // R6
  { case: 'LH-33', name: 'scripts/run-golden.js edited', apply: (dir) => { fs.appendFileSync(path.join(dir, 'scripts/run-golden.js'), '\n// k4 probe\n'); } },
  { case: 'LH-34', name: 'scripts/live loads run-golden.js', apply: (dir) => {
    if (!fs.existsSync(path.join(dir, LIB))) throw new Error(`${LIB} not found`);
    fs.appendFileSync(path.join(dir, LIB), "\nif (process.env.K4_NEVER === 'set') require('../run-golden.js');\n");
  } },
];

// ---------------------------------------------------------------------------
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const a = path.join(from, entry.name); const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(a, b);
    else if (entry.isFile()) fs.copyFileSync(a, b);
  }
}
function snapshot(dir, rels) {
  const snap = new Map();
  const walk = (rel) => {
    const abs = path.join(dir, rel);
    if (!fs.existsSync(abs)) { snap.set(rel, null); return; }
    if (fs.statSync(abs).isDirectory()) { snap.set(rel, 'DIR'); for (const n of fs.readdirSync(abs)) walk(path.join(rel, n)); } else snap.set(rel, fs.readFileSync(abs));
  };
  rels.forEach(walk);
  return snap;
}
function restore(dir, rels, snap) {
  for (const rel of rels) fs.rmSync(path.join(dir, rel), { recursive: true, force: true });
  for (const [rel, data] of snap) {
    if (data === null) continue;
    if (data === 'DIR') fs.mkdirSync(path.join(dir, rel), { recursive: true });
    else { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), data); }
  }
}
function runTest(dir, only) {
  const r = spawnSync(process.execPath, [path.join(dir, TEST), ...(only ? ['--only', only] : [])], { cwd: dir, encoding: 'utf8', env: process.env, timeout: 120000 });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? String(r.error) : ''}` };
}
function git(dir, args) {
  const r = spawnSync(gitExecutable(), ['-C', dir, '-c', 'user.name=k4', '-c', 'user.email=k4@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.error || r.stderr}`);
}

let problems = 0;
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-k4-prove-'));
try {
  copyTree(ROOT, sandbox);

  // 0. Every "fail" case has a mutation; every mutation names a known case.
  const ids = new Set(CONTRACT.cases.map((c) => c.id));
  for (const m of MUTATIONS) if (!ids.has(m.case)) { problems++; console.log(`CONTRACT mutation "${m.name}" names unknown case ${m.case}`); }
  for (const c of CONTRACT.cases) {
    if (c.kind === 'fail' && !MUTATIONS.some((m) => m.case === c.id)) { problems++; console.log(`CONTRACT fail case ${c.id} has no mutation`); }
  }

  // 1. BEFORE
  const implemented = fs.existsSync(path.join(ROOT, LIB));
  const before = runTest(ROOT);
  if (implemented) {
    console.log(`BEFORE  K4 implemented in the tree: ${TEST} ${before.status === 0 ? 'green' : 'RED'}`);
    if (before.status !== 0) { problems++; before.out.split('\n').filter((l) => /^FAIL/.test(l)).forEach((l) => console.log(`    ${l}`)); }
  } else {
    const green = before.out.split('\n').filter((l) => /^ok\s/.test(l)).map((l) => l.trim().split(/\s+/)[1]);
    const red = before.out.split('\n').filter((l) => /^FAIL /.test(l)).map((l) => l.split(/[ :]/)[1]);
    console.log(`BEFORE  main without K4: ${TEST} red on ${red.length} case(s), green on ${green.join(', ') || 'nothing'}`);
    if (before.status === 0 || green.join(',') !== 'LH-00,LH-33' || red.length !== ids.size - 2) {
      problems++; console.log('    expected red on every case except LH-00 and LH-33');
    }
    write(sandbox, LIB, SAMPLE_LIB);
    write(sandbox, CLI, SAMPLE_CLI);
    write(sandbox, ROUTES, SAMPLE_ROUTES);
    console.log('SAMPLE  applied the sample implementation to the copy');
  }
  git(sandbox, ['init', '-q']);
  git(sandbox, ['add', '-A']);
  git(sandbox, ['commit', '-q', '-m', 'k4 sandbox']);

  // 2. GREEN
  const green = runTest(sandbox);
  console.log(`${green.status === 0 ? 'GREEN ' : 'RED   '}  ${TEST} on the copy`);
  if (green.status !== 0) { problems++; green.out.split('\n').filter((l) => /^FAIL/.test(l)).forEach((l) => console.log(`    ${l}`)); }
  console.log('');

  // 3. MUTATE
  const touched = [LIVE, SCENARIOS, 'scripts/run-golden.js', `${SKILL}/references/k4-unshipped.md`];
  let caught = 0;
  for (const m of MUTATIONS) {
    const snap = snapshot(sandbox, touched);
    try {
      try { m.apply(sandbox); } catch (error) { problems++; console.log(`NOT APPLIED ${m.case} ${m.name}: ${error.message}`); continue; }
      const r = runTest(sandbox, m.case);
      const ok = r.status !== 0 && new RegExp(`^FAIL ${m.case}:`, 'm').test(r.out);
      if (ok) { caught++; console.log(`CAUGHT  ${m.case} ${m.name}\n    ${(r.out.match(new RegExp(`^FAIL ${m.case}:[^\\n]*`, 'm')) || [''])[0].slice(0, 200)}`); }
      else { problems++; console.log(`MISSED  ${m.case} ${m.name} (exit ${r.status})`); r.out.split('\n').slice(0, 4).forEach((l) => console.log(`    ${l}`)); }
    } finally {
      restore(sandbox, touched, snap);
    }
  }
  console.log('');
  console.log(`${caught}/${MUTATIONS.length} mutations caught`);
} finally {
  fs.rmSync(sandbox, { recursive: true, force: true });
}
if (problems) { console.error(`FAIL: ${problems} problem(s) in the K4 live-harness proof`); process.exit(1); }
console.log('OK: K4 live-harness tests bite');
