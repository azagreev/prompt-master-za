#!/usr/bin/env node
// CLI for the offline skill-eval data validator. No stdin; stdout is a
// deterministic JSON summary. Exit 0 = ok, 1 = validation failure, 2 = bad args.

const path = require('path');
const { validateEvals } = require('./skill-eval-core');

function parseArgs(argv) {
  let root = path.join(__dirname, '..');
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root') {
      root = argv[i + 1];
      i += 1;
      if (!root || !path.isAbsolute(root)) return { error: '--root requires an absolute path' };
    } else {
      return { error: `Unknown argument: ${argv[i]}` };
    }
  }
  return { root };
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.error) {
    console.error(parsed.error);
    return 2;
  }
  const result = validateEvals(parsed.root);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main();

module.exports = { main, parseArgs };
