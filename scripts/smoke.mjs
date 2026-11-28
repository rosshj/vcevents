/**
 * End-to-end smoke test. Run the dev server first, then:
 *   npm run smoke
 * Assumes a fresh browser profile (fresh localStorage), so it always starts
 * from the seeded state. Screenshots land in .smoke-shots/.
 */
import { chromium } from "playwright";
import { mkdirSync } from "fs";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const SHOTS = new URL("../.smoke-shots", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, extra = "") {
  results.push({ name, ok, extra });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
}

const browser = await chromium.launch({
  // Point at a system Chromium if the Playwright-managed one isn't installed.
  executablePath: process.env.SMOKE_CHROMIUM_PATH || undefined,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  permissions: ["camera"],
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

// ---- Student: pass screen (default role)
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.waitForURL("**/pass", { timeout: 15000 });
await page.waitForSelector('img[alt="Your check-in QR code"]', { timeout: 15000 });
check("pass: QR rendered", true);
const refreshText = await page.textContent("body");
check("pass: countdown visible", /refreshes in \d+s/i.test(refreshText));
check("pass: today's event shown", refreshText.includes("House Games Assembly"));
// The "works without signal" reassurance appears once the phone is offline.
await ctx.setOffline(true);
await page.waitForSelector("text=Works without signal", { timeout: 5000 });
check("pass: offline note", true);
await ctx.setOffline(false);
await page.screenshot({ path: SHOTS + "/01-pass.png" });

// ---- Navigation: the menu replaces the tab bar
check("nav: no bottom tab bar", (await page.locator('nav[aria-label="Main"]').count()) === 0);
await page.click('button[aria-label="Open menu"]');
await page.waitForSelector('[role="dialog"][aria-label="Menu"]');
const studentMenu = await page.textContent('[role="dialog"][aria-label="Menu"]');
check(
  "nav: student menu lists Pass, My points, Houses",
  studentMenu.includes("Pass") && studentMenu.includes("My points") && studentMenu.includes("Houses") && !studentMenu.includes("Events")
);
check(
  "nav: menu shows the signed-in student's house",
  /(Cork|Dublin|Limerick|Waterford) House/i.test(studentMenu) && studentMenu.includes("Sign out")
);
await page.click('[role="dialog"][aria-label="Menu"] a:has-text("Houses")');
await page.waitForURL("**/leaderboard", { timeout: 5000 });
check("nav: menu link navigates", true);

// ---- Leaderboard
await page.goto(BASE + "/leaderboard", { waitUntil: "networkidle" });
await page.waitForSelector("h1:has-text('Standings')");
const lb = await page.textContent("body");
check("leaderboard: Limerick present", lb.includes("Limerick"));
check("leaderboard: has points", /points/i.test(lb));
await page.screenshot({ path: SHOTS + "/02-leaderboard.png" });

// ---- My points
await page.goto(BASE + "/points", { waitUntil: "networkidle" });
await page.waitForSelector("text=My check-ins");
await page.screenshot({ path: SHOTS + "/03-points.png" });
check("points: page loads", true);

// ---- Student cannot access staff screens
await page.goto(BASE + "/events", { waitUntil: "networkidle" });
check(
  "gating: student blocked from /events",
  (await page.textContent("body")).includes("Not available")
);
await page.goto(BASE + "/reports", { waitUntil: "networkidle" });
check(
  "gating: student blocked from /reports",
  (await page.textContent("body")).includes("Not available")
);

// ---- Dev page: switch to community teacher
await page.goto(BASE + "/dev", { waitUntil: "networkidle" });
await page.click("text=Community Teacher");
await page.waitForTimeout(300);
const devText = await page.textContent("body");
check("dev: teacher operating-as select", devText.includes("Operating as"));
await page.screenshot({ path: SHOTS + "/04-dev.png" });

// ---- Teacher: sees events hub but no manage/report powers
await page.goto(BASE + "/events", { waitUntil: "networkidle" });
await page.waitForSelector("text=House Games Assembly");
check(
  "events: teacher sees list without New event button",
  (await page.locator('button[aria-label="New event"]').count()) === 0
);
await page.click('button[aria-label="Open menu"]');
await page.waitForSelector('[role="dialog"][aria-label="Menu"]');
const teacherMenu = await page.textContent('[role="dialog"][aria-label="Menu"]');
check(
  "nav: teacher menu has Events/Students/Houses but no Reports",
  teacherMenu.includes("Events") && teacherMenu.includes("Students") && !teacherMenu.includes("Reports")
);
await page.keyboard.press("Escape");
await page.waitForSelector('[role="dialog"][aria-label="Menu"]', { state: "detached" });
await page.goto(BASE + "/reports", { waitUntil: "networkidle" });
check(
  "gating: teacher blocked from /reports",
  (await page.textContent("body")).includes("Not available")
);
await page.screenshot({ path: SHOTS + "/05-events-hub.png" });

// ---- Event detail: live scoreboard + start scanning
await page.goto(BASE + "/events", { waitUntil: "networkidle" });
await page.click("text=House Games Assembly");
await page.waitForSelector("text=Latest");
const detailText = await page.textContent("body");
check(
  "event detail: scoreboard section",
  detailText.includes("checked in") && detailText.includes("of school")
);
check("event detail: back button", (await page.locator('a[aria-label="Back"]').count()) === 1);
check(
  "event detail: teacher has no award/edit",
  !detailText.includes("Award points") && !/\bEdit\b/.test(detailText)
);
await page.screenshot({ path: SHOTS + "/06-event-detail.png" });
// The docked bar is the scan control — tapping it starts + opens the sheet.
await page.click('button[aria-label="Start scanning"]');
await page.waitForSelector('button[aria-label="Minimize scanner"]', {
  timeout: 10000,
});
await page.waitForTimeout(2500);
await page.screenshot({ path: SHOTS + "/07-scanner.png" });
check("scanner: sheet opens", true);
// Regression guard: the camera must actually start (fake device in CI),
// not sit on "Starting camera…" forever.
const camOn = await page.evaluate(() => {
  const v = document.querySelector("video");
  return Boolean(v && !v.paused && v.readyState >= 2);
});
check("scanner: camera stream started", camOn);

// ---- Manual check-in (the scanner sheet's Search mode)
// Student numbers aren't shown in lists any more; read one from the data.
const studentNumber = await page.evaluate(() => {
  const db = JSON.parse(localStorage.getItem("vc.housepoints.db.v1"));
  const ev = db.events.find((e) => e.name === "House Games Assembly");
  const inIds = new Set(db.checkins.filter((c) => c.eventId === ev.id).map((c) => c.studentId));
  return db.students.find((s) => !inIds.has(s.id))?.studentNumber ?? null;
});
await page.goto(BASE + "/operate/manual", { waitUntil: "networkidle" });
await page.waitForSelector('input[placeholder*="Search name"]', { timeout: 10000 });
await page.fill('input[placeholder*="Search name"]', "31");
await page.waitForTimeout(600);
check(
  "manual: search by number prefix works",
  (await page.locator('button:has-text("Check in")').count()) > 0
);
await page.fill('input[placeholder*="Search name"]', "a");
await page.waitForTimeout(600);
const hereBefore = await page.locator('text="Here"').count();
await page.locator('button:has-text("Check in")').first().click();
await page.waitForTimeout(400);
check(
  "manual: one-tap check-in works",
  (await page.locator('text="Here"').count()) > hereBefore
);
await page.screenshot({ path: SHOTS + "/08-manual.png" });

// ---- Scanner wedge-scan paths (the legacy /operate/scan URL re-opens the
// sheet; there's no keyboard button — wedge scanners type straight into the
// sheet, and so does the test)
if (studentNumber) {
  await page.goto(BASE + "/operate/scan", { waitUntil: "networkidle" });
  await page.waitForSelector('button[aria-label="Minimize scanner"]', {
    timeout: 10000,
  });
  check(
    "scanner: live count visible",
    /\d+\s+checked in/.test(await page.textContent("body"))
  );
  await page.keyboard.type(studentNumber);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  const overlayText = await page.textContent("body");
  check(
    "scanner: wedge-scanned student number produces result overlay",
    /Already checked in/i.test(overlayText) || /Grade \d+/.test(overlayText)
  );
  await page.screenshot({ path: SHOTS + "/09-scan-result.png" });

  await page.waitForTimeout(3500);
  await page.keyboard.type(studentNumber);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  check(
    "scanner: duplicate shows amber state",
    /Already checked in/i.test(await page.textContent("body"))
  );

  await page.waitForTimeout(2500);
  await page.keyboard.type("000001");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  check(
    "scanner: unknown code shows red state",
    /Not a VC pass/i.test(await page.textContent("body"))
  );
}

// ---- Minimizing the sheet (the grabber) reveals the event detail underneath
await page.click('button[aria-label="Minimize scanner"]');
await page.waitForSelector("text=Latest");
check("scanner: minimize reveals event detail", true);
check(
  "event detail: undo visible for teacher",
  (await page.locator('button[aria-label="Undo check-in"]').count()) > 0
);

// ---- Operating bar: docked at the bottom on section screens
await page.goto(BASE + "/leaderboard", { waitUntil: "networkidle" });
await page.waitForSelector('button[aria-label="Open scanner"]');
check(
  "operating bar: shows while operating",
  /\d+\s+checked in/.test(await page.textContent("body"))
);
await page.screenshot({ path: SHOTS + "/09b-operating-bar.png" });
// Its QR button expands the scanner sheet again.
await page.click('button[aria-label="Open scanner"]');
await page.waitForSelector('button[aria-label="Minimize scanner"]', {
  timeout: 5000,
});
check("operating bar: tap expands the sheet", true);
// The X stops scanning for this event, after a confirmation.
await page.click('button[aria-label="Stop scanning for this event"]');
await page.waitForSelector('[role="alertdialog"]', { timeout: 5000 });
check("scanner: stop asks to confirm", true);
await page.click('[role="alertdialog"] button:has-text("Stop scanning")');
// allow the exit animation to finish before asserting removal
await page.waitForTimeout(900);
check(
  "operating bar: stop clears it",
  (await page.locator('button[aria-label="Open scanner"]').count()) === 0 &&
    (await page.locator('button[aria-label="Minimize scanner"]').count()) === 0
);

// ---- Executive: no undo on event detail
await page.goto(BASE + "/dev", { waitUntil: "networkidle" });
await page.click("text=House Executive");
await page.waitForTimeout(300);
await page.goto(BASE + "/events", { waitUntil: "networkidle" });
await page.click("text=House Games Assembly");
await page.waitForSelector("text=Latest");
check(
  "gating: executive cannot undo",
  (await page.locator('button[aria-label="Undo check-in"]').count()) === 0
);

// ---- Director: create event, award points
await page.goto(BASE + "/dev", { waitUntil: "networkidle" });
await page.click("text=House Director");
await page.waitForTimeout(300);

await page.goto(BASE + "/events", { waitUntil: "networkidle" });
// Past events sit behind a disclosure under the list.
await page.click('button:has-text("past events")');
await page.waitForSelector("text=Welcome Back BBQ");
// New event: the "+" by the title opens a sheet in place.
await page.click('button[aria-label="New event"]');
await page.waitForSelector("#event-name", { timeout: 5000 });
await page.waitForTimeout(900); // let the sheet finish travelling
await page.fill("#event-name", "Smoke Test Social");
// the Major switch drives the default pool
await page.click('[role="switch"]');
const poolVal = await page.inputValue("#event-pool");
check("events: tier picks default pool", poolVal === "1000", poolVal);
await page.click('button:has-text("Create event")');
await page.waitForSelector("#event-name", { state: "detached", timeout: 5000 });
await page.waitForSelector("text=Smoke Test Social", { timeout: 5000 });
check("events: director create works", true);

if (!(await page.locator("text=Welcome Back BBQ").isVisible())) {
  await page.click('button:has-text("past events")');
}
await page.click("text=Welcome Back BBQ");
await page.waitForSelector("text=won the day");
// Edit opens the same form sheet, prefilled.
await page.getByRole("button", { name: "Edit", exact: true }).click();
await page.waitForSelector("#event-name", { timeout: 5000 });
await page.waitForTimeout(900);
check(
  "events: edit opens prefilled sheet",
  (await page.inputValue("#event-name")) === "Welcome Back BBQ"
);
await page.keyboard.press("Escape");
await page.waitForSelector("#event-name", { state: "detached", timeout: 5000 });
await page.locator('a[href$="/award"]').click();
await page.waitForURL("**/award", { timeout: 10000 });
await page.waitForSelector("text=Award points");
check("award: check-in breakdown shown", /\d+ checked in/.test(await page.textContent("body")));
await page.screenshot({ path: SHOTS + "/10-award.png" });
await page.locator('input[type="number"]').first().fill("410");
await page.click('button:has-text("Save points")');
// Saving lands on the event's recap (where the points now show) and a
// toast confirms with an undo.
await page.waitForURL("**/events/**", { timeout: 10000 });
check("award: save navigates to the event", true);
check(
  "award: save toast confirms",
  /points awarded for/i.test(await page.textContent("body"))
);

// Cork: 410 (edited BBQ) + 160 (Terry Fox) = 570 total on the leaderboard
await page.goto(BASE + "/leaderboard", { waitUntil: "networkidle" });
check("award: leaderboard updated", (await page.textContent("body")).includes("570"));

// ---- Students: list, CSV import, add, detail
await page.goto(BASE + "/students", { waitUntil: "networkidle" });
await page.waitForSelector("h1:has-text('Students')");
check("students: total ~600", /\d{3} students/.test(await page.textContent("body")));
check(
  "students: A–Z rail present",
  (await page.locator('[aria-label="Jump to letter"]').count()) === 1
);
// CSV import lives in the add-student sheet now.
await page.click('button[aria-label="Add student"]');
await page.waitForSelector('a[href="/students/import"]', { timeout: 5000 });
await page.waitForTimeout(900);
await page.click('a[href="/students/import"]');
await page.waitForURL("**/students/import", { timeout: 5000 });
// Let the add-student sheet finish closing before typing into the page.
await page.waitForSelector("#student-first", { state: "detached", timeout: 5000 });
await page.waitForTimeout(600);
await page.fill("#csv", "Testy,McTestface,9,Limerick,999111");
await page.click('button:has-text("Import")');
await page.waitForSelector("text=Imported 1 student", { timeout: 5000 });
check("students: CSV import works", true);
await page.goto(BASE + "/students", { waitUntil: "networkidle" });
await page.fill('input[placeholder*="Search name"]', "McTestface");
await page.waitForTimeout(600);
check(
  "students: imported student searchable",
  (await page.textContent("body")).includes("McTestface")
);
// Add student: the "+" by the title opens a Silk sheet in place.
await page.click('button[aria-label="Add student"]');
await page.waitForSelector("#student-first", { timeout: 5000 });
// Let the sheet finish travelling before interacting — mid-animation the
// controls are still below the fold.
await page.waitForTimeout(900);
check(
  "students: add form opens in a sheet",
  (await page.locator("#student-first").boundingBox()).y < 400
);
await page.fill("#student-first", "Pendy");
await page.fill("#student-last", "Pendington");
await page.click('[role="dialog"] [role="radio"]:has-text("Waterford")');
await page.fill("#student-number", "999222");
await page.click('button:has-text("Add student")');
await page.waitForSelector("#student-first", { state: "detached", timeout: 5000 });
check("students: sheet closes after save", true);
await page.fill('input[placeholder*="Search name"]', "Pendington");
await page.waitForTimeout(600);
const addedRow = await page.textContent("body");
check(
  "students: manual add shows pending badge",
  addedRow.includes("pending") && addedRow.includes("Waterford")
);

// student card via row tap
await page.click("text=Pendy Pendington");
await page.waitForSelector("text=0 check-ins");
const sdText = await page.textContent("body");
check(
  "student detail: identity + empty history",
  sdText.includes("#999222") &&
    sdText.includes("No check-ins yet") &&
    /Waterford House/i.test(sdText)
);
await page.screenshot({ path: SHOTS + "/11-student-detail.png" });

// ---- Reports hub + drill-downs
await page.goto(BASE + "/reports", { waitUntil: "networkidle" });
await page.waitForSelector("text=Participation by grade");
await page.waitForSelector("text=Check-ins per event", { timeout: 10000 });
await page.waitForTimeout(1500); // chart enter animations
const repText = await page.textContent("body");
check("reports: hub has house participation", repText.includes("By house"));
check("reports: hub links to nudge lists", repText.includes("One-and-done"));
check(
  "reports: bklit charts render",
  (await page.locator("svg").count()) >= 3 &&
    repText.includes("Check-ins by house") &&
    repText.includes("House engagement by grade")
);
await page.screenshot({ path: SHOTS + "/12-reports.png" });
await page.click("text=Uninvolved students");
await page.waitForURL("**/reports/uninvolved", { timeout: 5000 });
await page.waitForSelector("text=Worth a nudge");
check(
  "reports: uninvolved list with house rows",
  /haven't checked in yet/.test(await page.textContent("body")) &&
    /Grade \d+ · (Cork|Dublin|Limerick|Waterford)/.test(await page.textContent("body")) &&
    (await page.locator('button:has-text("Copy names")').count()) === 1
);
await page.goto(BASE + "/reports/one-and-done", { waitUntil: "networkidle" });
await page.waitForSelector("text=One-and-done");
check("reports: one-and-done loads", true);

// ---- Dev: ID card simulator renders barcode
await page.goto(BASE + "/dev", { waitUntil: "networkidle" });
await page.fill('input[placeholder*="Search name"]', "31");
await page.waitForTimeout(600);
await page.locator("button", { hasText: /#\d{6}/ }).first().click();
await page.waitForSelector("text=ID card barcode", { timeout: 5000 });
const barcodeRects = await page.locator("svg rect").count();
check("dev: Code 128 barcode rendered", barcodeRects > 10, `${barcodeRects} bars`);
await page.waitForSelector('img[alt="Student pass QR"]');
check("dev: pass QR rendered", true);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
const realErrors = errors.filter(
  (e) =>
    !e.includes("Download the React DevTools") &&
    !e.includes("favicon") &&
    // Chromium 15x deprecates `unload`; Silk's sheets register a listener
    // (inside node_modules), so every page logs this. Not an app error.
    !e.includes("unload is not allowed in this document")
);
if (realErrors.length) {
  console.log("CONSOLE/PAGE ERRORS:");
  for (const e of realErrors.slice(0, 10)) console.log("  " + e.slice(0, 300));
}
await browser.close();
process.exit(failed.length || realErrors.length ? 1 : 0);
