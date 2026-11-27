# Platform plan: web app, wallet passes, and when to go native

Status: agreed direction, not started. Written after the dark-mode and
house-branding design work, November 2026.

## Decision

Stay a web app (installable PWA). Add **Apple Wallet and Google Wallet
passes** for students. Only consider native code for the staff scanner, and
only if real-world use shows the browser scanner isn't good enough.

## Why web stays the right base

- Students and staff open a link. No app store, no review delays, no
  install step, no MDM coordination with the school.
- Camera scanning (`@zxing/browser`), offline use and add-to-home-screen
  already work on iPhone and Android.
- One codebase covers phones, tablets and the laptops staff already use.

Known web limits, and how much they matter:

| Limit | Impact here |
|---|---|
| iOS 26 Safari ignores `theme-color`, so status-bar dimming is unreliable | Cosmetic |
| Web push on iPhone only works after "Add to Home Screen" (iOS 16.4+) | Low; we don't need push yet |
| Browser camera scanning is a bit slower than a native scanner | Watch it at real events |
| No lock-screen presence for the student pass | **Fixed by wallet passes** |

## 1. Wallet passes (do this)

The student's pass lives in Apple Wallet or Google Wallet, opens from the
lock screen or a double-click of the side button, and works with no signal.
This fixes the most important student moment: showing a code at the door.

### What the pass shows

- House crest and house colour (Wallet pass background = the crest colour;
  Waterford may need its darker `houseInk` shade for legible white text).
- Student name, grade and house.
- The check-in barcode.
- Optional, later: the house's points total, updated when points are
  awarded.

### The barcode question (decide first)

Today's in-app pass QR rotates every 60 seconds (`lib/qr.ts`) so a
screenshot can't be reused. Wallet passes can't do that everywhere:

| | Rotating code | Notes |
|---|---|---|
| Google Wallet | Yes: rotating barcodes (TOTP) are supported | Can keep a rotating code |
| Apple Wallet | No: the barcode is static; updates arrive by push, not every minute | Needs a static code |

Recommended: give each student a **static, signed, revocable pass token** for
Apple Wallet (and Google for simplicity), keep the rotating QR in the web
pass.

- Token = student id + token version, signed with **Ed25519**. Scanners verify
  with the public key, so verification still works offline; the private key
  never leaves the server. (This is also the right fix for the current fake
  `sig`, which would otherwise need a shared secret on every scanner.)
- Bump the token version to revoke a leaked pass; the scanner rejects old
  versions after its next sync.
- The confirmed-scan screen already shows name and house in large type, so
  the person at the door is the second check against a shared screenshot.
- The scanner already accepts the student-number barcode from ID cards
  (`id_scan`), which is no stronger than a static signed token, so this
  doesn't lower the bar that exists today.

### What it takes

Apple Wallet:
- Apple Developer Program membership (paid, yearly) under the school or a
  school-controlled account, plus a **Pass Type ID** and its signing
  certificate.
- A server endpoint that builds and signs `.pkpass` files.
- For live updates (points total, revocation): Apple's pass web service
  (device registration endpoints) and push notifications through APNs.

Google Wallet:
- A Google Wallet API issuer account and a service account.
- A pass class (one per school or per house) and a pass object per student.
- An "Add to Google Wallet" link carrying a signed JWT; updates go through
  the API, no push setup needed.

In the app:
- "Add to Apple Wallet" / "Add to Google Wallet" buttons on the Pass tab,
  shown per platform.
- Scanner accepts the new token format alongside today's two.

### Prerequisites

Wallet passes need a server, so they come after:
1. A real backend (Supabase is the plan; see README) holding students and
   pass token versions.
2. Real sign-in (Google SSO; `lib/flags.ts` notes the dev tools come off
   when it lands), so only the student can add their own pass.
3. Server-side signing keys (Ed25519 for tokens, Apple pass certificate,
   Google service account) kept out of the repo.

### Open questions

- Who owns the Apple Developer and Google Wallet issuer accounts? Ideally the
  school, not an individual.
- Which privacy rules apply to putting student names on passes stored by
  Apple and Google? Confirm with the school.
- Static token everywhere, or rotating on Google and static on Apple?
- Should the pass show the house points total? Nice, but it means the
  update/push work above.

## 2. Native shell for the staff scanner (only if needed)

If browser scanning is too slow, drops frames, or loses the camera at real
events, wrap **just the staff scanner** in a thin native shell (Capacitor) to
use the native barcode scanner, haptics and better offline storage. Same web
code; only staff install it.

Triggers to revisit:
- Scans regularly take more than about a second to register.
- Camera permission or focus problems on staff phones.
- Offline check-ins lost when a phone sleeps mid-event.

## 3. Fully native iOS and Android apps (not now)

Only worth it for heavy offline sync, background work, or deep device
features (NFC passes, widgets). Nothing on the roadmap needs these. Cost:
two codebases, app review on every release, slower updates.

## What actually unblocks the most

The bigger gap is the backend, not the platform. Data lives on each device
today. Wallet passes, multi-device sync between scanners, and real sign-in
all depend on it. Suggested order:

1. Backend + data model on Supabase (`lib/repo.ts` is already the seam).
2. Google SSO and roles.
3. Signed pass tokens (Ed25519) replacing the fake signature.
4. Google Wallet pass (simpler, supports rotating codes).
5. Apple Wallet pass (needs the developer account and certificates).
6. Re-check scanner performance at real events; decide on the native shell.
