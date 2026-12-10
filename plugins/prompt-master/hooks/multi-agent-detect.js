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

// A negative clause supplies neither an authoring request nor a team target.
// Keep an earlier team request across unrelated constraints ("don't publish"),
// but withdraw the hint on an explicit team ban. A later request can start anew.
const clauseBreak = /[,–—\r\n]+|\b(?:but|instead(?!\s+of\b)|however|then|and(?=\s+(?:write|create|draft)\b))\b|(?<!\p{L})(?:а|но|затем|вместо этого|и(?=\s+(?:напиши|создай|составь)(?!\p{L})))(?!\p{L})/u;
// A quantity («no more than 3», «не более трёх») limits the team, it does not ban it.
const negation = /(?<![\p{L}\d_])(?:not(?!\s+(?:only|more|fewer|less)\b)|no(?!\s+(?:more|fewer|less)\b)|never|without|instead of|avoid|don['’]t|doesn['’]t|не(?!\s+(?:только|более|больше|менее|меньше)(?!\p{L}))|вместо|без|никаких|нельзя|запрещено)(?![\p{L}\d_])/u;
// A negation withdraws the team only when it governs the team itself: the negated words before the
// team token are a prompt request («do not write a prompt for subagents») or only use verbs and
// determiners («do not use subagents», «без субагентов», «instead of a team of agents»). A negation
// of another action («does not let subagents edit files», «don't forget the subagents») keeps it.
const negatedPrompt = /(?:^|[^\p{L}])(?:prompts?|промп?т\p{L}*)(?!\p{L})/u;
const governedTeam = /^\s*(?:(?:use|using|call|calling|spawn|spawning|involve|involving|include|including|add|adding|need|want|delegate|delegating|to|any|the|a|an|more|other|extra|использ\p{L}*|привлек\p{L}*|привлеч\p{L}*|вызыва\p{L}*|вызов\p{L}*|запуска\p{L}*|запуст\p{L}*|нуж\p{L}*|надо|делегир\p{L}*|подключ\p{L}*|хочу|добав\p{L}*|этих|никаких)\s+)*$/u;
// «I don't want subagents to edit files» bans an action of the team, not the team.
const teamAction = /^[\p{L}-]*\s+(?:to\s+\p{L}|(?:edit|touch|write|change|modify|push|run|commit|delete|access)\b|(?:прав|трога|меня|редактир|пуш|пиш|писа|удаля|коммит)\p{L}*)/u;
// Class B can match a stem (e.g. "subagent" in "subagents"). Skip the
// remaining letters before inspecting a prohibition that follows its subject.
const bannedAfterTarget = /^[\p{L}-]*\s+(?:(?:is|are)\s+(?:not\s+(?:allowed|permitted|needed)|forbidden|prohibited|banned|disabled)|(?:must|should|may|shall)\s+not\s+be\s+(?:used|called|spawned|involved)|(?:запрещ[её]н[а-яё]*|нельзя|не\s+(?:использ[а-яё]*|нуж[а-яё]*|привлек[а-яё]*|вызыва[а-яё]*|запуска[а-яё]*))(?!\p{L}))(?:\s+(?:at all|here|in (?:it|this \p{L}+)|for (?:it|this \p{L}+)|вообще|здесь|совсем))?\s*$/u;
// The next sentence goes on about the same prompt («It should…», «В нём…»), not a new task.
const targetContinuation = /^\s*(?:use\b|it\b|its\b|this prompt\b|the prompt\b|in it\b|for\b|with\b|используй(?!\p{L})|для(?!\p{L})|(?:он|оно|пусть|там)(?!\p{L})|в\s+н[её]м(?!\p{L}))/u;
// A full stop inside «v2.1» or «e.g.» does not end a sentence.
const sentenceEnd = /(?:[!?;]+|\.+(?=\s|$))/;
const abbreviation = /\b(?:e\.g|i\.e|etc|vs|cf)\./g;

function shouldFire(prompt) {
  const text = String(prompt || '').toLowerCase();
  let advisory = false;
  let previousAuthoring = false;
  for (const sentence of text.replace(abbreviation, (m) => m.replace(/\./g, ' ')).split(sentenceEnd)) {
    // "Write a prompt. Use subagents in it." can specify the target later.
    // An independent task for a team must supply its own authoring request.
    let authoring = previousAuthoring && targetContinuation.test(sentence);
    let team = false;
    let pendingNegation = false;
    for (const clause of sentence.split(clauseBreak)) {
      const denied = negation.exec(clause);
      const denialStart = pendingNegation ? 0 : (denied?.index ?? clause.length);
      const affirmed = clause.slice(0, denialStart);
      if (A.some((r) => r.test(affirmed))) authoring = true;
      if (B.some((r) => r.test(affirmed))) team = true;
      if (authoring && team) advisory = true;

      const teamBan = B.some((r) => {
        const target = r.exec(clause);
        return target && bannedAfterTarget.test(clause.slice(target.index + target[0].length));
      });
      const negated = pendingNegation ? clause : (denied ? clause.slice(denied.index + denied[0].length) : '');
      const teamDenied = B.some((r) => {
        const target = r.exec(negated);
        if (!target) return false;
        const before = negated.slice(0, target.index);
        if (negatedPrompt.test(before)) return true;
        return governedTeam.test(before) && !teamAction.test(negated.slice(target.index + target[0].length));
      });
      if (teamBan || teamDenied) {
        advisory = false;
        authoring = false;
        team = false;
      }
      // A bare "do not," or "не" on its own line still governs the action
      // after an intervening aside. A complete negative request ends here.
      if (denied) pendingNegation = !clause.slice(denied.index + denied[0].length).trim();
      else if (A.some((r) => r.test(clause)) || B.some((r) => r.test(clause))) pendingNegation = false;
    }
    previousAuthoring = authoring;
  }
  return advisory;
}

function buildOutput() {
  // Shrunk from a ~1,264-char inline duplicate of skill guidance to a short
  // pointer. The full guidance (topology table, worker-packet contract,
  // trust-boundary rules, vendor-managed-swarm carve-out) lives once, in
  // templates.md's "Agentic Prompt Fragments" section — this note's job is
  // only to route the skill there via the pm-load.js loader, not restate it.
  const note =
    'prompt-master: multi-agent prompt - load "Agentic Prompt Fragments" ' +
    '(node references/scripts/pm-load.js section references/templates.md ' +
    '"Agentic Prompt Fragments"); ignore if unused.';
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
