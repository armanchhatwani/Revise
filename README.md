# Revise Desk

A study desk for students: focus timer, task planner, **built-in tutor**, quizzes, real arcade games, streaks, XP and optional rich chat with profiles and calls. Use it in a browser or install a real native app for Android, Windows or Linux.

The Tutor tab works the moment the page opens. It answers from a built-in bank of **12,000+ school questions** and solves maths step by step — no API key, no database and no setup. When it is unsure it searches the web for an answer with sources. Gemini AI is an optional upgrade for longer, open-ended answers.

## Quick start

**Just the app (no Node needed):**

```
python3 -m http.server 8080
```

Open http://localhost:8080. The tutor, timer, planner, practice quiz and progress all work. AI and chat need the server below.

**Full app with the optional APIs (Node 22+):**

```
cp .env.example .env     # optional: add a Gemini key and chat settings
npm start
```

Open http://localhost:3000. Run `npm install` once so chat attachments can use the Vercel Blob SDK. The server reads `.env` automatically; on Render or Vercel, set the same values in the dashboard instead.

## Games

The **Games** tab holds four real playable games, not quizzes:

- **2048** — slide tiles with the arrow keys, WASD, swipe or the on-screen pad, merge matching numbers and reach the 2048 tile.
- **Snake** — steer the snake to apples, grow longer and avoid the walls and your own tail.
- **Memory Match** — flip cards two at a time and find all eight matching pairs in as few moves as you can.
- **Tic-Tac-Toe** — play X against a minimax bot that blocks and takes wins.

Every round saves its best score (or win count for Tic-Tac-Toe) and rounds played in `localStorage` with the rest of your progress. Rounds earn game XP, capped at 50 game XP per day. Three badges track your play: **Game on** (finish 5 game rounds), **Arcade champ** (score 500+ in 2048 or Snake) and **2048 club** (reach the 2048 tile). The games are local-only and single-player, use Web Audio tones for feedback, and stop cleanly if you leave the Games tab, erase your data or end a round.

## Downloadable apps

`download.html` is the download landing page. The ready-to-share files live in `downloads/` and are linked from Settings → Get the app (hidden inside the native apps), the About page and the download page:

| File | Platform | What it is |
| --- | --- | --- |
| `downloads/ReviseDesk-1.14.4.apk` | Android 6.0+ | Real native Android app (`com.armanchhatwani.revisedesk`, versionCode `1144`, targetSdk 34). The study desk is bundled in the APK and served locally inside the app, so it opens in its own window with no website or address bar. Includes fast in-app Google sign-in in a built-in window (`ReviseDeskAuth` bridge) with browser/`revisedesk://auth-callback` fallback, back navigation, file chooser, camera/microphone permissions, offline study features, native Android notifications for messages, calls and focus alerts while the app is open or minimized, and in-app update checks with an update-available banner plus Check for updates in Settings (user-agent tag `ReviseDeskAndroid/1.14.4`) |
| `downloads/ReviseDesk-1.14.4-windows.exe` | Windows 10/11 x64 | Real native Win32 C++ desktop app hosting WebView2 directly. The study desk is embedded in a single portable EXE, unpacked to `%LOCALAPPDATA%\ReviseDesk\www-1.14.4` and served from `127.0.0.1`; includes `WebView2Loader.dll`, standard minimize/maximize/close window controls, File/Help menu, single-instance lock, trusted-origin media permissions, fast in-app Google sign-in window with loopback browser fallback, external links/downloads in the default browser, offline study features, native Windows tray notifications for messages, calls and focus alerts while the app is open or minimized, and in-app update checks with a sidebar update button, update-available banner and Check for updates in Settings. Uses the preinstalled WebView2 Runtime |
| `downloads/revise-desk_1.14.4_amd64.deb` | Debian/Ubuntu amd64 | Real native GTK 3 + WebKit2GTK desktop app (`revisedesk` package) that installs `/usr/bin/revisedesk` plus the bundled study desk in `/usr/share/revisedesk/www`. Frameless, maximised window with no system title/header bar, but draws an in-app title bar with minimize, maximize/restore and close buttons, drag-to-move, edge resize handles and an update button (Ctrl+R/F5 reload, Ctrl+Q quit), fast in-app Google sign-in window with loopback browser fallback, external links/downloads in the default browser, desktop entry and icons, native desktop notifications for messages, calls and focus alerts while the app is open or minimized, and Check for updates in Settings. Does not need Chrome or Firefox |
| `downloads/SHA256SUMS.txt` | All | SHA-256 checksums; run `sha256sum -c SHA256SUMS.txt` inside `downloads/` |

All three apps bundle the study desk inside the app instead of loading the live website in a webview shell. Online features — chat accounts and sync, Google sign-in, and file downloads — connect securely over HTTPS to `https://revisedesk.vercel.app/` (CORS-enabled API endpoints). In the native apps, Continue with Google opens `native-auth.html` in a built-in sign-in window on the production origin with a JavaScript bridge (`window.ReviseDeskAuth`) so the Google Identity Services credential returns straight to the app with no browser hop. If Google blocks the embedded window or you tap “Open in browser instead”, the same page falls back to your default browser and returns the Google credential through a loopback callback (`http://127.0.0.1:<port>/native-auth-callback`) or, on Android, the `revisedesk://auth-callback` deep link. Native apps expose a small notification bridge (`window.ReviseDeskNative.notificationPermission/requestNotificationPermission/showNotification/cancelNotification/playAlert`) so settings and chat use the operating system's own notifications (Android NotificationManager, Windows tray balloons, Linux GNotification) instead of browser `Notification`/`PushManager`; alerts arrive while Revise Desk is open, including when it is minimized or in the background, and closing the app stops message and call alerts. Each shell plays its bundled alert sound for foreground messages, focus alarms and call ringtones (and honours a `silent` flag on notifications) so in-app and OS notification sounds stay audible without double-ringing. The bridge also exposes `appVersion`/`platform`; the frameless Linux shell adds `minimize`, `toggleMaximize`, `close`, `startDrag` and `startResize` for its in-app title bar. Every native app checks `GET https://revisedesk.vercel.app/api/version` (CORS-enabled, also served by `server.js`) against its bundled version and shows an update-available banner with a Download button, an in-app update button, and a Check for updates row in Settings; the API lists the current release and per-platform download paths. The apps are built from source with GTK 3/WebKit2GTK, Win32 + WebView2 and the Android SDK toolchains. The APK and EXE are not distributed through an app store, so Android and Windows show a standard warning when installing. The Android signing key is kept outside this repository (`~/.android/revisedesk.keystore`); keep it safe so future APK updates can be signed with the same key.

The **About** page includes the feature comparison table (`about.html#compare`) comparing Revise Desk with WhatsApp and Telegram.

## Deploy

### Render — recommended for the full app

1. Put this folder in a GitHub repository.
2. In Render choose **New → Blueprint**, pick the repository and apply `render.yaml`.  
   Or choose **New → Web Service** with build command `npm install` and start command `npm start`.
3. Optional: add `GEMINI_API_KEY` in the dashboard for AI answers, and the chat variables listed below.
4. Open the site. The built-in tutor works immediately; the AI switches on only when a key is set.

The free Render plan sleeps after inactivity, so the first visit after a break can take a few seconds.

### Vercel

1. Get a free Gemini key at https://aistudio.google.com/apikey (optional).
2. Push this folder to GitHub, or run `npx vercel` inside it.
3. On https://vercel.com choose **Add New → Project** and import the repository.
4. Optional: add `GEMINI_API_KEY` under **Settings → Environment Variables**.
5. Deploy. Without a key the built-in tutor still answers everything it knows.

### GitHub Pages — static only

The built-in tutor works on GitHub Pages because it is plain HTML, CSS and JavaScript. Gemini AI and chat do not work there, because GitHub Pages cannot run the Node code in `api/`; the tutor simply falls back to its built-in bank.

1. Push this folder to a GitHub repository.
2. In the repository open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. Open `https://YOUR-USERNAME.github.io/REPO/`.

The included `.nojekyll` file stops GitHub from processing the app files. Paths are relative, so a project page in a subfolder works, and the service worker caches the tutor after the first visit for offline use.

### Firebase Hosting — static only

Firebase Hosting can serve the app, and the built-in tutor works fully. The `api/*.js` functions cannot run there, so Gemini AI and chat need Render or Vercel.

1. Install the CLI: `npm i -g firebase-tools`
2. `firebase login`, then create a project at https://console.firebase.google.com
3. Create `.firebaserc` in this folder:
   ```json
   { "projects": { "default": "your-project-id" } }
   ```
4. `firebase deploy --only hosting`

`firebase.json` is already included with sensible cache and security headers.

## Optional: turn on the Gemini AI tutor

Add `GEMINI_API_KEY` to your host's environment variables. The key stays on the server; the browser never sees it. When the key is missing or the API is down, the tutor quietly falls back to the built-in bank. Change the model with `GEMINI_MODEL` (default `gemini-2.5-flash`).

When the built-in tutor is unsure, it automatically searches the web and shows a short answer with source links. This works without any key: it uses Wikipedia first, then DuckDuckGo. For Google results, create a [Programmable Search engine](https://programmablesearchengine.google.com), enable the Custom Search API in Google Cloud, and set `GOOGLE_CSE_KEY` and `GOOGLE_CSE_CX`. Google does not allow scraping its normal results page without an API, so these two variables are optional. The search route shares the usual per-IP rate limit and only contacts fixed search providers.

## Optional: turn on chat

Chat uses **Firebase Firestore** (free Spark plan) and a signing secret. Upstash Redis is still supported as a fallback, so an existing deployment keeps working while you migrate.

### Chat features

- Reactions, replies, message forwarding and pinned messages with a pinned-message bar.
- Typing indicators, online presence and last seen, read receipts and message info.
- In-chat search with jump-to-result highlighting.
- Mute, pin or archive chats, delete messages only for yourself, and hide or archive state saved in this browser (`padhai-chat-hidden-v1`, `padhai-chat-prefs-v1`).
- Formatting bar (bold, italic, strikethrough, code, quotes), emoji and sticker pickers, polls with live vote counts, voice notes, photos, short videos and files.
- One-to-one voice and video calls, ringtones, Web Push notifications, guest mode and Google sign-in.

1. Create a project at https://console.firebase.google.com and add a **Firestore Database** (production mode).
2. Open **Project settings → Service accounts → Generate new private key** and copy the JSON.
3. In Vercel add `CHAT_SECRET` (a long random string, 32+ characters) and `FIREBASE_SERVICE_ACCOUNT` (the whole JSON on one line). Instead of the JSON you can set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`.
4. If you already have chat data in Upstash, run the one-time migration locally:
   `UPSTASH_REDIS_REST_URL=… UPSTASH_REDIS_REST_TOKEN=… FIREBASE_SERVICE_ACCOUNT='…' npm run migrate:firebase`
   Use `--dry-run` first to see how much will be copied.
5. Redeploy. The Chat tab then supports username/password accounts, optional Google sign-in, guest mode, direct messages, groups with a 6-character invite code, contact search, a private chat with yourself, editing or deleting the messages you sent, an editable chat profile (photo, username, display name and short bio), and group profiles with owner/admin controls: the owner and admins can change the group name, photo and description, add or remove members, promote or demote admins, rotate the invite code, and the owner can delete the group.

Without these variables the Chat tab shows "Chat is not available yet"; everything else keeps working. For a local emulator run, set `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` and `FIREBASE_PROJECT_ID=demo-revise` instead of a service account.

### Editing your username and profile

Open **Your profile** in Chat to change your username, display name, bio or photo. Usernames are unique: if someone already has the one you type, the server returns "That username is taken. Try another." and nothing changes. A successful change issues a fresh session token and moves your account data to the new username: direct-message rooms and history, group memberships and owner/admin roles, message ownership, profile references, push notification subscriptions and call signals. The old username becomes available again. Google accounts stay linked to the same Google sign-in after a rename, and guest accounts keep their saved password under the new username.

### Optional: Google sign-in and guest mode

Chat includes a one-tap **Continue as guest** button that needs no extra setup. The first tap creates a real `guest_…` account with a random password, signs in, and saves the username and password in this browser's `localStorage`. After that, the button signs back in to the saved guest account instead of creating a new one, and **Your profile → Guest login** shows the username and password so you can keep them somewhere safe. Existing older guest sessions can create a password from the same panel. Guests can message, join groups, edit a profile and enable notifications like any other chat account. Clearing site data removes the saved login unless you copied the username and password first; the guest account can then be recovered with the normal sign-in form. Changing your username from **Your profile** updates the saved guest login in this browser, moves your chats and alerts to the new username, and keeps the same password for signing back in.

To turn on **Continue with Google**, create an OAuth 2.0 Client ID of type **Web application** in [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials). Add your site origin such as `https://revisedesk.vercel.app` (and `http://localhost:3000` for local testing) under **Authorized JavaScript origins**, set a support email and the public privacy/terms links (`/privacy.html` and `/terms.html` are included), then set `GOOGLE_CLIENT_ID` on the host and redeploy. No redirect URI or client secret is needed for the Google Identity Services popup. The browser obtains a Google ID token and the server verifies its signature using Google's published keys. Inside the native apps, the same Google Identity Services popup runs in the app's built-in sign-in window; if Google blocks the embedded window, the page offers an “Open in browser instead” button that finishes through the loopback or `revisedesk://` callback. Each Google account starts with a separate Revise Desk chat account (`g_…`, with your Google name as the display name); it is not linked to a username/password account. You can change its username from **Your profile** and Google sign-in keeps finding the same account. If `GOOGLE_CLIENT_ID` is missing, the sign-in screen explains that Google sign-in is not set up yet and username/password and guest mode keep working.

### Chat storage and free limits

- Firestore Spark includes **1 GiB stored, 50K reads/day, 20K writes/day and 20K deletes/day**. Quotas reset daily. Firestore does not pause or archive an idle project the way Upstash archives free databases after 30 quiet days.
- The browser polls less often when Firestore is active (6 s messages, 30–90 s chat list, 8 s call signals while the tab is visible) because Firestore bills per document read. Incoming call checks continue on every tab, so a call can ring while you are reading the tutor or the planner. The server reports the active backend in `GET /api/chat`.
- Everything is read and written by the server with the Admin SDK; the browser never talks to Firestore. Keep Firestore rules closed to clients — the service account bypasses them.
- Optional cleanup: in the Firebase console open **Firestore → TTL** and add policies on the `expireAt` timestamp field for collection group `items` (call signals), collection group `chunks` (attachment parts), and collections `files` and `rate`. Firestore only expires real timestamp fields, so these documents also carry a numeric `expiresAt` that the code checks directly.
- Upstash is no longer needed once the migration is verified. Remove its variables afterwards; nothing is deleted from Upstash by the migration script.

### Optional: chat media and calls

**Attachments (images, voice notes, short videos and files):** these work as soon as chat is set up, with no extra service. Small files are kept in Firestore in 500 KB chunks and served by `/api/file` for 30 days (profile photos are kept for 180 days). For larger files or a permanent CDN, create a free **public** Blob store in Vercel under **Storage → Blob** and connect it to the project: Vercel adds `BLOB_READ_WRITE_TOKEN` automatically and new uploads go to Blob instead. Redeploy after connecting it. Files are limited to **3 MB** so they fit inside Vercel's function request limit — that is enough for photos, a 2-minute voice note or a short video clip. Large images are compressed in the browser before upload, and profile photos are cropped to a square. Calls do not need Blob.

**Voice and video calls:** these are 1-to-1 WebRTC calls available from a direct message. The two browsers exchange offers, answers and ICE candidates through the chat API; audio and video go directly between the browsers, not through the server. Calls ring inside the app whenever a tab is open, and an incoming-call push notification can ring the device when the app is in the background or the screen is locked. No account or extra service is needed. A STUN server is used, but there is no TURN relay, so calls can fail on very strict school or mobile networks. Group calls are not supported.

**Incoming call bell:** choose Classic, Chime, Marimba, Digital, Soft or Silent in Settings. The choice is saved in this browser, applies to voice and video calls, and can be previewed with **Play bell**. Enable notifications as well to receive calls when the app is not open.

### Notifications and alarms

Open **Settings → Notifications & alarms** and tap **Enable notifications**. The chat list also shows an **Enable message alerts** button until this browser is registered. After permission is granted the browser receives a Web Push subscription, so a new message can show a notification with its text, the sender's name and the group name even when the app is in the background or the screen is locked. The system notification is shown even when another Revise Desk tab is visible, so two accounts open side by side do not silence each other. Incoming calls send a high-priority push with a long vibration pattern, and the caller repeats that alert every 4 seconds while the call is still ringing (up to 45 seconds). The callee's device replaces the same call notification and re-alerts each time; when the call is answered, declined or hung up, a cancel push closes the ringing notification. Focus-timer alarms ring in the app and use a notification when the browser allows it.

The **Test alert** button shows a local notification and also asks the server to send a real Web Push to your signed-in chat account. The toast reports how many devices the server reached: if it says no device is subscribed, sign in to Chat on that phone or browser and tap **Enable message alerts** there.

- No extra environment variables are needed. VAPID keys are generated once by the server and kept in the server-only Firestore document `meta/push`; set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` only if you want to manage them yourself.
- Notifications require HTTPS (or localhost). On iPhone and iPad, web push generally works only after **Add to Home Screen**; Android Chrome, desktop Chrome, Edge and Firefox work directly. The app shows a reminder when alerts are enabled from an iPhone browser tab instead of the installed icon.
- Every browser profile needs its own subscription. Enabling alerts on the laptop does not register a phone, and signing out keeps the browser subscription so another account on the same browser can still use it.
- The notification sound, vibration and lock-screen display are controlled by the operating system and the browser's site settings. Do not disturb mode can silence them. The push payload asks for `alert.wav`, a long vibration pattern and high urgency, and a closed app relies on the browser/OS to honour those options. An open or hidden tab also plays a short in-app chime after your first tap in the app (mobile browsers block audio until the page has been tapped once). Repeated call alerts make the notification re-ring while the caller waits, but a device in Do Not Disturb or with notification sound disabled will stay silent. On Android, long-press the Revise Desk notification and open its settings to make sure the channel is not set to Silent. On iPhone, check Settings → Notifications → Revise Desk → Sounds and the side mute switch.
- A completely powered-off phone cannot run a browser or service worker, so no web app can alert on it. Messages and calls can alert while the app is closed but the phone is on, if the browser allows background push.
- If alerts are silent, check the site's notification permission, the device volume and Do Not Disturb, then use **Test alert** to confirm both display and server delivery.

The site's security headers allow camera and microphone for the app itself (`camera=(self), microphone=(self)`); photos, voice notes and videos are allowed from the same site and from the Blob CDN.

**Before opening chat to students:** group owners and admins can now remove members and edit the group, but there is still no report or block button and no site-wide moderation. Messages are stored in Firestore, not end-to-end encrypted. Share it with people you know and keep an eye on it.

## What the tutor can do

- **Built-in questions:** 12,000+ answers covering number names and Roman numerals, synonyms and antonyms, idioms, proverbs, phrasal verbs, collective nouns and one-word substitutions; 190+ countries and US states; the chemical elements and common compounds; inventions and discoveries; SI units, vitamins and the human body; history dates, US Presidents, books and authors, computer full forms, shortcuts and file types; national parks, monuments, organisations, sports and important days; plus the original science, social science, grammar and general-knowledge concepts.
- **Maths with steps:** an exact maths engine (fractions, powers, roots, trigonometry, logs, factorials, combinations and permutations) solves linear, quadratic, cubic, higher-degree and rational equations, inequalities, systems of up to four equations by Gaussian elimination, rearranges formulas, factorises and expands polynomials (including integer-coefficient factorisations), differentiates and integrates polynomials plus basic trigonometric, exponential and logarithmic functions, and shows the working. It also handles coordinate geometry (distance, midpoint, slope, line equations), statistics (median, mode, range), sequences (next term, nth term of arithmetic/geometric patterns) and basic probability (coins, dice, cards, coloured balls). Word problems cover percentages and discounts, square roots, squares and cubes, LCM/HCF, averages, primes and factors, area, perimeter, volume, Pythagoras, simple and compound interest, profit and loss, speed and distance, unit conversion (length, mass, volume, time, data, °C/°F), factorials and multiplication tables.
- **Multiple tutor chats:** switch between separate tutor conversations from the chat list beside the conversation, start a new chat at any time, and delete chats you no longer need. Each chat keeps its own messages, is titled from your first question and is saved in this browser.
- **Conversation:** greetings, help, quiz guidance, study motivation and memory of earlier messages in each tutor chat (for example, “what was my previous message?” or “what was the first question I asked?”).
- **Related questions:** after an answer it suggests nearby questions, so a student can keep exploring.
- **Google fallback:** when the built-in bank has no confident answer, the reply includes a Google search link for the exact question (the link needs an internet connection).

Ask in plain English, for example:

```
What is photosynthesis?
Solve 2x + 5 = 17
What is the capital of Australia?
What is a noun?
15% of 240
```

## What is in the box

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `native.css`, `app.js` | The app shell and screens, plus native-only title bar, window-control and update-banner styles |
| `native.js`, `native-auth.html`, `native-auth.js` | Native app bridge (absolute API base, download-link rewriting, external links, service-worker guards, in-app window controls and update checks) and the in-app/browser Google sign-in return page |
| `api/cors.js` | CORS preflight and headers so the bundled native apps can call `/api/*` |
| `api/version.js` | Public release metadata (`version`, `notes`, per-platform `downloads`) used by native update checks |
| `tutor.js` | Built-in tutor engine: search, ranking, maths solver, fallbacks |
| `tutor-math.js` | Exact maths engine: fractions, equations, systems, inequalities, algebra, calculus, counting |
| `tutor-kb.js`, `tutor-concepts.js` | The question-and-answer bank |
| `bank.js`, `facts1.js`, `facts2.js`, `facts3.js` | Quiz question bank (shared with the tutor; the four arcade games live in `app.js`) |
| `about.html` | About page, feature list, chat highlights and comparison table |
| `download.html`, `downloads/` | App download page, native `.apk`, `.exe`, `.deb` builds and checksums |
| `api/ai.js` | Optional Gemini proxy (tutor, task splitting, quiz writing) and keyless web search for unsure answers. Server-side key, input limits, per-IP rate limit |
| `api/chat.js`, `api/store.js`, `api/push.js`, `chat.js` | Optional chat: username/password accounts, Google sign-in, guest mode, profiles and avatars, direct messages, groups with admin controls, media messages, reactions, replies, forwarding, pins, polls, stickers, presence, typing indicators, read receipts, search, ringtones, Web Push notifications and WebRTC call signalling |
| `api/upload.js`, `api/file.js` | Authenticated attachment uploads, plus the Firestore fallback that serves small files |
| `scripts/migrate-upstash-to-firestore.js` | One-time copy of chat data from Upstash Redis to Firestore |
| `server.js` | Zero-dependency Node server used by Render; serves the site and the API routes |
| `render.yaml` | Render Blueprint |
| `firebase.json` | Firebase Hosting config (static) |
| `vercel.json` | Vercel security headers and function timeouts |
| `sw.js`, `manifest.webmanifest`, icons | Installable app that opens offline |

## Things to know

- Progress (XP, streak, tasks, sessions, quiz results, game scores and badges) is stored in each visitor's browser using `localStorage`. It does not sync between devices. Chat accounts are separate.
- The four arcade games (2048, Snake, Memory Match and Tic-Tac-Toe) are local-only and single-player: they do not use the AI API, chat or a server, so they work offline after the app is cached.
- The built-in tutor works offline after the first visit because the service worker caches the app and the knowledge base.
- The rate limit in `api/ai.js` is per server instance, so it is a safety net, not a hard cap. Set a spending limit on your Google AI Studio project if you enable AI.
- To change the tutor's data, edit `tutor-kb.js` or `tutor-concepts.js`; entries are `{ q, a, t }` (question, answer, tags). The engine indexes them automatically.
