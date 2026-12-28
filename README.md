# uBMS — Unified Business Management System

**uBMS** runs a hangtag, price tag and label factory from one place: **orders → approval → production → handwork → dispatch → billing → accounting**, plus **attendance and payroll** with punch in/out from staff phones.

## Aim

1. **Fully automated order flow.** An order moves to the next stage by itself as soon as the work is recorded. Nobody has to change statuses by hand.
2. **One system for everyone, limited by role.** Each person signs in with their own login and sees only what their role allows. The server checks this on every request.
3. **Customers see only where their order is** (Printing, Punching, Handwork…), never internal counts, costs or notes.
4. **True cost of every job.** A production costing register gives paper + material + labour per job. Handwork has its own costing register, kept separate.
5. **Proper billing and accounts.** Bills are created automatically on dispatch with item images. Expenses, purchases, a cash/bank book, P&L, GST and profit per order are included.
6. **Face punch at the gate** on a tablet; HR adds or fixes times in the Daily Attendance register. Payroll is worked out automatically from punches with clear rules for overtime, late arrival, advances and loans. Staff can see their own attendance and pay for this month and last month.

---

## The automatic order flow

```
Customer / sales places order ──▶ Awaiting approval
        owner / manager approves ──▶ Approved
   manager creates job cards ──▶ one job card per item (JO-0001, JO-0002 …)
     (ups + colours per pc)         each pc (P1, P2 …) is a separate run
   cutting operator: Mark cut ──▶ Printing: Start (pick helpers) … End (sheets printed)
                               ──▶ Punching: Start (pick helpers) … End (sheets punched)
   all pcs of an item punched ──▶ Handwork: manager assigns one karigar per item
                                    (only items with dori / plastic)
    karigar enters tags made ──▶ item Ready to Dispatch
   dispatch (per item or all) ──▶ draft bill with tags made; alert if above order + wastage
     every item dispatched ──▶ order Dispatched
           accountant finalizes ──▶ Bill visible to customer, enters ledgers & P&L
```

The server works out every order's stage after each change (`server/workflow.js`). An order with several items shows the stage of its slowest item that has not been dispatched. Each stage change is added to the customer's order timeline.

**Wastage**: 200 tags for every full 5,000, minimum 200 (5,000 / 7,500 → 200; 10,000 → 400; 15,000 → 600), added to each pc. Sheets = (order qty + wastage) ÷ ups, rounded up. Tags made may be less than order + wastage; if more, the bill is flagged for the biller. Items with dori/plastic: tags made = the karigar's count. Items without: tags made = sheets punched × ups (lowest pc), e.g. 5,150 from a 5,200 run.

**Time and cost**: printing and punching are started and ended on the operator's phone; the helpers picked at start see the job on their phones while it runs and cannot be picked for another job until it ends. The time between start and end × the hourly cost of everyone in the crew is the labour cost in the Costing Register (`server/jobs.js`).

---

## Modules

| Module | What it does |
|---|---|
| **Orders** | Place Order (party, artwork, paper per pc, qty, dori / plastic, urgent, internal notes; no rate, size or delivery date), order register, approval with the rate per item and discount (no approval without rates), **Live Order Pipeline** board |
| **Production** | **Production Floor**: job cards grouped by number with their pcs; create job cards for waiting orders (ups, colours, sheets worked out, stock warning), Mark cut, Start with helpers / End with sheets, hold, cancel (with reason), order form (A4 landscape per item, pcs side by side in the factory's style, the reference from cutting to billing: item artwork, every pc with paper, size, ups, colour, pulling sheets, new/repeat die and butter, and the work trail: cutting, printing, punching, handwork, packing, dispatch, bill no.; no prices and no client details), manual entry for corrections. **Costing Register**: paper (sheets × rate) + other material + labour (hours × hourly cost of each crew member, from their salary), per job and per order, CSV export |
| **Handwork** | Batches created automatically per item once all its pcs are punched; manager assigns one karigar per item; the karigar enters tags made on the phone; piece wages are kept in Handwork (not part of attendance payroll). **Handwork Costing**: labour + material vs. dori/plastic charged to the customer |
| **Dispatch** | Queue of finished items (an item can go before the rest of its order); quantity defaults to tags made, with an alert above order + wastage; carrier, LR no., packages; mark delivered |
| **Billing** | **Auto Bills to Review** (draft created on dispatch, with item images, the order's GST rate and its share of the order discount); create invoice (items already on a bill are hidden, so nothing is billed twice), invoice list/register, payment in (an amount above the bill's balance is kept on account), general and outstanding ledgers. Draft bills are not counted as money owed until finalized |
| **Accounting** | Overview & P&L, expenses, purchases & vendors (paper purchases add stock), cash & bank book, profit per order, GST summary |
| **Attendance & Payroll** | **Employees** (joining date, bank/UPI, salary history with effective dates, leave balances, **full & final settlement**), **Leave & Requests** (leave quotas, requests from phones, punch corrections), **Change History**, **Monthly Payroll** (salary paid in two parts: 1–15 and month end; pay in parts by cash / bank / UPI, take back a wrong payment, hold a salary, arrears / recovery for a closed month, bank transfer sheet; worked out from punches, fix days, bonus/deductions, approve & lock, pay each person or all at once, payslips), **Payroll Reports** (employee monthly report, late & overtime, loans & advances, muster roll, salary payment sheet, yearly summary; Excel/CSV and print/PDF), **Overtime Approvals**, **Loans & Advances** (salary advances and EMI staff loans on one page; advances can be edited or deleted until something is cut; staff picked by typing a name), **Shifts**, **Payroll Rules & Holidays**, **Face Punch** (registration, recognition settings and the "how well it is working" report), **Daily Attendance** (today's summary + editable punch register). Tabs are grouped under **Attendance · Payroll · Staff** headings; the rarely used **Setup ▾** pages (Shifts, Payroll Rules & Holidays, Face Punch) sit in one dropdown |
| **My Work** | Every staff member: own punches, attendance and pay |
| **Settings** | Users & access (logins, roles, password resets), company details, minimum crew per step, handwork piece rates, **Testing → Test user dropdown**, backup |
| **Staff app** (`/staff`) | Phone app: today's punches (made at the face kiosk), missed-punch reminder and "tell HR the time", my pay (this and last month), leave balances and requests, **Work**: cutting (Mark cut), printing/punching (Start with helpers → End with sheets), helpers see the job they are on, karigar enters tags made |
| **Face kiosk** (`/kiosk`) | Tablet at the gate: recognises the face, asks for a blink or head turn, punches IN/OUT, saves a small snapshot |

**Order status**: pending → approved / rejected / cancelled is set by hand (singly or in bulk). In production, ready to dispatch, dispatched and delivered are set by the workflow (job cards, handwork, the Dispatch screen and "Mark delivered"); the server refuses dispatched / delivered set any other way.

**Test user dropdown**: while Settings → Testing is on, the owner sees a yellow "Test user" box at the bottom right of every screen (office and phone). Pick anyone to see uBMS exactly as they do, with their rights, without their password; pick the owner to come back. "Phone" / "Office" jumps between the two apps. Turn it off before real use.

---

## Roles

The owner assigns roles in **Settings → Users & Access**. The full list of permissions is in `server/roles.js`.

| Role | Can use |
|---|---|
| Owner / Super Admin | Everything |
| Operations Manager | Orders (incl. approval), production, handwork, dispatch, costing, stock; sees billing & payroll |
| Accountant | Billing, accounting, payroll, costing registers |
| Sales / Order Desk | Place and edit orders, see bills |
| Production Supervisor | Job cards, production entries, handwork view, dispatch |
| Machine Operator | Production floor entries |
| Handwork Supervisor | Handwork entries |
| Karigar / General Staff | Own punch, attendance and pay only |
| Dispatch | Dispatch queue |
| Customer | Own orders (stage only), own bills, ledgers, chat |

---

## Running it on the office PC

**Needs:** Windows 10/11 and **Node.js 22.13 or newer** ([nodejs.org](https://nodejs.org), LTS). No `npm install` is needed; SQLite is built into Node.

1. Double-click **`start-ubms.bat`**. It first gets the latest uBMS from GitHub (`update-ubms.bat`: `git pull` of the branch the folder is on, `beta` or `main`), then starts the server; a uBMS server still running from before is stopped first. **To update: double-click `start-ubms.bat` again** (closing the old window first is fine but not needed). The update is skipped, with a message, when there is no internet or when a uBMS file was changed on this PC (so local edits are never overwritten). The old command `powershell -ExecutionPolicy Bypass -File server.ps1` still works but does not update.
2. On the first run the existing `data/*.json` files are imported into the database `server-data/ubms.db`, and a login is created for every staff member and customer. The temporary passwords are shown in the window and saved in `server-data/FIRST_LOGIN_PASSWORDS.txt`. **Hand them out, then delete that file.** Everyone must choose their own password at first sign-in.
3. Open `http://localhost:8080/` on the PC, or the "Office Wi-Fi" address shown in the window from other devices on the same Wi-Fi.

Optional: set `UBMS_OWNER_PASSWORD` before the first run to choose the owner's starting password, and `PORT` to use another port.

### Reaching it from outside (phones on mobile data, customers)

Run **`start-tunnel.bat`** after the server is started. It uses [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/); install it once with `winget install Cloudflare.cloudflared`. It prints an `https://….trycloudflare.com` address. That quick address changes every time it restarts. For a permanent address, create a named tunnel on your own domain. The camera on the face kiosk works **only over https** or on `localhost`.

The PC must stay on while people use uBMS. Moving to a cloud server later is a copy of the folder plus `server-data/`, then `node server/index.js` there.

### Android apps (v4.16, faster start in v4.28)

Two installed apps instead of browser pages. Both show the screens from the uBMS server, so **updating the server updates the apps**; a new APK is only needed when the app itself changes.

| App | File | For | Opens |
|---|---|---|---|
| **uBMS** | `apk/uBMS-<version>.apk` | Everyone: owner, office, supervisors, operators, karigars, customers | Screens for the person's role. Shop-floor roles (only punches, pay and floor entries) get the simple phone screens. |
| **uBMS Face** | `apk/uBMS-Face-<version>.apk` | Gate tablet and the face-registration tablet | Sign in with the **gate tablet login** → face punch IN/OUT. On the gate kiosk, **Register face** (top right) lets an HR / manager / accountant / owner sign in for 15 minutes to register faces right there; the gate stays signed in and **Back to punching** returns to the kiosk. A separate tablet signed in with an HR / manager login opens Face Registration directly. |

**Server addresses.** On first start the app asks for:
- **Office Wi-Fi address**: the "Android apps" line in the server window, e.g. `https://192.168.1.5:8443`. Typing just `192.168.1.5` is enough. The server makes its own certificate on first start (`server-data/tls/`). The app shows a **check code** once; it must match the "App check code" in the server window. Then press *It matches*.
- **Outside address** (optional): your fixed https address (named Cloudflare tunnel on your own domain). The app opens the address that worked last time straight away and checks both at the same time, so moving between the office Wi-Fi and mobile data switches over in a few seconds.
- **Start-up speed**: the face-recognition files (about 8 MB) are downloaded once and kept on the tablet for a month; after that the face app usually opens in a few seconds.
- On the face tablet, an optional **Settings PIN**. Settings open from the "Can't reach uBMS" screen, or on the kiosk by **holding the clock for 3 seconds**; *Sign this tablet out* there switches a tablet between gate and registration mode.

The camera only works over **https**, which is why the server now also listens on port **8443** (`HTTPS_PORT`, `0` = off). The office https address and the outside address keep separate logins, so a phone that uses both signs in once on each.

**In the apps:** printing (invoices, payslips, letters, reports) opens Android's print / *Save as PDF*; CSV exports are saved to *Downloads/uBMS*; outside links (WhatsApp, maps) open in their own apps; Back goes back a screen. The face app keeps the screen on, hides the system bars, and ignores Back. To lock a tablet to the app, use Android's *App pinning* (Settings → Security), or set the app as device owner kiosk with your MDM.

**Building the APKs** (one-time setup, already done on the development PC):
1. `winget install Microsoft.OpenJDK.21`
2. Android SDK command-line tools in `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest`, then `android sdk install platforms/android-35 build-tools/35.0.0` (the `android` tool in that folder; it replaced `sdkmanager`).
3. Double-click **`build-apk.bat`**. The APKs land in `apk/`. Copy them to the phones (WhatsApp / USB / Drive) and open them; Android asks once to allow installing from that source.

The first build makes the **signing key** `android/keystore/ubms-release.jks` with its password in `android/keystore.properties` (both kept out of git). **Back both up.** Android only installs an update over the old app when it is signed with the same key; without it everyone has to uninstall and sign in again.

### Finding your way around

Colours, page background and corner sizes are set in one place, `js/theme.js` (then `npm run build:css`). Blue = main action, selected, approved or in work; amber = waiting; green = delivered or paid; red = rejected or overdue; grey = cancelled or draft. The server prepares the screens once, so pages open fast and need no internet; a browser fetches again only the lists that changed (v4.46). Receipts are saved together with the bill they pay; the owner can cancel a wrong receipt from Payment In, and the bill becomes due again. The Order Register uses the full width on large screens and shows one next step per order, with other actions under ⋯ (v4.48); the Production Floor is one list in the same style (v4.49). Print / PDF always prints the saved bill, with the company name, address, phone, email and GSTIN from Settings → Company & Rates (v4.43: no jurisdiction line in the terms).

The dashboard lists what needs attention for the signed-in role, shows real figures, and has one search (Ctrl+K) for orders, bills and customers. The side menu lists every module by name (« makes it narrow). The open screen is part of the address, so Refresh stays on it, Back goes to the screen before, and a screen can be bookmarked. Order statuses use the same names on every screen: Awaiting Approval, Approved, Paper Cutting, Printing, Punching, Handwork, Ready to Dispatch, Dispatched, Delivered.

### Phones in a browser

Without the Android app, each person can still open `/staff` in the phone's browser, sign in, and add it to the home screen. The app shows their punches for today, their pay, leave and work entries. Punching itself is done at the face kiosk (below); the QR punch was removed in v4.6. Anyone who could not punch is added by HR in **Attendance & Payroll → Daily Attendance → + Add Custom Punch**, or asks HR from the phone with "tell HR the time".

### Face punch at the gate

1. **Attendance & Payroll → Setup ▾ → Face Punch → Create gate tablet login.** Note the username and password. This login can only run the kiosk; it can't see orders, pay or accounts.
2. On the gate tablet, install **uBMS Face** and sign in with that login (or, in a browser, open the https address followed by **`/kiosk`** and tap **Full screen**). The first start takes about a minute while the recognition models load.
3. **Register each person**: on the gate tablet tap **Register face** (top right) and sign in with your own HR / manager login; or in the uBMS Face app signed in with an HR / manager login, or on the office Face Punch page (Face Punch → Register). Do it on the gate tablet itself if possible, in the gate's light. Read the consent text to them, tick the box, and take 5 samples (straight, left, right, chin up, straight). Only a face "fingerprint" of 128 numbers is stored, not photos.
4. People look at the tablet, blink when asked, and see **IN ✓ / OUT ✓** with their name. If they're not recognised, HR adds the time in Daily Attendance.
5. During the first week, check the **Recognition report** at the bottom of the Face Punch page (first-try %, confidence per person). Register again anyone with low confidence.

**Placement:** face height; light in front of people, **not behind them** (don't face the open gate); 50–80 cm away.
**Accuracy:** recognition runs on the tablet using face-api (MIT). In testing, the same face in different light scored 0.11–0.16 and different people 0.57–0.72, against a strictness limit of 0.45. A still photo held to the camera was not punched, because of the blink/head-turn check. A video of the person could still fool a normal camera, which is why a snapshot of every punch is kept for 90 days. Face data is deleted with **Delete** on the Face Punch page.

### Payroll rules

Set in **Attendance & Payroll → Payroll Rules & Holidays** (owner only):

| Rule | Default |
|---|---|
| Monthly salary | ÷ days in the month; Sundays (weekly off) and holidays are paid |
| Daily wage | paid for days worked (half day = ½) |
| Late arrival | after the shift's grace minutes, the **exact minutes late** are cut at the hourly rate (from shift start) |
| Leaving early | exact minutes before shift end are cut |
| Half day | worked less than 4.5 hours |
| Overtime | counted after 30 minutes extra, in 30-minute steps, at 1× the hourly rate; **paid only after a supervisor approves it**. Work on a Sunday or holiday is all overtime. |
| Forgotten OUT punch | shown as *Missed OUT*; the month can't be approved until HR enters the time or marks the day |
| Two payments a month | **1–15 payment** (from the 16th): exactly what was earned on days 1–15. **Month-end payment**: the whole month's pay less what was paid for 1–15, less loan EMI, bonus/deductions |
| Salary advance | cut in full from the next payment made after it (given on 3 Dec → the 16–30 Nov payment; given on 23 Dec → the 1–15 Dec payment if not yet paid), or the payment chosen; the rest carries over if pay isn't enough |
| Loan EMI | cut at the month-end payment, never more than 50% of that month's pay; can be skipped for one month |

Hourly rate = monthly salary ÷ days in the month ÷ shift hours (₹30,000 in a 30-day month with an 8-hour shift = ₹125/hour). The same rate is used for labour in the production costing register.

| Sandwich rule | **off** by default; when switched on, a Sunday/holiday is not paid if the person is absent on the working day before and after it |

**Salary changes** are entered in Employees → Salary history with the date they start. Days before that date keep the old salary, so a raise from the 16th is paid half-and-half that month. Approved months are never changed.

**Leave:** leave types and yearly quotas (default Paid leave 12, Sick leave 6, Leave without pay unlimited; year April–March) are set in Leave & Requests. Someone who joins during the year gets the quota for the remaining months. Staff ask for leave from their phone and HR approves it; approved leave is marked on attendance automatically.

**Forgotten OUT punch:** staff see a reminder in the phone app (and on the gate kiosk the next morning) and can send the time to HR; HR approves it with one tap.

**Full & final settlement** (Employees → person → Full & final): wages from the last paid month up to the last working day, optional pay for unused paid leave, other additions or deductions, minus the whole loan balance and open advances. Confirming disables the login, deletes face data, closes loans, leaves the person out of later payroll, posts the payment to the accounts, and prints a settlement letter.

**Change History** shows every change to attendance, salaries, leave, overtime, advances and payroll months, with who made it and when (including changes made on the older attendance screens).

**Closing a month:** Monthly Payroll → fix missed punches → approve overtime → *Approve & lock month* (attendance for that month is then locked) → pay each person with the **Pay** button on their row (own mode, date and reference), or *Pay all unpaid* for everyone left. Advances and EMIs are recovered, the payment goes into the cash/bank book, and payslips show as paid on staff phones. Only the owner can reopen an approved month, and only before anything is paid.

### Payroll reports

**Attendance & Payroll → Payroll Reports.** Every figure comes from the same calculation as Monthly Payroll. Each report has *Excel (CSV)* and *Print / PDF* (choose "Save as PDF" in the print window).

| Report | What it shows |
|---|---|
| One employee | One person, one month: every day (IN/OUT, worked, late, early, OT and its status, HR notes) and the full pay calculation, with signature lines |
| Late & Overtime | Everyone for a month: late days, minutes and cut; early leaving; OT days, pending, approved, rejected; OT pay. Optional day-wise detail |
| Loans & Advances | Running loans: principal, EMI, repaid, balance, EMIs left, end month, EMI history; open salary advances |
| Muster Roll | Everyone × every day: P, ½, A, WO, H, L, LWP, M (missed punch), with totals |
| Salary Payment Sheet | Paid days, gross, deductions, net, payment date/mode and a signature column |
| Yearly Summary | Month by month per person (net, gross, paid days, absences, late minutes or OT hours) with totals; defaults to the current financial year |

### Backups

A copy of the database is written to `server-data/backups/` every day, and the last 14 days are kept. You can also back up any time from **Settings → Company & Rates → Back up now**. Copy that folder to a pen drive or cloud drive regularly.

---

## Architecture

```
Browser (React 18, built Tailwind styles)            Phones (/staff, plain JS, installable)
   │   login cookie, only changed fields are sent           │
   ▼                                                         ▼
Node.js server (server/)  ── auth.js      logins, sessions, password hashing (scrypt)
                          ── roles.js     roles → permissions
                          ── access.js    who may read/write which record; field-level merge
                          ── workflow.js  automatic stages, handwork batches, dispatch → bill
                          ── operations.js production entries, costing, handwork
                          ── accounting.js expenses, purchases, cash book, P&L, GST, profit
                          ── payroll.js   punch in/out (kiosk), attendance register
                          ── payrollEngine.js day-by-day attendance, pay rules, month approve/pay
                          ── face.js      face registration, kiosk punch, snapshots, report
                          ── hr.js        employee profiles, salary history, leave, corrections, change history
                          ── settlement.js full & final settlement
   │
   ▼
SQLite database (server-data/ubms.db) — one row per record, writes in transactions
```

**Why saves no longer overwrite each other:** the browser sends only the fields it changed (`js/data.js`). The server merges them into the latest stored record. Two people changing different things on the same order both keep their changes. Creating a record with a number someone else just used is refused rather than overwriting it.

## Project structure

```
Ubms/
├── start-ubms.bat / server.ps1     Start the server (Windows); start-ubms.bat updates first
├── update-ubms.bat                 Get the latest uBMS (git pull, skipped if local edits)
├── start-tunnel.bat                https address for phones and customers
├── build-apk.bat                   Build the two Android apps into apk/
├── android/                        Android apps (one Java project, flavours ubms + face)
│   └── app/src/main/java/com/ubms/shell/
│       ├── MainActivity.java       Full-screen server view, camera, file picker, back
│       ├── SettingsActivity.java   Server addresses, trust office certificate, sign out
│       ├── NativeBridge.java       window.uBMSNative: print, save file, settings
│       ├── Pinning.java            Office certificate trusted by fingerprint
│       └── ServerConfig.java       Saved addresses, office first then outside
├── server/                         Node.js server (see Architecture)
│   └── tests/flow.test.js          End-to-end test of the whole flow
├── index.html                      Main app (staff and customers)
├── staff.html, js/staff.js         Phone app for staff
├── kiosk.html, js/kiosk.js         Gate face-punch kiosk
├── face-register.html, js/faceRegister.js  Face registration screen (uBMS Face app, HR login)
├── js/native.js                    Print / downloads / popups inside the Android apps
├── js/faceEngine.js                Face recognition on the device (uses lib/face)
├── js/
│   ├── app.js                      Sign-in, role-based shell, live refresh
│   ├── data.js                     Server connection, navigation per permission, ledgers
│   └── components/
│       ├── Auth.js                 Sign-in / change password
│       ├── Modules.js              Shared UI, module router, order stage tracker, pipeline
│       ├── ProductionModule.js     Production floor + costing register
│       ├── HandworkDispatch.js     Handwork, handwork costing, dispatch, auto bills
│       ├── AccountingModule.js     Accounting screens
│       ├── AdminSettings.js        Users & access, company & rates, My Work
│       ├── PayrollModule.js        Monthly payroll, overtime, advances, rules, face registration & report
│       ├── PayrollReports.js       Payroll reports
│       ├── HrModule.js             Employees, leave & requests, change history, my leave
│       ├── AdminPortal.js          Orders, billing, stock, payroll screens
│       ├── CustomerPortal.js       Customer portal
│       └── …                       Header, sidebar, dashboard, cropper, invoice print
├── css/tailwind.css                Built styles so the app works without internet
├── data/*.json                     Seed data imported on first run (not updated after)
├── lib/                            React, Babel (used by the server), face-api + models (MIT)
└── server-data/                    Database, backups, first-run passwords (not in git)
```

## Development

```bash
npm test             # end-to-end and billing tests on an in-memory database
npm start            # start the server
npm run build:css    # rebuild css/tailwind.css after adding new class names
```

## Maintenance & contribution policy

> [!IMPORTANT]
> **Mandatory update on push**: for every push, `README.md`, `STATUS.md` and `LOG.md` **must be updated** to reflect new features, fixes, architecture changes or milestone progress.

For the date-wise changelog see [LOG.md](LOG.md).
