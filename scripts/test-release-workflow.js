#!/usr/bin/env node
// Offline tests for scripts/release-notes.js and the contract of
// .github/workflows/release.yml (the one-button release path).

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { sectionOf } = require('./release-notes');

const ROOT = path.resolve(__dirname, '..');
let failures = 0;
let passed = 0;
function check(name, fn) {
  try { fn(); passed += 1; console.log(`PASS ${name}`); }
  catch (error) { failures += 1; console.log(`FAIL ${name}: ${error.message}`); }
}
function assert(condition, message) { if (!condition) throw new Error(message); }
function throws(fn, pattern, message) {
  try { fn(); } catch (error) { assert(pattern.test(error.message), `${message}: wrong error "${error.message}"`); return; }
  throw new Error(`${message}: did not throw`);
}

const SAMPLE = [
  '# Changelog', '', '## [Unreleased]', '', '## [1.54.0] - 2026-12-05', '', '- New thing.', '- Second.', '',
  '## [1.5.0] - 2020-01-01', '', '- Old thing.', '',
  '## [1.4.0] - 2019-01-01', '', '- Oldest.', '',
  '[1.54.0]: https://example.invalid/compare/v1.5.0...v1.54.0',
  '[1.5.0]: https://example.invalid/compare/v1.4.0...v1.5.0', '',
].join('\n');

// --- release-notes.js ------------------------------------------------------

check('positive: returns exactly the section body, without its heading', () => {
  assert(sectionOf(SAMPLE, '1.54.0') === '- New thing.\n- Second.\n', JSON.stringify(sectionOf(SAMPLE, '1.54.0')));
});

check('boundary: 1.5.0 does not match the 1.54.0 heading and vice versa', () => {
  assert(sectionOf(SAMPLE, '1.5.0') === '- Old thing.\n', 'wrong section for 1.5.0');
  assert(!sectionOf(SAMPLE, '1.54.0').includes('Old thing'), '1.54.0 leaked into the next section');
});

check('last section stops before link reference definitions', () => {
  assert(sectionOf(SAMPLE, '1.4.0') === '- Oldest.\n', JSON.stringify(sectionOf(SAMPLE, '1.4.0')));
});

check('CRLF and BOM are accepted', () => {
  assert(sectionOf(`﻿${SAMPLE.replace(/\n/g, '\r\n')}`, '1.54.0') === '- New thing.\n- Second.\n', 'CRLF/BOM broke parsing');
});

check('negative: missing section, empty section and malformed version refuse', () => {
  throws(() => sectionOf(SAMPLE, '9.9.9'), /no "## \[9\.9\.9\]" section/, 'missing');
  throws(() => sectionOf('## [2.0.0]\n\n## [1.0.0]\n- x\n', '2.0.0'), /is empty/, 'empty');
  throws(() => sectionOf(SAMPLE, '1.54'), /X\.Y\.Z/, 'malformed');
  throws(() => sectionOf(SAMPLE, '1.54.0.0'), /X\.Y\.Z/, 'too long');
});

check('the shipped CHANGELOG has notes for the committed version', () => {
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/prompt-master/.claude-plugin/plugin.json'), 'utf8')).version;
  assert(sectionOf(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), version).length > 20, 'notes too short');
});

check('CLI: writes --out, exits 1 on a missing section, 2 on bad arguments', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-master-notes-'));
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), SAMPLE);
  const run = (args) => spawnSync(process.execPath, [path.join(__dirname, 'release-notes.js'), ...args], { encoding: 'utf8' });
  const ok = run(['1.54.0', '--root', dir, '--out', path.join(dir, 'n.md')]);
  assert(ok.status === 0 && fs.readFileSync(path.join(dir, 'n.md'), 'utf8') === '- New thing.\n- Second.\n', `exit ${ok.status} ${ok.stderr}`);
  assert(run(['9.9.9', '--root', dir]).status === 1, 'missing section must exit 1');
  assert(run(['1.54.0', '--bogus']).status === 2, 'unknown flag must exit 2');
});

// --- workflow contract -------------------------------------------------------

const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
const steps = workflow.split('\n      - name: ').slice(1);
const stepIndex = (prefix) => steps.findIndex((step) => step.startsWith(prefix));

check('workflow: a person, or a green CI push to main — nothing else starts it', () => {
  const on = workflow.split(/\non:\n/)[1].split(/\n\S/)[0];
  assert(/^\s+workflow_dispatch:/m.test(on), 'workflow_dispatch missing');
  assert(!/^\s{2}(push|pull_request|pull_request_target|schedule|release):/m.test(on), 'release must not start on push, PR, schedule or release events');
  assert(/^\s{2}workflow_run:\n\s+workflows: \[CI\]\n\s+types: \[completed\]\n\s+branches: \[main\]/m.test(on), 'automatic start only after CI on main');
  const decide = workflow.split(/\n  decide:\n/)[1].split(/\n  publish:\n/)[0];
  assert(/workflow_run\.conclusion == 'success'/.test(decide) && /workflow_run\.event == 'push'/.test(decide) && /workflow_run\.head_branch == 'main'/.test(decide),
    'automatic run needs a green CI of a push to main (not a PR from a branch named main)');
  assert(/refs\/tags\/v\$version\^\{commit\}/.test(decide) && /nothing to publish/.test(decide), 'an already tagged version publishes nothing');
  assert(/\[\[ "\$INPUT_VERSION" =~ \^\[0-9\]\+/.test(decide), 'manual version validated before GITHUB_OUTPUT');
  const publish = workflow.split(/\n  publish:\n/)[1];
  assert(/needs: decide/.test(publish) && /if: needs\.decide\.outputs\.version != ''/.test(publish), 'publish runs only on a decided version');
});

check('workflow: least privilege and no live model runner', () => {
  const perms = workflow.split(/\npermissions:\n/)[1].split(/\n\S/)[0].trim().split('\n').map((line) => line.trim()).sort();
  assert(JSON.stringify(perms) === JSON.stringify(['checks: read', 'contents: write']), `unexpected permissions: ${perms}`);
  assert(/NO_LIVE_MODEL_CALLS:\s*'1'/.test(workflow), 'must force NO_LIVE_MODEL_CALLS');
  assert(!/PROMPT_MASTER_ALLOW_CLAUDE_RUNNER|run-golden|claude\s+-p/.test(workflow), 'must not enable a live runner');
});

check('workflow: the version input never reaches a shell as interpolated code', () => {
  const runBlocks = steps.map((step) => step.split(/\n        run: \|\n/)[1] || '').join('\n');
  assert(!/\$\{\{\s*(inputs|github\.event\.inputs)\./.test(runBlocks), 'inputs must be passed through env, not ${{ }} in run');
  assert(/RELEASE_VERSION: \$\{\{ needs\.decide\.outputs\.version \}\}/.test(workflow) && /INPUT_VERSION: \$\{\{ inputs\.version \}\}/.test(workflow), 'version must arrive via env');
  assert(/-notmatch '\^\\d\+\\\.\\d\+\\\.\\d\+\$'/.test(workflow), 'version must be validated as X.Y.Z before use');
});

check('workflow: actions are pinned to a full commit SHA', () => {
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert(uses.length >= 2 && uses.every((ref) => /@[0-9a-f]{40}$/.test(ref)), `unpinned: ${uses}`);
});

check('workflow: steps refuse in order — green CI, preflight, tag, release, verified ZIP', () => {
  const order = ['Refuse unless the commit', 'Preflight', 'Tag the merged commit', 'Create the GitHub Release', 'Build and attach the ZIP'].map(stepIndex);
  assert(order.every((index) => index >= 0), `missing step: ${order}`);
  assert(order.every((index, i) => i === 0 || index > order[i - 1]), `wrong order: ${order}`);
  // Exact names, success required, and a skipped scheduled run must not veto (PR #36 review).
  const gate = steps[order[0]];
  assert(/'strict-safe \(ubuntu-24\.04\)'/.test(gate) && /'strict-safe \(windows-2025\)'/.test(gate), 'must name both OS checks exactly');
  assert(!/-like 'strict-safe\*'|startswith/.test(gate), 'a prefix match also catches the skipped scheduled run');
  assert(/conclusion -eq 'success'/.test(gate), 'each OS check needs a successful run');
  assert(/'failure', 'cancelled', 'timed_out'/.test(gate) && !/'skipped'/.test(gate), 'failures veto, skipped runs do not');
  assert(/release-state\.js --preflight \$env:RELEASE_VERSION/.test(steps[order[1]]) && /refusals/.test(steps[order[1]]), 'preflight must run and print refusals');
  assert(/release-tag\.ps1 -Version \$env:RELEASE_VERSION/.test(steps[order[2]]) && /git push origin "v\$env:RELEASE_VERSION"/.test(steps[order[2]]), 'tag via release-tag.ps1, then push it');
  assert(/release-notes\.js/.test(steps[order[3]]) && /--verify-tag/.test(steps[order[3]]), 'release notes from CHANGELOG on an existing tag');
  assert(/package-skill\.ps1 -Upload/.test(steps[order[4]]), 'ZIP must go through package-skill.ps1 -Upload');
  assert(!/--force|-f\b|--clobber/.test(steps.slice(0, order[4]).join('\n')), 'no forced tag or release before the ZIP step');
});

check('workflow: the uploaded ZIP is gated on the prompt-master/ skill-folder layout (#149)', () => {
  const provenance = fs.readFileSync(path.join(ROOT, 'scripts/validate-provenance.js'), 'utf8');
  const packager = fs.readFileSync(path.join(ROOT, 'scripts/package-skill.ps1'), 'utf8');
  const gate = /function verifyAssetAgainstTag[\s\S]*?\n}\n/.exec(provenance);
  assert(gate && /assertSkillFolderLayout\(entries, folder\)/.test(gate[0]), 'the tag check behind -Upload must refuse a ZIP without the skill folder as its root');
  assert(/validate-provenance\.js --tag/.test(packager) || /\$provenanceJs --tag \$tag --asset \$zipPath/.test(packager), '-Upload must run the tag check');
  assert(/prompt-master\//.test(steps[stepIndex('Build and attach the ZIP')] + workflow.split('\non:')[0]), 'release.yml must name the prompt-master/ layout');
});

check('workflow: the release also carries the .skill twin, checked against the ZIP (#149)', () => {
  const provenance = fs.readFileSync(path.join(ROOT, 'scripts/validate-provenance.js'), 'utf8');
  const packager = fs.readFileSync(path.join(ROOT, 'scripts/package-skill.ps1'), 'utf8');
  const gate = /function verifyAssetAgainstTag[\s\S]*?\n}\n/.exec(provenance);
  assert(gate && /assertSkillTwin\(/.test(gate[0]), 'the tag check behind -Upload must compare the .skill twin with the ZIP');
  assert(/--twin \$skillPath/.test(packager), '-Upload must hand the .skill to the tag check');
  assert(/gh release upload \$tag \$zipPath \$shaPath \$skillPath \$skillShaPath/.test(packager), '-Upload must attach the .skill and its sidecar');
  assert(/\.skill/.test(steps[stepIndex('Build and attach the ZIP')] + workflow.split('\non:')[0]), 'release.yml must name the .skill asset');
});

check('workflow: the release also carries the plugin ZIP for claude.ai, ChatGPT and Codex, checked against the skill ZIP and the tag (v1.79.2, both manifests from v1.79.3)', () => {
  const provenance = fs.readFileSync(path.join(ROOT, 'scripts/validate-provenance.js'), 'utf8');
  const packager = fs.readFileSync(path.join(ROOT, 'scripts/package-skill.ps1'), 'utf8');
  const gate = /function verifyAssetAgainstTag[\s\S]*?\n}\n/.exec(provenance);
  assert(gate && /assertPluginAsset\(/.test(gate[0]), 'the tag check behind -Upload must verify the plugin ZIP');
  assert(/--plugin-asset \$pluginZipPath/.test(packager), '-Upload must hand the plugin ZIP to the tag check');
  assert(/gh release upload \$tag [^\n]*\$pluginZipPath \$pluginShaPath/.test(packager), '-Upload must attach the plugin ZIP and its sidecar');
  const header = workflow.split('\non:')[0];
  assert(/X\.Y\.Z-plugin\.zip/.test(header) && !/openai-plugin\.zip/.test(header), 'release.yml must name the plugin ZIP asset prompt-master-X.Y.Z-plugin.zip (v1.79.3), not the old -openai-plugin.zip');
  const pluginCheck = /function assertPluginAsset[\s\S]*?\n}\n/.exec(provenance);
  assert(pluginCheck && /CLAUDE_PLUGIN_MANIFEST_ENTRY/.test(pluginCheck[0]) && /tree\.get\(CLAUDE_PLUGIN_MANIFEST_PATH\)/.test(pluginCheck[0]),
    'the plugin ZIP check must require .claude-plugin/plugin.json and compare it with the tag blob (claude.ai Upload plugin)');
  assert(/'\.claude-plugin\/plugin\.json' = \$pluginJson/.test(packager), 'the plugin ZIP must carry the Claude plugin manifest');
});

check('workflow: runs where pwsh exists and checks out full history with tags', () => {
  assert(/runs-on:\s*windows-2025/.test(workflow) && /shell:\s*pwsh/.test(workflow), 'pwsh runner expected');
  assert(/fetch-depth:\s*0/.test(workflow) && /fetch-tags:\s*true/.test(workflow), 'preflight needs history and tags');
  assert(/ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.event\.repository\.default_branch \}\}/.test(workflow), 'decide reads the CI commit or the default branch');
  assert(/ref: \$\{\{ needs\.decide\.outputs\.ref \}\}/.test(workflow), 'publish releases exactly the decided commit');
});

console.log(`\n${passed} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
