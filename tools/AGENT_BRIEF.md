# Brief for content agents — PSC പഠനം question bank

The app is a free Malayalam study website for a student preparing for **Kerala PSC** exams
(Plus Two level: Civil Police Officer, Civil Excise Officer, Beat Forest Officer, Fire & Rescue Officer;
10th/SSLC level: LDC, LGS, Village Field Assistant, Office Attendant). Live at
https://indhusureshiitt.github.io/psc-padanam/ — project folder `C:\deepu_psc`.

## Your output
Write ONLY the file(s) named in your task, inside `C:\deepu_psc\data\bank\`. Do not edit any other
project file (other agents are working in parallel). Do not run git. Scratch files go in your own
folder under the scratchpad, never in the project.

Each output file is a JSON **array** of question objects:

```json
{
  "id": "bh-0001",
  "s": "history",
  "lv": ["10", "12"],
  "q": "ഇന്ത്യൻ നാഷണൽ കോൺഗ്രസ് രൂപീകരിച്ച വർഷം?",
  "o": ["1857", "1885", "1905", "1920"],
  "a": 1,
  "ex": "1885 ഡിസംബർ 28-ന് ബോംബെയിൽ… (1-3 sentences: WHY this is the answer)",
  "rel": ["ആദ്യ പ്രസിഡന്റ്: ഡബ്ല്യു.സി. ബാനർജി", "… 2-4 short related facts worth studying with this question"],
  "src": "pyq:സിവിൽ പോലീസ് ഓഫീസർ 2023 (031/2023)"
}
```

- `s` (subject) must be one of: history, renaissance, geography, economics, constitution, civics, arts,
  computer, current, biology, physics, chemistry, maths, mental, english, malayalam.
  (renaissance = Kerala renaissance/social reform; civics = governance, Kerala administration, important Acts, rights bodies;
  arts = arts, literature, culture, sports; mental = reasoning/mental ability.)
- `lv`: ["10"] SSLC-level only, ["12"] Plus-Two only, or both. Omit = both.
- `o`: exactly 4 different options. `a`: index 0–3 of the correct one. Spread correct answers across A/B/C/D.
- Malayalam for question, options, explanation and related facts. Exception: subject `english` stays in English
  (explanation may be in Malayalam). Maths may use digits/symbols.
- `src`: only for real previous-year questions (`pyq:` + exam name in Malayalam + year + question code).
  Never mark your own questions as pyq. Omit `src` for model questions.
- IDs: use the prefix given in your task, numbered, unique.

## Accuracy rules (most important)
- This is for a real exam. A wrong answer key is worse than a missing question.
- Use only well-established facts as tested by Kerala PSC. If two sources disagree, or you are not sure, either
  check it with a web search or leave the question out.
- No time-sensitive "current holder" facts (current CM, governor, chief justice, etc.) — those live in current affairs.
- Explanation must justify the answer; related facts must be true and relevant.
- Read `C:\deepu_psc\data\questions.json` first and do not repeat those exact questions.
- Match the Kerala PSC style: short, direct questions; typical PSC topics (Kerala-specific facts get high weight).

## Before you finish
1. Run: `python -I -X utf8 C:\deepu_psc\tools\validate_bank.py <your file(s)>` — fix everything until it prints OK.
2. Report: number of questions per subject, anything you skipped and why, and any facts you were unsure about.
