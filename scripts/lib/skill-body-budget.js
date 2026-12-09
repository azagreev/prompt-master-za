'use strict';

const fs = require('fs');

// Second reason for this number: Antigravity truncates a preloaded skill body
// at 24,000 bytes (antigravity.google/docs/skills, research 2026-12-09).
const SKILL_BODY_BUDGET_BYTES = 24000;

// Match the release lint's byte budget, excluding the YAML frontmatter.
// Count UTF-8 bytes, retaining the file's line endings; a BOM is not body text.
function measureSkillBodyBytes(source) {
  const text = source.replace(/^\uFEFF/, '');
  let bodyStart = 0;
  let dashes = 0;
  let consumed = 0;
  for (const row of text.split('\n')) {
    consumed += Buffer.byteLength(row, 'utf8') + 1;
    if (row.trim() === '---' && ++dashes === 2) {
      bodyStart = Math.min(consumed, Buffer.byteLength(text, 'utf8'));
      break;
    }
  }
  return Buffer.byteLength(text, 'utf8') - bodyStart;
}

function validateSkillBodyBudget(skillFile) {
  const errors = [];
  let bodyBytes = null;
  try {
    bodyBytes = measureSkillBodyBytes(fs.readFileSync(skillFile, 'utf8'));
    if (bodyBytes > SKILL_BODY_BUDGET_BYTES) {
      errors.push(`[SKILL_BODY_BUDGET] ${skillFile}: SKILL.md body is ${bodyBytes} bytes (budget: ${SKILL_BODY_BUDGET_BYTES}) - move conditional material into references/`);
    }
  } catch (error) {
    errors.push(`[SKILL_BODY_BUDGET] ${skillFile}: ${error.message}`);
  }
  return { ok: errors.length === 0, errors, bodyBytes, budgetBytes: SKILL_BODY_BUDGET_BYTES, skillFile };
}

module.exports = { SKILL_BODY_BUDGET_BYTES, measureSkillBodyBytes, validateSkillBodyBudget };
