"""Bundle the whole app (code, styles, questions, notes, current affairs) into ONE html file.

The result, PSC-Padanam.html, opens by double-clicking in Chrome/Edge — no server,
no install, no internet needed. Progress is saved in the browser.
Run again after changing any file:  python tools/build_single.py
"""
import base64
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "PSC-Padanam.html")
ORDER = ["util", "store", "firebase-config", "sync", "data", "feed", "mock", "views", "app"]  # dependency order


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return f.read()


def strip_module(src):
    src = re.sub(r"^import\s[\s\S]*?from\s+'[^']+';\s*$", "", src, flags=re.M)
    src = re.sub(r"^export\s+(?=(async\s+)?function|const|let)", "", src, flags=re.M)
    return src


def main():
    data = {
        "exams": json.loads(read("data", "exams.json")),
        "questions": json.loads(read("data", "questions.json")),
        "notes": json.loads(read("data", "notes.json")),
        "ca": json.loads(read("data", "current-affairs.json")),
    }
    idx = json.loads(read("data", "bank", "index.json"))
    analysis = []
    for f in idx.get("analysis", []):
        fp = os.path.join(ROOT, "data", "bank", f)
        if os.path.exists(fp):
            lv = "10" if f.endswith("-10.json") else "12"
            analysis += [{**p, "level": lv} for p in json.loads(read("data", "bank", f)).get("papers", [])]
    data["bank"] = {"papers": idx.get("papers", []), "analysis": analysis,
                    "questions": [q for f in idx["files"] if os.path.exists(os.path.join(ROOT, "data", "bank", f))
                                  for q in json.loads(read("data", "bank", f))]}
    code = "\n".join(f"// ---- {m}.js ----\n" + strip_module(read("js", f"{m}.js")) for m in ORDER)
    leftover = re.findall(r"^(import|export)\b.*$", code, flags=re.M)
    if leftover:
        raise SystemExit(f"could not bundle, leftover lines: {leftover[:3]}")
    data_js = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    with open(os.path.join(ROOT, "icons", "icon-192.png"), "rb") as f:
        icon = "data:image/png;base64," + base64.b64encode(f.read()).decode()

    html = read("index.html")
    html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', "")
    html = re.sub(r'<link rel="(apple-touch-icon|icon)" href="[^"]+">', lambda m: f'<link rel="{m.group(1)}" href="{icon}">', html)
    html = html.replace('<link rel="stylesheet" href="css/styles.css">', "<style>\n" + read("css", "styles.css") + "\n</style>")
    html = html.replace('<script type="module" src="js/app.js"></script>',
                        f"<script>window.__PSC_DATA__ = {data_js};</script>\n<script>\n(() => {{\n{code}\n}})();\n</script>")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"wrote {OUT} ({os.path.getsize(OUT) // 1024} KB, {len(data['questions']) + len(data['bank']['questions'])} questions)")


if __name__ == "__main__":
    main()
