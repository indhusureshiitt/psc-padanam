# PSC പഠനം — free Kerala PSC study app

Installable web app (PWA) for Kerala PSC Plus Two and 10th level exams. Works on iPhone (Safari → Share → Add to Home Screen) and on Windows (Chrome/Edge → Install). Everything is free and it works offline.

## What's inside
- **Swipe feed** (`js/feed.js`): one question per screen, like Reels. Wrong answers come back within minutes; right answers come back after 1, 3, 7, 16 and 35 days. Weak topics and topics with more marks show up more often. Fact cards and current affairs are mixed in.
- **Mock exams** (`js/mock.js`): real topic mix for each exam, adjustable timer (default 100 Q / 75 min), −⅓ for each wrong answer, question palette, auto-submit, mark list per subject, answer review with explanations.
- **Study notes**, **current affairs**, **saved questions**, **reminders** (calendar file that works on iPhone and Windows now; push notifications later).
- Data: `data/questions.json`, `data/notes.json`, `data/exams.json`, `data/current-affairs.json`.

## Question format
```json
{"id":"h1","s":"history","lv":["12"],"q":"…","o":["A","B","C","D"],"a":1,"ex":"explanation","rel":["related fact"],"src":"pyq:LDC 2019"}
```
`lv` is optional (both levels if left out). `src` starting with `pyq:` puts the question on the Previous Year Questions page, grouped by paper.

## Run on this PC
```
python -m http.server 8765
```
Then open http://localhost:8765

## Publish free on GitHub Pages
1. Create a public repository and push this folder.
2. Settings → Pages → Source: "Deploy from a branch" → `main` / root.
3. The app is at `https://<username>.github.io/<repo>/`.

## Daily current affairs (free)
1. Get a free Gemini API key: https://aistudio.google.com/apikey
2. Repository → Settings → Secrets and variables → Actions → New secret `GEMINI_API_KEY`.
3. `.github/workflows/current-affairs.yml` runs every day at 6 AM IST (or click "Run workflow").
