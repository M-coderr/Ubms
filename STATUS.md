# Project Status — uBMS

**Current Status**: 🟢 Active Development — v4.0 adds the real backend, logins/roles and the automated flow  
**Branch**: `main` (stable) · `beta` (testing)  
**Repository**: [https://github.com/M-coderr/Ubms.git](https://github.com/M-coderr/Ubms.git)  
**Version**: 4.50  
**Last Updated**: December 28, 2026  
**Server**: `http://localhost:8080/` (Node.js 22.13+ with built-in SQLite; `start-ubms.bat`)

## Project Aim

One system for the whole factory, used by everyone with role-based access:
**Orders → Approval → Production (cutting, printing, punching) → Handwork → Dispatch → Billing → Accounting**, plus **Payroll with face punch at the gate**.
Orders move between stages automatically; customers see only the current stage; every job has a production cost (paper + material + labour) and handwork is costed separately.

---

## Standing Maintenance Policy

> [!IMPORTANT]
> **Commit & Push Requirement**: Every push to the Git repository **must** include an update to both `README.md` and `STATUS.md`, and synchronize with `LOG.md`. Any new features, component adjustments, bug fixes, or schema alterations must be documented here in the changelog and reflected in the feature matrix.

---

## Feature Completion Matrix

| Module | Sub-feature | Status | Description |
|---|---|---|---|
| **Design & UI System** | Blue Light Theme (v4.41) | ✅ Complete | Light cool grey page, white cards, one blue for main actions; all set in `js/theme.js` |
| | Bespoke uBMS Visual Language | ✅ Complete | Unique manufacturing-oriented terminology, zero SaaS clone copycat elements |
| | Responsive Layout | ✅ Complete | Fluid 2-column studio grid and mobile-friendly viewports |
| | Two-Tier Navigation System | ✅ Complete | Level 1 Module Groups on Left Sidebar (icon + name, can be narrowed) + Level 2 Dynamic Sub-Tabs on Top Bar; Back and Refresh keep the screen (v4.40) |
| | Office dashboard and search (v4.45) | ✅ Complete | Attention list, real figures and search by role (`js/components/OfficeDashboard.js`) |
| | One set of status names (v4.40) | ✅ Complete | Every screen shows the same order status, from the shared list in `js/data.js` |
| **Backend & Security (v4.0)** | Node.js + SQLite server | ✅ Complete | `server/`: per-record storage, transactions, daily backups, first-run import of `data/*.json` |
| | Logins & sessions | ✅ Complete | Own username/password per person (scrypt), forced change of temporary password, 30-day sessions, brute-force lockout |
| | Role-based access | ✅ Complete | 10 roles (`server/roles.js`); menus filtered per role; server checks every read and write; customers see only their own data |
| | No lost saves | ✅ Complete | Browser sends only changed fields; server merges per field; duplicate new IDs refused |
| | Users & Access screen | ✅ Complete | Create logins, change roles, reset passwords, disable logins, add staff/customers |
| | Persona switcher | ❌ Removed | Replaced by real sign-in |
| | Test user dropdown (v4.4) | ✅ Complete | Owner-only floating switcher on every screen (office + phone); acts with the chosen user's rights; Settings → Testing toggle |
| **Automated Flow (v4.0)** | Stage engine | ✅ Complete | Pending → Approved → Cutting → Printing → Punching → Handwork → Ready → Dispatched → Delivered, derived on the server after each change |
| | Customer stage tracker | ✅ Complete | Customers see the stage bar on their order register; internal notes/costs never sent to them |
| | Live Order Pipeline | ✅ Complete | Board of all open orders by stage |
| **Production (v4.0)** | Production Floor | ✅ Complete | Step entries with crew (min crew per step), start/finish time or timer, good/waste sheets, auto waste, paper stock deducted at cutting |
| **Job cards (v4.4)** | One job card per item | ✅ Complete | `JO-0001` numbering (no customer code, never reused), one record per pc (`JO-0001-P1`), wastage 200 per full 5,000 (min 200), ups/colours per pc, sheets auto, stock warning, priority + note, hold / cancel with reason, print ticket |
| | Shop-floor flow | ✅ Complete | Cutting: one-tap Mark cut. Printing/punching: Start with helpers (busy staff blocked, min crew enforced) → End with sheets; time × crew rates = labour cost; helpers see the running job on their phone |
| | Karigar assignment | ✅ Complete | Handwork appears once all pcs are punched; manager assigns one karigar per item; only that karigar enters tags made; billing and handwork costing use that number |
| | Per-item dispatch & bill alert | ✅ Complete | Each finished item can be dispatched alone; bill qty = tags made; draft bill flagged when above order + wastage |
| | Costing Register | ✅ Complete | Paper + material + labour (hours × crew hourly cost from salary) per job and per order; CSV export |
| **Handwork (v4.0)** | Auto batches & entries | ✅ Complete | Batch per item with dori/plastic once its cards are punched; pieces per karigar; piece wages kept in Handwork, not in attendance payroll (4.9) |
| | Handwork Costing | ✅ Complete | Separate from production; labour + material vs. charged to customer |
| **Dispatch & Billing (v4.0)** | Dispatch queue | ✅ Complete | Carrier, LR no., packages, quantity sent; mark delivered |
| | Auto bill on dispatch | ✅ Complete | Draft invoice with item images and dispatched qty; review & finalize; customers see only final bills |
| **Accounting (v4.0)** | Overview & P&L | ✅ Complete | Sales, purchases, expenses by category, salaries, handwork wages, net profit |
| | Expenses, Purchases & Vendors | ✅ Complete | Supplier bills with payments; paper lines add catalog stock |
| | Cash & Bank Book | ✅ Complete | Receipts, expenses, supplier payments, salaries, manual entries with running balance |
| | Profit per Order, GST Summary | ✅ Complete | Billed value − production − handwork cost; output vs input GST |
| | Receipts (v4.46) | ✅ Complete | Saved together with the bill by the server; owner can cancel a wrong one with a reason |
| **Face Punch (v4.1)** | Gate kiosk `/kiosk` | ✅ Complete | On-device face recognition (face-api), blink/head-turn check, snapshot per punch (90 days), dedicated kiosk login |
| | Face Registration | ✅ Complete | Consent, 5 guided samples, same-face and look-alike checks, delete face data |
| | Face Punch report | ✅ Complete | First-try %, confidence per person, failures per day, snapshots — bottom of the Face Punch page (v4.6) |
| **Payroll Engine (v4.1)** | Rules | ✅ Complete | Salary ÷ days in month (Sundays/holidays paid), exact late/early minutes cut, OT after 30 min in 30-min steps at 1× with approval, half day < 4.5 h |
| | Month close | ✅ Complete | Missed-punch fixes required, approve & lock, mark paid, advances + loan EMIs (max 50%) recovered, cash book posting, payslips |
| | Employees & salary history (v4.3) | ✅ Complete | Joining date, bank/UPI, effective-dated salary changes paid day by day |
| | Leave & staff requests (v4.3) | ✅ Complete | Quotas pro-rated for joiners, phone requests, HR approval, punch corrections, missed-punch reminders |
| | Full & final settlement (v4.3) | ✅ Complete | Wages to last day, leave encashment, loan/advance recovery, login and face closed, letter |
| | Change history (v4.3) | ✅ Complete | All payroll-related changes with who/when |
| | Sandwich rule (v4.3) | ✅ Complete | Setting, off by default |
| | Payroll Reports (v4.2) | ✅ Complete | Employee monthly report, late & OT, loans & advances, muster roll, salary payment sheet, yearly summary; CSV + print/PDF |
| | Overtime approvals, advances, holidays | ✅ Complete | Supervisors approve OT; salary advances recovered next salary; holiday list |
| **Android apps (v4.16)** | uBMS app | ✅ Built | APK `com.ubms.app`: role-based screens from the server, shop-floor roles get phone screens; print/PDF, CSV to Downloads, file picker, camera |
| | uBMS Face app | ✅ Built | APK `com.ubms.face`: gate login → face punch kiosk; **Register face** button on the kiosk (HR/manager signs in for 15 min, gate stays signed in); HR/manager login → face registration; keeps screen on, full screen, settings PIN |
| | Office https + trust | ✅ Complete | Server makes its own certificate (`server-data/tls`, port 8443); apps trust it by check code; office address first, outside https second |
| | Build | ✅ Complete | `build-apk.bat` (JDK 21 + Android SDK 35), signing key made once in `android/keystore` (back up) |
| **Mobile & Punch (v4.0)** | Staff phone app `/staff` | ✅ Complete | Installable; today's punches; my pay (this & last month); production and handwork entries |
| | QR punch (gate screen, printed QR, phone scan) | 🗑️ Removed (v4.6) | Punching is by face kiosk; HR adds missing times |
| **Customer Portal** | Production Order Studio | ✅ Complete | Bespoke garment accessory order workshop: Specification Sheet + Visual Proof Canvas & Job Ticket |
| | Edit Manufacturing Order Parity | ✅ Complete | Full feature parity in Edit Modal: PaperCatalogCombobox (30 papers), Product Size, 1/2/3 PC tag layers, PU Leather specs, 3-way Fasteners (None/Reg/Custom), artwork upload, and notes |
| | Fastener Rates Decoupled | ✅ Complete | Hidden fastener rates on place order; clean None / Regular / Custom options |
| | Visual Artwork Framing & Proof | ✅ Complete | Hangtag blueprint silhouette, 3mm hole-punch guide, prepress alignment canvas |
| | In-Browser Artwork Cropper | ✅ Complete | Interactive 8-handle image framing with aspect ratio presets (`2:3`, `1:1`, `1:2`, `3:4`), zoom, rotation |
| | Artwork Lightbox | ✅ Complete | High-resolution popover preview for all uploaded artworks |
| | Order Register & Filter | ✅ Complete | Per-column search row, status pills filter, real-time counters, priority badges |
| | Invoicing & PDF Print | ✅ Complete | View invoices and trigger print/PDF export |
| | Outstanding Aging Ledger | ✅ Complete | Unified statement of all unpaid bills, partially paid bills, and unallocated advance payments on account, with Net Outstanding netting, filter tabs, and settlement footer |
| | General Ledger Journal | ✅ Complete | Full debit/credit/balance statement of accounts |
| | Account Manager Chat | ✅ Complete | Real-time direct chat interface with assigned account manager |
| **Admin Portal** | Executive Dashboard | ✅ Complete | Revenue, active jobs, pipeline summary, overdue alerts |
| | All Orders & Kanban | ✅ Complete | Per-column search row matching customer side, view mode toggle (Table/Kanban) |
| | Mandatory Order Approval Gate | ✅ Complete | Orders must be approved before production start; 'Start Production' button strictly removed until order is approved |
| | Order Review & Fastener Rate Overrides | ✅ Complete | Dedicated Order Review Modal with live rate overrides (0.40 custom dori, 0.15 custom plastic default), unit price & commercials recalculation |
| | Multi-User Concurrency Engine | ✅ Complete | Thread-monitor mutex locked `/api/create-order` endpoint guaranteeing unique dual IDs |
| | Party & Brand Search Studio | ✅ Complete | Quick-clickable party chips and floating autocomplete dropdown matching brand UX |
| | Production Flow Pipeline | ✅ Complete | Dynamic 5-step cycle, multi-card split job tickets, 9 mandatory fields, exact sheet issuance |
| | Artwork Preview & Crop | ✅ Complete | Visual image preview thumbnail on each job card with integrated hover crop editor and upload action |
| | Compact Job Card Identification | ✅ Complete | Formatted as `JO_01_P1`, `JO_01_P2` with Customer Order ID (`Order: MGC01`) right below |
| | Dynamic Operator Assignment | ✅ Complete | Configurable operator dropdowns in Cutting (`Ramesh`), Printing (`Kanu`), and Punching (`Shivakant`) |
| | Automated Wastage Tracking | ✅ Complete | Operators enter good sheets/tags; system auto-calculates live wastage without manual waste typing |
| | Handwork Tag Piece-Rate Count | ✅ Complete | Handwork output recorded strictly in finished completed tags (pcs/tags, not sheets) |
| | Wastage Rule Engine | ✅ Complete | 200 extra tags per 5,000 tags (5k→5.2k, 10k→10.4k) with exact sheets issued without post-buffers |
| | Paper Catalog Management | ✅ Complete | Master paper sizes, GSM, finishes, vendor rates, Paper# numbering, 30 preserved actual papers |
| | Inventory & Raw Materials | ✅ Complete | Real-time stock counts for boards, dori spools, plastic locks, and ink |
| **Billing & Finance Suite** | Create Invoice Studio | ✅ Complete | Dual-mode billing (Bill from Order vs Direct Custom Invoice) with dynamic line items, GST rate selector, and instant Print preview |
| | Commercial Invoice List | ✅ Complete | Invoice-level registry with KPI financial metrics, global search, status tabs (Paid/Unpaid/Partial/Overdue), and 1-click Pay In |
| | Commercial Invoice Register | ✅ Complete | Item-level sales registry with per-column real-time search row, artwork lightbox, item specifications, trims, and GST tax computation |
| | Payment In (Receipts Hub) | ✅ Complete | Client collections recording, invoice knock-off selector with 1-click full due fill, and collections ledger |
| | General Ledger Journal | ✅ Complete | Party-wise double-entry statement of account with debits, credits, running balance, and quick party selection chips |
| | Outstanding & Aging Ledger | ✅ Complete | Receivables aging analysis (0-30d, 31-60d, 60+d overdue) with party-wise breakdown cards and direct collection shortcuts |
| **Attendance & Payroll** | Dedicated Left Nav Module | ✅ Complete | Completely decoupled from Production Flow with bespoke Biometric Left Nav icon |
| | Daily Attendance (v4.6) | ✅ Complete | Today's staff / present / absent summary on top of the editable punch register (old separate dashboard merged in) |
| | Instant Punch Time Inline Editor | ✅ Complete | Click-to-edit Check-In/Out times with instant inline inputs, Enter key save, and automatic recalculation of hours worked, overtime, and late status |
| | Staff Loans & Advance EMI Ledger | ✅ Complete | PagarBook-style staff loan management: grant advances, track monthly EMIs, auto-deduct EMIs from salary slips, and view repayment history |
| | Month-Wise Attendance Reports | ✅ Complete | Monthly analytics tracking on-time days, late arrival marks, overtime hours & earnings, plus an interactive 31-day visual calendar sheet |
| | Staff enrollment | ✅ Complete | One place: Employees → + Add employee (Settings → Users & Access). Old duplicate Add Employee buttons/modal removed in v4.6 |
| | Shift Types (Daily vs Monthly Basis) | ✅ Complete | PagarBook-compliant shift categorization & salary computation engine supporting Daily Wages (per day present) and Monthly Basis (pro-rated salary) |
| | Shift assignment | ✅ Complete | Set per person in Employees → Details (the duplicate matrix on the Shifts page was removed in v4.6) |
| | Shift-Based Payroll Computation | ✅ Complete | Working days pro-ration, daily wage multiplication, overtime pay, piece-rate earnings, loan EMI deductions, and instant 'Disburse Salary' actions |
| | Unified Android App Simulator | 🗑️ Removed | QR / Face Scan / Geofence punch terminal removed (Dec 3, 2026) |

---

## Recent Milestones & Changelog

### Version 4.50 — December 28, 2026
- Order form: auto-crop works on artwork with a border line, leaves size labels out, and runs by itself when a set has no pictures yet (saved only with Save & print). The size of each pc can be typed in the form. Larger pictures, shorter text.

### Version 4.49 — December 28, 2026
- Production Floor redesigned from a 2x2 grid to one list: the job card on the left, a line per pc with Cutting / Printing / Punching as columns, and one next-step button. Hold, manual entry and cancel are under ⋯. Orders without a job card are the first lines. Waste above 20% of the sheets shows in red.

### Version 4.48 — December 28, 2026
- Order Register, Status column redesigned: the status, one next step (Enter rates, Approve, Start production, Open production, Open handwork, Dispatch) and a ⋯ menu for Review, Reject, Cancel and moving back. Blue buttons only where something is waiting for you.

### Version 4.47 — December 28, 2026
- Order Register: wider Dori & Plastic, order number on one line and full totals on wide screens; more space around the tags; a picture that cannot be opened shows an ART box.
- Broken sample pictures in old orders and bills are repaired once when the server starts.

### Version 4.46 — December 28, 2026
Full check of the project: wrong figures, risky saves and slow loading fixed.
- **Figures**: profit, GST and profit per order use the bill value after discount; old bills without a subtotal are counted; cancelled bills are not "to collect"; dates before 5:30 AM fall on the right day; cancelled job cards that were never cut cost no paper.
- **Payments**: a receipt and its bill are saved together, a double click makes one receipt, and the owner can cancel a wrong receipt.
- **Attendance**: Daily Attendance lists every staff member and a correction changes only the chosen day (before, "Mark as" changed every day of that person). Hours and overtime follow the payroll rules. Sample loans no longer appear.
- **Safety**: after approval only an approver can change quantity or rate; dispatch refuses 0 quantity; deleting a purchase takes its paper back out of stock; resetting a password signs that person out everywhere; opening cash and bank balances are visible to accounts only.
- **Speed**: screens are prepared by the server, nothing is loaded from the internet, and only changed lists are fetched again.
- **Screens**: Order Register, Invoice List, Invoice Register and the customer's registers fit a 1366 px laptop; invoice totals leave out drafts.

### Version 4.45 — December 24, 2026
- New office dashboard: a "Needs your attention" list (overdue bills, approvals, draft bills, overtime, requests, dispatch, job cards, low stock), real figures, a 6-month billed / received chart and open orders by step. Everyone sees only what their role can act on, and every line opens the right screen.
- Search on the dashboard finds orders, bills and customers. The office "Ask Assistant" with its fixed answers is removed.

### Version 4.44 — December 24, 2026
- Customer order form matches Place Order (v4.39): no rate, tag size or delivery date; "Rate pending" in the customer's register until the order is approved; the item on screen is booked with the same checks (no silent drop); server errors shown; no placeholder picture; repeat items keep their size, show last time's rate, and the pick clears after adding; each item New / Repeat. Edit order: rate shown read-only, no tag size.
- Server: customer bookings are saved with no prices, delivery date or urgency; a customer edit cannot change a rate; an item's "last time" rate is looked up from the party's earlier orders (not taken from the browser).

### Version 4.43 — December 24, 2026
- Printed bills no longer say "Subject to Ahmedabad jurisdiction"; the rest of the terms is unchanged.

### Version 4.42 — December 24, 2026
- Printed bills show your own company name, address, phone, email and GSTIN from Settings → Company & Rates, instead of made-up details. Empty fields are left out, and the office sees a note naming them.

### Version 4.41 — December 24, 2026
- Print / PDF always prints the saved bill (number, dates, amounts). Before, Invoice List, Invoice Register and the dashboard could print the order instead, under a made-up number. Paid and part-paid bills now say so on the print.
- Blue theme: one blue for the main button, links and the selected menu item; light grey page with white cards; the same corners everywhere.
- Status colours have one meaning each: amber waiting, blue approved or in work, green delivered or paid, red rejected or overdue, grey cancelled or draft.

### Version 4.40 — December 24, 2026
- Side menu shows the name of every module (not only icons); the « button makes it narrow, with the names under the icons.
- Refresh stays on the open screen; the browser's / Android's Back button goes to the screen before. While a window (order review, payment …) is open, Back does not leave it.
- Small text (8–11 px) raised to at least 12 px on all office and customer screens.
- One set of order status names and colours on the dashboard, registers, pipeline and customer portal (e.g. "Awaiting Approval", "Printing").
- Fixed garbled characters on Create Invoice (•, ✓, ₹). Test user switch is a small pill that opens on click and no longer covers the phone app's bottom menu.

### Version 4.39 — December 24, 2026
- Place Order cleaned up: no rate, tag size or delivery date on the booking page (the rate is entered by whoever approves). New: Normal / Urgent. Production notes stay internal (no longer shown to the customer). The item on screen is booked with the same checks as "Add Another Article"; a half-filled item is refused with a message instead of being dropped. If the server refuses the booking, the reason is shown. No fake placeholder picture when no artwork is uploaded. Repeat items keep their size and show last time's rate as a hint; the repeat pick is cleared after adding, so it is not added twice. Each item remembers whether it is new or repeat (order type "Mixed" when both). Brand and past-item lists stay empty until a saved party is chosen. Pc names the same everywhere.
- Approval (Review Order): every item has its own qty, rate per tag, dori and plastic rate; order discount (0 to goods value). Approve stays off until every item has a rate; Approve buttons, the status dropdown and Bulk Approve open Review / skip orders without rates, and the server refuses approval without rates.
- Order form: no "Delivery by" (shows New / Repeat instead), production notes printed, URGENT from the order. Placeholder pictures are ignored; die new / repeat works without a size (same item and pc made before = repeat).

### Version 4.38 — December 24, 2026
- Daily Attendance with several punches: IN times in the IN column and OUT times in the OUT column, one line per pair ("inside now" / "no OUT" for an open pair). More than 2 pairs: first and latest shown, "+N more" opens all. Day detail in Monthly Payroll lists the pairs as "9:00 – 1:00".

### Version 4.37 — December 24, 2026
- Many punches in a day: Daily Attendance and the day detail show "N punches · time out" and open the full IN/OUT list on click (up to 4 punches still shown in one line).

### Version 4.36 — December 24, 2026
- Several punches in a day: only IN→OUT pairs are paid (in 10–2, in again 4–8 = 8 h; 2–4 not paid). Time punched out counts towards the shift break, so a lunch punch-out is not cut twice. A day ending on an IN (came back, never punched out) is a missed OUT for HR. Every punch is shown in the person's day detail and on Daily Attendance with the time out. Days already punched in open months are recalculated once on restart.

### Version 4.35 — December 24, 2026
- Greeting voice is now chosen from the voices the gate tablet actually has: the first man's English voice found (Google British male voices first, offline before online). The tablet reports its voices to the server; Attendance & Payroll → Setup → Face Punch → Recognition settings shows them in a **Voice on the gate tablet** list to pick from, and explains how to download a man's voice when the tablet has none. New APK (4.35).

### Version 4.34 — December 24, 2026
- The voice now says only the greeting ("Good morning, Meet."); the rest stays on the screen, and nothing is spoken when a punch fails. New voice: a calm, slightly deep British man, a little slower (in the style of a film AI butler; the tablet's own voices, not a copy of an actor's voice). Which voice, pitch and speed now come from the server, so future voice changes need no new APK. New APK (4.34).

### Version 4.33 — December 24, 2026
- The gate kiosk greets each person by first name on screen and aloud after the chime, with a line for the time of day: "Good morning, Meet. Have a great day!" (Mondays: "Have a great week!"), "Good afternoon … Welcome!", "Good evening … Have a good shift!", night "Have a good night shift!"; going out "Goodbye … Take care!", "See you soon!", "Thank you … Have a lovely evening!", "Good night, get home safe!", and on Saturday afternoon "Enjoy your Sunday!". A missed OUT adds "Please see HR about a missed punch." Switch: Attendance & Payroll → Setup → Face Punch → "Greet aloud on each punch". New APK (4.33) for the tablet's own voice; without it the browser's voice is used where it has one.

### Version 4.32 — December 24, 2026
- Face recognition gets ready several times faster. Most of the start-up wait was the tablet's graphics chip building its programs one by one on the first detection; now they are built all at once, and one program serves every picture size. On the development PC the kiosk camera can show 0.65 s after the page opens (before: about 3.5 s), fully warmed up at 1.7 s. Registered faces match exactly as before.
- Gap between two punches of one person is now 10 seconds (was 2 minutes; setting `minSecondsBetweenPunches` in the `punch` settings). So that someone standing at the camera after punching IN is not punched OUT 10 seconds later, the kiosk also waits until the person has stepped away.

### Version 4.31 — December 24, 2026
- Face punch no longer asks for a blink or head turn: it punches as soon as the person is recognised in 3 frames in a row. The check is switched off once on existing installs and can be turned back on in Attendance & Payroll → Setup → Face Punch.
- Success sounds on the gate kiosk: a bright rising chime for IN, a falling one for OUT, and a soft low double tone when it did not punch. No new APK needed.

### Version 4.30 — December 24, 2026
- Fix: Place Order booked the order for MG Creation when a new party name was typed. Now the order is booked only for a party picked from the list: typing a saved party's exact name selects it; an unknown name shows "Add new party" (company, contact, phone, GSTIN, short code), which saves and selects it; until then the order number and job ticket show "Party not selected" and Confirm & Book is refused with a message. A party name already saved cannot be added twice. Order desk (sales) staff can add parties too, but not customer logins.

### Version 4.29 — December 24, 2026
- Only Sundays are paid days off: no paid leave and no extra holidays. Leave types become one "Leave (no pay)"; the Holidays card, "Paid leave" / "Holiday" day choices, "PL left" and the holiday options in the rules are gone (existing settings switched once on restart). Setup page renamed "Payroll Rules".
- Monthly Payroll: "Paid days" column removed from the 1–15 and month-end tables (still in the person's detail and CSV).

### Version 4.28 — December 24, 2026
- uBMS Face opens much faster: the face-recognition files (about 8 MB) are now kept on the tablet for a month instead of 5 minutes, scripts are sent compressed, and unchanged files are not downloaded again. The app opens the address that worked last time straight away (checking the others at the same time), and the camera, face models and staff list load together. The first punch no longer waits for the detector to warm up.
- New start-up look for both apps: dark splash with the app icon, a matching loading screen, clearer "Can't reach uBMS" screen. On the kiosk: a start-up screen showing Camera / Face recognition / Registered staff as each is ready, dark sign-in cards, and the punch prompt in a card under the circle. New APKs needed (4.28).

### Version 4.27 — December 23, 2026
- Face Registration (tablet) list redesigned: progress bar, one-line To do / Done / All filter with counts, search icon, a round initial per person (green dot when registered), buttons lined up on the right, Redo + delete icon for registered faces, shorter header button.

### Version 4.26 — December 23, 2026
- Order form in A4 landscape, in the style of the factory's own printing forms: the item's pcs side by side (up to 3 per page), each with "NEW/REPEAT BUTTER & NEW/REPEAT DIE" (new in red, repeat in green), paper, large artwork, size, QTY, PRINTING COLOR (how many, and which underneath), PULLING sheets, DATE, and a Cut / Print / Punch strip. Item strip on top (tag qty, pcs with dori / plastic, order date, delivery, job no.), handwork / packing / dispatch / bill along the bottom.

### Version 4.25 — December 23, 2026
- Faces can be registered on the gate tablet itself: **Register face** on the kiosk asks for an HR / manager / accountant / owner login, opens Face Registration for 15 minutes, and **Back to punching** returns to the kiosk. The gate login stays signed in. No new APK needed.

### Version 4.24 — December 23, 2026
- Order form: ODN line under the job number removed.

### Version 4.23 — December 23, 2026
- Order form shows no client details: no party name, client order code or brand. Header is the item name with job no. and ODN; the order's note prints as "Note".

### Version 4.22 — December 23, 2026
- Order form redesigned (modern cards, colour, fits one A4 with up to 3 pcs). Each pc shows: Die new/repeat, Butter / positive new/repeat, Tag qty, Printing colours (how many and which, e.g. 2 COLOURS · RED, BLACK), Pulling (sheets to print), Date — then cutting / printing / punching.
- The order form dialog asks "Which colours" for each pc.

### Version 4.21 — December 23, 2026
- One order form per item replaces the separate printing forms and the old job ticket: "Order form" on each job card prints one A4 page that is the reference for all work till billing — item artwork, party, order, item, qty + wastage, dori / plastic, delivery date, notes; per pc its artwork, paper, size, ups, printing colour, pulling sheets, die / butter new or repeat; then cutting / printing / punching, handwork, packing, dispatch and bill no., filled in where already done and blank to write on otherwise. No prices.
- Item artwork is found wherever the order keeps it (pc, item or order artwork), also for older job cards, on the Production Floor, in handwork and on the form. Demo order pictures fixed (they did not show).

### Version 4.20 — December 23, 2026
- Printing order forms: "Printing forms" on each job card prints one A4 page per pc for the printing operator in the factory's layout — NEW/REPEAT BUTTER & NEW/REPEAT DIE, paper, the pc's artwork, size in inches, QTY, printing colour, PULLING sheets, ODN (order no._date). Die is worked out as repeat when a tag of the same size was made before; butter as repeat when the same item code's pc was printed before; both can be changed and are saved on the job card. Each pc can get its own artwork: "Auto-crop all pcs" finds the separate tags in the customer's combined artwork (left to right = P1, P2…), or crop / upload one by hand.

### Version 4.19 — December 23, 2026
- Test data (owner only, Setup → Payroll Rules & Holidays): fills made-up punches for every employee on days without a punch (late, early, absent, half day, overtime, a forgotten OUT this month), to try payroll; removed again in one click. A backup is made first.

### Version 4.18 — December 23, 2026
- Fix: an advance given after the 15th (e.g. Meet's ₹1,000 on 23 Dec) is now cut from that month's 1–15 payment while it is still unpaid, instead of waiting for month end. Existing advances not yet cut move automatically on restart.

### Version 4.17 — December 22, 2026
- Salary payments like payroll software: pay one person in parts (e.g. cash now, the rest by bank), each part in the cash / bank book; take back a wrong payment; hold a salary (Pay all skips it); arrears or recovery for a closed month go into the next open month's pay; bank sheet (account, IFSC, amount) for bulk transfer. Unpaid part of a 1–15 payment carries into the month-end payment.

### Version 4.16 — December 22, 2026
- Two Android apps instead of web pages: **uBMS** (everyone, screens follow the role) and **uBMS Face** (gate punch, or face registration with an HR / manager login). Built with `build-apk.bat` into `apk/`.
- The server also serves https on port 8443 with its own certificate, so the camera works on the office Wi-Fi; the apps trust it after checking the code shown in the server window.

### Version 4.15 — December 22, 2026
- The server restarts itself if it stops unexpectedly, and writes why to server-data\server-log.txt (it had closed on the owner's PC with only "Press any key to continue" showing). If it stops more than 5 times in 2 minutes it gives up and says so.

### Version 4.14 — December 4, 2026
- Salary in two parts. Monthly Payroll has a switch: **1–15 payment** (exact pay for days 1–15, paid from the 16th, one person or all, with Undo) and **Month-end payment** (whole month less what was paid for 1–15). Loan EMI, bonus and other deductions are only at month end.
- Advances are cut from the next payment after they are given (an advance on 3 Dec comes off the 16–30 Nov payment; one on 10 Dec off the 1–15 Dec payment), or from the payment chosen in "Cut from salary payment".

### Version 4.13 — December 3, 2026
- Restart warning: if uBMS was updated but the old server program is still running (screens new, server old, so new fields such as "Cut from salary of" are not saved), a red note asks to close the black uBMS window and double-click start-ubms.bat. The footer version now comes from the running server.

### Version 4.12 — December 3, 2026
- Salary advances have a **Cut from salary of** month. A new advance defaults to the previous month while that month's payroll is not yet approved (salary for November is paid in early December, so an advance given on 3 December comes out of it); otherwise its own month. The list shows "Cut from" for each advance, and it can be changed with Edit. If the chosen month is approved before the advance is cut, it moves to the next open month. Older advances without a choice keep their own month.

### Version 4.11 — December 3, 2026
- Typed staff search everywhere a person is chosen: Daily Attendance (Add punch), Leave & Requests (Enter leave), Change History filter (with "Everyone"), Payroll Reports (One employee) and Handwork (karigar for an entry, Assign karigar).
- Expand / Minimize removed from the staff portal: the compact tab bar is always shown; the large "Enterprise Operations Control" banner is gone (Paper Catalogs & Types is still in its menu).

### Version 4.10 — December 3, 2026
- Salary advances can be **edited** (person, amount, date, mode, reason) or **deleted** until part of them has been cut from salary, or while an approved-but-unpaid month already counts them (reopen that month first). Both are in Change History.
- Staff are picked by **typing a name** (search list with role) instead of a long dropdown, in New salary advance, Change advance and New staff loan.

### Version 4.9 — December 3, 2026
- Piece work (handwork) removed from attendance payroll: no longer added to gross pay, payslips, reports, CSV or full & final. Handwork entries still record pieces and labour cost for costing.
- Changes save by themselves: bonus, other deduction, reason and skip-EMI in a person's month; Payroll Rules; Holidays. A small "Saving… / Saved" note replaces the Save buttons.
- Advances and EMIs that could not be cut yet are shown: Monthly Payroll shows "of ₹50,000 owed" under the advance cut, and the person's month says how much is left for next month.

### Version 4.8 — December 3, 2026
- Attendance & Payroll pages cleaned up: every page has a plain title and a one-line description; emojis and symbol icons removed (buttons say Save, Cancel, Edit, Remove).
- Boxes removed where they repeated other things: Daily Attendance stat cards (now one line: present, late, absent), Staff loans stat cards (one line: lent, repaid, still due, EMI this month), Employees stat cards (counts moved into the Working / Left / All buttons), Face Punch strictness and blink cards (already in Recognition settings), the six large Payroll Reports cards (now buttons; the chosen report's description is the page subtitle).
- Shifts page renamed from "Factory Shift Master & Wage Calculation Rules"; each shift card shows grace time, pay basis, overtime rate and staff as a simple list.
- Clearer column names (Daily Attendance: Name, Shift, In, Out, Worked, Punched by, Mark as; Staff loans: Given on, Amount, EMI, Repaid, Still due).
- Script/CSS cache versions bumped so browsers load the new pages.

### Version 4.7 — December 3, 2026
- "+ Place Order" / "+ Order" / "+ Book Order" buttons removed from the top header and the tab bars (staff and customer). Orders → Place Order (and the dashboard's New Order) remain.
- Header and footer restyled to match the rest of the UI: they sit on the page background, with the same rounded tile, white pill and stone colours as the dashboard.
- Monthly Payroll: **Pay** button on each person's row once the month is approved, so salaries can be paid one by one (own mode, date, reference); the bulk button is now **Pay all unpaid**. Paying someone twice is refused.

### Version 4.6 — December 3, 2026
- QR punch removed completely: QR Punch Setup page, gate QR screen (`/gate`), printed QR, phone QR scan, the QR fallback on the face kiosk, `/api/punch*` routes and the saved QR sites/secrets. Punching is by face kiosk; HR adds missing times.
- Attendance & Payroll tabs grouped under **Attendance · Payroll · Staff**, with the rarely used **Setup ▾** pages (Shifts, Payroll Rules & Holidays, Face Punch) in one dropdown, so the bar fits on one line; Billing under **Bills · Payments**.
- Face Punch Report merged into the Face Registration page, now called **Face Punch**.
- Duplicates removed: Attendance Dashboard merged into **Daily Attendance**; Salary Advances + Staff Loans & EMI merged into **Loans & Advances**; shift coverage (dashboard) and shift assignment matrix (Shifts) removed, shifts are assigned in Employees; repeated "Attendance" banner and extra Add Employee buttons removed.

### Version 4.5 — December 3, 2026
- Orders & billing fixes: bulk approve/reject/move updates every selected order (previously only the last one stuck); review modal loads the item's Dori rate and keeps the order's GST/discount; status dropdowns offer only hand-set moves (dispatched/delivered refused by the server unless done through Dispatch); customer order edit keeps the order's other items, GST and the factory's fastener rates.
- Billing: Create Invoice bills the party chosen on that screen and hides items already billed (incl. auto bills); invoice/receipt numbers follow the current year; overpayment kept on account instead of lost; draft bills left out of ledgers, outstanding, dashboard totals and Payment In; auto bills carry the order discount and GST rate; finalizing keeps money already received; printed bill shows discount, GST rate, amount received and balance due.
- `server/tests/billing.test.js` (3 tests); 50 tests in total.

### Version 4.4 — December 3, 2026
- Job cards rebuilt on v4.3: one per item, pcs run separately, phone Start/End with helpers, one-tap cutting, karigar assignment and tags made, per-item dispatch, bill alert above order + wastage.
- Old job-card modal in the order register replaced by a short form (ups + colours per pc). Production floor timer kept in the browser replaced by server-side start/end.
- Owner-only test user dropdown on every screen. Dummy staff added: Dilip (cutting), Raju and Vikram (helpers), Sunita (karigar).
- Items without dori/plastic are counted from punching (sheets punched × ups, lowest pc) and billed at that count.
- `server/tests/jobs.test.js` (11 tests); 47 tests in total.

### Version 4.3 — December 3, 2026
- Employees screen (profile, bank/UPI, salary history), leave management, punch corrections and reminders, full & final settlement, change history, sandwich-rule setting.
- Old payroll UI removed; attendance dashboard now shows today only.
- 36 automated tests.

### Version 4.2 — December 3, 2026
- Payroll Reports: employee monthly report, late & overtime, loans & advances, muster roll, salary payment sheet, yearly summary (CSV and print/PDF). Replaces the old Monthly Reports tab.

### Version 4.1 — December 3, 2026
- Face punch kiosk for the gate tablet (`/kiosk`) with registration, consent, blink check, snapshots and accuracy report.
- New payroll engine with the agreed rules, overtime approvals, salary advances, holidays, month approve/lock/pay and payslips; accounts get salaries, advances and staff loans.
- 28 automated tests (`npm test`), plus a browser test of recognition with sample faces.

### Version 4.0 — December 1, 2026
- New Node.js + SQLite server replaces the PowerShell/JSON server; existing data imported on first run.
- Real sign-in with roles; persona switcher removed; server-side permission checks on all data.
- Automated order stages from approval to dispatch; customer stage tracker; live pipeline.
- Production Floor with crew/time/count entries and the production Costing Register.
- Handwork batches, entries and Handwork Costing; dispatch queue; draft bills created on dispatch.
- Accounting: P&L, expenses, purchases & vendors, cash & bank book, profit per order, GST summary.
- Staff phone app with QR punch (rotating gate code + location check) and own payslip.
- Offline stylesheet (`css/tailwind.css`), start scripts for Windows and the tunnel, daily backups, end-to-end tests (`npm test`).

*(For the complete date-wise changelog since project inception, see [LOG.md](LOG.md))*

### Version 3.11 — November 21, 2026
- **Unified Outstanding Ledger & Payments on Account Integration (Full Customer & Admin Parity)**:
  - **Comprehensive Accounts Receivable & Dues Ledger**:
    - Upgraded `computeOutstandingLedger(customerId, invoices, payments)` in `js/data.js` to process all three receivable categories:
      1. **Unpaid Bills**: Invoices with `paidAmount === 0` and `balanceDue > 0`.
      2. **Partially Paid Bills**: Invoices with `paidAmount > 0` and `balanceDue > 0`.
      3. **Payments on Account**: Unallocated receipts / advance payments made directly on account (`invoiceId` = `General Account`, `On Account`, `Advance`, `N/A`, etc.).
    - Implemented Net Outstanding calculation (`netOutstanding = totalBillsDue - totalPaymentOnAccount`), correctly handling both Net Receivables Due and Net Advance / Credit Balance situations.
  - **Customer Portal Outstanding Ledger UI**:
    - **4 High-Density KPI Cards**:
      1. *Net Outstanding*: Displays net position with dynamic badges (`Credit Balance` vs `Payment Due` vs `Settled`), net amount (e.g. `₹24,335.00 (Cr)` in emerald), and subtext comparison `Gross Bills: ₹... • Advance: ₹...`.
      2. *Unpaid Bills Due*: Gross bills balance pending with `Unpaid` vs `Partial Paid` counters.
      3. *Payment on Account*: Total advance receipts logged on customer account with unallocated receipt counter.
      4. *0-30 Days Aging (Current)*: Current bills due vs overdue (31d+) tracker.
    - **Interactive Type Filter Pills**: One-click pills (`All`, `Unpaid Bills`, `Partial Paid`, `Payment on Account`) with real-time record count badges.
    - **Enriched Ledger Table**:
      - `DOC / REF NO`: Document identifier with linked Order reference.
      - `TYPE & STATUS`: Visual semantic pills (`Unpaid Bill` in rose, `Partial Paid Bill` in sky, `Payment on Account` in emerald).
      - `DATE` & `DUE DATE`: Issue / receipt dates with aging status (`Current` vs `Xd overdue` in rose).
      - `TOTAL AMOUNT`, `PAID / ADJUSTED`, and `BALANCE DUE / (CREDIT)`: Explicit debit/credit impact (`+₹17,110.00` debit vs `-₹50,000.00 (Credit)` in emerald).
      - `ACTION`: Direct `View Bill` action for invoices and payment mode pill for advance receipts.
    - **Net Outstanding Settlement Summary Footer**: Dedicated table footer providing a comprehensive final summary of Gross Bills Due, On Account Credit, and Net Amount Payable / In Advance.
    - **Top Header Status Badge**: Synchronized top banner badge showing `Advance: ₹24,335.00 (Cr)` or `Due: ₹...`.
  - **Admin Portal Outstanding Ledger Parity**:
    - Upgraded `globalOutstanding` in `AdminPortal.js` to accept `payments`, track customer-level payments on account, and compute net balances.
    - Enriched Admin Outstanding KPI cards, party summary cards (displaying gross bills, on-account credit, and net due/advance per customer party), filter pills, unified breakdown table, and settlement summary footer.
  - **Automated Verification**:
    - Validated through headless Edge CDP automation across both Customer and Admin portals, capturing verified screenshots `customer_outstanding_ledger_verified.png` and `admin_outstanding_ledger_verified.png`.

### Version 3.10 — November 21, 2026
- **Edit Manufacturing Order Studio Parity & Server Multi-Byte Stream Reliability**:
  - Brought complete feature parity to the Customer Edit Order modal in `CustomerPortal.js` matching modern studio features: `PaperCatalogCombobox` (30 paper catalog boards with search), Product Size (L x B), Piece Composition selector (`1 PC`, `2 PC: Base + Upper`, `3 PC: Base + Middle + Upper`) with multi-card layer editing, PU Leather specs (Origin, Gauge, Size), and 3-button Handwork Fasteners (`None`, `Regular`, `Custom`) with decoupled custom rates.
  - Fixed server UTF-8 multi-byte stream reader bug in `server.ps1` to prevent TCP connection reset on request bodies containing multi-byte characters like `₹`.

### Version 3.9 — November 4, 2026
- **Instant Click-to-Edit Check In & Check Out Times in Daily Punch Register**:
  - Implemented interactive click-to-edit interface directly on `Check-In` and `Check-Out` cells in the Daily Punch Register (`daily_attendance`).
  - Clicking on any punch timestamp activates an inline input with Enter key save and Cancel shortcuts.
  - Automated PagarBook calculation engine:
    - Parses modified timestamps and recalculates net working minutes (deducting 1-hour lunch break for shifts $\ge$ 4 hours).
    - Recalculates `hoursWorked` and flags overtime if net hours exceed shift standard hours (`overtimeHours = hoursWorked - standardHours`).
    - Evaluates late arrivals against shift start time + grace period (e.g., marks `Late` if arrival is beyond 15m grace).
    - Automatically marks `Half-Day` if total hours worked fall below threshold (4.5h).
- **Staff Loans & Advance EMI Management (PagarBook Model)**:
  - Added dedicated **Staff Loans & EMI** sub-view (`staff_loans`).
  - Tracks Principal Disbursed, Balance Outstanding, Recovered to Date, and Monthly EMIs Due.
  - "+ Grant New Loan / Advance" modal with reason, disbursal date, principal amount, and monthly EMI installment.
  - Automated Payroll Deduction: When disbursing salaries in `payroll_register` or `attendance_dashboard`, active loan EMIs are automatically deducted from net payable, logged in the loan repayment ledger, and subtracted from outstanding balance.
  - Manual EMI collection modal and detailed repayment history ledger per employee.
- **Month-Wise Employee Attendance, Late Marks & Overtime Reports**:
  - Added dedicated **Monthly Reports** sub-view (`attendance_reports`).
  - Month and Employee selectors with high-density KPI metrics: Working Days, On-Time Days, Late Arrival Marks, Overtime Hours Logged, Overtime Pay Earned, and Approved Leaves.
  - Employee-by-employee monthly breakdown table with punctuality percentages (`On-Time Days / Present Days * 100`).
  - PagarBook-style **31-Day Visual Attendance Calendar Sheet** modal displaying color-coded day chips (Present, Late, Half-Day, Overtime, Absent, Weekly Off) for every day of the month.
- **Prominent "+ Add New Employee" Modal**:
  - Added primary `+ Add New Employee` action buttons across header banner, Shift Management, and Daily Punch Register.
  - Comprehensive enrollment modal capturing Full Name, Role, Employee Classification (`Office Staff`, `Machine Operator`, `Karigar`), Department, Wage Calculation Type, Base Wage / Salary, Assigned Shift, and Overtime Rate.
  - Synchronously updates company team directory (`users.json`), payroll staff directory (`payroll.json`), and creates initial punch record.
  - Fixed `ReferenceError: onUpdateUsers is not defined` by declaring `onUpdateUsers` in [`AdminPortal.js`](file:///e:/Projects/Ubms/js/components/AdminPortal.js) destructured parameters.
- **Shifts of Two Types: Daily Basis vs Monthly Basis (PagarBook Rules)**:
  - Shift definitions and staff profiles now support explicit calculation basis:
    1. **Monthly Basis**: Salaried personnel whose base compensation is pro-rated across working days in the month (`(monthlySalary / workingDays) * presentDays`).
    2. **Daily Basis**: Machine operators and daily workers whose compensation is calculated strictly per day present (`dailyWage * presentDays`).
    3. **Piece-Rate Basis**: Artisans and Karigars whose compensation is calculated per finished tag (`ratePerTag * completedPieces`).
  - Master shift cards display prominent type badges (`☀️ Daily Basis` vs `📅 Monthly Basis`).
  - Define New Shift modal includes wage basis radio selector.

### Version 3.8 — November 4, 2026
- **Order Approval Prerequisite Before Production Start**:
  - **Removed Start Production From Unapproved Orders**:
    - Orders must be approved before manufacturing starts.
    - Completely removed the `[ Start Production ]` button from all unapproved (`pending` / `placed`) orders in the Admin Order Register Table View.
    - Pending order actions in Table View now strictly render `[ 👁 Review Order ]`, `[ ✓ Approve ]`, and `[ Reject ]`.
    - In Kanban View, cards in the `Pending` column strictly render `[ Review ]`, `[ Approve ]`, and `[ Reject ]`.
    - In the Order Review Modal, unapproved orders strictly render `[ Close ]`, `[ Save Rates ]`, and `[ ✓ Approve Order ]`. The `[ Start Production → ]` button remains hidden until approval is granted.
  - **Decoupled Order Approval Workflow**:
    - Clicking `Approve` or `Approve Order` updates order status strictly to `'approved'` with an emerald status badge and timeline event ("Order Approved by Admin. Ready for production scheduling.").
    - Once approved, the `[ ▶ Start Production ]` button dynamically appears on that order in both Table and Kanban views.
    - Clicking `Start Production` on an approved order opens the Sheet Allocation & Job Card Creation modal (`prodModalOrders`).
  - **Production Guardrails**:
    - Added validation guard in `handleOpenMoveToProduction` and `Bulk Start Production` preventing any unapproved orders from entering sheet allocation or production scheduling.

### Version 3.7 — November 3, 2026
- **Fastener Rate Decoupling on Order Forms & Comprehensive Admin Order Review Modal**:
  - **Clean Fastener Selection Without Rate Clutter**:
    - Removed all rate badges, price labels, and numeric tags (`(+₹0.20)`, `(+₹0.10)`, `Reg. ₹0.20`, `Reg. ₹0.10`) from the `HANDWORK FASTENERS & ATTACHMENTS` section on Place Order (both Customer and Admin portals).
    - Buttons now display cleanly as `[ None ]`, `[ Regular ]`, and `[ Custom ]` with generous spacing.
    - Top right label indicates selection status cleanly: `None`, `Regular`, or `Custom`.
    - Production Job Ticket summary card renders trims cleanly as `Dori: Regular | Plastic: Regular` (or `None` / `Custom`) without distracting rate numbers.
    - Material Board entry removed from Production Job Ticket card for a cleaner preview.
  - **Dynamic Fastener Rate Defaults**:
    - Custom Dori default rate: **₹0.40/pc** (Regular: ₹0.20/pc, None: ₹0.00).
    - Custom Plastic default rate: **₹0.15/pc** (Regular: ₹0.10/pc, None: ₹0.00).
  - **Admin Order Review Modal**:
    - Accessible directly from the Admin Order Register via a dedicated blue `[ 👁 Review Order ]` action button and clickable `Review Rates ↗` badges in the `DORI & PLASTIC` column.
    - Presents complete order details: Item Code, Brand Name, Category, Paper Board, Multi-Piece Composition, and Artwork Thumbnail.
    - Provides interactive, live-editable number inputs for **Dori Rate (₹ per piece)** and **Plastic Rate (₹ per piece)**, defaulting custom rates to ₹0.40 and ₹0.15 respectively.
    - Recalculates effective unit price (`Base Unit Rate + Dori Rate + Plastic Rate`) and Total Order Value live as rates are typed.
    - Four one-click actions: `[ Close ]`, `[ Save Rates ]`, `[ Approve Order ]`, and `[ Start Production → ]`.
    - Saved rates directly update the order record and flow through into manufacturing job cards and Karigar piece-rate allocations.
- **Create Invoice Redesign with Multi-Order Bundling & Ready-to-Dispatch Item Selector**:
  - **Simplified Title**: Renamed `Commercial Invoice Studio` to simple and clean `Create Invoice`.
  - **Customer / Brand First Selection**:
    - The first step prompts for Customer Name / Brand Name before any item selection.
    - Selecting customer name is identical to selecting brand name: typing either company name or brand name immediately resolves to that customer party.
    - Quick 1-click brand selection pills (`Denim Club`, `Urban Stitch`, `Vogue Nation`, `Rasam`, `Kalamkari Ethnic`, `Ventage`, `Mufti Casuals`) instantly select the respective customer.
    - Live Customer Profile card displaying customer company, contact person, phone/email, associated brands, and ready-to-dispatch inventory counters.
  - **Multi-Order Ready-to-Dispatch Item Selector**:
    - Aggregates ready-to-dispatch items across **all orders** of the selected customer party.
    - Filters by default to items marked `Ready to Dispatch` with option to toggle to all open order items.
    - Displays high-resolution artwork thumbnail, item code, brand badge, customer order ID badge, specs, trims, unit rate, and calculated line total.
    - **Interactive Final Made Qty**: Editable number input initialized to ordered quantity. Updating final produced quantity immediately recalculates line total and invoice grand total.
    - **Multi-Order Bundling**: Allows selecting items across multiple different orders into a single consolidated invoice (e.g. bundling items from `MGC01` and `MGC03`).
  - **Tax Rate Policy Update**:
    - **GST Tax Rate defaults strictly to 0%** (`0% (Tax Exempt / Nil Rated - Default)`).
  - **Strict Customer Order ID Masking**:
    - Clients / customers are strictly shown only their own Customer Order ID (e.g. `MGC01`, `ARC02`), never the internal Admin Order ID (`TGRS25-ORD-...`), on bills/printed invoices (`InvoiceModal.js`), Invoice List, Invoice Register, Order Register, and Edit Order modals.
    - Implemented and exported `window.uBMS.getCustomerFacingOrderId` to guarantee clean client ID formatting everywhere.

### Version 3.5 — November 3, 2026
- **Place Order Console Redesign: Minimalist Streamlining, Searchable Catalog Combobox, Multi-Piece Naming & Spacious Trim Grids**:
  - Renamed `Production Order Studio` to `Place Order`.
  - Autocomplete live-search `PaperCatalogCombobox` across all 30 preserved sheet catalogs.
  - Hierarchical multi-piece tag naming (`1st Pc (Base Pc)`, `2nd Pc (Upper Pc)`).
  - Generous 3-column segmented button grids for Dori and Barcode Plastic trims.
- **Comprehensive Billing & Finance Suite Overhaul**:
  - Re-architected the Billing module into 6 dedicated, production-ready modules matching the depth of the Order Creation and Order Register studios:
    1. **Create Invoice Studio (`create_invoice`)**:
       - Dual billing workflows: Mode A (Bill from Manufacturing Order) with pre-filled line items, customer details, and terms vs. Mode B (Direct Custom Invoice) with dynamic line items editor (`+ Add Item`).
       - Auto-generated sequential Invoice IDs (`INV-2026-001`, `INV-2026-002`, etc.) with collision-free numbering.
       - Configurable GST Tax Rates (0%, 5%, 12%, 18%, 28%), shipping charges, due date pickers, and payment terms notes.
       - Live calculation sidebar with real-time Subtotal, CGST, SGST, Shipping, Grand Total, and instant Print Preview.
    2. **Commercial Invoice List (`invoice_list`)**:
       - Invoice-level master overview featuring 5 top KPI summary cards (Total Invoiced, Total Collected, Net Balance Due, Settlement Status breakdown, and Overdue count).
       - Status filter tabs (`All`, `Paid`, `Unpaid`, `Partial`, `Overdue`), global search by Invoice No, Customer Party, or Order Reference.
       - Quick-action shortcuts: instant "Print / PDF" and 1-click "Pay In" navigating to payment posting with pre-filled balance.
    3. **Commercial Invoice Register (`invoice_register`)**:
       - Full item-level sales register with per-column real-time search inputs row (`Invoice & Order ID`, `Artwork`, `Customer Party`, `Brand & Specs`, `Dori & Plastic`, `Qty`, `Rate & Total`, `Status`).
       - High-resolution artwork preview thumbnail with hover zoom lightbox modal.
       - Contextual empty states for no invoices in system vs. no search filter matches.
    4. **Payment In Hub (`payment_in`)**:
       - Dedicated client collections console with customer party selector, invoice knock-off dropdown with "Fill Full Due" shortcut, payment mode selection (NEFT/RTGS, UPI, Cheque, Cash, NetBanking), and reference UTR logging.
       - Master collections ledger tracking all incoming payments with live search.
    5. **Customer General Ledger (`general_ledger`)**:
       - Party-wise double-entry statement of account with debits, credits, running balance, and quick clickable party selection chips.
    6. **Outstanding & Aging Ledger (`outstanding_ledger`)**:
       - Real-time receivables aging analysis across 0-30 days (Current), 31-60 days (Attention), and 60+ days (Critical) buckets.
       - Party-wise receivables breakdown cards and unpaid/overdue bills breakdown with days overdue badges and direct "Record Payment" shortcuts.
  - Added parallel support in Customer Portal for `Invoice List` and `Invoice Register` alongside existing `Outstanding Ledger` and `General Ledger`.
  - Maintained full backwards compatibility with legacy tab aliases (`all_invoices`, `payments`, `ledgers`).

### Version 3.3 — November 3, 2026
- **Decoupled Attendance & Payroll from Production**:
  - Removed attendance from under `Operations` (Production Flow) in `ADMIN_NAV_GROUPS`.
  - Added dedicated Level-1 Module Group `attendance_payroll` ("Attendance & Payroll") on the Left Sidebar Strip (`LeftSidebarStrip.js`) with custom user-check biometric icon.
  - Created modular component `AttendancePayrollSection.js` with 5 dedicated sub-views.
- **Attendance & Workforce Payroll Dashboard (`attendance_dashboard`)**:
  - Top 6 KPI summary cards: Total Staff, Present Today (with % attendance), Absent/Leave, Active Shifts Running, **Payroll Pending to Give (Disburse)**, and Paid/Disbursed Total.
  - Prominent **Pending Payroll Queue** with individual "Disburse" buttons and bulk "Disburse All Pending" action.
  - Shift coverage progress bars across all 4 factory machine lines.
  - Real-time shop-floor punch feed with one-click quick mark actions (Present, Late, Leave).
- **Shift Roster & Rules Engine (`shift_management`)**:
  - Master Shift Definitions: General Day Shift (09:00-18:00), Printing Press Early Shift (08:00-17:00), Punching & Die Press Shift (08:30-17:30), and Artisan Flexible Piece Shift (09:00-19:00).
  - Shift parameters: standard working hours (8h), grace periods (15m-30m), half-day thresholds (4.0h-4.5h), and overtime multipliers (₹200-₹350/hr).
  - Interactive Shift Assignment Matrix allowing administrators to map any staff member to their designated shift and classification (`Office Staff`, `Machine Operator`, `Karigar`).
- **Shift-Driven Payroll Register (`payroll_register`)**:
  - Dynamic payroll computation factoring shift days worked, overtime hours, and piece-rate completed tags.
  - Preserved and enhanced Handwork Piece-Rate Production Ledger for Karigars (Sumit).
- **Unified Android App & Terminal Simulator (`mobile_punch_terminal`)**:
  - Smartphone frame preview showcasing the single unified Android app for both normal employees and karigars:
    1. **Face Scan Biometric Punch**: Camera reticle, 99.4% confidence score, passive liveness blink check, auto-identification against roster.
    2. **Geofence Punch**: 50m factory radius validation, factory Wi-Fi BSSID matching, and mock-location anti-cheat verification.
    3. **Karigar Job Moving Studio**: Barcode/QR scan simulation for job cards (`JO_01_P1`), stage advancement, and completed tags piece-rate crediting.
  - Comprehensive engineering analysis on Face Scan vs Location punch.

### Version 3.1 — October 30, 2026
- **System-Wide Reset of Transactional Data (Orders, Job Orders, Bills & Ledgers)**:
  - Created safety backup in `data_backup_before_reset/`.
  - Emptied all customer and admin orders from `data/orders.json` (`[]`).
  - Emptied all shop-floor job orders / job cards from `data/production.json` (`[]`).
  - Emptied all commercial invoices and bills from `data/invoices.json` (`[]`).
  - Emptied all payment receipts and settlement transactions from `data/payments.json` (`[]`).
  - Emptied old order quotations from `data/estimates.json` (`[]`) and inquiry logs from `data/messages.json` (`[]`).
  - Reset piece-rate job entries in `data/payroll.json` and reset laborer piece-rate bonuses to 0.
  - Reset client metrics (`totalOrders: 0`, `spentTotal: 0`) in `data/users.json` while maintaining client profiles and saved brand names.
  - Cleaned job deduction references (`lastDeductedJob`, `lastDeductedDate`) in `data/inventory.json`.
  - **Preserved Sheet Catalog**: Retained all 30 sheet catalog swatches, GSMs, finishes, and sheet rates in `data/catalogs.json` completely untouched.
  - Verified clean, error-free empty states across both Customer and Admin portals.

### Version 3.0 — October 28, 2026
- **Artwork Preview & In-Card Cropping**:
  - Rendered artwork thumbnail on every job card with hover "✂️ Crop" action opening `ImageCropModal`.
  - Fallback upload button allowing artwork to be attached or replaced on the fly.
  - Component image preview rendered inside the Job Card Creation modal.
- **Compact Job Number & Customer Order Reference**:
  - Replaced long job card numbers with compact `JO_01_P1`, `JO_01_P2`, `JO_02_P1`, etc.
  - Displayed Customer Order Number (e.g. `Order: MGC01`) prominently right below the Job Number.
- **Operator Assignment in Printing & Punching**:
  - Added dynamic operator assignment dropdowns to Paper Cutting, Printing Press, and Punching & Die Press.
- **Handwork Process: Tags/Pcs Input**:
  - Handwork operator enters final tags produced (pcs/tags, NOT sheets).
- **Automated Wastage Calculation**:
  - Live 3-box summary of Input, Good Output, and System Calculated Wastage across all 4 production stations without manual waste typing.
    4. **Handwork Process**: Piece-rate Dori attachment & plastic seal lock.
    5. **Dispatch**: Final verification & shipping godown packing.
  - Production Cycle Manager: Dynamically loads cycles from `/api/production_cycles` (`data/production_cycles.json`) with ability for admins to create and select alternative cycles.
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
  - Completely eliminated the legacy `+40 sheets` buffer rule (`bufferSheets = 0; issuedSheets = targetSheets`).
  - Added live 4-column summary metric boxes (`Net Order`, `Wastage (200/5k)`, `Total Tags`, `Issued Sheets`) in both the Job Card Creation modal and the active Production Flow view.
- **Paper Catalog Refinements & 30 Real Papers Preserved**:
  - Increased typography size and readability in the Catalog Grid.
  - Standardized paper naming convention to `Paper #01`, `Paper #02`, etc., replacing `Cat#103`.
  - Removed redundant `Recommended Application` field from paper forms and cards.
  - Preserved all 30 actual papers in catalog.

### Version 2.8 — October 28, 2026
- **Locked Table Column Layout (`table-layout: fixed` & Explicit Colgroup)**:
  - Addressed and resolved the issue where entering search terms or filtering orders caused the `Brand & Item Specs` column to expand horizontally and `Status` to shrink.
  - Implemented `table-fixed` and `<colgroup>` width locking across both Admin Portal and Customer Portal order registers.
  - Explicit column widths: Checkbox (`44px`), Order ID (`130px`), Artwork (`84px`), Customer Name (`150px`), Dori & Plastic (`150px`), Qty (`95px`), Rate & Total (`135px`), Status (`230px`), with remaining width cleanly assigned to Brand & Item Specs.
  - Verified with automated CDP browser tests that column widths remain 100% frozen and invariant regardless of how many rows are displayed (24 orders, 1 order, or 0 matching orders).
- **Admin Order Register Layout Optimization (Dedicated Qty & Rate Columns)**:
  - **Separate QTY Column**: Introduced a dedicated right-aligned Quantity column showing formatted volume (`10,000 pcs`, batch totals) with its own real-time search input (`Filter qty...`).
  - **Merged RATE & TOTAL Column**: Consolidated unit price (`₹1.45 /pc`) and bold grand total (`₹17,110.00`) into a single unified column, eliminating the redundant standalone "TOTAL AMT" column. Added dual search filter (`Filter rate...`).
  - **Compacted ORDER ID Column**: Narrowed column width (`w-32`) with bold monospace ID, customer reference pill (`MGC01`), and compact date to eliminate horizontal table congestion.
  - **Cleaned Brand & Item Specs**: Removed redundant `Qty • Rate` subtext from the specifications column, providing clean breathing room for item codes, brand badges, and material pills.
  - **Server Socket Resilience**: Added socket timeout controls (`ReceiveTimeout` / `SendTimeout`) in `server.ps1` to prevent TCP hangs on idle browser connections.

### Version 2.7 — October 26, 2026
- **Two-Tier Navigation Architecture (Groups on Left, Sub-Tabs on Top)**:
  - Re-architected application navigation into a clean two-tier hierarchy across both Customer and Admin portals.
  - **Level 1 (Left Floating Strip)**: Displays high-level Module Groups with active tooltips and state synchronization:
    - *Customer*: `Dashboard`, `Orders`, `Billing`, `Support` + Profile.
    - *Admin*: `Dashboard`, `Orders`, `Operations`, `Billing & Finance` + Profile.
  - **Level 2 (Top Navigation Bar)**: Dynamically renders only the relevant sub-tabs for the active group:
    - *Orders*: `Place Order`, `Order Register` + group breadcrumb indicator.
    - *Operations*: `Production Flow`, `Raw Materials & Stock`, `Attendance & Payroll`, `Paper Catalogs & Types`.
    - *Billing & Finance*: `All Invoices`, `Create Invoice`, `Payment Entries`, `Ledgers Hub`.
  - Automatic bi-directional routing: Navigating between tabs automatically switches the active group highlight on the left sidebar.
- **Admin Order Register Per-Column Search & Filtering**:
  - Brought complete feature parity with the Customer Order Register.
  - Added dedicated real-time search inputs directly beneath column headers: `Order ID`, `Customer Name`, `Brand & Item Specs`, `Dori & Plastic`, and `Total Amt / Qty`.
  - Added Top Filter bar with status dropdown filter displaying live count metrics per stage, order counter badge, and one-click "Clear Filters" button.
  - Preserved both Table View and Kanban View, with search filters functioning in real-time across both view modes.
- **Multi-User Concurrency & Guaranteed Unique Dual Order IDs**:
  - Implemented thread-monitor locked server endpoint `POST /api/create-order` in `server.ps1` with atomic disk read-increment-save.
  - Implemented dual ID formatting:
    - Admin View: `TGRS{GlobalSeq}-ORD-{Year}-{CustSeq}` (*e.g., `TGRS25-ORD-2026-MGC07`*).
    - Customer View: `{CustSeq}` (*e.g., `MGC07`*).
  - Built-in collision loop guarantees unique sequential IDs even when multiple customers or admins submit orders simultaneously.
- **Admin Place Order Party Entry UX**:
  - Replaced legacy `<select>` dropdown with quick-clickable party chips (`[MG Creation]`, `[Aariya Creation]`, `[TagX]`, `[D Tag]`) and real-time text input with floating autocomplete suggestions matching the brand entry UX.
- **Cleaned Stray Reference Badges & Migrated Historical Data**:
  - Removed stray `MGC01` badge references from studio headers, preview lines, and job tickets.
  - Standardized customer abbreviations (`MGC`, `ARC`, `TGX`, `DTAG`) in `users.json` and migrated all orders across `invoices.json`, `production.json`, `payments.json`, `estimates.json`, and `payroll.json`.

---

## Active Roadmap & Upcoming Enhancements

- [x] **Production Stage Tracking**: step entries with crew, time and counts (v4.0).
- [x] **Export to CSV**: costing registers and profit per order (v4.0).
- [x] **Precompile the React code**: done by the server (v4.46).
- [ ] **Split `AdminPortal.js`** (9.7k lines) into per-module files.
- [x] **Payment knock-off as a server action** (v4.46).
- [ ] **Order approval as a server action**: it still goes through the generic save.
- [ ] **Automated PDF Export** of bills (currently browser print → PDF).
- [ ] **SMS / WhatsApp alerts** on stage changes.
- [ ] **Barcode / QR on job cards** to open the right job on the operator's phone.
- [ ] **GSTR-1 export** and HSN-wise summary.
- [ ] **Move to a cloud server** with a fixed domain once the office trial is done.
- [ ] **Face kiosk trial week**: register staff, compare the Face Punch report numbers, tune strictness.
- [ ] **Old fingerprint machine**: identify model; connect if it is a ZKTeco-type device.
- [x] **Legacy disbursal buttons** removed (v4.3), along with the old payroll register, monthly reports, Android simulator and duplicate tab bar.
- [ ] **Parallel run**: calculate one month in uBMS next to the current method and compare person by person.
