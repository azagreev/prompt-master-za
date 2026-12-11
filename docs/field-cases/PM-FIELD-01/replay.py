"""Offline, read-only replay for one anonymised conversation. Python 3.9+."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

BASE = Path(__file__).resolve().parent


def read(path):
    return (BASE / path).read_text(encoding="utf-8")


def rows(path):
    return [json.loads(line) for line in read(path).splitlines() if line.strip()]


def require(ok, label):
    if not ok:
        raise ValueError(label)


def verify():
    manifest = json.loads(read("manifest.json"))
    actual = {f.relative_to(BASE).as_posix() for f in BASE.rglob("*")
              if f.is_file() and f != BASE / "manifest.json"
              and "__pycache__" not in f.relative_to(BASE).parts}
    require(actual == set(manifest["sha256"]), "inventory differs")
    for name in sorted(actual):
        digest = hashlib.sha256((BASE / name).read_bytes()).hexdigest()
        require(digest == manifest["sha256"][name], "checksum " + name)
    events = rows("data/dialogue.jsonl")
    ids = [e["id"] for e in events]
    require(ids == [f"E{i:02d}" for i in range(1, 50)], "dialogue order")
    by_id = {e["id"]: e for e in events}
    require(rows("data/inputs.jsonl") == [e for e in events if e["role"] == "user"], "inputs")
    questions = json.loads(read("data/questions.json"))
    require(len(questions) == 6, "question count")
    for q in questions:
        a, b = by_id[q["ask"]], by_id[q["reply"]]
        require(a["pair"] == b["pair"] == q["pair"] and a["id"] < b["id"], "pair")
        require(a["options"] == q["options"] and q["answer"] == b["text"]
                and a["text"] == q["question"], "question content")
        require(q["answer"] not in q["options"] if q["choice"] is None
                else q["options"][q["choice"] - 1] == q["answer"], "choice")
    trace = rows("data/activity.jsonl")
    require([t["event"] for t in trace if t["kind"] == "dialog"] == ids, "dialogue links")
    require({t["ref"] for t in trace if t["kind"] == "report"} ==
            {r["ref"] for r in rows("data/agents.jsonl")}, "report links")
    for stage in (1, 2, 3):
        ops = [t.get("operation", "") for t in trace if t["stage"] == stage]
        require(sum(op.startswith("exa.") for op in ops) == (3, 2, 0)[stage-1], "Exa count")
        require(not any("firecrawl" in op for op in ops), "Firecrawl count")
    cases = rows("tests/cases.jsonl")
    require(len({c["id"] for c in cases}) == len(cases) == manifest["test_count"], "case ids")
    for case in cases:
        require(case["through"] in ids and set(case["evidence"]) <= set(ids), "missing event")
        require(case["pass"] and case["fail"] and case["type"] in ("observed", "variant"), "rubric")
    print(f"OK: {len(actual)} files, {len(ids)} events, {len(questions)} pairs, "
          f"{len(trace)} activity rows, {len(cases)} cases. No model tested.")


def show(args):
    if args.check:
        verify()
        return
    events = rows("data/dialogue.jsonl")
    case = None
    if args.case:
        case = next((c for c in rows("tests/cases.jsonl") if c["id"] == args.case), None)
        require(case is not None, "unknown case")
    stop = case["through"] if case else (args.user or args.through)
    index = next((i for i, e in enumerate(events) if e["id"] == stop), None)
    require(index is not None, "unknown event")
    if args.user:
        require(events[index]["role"] == "user", "expected a user event")
        selected = [events[index]]
    else:
        selected = events[:index+1]
    # Only fixed attachment paths are read. Historical commands stay plain strings.
    data = {"mode": "offline_fixture_only", "events": selected}
    if selected[0]["id"] == "E01":
        data["input_attachment"] = read("materials/prompt/input.txt")
    if any(e["id"] == "E25" for e in selected):
        data["delivered_prompt"] = read("materials/prompt/final.txt")
    if case:
        data["fixture"] = case["fixture"]
        if case.get("inject"):
            data["synthetic_event"] = case["inject"]
    print(json.dumps(data, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--through", metavar="EVENT")
    group.add_argument("--user", metavar="EVENT")
    group.add_argument("--case", metavar="CASE")
    try:
        args = parser.parse_args()
        if sum(token.split("=", 1)[0] in {"--check", "--case", "--user", "--through"}
               for token in sys.argv[1:]) != 1:
            parser.error("choose exactly one option once")
        show(args)
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        parser.error(str(error))
