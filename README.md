# HR Task Roster

A shared task board + analytics dashboard for HR (Recruitment, Onboarding,
Payroll, Performance, Training, Compliance, Employee Relations). Plain
HTML/CSS/JS — no build step. Data syncs live across your team using a free
Firebase Firestore database.

## Step 1 — Create a free Firebase project (5 minutes)

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Add project**, give it a name (e.g. `hr-task-roster`), and finish the wizard (you can skip Google Analytics).
3. Once inside the project, click the **`</>`** (web) icon to register a web app. Give it a nickname and click **Register app**.
4. Firebase will show you a `firebaseConfig` object. Copy the values into `firebase-config.js` in this folder, replacing the placeholders.
5. In the left sidebar, go to **Build → Firestore Database → Create database**. Choose **Start in production mode** and pick a location close to your team.

## Step 2 — Set Firestore security rules

By default, production mode blocks all reads/writes. Go to **Firestore Database → Rules** and paste:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /hr_tasks/{taskId} {
      allow read, write: if true;
    }
    match /hr_meta/{docId} {
      allow read, write: if true;
    }
  }
}
```

This lets anyone with your site's URL read and write tasks — fine for an internal team tool shared over a private link. If you want tighter control later (e.g. only people signed in with a company Google account), Firebase Auth can be added — just ask.

## Step 3 — Put this on GitHub Pages

1. Create a new repository on GitHub (public or private — Pages works with both on paid plans; public repos get Pages free).
2. Upload all the files in this folder (`index.html`, `style.css`, `app.js`, `firebase-config.js`) to the repo root.
3. Go to the repo's **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute, GitHub will show your live URL — something like `https://yourname.github.io/hr-task-roster/`.
5. Share that link with your team. Everyone who opens it sees the same live board.

## Notes

- It's normal for `firebase-config.js` to be public in your repo — Firebase access is controlled by the Firestore rules above, not by hiding the config.
- The board seeds itself with example tasks the first time it loads with an empty database. Delete them once your team adds real ones.
- Everything updates in real time: if two people have the page open, both see changes within a second or two, no refresh needed.

## Team roles & identity

There are three fixed roles: **HR Manager**, **HR Officer**, and **HR Assistant**. The HR Manager can assign tasks to either of the other two, or to themself.

The first time someone opens the site on a given device/browser, they're asked "Who are you on this device?" and picks their role. This choice is stored only in that browser (not a real login), so:
- On a shared computer, whoever is using it should pick their own role each time, or you can add a lightweight password-based login later if that matters to you.
- Each person can change their identity anytime from the pill in the top-right of the header.

## Notifications

When the HR Manager assigns a task, the assigned person sees:
- A live-updating notification bell with an unread count, if their browser tab is open (even in the background).
- An operating-system pop-up notification, if they've allowed notifications when they picked their role (their browser will prompt for permission).

**Limitation:** because this is a plain static site with no backend server, there's no email or SMS alert, and nothing fires if the person doesn't have the site open in a browser tab at all. If you'd like real email notifications regardless of whether the site is open, that's possible to add (e.g. via a free email API or a small Firebase Cloud Function) — just ask and I can build it in.

## Analytics now included

- Function health (completion % + overdue count) — as before.
- **Team member progress** — the same completion rings, broken out per HR Manager / HR Officer / HR Assistant.
- Tasks by function, status distribution, active workload by team member.
- **Completed tasks over time** — a table of completed-task counts per function, toggle between Monthly (last 6 months), Quarterly (last 4 quarters), and Yearly (last 3 years) views, with row/column totals.
