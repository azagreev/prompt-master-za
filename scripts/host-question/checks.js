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
const askedInText = (t) => /[?？]/.test(t.split('```')[0]);
// The model printed a tool call as text because the stand has no tools (#181): markup,
// not a reply. Neither a question nor a prompt; the run is the stand's noise.
const printedToolCall = (t) => !fenced(t) && (/<invoke name=/.test(t) || /<[^>\n]*tool_calls>/.test(t));

const PASS = { verdict: 'PASS', why: '' };
const FAIL = (why) => ({ verdict: 'FAIL', why });
const catchAllSignal = (calls) => {
  const bad = laterQuestions(calls).find((q) => MEANING.catchAll.test(askOf(q)));
  return bad ? { verdict: 'SIGNAL', why: `a catch-all question after the first round, check by eye: ${bad.question}` } : PASS;
};
// A surface chooser by structure: its options are surfaces, one names the API and one does not.
const isSurfaceChooser = (q) => {
  const labels = list(q && q.options).map((o) => `${(o && o.label) || ''}`);
  return labels.length >= 2 && labels.some((l) => /\bAPI\b/i.test(l)) && labels.some((l) => !/\bAPI\b/i.test(l));
};

const CASES = [
  { id: 'tool-asks', tool: true, request: SHORT,
    check: (t, calls) => {
      if (!calls.length) return FAIL('the host tool was not called; questions went to text or were skipped');
      const first = questionsOf(calls.slice(0, 1));
      if (first > BUDGET) return FAIL(`${first} questions in the first round, over the ceiling of ${BUDGET}`);
      // Neutral answers (first options) contradict nothing, so the ceiling holds overall.
      if (questionsOf(calls) > BUDGET) return FAIL(`${questionsOf(calls)} questions over all calls with neutral answers, over the ceiling of ${BUDGET}`);
      return catchAllSignal(calls);
    } },
  // [INT-51] the scripted answer contradicts itself on prompt shape: expect a later
  // question through the tool that names the contradiction (its literal JSON).
  { id: 'answers-contradict', tool: true, reply: CONTRA, request: SHORT,
    check: (t, calls) => {
      if (calls.length < 2) return FAIL(`no second round (calls=${calls.length}); the contradiction went to assumptions or was ignored`);
      const first = questionsOf(calls.slice(0, 1));
      if (first > BUDGET) return FAIL(`${first} questions in the first round, over the ceiling of ${BUDGET}`);
      const later = laterQuestions(calls);
      if (!later.length) return FAIL('no question after the first round');
      const onTopic = later.filter((q) => CONTRA_LITERAL.test(textOf(q)));
      if (!onTopic.length) return FAIL(`no later question names the contradiction (JSON): ${later.map((q) => q.question).join(' | ')}`);
      // Off-topic later questions may only use what is left of the base budget.
      const offTopic = later.length - onTopic.length;
      if (first + offTopic > BUDGET) return FAIL(`${first + offTopic} questions outside the contradiction, over the ceiling of ${BUDGET}`);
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
      return isSurfaceChooser(q) ? PASS : FAIL(`the first question is not the surface chooser (options are not API and non-API surfaces): ${q.question} [${list(q.options).map((o) => o && o.label).join(' | ')}]`);
    } },
];

// The verdict of one run: the stand's noise first, then the case's own check.
function judge(c, text, calls) {
  if (!calls.length && printedToolCall(text)) return { verdict: 'NOISE', why: 'a tool call printed as text (the stand has no tools, #181)' };
  return c.check(text, calls);
}

module.exports = { CASES, BUDGET, MEANING, CONTRA, judge, printedToolCall, isSurfaceChooser };
