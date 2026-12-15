# PSC പഠനം — free Kerala PSC study app

Installable web app (PWA) for Kerala PSC Plus Two and 10th level exams. Works on iPhone (Safari → Share → Add to Home Screen) and on Windows (Chrome/Edge → Install). Everything is free and it works offline.

## What's inside
- **Swipe feed** (`js/feed.js`): one question per screen, like Reels. Wrong answers come back within minutes; right answers come back after 1, 3, 7, 16 and 35 days. Weak topics and topics with more marks show up more often. Fact cards and current affairs are mixed in.
- **Mock exams** (`js/mock.js`): real topic mix for each exam, adjustable timer (default 100 Q / 75 min), −⅓ for each wrong answer, question palette, auto-submit, mark list per subject, answer review with explanations.
- **Study notes**, **current affairs**, **saved questions**, **reminders** (calendar file that works on iPhone and Windows; real phone push notifications once Firebase is set up).
- **Google login + sync** (`js/sync.js`): progress syncs between iPhone and laptop through a free Firebase project. Switched off until `js/firebase-config.js` is filled in — see **[docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md)**.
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

## Google login, sync and phone reminders (free)
Step-by-step: [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md). In short: create a Firebase project (Spark plan), paste its config into `js/firebase-config.js`, enable Google sign-in, add `indhusureshiitt.github.io` as an authorized domain, create Firestore and paste `firestore.rules`. For push reminders add the GitHub secrets `FIREBASE_SERVICE_ACCOUNT` and `VAPID_PRIVATE_KEY` (from `python tools/make_vapid_keys.py`, whose public key goes into `js/firebase-config.js`); `.github/workflows/reminders.yml` then runs `tools/send_reminders.py` every 15 minutes.
