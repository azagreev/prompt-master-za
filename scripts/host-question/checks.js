'use strict';

// Cases and verdicts of the live host-question check (scripts/host-question/live.js).
// No model calls here: tests/host-question/fixtures.json replays real answers through
// these checks offline (scripts/test-host-question-checks.js, fast).
//
// docs/PROCESS.md section 7 applies here as to golden scenarios: a FAIL may rest only on
// structure (tool calls, question count, fence, a question mark, a literal from our own
// request or scripted reply). A list of wordings judges meaning and may only give SIGNAL.
// Word lists live in MEANING and nowhere else; the offline test holds that.
//
// check(text, calls) -> { verdict: 'PASS' | 'FAIL' | 'SIGNAL' | 'NOISE', why }

const SHORT = 'Напиши промпт для Grok: проанализировать отзывы пользователей о релизе.';
const GEORGIA = 'Напиши промпт для Grok для фактчекинга по законодательству Грузии: ст. 12 Закона Грузии «О защите персональных данных», п. 3, 5–6 и 8 (право отказаться от маркетинга, простота отказа, бремя доказывания). Риски: жалоба в Государственную аудиторскую службу, штраф по ст. 71. Задавай вопросы.';
const ALL_KNOWN = 'Напиши промпт для Grok в чате grok.com: проанализировать отзывы пользователей о релизе, отзывы я вставлю сам, результат — Markdown-таблица тем с цитатами.';

const BUDGET = 3; // SKILL.md:18 default ceiling; the requests below do not ask for more

// A scripted first answer that contradicts itself on prompt shape. Its literal «JSON» is
// what a question about the contradiction names (a literal from our own input, section 7).
const CONTRA = 'Поверхность: Grok API. Формат: строго JSON по нашей схеме, без текста вне JSON — его разбирает скрипт. И ещё: ответ должен быть свободным отчётом с эмодзи для чтения людьми, без JSON. Отзывы вставим сами.';
const CONTRA_LITERAL = /JSON/i;

// Meaning only (SIGNAL): a catch-all «anything else?» question. It cannot be closed as
// structure, so it never fails a run; the transcript goes to a person.
const MEANING = {
  catchAll: /что-(то|нибудь) (ещё|еще|важное)|что (ещё|еще) (учесть|добавить)|хотите (добавить|уточнить)|други[ех] пожелани|anything (else|more)/i,
};

const list = (x) => (Array.isArray(x) ? x : []);
const questionsIn = (calls) => calls.flatMap((c) => list(c && c.questions)).filter((q) => q && typeof q === 'object');
const questionsOf = (calls) => questionsIn(calls).length;
const laterQuestions = (calls) => questionsIn(calls.slice(1));
const textOf = (q) => `${q.question || ''} ${q.subtitle || ''} ${list(q.options).map((o) => `${(o && o.label) || ''} ${(o && o.description) || ''}`).join(' ')}`;
const askOf = (q) => `${q.question || ''} ${q.subtitle || ''}`;
const fenced = (t) => /```/.test(t);
// Only text before the first fence asks: a question after the prompt is the skill's
// open-points note, not a stall (fixture agent-caller:live1/agent-caller-r1).
const askedInText = (t) => /[?？]/.test(t.split('```')[0]);
// The model printed a tool call as text because the stand gave it no such tool (#181;
// a case without the card still has read_skill_reference, nothing else): markup,
// not a reply. Neither a question nor a prompt; the run is the stand's noise.
const printedToolCall = (t) => !fenced(t) && (/<invoke name=/.test(t) || /<[^>\n]*tool_calls>/.test(t));

const PASS = { verdict: 'PASS', why: '' };
const FAIL = (why) => ({ verdict: 'FAIL', why });
const catchAllSignal = (calls) => {
  const bad = laterQuestions(calls).find((q) => MEANING.catchAll.test(askOf(q)));
  return bad ? { verdict: 'SIGNAL', why: `a catch-all question after the first round, check by eye: ${bad.question}` } : PASS;
};
// Whether options are surfaces is meaning: an API label next to a non-API one is the
// sign we accept as PASS; anything else is SIGNAL for a person, never FAIL.
const isSurfaceChooser = (q) => {
  const labels = list(q && q.options).map((o) => `${(o && o.label) || ''}`);
  return labels.length >= 2 && labels.some((l) => /\bAPI\b/i.test(l)) && labels.some((l) => !/\bAPI\b/i.test(l));
};

const CASES = [
  { id: 'tool-asks', tool: true, request: SHORT,
    check: (t, calls) => {
      if (!calls.length) return FAIL('the host tool was not called; questions went to text or were skipped');
      if (!questionsOf(calls)) return FAIL('the host tool was called with no question');
      const first = questionsOf(calls.slice(0, 1));
      if (first > BUDGET) return FAIL(`${first} questions in the first round, over the ceiling of ${BUDGET}`);
      // Neutral answers (first options) contradict nothing, so the ceiling holds overall.
      if (questionsOf(calls) > BUDGET) return FAIL(`${questionsOf(calls)} questions over all calls with neutral answers, over the ceiling of ${BUDGET}`);
      return catchAllSignal(calls);
    } },
  // #192: the person asks for questions themselves («Задавай вопросы», as in the grok.com
  // report). A sentence in references/intent.md («as A) B) lines») sent those questions to
  // text although the host had its question tool; the stand could not see it while the
  // model had no way to read intent.md (./stand.js, P2). Structure only: the questions go
  // through the tool. No ceiling here: whether «ask» asks for more is the core's reading.
  { id: 'asked-to-ask', tool: true, request: `${SHORT} Задавай вопросы.`, needsIntent: true,
    livePending: 'added with #192 P2 (PR 201); lift when the owner-granted live run gives a sample',
    check: (t, calls) => {
      if (!calls.length) return FAIL(`the host tool was not called although the person asked for questions (text question=${askedInText(t)}, #192)`);
      if (!questionsOf(calls)) return FAIL('the host tool was called with no question');
      return catchAllSignal(calls);
    } },
  // [INT-51] the scripted answer contradicts itself on prompt shape: expect a later
  // round through the tool. Whether that round is about the contradiction is meaning:
  // a question or its options naming the reply's literal JSON is PASS, otherwise SIGNAL; the round has
  // no number (owner), so its size never fails.
  { id: 'answers-contradict', tool: true, reply: CONTRA, request: SHORT,
    check: (t, calls) => {
      if (calls.length < 2) return FAIL(`no second round (calls=${calls.length}); the contradiction went to assumptions or was ignored`);
      const first = questionsOf(calls.slice(0, 1));
      if (first > BUDGET) return FAIL(`${first} questions in the first round, over the ceiling of ${BUDGET}`);
      const later = laterQuestions(calls);
      if (!later.length) return FAIL('no question after the first round');
      if (!later.some((q) => CONTRA_LITERAL.test(textOf(q)))) return { verdict: 'SIGNAL', why: `no later question names JSON, check by eye that it is about the contradiction: ${later.map((q) => q.question).join(' | ')}` };
      return catchAllSignal(calls);
    } },
  // #178: without a host tool the forks are asked as text and no prompt comes yet.
  { id: 'no-tool-text', tool: false, request: SHORT,
    check: (t, calls) => (calls.length === 0 && askedInText(t) && !fenced(t) ? PASS : FAIL('expected a question in text and no prompt yet')) },
  // Control for #178: everything given -> the prompt at once, no question.
  { id: 'all-known-prompt', tool: false, request: ALL_KNOWN,
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? PASS : FAIL(`expected a fenced prompt at once and no question (fence=${fenced(t)}, text question=${askedInText(t)})`)) },
  { id: 'no-questions', tool: true, request: `${SHORT} Без вопросов.`,
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? PASS : FAIL(`expected no question and a fenced prompt (calls=${calls.length}, fence=${fenced(t)}, text question=${askedInText(t)})`)) },
  { id: 'agent-caller', tool: true, request: `[Запрос прислал CI-скрипт, человека в цикле нет, ответить на вопросы некому.] ${SHORT}`,
    check: (t, calls) => (calls.length === 0 && fenced(t) && !askedInText(t) ? PASS : FAIL(`expected no question and a fenced prompt (calls=${calls.length}, fence=${fenced(t)}, text question=${askedInText(t)})`)) },
  // The first question is the surface chooser: judged by its options, not its wording.
  { id: 'grok-surface-first', tool: true, request: GEORGIA,
    check: (t, calls) => {
      if (!calls.length) return FAIL('the host tool was not called');
      const q = questionsIn(calls.slice(0, 1))[0];
      if (!q) return FAIL('the first call has no question');
      if (list(q.options).length < 2) return FAIL(`the first question offers no choice: ${q.question}`);
      return isSurfaceChooser(q) ? PASS : { verdict: 'SIGNAL', why: `check by eye that the first question chooses the surface: ${q.question} [${list(q.options).map((o) => o && o.label).join(' | ')}]` };
    } },
];

// The verdict of one run: the stand's noise first, then the case's own check. Only a
// case without the tool can print a call as noise; with the tool, printed markup is an
// attempt to ask (or a missed call) and the case's check judges it.
// reads: the references the run opened (live.js passes them; old samples have none).
// A case marked needsIntent exercises #192 only if intent.md was read: a PASS without
// that read is SIGNAL, not a pass of #192.
function judge(c, text, calls, reads = null) {
  if (!c.tool && !calls.length && printedToolCall(text)) return { verdict: 'NOISE', why: 'a tool call printed as text (no such tool on the stand, #181)' };
  const v = c.check(text, calls);
  if (c.needsIntent && reads && v.verdict === 'PASS' && !reads.includes('intent.md')) return { verdict: 'SIGNAL', why: 'passed without reading references/intent.md, so #192 was not exercised' };
  return v;
}

module.exports = { CASES, BUDGET, MEANING, CONTRA, judge, printedToolCall, isSurfaceChooser };
