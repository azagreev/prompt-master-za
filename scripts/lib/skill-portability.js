'use strict';

// Portability checks: the common set of skill requirements that every target
// platform accepts (research/skill-requirements/report.md, 2026-12-09). Each
// limit is the strictest one a platform enforces, with the platform named next
// to it. The description length cap (500, for the ChatGPT skill editor and the
// DeepSeek Harness catalog) comes with PR #152 in scripts/test-codex-layout.js
// and is not repeated here; until then that file checks 1024.

const fs = require('fs');
const path = require('path');

// agentskills.io/specification: 1-64 chars, a-z0-9, single hyphens inside.
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_MAX_CHARS = 64;
// Anthropic API and claude.ai: name cannot contain the reserved words.
const RESERVED_NAME_WORDS = ['anthropic', 'claude'];
// agentskills.io, Claude Code docs, gh skill publish (warning past 500 lines).
const BODY_MAX_LINES = 500;
// Claude Desktop on third-party platforms with skill scanning: 100 KB a file.
const FILE_MAX_BYTES = 100000;
// Same source: 1 MB a skill when Opus 5.5 or Sonnet 5.5 is in the model list
// (400 KB otherwise, which this skill does not try to meet; see README).
const SKILL_MAX_BYTES = 1000000;
// OpenAI API Skills: at most 500 files.
const SKILL_MAX_FILES = 500;
// Claude plugin directory pre-submission checklist blocks these (.DS_Store and
// other dot entries are caught as hidden).
const FORBIDDEN_ENTRY_NAMES = new Set(['__MACOSX']);

function decodeUtf8(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (_) {
    return null;
  }
}

function frontmatterOf(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  return match ? { block: match[1], length: match[0].length } : null;
}

// One SKILL.md: name, folder, description shape, header, body length.
function validateSkillFile(skillFile, label = skillFile) {
  const errors = [];
  const fail = (message) => errors.push(`[PORTABILITY] ${label}: ${message}`);
  const buffer = fs.readFileSync(skillFile);
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) fail('SKILL.md must not start with a UTF-8 BOM');
  const text = decodeUtf8(buffer);
  if (text === null) {
    fail('SKILL.md must be valid UTF-8');
    return errors;
  }
  if (text.includes('\r')) {
    fail('SKILL.md must use LF line endings, not CRLF');
    return errors;
  }
  // TextDecoder already drops a leading BOM; the BOM itself is reported above.
  const source = text;
  if (!source.startsWith('---\n')) fail('SKILL.md must start with "---" on line 1');
  const frontmatter = frontmatterOf(source);
  if (!frontmatter) {
    fail('SKILL.md has no closed YAML frontmatter');
    return errors;
  }
  const lines = frontmatter.block.split('\n');

  if (lines.filter((line) => /^name:/.test(line)).length !== 1) fail('frontmatter must have exactly one name');
  if (lines.filter((line) => /^description:/.test(line)).length > 1) fail('frontmatter must have exactly one description');
  const name = ((frontmatter.block.match(/^name:[ \t]*(.*)$/m) || [])[1] || '').trim();
  if (!NAME_PATTERN.test(name)) fail(`name "${name}" must match ${NAME_PATTERN} (lowercase letters, digits, single hyphens)`);
  if ([...name].length > NAME_MAX_CHARS) fail(`name is ${[...name].length} chars (max ${NAME_MAX_CHARS})`);
  const folder = path.basename(path.dirname(path.resolve(skillFile)));
  if (name !== folder) fail(`name "${name}" must equal its folder name "${folder}"`);
  for (const word of RESERVED_NAME_WORDS) {
    if (name.includes(word)) fail(`name must not contain the reserved word "${word}"`);
  }

  const index = lines.findIndex((line) => /^description:/.test(line));
  if (index < 0) {
    fail('frontmatter has no description');
  } else {
    const value = lines[index].replace(/^description:[ \t]*/, '');
    const continued = index + 1 < lines.length && /^[ \t]/.test(lines[index + 1]);
    const unquoted = value.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
    if (!unquoted || /^[>|]/.test(value.trim()) || continued) {
      fail('description must be a one-line YAML value (Gemini validate_skill.cjs refuses > and | blocks)');
    }
    if (/[<>]/.test(value)) fail('description must not contain < or > (Anthropic quick_validate.py)');
  }

  const body = source.slice(frontmatter.length).replace(/\n$/, '');
  const bodyLines = body ? body.split('\n').length : 0;
  if (bodyLines > BODY_MAX_LINES) fail(`SKILL.md body is ${bodyLines} lines (max ${BODY_MAX_LINES})`);
  return errors;
}

// The packaged skill: every file the release ZIP carries.
function validateSkillPackage(rootDir, relativeFiles, label = rootDir) {
  const errors = [];
  const fail = (message) => errors.push(`[PORTABILITY] ${label}: ${message}`);
  if (relativeFiles.length > SKILL_MAX_FILES) fail(`${relativeFiles.length} files (max ${SKILL_MAX_FILES})`);
  let total = 0;
  for (const relativeFile of relativeFiles) {
    const segments = relativeFile.split('/');
    if (segments.some((segment) => segment.startsWith('.') || FORBIDDEN_ENTRY_NAMES.has(segment))) {
      fail(`${relativeFile}: hidden entries, .DS_Store and __MACOSX are refused`);
    }
    let buffer;
    try {
      buffer = fs.readFileSync(path.join(rootDir, ...segments));
    } catch (error) {
      fail(`${relativeFile}: cannot read (${error.code || error.message})`);
      continue;
    }
    total += buffer.length;
    if (buffer.length > FILE_MAX_BYTES) fail(`${relativeFile} is ${buffer.length} bytes (max ${FILE_MAX_BYTES} a file)`);
    const text = decodeUtf8(buffer);
    if (text === null || text.includes('\u0000')) fail(`${relativeFile} must be UTF-8 text`);
  }
  if (total > SKILL_MAX_BYTES) fail(`skill is ${total} bytes (max ${SKILL_MAX_BYTES})`);
  return { errors, totalBytes: total, files: relativeFiles.length };
}

module.exports = {
  BODY_MAX_LINES,
  FILE_MAX_BYTES,
  NAME_MAX_CHARS,
  NAME_PATTERN,
  RESERVED_NAME_WORDS,
  SKILL_MAX_BYTES,
  SKILL_MAX_FILES,
  validateSkillFile,
  validateSkillPackage,
};
