#!/usr/bin/env node
// Builds the body of the "registry needs a human" issue for the scheduled
// registry-sources job. An empty body means nothing needs a person, and the
// workflow closes the open issue.
//
// Two inputs, because they answer different questions:
//   - the check-registry-sources report: which stored quotes were not found
//     again on the rendered page (quote_missing), whose page could not be read
//     (fetch_failed), or whose quote is not in the raw HTML and no browser
//     rendered the page (unrendered: unknown, not missing; issue #39);
//   - validate-registry's calendar findings, computed after the bump: records
//     still stale, sunset dates that passed, and windows closing within the
//     horizon. A record the bump confirmed is no longer on this list, so what
//     remains is exactly what the automation could not re-verify.
// Before this script the issue listed only the first kind, so a stale record
// with no stored quotes never reached a person at all.

'use strict';

const fs = require('fs');
const { validateRegistry } = require('./validate-registry');

const USAGE = [
  'Usage: node scripts/registry-attention.js --sources <report.json> --out <issue.md> [options]',
  '',
  '  --sources <file>   report written by check-registry-sources.js --report;',
  '                     a missing or unreadable file is itself listed',
  '  --out <file>       where to write the issue body (empty when nothing needs a person)',
  '  --horizon <days>   also list records whose window closes within <days> (default 14)',
  '  --today <date>     validation date (default: today, UTC)',
  '  --skill-dir <dir>  skill root for validate-registry (default: the plugin skill)',
].join('\n');

const QUOTE_STATUSES = new Set(['quote_missing', 'fetch_failed']);
const UNSEEN_STATUSES = new Set(['unrendered']);

function readSourcesReport(file) {
  if (!file) return { error: 'no --sources report was given' };
  try {
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(report.records)) return { error: `${file} has no records array` };
    return { report };
  } catch (error) {
    return { error: `could not read ${file}: ${error.message}` };
  }
}

// A section is about sources, so a record belongs to it when any of its
// sources has one of the section's statuses. The record's own status is a
// priority fold and would hide its lower-ranked sources (issue #71).
// Claims of the `reference` group (no facts record) go through the same
// section: a page that failed or did not render needs a person just as much.
function quoteSection(report, statuses = QUOTE_STATUSES) {
  const results = [...report.records, ...(Array.isArray(report.reference) ? report.reference : [])];
  const bad = results.filter((record) => (record.sources || []).some((source) => statuses.has(source.status)));
  return bad.map((record) => {
    const sources = (record.sources || [])
      .filter((source) => statuses.has(source.status))
      .map((source) => `  - ${source.url}${source.error ? `: ${source.error}` : ''}`
        + (source.missing || []).map((quote) => `\n    - missing: ${JSON.stringify(quote)}`).join(''));
    return [`- \`${record.id}\` (${record.status})`, ...sources].join('\n');
  });
}

function calendarSection(calendar, kind) {
  const seen = new Set();
  return calendar
    .filter((item) => item.kind === kind && !seen.has(item.id) && seen.add(item.id))
    .map((item) => `- \`${item.id}\`: ${item.message.replace(/^[^ ]+: /, '')}`);
}

// Pure: same inputs, same markdown. Exported for the tests.
function buildAttention({ sources, calendar = [], integrityErrors = [] }) {
  const sections = [];
  const add = (title, lines) => { if (lines.length) sections.push(`## ${title}\n\n${lines.join('\n')}`); };
  if (sources?.error) add('Quote check did not run', [`- ${sources.error}`]);
  else if (sources?.report) {
    add('Stored quotes not found again', quoteSection(sources.report));
    add('Page not seen (quote not in the raw HTML, page not rendered)', quoteSection(sources.report, UNSEEN_STATUSES));
    add('Quote check errors', (sources.report.errors || []).map((error) => `- ${error}`));
  }
  add('Stale for routing', calendarSection(calendar, 'stale'));
  add('Sunset date has passed', calendarSection(calendar, 'sunset_passed'));
  add('Window closes soon', calendarSection(calendar, 'expiring'));
  add('Registry integrity errors', integrityErrors.map((error) => `- ${error}`));
  if (!sections.length) return '';
  return [
    'The registry-sources job could not re-verify these records automatically. Re-read the cited pages, fix the records and their evidence, and move `last_verified` (docs/REFRESH_CHECKLIST.md).',
    '',
    sections.join('\n\n'),
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const options = { horizon: 14 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--sources' && argv[i + 1]) options.sources = argv[++i];
    else if (arg === '--out' && argv[i + 1]) options.out = argv[++i];
    else if (arg === '--today' && argv[i + 1]) options.today = argv[++i];
    else if (arg === '--skill-dir' && argv[i + 1]) options.skillDir = argv[++i];
    else if (arg === '--horizon' && argv[i + 1]) {
      const days = Number(argv[++i]);
      if (!Number.isInteger(days) || days < 0) throw new Error(`--horizon expects a non-negative whole number of days, got: ${argv[i]}`);
      options.horizon = days;
    } else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown or incomplete argument: ${arg}\n${USAGE}`);
  }
  if (!options.help && !options.out) throw new Error(`--out is required\n${USAGE}`);
  return options;
}

function main(argv = process.argv.slice(2)) {
  let options;
  try { options = parseArgs(argv); } catch (error) { console.error(error.message); return 2; }
  if (options.help) { console.log(USAGE); return 0; }
  const result = validateRegistry({ skillDir: options.skillDir, today: options.today, horizon: options.horizon, integrityOnly: true });
  const body = buildAttention({ sources: readSourcesReport(options.sources), calendar: result.calendar, integrityErrors: result.errors });
  fs.writeFileSync(options.out, body);
  console.log(body ? `attention: ${body.split('\n').filter((line) => line.startsWith('- ')).length} item(s) written to ${options.out}` : 'attention: nothing needs a person');
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { buildAttention, main, parseArgs, readSourcesReport };
