# Turn on Google login, sync and phone reminders (free)

Until you do these steps the app works exactly as before: progress stays on each device, and the
"Account & backup" card says login is not set up yet. Everything below is **free**: Firebase "Spark"
plan (no credit card), GitHub Actions on a public repository, and Web Push. Do not upgrade to the
paid "Blaze" plan — it is not needed.

Takes about 20 minutes. You need a Google account and access to the GitHub repository
`indhusureshiitt/psc-padanam`.

## Part A — Google login and sync between devices

1. **Create a Firebase project.** Open https://console.firebase.google.com → **Create a project**
   (or "Add project"). Give it a name, for example `psc-padanam`. Google Analytics: you can turn it
   **off**. When it is ready you are on the free **Spark** plan (shown at the bottom left).
2. **Add a Web app.** On the project's home page click the **`</>`** (Web) icon. App nickname:
   `PSC Padanam`. Do **not** tick "Firebase Hosting". Click **Register app**.
3. **Copy the config into the app.** Firebase now shows a block that starts with
   `const firebaseConfig = {`. Open `js/firebase-config.js` in this folder and replace
   `export const firebaseConfig = null;` with the object, like this:
   ```js
   export const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "psc-padanam.firebaseapp.com",
     projectId: "psc-padanam",
     storageBucket: "psc-padanam.firebasestorage.app",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abcdef"
   };
   ```
   (You can find it again later under ⚙️ **Project settings → General → Your apps**.) These values
   are not secret — every website that uses Firebase shows them. Your data is protected by the rules
   in step 7.
4. **Turn on Google sign-in.** Left menu → **Build → Authentication → Get started** →
   **Sign-in method** tab → **Google** → **Enable** → choose a "Project support email" → **Save**.
5. **Allow the website address.** Still in Authentication → **Settings** tab → **Authorized
   domains** → **Add domain** → type `indhusureshiitt.github.io` → **Add**.
   (`localhost` is already in the list, so testing on this PC also works.)
6. **Create the database.** Left menu → **Build → Firestore Database → Create database**.
   Location: **asia-south1 (Mumbai)** is closest to Kerala (it cannot be changed later).
   Choose **Start in production mode** → **Create**.
7. **Paste the security rules.** In Firestore Database → **Rules** tab, delete everything, paste the
   whole contents of the file `firestore.rules` from this folder, and click **Publish**. This makes
   sure each person can only see their own progress, and only approved people can use the app.
7b. **Choose who may use the app (the approved list).** In Firestore Database → **Data** tab →
   **+ Start collection** → Collection ID: `allowed` → Next → **Document ID**: the person's Gmail
   address in small letters, e.g. `someone@gmail.com` → leave the fields empty (or add a field
   `name` = their name) → **Save**. Add yourself first, then your brother, then anyone else:
   click **+ Add document** in the `allowed` collection for each one.
   - **To remove someone:** open their document → ⋮ → **Delete document**. They are locked out the
     next time the app checks (when they open it with internet).
   - The list stays inside Firebase. It is **not** in the public GitHub code, so nobody can see who
     is on it.
   - As soon as step 8 is published, everyone must log in with Google, and anyone not on the list
     sees "no permission" instead of the app.
8. **Publish the app.** Commit and push the changed `js/firebase-config.js` to GitHub. After a minute
   open https://indhusureshiitt.github.io/psc-padanam/#/settings (reload once or twice so the new
   version is picked up) → **☁️ അക്കൗണ്ട് & ബാക്കപ്പ്** → **🔐 Google ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക**.
   Do the same on the other device with the same Google account. Progress now syncs automatically.

## Part B — Real phone notifications (reminders)

9. **Make a service-account key** (lets the reminder robot read the reminder times).
   Firebase ⚙️ **Project settings → Service accounts** tab → **Generate new private key** →
   **Generate key**. A `.json` file downloads. **Keep it secret — do not put it in the repository.**
10. **Save it as a GitHub secret.** GitHub → repository `psc-padanam` → **Settings → Secrets and
    variables → Actions → New repository secret**. Name: `FIREBASE_SERVICE_ACCOUNT`. Value: open
    the downloaded `.json` file in Notepad, select all, copy, paste. **Add secret**. Then delete the
    downloaded file from your Downloads folder.
11. **Make the push keys (VAPID).** In a terminal in this folder:
    ```
    python -m pip install cryptography
    python tools/make_vapid_keys.py
    ```
    It prints two keys.
    - Put the **PUBLIC** key into `js/firebase-config.js`:
      `export const vapidPublicKey = "B....";`
    - Add the **PRIVATE** key as another GitHub secret named `VAPID_PRIVATE_KEY`.
12. *(Optional)* Add a secret `VAPID_SUBJECT` with your email, like `mailto:you@gmail.com`
    (push services use it only to contact the sender if something is wrong). Without it a generic
    address is used.
13. **Publish** — commit and push `js/firebase-config.js` again.
14. **Turn it on on the phone.** Open the app → ⚙️ → **⏰ ഓർമ്മപ്പെടുത്തലുകൾ** → choose times and
    days → **📲 ഫോണിൽ നോട്ടിഫിക്കേഷൻ ഓണാക്കുക** → **Allow**. (You must be logged in.)
    - **iPhone:** needs iOS 16.4 or newer, and works only in the installed app: Safari → Share →
      **Add to Home Screen**, then open the app from the Home Screen and press the button there.
    - **Android / Windows (Chrome, Edge):** works in the browser or the installed app.
    - Reminders go to the device that pressed the button most recently.
15. **Test it.** GitHub → **Actions** tab → **Phone reminders** → **Run workflow**. It sends only when
    a reminder time was within the last 20 minutes, so for a test set a reminder time a few minutes
    in the past, wait for the app to sync (~5 seconds), then run the workflow. After that it runs by
    itself every 15 minutes.

## Good to know

- **Free limits:** Spark allows 50,000 database reads and 20,000 writes per day — far more than a
  family or a small group of learners needs. Each app open or sync uses about 1 read + 1 write; each
  reminder check uses 1 read per person with notifications on.
- **GitHub schedule:** GitHub may start the 15-minute job a few minutes late, so a reminder can arrive
  up to ~15 minutes after the chosen time. GitHub pauses scheduled jobs in repositories with no
  activity for 60 days; the daily current-affairs update keeps the repository active.
- **How sync combines two devices:** for each question the most recently answered copy wins; daily
  counts take the higher number; bookmarks and mock-test results from both are kept; settings come
  from the device where they were changed last. A bookmark removed on one device can come back if
  the other device still has it — remove it there too.
- "എല്ലാ പുരോഗതിയും മായ്ക്കുക" (reset) clears only this device; while logged in the cloud copy brings
  the progress back at the next sync.
- **Login on iPhone home-screen app:** the app first tries a Google popup and falls back to a full-page
  redirect. If login does not finish there, try once more; the backup file (⬇️/⬆️ buttons) always works
  as a fallback.
- Nothing here runs in the single-file version `PSC-Padanam.html` — that one stays offline-only.
