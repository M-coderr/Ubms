# Changelog & Development Log — uBMS

All notable changes, architectural revisions, feature rollouts, and bug fixes for **uBMS** (Unified Business & Order Management System) are documented in this file, organized in reverse chronological order date-wise.

---

## [2026-12-28] — v4.50: Auto-crop with a border line

- Owner's Oddy Boy artwork could not be auto-cropped: its border line touched every edge, so all pieces were one block. `autoCropPieces`: background read just inside the edges, border lines dropped, labels no longer stretch or show in a crop, rows found by overlap.
- `OrderFormModal`: crops on opening when no pc has a picture; new Size field (`setPrintForm` accepts `size`).

---

## [2026-12-28] — v4.49: Production Floor as a list

- Owner did not like the 2x2 grid. `ProductionFloor`: one list, `StepCell` instead of the boxes, `JobPicture` with an ART box, stacked below 1280 px. The Refresh button is gone (the list refreshes by itself).
- `RowMenu` (⋯) moved to the shared parts in `Modules.js`; the Order Register uses it too.

---

## [2026-12-28] — v4.48: Order Register status column

- Owner: the status column needs a redesign. `nextStep` gives one action per stage, `menuSteps` the rest in a ⋯ menu (portal, closes on Escape / scroll / click outside); the three buttons, the status dropdown and the pill are gone.
- An order in production without job cards now offers Start production (it opened the floor, where it was not listed). Approve shows only with `orders.approve`.

---

## [2026-12-28] — v4.47: Order Register spacing and broken pictures

- Owner asked about the spacing. `AdminPortal.js` all_orders: column widths set once in the colgroup, wider from 1750 px; Rate & Total no longer cuts lakh amounts; rows and tags get more space; `onError` shows the ART box.
- `repairSampleArtwork` (`server/app.js`, once): `&bull;` → `&#8226;` inside stored SVG pictures. Test in `audit.test.js`.

---

## [2026-12-28] — v4.46: project check — figures, safe saves, speed, registers

- `accounting.js`: net sale = total − tax for P&L and GST (the discount was ignored; bills without `subtotal` counted as 0); order profit carries the bill's discount; receivables skip cancelled bills; local dates instead of UTC; manual loan repayments appear in the cash book; deleting a purchase reverses its paper stock.
- Receipts: `POST /api/payments/receive` (one transaction, number from the server, extra kept on account) and `POST /api/payments/:id/cancel` (owner, reason required, audit entry). `handleSavePayment` used to save receipt and bill in two requests worked out in the browser.
- `access.js`: quantities, rates and totals of an approved order need `orders.approve` or `billing.manage`; totals of a customer's edit are worked out on the server; factory-only item fields are ignored from customers.
- `workflow.js` dispatch refuses a blank / 0 quantity. `operations.js`: a cancelled, uncut job card uses no paper. `jobs.js`: the order form finds its bill again.
- `auth.js`: a password reset ends all sessions of that login. `app.js`: forwarded client addresses are trusted only from this computer (sign-in lockout could be bypassed); `accounts_opening` only for accounting.
- `db.js`: backup written beside the old one and then swapped; revision per collection.
- Attendance: "Mark as" changed every day of the person, and "Leave" was read by payroll as paid leave. Now `POST /api/payroll/day` for the chosen day (Present / Half day / Absent). `fixDay` also fills hours, overtime and status. Hard-coded sample loans removed.
- Speed: JSX compiled on the server (`compileScreen`), Babel and the Tailwind CDN removed from `index.html`; `/api/rev` returns revisions per list and the browser reloads only those; JSON above 4 KB is gzipped. A page opened on an old server shows a restart message.
- Screens: Order Register, Invoice List / Register, customer registers narrower and lower rows; drafts out of invoice totals; test-user pill at the top on computers; plainer wording on Payment In.
- Tests: `audit.test.js` (12).

---

## [2026-12-24] — v4.45: UI step 2 — office dashboard and search

- New `js/components/OfficeDashboard.js` replaces the office part of `DashboardV18.js` (customer dashboard and profile stay there). Blocks follow the role's permissions.
- "Needs your attention": overdue bills, orders to approve, draft bills, overtime (this month), leave / punch requests, items ready to dispatch, approved orders without job card, job cards on hold, low stock (same rule as the stock page). Each opens its screen, filtered where the screen has a filter.
- Figures from saved records only: orders this month / last month (no rejected or cancelled), in production, billed and received this month, to collect and overdue (posted bills, no drafts); billed / received for 6 months as chart or table; open orders by step. The fixed decorative graphs are gone.
- Search (also Ctrl+K on the dashboard): orders, bills, customers; every word must match, exact numbers first. Order → register with that order; bill → the bill; draft → Auto Bills to Review; customer → ledger (or their orders without billing access).
- The office "Ask Assistant" is removed: it gave fixed answers ("all operations are running smoothly") and counted draft bills as dues. The customer one is unchanged.
- `GET /api/dashboard`: ready items, overtime, leave and correction counts, each only for roles that act on it. Test in `flow.test.js`.

---

## [2026-12-24] — v4.44: customer order form matches Place Order

- Owner asked for the customer form to match v4.39.
- `CustomerPortal.js`: `rate` state, rate input and validation, default type rate, estimated total, unit rate, tag size inputs (single, per pc, edit modal) and `expectedDelivery` removed; `lastRate` hint for repeat items; `draftStarted` → item on screen validated and booked, or refused with a message; error message shows the server's reason; `image: ''`; `item.orderType`, `item.dimension`, `order.orderType` New / Repeat / Mixed; repeat pick cleared after adding; pc titles from `pcTitles`; re-order of a rejected order clears its rates; register and item tables show "Rate pending"; edit order keeps the factory's rate (read-only) and recomputes the total.
- `server/app.js` `createOrder`: customer bookings get unitPrice / totals 0, no `expectedDelivery`, priority normal; `lastRate` set from the party's earlier priced orders by item code (browser value ignored). `server/access.js` `guardCustomer`: a change to an item's unitPrice is refused.
- Tests: `ordercreate.test.js` +2; `flow.test.js` owner now enters rates before approving. Browser: customer books 2,500 pcs → pending, ₹0, no delivery date, "Rate pending" shown; no size or rate fields.

## [2026-12-24] — v4.43: jurisdiction sentence removed from bills

- Owner: drop only "Subject to Ahmedabad jurisdiction." from the terms in `InvoiceModal.js`; the rest stays.

---

## [2026-12-24] — v4.42: company details on bills come from Company Settings

- The printed bill had a made-up company in the code ("uBMS Enterprises Ltd.", Ahmedabad address, CIN, support@ubms.internal). `InvoiceModal` now reads name, address, phone, email and GSTIN from `GET /api/company` each time a bill is opened; the signature line uses the same name. The CIN is gone (there is no such setting).
- `GET /api/company`: any signed-in user (customers print their own bills), only those five fields. `/api/settings` stays office-only.
- Empty fields are left out, and the office sees which ones above the bill (not printed). Print is off until the details are loaded; a failed load shows a message.
- Unchanged: the "Subject to Ahmedabad jurisdiction" line in the terms.
- Test: `billing.test.js` (company details).

---

## [2026-12-24] — v4.41: printed bill is the saved bill; blue theme

- Bug: "Print / PDF" (Invoice List, Invoice Register) and the bill links on the dashboard opened the *order* of the bill, so INV-2026-003 printed as INV-MGC01 with the order's dates and amounts. All of them now pass the saved invoice to `InvoiceModal`. "Check Invoice" on the dispatch card finds the bill with `findInvoiceForItem`, or says there is none.
- `InvoiceModal.js`: payment status is read from the bill's `status` (paid bills printed "Awaiting Payment"; part-paid now says "Partly Paid"). The made-up address "Client Registered Godown" is gone.
- `js/theme.js` (new): brand colours, page background and corner sizes, read by both `index.html` and `tailwind.config.js`. Change it there, then `npm run build:css`.
- Owner chose blue. Solid blue = main action; selected tab / menu item = light blue; repeated row buttons = white with a border. Cream and warm greys (`stone`) replaced by `slate`; buttons 8 px and cards 12 px corners.
- Status colours: amber waiting, blue approved or in work, green delivered or paid, red rejected or overdue, grey cancelled or draft. Attendance letters keep their own colours.
- `staff.html`: same blue and background. Kiosk and face register pages not changed. Printed invoice layout not changed.

---

## [2026-12-24] — v4.40: UI step 1 — menu names, Back/Refresh, readable text, one set of statuses

- Owner rated the UI 6.5/10; agreed plan: 1) foundation (this), 2) dashboard + search, 3) daily screens, 4) phones.
- `app.js`: open tab kept in the address hash (`#all_orders`); `goTo` pushes history, `popstate` opens the tab, permissions checked on both. Back with a `.fixed.inset-0` window open stays put. Sign-out clears the hash.
- `LeftSidebarStrip.js`: names always visible; wide / narrow remembered in localStorage `ubms-sidebar`; narrow below 1024 px.
- `data.js`: `orderStage`, `orderStageLabel`, `orderStageTone`, `orderGroup`, `invoiceStatusLabel` are the only source for status text, colours, filters and counts. An order put in production without job cards counts as Approved, as the pipeline already showed.
- Text: `text-[8–11px]` → 12 px; `text-xs` = 13 px (set in both `tailwind.config.js` and `index.html`). Printed invoice keeps its sizes.
- Order Register: narrower columns, Status column stays in view when the table scrolls. Section tabs wrap on phones.
- `testswitch.js`: small pill, and `/staff` is now recognised as the phone app (it only matched `/staff.html`).

---

## [2026-12-24] — v4.39: Place Order audit fixes; rates entered at approval

- Owner reviewed the audit of the order creation page: fix 1–6, remove delivery date, tag size fields and the rate (the approver enters it), keep one artwork per item, colours later, no PO, GST later, fix the rest.
- `AdminPortal.js` Place Order: `adminDraftStarted` (qty entered or repeat item picked) → the item on screen is validated like "Add Another Article" and booked, or the booking is refused with a message (no silent drop); rate state / input, discount, unit rate, estimated total, size inputs and `expectedDelivery` removed; `adminPriority` Normal / Urgent → `order.priority`; notes → `internalNotes` only (`customerNotes: ''`); `image: ''` instead of a placehold.co URL; repeat pick sets `adminLastRate` (saved as `item.lastRate`) and the old size; repeat pick cleared after add; `item.orderType` New / Repeat, `order.orderType` New / Repeat / Mixed; `partyCust` (null while the typed party is not saved) for brand and past-item lists; `adminPcTitles`; unique item ids; server errors shown in a toast; status `pending` with zero totals.
- Review Order rewritten: `reviewRows` (qty, rate, dori rate, plastic rate per item) + `reviewDiscount`; rate prefilled from the saved rate or `lastRate`; Approve disabled while `reviewMissingRates` or the discount is outside 0–goods value; totals recomputed for all items (GST and shipping kept). `handleApproveOrder` and the status dropdown open Review for unpriced orders; Bulk Approve skips them and says why.
- `server/access.js`: moving an order from pending / placed to approved / confirmed / in_production is refused (409) while any item has no rate. `server/app.js` `createOrder`: staff bookings keep `internalNotes`. `server/workflow.js` `itemImage` skips placehold.co. `server/jobs.js`: die default without a size by same item code + pc; order form data has priority, production notes, item order type and no delivery date; job images fall back past placeholders (also on the board).
- `ProductionModule.js` order form: Type instead of Delivery by, notes include production notes, URGENT from the order. `InvoiceModal.js`: "Due" only when there is a date.
- Tests: `server/tests/ordercreate.test.js` (4). Browser: 2-item urgent order with a note; half-filled second item refused; booked pending with no prices / no delivery date / internal note; Review → Approve disabled until rates entered; 2.5 × 10,000 + 1.2 × 3,000 − 500 = ₹28,100 approved.

## [2026-12-24] — v4.38: punches shown as IN/OUT pairs in their own columns

- Owner: IN was shown once while all punches were listed under OUT; wanted INs in the IN column and OUTs in the OUT column. Daily Attendance builds pairs from `att.punches`, one aligned line per pair; >2 pairs folded to first + latest with a "+N more" toggle (row state `openPunches`). Quick edit stays for one-pair days. Payroll day detail shows "in – out" per pair (folded after 2).

---

## [2026-12-24] — v4.37: punch list folds into a dropdown

- Owner: 17 punches filled the OUT cell. More than 4 punches now show as a `<details>` summary ("17 punches · 2h 40m out, not paid") that opens an IN/OUT list; "Back inside since …" stays visible. Same in the Monthly Payroll day detail.

---

## [2026-12-24] — v4.36: only IN→OUT pairs are paid

- Owner asked how several punches a day are handled. Found: payroll used first IN → last OUT minus the break, so time punched out in the middle was paid (09–11, 15–18 = 8 h), and IN-OUT-IN with no final OUT quietly became a half day.
- `rebuildAttendance` (server/payroll.js): `outsideMinutes` = sum of OUT→next IN gaps; `checkOut` only when the last punch is OUT (else null → missed OUT on past days, "at work" today); hours = pairs − (break − outside, if positive).
- `evaluateDay`: worked = (last OUT − first IN) − max(outsideMinutes, break when > 5 h); returns `punches` and `outsideMinutes`. Late from first IN, early from last OUT, OT from paired time.
- `migratePunchPairs()` once (meta `punchPairs`) from `app.init` for open months; HR-edited days keep HR's times.
- UI: day detail and Daily Attendance list every punch and "Xh out, not paid"; "Back inside since …".
- Test: 10–2/4–8 = 8 h, 9–11/3–6 = 5 h, 20 min out = 8 h (break covers it), IN-OUT-IN = missed OUT.

---

## [2026-12-24] — v4.35: man's voice picked from the tablet's own voice list

- Owner: the greeting still sounds like a woman's voice. Likely causes: the British male voice data is not downloaded (the engine then uses its default, a woman's voice, e.g. `en-GB-language`), or another TTS engine with other voice names.
- Android: `Speaker.voicesJson()` + bridge `voices()` → `{ engine, voices: [{ name, lang, net, installed }] }` (English only).
- `kiosk.js` (v10): `isMale()` from Google voice ids (men: en-gb-x-rjs/gbd/gbb, en-us-x-iom/iol/tpd, en-au-x-aub/aud, en-in-x-end/ene; women skipped incl. `-language`), Samsung `SMTm..`, or "male" in the name; `maleRank()` prefers that order, offline first. `voiceName` from setup wins. The chosen exact name is sent in `speakWith`'s style; pitch 0.9 only for a man's voice. The list is reported to `POST /api/face/kiosk-voices` (gate only, stored in meta `kiosk-voices`) on start and when the choice changes; re-chosen on each 5-minute settings refresh.
- Setup (`PayrollModule.js` ?v=4.35): "Voice on the gate tablet" list (men first), reported device / engine / time, and steps to download English (United Kingdom) voice data when no man's voice was found. `face.voiceName` setting (clipped to 80 chars).
- Android `Speaker` now asks for Google's engine (`com.google.android.tts`); Samsung phones default to Samsung's own engine. Kiosk: tapping the bottom status line says "Good afternoon. Voice check." (setup aid); setup shows a hint when only American / Indian men's voices are installed.
- Start-up timing (kiosk.js v13): for a minute after start-up the bottom line shows "Ready N s after sign-in (camera screen at N s)" (or "after opening" when already signed in); the same marks go to the browser console as `[uBMS timing] …` (not passed to Android's log by the release app).
- Tried on a Samsung Galaxy M12 (USB, test server): fresh install → check-code dialog (matched the server) → gate sign-in → start-up steps → camera running. The phone reported 51 English voices: no en-GB voice downloaded (so before, the default woman's voice was used); men's voices en-us-x-iom/iol/tpd and en-in-x-end/ene installed; the kiosk picked `en-us-x-iom-local`.
- Tests: gate reports voices, others refused (403), HR sees the list, `voiceName` reaches the kiosk. 64/64 pass.

---

## [2026-12-24] — v4.34: greeting-only voice, JARVIS-style voice

- Owner: keep the voice note to the greeting only; use a voice like JARVIS in Iron Man. A real actor's voice cannot be copied; chose the closest style the tablet's voices allow.
- `kiosk.js` (v9): speaks `"${hello}."` only; no voice on errors or for missed punches (still on screen). `VOICE` = en-GB, Google British male voices first (`en-gb-x-rjs/gbd/gbb`, local then network), female ones (`gba/gbc/gbg`) skipped, pitch 0.85, rate 0.92. Browser fallback picks an en-GB male voice by name (George, Ryan, Daniel…).
- Android `Speaker`: `speak(text, styleJson)` applies lang / preferred voice names / avoid list / pitch / rate (offline voices preferred, then quality); bridge `speakWith(text, style)`. So the voice is set by the server from now on. Older 4.33 apps keep using `speak(text)`.
- Not heard on a tablet yet; the test browser has no voices.

---

## [2026-12-24] — v4.33: spoken greeting on every punch

- Owner: greet the employee like "Good Morning, Meet" with a message for the time of day, with voice, on every punch.
- `kiosk.js` (v8): `greeting(type, name, at)` → hello + line by hour (IN: 4–12 morning, Monday "great week"; 12–17 afternoon; 17–22 evening shift; else night shift. OUT: morning "Take care", afternoon "See you soon", 17–21 "lovely evening", else "get home safe"; Saturday after 12 "Enjoy your Sunday!" since only Sundays are off). Result screen: big line = greeting, small line = message • IN/OUT at time. `speak()` 450 ms after the chime: `uBMSNative.speak` when `canSpeak()`, else `speechSynthesis` with an en-IN voice if the device has one. Not punched: "Sorry Meet, please try again." / "Meet, you have already punched."
- Android: `Speaker` (TextToSpeech, en-IN → UK → US, rate 0.95, media volume), created by `MainActivity` in the face app only; bridge `speak(text)` (own pages only, 300 chars max) and `canSpeak()`; manifest `<queries>` for `TTS_SERVICE` (Android 11+).
- Setting `face.speakGreeting` (default on; added to existing installs), sent to the kiosk, checkbox in Face Punch setup (`PayrollModule.js` ?v=4.33).
- Checked: greetings for 10 day/time cases by script; 64/64 tests (kiosk settings carry `speakGreeting`). The voice itself not heard (no speaker / tablet here).

---

## [2026-12-24] — v4.32: face recognition ready faster; 10-second punch gap

- Owner: face recognition still takes long on the loading screen ("other apps are instant"); later: change the 2-minute punch gap to 10 seconds for now.
- Measured in the browser: download + parse of face-api.js and all models ≈ 0.2 s (cached); the first detection runs (detector at 3 sizes, landmarks, recognition) ≈ 3.1 s, all WebGL shader compilation, done one program at a time; after that ≈ 0.1 s per check.
- `faceEngine.js` (v3): `WEBGL_USE_SHAPES_UNIFORMS` (one program for every input size; descriptors checked identical to the old setting); new `prepare()` runs every network once under `ENGINE_COMPILE_ONLY` and waits on `checkCompileCompletionAsync()` (KHR_parallel_shader_compile) ≈ 0.2 s; `warmUp()` now does the real first runs after that. Falls back quietly where not supported.
- `kiosk.js` (v7): waits only for `prepare()`; the punch screen shows with "Getting ready…" while `warmUp()` finishes, then the loop starts. Kiosk page start → camera can show: 0.65 s (was ≈ 3.5 s); fully warm 1.7 s (PC; a tablet is slower). `faceRegister.js` (v6) uses `prepare()` too.
- Punch gap: `punch.minSecondsBetweenPunches: 10` (added to existing installs by `ensureSettings`; used instead of `minMinutesBetweenPunches` when set). `payroll.punchGapSeconds()`; message "Wait 10 seconds". Kiosk cooldown follows it (sent as `settings.punchGapSeconds`), error cooldown 10 s, and the person just punched is ignored until no face has been seen for 2 s.
- Tests: `payroll.test.js` checks the 10-second message and the kiosk setting. 64/64 pass.

---

## [2026-12-24] — v4.31: no blink / head-turn check, punch chimes

- Owner: skip the blink and nodding check, and play a success tone on punch IN and OUT.
- `workflow.js`: face `requireBlink` now defaults to `false`; `ensureSettings` switches it off once on existing installs (flag `liveCheckOffV428`), so turning it back on in Face Punch setup is kept. Setup label explains the trade-off (slower, but blocks a photo held up).
- `kiosk.js` (v6): the punch records whether a blink or head turn was actually seen (`blink: live.passed`) instead of always `true`. `beep()` replaced by `chime()`: Web Audio sine notes G5-B5-E6 rising for IN, E6-B5-G5 falling for OUT, with a soft octave on top; low triangle double tone for "Not punched". The audio is unlocked at start and on the first tap.
- Tests: `payroll.test.js` checks the default is off and that the blink check still refuses when switched on. Checked by script that an old install's `requireBlink: true` becomes false once and an owner's later choice survives a restart. 63/63 pass. The sound itself was not heard in testing (no speaker in the test pane).

---

## [2026-12-24] — v4.30: new party on Place Order no longer booked for MG Creation

- Owner (admin): typed a new party in Place Order; the order was saved under MG Creation with no error.
- Cause: the party box only changed its text; the order used `selectedCust` = chosen customer id, which falls back to the first customer (MG Creation) and never changed unless a suggestion was clicked. Nothing compared the typed name with the party booked; the order number and job ticket kept showing MG Creation.
- `AdminPortal.js`: `adminPartyMismatch` (typed name ≠ selected party); exact name typed → selects that party; suggestions list ends with "+ Add new party …" → inline form → `POST /api/admin/customers` → selects the new party at once (kept in `adminNewParty` until the customer list reloads); red notice under the box; "Party not selected" in the order number badges and job ticket; `handleAdminSubmitOrder` refuses while mismatched.
- `server/app.js` `addCustomer`: refuses a company name already saved (409, case / spaces ignored); `POST /api/admin/customers` allowed for users.manage or orders.create, but creating a login still needs users.manage.
- Tests: flow test for add / duplicate / operator & customer refused / sales adds without login (64 pass). Checked in the browser: typed new party → booking refused, no order saved; Add party & select → "Booking for Shree Ganesh Tags [SGT]".

## [2026-12-24] — v4.29: only Sundays paid off; Paid days column removed

- Owner: "remove paid days column; we give only Sundays as holiday, no other paid leaves".
- Settings: default `leave_policy.types` = one unpaid type `LWP` "Leave (no pay)". `app.init` once (meta `noPaidLeave`) replaces existing leave types with it and empties `holidays.list`. The engine still supports paid types if a company adds one via the API (hr test sets PL itself).
- UI: Payroll Rules page (was "& Holidays") loses the Holidays card, "Pay daily-wage staff for holidays", "Also for holidays"; HR day fix offers Leave (no pay) / Sunday-weekly off only; Employees list loses "PL left"; leave types editor loses Paid / Encash boxes. Paid days column removed from the 1–15 and month-end tables.

---

## [2026-12-24] — v4.28: faster start for uBMS Face, new start-up screens

- Owner: the face app is slow to start and the first loading screen does not look good.
- Cause: `lib/face` (face-api.js 1.3 MB + models 7 MB) was served with `max-age=300` and no validators, so almost every start downloaded it all again; the app also checked the server before opening the page, and the kiosk started the camera, then the models, one after the other.
- `server/app.js` `serveStatic`: ETag + Last-Modified with 304 answers, gzip for text files (kept in memory per file version; face-api.js 1.3 MB → ~0.3 MB), `lib/` cached for 30 days, `Content-Length`, HEAD.
- Android (`MainActivity`): opens the last working address at once and probes all saved addresses in parallel (3.5 s); the first in preference order that answers wins, so leaving the office Wi-Fi switches to the outside address without waiting for the page to time out. Errors from a replaced attempt are ignored. Cover hidden at `onPageCommitVisible` with a fade. New cover screens (dark gradient, icon in a circle with a pulse, thin progress bar, version; error screen with red ring, technical detail in small mono, rounded buttons). Launch theme `Theme.Ubms.Launch` with `drawable/splash` (and Android 12 splash attributes in `values-v31`) so the app opens on the icon, not a blank window.
- Kiosk (`kiosk.html`, `kiosk.js` v5, `faceEngine.js` v2): models start loading before the sign-in check; camera / models / staff list in parallel with a step list on a start-up screen; `uBMSFace.warmUp()` runs the detector, landmarks and descriptor once on a blank picture; staff list retried after 30 s on a connection problem; dark sign-in and Register face cards with labels; prompt in a blurred card, circle moved up so they do not overlap.
- Tests: `server/tests/static.test.js` (month cache + 304 for models, gzip round trip for face-api.js, kiosk page `no-cache` + 304). 63/63 pass. Checked in a browser: sign-in card, start-up steps (camera fails as expected in the test pane), punch screen, Register face dialog. APKs built; not yet tried on a tablet.

---

## [2026-12-23] — v4.27: Face Registration list redesign

- Owner asked to improve the tablet Face Registration screen (buttons jumped around, filter pills wrapped onto two lines, long "Back to punching" button).
- `face-register.html` / `js/faceRegister.js` (cache v5): fixed 3-column rows (avatar initials, name + role or "Registered · date", actions), segmented filter with count badges, progress bar, search icon, sticky header, "‹ Punching" button, empty-state text per filter. Checked at 360 px wide.

---

## [2026-12-23] — v4.26: landscape order form in the factory's style

- Owner asked for the landscape layout of the forms shared earlier; preview PDFs (A2 Sons 2-pc and a 3-pc example) were made and sent first, then the code changed.
- `ProductionModule.js`: `formHtml(f)` builds the page (A4 landscape, 7 mm margin; 3 pcs per page, more pcs continue on the next page with the item strip repeated; finishing boxes on the last page); `printOrderForm` only opens and prints it. Per pc column: P no. · title · ups, butter & die line, paper, artwork (fills the space), size, QTY (red), PRINTING COLOR count + names (blue), PULLING (blue), DATE (green), Cut / Print / Punch strip (sheets · DD-MM when done). Checked in the app: the 3-pc demo order prints as one landscape page.

## [2026-12-23] — v4.25: register faces on the gate kiosk

- Owner: the face app needs to register faces too (not only on a separate tablet).
- Kiosk: **Register face** button (top right, also when the camera fails to start) → dialog for the HR / manager's own username and password → `/face-register`. The punch loop pauses while the dialog is open.
- `POST /api/face/kiosk-admin` (gate login only): checks the password with the same lockout as sign-in, requires `face.enroll`, staff, and no temporary password; returns a 15-minute session token (`auth.createSession(..., minutes)`), kept in `sessionStorage`, sent as `X-Face-Admin`. The server uses it only for `/api/auth/me`, `/api/face/staff`, `/api/face/enroll`, `DELETE /api/face/:staffId` and `/api/face/kiosk-admin/end`; everything else keeps the gate cookie. Registrations record the HR person as `enrolledBy`.
- `faceRegister.js`: in kiosk mode the header button is **Back to punching** (ends the token); it also goes back after 3 idle minutes, when the 15 minutes are up, or on 401. Fixed a stray "null" shown above the staff list.
- Tests: `server/tests/facekiosk.test.js` (temporary password / operator / wrong password / non-gate refused; enroll with the token; token useless elsewhere; gate still signed in; end revokes). Checked in a browser: gate kiosk → Register face → HR sign-in → list → Back to punching → kiosk, gate still signed in.

---

## [2026-12-23] — v4.24: ODN line removed from the order form

- Owner: remove the ODN line below the order (job) number. Header now shows only the job number, centred; ODN is no longer printed on the form.

## [2026-12-23] — v4.23: no client details on the order form

- Owner: no client details in the order form. `printOrderForm`: header shows the item name (was the party), "Order" tile (client order code) replaced by "Order date", item code / brand removed, duplicate Job tile replaced by "Pcs & finishing" (pcs, dori, plastic); facts in a 2×2 grid; "Customer:" note label → "Note:". Checked as A4 PDF: party and client order code no longer appear, 3 pcs still one page.

## [2026-12-23] — v4.22: order form redesign, six facts per pc

- Owner (with a print of v4.21): each item / pc must show Die new/repeat, Butter or positive new/repeat, tag qty, printing colours (number and which, e.g. 2 colours – red and black), pulling (sheets to print), date; the form looked too old style.
- `printOrderForm` rewritten: dark header (party, job no., ODN), item artwork + fact tiles (item, order, tag qty, pcs with dori / plastic, delivery), note bar, one card per pc (artwork, paper · size · ups, six tiles in one row: Die, Butter / positive, Tag qty, Printing colours, Pulling, Date; cutting / printing / punching strip filled when done), then handwork / packing / dispatch / bill boxes. New = red pill, repeat = green. Colours print (`print-color-adjust: exact`). Checked as an A4 PDF: 3 pcs fit one page.
- `colourParts` / `formColours`: count from the job card's colours + names typed in the dialog ("Which colours (2 colours)").

## [2026-12-23] — v4.21: one order form per item (replaces printing forms)

- Owner: the printing forms were only shown as a reference; wanted one single order form as the reference for all further work till billing, one per item (job card), without prices; staff must see the item image (it was missing).
- `server/jobs.js` `orderForm(jobNumber)` + `GET /api/production/order-form/:jobNumber` (production.view / update / plan): order (no., type, date, delivery, customer notes), item (name, code, brand, image, dori, plastic, needs handwork), every pc with die / butter and its cut / printed / punched result (good, waste, date, by), handwork batch (karigar, tags made), dispatch (DSP no., date, qty, packages), bill (invoice no. via sourceOrderId + sourceItemIndex). No rates or amounts.
- `server/workflow.js` `itemImage(order, item, pc)`: pc image → pc artwork → item image → item artwork → order artwork; used for new job cards, handwork batches, the board (fills older job cards) and the form.
- `js/components/ProductionModule.js`: "Printing forms" and "Print ticket" replaced by "Order form" (same dialog: die / butter / colour names / per-pc artwork with auto-crop), printing one A4 page. Images sized explicitly so SVG artwork does not shrink to a dot.
- `data/orders.json`, `data/invoices.json`: demo SVG artwork used `&bull;`, which is not valid in SVG, so the pictures never loaded; now `&#8226;`.
- Tests: order form test added to `server/tests/printform.test.js` (artwork kept on the order reaches the job card and form, work trail, no prices).

## [2026-12-23] — v4.20: printing order forms per pc

- Owner showed how orders arrive (one combined artwork with all pcs) and the order forms made for printing operators (one per pc: "NEW BUTTER & REPEAT DIE", paper "17.GREY LINE", artwork, 2.25X3.85 INCH, QTY 10000, PRINTING COLOR, PULLING 946 SHEETS, ODN 63_22-12-2026).
- `server/jobs.js`: job cards get `dieStatus` / `butterStatus` ('new' | 'repeat') and `colourNames`. Defaults (`printFormDefaults`): die repeat when an earlier job card has the same size (size text normalised: "2.25 x 3.85" = "2.25X3.85 INCH"); butter repeat when an earlier job card has the same item code and pc number. `withPrintForm` fills them for older cards on the board. `setPrintForm` (`POST /api/production/print-form`, production.plan) saves die / butter / colour names and an optional per-pc `formImage` (data:image only, max 12 MB).
- `js/components/ProductionModule.js`: "Printing forms" dialog per job card: per pc Die / Butter / Printing colours, artwork crop (existing ImageCropModal) / upload / remove, "Auto-crop all pcs from order artwork" (`autoCropPieces`: background from the corners, ink blobs merged when touching, small marks such as size labels dropped, read left→right / top→bottom), warning when a pc of a multi-piece tag has no own artwork. Save & print: one A4 page per pc. ODN = TGRS order running number + "_" + job card date (DD-MM-YYYY); paper "Paper #17 · Grey…" prints as "17. GREY…".
- Checked auto-crop on the owner's A2 Sons artwork: grey tag, white tag and assembled view found as three pieces, size labels left out. Tests: `server/tests/printform.test.js` (3).

## [2026-12-23] — v4.19: test punches to try payroll

- Owner asked for dummy data for existing employees from October to now.
- `server/testData.js`: `fill(ctx, {from, to})` (default 1 Oct → yesterday) takes `db.backup()` first, then for each active employee adds a punch only where none exists: skips weekly offs, holidays, approved months, days before joining / after leaving, and 1–15 days already paid. Repeatable per day (seeded): ~6% absent (no punch), 8% late 15–60 min, 5% leaving early, 3% half day, 7% overtime 1–3 h (pending approval), a few missed OUT in the current month, rest normal. Records carry `testData: true`, `punchMethod: 'Test data'`. `remove()` deletes only those. Audit `test-data-fill` / `test-data-remove`.
- `GET/POST /api/admin/test-data` (owner only). UI: "Test data" card on Payroll Rules & Holidays.
- On a copy of data: 616 punches for 10 people (1 Oct–22 Dec).
- Test: fill only empty days, no Sundays, second fill adds nothing, owner only, remove leaves real punches.

---

## [2026-12-23] — v4.18: advance given after the 15th goes to that month's 1–15 payment

- Report: ₹1,000 advance to Meet on 23 Dec showed "Cut from 16–31 Dec" and ₹0 in the December 1–15 payment, which was not paid yet. The default only looked back one period within 7 days of it ending.
- `autoPeriod(date, staffId)`: given 16th–end → that month's 1–15 payment unless already paid for the person; given 1st–7th → last month's month-end unless approved; else its own half. No longer stored on the advance: worked out each time (`fromPeriod` only when chosen, with `fromPeriodChosen`).
- `migrateAdvancePeriods()` (once, meta `advanceAutoPeriod`, run from `app.init`): drops the stored default `fromPeriod` from advances not yet cut. Checked on a copy of data with Meet's case: cut from 2026-12-A, 1–15 net 5,161.29 − 1,000.
- Edit advance: "Next payment after it" is pre-selected unless a payment was chosen.

---

## [2026-12-22] — v4.17: part payments, hold, arrears / recovery, bank sheet

- Compared with Zoho Payroll, greytHR, RazorpayX Payroll: owner picked "payments & corrections" first (no PF / ESI / PT used; pays by cash and bank).
- Salary lines (month end `run.lines[]` and 1–15 `run.half1[id]`) get `payments[]` parts `{id, date, amount, mode, ref, by, at}`; `payment` is set only when fully paid (mode joined, e.g. "Cash + Bank Transfer"). Older records with only `payment` count as one part of the full net (`paymentsOf`). Views add `paid`, `due`, `payments`, `hold`.
- `POST /api/payroll/pay` and `/half/pay` take `amount` (one person only; ≤ what is left). Advances / EMIs are recovered with the first part. `POST /api/payroll/pay/undo` and `/half/undo` take back the last part; when none is left, the advance / EMI cuts are returned (`returnAdvancesAndLoans`).
- Hold: `run.holds[staffId] = {note, by, at}` via `POST /api/payroll/hold` (reason required); blocks paying that person, "pay all" skips them; month stays "approved".
- Corrections: `POST /api/payroll/correction {staffId, forMonth, amount ±, note, month?}` stored in `adjustments[staffId].corrections` of the first open month after `forMonth`; `earnings.arrears` (+) and `deductions.recovery` (−). `setAdjustment` keeps them. `/correction/delete` while that month is open.
- 1–15 part-paid: the unpaid part is added to the month-end payment (`firstHalf.left`).
- `GET /api/payroll/bank-sheet?month=&part=half|end`: what is left, not on hold, with account name / number / IFSC / UPI (CSV made in the browser; missing details listed).
- Cash book: one Salary entry per part; the first part also carries the advance / EMI so wage cost = earned.
- UI: row "Pay" / "Payments" opens a payment panel (paid parts, amount / mode / date / reference, take back last, hold / release); status shows "₹X of ₹Y" / "on hold"; "Bank sheet" button; closed-month person window has "Arrears / Recovery — add to next salary"; payslips show arrears / recovery.
- Tests: undo returns EMI; hold blocks and is skipped by pay all; part payment limits; cash + bank parts in the cash book; bank sheet amount; arrears / recovery land in the next month and survive a bonus change.

---

## [2026-12-22] — v4.16: Android apps (uBMS and uBMS Face)

- Owner asked for installed apps, not web apps: one uBMS app showing role-based screens, and one face app only for punch IN/OUT and managing face registration. Decisions: native Android shell loading the screens from the server (updates reach phones on server restart), built on this PC, office Wi-Fi + fixed outside https, registration on a separate tablet with the same face app.
- `android/`: one Java project (no libraries), flavours `ubms` (`com.ubms.app`, opens `/`) and `face` (`com.ubms.face`, opens `/kiosk`); minSdk 29, target 35; version from `package.json` (4.16.0 → versionCode 41600). WebView with camera grant only for our own origin, file chooser, external links to other apps, cookies flushed on pause. Face flavour: screen kept on, system bars hidden, Back ignored, lock task if the device allows it.
- Server addresses: office then outside, the last one that worked first; probed at `/api/auth/me` before loading. `Pinning.java` trusts a self-signed certificate only by the SHA-256 fingerprint the person confirmed; the same pin is used for WebView SSL errors.
- `server/tls.js`: builds a self-signed RSA-2048 certificate (20 years, SAN localhost + LAN IPs) with Node crypto only (hand-written DER, no openssl). `server/index.js` serves https on `HTTPS_PORT` (default 8443, 0 = off) and prints the app check code (first 16 hex digits of the fingerprint).
- `js/native.js` (loaded by index, staff, kiosk, face-register; inert in browsers): `window.print` → Android print; `window.open('')` popups → hidden iframe printed through `uBMSNative.printHtml`; blob/data downloads → `saveFile` into Downloads/uBMS; other-origin `window.open` → outside app.
- `face-register.html` + `js/faceRegister.js`: tablet screen for `face.enroll` logins — to register / registered / all, search, consent, 5 guided samples, look-alike warning with "Save anyway", delete; asks a temporary password to be changed first. `kiosk.js` sends `face.enroll` logins there; on the app, holding the clock 3 s opens app settings (optional PIN).
- `js/app.js`: inside the uBMS app, staff whose permissions are only self/production/handwork entries are sent to `/staff`.
- `build-apk.bat`: finds JDK 21 and the SDK, makes the signing key once (`android/keystore/`, gitignored), builds both release APKs (R8) into `apk/`.
- Tests: `server/tests/tls.test.js` (certificate valid, kept between starts, serves https with the same fingerprint, `/face-register` and `/js/native.js` served). Checked in a browser: kiosk login → registration, password change, consent, camera step, and the bridge (print, popup print, CSV save, outside link) with a stand-in `uBMSNative`. Not yet tried on a real phone.

---

## [2026-12-22] — v4.15: server restarts itself after a crash

- Report: on the owner's PC the server printed "uBMS server running", then the window showed "Press any key to continue" (node had exited) with no error, and localhost:8080 could not be reached. v4.14 runs normally here (pages, APIs, first backup), so the cause is local to that PC and is still unknown.
- `server/index.js` is now a small supervisor: it runs the server as a child (`UBMS_WORKER=1`) and restarts it 3 s after an unexpected exit, logging the exit code (also in hex, for Windows crash codes like 0xC0000005) to `server-data/server-log.txt`. It gives up after more than 5 exits in 2 minutes. Exit 0 (Ctrl+C) and exit 3 (port in use, Node too old) are not restarted. `UBMS_NO_SUPERVISOR=1` runs the server directly.
- The worker writes uncaught errors (with stack) and each start (version, Node version) to the same log.
- `start-ubms.bat`: when stopping an old server on the port, also stops its supervisor.

---

## [2026-12-04] — v4.14: salary paid in two parts (1–15 and month end)

- Periods: `YYYY-MM-A` = days 1–15, `YYYY-MM-B` = 16 to month end. `payroll_runs[month].half1[staffId]` holds the paid 1–15 line (frozen, with `earned` and `payment`).
- `staffMonth(..., { half: true })` counts days 1–15 only, no bonus / other deduction / EMI. Full-month mode subtracts `firstHalf.earned` before advances and EMI, and returns `firstHalf`; `net` is the month-end amount. The EMI cap is still 50% of the whole month's pay.
- Advances: `fromPeriod` (stored on create; old `fromMonth` = that month's B). Default: the previous period if the advance was given within 7 days after it ended and it is still unpaid, else the advance's own period. `advancePeriod(a)` moves past closed periods (month approved, or 1–15 already paid for that person). `GET /api/advances` adds `cutFrom`.
- `GET /api/payroll/half`, `POST /api/payroll/half/pay` (from the 16th, month not approved; recovers advances with `recoveries[].period = 'A'`; missed punch in 1–15 blocks that person), `POST /api/payroll/half/undo` (puts the advance cuts back).
- Cash book: 1–15 payments are Salary entries "(1–15)". Full & final settlement subtracts what was paid for 1–15.
- UI: Monthly Payroll switch (opens on the 1–15 payment after the 15th, else last month's month end), "Paid 1–15" column, payslips / staff phone / Payroll Reports show "Paid for 1–15"; advances "Cut from salary payment" lists periods ("16–30 Nov 2026").
- Tests: 1–15 amount, advance cut there, no EMI, month end = full − first half, undo; default advance period.

---

## [2026-12-03] — v4.13: warn when the server needs a restart

- The owner's "Cut from salary of" choice did not stick: the page files were new but the server process was the one started before the update, so it ignored `fromMonth`. (Checked on the current server: an advance dated 3 Dec set to November is cut in November.)
- `GET /api/version` (no login): `{ running, onDisk, restartNeeded }` — the version the server started with vs. `package.json` now. `js/app.js` shows a red notice when a restart is needed, or when the server is too old to have this route; the footer shows the running version.

---

## [2026-12-03] — v4.12: choose which salary an advance is cut from

- Why Meet's ₹2,000 advance (given 3 Dec) did not show in November payroll: advances were counted from the month they were given in (December). "Paid so far" counts salaries paid, not advances, so it stays ₹0 until November salaries are paid.
- `advances.fromMonth` (optional, `YYYY-MM`): `payrollEngine.advanceMonth(a)` = chosen month (or the advance's own month for older records), moved forward past approved months. An advance is counted only in that one month, so a December preview does not repeat an advance that November is cutting; cuts sitting in an approved-but-unpaid month are taken off later months' amount due. Approved months cannot be chosen (409); a bad month is 400.
- Loans & Advances: "Cut from salary of" on New salary advance (default previous month while it is open) and Change advance; "Cut from" column.
- Test: an advance dated next month with `fromMonth` = this month is counted here and not next month; without it, next month.

---

## [2026-12-03] — v4.11: staff search on every page, no expandable banner

- `StaffSearch` now used in Daily Attendance (Add punch, replaces `manualStaffSelect`), Leave & Requests (Enter leave), Change History (new `allLabel="Everyone"` option), Payroll Reports (One employee) and Handwork (karigar pickers). Production machine-operator pickers (short per-machine lists) left as dropdowns.
- `AdminPortal.js`: removed `bannerMinimized`, the Expand / Minimize buttons and the full "Enterprise Operations Control" hero banner; only the compact tab bar remains.

---

## [2026-12-03] — v4.10: edit / delete advances, staff search

- `POST /api/payroll/advances/update` and `/api/payroll/advances/delete` (`payroll.manage`): refused with 409 once any part is recovered, or while an approved, unpaid payroll month already cuts the person's advance. Audited as `advance-edit` / `advance-delete` ("Salary advance changed / deleted"); the generic delete row is hidden from Change History.
- Loans & Advances: Edit and Delete buttons on each advance that can still be changed; "Change advance" window.
- New shared `StaffSearch` (in `Modules.js`): type part of a name or role, arrow keys + Enter or click to pick. Used for New salary advance, Change advance and New staff loan.
- Test: change person/amount/date, delete, 404 after delete, 409 once recovered.

---

## [2026-12-03] — v4.9: no piece work in payroll, auto-save, advance owed shown

- `server/payrollEngine.js`: handwork piece work (`payroll.pieceRateLedger`) is no longer added to payroll; `earnings` is now `{ base, overtime, bonus, gross }`. Removed the Piece work row from the person's month, payslip print, staff phone payslip, My Payslip, Payroll Reports and the CSV; `settlement.js` no longer copies it. Handwork entries still write the ledger and labour cost.
- Auto-save (`useAutoSave` in `PayrollModule.js`): the person's month adjustments, Payroll Rules and Holidays save about a second after the last change (and straight away if the window is closed first). Save buttons removed.
- Why an advance seemed missing: an advance is cut only as far as that month's pay allows; the rest waits for later months. In a month that is still running (pay so far ₹0) nothing could be cut, and the table showed "—". The Advance and EMI columns now show "of ₹X owed / due" when not all of it can be cut.
- Test updated: handwork entries no longer appear on the payslip.

---

## [2026-12-03] — v4.8: Attendance & Payroll pages cleaned up

- Every Attendance & Payroll page checked. Titles shortened and made plain (Daily Attendance, Shifts, Staff loans, New staff loan, Loan history, Recognition report, One employee); long descriptions cut to one line.
- Removed boxes that repeated information: stat cards on Daily Attendance, Staff loans, Employees and Face Punch; the six report cards on Payroll Reports became buttons.
- Removed all emojis and symbol icons (light bulb, money, scroll, sun, calendar, tick, cross, pencil); the GPS tick is gone (QR/GPS punch was removed in 4.6). Modal close is a plain ×.
- Empty states added for Daily Attendance ("No punches for …") and Staff loans.
- Change History: "1 person" instead of "1 people".
- `index.html` cache versions bumped to 4.8 (the Pay button change was hidden by the old cached script).

---

## [2026-12-03] — Pay salary per person

- Monthly Payroll: after *Approve & lock month*, every unpaid row with a net salary has a **Pay** button. It opens the payment form for that person only (mode, date, reference) and pays their net salary; advances and EMIs for that person are recovered and the entry goes into the cash or bank book on that date. The bulk button is renamed **Pay all unpaid**. The month shows *paid* once everyone is paid.
- `POST /api/payroll/pay` with `staffIds`: an empty list is refused (400), and paying someone already paid is refused (409).
- Test: pay one person in cash, refuse a second payment, then pay the rest by bank.

---

## [2026-12-03] — Restart replaces the old server

- `start-ubms.bat` stops a uBMS server that is still running on the same port (a node `server\index.js` or PowerShell `server.ps1` process only) before starting the new one, so updating by double-click no longer fails with `EADDRINUSE`.
- `server/index.js`: if the port is still busy, prints a plain message instead of a stack trace.

---

## [2026-12-03] — Version 4.7

### 🎨 Header & footer
- Removed the order buttons from the header (`Header.js`, `canPlaceOrder`/`onNewOrderClick` props dropped), the admin tab bar and expanded banner (`AdminPortal.js`) and the customer tab bar (`CustomerPortal.js`).
- Header: transparent on the page background (`#ECEAE4`, blurred when scrolled) instead of a white strip with a border; dark rounded logo tile and round user pill like the dashboard's top row.
- Footer: no separate band; sits inside the page width with a thin divider and one white pill for version and signed-in user.

---

## [2026-12-03] — One-click update

### 🔄 start-ubms.bat updates itself
- New `update-ubms.bat`: if this folder is a git copy on `beta` or `main` with no locally changed tracked files, runs `git pull --ff-only origin <branch>` and prints the new version; otherwise explains why it skipped. Never stops the server from starting.
- `start-ubms.bat` calls it before starting the server. To update, close the server window and double-click `start-ubms.bat` again. Both files run inside one `( )` block so a pull that replaces them mid-run is safe.

---

## [2026-12-03] — Version 4.6

### 🗑️ QR punch removed completely
- Removed **QR Punch Setup** (`punch_qr`), the gate QR screen (`gate.html`, `js/gate.js`, `/gate`, `/punch`), the printed QR, phone QR scanning in the staff app, and the QR fallback on the face kiosk.
- Server: removed `POST /api/punch`, `GET /api/punch/qr`, `GET /api/punch/static-qr` and the QR token / GPS code in `server/payroll.js`. Saved QR sites and their secrets are deleted from settings on start. `recordPunch` (used by the face kiosk) is unchanged.
- Removed `lib/qrcode.js` and `lib/jsQR.js`. The staff app's Punch tab now shows today's punches and says to punch at the gate tablet.
- Test: the QR punch test is replaced by one that checks the QR endpoints are gone and covers in/out toggling and the payslip through `recordPunch`.

### 🧭 Grouped tabs, duplicates removed
- Top tab bar shows section headings; a section never splits across lines. Attendance & Payroll: **Attendance** (Daily Attendance, Leave & Requests, Overtime Approvals) · **Payroll** (Monthly Payroll, Payroll Reports, Loans & Advances) · **Staff** (Employees, Change History) · **Setup ▾** (Shifts, Payroll Rules & Holidays, Face Punch). Billing: **Bills** · **Payments**.
- **Setup** section (Shifts, Payroll Rules & Holidays, Face Punch) is one **Setup ▾** dropdown button (`menuSections` on a nav group, `TabMenu` in `AdminPortal.js`); the Attendance & Payroll bar now fits on one line.
- **Face Punch Report** tab merged into **Face Registration**, renamed **Face Punch**: registration and recognition settings on top, "How well it is working" report below. The old `face_report` key opens the same page.
- **Attendance Dashboard** merged into **Daily Attendance** (summary cards on top of the punch register); its shift-coverage block and live feed (both repeated elsewhere) removed.
- **Salary Advances** and **Staff Loans & EMI** merged into one **Loans & Advances** page.
- **Shifts** page: removed the Employee Shift Assignment Matrix (shift is set in Employees → Details) and the Add Employee buttons.
- Removed the repeated "Attendance" banner (Employees / Grant Loan buttons) and the old Add Employee modal; new people are added only from Employees.

---

## [2026-12-03] — Remove old mobile punch simulator

### 🗑️ Removed
- Removed the old **Android App & Terminal** simulator tab (`mobile_punch_terminal`): Face Scan, Geofence and Karigar QR job-move punch simulators, the `handleSimulateMobilePunch` handler and its routing in `js/data.js` / `AdminPortal.js`. The v4 face kiosk, phone app and QR Punch Setup are unchanged.

---

## [2026-12-03] — Version 4.5

### 📦 Orders
- **Bulk actions update every order**: saves in a row (bulk approve / reject / move, receipt + invoice) now build on the latest list (`js/app.js` refs). Before, each save started from the list as last rendered, so the sync diff reverted the earlier orders and only the last one kept its change.
- **Review modal**: the Dori rate is loaded from the item (it kept the previous order's value); saving keeps the order's discount, GST and shipping (it set total = subtotal, dropping GST); multi-item orders show that only item 1 is reviewed.
- **Status shortcuts**: row and bulk dropdowns offer only pending / approved / rejected / cancelled moves; production, ready-to-dispatch, dispatched and delivered come from the workflow. `server/access.js` refuses `shipped` / `delivered` through `/api/sync`, so every dispatch has its dispatch record and auto bill.
- **Customer order edit** keeps items 2+ of the order, its GST/discount, and fastener rates the factory set (unless the fastener itself is changed).

### 💳 Billing
- **Create Invoice** bills the customer chosen on that screen (it used the Place Order screen's customer) and hides items already on an invoice or an auto bill (`findInvoiceForItem`); lines carry `sourceItemIndex`. Form clears after saving; no fake phone/email on bills.
- **Numbering**: `INV-YYYY-NNN` and `PAY-YYYY-NNNN` follow the current year and continue the series (receipt numbers were random and could repeat).
- **Payment In**: checks the bill belongs to the customer and is final; an amount above the balance is saved as a second receipt on account (the excess was lost before).
- **Draft bills** (`status: draft`) are left out of the general ledger, outstanding ledger, dashboard invoiced/outstanding, invoice list/register and Payment In until finalized.
- **Auto bill on dispatch** carries the order's share of its discount and the GST rate the order was booked with; **finalize** keeps any amount already received and accepts a discount (editable in Auto Bills to Review).
- **Invoice Register** links lines to their order through `adminOrderIds` / `sourceOrderId` (customer order IDs never matched before).
- **Printed bill** shows discount, GST rate, amount received and balance due.

### 🧪 Testing
- `server/tests/billing.test.js` (3 tests): discount/GST on auto bills, finalize keeps receipts, dispatched/delivered only through Dispatch; 50 tests in total.

---

## [2026-12-03] — Version 4.4

### 🏭 Job cards and shop floor
- **One job card per order item**, numbered `JO-0001`, `JO-0002` … (no customer code; numbers are never reused). Each pc of a multi-piece tag is its own production record (`JO-0001-P1`, `-P2`) and is cut, printed and punched separately.
- **Wastage** 200 tags per full 5,000, minimum 200, on each pc; sheets = (qty + wastage) ÷ ups, can be overridden. Stock warning when the paper stock is short. Repeat orders prefill ups/colours from the last job of the same item code.
- **Cutting**: one tap "Mark cut". **Printing / punching**: the operator taps Start, picks the helpers (staff busy on another running job cannot be picked; minimum crew from Settings), then End and enters sheets printed/punched. Start → end time × crew hourly cost goes into the Costing Register. Only the operator who started (or a supervisor) can end.
- **Helpers** see the job they are working on in the phone app while it runs.
- **Hold / resume / cancel** (with reason) per job card; a cancelled item can get a new job card. Printable job ticket.
- Old "Start Production" modal (sheet allocation, cycles, operator names) replaced by the short form; the production floor's browser timer is replaced by server-side start/end. Manual entry is kept for corrections.

### 🧵 Handwork, dispatch, billing
- Handwork batch appears once **all pcs** of an item are punched; the manager **assigns one karigar** per item; only that karigar enters **tags made** (phone). Piece wages, handwork costing and the bill use that number.
- Items **without dori/plastic** skip handwork; their tags made = sheets punched × ups (the lowest pc), e.g. 5,150 from a 5,200 run, and that is the dispatch and bill quantity.
- **Per-item dispatch**: a finished item can be sent before the rest of its order; the order shows Dispatched when every item has gone.
- Draft bill quantity = tags made; the bill is flagged (`qtyAlert`) and shown in red when tags made exceed order + wastage (e.g. more than 5,200 for 5,000).

### 🧪 Testing
- **Test user dropdown** on every screen (office and phone), owner only, on/off in Settings → Testing. Switching acts with the chosen user's rights; switching back to the owner restores the owner session.
- Dummy staff: Dilip (cutting), Raju and Vikram (helpers), Sunita (karigar).
- `server/tests/jobs.test.js` (11 tests); 47 tests in total.

---

## [2026-12-03] — Version 4.3

### 👥 Employees, leave and settlement
- **Employees** screen: joining date, phone, department, shift, bank account (IFSC checked) and UPI; **salary history** with effective dates — the payroll engine now pays every day at the salary in force that day (a raise from the 16th is paid half-and-half; switching daily ↔ monthly works mid-month). Production costing uses the same dated hourly rate.
- **Leave management**: leave types and yearly quotas (Paid 12, Sick 6, LWP unlimited by default; April–March year), pro-rated for people who join during the year; staff request leave from their phone; HR approves/rejects (with reason) or enters leave directly; approved leave is written to attendance; balances per person.
- **Punch corrections**: staff who forgot to punch OUT see a reminder in the phone app and on the kiosk the next morning, send the time to HR, and HR approves with one tap.
- **Full & final settlement**: wages from the last paid month to the last working day, optional leave encashment, additions/deductions, whole loan balance and advances recovered; confirming disables the login, deletes face data, closes loans, excludes the person from later payroll, posts to the cash/bank book and P&L; printable settlement letter.
- **Change History**: every change to attendance, salaries, leave, OT, advances, payroll months and settlements, including edits made on the older attendance screens.
- **Sandwich rule** setting (off by default).

### 🧹 Clean-up
- Removed from the old attendance screens: salary "Disburse" buttons and pending-payroll queue (they bypassed Monthly Payroll and the accounts), Payroll & Compensation register, old Monthly Reports, Android app simulator, duplicate tab bar and the "Add New Employee" form (now in Users & Access with login). The attendance dashboard now counts **today only** (it counted every day ever recorded).
- Offline stylesheet rebuilt for the new screens.
- `server/tests/hr.test.js` (7 tests); 36 tests in total.

---

## [2026-12-03] — Version 4.2

### 📊 Payroll reports
- New **Payroll Reports** tab (`js/components/PayrollReports.js`) built on the payroll engine, so every number matches Monthly Payroll:
  - **Employee Monthly Report**: day-by-day register plus full pay calculation, with signature lines on print.
  - **Late & Overtime**: per employee late days/minutes/cut, early leaving, OT pending/approved/rejected and OT pay; optional day-wise list.
  - **Loans & Advances**: principal, EMI, repaid, balance, EMIs left, expected end month, EMI history per loan; open advances.
  - **Muster Roll**: everyone × every day (P / ½ / A / WO / H / L / LWP / M) with totals, printed landscape.
  - **Salary Payment Sheet**: net pay with signature column for cash payment.
  - **Yearly Summary**: month-by-month per person for any range (defaults to the financial year) — net, gross, paid days, absences, late minutes or OT hours. New endpoint `GET /api/payroll/range`.
- Every report: Excel (CSV) and Print / PDF (clean printable page with the company name).
- The old Monthly Reports tab (separate, older calculation) is replaced.

---

## [2026-12-03] — Version 4.1

### 🙂 Face punch kiosk
- `/kiosk` for the gate tablet: on-device face recognition with face-api (MIT, `lib/face`, offline); needs one face in the circle, the same match over 3 frames, a clear lead over the next-closest person, and a blink or small head turn; then shows **IN ✓ / OUT ✓** with name and time; 90-second repeat lock; QR backup in the corner; wake lock and full screen.
- Dedicated **gate tablet login** (role `gate_kiosk`, permission `kiosk.use`): can only fetch face data and punch; cannot see orders, payroll or accounts.
- **Face Registration** screen: consent text and checkbox, 5 guided samples, checks that all samples are the same person and warns when a face is very close to someone already registered; delete face data. Only 128-number descriptors are stored.
- Snapshot (240 px JPEG) saved with every face punch, deleted after 90 days; **Face Punch Report** with first-try %, confidence per person, unrecognised/blink failures per day and snapshot viewer.
- Server checks the reported match against the strictness settings and requires the blink when it is switched on.
- Detection tries several image scales (320/224/416) because a close face was missed at the single 416 scale during testing.

### 💵 Payroll engine (`server/payrollEngine.js`)
- Every day classified from punches and HR corrections: present, half day, absent, weekly off, holiday, paid/unpaid leave, missed OUT, at work.
- Agreed rules: monthly salary ÷ days in month with Sundays & holidays paid; exact late minutes (after grace) and early-leaving minutes cut at the hourly rate; overtime after 30 min extra in 30-min steps at 1× hourly, paid only when approved (Sunday/holiday work all overtime); forgotten OUT punch must be fixed by HR before approval.
- Salary advances recovered in full (remainder carried over); loan EMIs capped at 50% of pay with "skip this month"; bonus and other deductions per person.
- Month close: approve & lock (attendance edits refused for that month) → mark paid (advances and loans updated, salary entries in cash/bank book) → payslips on staff phones; owner can reopen before payment.
- Production costing now uses the same hourly rate (salary ÷ days in month ÷ shift hours).
- Screens: Monthly Payroll, Overtime Approvals, Salary Advances, Payroll Rules & Holidays; "My pay" on desktop and phone shows the new payslip. The old Payroll & Compensation tab is replaced.
- Accounting: salaries come from paid payroll months (piece wages not counted twice), advances and staff loans appear in the cash/bank book.
- `server/tests/payroll.test.js`: 9 tests with exact rupee checks for the rules, month close and the kiosk.

---

## [2026-12-01] — Version 4.0

### 🔐 Real backend, logins and role-based access
- **Node.js + SQLite server** (`server/`) replaces `server.ps1` + JSON files. No npm install needed (Node 22.13+ has SQLite built in). On first run all `data/*.json` files are imported into `server-data/ubms.db` (the broken `inventory.json` `{value, Count}` shape is handled).
- **Logins** for every staff member and customer are created on first run with temporary passwords (`server-data/FIRST_LOGIN_PASSWORDS.txt`); everyone must set their own at first sign-in. Passwords hashed with scrypt; HttpOnly session cookie; lockout after 8 failed attempts; cross-site write protection header.
- **10 roles** (`server/roles.js`): owner, manager, accountant, sales, production supervisor, operator, handwork supervisor, karigar, dispatch, staff, plus customer. Menus are filtered per role (`js/data.js`) and the server checks every read and write (`server/access.js`). Customers receive only their own orders (without internal notes), finalized bills and payments.
- **No more lost saves**: the browser now sends only changed fields per record (`/api/sync`); the server merges them into the latest version inside a transaction. Creating a record whose number already exists is refused.
- `DataService.createOrder` was referenced by the order studios but never defined; it now calls `/api/orders/create`, which issues the sequential `TGRSnn-ORD-YYYY-ABCnn` / `ABCnn` IDs on the server.
- The `data/` folder and the database are no longer served to the browser.
- Persona switcher removed from the header and sidebar; replaced by an account menu (change password, sign out) and a phone menu.

### ⚙️ Automated order flow
- `server/workflow.js` works out each order's stage after every change: Approved → Paper Cutting → Printing → Punching → Handwork (only items with dori/plastic) → Ready to Dispatch → Dispatched → Delivered. Stage moves are written to the customer timeline.
- Handwork batches are created automatically when all job cards of an item finish punching.
- Dispatching an order creates a **draft bill** with the dispatched quantity, order rate and item image (Billing → Auto Bills to Review); finalizing makes it visible to the customer.
- Customer order register shows a stage bar; new **Live Order Pipeline** board for staff.
- Job cards now record `itemIndex`; "Start Production" opens the new Production Floor.

### 🏭 Production, handwork and costing
- **Production Floor**: entries per step with crew (minimum crew per step: cutting 1, printing 3, punching 2; supervisor override with reason), start/finish time or start/stop timer, good and waste sheets (waste can be calculated automatically). Cutting deducts paper sheets from the catalog.
- **Production Costing Register**: paper (sheets × sheet rate) + other material + labour (hours × sum of crew hourly cost, from each person's monthly salary / working days / shift hours, or daily wage / shift hours). Per job and per order, CSV export.
- **Handwork**: pieces per karigar, piece rates from settings, wages mirrored to the payroll piece-rate ledger. **Handwork Costing Register** kept separate from production cost.

### 💰 Accounting
- Overview & P&L, expenses (15 categories), vendors and supplier bills with payments (paper lines linked to a catalog add stock and can update the sheet rate), cash & bank book with opening balances, profit per order, GST summary.

### 📱 Staff phone app and QR punch
- `/staff`: installable phone app (manifest + service worker), plain JavaScript for speed. Punch by scanning the factory QR (BarcodeDetector or jsQR), own attendance and pay for this and last month, production and handwork entries for those roles.
- `/gate`: QR that changes every 30 s (HMAC token valid ~2 min); location checked against the factory position and allowed distance; optional printable fixed QR. Punches fill the existing daily attendance register (check-in/out, hours, overtime, late, half day).

### 🧰 Other
- `css/tailwind.css` built from the code so pages stay styled without internet (Tailwind CDN still used when online).
- `start-ubms.bat`, `start-tunnel.bat` (Cloudflare quick tunnel), `server.ps1` now starts the Node server; daily database backups (14 kept) and "Back up now".
- `npm test`: 19 end-to-end tests covering roles, concurrency, the full order flow, costing, handwork, dispatch/billing, QR punch, accounting and user management.

---

## [2026-11-21] — Version 3.11

### 💰 Unified Outstanding Ledger: Unpaid & Partial Bills, Payments on Account & Net Settlement
- **Complete Accounts Receivable & Payments on Account Unification**:
  - Upgraded [`computeOutstandingLedger(customerId, invoices, payments)`](file:///e:/Projects/Ubms/js/data.js) in `js/data.js` to process and categorize all receivables and on-account receipts:
    - **Unpaid Bills**: Invoices with `paidAmount === 0` and `balanceDue > 0`.
    - **Partially Paid Bills**: Invoices with `paidAmount > 0` and `balanceDue > 0`.
    - **Payments on Account**: Unallocated receipts / advance payments made directly on account (`invoiceId` = `General Account`, `On Account`, `Advance`, `N/A`, etc.).
  - Computed Net Outstanding balance (`netOutstanding = totalBillsDue - totalPaymentOnAccount`), dynamically handling both Net Payment Due and Net Credit / Advance positions.
- **Customer Portal Outstanding Ledger UI**:
  - Implemented 4 high-density KPI cards in [`CustomerPortal.js`](file:///e:/Projects/Ubms/js/components/CustomerPortal.js):
    1. **Net Outstanding**: Shows dynamic position badge (`Credit Balance` vs `Payment Due` vs `Settled`), net balance (e.g. `₹24,335.00 (Cr)` in emerald), and subtext comparison `Gross Bills: ₹... • Advance: ₹...`.
    2. **Unpaid Bills Due**: Gross pending bill total with breakdown counters (`1 Unpaid • 1 Partial Paid`).
    3. **Payment on Account**: Total unallocated receipts / advance payments logged on account.
    4. **0-30 Days Aging (Current)**: Aging tracker with 31d+ overdue subtext.
  - Added interactive filter pills (`All`, `Unpaid Bills`, `Partial Paid`, `Payment on Account`) with real-time record count counters.
  - Upgraded breakdown table with columns: `DOC / REF NO`, `TYPE & STATUS`, `DATE`, `DUE DATE`, `TOTAL AMOUNT`, `PAID / ADJUSTED`, `BALANCE DUE / (CREDIT)`, and `ACTION`.
  - Color-coded balance effects: bills show positive pending debit (`₹17,110.00` in rose), and payments on account show credit reduction (`-₹50,000.00 (Credit)` in emerald).
  - Added **Net Outstanding Settlement Summary** footer row summarizing Gross Bills Due, On Account Credit, and Net Amount Payable / In Advance.
  - Synchronized header balance badge to display `Advance: ₹... (Cr)` or `Due: ₹...`.
- **Admin Portal Parity**:
  - Upgraded `globalOutstanding` calculation in [`AdminPortal.js`](file:///e:/Projects/Ubms/js/components/AdminPortal.js) to accept `payments`, extract payments on account per customer party, and calculate net balances.
  - Enriched Admin Outstanding Ledger with identical 4 KPI cards, party summary cards, filter pills, and unified breakdown table.
- **Automated Verification**:
  - Verified Customer and Admin views with automated headless Edge CDP tests, generating verified screenshots [`customer_outstanding_ledger_verified.png`](file:///C:/Users/Meet%20Thakkar/.gemini/antigravity/brain/c7ab523d-f78f-4d13-a4bf-59856a7fe5e8/customer_outstanding_ledger_verified.png) and [`admin_outstanding_ledger_verified.png`](file:///C:/Users/Meet%20Thakkar/.gemini/antigravity/brain/c7ab523d-f78f-4d13-a4bf-59856a7fe5e8/admin_outstanding_ledger_verified.png).

---

## [2026-11-21] — Version 3.10

### 🏷️ Edit Manufacturing Order Studio Parity & Server Multi-Byte Stream Reliability
- **Complete Feature Parity for "Edit Manufacturing Order" Modal**:
  - Upgraded the Customer Portal's Edit Order modal in [`CustomerPortal.js`](file:///e:/Projects/Ubms/js/components/CustomerPortal.js) to match the rich modern options of the Place Order studio:
    - **Paper Catalog Combobox**: Integrated `PaperCatalogCombobox` displaying all 30 preserved sheet catalogs with live search by code, name, GSM, and finish.
    - **Product Size (L x B)**: Replaced legacy material dropdown with explicit Product Size dimensions input (`50 x 90 mm`, `55 x 110 mm`, etc.).
    - **Piece Composition & Format Switching**: Added Piece Composition selector supporting `1 PC (Single Tag)`, `2 PC (2-Piece Tag: Base + Upper)`, and `3 PC (3-Piece Tag: Base + Middle + Upper)`.
    - **Multi-Piece Layer Configuration**: Full card layer editing with individual `PaperCatalogCombobox` and Product Size for each card (`1st Pc (Base Pc)`, `2nd Pc (Upper Pc)` / `2nd Pc (Middle Pc)`, `3rd Pc (Upper Pc)`), including `+ Add 3rd Piece` and `× Remove` actions.
    - **PU Leather Engineering**: Segmented selector for PU Origin (`Indian PU` vs `Imported PU`), Thickness Gauge dropdown (`1.2 mm`, `1.8 mm`, `2.2 mm`), and Patch Finished Size input.
    - **Handwork Fasteners**: Upgraded Dori (String) and Barcode Plastic controls to 3-button segmented selectors (`[ None ]`, `[ Regular ]`, `[ Custom ]`) with clean spacing, custom specification text inputs, and decoupled piece rates (₹0.40 custom dori, ₹0.15 custom plastic).
    - **Commercials & Notes**: Live calculation of Order Total card from Quantity and Rate per Pc, plus Packaging Instructions / Special Production Notes.
    - **Artwork Management**: Artwork upload file input with thumbnail preview and clear/replace option.
  - Initialized all edit state fields correctly in `handleOpenEditModal` to parse existing order cards, dimensions, fastener types, and PU attributes.
  - Structured `handleSaveOrderEdits` to reconstruct complete item objects (`cards`, `catalogId`, `catalogCode`, `isMultiCard`, `dimension`, `doriRate`, `plasticRate`), preserving full order fidelity when saved.
- **Server HTTP POST Multi-Byte UTF-8 Stream Reader Fix**:
  - In [`server.ps1`](file:///e:/Projects/Ubms/server.ps1), resolved a hanging connection / connection reset bug when processing large POST request bodies containing multi-byte UTF-8 characters (such as currency symbol `₹`).
  - Switched from character-count chunk reading to true UTF-8 byte-length tracking (`$bytesRemaining -= [System.Text.Encoding]::UTF8.GetByteCount($chunk)`), ensuring exact byte matching with `Content-Length`.
- **Automated Verification**:
  - Verified modal rendering and editing with headless Edge CDP automation, capturing screenshot [`customer_edit_modal_upgraded.png`](file:///C:/Users/Meet%20Thakkar/.gemini/antigravity/brain/c7ab523d-f78f-4d13-a4bf-59856a7fe5e8/customer_edit_modal_upgraded.png).

---

## [2026-11-04] — Version 3.9

### 💼 PagarBook Engine: Instant Punch Editing, Staff Loans & Advance EMIs, Monthly Reports, and Daily/Monthly Shift Types
- **Instant Click-to-Edit Punch Time in Daily Register**:
  - Implemented inline click-to-edit interface directly on `Check-In` and `Check-Out` cells in [`AttendancePayrollSection.js`](file:///e:/Projects/Ubms/js/components/AttendancePayrollSection.js).
  - Clicking on any timestamp opens an inline editor with Enter key save and Cancel shortcuts.
  - Automatically recalculates net working minutes, standard hours (8h), overtime hours (`hoursWorked - standardHours`), late marks (against shift start + grace window), and half-day thresholds.
- **Staff Loans & Advance EMI Management**:
  - Added dedicated **Staff Loans & Advance EMI Ledger** sub-view (`staff_loans`).
  - Allows granting loans and advances to staff with reason, disbursal date, principal amount, and monthly EMI installments.
  - Automatic Payroll Deduction: When disbursing salaries in `payroll_register` or `attendance_dashboard`, active loan EMIs are automatically deducted from net payable, logged in the loan repayment ledger, and subtracted from outstanding balance.
  - Included manual EMI collection modal and detailed repayment history ledger per employee.
- **Month-Wise Employee Attendance, Late Marks & Overtime Reports**:
  - Added dedicated **Monthly Reports** sub-view (`attendance_reports`).
  - Month and Employee selectors with high-density KPI metrics: Working Days, On-Time Days, Late Arrival Marks, Overtime Hours Logged, Overtime Pay Earned, and Approved Leaves.
  - Detailed employee-by-employee monthly breakdown table with punctuality percentages (`On-Time Days / Present Days * 100`).
  - PagarBook-style **31-Day Visual Attendance Calendar Sheet** modal displaying color-coded day chips (Present, Late, Half-Day, Overtime, Absent, Weekly Off) for every day of the month.
- **Prominent "+ Add New Employee" Modal**:
  - Added primary `+ Add New Employee` action buttons across header banner, Shift Management, and Daily Punch Register.
  - Comprehensive enrollment modal capturing Full Name, Role, Employee Classification (`Office Staff`, `Machine Operator`, `Karigar`), Department, Wage Calculation Type, Base Wage / Salary, Assigned Shift, and Overtime Rate.
  - Synchronously updates company team directory (`users.json`), payroll staff directory (`payroll.json`), and creates initial punch record.
  - Resolved `ReferenceError: onUpdateUsers is not defined` by adding `onUpdateUsers` prop to [`AdminPortal.js`](file:///e:/Projects/Ubms/js/components/AdminPortal.js) and passing it down from [`app.js`](file:///e:/Projects/Ubms/js/app.js).
- **Shifts of Two Types: Daily Basis vs Monthly Basis (PagarBook Rules)**:
  - Shift definitions and staff profiles now support explicit calculation basis:
    1. **Monthly Basis**: Salaried personnel whose base compensation is pro-rated across working days in the month (`(monthlySalary / workingDays) * presentDays`).
    2. **Daily Basis**: Machine operators and daily workers whose compensation is calculated strictly per day present (`dailyWage * presentDays`).
    3. **Piece-Rate Basis**: Artisans and Karigars whose compensation is calculated per finished tag (`ratePerTag * completedPieces`).
  - Master shift cards display prominent type badges (`☀️ Daily Basis` vs `📅 Monthly Basis`).
  - Define New Shift modal includes wage basis radio selector.

---

## [2026-11-04] — Version 3.8

### 🔒 Mandatory Order Approval Prerequisite Before Production Start
- **Removed "Start Production" Button from Unapproved Orders**:
  - Implemented strict business gate: orders must be approved before production can start.
  - In Admin Order Register (Table View):
    - Removed `[ Start Production ]` button from all pending / unapproved orders.
    - Pending orders exclusively render `[ 👁 Review Order ]`, `[ ✓ Approve ]`, and `[ Reject ]`.
  - In Admin Order Register (Kanban View):
    - Removed `[ Start Production ]` button from cards in the `Pending` column. Cards in `Pending` render `[ Review ]`, `[ Approve ]`, and `[ Reject ]`.
    - Only cards transitioned to the `Approved` column render the `[ Start Production ]` button.
  - In Order Review Modal:
    - For unapproved orders, the modal action row now presents `[ Close ]`, `[ Save Rates ]`, and `[ ✓ Approve Order ]`.
    - The `[ Start Production → ]` button is completely hidden until the order is approved.
- **Decoupled Order Approval Workflow**:
  - `handleApproveOrder` now cleanly sets order status to `'approved'` with an emerald status badge and timeline event ("Order Approved by Admin. Ready for production scheduling.").
  - Once approved, the `[ ▶ Start Production ]` button dynamically unlocks and renders on that order in Table and Kanban views.
  - Clicking `Start Production` on an approved order launches the Sheet Allocation & Job Card Creation modal (`prodModalOrders`), which moves the order to `'in_production'` only after operator assignments and sheet calculations are confirmed.
- **Production Guardrails**:
  - Added programmatic safety check in `handleOpenMoveToProduction` to reject any unapproved orders.
  - Added approval validation in `Bulk Start Production` to require all selected orders to be approved before opening the production modal.

---

## [2026-11-03] — Version 3.7

### 🏷️ Fastener Rate Decoupling on Order Forms & Comprehensive Admin Order Review Workflow
- **Hidden Fastener Rate Badges on Order Placement**:
  - Removed all rate badges and currency labels (`(+₹0.20)`, `(+₹0.10)`, `Reg. ₹0.20`, `Reg. ₹0.10`) from the `HANDWORK FASTENERS & ATTACHMENTS` section on both Customer and Admin Place Order consoles.
  - Trim toggle buttons redesigned cleanly as `[ None ]`, `[ Regular ]`, and `[ Custom ]` with generous touch padding.
  - Trim selection subtitles simplified to display status only (`None`, `Regular`, `Custom`) without distracting rate numbers.
  - Production Job Ticket summary card updated to display `Dori: Regular | Plastic: Regular` (or `None` / `Custom`) without numeric rate additions.
  - Material Board removed from the Production Job Ticket card for a cleaner order preview.
- **Dynamic Fastener Rate Defaults**:
  - Custom Dori default rate: **₹0.40/pc** (Regular: ₹0.20/pc, None: ₹0.00).
  - Custom Plastic default rate: **₹0.15/pc** (Regular: ₹0.10/pc, None: ₹0.00).
- **Admin Order Review Modal**:
  - Embedded into the Admin Order Register across both Table View and Kanban View.
  - Added dedicated `[ 👁 Review Order ]` action button for pending orders in the Actions column and interactive `Review Rates ↗` shortcuts in the `DORI & PLASTIC` column.
  - Full-fidelity review modal displaying Customer Order ID, customer party, item code, brand name, category, board, piece composition, and artwork thumbnail.
  - Editable number inputs for **Dori Rate (₹ per piece)** and **Plastic Rate (₹ per piece)** allowing Admin to easily adjust or override rates prior to approval.
  - Dynamic recalculation card displaying Base Unit Rate, Handwork Fasteners (+ ₹/pc), Order Volume, and Total Order Value live as rates are typed.
  - One-click actions:
    - `[ Close ]`: dismiss review modal without changes.
    - `[ Save Rates ]`: updates fastener rates and logs admin review action in the order timeline.
    - `[ Approve Order ]`: saves reviewed rates, marks order approved, and readies it for production.
    - `[ Start Production → ]`: saves reviewed rates, generates split job cards with exact custom rates, and navigates to Production Flow.

---

## [2026-11-03] — Version 3.6

### 🧾 Create Invoice Redesign: Customer / Brand First Selection, Multi-Order Ready-to-Dispatch Bundling, Default 0% Tax & Strict Client Order ID Masking
- **Simplified Naming**:
  - Renamed `Commercial Invoice Studio` to simple and direct `Create Invoice` across navigation tabs, page titles, and action buttons.
- **Customer / Brand First Selection Workflow**:
  - The first step in creating an invoice now asks for **Customer Name / Brand Name** before any item selection.
  - Selecting customer name is identical to selecting brand name: typing either company name (e.g. `MG Creation`) or brand name (e.g. `Denim Club`, `Urban Stitch`, `Rasam`, `Ventage`, `Mufti Casuals`) immediately resolves to that customer party.
  - Added dedicated quick-select brand chips above the party selector enabling 1-click customer selection by brand.
  - Integrated active Customer Profile card displaying company name, contact person, phone, email, all associated brands, and real-time count of ready-to-dispatch inventory.
- **Multi-Order Ready-to-Dispatch Item Selector**:
  - Automatically queries and aggregates candidate items across **all orders** of the selected customer party.
  - Features items marked `Ready to Dispatch` by default with green status indicators, with an instant toggle to inspect all open items across orders.
  - Displays high-resolution artwork image thumbnail (with click-to-zoom), item code, brand pill, specifications (type, material, dori, plastic), unit rate, and calculated line total.
  - **Source Order Reference**: Prominently displays the Customer Order ID badge (`Order: MGC01`, `Order: MGC03`) on every item card.
  - **Interactive Final Made Qty**: Editable number input initialized to ordered quantity. Updating produced piece quantity dynamically recalculates line total and invoice grand total in real time.
  - **Multi-Order Bundling**: Allows selecting items across multiple different orders into a single consolidated invoice (e.g. bundling items from `MGC01` and `MGC03` into one bill).
- **Default 0% GST Tax Rate**:
  - Set default GST tax rate strictly to **0% (Tax Exempt / Nil Rated - Default)**.
  - Maintained dropdown options for other tax tiers (5%, 12%, 18%, 28%) if manually required.
- **Strict Customer Order ID Masking**:
  - Client / customer is strictly shown only their own Customer Order ID (e.g., `MGC01`, `ARC02`), never the internal Admin Order ID (`TGRS25-ORD-...`), on printed bills/invoices (`InvoiceModal.js`), Invoice List, Invoice Register, Order Register, and Edit Order modal.
  - Implemented `window.uBMS.getCustomerFacingOrderId` to extract clean customer order references even when multiple orders are bundled (`MGC01, MGC03`).
- **Complete Billing Suite Parity**:
  - Confirmed the 6 billing sub-tabs remain cleanly integrated across Admin and Customer portals:
    1. `Create Invoice` (`create_invoice`)
    2. `Invoice List` (`invoice_list`)
    3. `Invoice Register` (`invoice_register`)
    4. `Payment In` (`payment_in`)
    5. `General Ledger` (`general_ledger`)
    6. `Outstanding Ledger` (`outstanding_ledger`)

---

## [2026-11-03] — Version 3.5

### 🏷️ Place Order Console Redesign: Minimalist Streamlining, Searchable Catalog Combobox, Multi-Piece Naming & Spacious Trim Grids
- **Header & Title Simplification**:
  - Renamed `Production Order Studio` to simple and direct `Place Order` across both Customer and Admin portals.
  - Stripped redundant descriptive subtext below all section headings (`Place Order`, `Production Run Type`, `Product Architecture & Specifications`, `Artwork & Prepress Proof`, `Commercials`).
  - Removed all suggested clutter chips above inputs (`Parties: [...]`, `Saved: [...]`, and order quantity shortcut pills `[1k] [2.5k] [5k] [10k]`).
- **Interactive Searchable Paper Catalog Combobox**:
  - Replaced the static `<select>` paper catalog dropdown with an autocomplete live-search Combobox component (`PaperCatalogCombobox`).
  - Enabled instant text filtering across all 30 preserved sheet catalogs by code, paper name, finish, and GSM (e.g. typing "Gloss" filters down in real-time).
  - Maintained full rate-per-sheet display, clean checkmarks, keyboard/mouse selection, and outside-click dismissal.
- **Hierarchical Multi-Piece Tag Naming**:
  - Standardized piece layer titles dynamically via `window.uBMS.getTagPieceTitle`:
    - 2-Piece tags: `1st Pc (Base Pc)` and `2nd Pc (Upper Pc)`.
    - 3-Piece tags: `1st Pc (Base Pc)`, `2nd Pc (Middle Pc)`, and `3rd Pc (Upper Pc)`.
    - 4+ Piece tags: `1st Pc (Base Pc)` → `2nd Pc (Middle Pc 1)` → `3rd Pc (Middle Pc 2)` → `Nth Pc (Upper Pc)`.
  - Updated Piece Composition select options to reflect clear set labels (`Single Tag (1 Pc)`, `2-Piece Tag (Base + Upper)`, `3-Piece Tag (Base + Middle + Upper)`).
- **Product Size & Trim De-congestion**:
  - Renamed `Die-Cut Dimensions (Size L x Size B)` to `Product Size`.
  - Renamed `Barcode Plastic Seal` to `Barcode Plastic`.
  - Redesigned `Dori (String)` and `Barcode Plastic` button controls into generous 3-column segmented button grids with distinct `Reg. ₹0.20` and `Reg. ₹0.10` badges and clear top status indicators (`Regular (+₹0.20)` / `Regular (+₹0.10)`), completely removing layout congestion.
- **Job Ticket & Commercials Polish**:
  - Renamed `PRODUCTION VOLUME & COMMERCIALS` to `COMMERCIALS`.
  - Removed `Material Board` row from the right-hand `Production Job Ticket` summary card.
  - Removed explanatory subtext below `Confirm & Book Order`.

---

## [2026-11-03] — Version 3.4

### 💰 Comprehensive Billing & Finance Suite Overhaul: Create Invoice, Invoice List, Invoice Register, Payment In, General Ledger & Outstanding Ledger
- **Architecture & Navigation Restructuring**:
  - Re-architected the Billing module in [`AdminPortal.js`](file:///e:/Projects/Ubms/js/components/AdminPortal.js) and [`CustomerPortal.js`](file:///e:/Projects/Ubms/js/components/CustomerPortal.js) with 6 comprehensive sub-tabs:
    1. **Create Invoice** (`create_invoice`): Dedicated Commercial Invoice Studio with dual billing modes (Bill from Manufacturing Order vs. Direct Custom/Proforma Invoice), auto-calculated sequential invoice numbering (`INV-2026-001`), configurable GST tax tiers (0%, 5%, 12%, 18%, 28%), shipping charges, due date pickers, payment terms notes, and instant print/PDF preview.
    2. **Invoice List** (`invoice_list`): Master invoice-level registry with 5 top KPI summary cards (Total Invoiced, Total Collected, Net Balance Due, Settlement Status breakdown, and Overdue count), status filter tabs (`All`, `Paid`, `Unpaid`, `Partial`, `Overdue`), global search by Invoice No, Customer Party, or Order Reference, and 1-click "Pay In" action buttons.
    3. **Invoice Register** (`invoice_register`): Item-level sales registry built with full per-column real-time search row (`Invoice & Order ID`, `Artwork`, `Customer Party`, `Brand & Specs`, `Dori & Plastic`, `Qty`, `Rate & Total`, `Status`), high-resolution artwork zoom lightbox modal, and contextual empty states.
    4. **Payment In** (`payment_in`): Dedicated client collections posting console with customer party selector, invoice knock-off dropdown with "Fill Full Due" shortcut, payment mode selection (NEFT/RTGS, UPI, Cheque, Cash, NetBanking), and live collections log.
    5. **General Ledger** (`general_ledger`): Party-wise double-entry statement of account with debits, credits, running balance, and quick clickable party selection chips.
    6. **Outstanding Ledger** (`outstanding_ledger`): Receivables aging analysis across 0-30 days (Current), 31-60 days (Attention), and 60+ days (Critical) buckets with party-wise breakdown cards and direct collection shortcuts.
- **Bi-Directional State Synchronization & Portal Parity**:
  - Updated [`js/data.js`](file:///e:/Projects/Ubms/js/data.js) with updated `ADMIN_NAV_GROUPS` and `CUSTOMER_NAV_GROUPS`.
  - Added parallel `Invoice List` and `Invoice Register` support to the Customer Portal.
  - Enhanced [`InvoiceModal.js`](file:///e:/Projects/Ubms/js/components/InvoiceModal.js) to cleanly handle both `INV-` IDs and order references, with GST tax breakdown rendering.
  - Updated dashboard navigation links in [`DashboardV18.js`](file:///e:/Projects/Ubms/js/components/DashboardV18.js) to route seamlessly to the new billing tabs.
  - Full backward compatibility maintained for legacy tab keys (`all_invoices`, `payments`, `ledgers`).

---

## [2026-11-03] — Version 3.3

### 🕒 Decoupled Attendance & Workforce Payroll Suite with Shift Engine & Android App Architecture
- **Architecture Decoupling**:
  - Removed attendance and payroll from `Operations` / Production Flow module.
  - Established a dedicated Level-1 Module Group `attendance_payroll` ("Attendance & Payroll") on the Left Sidebar Strip with a custom biometric user-verification icon.
  - Created modular component [`AttendancePayrollSection.js`](file:///e:/Projects/Ubms/js/components/AttendancePayrollSection.js) with 5 dedicated sub-views.
- **Attendance & Payroll Executive Dashboard (`attendance_dashboard`)**:
  - Top 6 KPI summary cards: Total Staff Headcount, Present Today (with % attendance badge), Absent/Leave count, Active Machine Line Shifts, **Payroll Pending to Give (Disburse)** with prominent alert styling, and Paid/Disbursed Total.
  - Prominent **Pending Payroll Action Queue** displaying all staff awaiting disbursement with single-click `[💰 Disburse]` buttons and top-level `[⚡ Disburse All Pending]` bulk trigger.
  - Live floor shift occupancy gauges covering General Day Shift, Printing Press Early Shift, Punching & Die Press Shift, and Artisan Flexible Piece Shift.
  - Real-time shop-floor punch feed with instant quick mark actions (Present, Late, Leave).
- **Shift Roster & Rules Engine (`shift_management`)**:
  - Shift definitions with Start/End times, net standard hours (8h), grace periods (15m-30m), half-day thresholds (4.0h-4.5h), and overtime multiplier rates (₹200-₹350/hr).
  - Employee & Karigar Shift Assignment Matrix to allocate staff to shifts and classifications (`Office Staff`, `Machine Operator`, `Karigar`).
- **Shift-Driven Payroll Register (`payroll_register`)**:
  - Dynamic monthly salary calculations driven by shift attendance days, overtime hours, and piece-rate completed tags.
  - Preserved and enhanced Handwork Piece-Rate Production Ledger for Karigars (Sumit).
- **Unified Android App & Terminal Simulator (`mobile_punch_terminal`)**:
  - Smartphone viewfinder simulation demonstrating:
    1. **Face Scan Biometric Punch**: On-device camera frame, 99.4% confidence score, passive blink liveness check, auto-identification against roster.
    2. **Geofence Punch**: 50m factory radius validation, factory Wi-Fi BSSID matching, and mock-location anti-cheat verification.
    3. **Karigar Job Moving Studio**: Barcode/QR scan simulation for job cards (`JO_01_P1`), stage advancement, and completed tags piece-rate crediting.
  - In-depth architectural evaluation and recommendation on Face Scan vs Location punch.

---

## [2026-11-03] — Version 3.2

### 📋 Contextual Order Register Empty State ("There are no orders placed currently")
- **Root Cause & Visual Issue**:
  - Previously, when all orders were cleared from the system, the Customer Order Register and Admin Order Register table bodies displayed the search filter error: *"No orders match your filter criteria / Try clearing or adjusting the search bars or status filter. / Clear all filters"*, which falsely implied an active filter was hiding existing orders.
- **Differentiated Empty State Logic**:
  - Implemented a clear condition check distinguishing between an empty system/customer dataset (`customerOrders.length === 0` / `orders.length === 0`) versus an empty search result (`filteredCustomerOrders.length === 0` with active filters).
  - When no orders are placed currently, the table body now prominently displays:
    - Heading: **"There are no orders placed currently"**
    - Subtext: *"You haven't placed any manufacturing orders yet."* (or *"Orders booked by customers or admins will appear here in the registry."* for admin)
    - Action CTA: **`+ Place Order`** button directing the user straight into the Order Studio.
  - The filter-specific empty message (*"No orders match your filter criteria"*) with the *"Clear all filters"* reset button is only shown when orders exist in the database but none match the current search terms.
- **Executive Dashboard**:
  - Updated the Recent Orders card in [`DashboardV18.js`](file:///e:/Projects/Ubms/js/components/DashboardV18.js) to display *"There are no orders placed currently"* when 0 orders exist.

---

## [2026-10-30] — Version 3.1

### 🧹 System-Wide Reset of Transactional Data (Orders, Job Orders, Bills & Ledgers)
- **Safety Backup Created**:
  - Full archive of pre-reset dataset preserved in `data_backup_before_reset/`.
- **Emptied Orders & Quotations**:
  - `data/orders.json`: Reset to `[]` (0 orders).
  - `data/estimates.json`: Reset to `[]` (0 quotation drafts).
  - `data/messages.json`: Reset to `[]` (0 chat inquiries).
- **Emptied Shop-Floor Job Orders & Pipeline**:
  - `data/production.json`: Reset to `[]` (0 job cards).
  - Production Flow pipeline displays clean empty state: *"No active production jobs yet."*
- **Emptied Billing, Invoices & Payments**:
  - `data/invoices.json`: Reset to `[]` (0 bills/invoices).
  - `data/payments.json`: Reset to `[]` (0 payment receipts).
  - Customer Outstanding Ledgers and General Ledgers reset to ₹0 balance.
- **Reset Payroll & Handwork Piece-Rate Entries**:
  - `data/payroll.json`: Reset `pieceRateLedger` to `[]`. Sumit (artisan) piece-rate bonus reset to 0. Staff directory and attendance roster preserved.
- **Reset Customer Account Metrics**:
  - `data/users.json`: Reset `totalOrders: 0` and `spentTotal: 0` for all customer accounts (MG Creation, Aariya Creation, TagX, D Tag). Profiles and saved brands preserved.
- **Cleaned Inventory Records**:
  - `data/inventory.json`: Cleaned stale job deduction references (`lastDeductedJob`, `lastDeductedDate`). Raw materials stock catalog preserved.
- **Preserved Sheet Catalog**:
  - `data/catalogs.json`: Retained all 30 sheet catalog records with codes (`Paper #01` to `Paper #30`), GSMs, finishes, and sheet rates 100% untouched.

---

## [2026-10-28] — Version 3.0

### 🖼️ Production Job Card Artwork Preview, Compact Identifiers & Automated Wastage Flow
- **Artwork Preview Thumbnail with Integrated Cropper**:
  - Embedded high-fidelity visual artwork thumbnail preview on every job card in the Production Flow pipeline.
  - Interactive hover/click "✂️ Crop" action opening `window.uBMS.ImageCropModal` with aspect ratio framing, zoom, pan, and rotation directly for job cards.
  - Upload fallback (`+ Artwork`) allowing instant image selection and update if no artwork was previously attached.
  - Component artwork preview also rendered in the "Start Production & Job Card Creation" modal next to each paper component.
- **Compact Job Card Number & Prominent Customer Order ID**:
  - Re-formatted job card numbers to the compact standard: `JO_01_P1`, `JO_01_P2`, `JO_02_P1`, etc. (representing sequence and part component for multi-card sets).
  - Prominently positioned the Customer Order Number directly below the Job Card Number (e.g., `Order: MGC01`).
- **Dynamic Operator Assignment in Cutting, Printing & Punching**:
  - Added dedicated operator assignment selectors in **Paper Cutting** (`Ramesh`, `Dilip`, etc.), **Printing Press** (`Kanu`, `Manoj Kumar`, etc.), and **Punching & Die Press** (`Shivakant`, `Dilip Yadav`, etc.).
  - Operators can be assigned or adjusted dynamically, persisting immediately to state and server records.
- **Handwork Process: Finished Tag Quantity Input (Tags/Pcs, Not Sheets)**:
  - Updated the Handwork Assembly stage to record output directly in **Final Completed Tags Produced (Pcs / Tags)** rather than sheets.
  - Converted punching sheet input to tags received using `punchedSheets * ups`.
- **System-Automated Wastage Calculation**:
  - Operators now only enter the good quantity produced at each station:
    - Cutting: `Good Sized Sheets Cut`
    - Printing: `Good Sheets Printed`
    - Punching: `Good Punched Sheets`
    - Handwork: `Final Completed Tags Produced (Pcs)`
  - Replaced manual wastage typing fields with a real-time 3-box summary (`Input Received`, `Good Quantity`, `System Calc Waste`) across all 4 production stations, dynamically calculating scrap and yield on the fly.
- **Data Synchronization & Cache Busting**:
  - Updated all 9 sample jobs in `data/production.json` with the new compact `JO_{seq}_P{part}` identifiers, populated `customerOrderId`, and base64 artwork images.
  - Bumped `AdminPortal.js?v=3.8` in `index.html`.

---

## [2026-10-28] — Version 2.9

### 🏭 Production Flow Pipeline & Dynamic Manufacturing Cycles
- **Order Arrival in Production Flow**:
  - Implemented automatic job card generation upon clicking "Start Production" for orders.
  - Multi-card support: Tags containing multiple paper components (e.g. 2-piece or 3-piece tag sets) automatically generate separate job cards for each individual paper component.
  - Standard 5-Step Production Cycle implemented with step progression:
    1. **Paper Cutting**: Guillotine sizing & trim recording.
    2. **Printing**: Offset/digital press ink application with operator tracking.
    3. **Punching & Packing**: Die-cutting, creasing & stripping.
    4. **Handwork Process**: Piece-rate Dori attachment & plastic seal lock.
    5. **Dispatch**: Final verification & shipping godown packing.
  - Extensible cycle manager backed by `data/production_cycles.json` and `/api/production_cycles`, giving Admins the ability to create and select alternative production cycles.
- **Mandatory 9 Job Card Fields**:
  - Standardized all job cards in the Production Flow and Job Card Creation modal to display and edit the 9 required fields:
    1. Date
    2. Job Number
    3. Order Number
    4. Party Name
    5. Paper Name
    6. Order Quantity
    7. Number of Printing Colors
    8. Name of Printing Colors
    9. Priority
- **Wastage Rule & Exact Sheet Issuance (Zero Post-Sheet Buffers)**:
  - Formulated tag-level wastage rule: **200 extra tags per 5,000 tags** (`Math.round((orderQty / 5000) * 200)`):
    - `5,000 tags` &rarr; `5,200 tags to produce` &rarr; `520 sheets issued (@ 10 ups)`
    - `10,000 tags` &rarr; `10,400 tags to produce` &rarr; `1,040 sheets issued (@ 10 ups)`
    - `15,000 tags` &rarr; `15,600 tags to produce` &rarr; `1,560 sheets issued (@ 10 ups)`
  - Completely eliminated arbitrary post-sheet buffers (`+40 sheets` buffer rule removed, `bufferSheets = 0; issuedSheets = targetSheets`).
  - Added live 4-column summary metric boxes (`Net Order`, `Wastage (200/5k)`, `Total Tags`, `Issued Sheets`) in both the Job Card Creation modal and active Production Flow view.
  - Set minimum allowed floor threshold to `Math.ceil(orderQty / ups)` to guarantee order fulfillment before proceeding.
- **Paper Catalog Refinements & 30 Real Papers Preserved**:
  - Increased typography size and readability in the Catalog Grid.
  - Standardized paper naming convention to `Paper #01`, `Paper #02`, etc., replacing `Cat#103`.
  - Removed redundant `Recommended Application` field from paper forms and cards.
  - Preserved all 30 actual papers in catalog.

---

## [2026-10-28] — Version 2.8

### 🔒 Locked Table Column Layout (Frozen Width Invariance on Search & Filter)
- **Root Cause Resolution**:
  - Identified that standard HTML tables default to `table-layout: auto`, which dynamically recalculates all column widths based on the visible cell contents of the currently filtered rows. When filtering down to orders with shorter status badges, the browser collapsed the Status column from ~222px to 145px and dumped 77px of excess width into the `Brand & Item Specs` column.
- **Fixed Table Layout & Colgroup Implementation**:
  - Implemented `table-fixed` (`table-layout: fixed`) and explicit `<colgroup>` definitions on both Admin Portal and Customer Portal order registers.
  - Frozen widths: Checkbox (`44px`), Order ID (`130px`), Artwork (`84px`), Customer Name (`150px`), Dori & Plastic (`150px`), Qty (`95px`), Rate & Total (`135px`), Status (`230px`), and `Brand & Item Specs` (`auto`).
  - Guaranteed by CSS specification that `table-layout: fixed` determines column geometry exclusively from the first row / colgroup and never alters column widths when row counts or cell contents change during search and filtering.
- **Automated Verification**:
  - Verified across multiple live scenarios (all 24 orders, 1 order filtered by rate, filtered by brand specs, 0 matching orders) via headless browser automation, confirming exact pixel-for-pixel invariant column widths.

### 📊 Admin Order Register Layout Optimization (Separate Qty, Rate & Merged Total)
- **Dedicated Quantity Column (`QTY`)**:
  - Extracted order item quantities from the congested "Brand & Item Specs" column into a dedicated right-aligned table column.
  - Displays primary item piece count in bold monospace typography (`10,000 pcs`) along with batch aggregate totals for multi-item orders.
  - Added dedicated individual column search input (`Filter qty...`) with real-time numeric and string matching.
- **Merged Rate & Total Column (`RATE & TOTAL`)**:
  - Merged unit price and grand total into a unified right-aligned column:
    - Primary line: Formatted unit price (`₹1.45 /pc`).
    - Secondary line: Formatted order total (`₹17,110.00`) in bold monospace.
  - Eliminated the standalone "TOTAL AMT" column, streamlining horizontal table footprint from clutter.
  - Added dedicated individual column search input (`Filter rate...`) supporting both unit price and grand total querying.
- **Compacted Order ID Column (`ORDER ID`)**:
  - Compacted column width (`w-32`) with tight monospace styling and word break wrapping.
  - Prominently showcases the customer reference badge (`MGC01`) alongside full tracking ID (`TGRS01-ORD-2026-MGC01`) and formatted creation date.
- **Cleaned Brand & Item Specs Column**:
  - Removed redundant `Qty: ... pcs • Rate: ...` text, allowing item codes, brand badges, product types, and material boards to breathe cleanly without vertical stacking conflicts.
- **Server Socket Resilience (`server.ps1`)**:
  - Configured socket `ReceiveTimeout` and `SendTimeout` (4000ms) on `HandleClient` in `server.ps1` to prevent TCP stalls from idle speculative browser connections.

---

## [2026-10-26] — Version 2.7

### 🧭 Two-Tier Navigation Architecture (Groups on Left, Sub-Tabs on Top)
- **High-Level Module Groups on Left Sidebar (`LeftSidebarStrip.js`)**:
  - Transformed the left floating white navigation strip into high-level functional groups, eliminating cluttered icon stacks:
    - **Customer Portal**: `Dashboard`, `Orders`, `Billing`, `Support` + User Profile Avatar.
    - **Admin Portal**: `Dashboard`, `Orders`, `Operations`, `Billing & Finance` + User Profile Avatar.
  - Active group indicator highlighted in solid black with subtle scale transitions and instant tooltip popovers.
- **Dynamic Group-Based Sub-Navigation on Top Bar (`CustomerPortal.js`, `AdminPortal.js`)**:
  - Eliminated the crowded 11-pill single-row top tab bar.
  - Top bar dynamically filters and displays only the sub-tabs belonging to the active group:
    - **Orders Group**: `Place Order`, `Order Register` + category breadcrumb badge (`Orders /`).
    - **Operations Group (Admin)**: `Production Flow`, `Raw Materials & Stock`, `Attendance & Payroll`, `Paper Catalogs & Types`.
    - **Billing & Finance Group (Admin)**: `All Invoices`, `Create Invoice`, `Payment Entries`, `Ledgers Hub`.
    - **Billing Group (Customer)**: `Invoice Register`, `Outstanding Ledger`, `General Ledger`.
    - **Support Group (Customer)**: `Chat with Acc Manager`.
- **Bi-Directional State Synchronization (`data.js`)**:
  - Universal mapping helper functions `getCustomerGroupForTab` and `getAdminGroupForTab` ensure seamless switching.
  - Action-driven cross-module navigation (e.g., clicking "Production Flow →" inside the Order Register or "Create Invoice") automatically updates both the Left Sidebar group highlight and the Top Bar sub-navigation tabs.

### 🔍 Admin Order Register Per-Column Search & Filtering
- **Per-Column Real-Time Search Row**:
  - Added dedicated search input fields directly beneath the table header row, establishing full feature parity with the Customer Order Register:
    - **Order ID**: Real-time filtering matching Admin ID (`TGRS25-ORD-2026-MGC07`), Customer ID (`MGC07`), or order date with inline clear `×` button.
    - **Customer Name**: Filters company name, contact person, phone, or email.
    - **Brand & Item Specs**: Matches brand name, item code, tag category, or board material.
    - **Dori & Plastic**: Filters cord fasteners and plastic bullet lock seal specifications.
    - **Total Amt / Qty**: Filters by order grand total, item quantity, or unit rate.
- **Top Filter & Status Control Bar**:
  - Added interactive Status dropdown filter with live order count metrics for every workflow stage (*All Statuses, Pending Approval, Approved, In Production, Ready / QC, Dispatched, Delivered, Rejected*).
  - Dynamic order counter badge: `{filteredAdminOrders.length} of {orders.length} Order(s)`.
  - One-click "Clear Filters" button resetting all search inputs and stage dropdown filters simultaneously.
- **Dual View Support (Table & Kanban)**:
  - Preserved both Table View and Kanban View.
  - Search queries and status filters apply in real-time across both views, ensuring Kanban boards dynamically filter their cards.
  - "Select All" bulk checkbox automatically syncs with the currently filtered order subset.

### 🔒 Multi-User Concurrency & Guaranteed Unique Dual Order IDs
- **Thread-Monitor Locked Server Endpoint (`/api/create-order`)**:
  - Implemented an atomic order creation endpoint in `server.ps1` guarded by `[System.Threading.Monitor]::Enter($ordersLock)`.
  - Solved potential race conditions and ID collisions when multiple LAN or remote users place orders simultaneously.
  - Fixed Windows PowerShell Culture-sensitive `.StartsWith([char]0xFEFF)` collation bug to ensure robust JSON parsing.
- **Atomic Dual Order ID Scheme**:
  - **Admin Format**: `TGRS{GlobalSeq}-ORD-{Year}-{CustSeq}` (*e.g., `TGRS25-ORD-2026-MGC07`*).
  - **Customer Format**: `{CustSeq}` (*e.g., `MGC07`*).
  - Built-in collision guard loops guarantee strict uniqueness across global and customer-specific sequences.
- **Client Service Layer (`DataService.createOrder`)**:
  - Submits order payloads directly to `/api/create-order`, updating client state and transitioning smoothly to the Order Register upon confirmation.

### 🏢 Admin Place Order Party Entry UX Enhancement
- **Searchable Autocomplete Party Input**:
  - Replaced legacy `<select>` dropdown in the Admin Studio with quick-clickable party chips (`[MG Creation]`, `[Aariya Creation]`, `[TagX]`, `[D Tag]`) and real-time text input matching the exact UX of the Brand Name field.
  - Floating autocomplete suggestion card shows company name, contact person, phone number, and abbreviation badge (`[MGC]`, `[ARC]`, `[TGX]`, `[DTAG]`).
  - Selecting any customer party automatically pre-fills default brand, loads historical items, saved brands, and generates the sequential order reference.

### 🧹 Stray Reference Badge Cleanup & Database Migration
- **Cleaned Leftover MGC01 References**:
  - Removed stray `MGC01` badges from the studio header bar, item code preview lines, and job tickets across both Customer and Admin portals.
- **Standardized Customer Abbreviations & Historical Migration**:
  - Standardized customer abbreviations (`MGC`, `ARC`, `TGX`, `DTAG`) in `users.json`.
  - Migrated all historical dummy orders in `orders.json` to the dual ID format and synchronized all cross-references across `invoices.json`, `production.json`, `payments.json`, `estimates.json`, `messages.json`, and `payroll.json`.

---

## [2026-10-24] — Version 2.6

### 🛠️ Complete Elimination of Mojibake & Encoding Artifacts
- **Repository Encoding Audit**:
  - Scanned the entire workspace codebase using targeted byte-inspection scripts.
  - Isolated character corruption in `CustomerPortal.js`, where multi-byte UTF-8 character sequences (`₹`, `✨`, `🔍`, `—`, `×`, `✓`, `•`) had been corrupted by Windows-1252 code-page interpretations (`â‚¹`, `âœ¨`, `ðŸ” `, `â€”`, `Ã—`, `âœ“`, `â€¢`).
- **Standardized Pure ASCII & HTML Entity Architecture**:
  - Replaced all corrupted sequences with standard HTML entities and JavaScript Unicode escapes:
    - **Currency**: `&#8377;` for JSX markup and `\u20B9` inside JS template literals and regex patterns (`₹0.20`, `₹0.10`, `₹/pc`).
    - **Navigation & Arrows**: `&rarr;` / `\u2192` (`→`).
    - **Actions & Modes**: `&#8635;` (`↻`) and `+ New Design Order`.
    - **Status & Badges**: `&#10003;` / `\u2713` (`✓ Loaded`, `✓ Print File Ready`).
    - **Clear / Dismiss Controls**: `&times;` (`×`).
    - **Dimensions & Separators**: Standard ASCII `x` (`Size L x Size B`) and `&bull;` (`•`).
    - **Form Validation Warnings**: `&#9888;` (`⚠`).
  - Saved `CustomerPortal.js` in pure 7-bit ASCII format (`[System.Text.Encoding]::ASCII`), rendering it 100% resilient against any future server, OS, or browser encoding mismatches.
- **Verification & Testing**:
  - Validated that `Babel.transform` compiles `CustomerPortal.js` in-browser with zero syntax errors.
  - Verified 0 non-ASCII characters remain across the entire codebase.
  - Captured full headless Edge CDP screenshots confirming pristine UI rendering on the live local server.

---

## [2026-10-24] — Version 2.5

### 🎨 Bespoke "Production Order Studio" (Eliminated TagX Clone Layout)
- **Elimination of Copycat SaaS Elements**:
  - Replaced generic SaaS / TagX clone elements (`New Sales Order`, `SO — place a customer order`, `Draft saved just now • discard`, `General Information`, and `Default Artwork: Used for any item that doesn't have its own image...`).
  - Transitioned the entire experience to a clean, proprietary garment accessories manufacturing studio tailored specifically for tags, woven labels, and leather patches.
- **Header & Workspace Structure**:
  - Header: **Production Order Studio** with dynamic sequential customer reference badge (`currentCustomerItemCode`, e.g., `MGC01`), subtitle *"Configure garment tag specifications, inspect artwork proof, and book manufacturing orders"*, and primary `Confirm & Book Order →` button.
  - Balanced 2-Column Split: ~58% Left Column (Production Specification Sheet) and ~42% Right Column (Visual Proof Canvas & Production Job Ticket).
- **Left Column: Production Specification Sheet**:
  - **Production Run Type**: Segmented pill switcher between `✨ New Design Order` and `🔄 Repeat Past Item`.
  - **Repeat Past Item Autocomplete**: Floating cards showing past manufactured artwork thumbnails, code badges, brands, product type, board stock, unit price, and instant spec loading.
  - **New Design Brand Input**: Clean brand field with quick-select customer brand chips (`+ MG Creation`, etc.) and real-time auto-assigned manufacturing reference (`MGC_Tag_Zara_1`).
  - **Product Category & Structure**: Segmented categories (`Hangtag`, `Tag Kit (Multi-Piece)`, `PU Leather Label`). Multi-card sets (1 PC, 2 PC, 3 PC) with independent catalog boards.
  - **Material Board**: Master paper catalog boards with GSM and finish options; dynamic origin switcher for PU labels (Indian PU 1.2/1.8/2.2mm vs Imported Synthetic Grain).
  - **Handwork Fasteners**: Dori (None / Reg. ₹0.20 / Custom) & Barcode Plastic Seal (None / Reg. ₹0.10 / Custom), hidden for Tag Kit.
  - **Production Volume & Commercials**: Volume input with presets (`1k`, `2.5k`, `5k`, `10k`), agreed rate, subtotal, and special packaging notes.
  - **Multi-Article Batching**: `+ Add Another Article to this Order Batch` staged items table.
- **Right Column: Visual Proof Canvas & Production Job Ticket**:
  - **Visual Artwork Proof Canvas**: Simulated hangtag blueprint silhouette upload dropzone (`Upload Production Artwork`). When uploaded, frames the artwork inside a realistic hangtag with 3mm drill-hole guide, aspect-ratio dimensions badge, and prepress toolstrip (`✂️ Crop & Frame`, `Inspect Lightbox`, `Replace`, `Remove`).
  - **Production Job Ticket**: Authentic manufacturing job ticket summary with brand, item, composition, material board, volume, unit rate, attachments, estimated total (`formatCurrency(grandTotal)`), and primary `Confirm & Book Order ✓` button.
- **Instantaneous Transition & Alert Elimination**:
  - Removed blocking browser `alert()` modal dialogs in favor of non-blocking success toasts.
  - Configured instantaneous tab transition to `Customer Order Register` upon clicking `Confirm & Book Order`.
  - Background asynchronous persistence of newly used brand names to user storage.
  - Fixed encoding artifacts and mojibake across all JSX elements.

---

## [2026-10-21] — Version 2.4

### 🚀 Customer Portal Order Entry Streamlining & Customization
- **Streamlined Order Type Selection**:
  - Replaced legacy sales order / transaction type dropdowns with mandatory top-level radio buttons (`New Order` / `Repeat Order`) on the General Information card.
  - Streamlined general info card to prioritize mandatory order type, auto-assigned order reference, order date, and customer profile details.
- **Brand Name Integration & Item Creation**:
  - Relocated Brand Name to the Item Specifications section directly preceding Category and Pieces format.
  - Built real-time brand autocomplete with non-intrusive floating suggestion cards.
  - Configured persistent brand saving: any new brand entered by the customer is automatically saved into the customer profile and local storage upon order submission (`handleSubmitFinalOrder`).
  - Eliminated browser autofill collisions by suppressing native autocomplete/datalist popups.
  - Implemented standardized automatic item naming convention: `{Customer Abbreviation}_{item_type}_{Brand Name}_{x}`, with per-customer sequential counters.

### 🔍 Repeat Order Searchable Autocomplete
- **Floating Suggestion Card Format**:
  - Replaced static HTML `<select>` dropdown with custom searchable input matching the Brand Name autocomplete format.
  - Real-time client-side filtering matching item code, name, brand, category/type, or material specifications.
  - Displays thumbnail artwork, item name/code badge, brand, type, material/catalog, unit price, and a quick `Select ↵` / `✓ Loaded` status indicator.
  - Instant loading of complete item specs (brand, category, multi-card format, paper catalog, PU gauge, dori/plastic options, artwork, and unit price).
  - Added inline `✕` clear button for quick selection reset and automatic draft reset on order type toggle.

### 🏷️ Category "Tag Kit" & Material Specialization
- **Tag Kit Category**:
  - Added third major manufacturing category: **Tag Kit** across customer and admin portals and label types metadata.
  - Supports multi-card piece sets (1 PC, 2 PC, 3 PC) with independent paper catalog selection for each card.
  - Configured zero-handwork attachment logic (Dori and Barcode Plastic excluded, handwork labor rate set to ₹0.00).
- **Dynamic Material Options**:
  - Tag & Tag Kit: Paper catalog selection (Art Ivory, Duo Art, White Kraft, Eco Brown Kraft, Black Core Board, etc.).
  - PU Label: Dynamic origin switcher between **Indian PU** (with thickness options: 1.2 mm, 1.8 mm, 2.2 mm) and **Imported PU** (single premium quality).
  - Renamed "Plastic lock / seal" to "Barcode Plastic" with optional toggle.
  - Commercials cleaned up: removed distracting subtotal and quantity pill suggestions, enlarged inputs for better readability.

### 🖼️ In-Browser Artwork Studio Overhaul
- **8-Point Handle Crop Box**:
  - Enhanced `ImageCropModal.js` with 8 interactive resize handles (4 corners + 4 edge midpoints) with responsive touch/mouse dragging.
  - Set **Free Crop** as the default mode with one-click aspect ratio toggles (`Free`, `2:3`, `1:1`, `1:2`, `3:4`).
  - Added mouse wheel zooming, 90° rotation, horizontal flip, and center reset controls.
  - Added tag hole punch simulator toggle (hole visualizer with safe zone guide).
  - High-resolution retina canvas export (2× scale) with smooth bicubic image scaling.

---

## [2026-10-20] — Version 2.3

### 🎨 Modern Sales Order UI Redesign (Inspired by TagX Reference)
- **Unified Single-Screen Order Creation**:
  - Re-architected the customer order creation interface from the multi-step form into a clean, calm, single-screen layout directly modeled after modern SaaS benchmarks (TagX reference design).
  - Eliminated mental overload and cognitive friction from arbitrary step barriers while maintaining 100% of underlying business rules, pricing, validation, and flat-file persistence.
- **Top Header & Document Status Bar**:
  - Added clean page heading: `New Sales Order` with subtitle `SO — place a customer order`.
  - Added minimalist document status bar: `📄 New Sales Order` with live indicator `✓ Draft saved just now` and a lightweight `discard` action to reset the draft.
  - Added solid primary `Place Order` button in the top-right corner with loading state (`Placing Order...`) and duplicate submission protection.
- **Left Column (Main Section)**:
  - **Card 1: General Information**:
    - Clean section header with icon: `🗂 General Information`.
    - Soft-filled input styling (`bg-slate-50/80 hover:bg-white focus:bg-white border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs`).
    - 3-column responsive grid:
      - `Transaction Type`: Select dropdown (`Sales Order`, `Sample / Job Work`, `Direct Export`).
      - `Order Type`: Select dropdown (`New Order`, `Repeat Order`).
      - `Order No`: Auto-assigned sequential item code badge (`currentCustomerItemCode`).
      - `Date`: Auto-populated date input with calendar icon (`📅`).
      - `Agent Name`: Read-only customer company/name input.
      - `Brand Name`: Text input with dedicated `+ Add Brand` quick-action button and inline error validation (`⚠ Please enter a brand name`).
      - `GST No (optional)`: Text input for customer tax identification.
  - **Card 2: Items**:
    - Clean section header with icon: `🏷 Items` and item counter.
    - `ITEM 1` container with clean badge and reference code.
    - Full-width article picker: `Type or pick item...` showing `{brandName} — {itemCode} ({selectedType})`.
    - Horizontal control bar:
      - Compact thumbnail button: shows miniature artwork thumbnail with crop and remove shortcuts if uploaded, or `+ Add item image` if empty.
      - `Category`: Select dropdown from `availableTypes` (`Tag`, `Label`, `Box`, `Ribbon`, etc.).
      - `Pieces / Format`: Select dropdown (`1 PC (Single Card Tag)`, `2 PC (Multi-Card Tag Set)`, `3 PC (3-Card Tag Set)`).
    - Detailed tag specifications:
      - Single Card: Paper Catalog Stock dropdown (GSM, finish, code) + Finished Size input (`50 x 90 mm`).
      - Multi-Card: Nested cards for `Tag 1 (Base Tag)`, `Tag 2 (Upper Tag)`, and optional `Tag 3 (Overlay Tag)` with individual paper stocks and finished dimensions.
    - Handwork Attachments:
      - Dori (String): Toggle pills for `Regular (₹0.20)` vs `Custom` (with custom text specification).
      - Plastic Lock: Toggle pills for `Regular (₹0.10)` vs `Custom` (with custom seal text specification).
    - Commercials row:
      - Quantity (Pcs) input with one-click quick presets (`1k`, `2.5k`, `5k`, `10k`).
      - Applicable Rate (₹/pc) input.
      - Auto-calculated subtotal (`qty × rate`).
    - Special Order Remarks / Packaging Instructions textarea.
    - Staged additional items list with delete actions.
    - `+ Add Another Item to this Order` action button.
- **Right Column (Companion Section)**:
  - **Card 1: Default Artwork**:
    - Clean header with icon: `🖼 Default Artwork` with descriptive subtext.
    - Spacious, minimalist dropzone matching the reference design:
      - Centered floating white rounded square with `+` icon.
      - Label: `Upload or drag & drop`.
      - Subtext: `Supports JPG, PNG, WEBP (Max 25MB)`.
      - Uploaded state: crisp image preview, `✓ Uploaded & Ready` status badge, and shortcuts for `Crop / Frame` (opens interactive crop modal), `View Full` (lightbox modal), `Replace`, and `Remove`.
  - **Card 2: Commercial Summary & Submit**:
    - Detailed breakdown: Brand, Item Code, Product, Format, Quantity, Rate, Subtotal, Handwork, and Taxes (`₹0.00`).
    - Prominent bold **Grand Total** in font-mono.
    - Full-width secondary `Place Order` button.
- **Navigation Cleanup**:
  - Hid the redundant `+ Place Order` button in the minimized top sub-header when the customer is already on the order creation tab.
- **Code & Syntax Verification**:
  - Audited bracket balance across `CustomerPortal.js` (`Parens diff: 0`, `Braces diff: 0`, `Brackets diff: 0`).

---

## [2026-10-20] — Version 2.2

### 🔄 Customer Order Flow Re-architecture (Sequential Refinement)
- Relocated paper catalog selection from Step 1 to Step 2.
- Added direct artwork upload to Step 1 with thumbnail previews and crop modal integration.
- Integrated visible artwork preview in Step 2 displaying the image uploaded in Step 1.
- Updated multi-tag configuration nomenclature to **Tag 1 (Base Tag)**, **Tag 2 (Upper Tag)**, and **Tag 3 (Overlay Tag)**.
- Established dedicated Quantity & Rate commercial step distinguishing editable inputs from auto-calculated totals.
- Implemented comprehensive complete order specifications review table before final submission.
- Preserved Back/Continue data persistence and duplicate submission prevention (`isSubmitting` flag).

---

## [2026-10-20] — Version 2.1

### 📚 Documentation & Local Infrastructure
- Initialized comprehensive repository `README.md` and `STATUS.md` with complete architectural guides and standing push policies.
- Verified local PowerShell HTTP daemon (`server.ps1`) on port 8080 responding HTTP 200 OK.

---

## [2026-10-17] — Version 2.0

### 🎨 Enterprise Light Theme & Emoji Elimination
- Refactored entire UI across Customer and Admin portals to a minimalist light theme using Warm Ivory Paper Linen (`#F9F8F5`), crisp white cards, and Slate-900 controls.
- Eliminated cartoon emojis from all headers, badges, tabs, and action buttons.
- Standardized font hierarchies, border radii, and monospaced financial figures.
- Refactored `CustomerPortal.js`, `AdminPortal.js`, `Header.js`, `ImageCropModal.js`, and `InvoiceModal.js`.

---

## [2026-10-16] — Version 1.5

### ✂️ In-Browser Artwork Cropper & Lightbox
- Integrated interactive artwork cropping tool (`ImageCropModal.js`) with hangtag aspect ratio presets (`2:3`, `1:1`, `1:2`, `3:4`), zoom slider, rotation controls, and real-time preview canvas.
- Added full-size artwork lightbox modal (`showFullImageModal`) for high-resolution inspection.
- Applied Warm Ivory Linen background styling to the application root.

---

## [2026-10-15] — Version 1.2

### 🏭 Production Pipeline & Master Data
- Built end-to-end manufacturing pipeline bridging pieces (pcs) to production sheets.
- Created raw material paper catalog management (master sheet dimensions, GSM, finishes, vendor rates).
- Implemented auto-generated sequential item codes based on customer abbreviations.
- Configured real operational personas: Meet (Super Admin), Parth (Admin), Niraj (Admin), Kanu (Printing), Shivakant (Punching), Sumit (Dori/Plastic).
- Configured real customer accounts: MG Creation (Mohit), Aariya Creation (Umesh), TagX (Parth), D Tag (Niraj).

---

## [2026-10-13] — Version 1.0

### 🚀 Initial Beta Release
- Initial release of the uBMS beta order entry page.
- Basic Customer Portal with order register and account manager chat.
- Flat-file JSON persistence layer powered by PowerShell HTTP server (`server.ps1`).
