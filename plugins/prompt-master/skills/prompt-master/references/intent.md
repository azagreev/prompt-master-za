# Intent

Load this file before an `Assumed goal:` line, and when the request names a method or step without its purpose. It holds the detail of the goal rule; SKILL.md keeps the order of slots and the question budget, and wins on any conflict.

## Goal

The goal is the outcome the task serves; the task is a step toward it. State the goal as "X so that Y" before any instruction; the task, constraints, and format follow it.

A goal counts as stated when the request gives a purpose ("so that", "чтобы"), a result, or a recipient. A result is a new artifact the user wants to exist together with what it does ("a landing page that collects sign-ups"); a step is an operation on something that already exists ("parse", "refactor", "translate", "sort", "analyse") with no reason given, even when the object is named.

- "Build a landing page that collects sign-ups for the beta" names a result: no line.
- "Translate the README so our Polish users can install it" names a purpose: no line.
- "How do I parse the price table on this supplier page with regex" names a step on an existing page: under `no questions` write `Assumed goal:` with the outcome (for example, supplier prices as rows ready for comparison); the XY rule below applies too.
- "Find the bug in this SQL query and fix it" names a step on an existing query, even though the fix is the whole request: under `no questions` write `Assumed goal:` with what the query is for (for example, the report counts every customer, including those without orders).
- "Compare three CRMs for a small studio" names a recipient: no line.

With questions allowed, a missing goal is a fork like any other: ask it when the answer would change the prompt, otherwise write the prompt for the dominant reading. The `Assumed goal:` line is written only under `no questions`.

The value of an `Assumed goal:` line is an outcome, never the step restated: it does not begin with the requested verb ("refactor", "translate", "разбери", "отсортируй") and names what the step is for.

When the user's method does not lead to the goal (the XY case), keep the user's method and tell the executor to name the mismatch and the alternative; put one risk line outside the fence. The user's explicit choice of method outranks the output contract (SKILL.md, precedence), so the prompt never swaps the method silently.

No scaffolds: no world-class or genius persona, no step-by-step instruction, no prohibition the request does not need.

## Assumption line

The `Assumed goal:` line stands outside the fence, directly above or below it, never inside the prompt the user pastes. One line: the label stays in English exactly as written, the value is in the user's language. An assumption already carried by an existing setup line (`Assumed settings:`) keeps its place.
