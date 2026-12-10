#!/usr/bin/env node
// prompt-master — UserPromptSubmit hook (Layer 2: auto-nudge).
//
// HIGH-PRECISION detector. Fires only when BOTH hold:
//   A — the user wants to author/modify a prompt, AND
//   B — the target is a multi-agent runtime (orchestrator / fan-out / sub-agents).
// Otherwise it stays silent (empty stdout). Always exits 0 — never blocks a prompt.
//
// The injected note is self-aware: a no-op when prompt-master isn't in use.
// Cross-platform: Node only (bundled with Claude Code), no external deps.
// Layer 1 (the in-skill trigger in SKILL.md/templates.md) carries the recall;
// this hook is a precision-first convenience and is safe to remove.

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
    process.stdin.resume();
  });
}

// Class A — explicit intent to author/modify a prompt (EN + RU). Match the
// prompt as the verb's object, or a concise request that starts with "prompt";
// bare mentions such as "prompt engineering" remain silent.
//
// Two targeted refinements (fixture-driven, kept minimal):
//   - "prompts?\b(?!\s*templates?\b)" on the two EN object patterns: when
//     "prompt" is immediately followed by "template(s)" it is modifying the
//     object, not naming it — the user is fixing/editing a template *file*
//     (prose about prompts), not asking one to be authored. e.g. "fix the
//     multi-agent prompt template in templates.md" must stay silent even
//     though it carries a strong Class B (multi-agent) signal.
//   - the two EN object patterns also accept "developer message(s)" and
//     "system message(s)" as the object: Template P (v1.50.0) is a developer
//     message, so "write a developer message for a root agent that spawns
//     subagents" must fire. A bare "message" stays silent.
//   - the anchored "prompt for/to/with/about" pattern now tolerates a leading
//     subject pronoun (I/we/you), since real requests are rarely bare
//     imperatives — "I need a prompt to coordinate 5 agents" must fire.
const A = [
  /\b(?:write|create|craft|generate|draft|make|build|design|compose|author)\s+(?:(?:me|us)\s+)?(?:(?:a|an|the|this|my|our)\s+)?(?:(?:system|user|developer|agentic|multi-agent|orchestrator|coordinator|worker)\s+)*(?:prompts?|(?:developer|system)\s+messages?)\b(?!\s*templates?\b)/,
  /\b(?:improve|fix|rewrite|revise|edit|optimi[sz]e|adapt|convert|refine|shorten|simplify|expand)\s+(?:(?:a|an|the|this|my|our)\s+)?(?:(?:system|user|developer|agentic|multi-agent|orchestrator|coordinator|worker)\s+)*(?:prompts?|(?:developer|system)\s+messages?)\b(?!\s*templates?\b)/,
  /\bturn\b[\s\S]{0,80}\binto\s+(?:an?\s+)?(?:(?:system|agentic|multi-agent)\s+)?prompt\b/,
  /^\s*(?:(?:i|we|you)\s+)?(?:(?:please|need|want)\s+)?(?:an?\s+)?(?:(?:system|agentic|multi-agent|orchestrator|coordinator|worker)\s+)*prompt\s+(?:for|to|with|about)\b/,
  /(?:^|[^а-яё])(?:напиши|написать|создай|создать|сгенерируй|сгенерировать|сделай|сделать|составь|составить|разработай|разработать)\s+(?:(?:мне|нам)\s+)?(?:(?:этот|мой|наш|новый|системный|агентный|мультиагентный)\s+)*промп?т(?:а|у|ом|е|ы|ов)?(?=$|[^а-яё])/,
  /(?:^|[^а-яё])(?:улучши|улучшить|исправь|исправить|перепиши|переписать|отредактируй|отредактировать|адаптируй|адаптировать|оптимизируй|оптимизировать|доработай|доработать|сократи|сократить|упрости|упростить|расширь|расширить|переделай|переделать)\s+(?:(?:этот|мой|наш|данный|системный|агентный|мультиагентный)\s+)*промп?т(?:а|у|ом|е|ы|ов)?(?=$|[^а-яё])/,
  /^\s*(?:(?:нужен|хочу)\s+)?(?:(?:системный|агентный|мультиагентный)\s+)?промп?т\s+(?:для|про|с|чтобы|котор)/,
];

// Class B — multi-agent signal. STRONG tokens only; bare "agent"/"агент" is
// excluded on purpose (user agent, support agent, …). RU matched by root
// (JS \b is not Cyrillic-aware), so the "рой/команда" branch anchors on a
// preceding non-Cyrillic char instead — otherwise "рой" matches inside
// imperative verbs (настрой/построй/устрой агента = false positive) — and
// covers the case forms команда/команды/команду/команде/командой/команд.
const B = [
  /multi-?agent|мультиагент/,
  /orchestrat|оркестрат|оркестрир/,
  /sub-?agent|с[ау]багент|подагент/,
  /fan-?out/,
  /\b(?:claude\s+)?managed\s+agents?\b/,
  /\bcoordinator[-\s]+workers?\b/,
  /\bworker\s+packets?\b/,
  /\bparallel\s+(?:agents?|workers?)\b/,
  /\b(?:multiple|several)\s+(?:agents?|workers?)\b/,
  /\bcoordinat(?:e|es|ing|ion|or)[\s\S]{0,40}\b(?:agents?|workers?)\b/,
  /\bplan[-\s]+big[-\s]+execute[-\s]+small\b/,
  /agent\s+(team|swarm)/,
  /(team|swarm|fleet)\s+of\s+agents?/,
  /(?:^|[^а-яё])(?:несколько|групп\S*)\s+(?:агент|воркер)/,
  /(?:^|[^а-яё])координ(?:атор|ир\S*)[\s\S]{0,40}(?:агент|воркер)/,
  /(?:^|[^а-яё])(?:ро(?:й|я|ю|ем|е)|команд(?:[аыуое]й?|ами|ах)?)\s+\S*агент/,
];

async function main() {
  let prompt = '';
  try {
    const raw = (await readStdin()) || process.env.PROMPT_MASTER_HOOK_INPUT || '{}';
    const data = JSON.parse(raw);
    if (data && typeof data.prompt === 'string') prompt = data.prompt;
  } catch (_) {
    prompt = '';
  }

  const fire = shouldFire(prompt);

  if (fire) {
    process.stdout.write(JSON.stringify(buildOutput()));
  }
}

function shouldFire(prompt) {
  const p = String(prompt || '').toLowerCase();
  return A.some((r) => r.test(p)) && B.some((r) => r.test(p));
}

function buildOutput() {
  // Shrunk from a ~1,264-char inline duplicate of skill guidance to a short
  // pointer. The full guidance (topology table, worker-packet contract,
  // trust-boundary rules, vendor-managed-swarm carve-out) lives once, in
  // templates.md's "Agentic Prompt Fragments" section — this note's job is
  // only to route the skill there via the pm-load.js loader, not restate it.
  // The hook does not parse negation (C02, PR 161): a regex scope of «not» in
  // free text traded misses for false hints on every fix. The note says that
  // the user's ban wins, and the model, which reads the request, applies it.
  const note =
    'prompt-master: multi-agent prompt - load "Agentic Prompt Fragments" ' +
    '(node references/scripts/pm-load.js section references/templates.md ' +
    '"Agentic Prompt Fragments"); a user ban on subagents wins; ignore if unused.';
  return {
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: note,
    },
  };
}

module.exports = { shouldFire, buildOutput };

if (require.main === module) {
  main().catch(() => {
    process.exitCode = 0;
  });
}
