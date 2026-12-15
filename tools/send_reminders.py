"""Send phone push reminders (runs every 15 minutes in GitHub Actions, free).

For every user who turned on phone notifications (Firestore users/{uid} with pushOn == true):
if today (in their own time zone) is one of their reminder days, and one of their reminder times
fell within the last WINDOW minutes, and that slot has not been sent yet (lastSent), send one
Malayalam notification. Dead subscriptions (404/410) are removed.

Secrets (GitHub → Settings → Secrets and variables → Actions):
  FIREBASE_SERVICE_ACCOUNT  the service-account JSON file contents
  VAPID_PRIVATE_KEY         from tools/make_vapid_keys.py
  VAPID_SUBJECT             optional, e.g. mailto:you@example.com
If a secret is missing the script prints a note and exits without error.

    pip install firebase-admin pywebpush
    python tools/send_reminders.py            (add --dry-run to only print)
"""
import datetime as dt
import json
import os
import sys

WINDOW_MIN = int(os.environ.get("REMINDER_WINDOW_MIN", "20"))  # GitHub cron can start a few minutes late
DEFAULT_SUBJECT = "mailto:psc-padanam@users.noreply.github.com"

TEXTS = {
    "practice": ("📚 PSC പഠനം — പരിശീലന സമയം", "ഇന്നത്തെ ചോദ്യങ്ങൾ തുടങ്ങാം!", "#/feed"),
    "ca": ("📰 ആനുകാലികം", "ഇന്നത്തെ പുതിയ ആനുകാലിക ചോദ്യങ്ങൾ നോക്കാം.", "#/ca"),
    "revise": ("🔁 റിവിഷൻ സമയം", "ദുർബലമായ വിഷയങ്ങൾ ഒന്നുകൂടി ആവർത്തിക്കാം.", "#/feed"),
    "mock": ("⏱️ മോക്ക് ടെസ്റ്റ്", "ഇന്ന് ഒരു മോക്ക് ടെസ്റ്റ് എഴുതി സ്വയം പരീക്ഷിക്കാം!", "#/mock"),
}


def user_now(doc, now_utc):
    """Current local time of the user: IANA time zone if known, else the saved UTC offset (India default)."""
    tz = doc.get("tz")
    if tz:
        try:
            from zoneinfo import ZoneInfo
            return now_utc.astimezone(ZoneInfo(tz))
        except Exception:
            pass
    off = doc.get("tzOffsetMin")
    off = 330 if not isinstance(off, (int, float)) else int(off)
    return now_utc.astimezone(dt.timezone(dt.timedelta(minutes=off)))


def due_slots(doc, now_utc):
    """Reminder slots that are due now: list of (slot_key, time_index, 'HH:MM')."""
    r = doc.get("reminders") or {}
    if not r.get("enabled"):
        return []
    local = user_now(doc, now_utc)
    days = r.get("days") or []
    out = []
    for back in (1, 0):  # yesterday too, so a 23:55 reminder still goes out at 00:05
        day = local - dt.timedelta(days=back)
        if (day.weekday() + 1) % 7 not in days:  # JavaScript getDay(): 0 = Sunday
            continue
        for i, t in enumerate(sorted(r.get("times") or [])):
            try:
                h, m = (int(x) for x in str(t).split(":")[:2])
                at = day.replace(hour=h, minute=m, second=0, microsecond=0)
            except ValueError:
                continue
            age = (local - at).total_seconds() / 60
            if 0 <= age < WINDOW_MIN:
                out.append((f"{at:%Y-%m-%d} {h:02d}:{m:02d}", i, f"{h:02d}:{m:02d}"))
    return out


def message(doc, now_utc, time_index):
    r = doc.get("reminders") or {}
    kinds = [k for k in (r.get("kinds") or []) if k in TEXTS] or ["practice"]
    kind = kinds[time_index % len(kinds)]
    title, body, path = TEXTS[kind]
    try:
        state = json.loads(doc.get("state") or "{}")
    except ValueError:
        state = {}
    goal = (state.get("settings") or {}).get("dailyGoal") or doc.get("dailyGoal") or 30
    today = f"{user_now(doc, now_utc):%Y-%m-%d}"
    done = (state.get("days") or {}).get(today, 0)
    if kind in ("practice", "revise"):
        body += f" ഇന്ന്: {done}/{goal} ചോദ്യങ്ങൾ." if done < goal else f" ഇന്നത്തെ ലക്ഷ്യം ({goal}) പൂർത്തിയായി 🎉 ഇനി കുറച്ചുകൂടി?"
    return {"title": title, "body": body, "url": "./" + path, "tag": "psc-" + kind}


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    dry = "--dry-run" in sys.argv
    sa = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "").strip()
    vapid_key = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    subject = os.environ.get("VAPID_SUBJECT", "").strip() or DEFAULT_SUBJECT
    if not sa or not vapid_key:
        print("Push reminders not set up (FIREBASE_SERVICE_ACCOUNT / VAPID_PRIVATE_KEY secret missing) — nothing to do.")
        return
    if not subject.startswith(("mailto:", "https://")):
        subject = "mailto:" + subject

    import firebase_admin
    from firebase_admin import credentials, firestore
    from pywebpush import WebPushException, webpush

    firebase_admin.initialize_app(credentials.Certificate(json.loads(sa)))
    db = firestore.client()
    now_utc = dt.datetime.now(dt.timezone.utc)
    sent = removed = checked = 0

    try:
        from google.cloud.firestore_v1.base_query import FieldFilter
        query = db.collection("users").where(filter=FieldFilter("pushOn", "==", True))
    except ImportError:  # older library
        query = db.collection("users").where("pushOn", "==", True)

    for snap in query.stream():
        checked += 1
        doc = snap.to_dict() or {}
        sub = doc.get("push")
        if not sub or not sub.get("endpoint"):
            continue
        last = doc.get("lastSent") or {}
        slots = [s for s in due_slots(doc, now_utc) if s[0] not in last]
        if not slots:
            continue
        key, idx, _ = slots[-1]  # one notification per run, even if two times are close together
        payload = message(doc, now_utc, idx)
        if dry:
            print(f"[dry-run] {snap.id}: {key} {payload}")
            continue
        keep = {s[0][:10] for s in slots}
        new_last = {k: v for k, v in last.items() if k[:10] in keep}  # forget older days
        for s in slots:
            new_last[s[0]] = int(now_utc.timestamp() * 1000)
        try:
            webpush(subscription_info=sub, data=json.dumps(payload, ensure_ascii=False),
                    vapid_private_key=vapid_key, vapid_claims={"sub": subject}, ttl=3600)
            snap.reference.update({"lastSent": new_last})
            sent += 1
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            if code in (404, 410):  # the phone removed the app or turned notifications off
                snap.reference.update({"push": None, "pushOn": False})
                removed += 1
            else:
                print(f"{snap.id}: push failed ({code}): {e}")
        except Exception as e:  # keep going for the other users
            print(f"{snap.id}: error: {e}")

    print(f"checked {checked} user(s), sent {sent}, removed {removed} dead subscription(s)")


if __name__ == "__main__":
    main()
