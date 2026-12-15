"""Check question files before they go into the app.

Usage:  python tools/validate_bank.py data/bank/b-science.json [more files...]
        python tools/validate_bank.py --all
Exits with code 1 and lists problems if anything is wrong.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUBJECTS = set(json.load(open(os.path.join(ROOT, "data", "exams.json"), encoding="utf-8"))["subjects"])
MALAYALAM = re.compile(r"[ഀ-ൿ]")


def check(path, seen):
    probs = []
    try:
        items = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        return [f"{path}: not valid JSON: {e}"]
    if not isinstance(items, list):
        return [f"{path}: must be a JSON array"]
    for n, q in enumerate(items):
        where = f"{os.path.basename(path)}[{n}] id={q.get('id') if isinstance(q, dict) else '?'}"
        if not isinstance(q, dict):
            probs.append(f"{where}: not an object"); continue
        for k in ("id", "s", "q", "o", "a", "ex"):
            if k not in q:
                probs.append(f"{where}: missing '{k}'")
        if q.get("id") in seen:
            probs.append(f"{where}: duplicate id (also in {seen[q['id']]})")
        seen[q.get("id")] = os.path.basename(path)
        if q.get("s") not in SUBJECTS:
            probs.append(f"{where}: unknown subject '{q.get('s')}' (use one of {sorted(SUBJECTS)})")
        o = q.get("o")
        if not (isinstance(o, list) and len(o) == 4 and all(isinstance(x, str) and x.strip() for x in o)):
            probs.append(f"{where}: 'o' must be 4 non-empty strings")
        elif len(set(x.strip() for x in o)) != 4:
            probs.append(f"{where}: options are not all different")
        if not (isinstance(q.get("a"), int) and 0 <= q["a"] <= 3):
            probs.append(f"{where}: 'a' must be 0-3")
        if "lv" in q and not (isinstance(q["lv"], list) and set(q["lv"]) <= {"10", "12"} and q["lv"]):
            probs.append(f"{where}: 'lv' must be a list of '10'/'12'")
        if "rel" in q and not (isinstance(q["rel"], list) and all(isinstance(x, str) for x in q["rel"])):
            probs.append(f"{where}: 'rel' must be a list of strings")
        if q.get("s") != "english" and not MALAYALAM.search(str(q.get("q", "")) + str(q.get("ex", ""))):
            probs.append(f"{where}: question/explanation should be in Malayalam")
        src = q.get("src", "")
        if src and src.startswith("pyq:") and len(src) < 8:
            probs.append(f"{where}: pyq src should name the exam and year, e.g. 'pyq:Civil Police Officer 2023 (031/2023)'")
    return probs


def main():
    files = sys.argv[1:]
    if not files or files == ["--all"]:
        files = [os.path.join(ROOT, "data", "questions.json")] + sorted(glob.glob(os.path.join(ROOT, "data", "bank", "*.json")))
        files = [f for f in files if not f.endswith(("index.json",)) and "analysis" not in f]
    seen, probs, total = {}, [], 0
    for f in files:
        probs += check(f, seen)
        try:
            total += len(json.load(open(f, encoding="utf-8")))
        except Exception:
            pass
    if probs:
        print("\n".join(probs[:200]))
        print(f"\n{len(probs)} problem(s)")
        sys.exit(1)
    print(f"OK: {total} questions in {len(files)} file(s)")


if __name__ == "__main__":
    main()
