"""Daily current affairs updater (free).

Runs every morning on GitHub Actions:
  1. Reads today's news headlines from public RSS feeds (PIB, The Hindu national + Kerala).
  2. Asks Google Gemini (free tier) to pick the PSC-relevant items and write a short
     Malayalam summary + one MCQ with explanation for each.
  3. Adds them to data/current-affairs.json (the app picks them up automatically).

Needs the GEMINI_API_KEY secret (free from https://aistudio.google.com/apikey).
Without the key it exits quietly and changes nothing. Standard library only.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CA_FILE = os.path.join(ROOT, "data", "current-affairs.json")
IST = timezone(timedelta(hours=5, minutes=30))
MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-latest")
MAX_ITEMS_KEPT = 500
FEEDS = [
    "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3",
    "https://www.thehindu.com/news/national/feeder/default.rss",
    "https://www.thehindu.com/news/national/kerala/feeder/default.rss",
    "https://www.thehindu.com/sci-tech/feeder/default.rss",
    "https://www.thehindu.com/sport/feeder/default.rss",
]
UA = {"User-Agent": "psc-study-app/1.0 (current-affairs bot)"}


def fetch(url, data=None, headers=None, timeout=40):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def clean(text):
    text = unescape(re.sub(r"<[^>]+>", " ", text or ""))
    return re.sub(r"\s+", " ", text).strip()


def headlines(since):
    out = []
    for url in FEEDS:
        try:
            root = ET.fromstring(fetch(url))
        except Exception as e:  # one broken feed must not stop the rest
            print("feed failed:", url, e, file=sys.stderr)
            continue
        for item in root.iter("item"):
            title = clean(item.findtext("title"))
            desc = clean(item.findtext("description"))[:300]
            pub = item.findtext("pubDate")
            try:
                when = parsedate_to_datetime(pub) if pub else None
            except Exception:
                when = None
            if when and when.tzinfo and when < since:
                continue
            if title:
                out.append(f"- {title}. {desc}")
    seen, uniq = set(), []
    for h in out:
        k = h[:80].lower()
        if k not in seen:
            seen.add(k)
            uniq.append(h)
    return uniq[:80]


PROMPT = """You prepare daily current affairs for a student preparing for Kerala PSC exams
(Plus Two and SSLC level: Police Constable, Excise Officer, Forest Officer, Fire Officer, LDC, LGS).

From the news headlines below, choose the {n} items most likely to be asked in Kerala PSC exams:
appointments to top posts, awards, sports results, government schemes, Kerala state news,
science/space/defence, important days, international events involving India, rankings and indices.
Skip crime, politics quarrels, opinions, stock markets and celebrity gossip.

Rules:
- Use ONLY facts present in the headlines. Never invent names, numbers or dates.
- Write everything in simple Malayalam (keep proper nouns readable; English words in Malayalam script are fine).
- For each item give: "cat" (one of: കേരളം, ദേശീയം, അന്താരാഷ്ട്രം, നിയമനം, പുരസ്കാരം, കായികം, ശാസ്ത്രം, പദ്ധതി, ദിനാചരണം),
  "title" (short headline), "summary" (2-3 sentences),
  "q" (one PSC-style MCQ question), "o" (exactly 4 options, all plausible), "a" (index 0-3 of correct option),
  "ex" (1-2 sentence explanation), "rel" (2-4 short related static-GK facts that are well-established and certainly true,
  e.g. the organisation's headquarters, founding year, previous holder). If unsure about a related fact, leave it out.
- Never put who currently holds a post (chief minister, president etc.) in "rel"; those go out of date.
- Write every name fully in Malayalam script; never mix English letters inside a Malayalam word.
Return a JSON array only.

Headlines:
{heads}
"""


API = "https://generativelanguage.googleapis.com/v1beta"


def flash_models(key):
    """Models this key can use, best guess first (Google retires model names over time)."""
    data = json.loads(fetch(f"{API}/models?pageSize=200", headers={"x-goog-api-key": key}))
    names = [m["name"].split("/", 1)[1] for m in data.get("models", [])
             if "generateContent" in m.get("supportedGenerationMethods", [])]
    flash = [n for n in names if "flash" in n and not any(x in n for x in ("image", "tts", "audio", "live", "thinking", "exp"))]

    def rank(n):
        ver = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)", n)[:1]] or [0]
        return (n.endswith("-latest"), "preview" not in n, "lite" not in n, ver[0])
    return sorted(flash, key=rank, reverse=True)


def ask_gemini(key, heads, n=7):
    body = json.dumps({
        "contents": [{"parts": [{"text": PROMPT.format(n=n, heads="\n".join(heads))}]}],
        "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"},
    }).encode()
    headers = {"Content-Type": "application/json", "x-goog-api-key": key}
    candidates = [MODEL]
    try:
        candidates += [m for m in flash_models(key) if m != MODEL]
    except Exception as e:
        print("could not list models:", e, file=sys.stderr)
    last = None
    for model in candidates[:6]:
        try:
            raw = fetch(f"{API}/models/{model}:generateContent", data=body, headers=headers, timeout=180)
            print("model used:", model)
            break
        except urllib.error.HTTPError as e:
            last = e
            print(f"model {model} failed: {e.code} {e.read()[:200]!r}", file=sys.stderr)
    else:
        raise SystemExit(f"no Gemini model worked: {last}")
    resp = json.loads(raw)
    text = resp["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text)


def valid(it):
    return (isinstance(it, dict) and it.get("title") and it.get("summary") and isinstance(it.get("o"), list)
            and len(it["o"]) == 4 and isinstance(it.get("a"), int) and 0 <= it["a"] <= 3 and it.get("q"))


def main():
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        print("GEMINI_API_KEY not set - skipping (no changes).")
        return
    now = datetime.now(IST)
    heads = headlines(now - timedelta(hours=36))
    print(f"{len(heads)} headlines collected")
    if len(heads) < 5:
        print("too few headlines - skipping")
        return
    items = ask_gemini(key, heads)
    with open(CA_FILE, encoding="utf-8") as f:
        db = json.load(f)
    existing = {i.get("title", "").strip() for i in db["items"]}
    today = now.strftime("%Y-%m-%d")
    added = 0
    for n, it in enumerate(items if isinstance(items, list) else []):
        if not valid(it) or it["title"].strip() in existing:
            continue
        db["items"].append({
            "id": f"ca-{today.replace('-', '')}-{n}", "date": today, "cat": it.get("cat", "ദേശീയം"),
            "title": it["title"].strip(), "summary": it["summary"].strip(),
            "q": it["q"].strip(), "o": [str(x) for x in it["o"]], "a": it["a"],
            "ex": it.get("ex", "").strip(), "rel": [str(x) for x in (it.get("rel") or [])][:4], "src": "ca-auto",
        })
        added += 1
    db["items"] = sorted(db["items"], key=lambda i: i.get("date", ""))[-MAX_ITEMS_KEPT:]
    db["updated"] = today
    with open(CA_FILE, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=1)
    print(f"added {added} items")


if __name__ == "__main__":
    main()
