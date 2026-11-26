# CONSTRUCT PRO — Personal Construction Management Software

**Tagline:** *Manage Your Builds Easily*  
**Architecture:** Zero-Backend · 100% Local IndexedDB · Offline Progressive Web App (PWA) · Free GitHub Pages Hosting  
**Languages:** English (LTR) & Urdu (`اردو` — Full RTL)  
**Themes:** Light Mode & Dark Mode  
**Default Currency:** Pakistani Rupees (`PKR / Rs.`)

---

## 1. Overview & Privacy Model

**CONSTRUCT PRO** is commercial-grade construction management software built specifically for managing **10–15+ residential construction builds** (houses, materials, worker wages, daily expenses, site photos, receipts, and client-facing financial reports) with **complete local privacy**:

- **Zero Backend / Zero Cloud:** There are no servers, API keys, Firebase, Supabase, or subscriptions.
- **100% Local Ownership:** Every project, material bill, worker payment, daily expense, receipt photo, and backup stays inside your device's **IndexedDB** database.
- **Static Hosting Only:** GitHub Pages only serves the HTML, CSS, JavaScript, and icon files. Every device maintains its own independent local database.
- **Cross-Device Transfer:** Use the built-in **Backup & Restore** (`.json` export with embedded photos) to transfer projects manually over WhatsApp, USB cable, or local storage.

---

## 2. Project Architecture

CONSTRUCT PRO follows a clean, modular ES6+ client-side architecture:

1. **Presentation Layer (`index.html`, `css/`, `components/`, `pages/`)**:
   - Hash-based SPA router with 18 routes (`#dashboard`, `#projects`, `#project-detail`, `#materials`, `#labour`, `#suppliers`, `#expenses`, `#fees`, `#reminders`, `#search`, `#analytics`, `#gallery`, `#reports`, `#backup`, `#audit`, `#trash`, `#settings`, `#admin`) working seamlessly on GitHub Pages repository subpaths (e.g., `https://username.github.io/construct-pro/`).
   - Complete Edit & Update system with pre-filled forms, in-place receipt/photo replacement, `lastModified` timestamps, custom dynamic fields (`customFields`), printable A4 vouchers (`css/print.css`), and Recently Deleted recovery (`pages/trash.js`) with Undo toast protection.
   - Design token system (`css/tokens.css`) supporting Light & Dark themes plus full Urdu RTL typography & mirroring (`css/rtl.css`).
2. **Domain, Financial & Quality Control Layer (`utils/finance.js`, `utils/validators.js`, `utils/config-helper.js`, `utils/import-service.js`)**:
   - Single source of truth for project totals, material paid/unpaid balances, worker wage calculations, anti-double-counting supplier/contractor ledgers, project-isolated regulatory/approval fees (`feesTotal`, partial payments, refundable deposits), budget threshold alerts, reminder alerts, and duplicate entry detection.
   - Customizable dropdown categories, authorities, units, payment methods, and statuses, plus validated `.xlsx` / `.csv` preview-before-import.
3. **Storage & Database Layer (`database/schema.js`, `database/db.js`, `database/repositories.js`)**:
   - Versioned `ConstructProDB` IndexedDB (v4) with 16 dedicated stores: `projects`, `materials`, `labour`, `payments`, `expenses`, `fees`, `fee_payments`, `attachments`, `backups`, `settings`, `trash`, `suppliers`, `supplier_bills`, `supplier_payments`, `audit_log`, and `reminders`.
   - Auto-generated reference numbers (`PRJ-`, `MAT-`, `WRK-`, `PAY-`, `EXP-`, `FEE-`, `FPR-`, `RCP-`, `SUP-`/`CTR-`, `BIL-`, `SPY-`, `REM-`), full sanitized activity audit logging, and atomic multi-store transactions for soft-deletes, restores, and safe backup restores (`QuotaExceededError` safe).
4. **Offline Report, Export Center, Print Views & Blank Templates (`reports/`, `utils/image-optimizer.js`, `utils/share.js`)**:
   - Client-side HTML5 Canvas photo compression (`1400px` max + thumbnails) prior to IndexedDB storage.
   - Offline vendored `jsPDF` + `jspdf-autotable` (PDF), `ExcelJS` (styled 7-sheet `.xlsx` with embedded logo & dynamic `SUM` formulas), `JSZip` (editable OOXML `.docx` Word documents), structured `.txt`, UTF-8 BOM `.csv`, WhatsApp-ready `PNG`/`JPEG` Canvas image reports, zero-fake-data blank printable/fillable forms in `.xlsx`, `.docx`, and `.pdf`, and browser A4 print vouchers (`reports/print-view.js`).
5. **PWA Offline Shell & Diagnostics (`manifest.json`, `service-worker.js`, `utils/pwa.js`)**:
   - Scope-relative asset caching (`construct-pro-v1.3.0`), separate `any` and `maskable` app icons, real `beforeinstallprompt` integration (no fake install prompts), and live PWA diagnostics in **Settings & Import**.

---

## 3. Complete Folder Structure

```text
construct-pro/
├── index.html                  # App entry, splash screen, CSS & offline vendor libs
├── manifest.json               # Web App Manifest (subpath-safe relative paths)
├── service-worker.js           # Offline asset precaching & update lifecycle
├── README.md                   # Complete architecture & deployment guide
├── assets/
│   ├── logo/                   # SVG & PNG brand marks (light, dark, transparent)
│   └── vendor/                 # Vendored offline JS libs (jsPDF, AutoTable, ExcelJS, JSZip)
├── icons/                      # PWA icons (72px–512px, maskable, apple-touch, favicon)
├── css/
│   ├── tokens.css              # Light & Dark theme variables
│   ├── base.css                # Typography, splash screen, utilities
│   ├── layout.css              # Collapsible sidebar, glass topbar, mobile bottom nav
│   ├── components.css          # Cards, project cards, tables, modals, toasts
│   ├── pages.css               # Dashboard, analytics, gallery, admin, reports styles
│   ├── rtl.css                 # Urdu RTL alignment & typography overrides
│   └── print.css               # @media print A4 voucher & statement print rules
│   ├── js/
│   │   ├── app.js              # Application bootstrapper & event orchestrator
│   │   ├── state.js            # Central reactive app store
│   │   └── router.js           # Hash SPA router (18 routes)
│   ├── database/
│   │   ├── schema.js           # IndexedDB v4 stores (16 stores), indexes & defaults
│   │   ├── db.js               # DB opener, v1->v2->v3->v4 migrations & quota wrappers
│   │   └── repositories.js     # CRUD repositories, refNo, audit logging & trash
│   ├── components/
│   │   ├── icons.js            # Unified architectural SVG icon library
│   │   ├── splash.js           # Splash screen controller
│   │   ├── navbar.js           # Sidebar, topbar, alert banners & conditional PWA button
│   │   ├── modal.js            # Accessible modals & confirmation dialogs
│   │   ├── toast.js            # Toast notifications
│   │   ├── charts.js           # High-DPI Canvas bar, donut & comparison charts
│   │   ├── project-card.js     # Distinctive residential project cards
│   │   └── file-preview.js     # Lightbox viewer & local photo compressor uploader
│   ├── pages/
│   │   ├── dashboard.js        # KPI dashboard, budget/reminder alert cards, quick actions
│   │   ├── projects.js         # Project CRUD, custom statuses/fields, archive & restore
│   │   ├── project-detail.js   # Full single-project workspace & print summary
│   │   ├── materials.js        # Material purchases, vendor link, duplicates & vouchers
│   │   ├── labour.js           # Workers, attendance, wages, advances & balances
│   │   ├── suppliers.js        # Suppliers & subcontractors ledger, bills & payouts
│   │   ├── expenses.js         # Daily site expenses, custom categories & vouchers
│   │   ├── fees.js             # Project-isolated Fees, Approvals, Deposits & Multi-Attachments
│   │   ├── reminders.js        # Payment, delivery & deadline reminders & overdue alerts
│   ├── search.js               # Global multi-facet search across all records & refs
│   ├── analytics.js            # Multi-project comparison, budget alerts & burn metrics
│   ├── gallery.js              # Site photos & receipts gallery + edit/replace modal
│   ├── reports.js              # Client Report, Export Center, Print & Blank Templates
│   ├── backup.js               # Full & per-project v1.2 JSON backup & safe restore
│   ├── audit.js                # Sanitized activity audit log with field diff compare
│   ├── trash.js                # Recently Deleted recovery & permanent delete manager
│   ├── settings.js             # Custom config, budget alerts, .xlsx/.csv import & PWA diagnostics
│   └── admin.js                # PIN-protected Admin Dashboard & Storage Manager
├── reports/
│   ├── report-data.js          # 8 period presets, category/item filters & report aggregator
│   ├── pdf-report.js           # Branded A4 PDF (+ Urdu RTL canvas pagination)
│   ├── excel-report.js         # Styled 7-sheet Excel (.xlsx) with logo & formulas
│   ├── word-report.js          # Editable Word (.docx) OOXML generator with logo & tables
│   ├── txt-report.js           # Structured Plain Text (.txt) expense statement
│   ├── csv-report.js           # UTF-8 BOM CSV export
│   ├── image-report.js         # 1200px WhatsApp-friendly PNG/JPEG summary card
│   ├── templates-report.js     # Blank Excel, Word & Printable PDF forms (zero fake data)
│   └── print-view.js           # A4 printable vouchers & structured tables
└── utils/
    ├── i18n.js                 # English & Urdu (RTL) dictionary (EN & UR parity)
    ├── formatters.js           # PKR formatting, dates, refNo generator, customFields
    ├── validators.js           # Input validation & duplicate entry detector
    ├── finance.js              # Centralized finance, supplier ledgers & alert evaluators
    ├── config-helper.js        # Custom categories/units/methods/statuses & field helpers
    ├── image-optimizer.js      # Browser Canvas photo compression
    ├── storage-manager.js      # IndexedDB sizing, navigator.storage.estimate/persist
    ├── backup-service.js       # v1.3 JSON export, inspection, duplicate check & restore
    ├── import-service.js       # Validated .xlsx / .csv parser & row preview importer
    ├── share.js                # Web Share API + honest WhatsApp wa.me fallback
    ├── pwa.js                  # Service worker, install prompt & diagnostics
    └── demo-seed.js            # Optional on-demand sample project button
```

---

## 4. Database Design (`ConstructProDB` — IndexedDB v4)

| Object Store | Key Path | Indexes | Purpose |
| :--- | :--- | :--- | :--- |
| `projects` | `id` | `status`, `houseNumber`, `clientName`, `updatedAt`, `createdAt` | Residential house/plot metadata, client info, budget, custom fields & `refNo` |
| `materials` | `id` | `projectId`, `category`, `purchaseDate`, `paymentStatus`, `supplier` | Material purchases (`Total = Qty × Unit Price`), vendor link, `billNumber` & receipt link |
| `labour` | `id` | `projectId`, `designation`, `name`, `updatedAt` | Worker profiles, daily/monthly/contract wage basis, working days & attendance log |
| `payments` | `id` | `projectId`, `workerId`, `paymentDate`, `paymentType`, `idempotencyKey` | Single source of truth for wage, advance, settlement & bonus payouts (duplicate-guarded) |
| `expenses` | `id` | `projectId`, `category`, `date`, `paymentMethod` | Daily site expenses across built-in & custom categories with custom fields |
| `fees` | `id` | `projectId`, `category`, `authority`, `paymentDate`, `paymentStatus`, `depositType` | Project-isolated regulatory/approval/utility fees, challan numbers, partial/refundable status & multi-attachments |
| `fee_payments` | `id` | `projectId`, `feeId`, `paymentDate`, `idempotencyKey` | Individual payment & refund installments linked to a fee record (`FPR-`) |
| `attachments` | `id` | `projectId`, `type`, `linkedEntityId`, `createdAt` | Locally optimized JPEG photos, thumbnails & receipt scans |
| `backups` | `id` | `createdAt`, `backupType` | Local audit trail of exported and restored backups |
| `settings` | `key` | — | Theme, language, `customConfig`, `budgetAlertThresholdPct`, storage thresholds & PIN hash |
| `trash` | `id` | `entityType`, `projectId`, `deletedAt` | Soft-deleted records & linked attachments for Undo/Restore recovery |
| `suppliers` | `id` | `type`, `name`, `updatedAt` | Material supplier & subcontractor directory (`SUP-` / `CTR-`) |
| `supplier_bills` | `id` | `supplierId`, `projectId`, `date`, `paymentStatus` | Contractor & vendor invoices (`BIL-`) linked to projects |
| `supplier_payments` | `id` | `supplierId`, `projectId`, `paymentDate`, `paymentType` | Direct advances, partial payouts & settlements (`SPY-`) |
| `audit_log` | `id` | `timestamp`, `entityType`, `entityId`, `action` | Sanitized audit trail of creates, edits, soft-deletes, restores, archives & imports |
| `reminders` | `id` | `projectId`, `dueDate`, `status`, `type` | Payment due dates, delivery schedules, deadlines & site task reminders |

### Labour Accounting Formula (Zero Double Counting)
- **Wage Earned** = `Daily Wage × Working Days` (or `(Monthly Wage / 30) × Working Days`, or fixed `Contract Amount`)
- **Total Labour Cost** = `Wage Earned + Applicable Additional Payments (Bonus / Overtime)`
- **Payments Credited** = `Wage Payments + Advances + Settlements`
- **Outstanding Balance** = `Wage Earned - Payments Credited`
- Every payment lives once in `payments` with a unique `idempotencyKey` so duplicate clicks or duplicate backup imports never double-count balances.

---

## 5. Step-by-Step Setup on Windows (For Beginners)

### A. Install Tools
1. Download and install **Visual Studio Code** from [https://code.visualstudio.com](https://code.visualstudio.com).
2. Open VS Code, click the **Extensions** icon (`Ctrl+Shift+X`), search for **Live Server** (by Ritwick Dey), and click **Install**.
3. (Optional for GitHub upload) Install **Git for Windows** from [https://git-scm.com](https://git-scm.com) or use GitHub's web upload interface.

### B. Run Locally with VS Code Live Server
1. Put the `construct-pro` folder on your computer (e.g., `C:\Projects\construct-pro`).
2. In VS Code, click **File → Open Folder...** and select `construct-pro`.
3. Look at the bottom-right status bar of VS Code and click **Go Live**.
4. Your default browser opens `http://127.0.0.1:5500/index.html` automatically.
5. **Important:** Never open `index.html` by double-clicking it (`file://...`). ES Modules (`<script type="module">`) and Service Workers require a web server (`http://localhost` or `https://`).

### C. Local Testing Checklist
1. **Splash & Empty State:** Confirm splash fades smoothly into the Dashboard showing `0` projects and `Rs. 0`.
2. **Create Project:** Click **Add New Project** (or click **Load Sample Demo House** to explore immediately).
3. **Add Material / Worker / Payment / Daily Expense:** Verify live total calculations (`Qty × Unit Price`), worker balance updates, and receipt photo optimization.
4. **Reports & Exports:** Open **Client Reports**, test **PDF**, **Excel (.xlsx)**, **CSV**, **PNG**, **JPEG**, and **Share via WhatsApp**.
5. **Languages & Themes:** Toggle **Dark Mode** and **اردو (RTL)** from the top navigation bar.
6. **Offline Test:** Open Browser DevTools (`F12`) → **Application** → **Service Workers** → tick **Offline** → refresh the page. The app loads and works normally!

---

## 6. Free Deployment on GitHub Pages

1. Create a free account on [https://github.com](https://github.com).
2. Click **+** (top right) → **New repository**.
3. Name it `construct-pro` (select **Public** for free GitHub Pages, or Private if on GitHub Pro). Do **not** change file paths. Click **Create repository**.
4. Upload all files & folders from `construct-pro/` (making sure `index.html`, `manifest.json`, and `service-worker.js` sit at the repository root):
   - **Web method:** Click **uploading an existing file**, drag all files & folders into the browser, and click **Commit changes**.
   - **Git CLI method:**
     ```bash
     cd construct-pro
     git init
     git add .
     git commit -m "Initial CONSTRUCT PRO release"
     git branch -M main
     git remote add origin https://github.com/YOUR-USERNAME/construct-pro.git
     git push -u origin main
     ```
5. In your GitHub repository, open **Settings → Pages**.
6. Under **Build and deployment → Source**, choose **Deploy from a branch**.
7. Select **Branch: `main`** and **Folder: `/ (root)`**, then click **Save**.
8. Wait 1–2 minutes and refresh Settings → Pages. Your live HTTPS URL will appear:
   `https://YOUR-USERNAME.github.io/construct-pro/`

Because CONSTRUCT PRO uses relative `./` paths everywhere (`manifest.json`, `service-worker.js`, CSS, ES modules, and assets), it installs cleanly from that subpath without needing a custom domain!

---

## 7. Installing as a Mobile or Desktop App (PWA)

### Android (Google Chrome)
1. Open your live GitHub Pages URL (`https://YOUR-USERNAME.github.io/construct-pro/`) in Chrome.
2. Tap the **Install App** button in the top bar (or tap Chrome's **⋮** menu → **Install app** / **Add to Home screen**).
3. Confirm **Install**. CONSTRUCT PRO appears on your home screen with its app icon and runs full-screen offline.

### Windows / macOS Desktop (Chrome or Microsoft Edge)
1. Open the GitHub Pages URL in Chrome or Edge.
2. Click the **Install** icon (`⊕` or computer/down-arrow icon) inside the right side of the address bar, or use the top bar **Install App** button.
3. Click **Install**. It launches in its own standalone desktop window.

---

## 8. Backup, Restore & Multi-Device Transfer

Because every device has its own independent local IndexedDB database:
1. Open **Backup & Restore**.
2. Click **Export Full Backup (.json)** (or export a single project). This saves a self-contained JSON file including your compressed photographs and receipts.
3. Send the `.json` file to your family member or second computer via **WhatsApp Document**, **USB cable**, or **Google Drive**.
4. On the receiving device, open **Backup & Restore** → click **Import / Restore Backup** → select the `.json` file.
5. Inspect the preview table showing **New** vs **Duplicate** records, then choose **Merge & Skip Duplicates (Recommended)**, **Merge & Update Matching**, or **Full Replace**.

---

## 9. Local Admin Dashboard & Important Security Notes

1. Open **Admin Dashboard** in the sidebar.
2. On first visit, create a **4–6 digit local PIN**.
3. Inside Admin Dashboard you can:
   - Change your local Admin PIN or lock the Admin screen.
   - Monitor **IndexedDB database size** (`navigator.storage.estimate()`) and request **Persistent Storage Protection** (`navigator.storage.persist()`).
   - Set **Storage Warning Thresholds** (`70%`, `80%`, `90%`, `95%`) and advisory per-project MB / project count targets.
   - Inspect per-project storage usage, archive completed builds, remove orphan photos, delete projects, or reset local data.

> **Important Security & Architecture Disclosure:**
> - **Local Only:** A local Admin Dashboard only manages data stored in *that specific browser on that device*. Without a backend server, it cannot remotely inspect, sync, or lock another person's phone.
> - **PIN Protection vs Encryption:** The local Admin PIN controls access to the Admin interface on this device; it does **not** encrypt the browser's IndexedDB database. Anyone with unlocked physical access to your device and browser developer tools could still inspect local browser storage.
> - **Storage Targets:** Configurable per-project limits and capacity targets are advisory planning indicators only and cannot guarantee or reserve physical hardware disk space.

---

## 10. Troubleshooting

- **Stuck on "Preparing local workspace..." in VS Code:**
  1. **Use external browser (Live Server) instead of VS Code's internal preview pane:** If you used VS Code's embedded **Live Preview** / Simple Browser tab, its iframe restricts IndexedDB. Use **Ritwick Dey's Live Server** (`Go Live`) or open `http://127.0.0.1:5500/index.html` directly in **Chrome or Edge**.
  2. **Open the root project folder in VS Code:** Make sure VS Code opened the folder containing `index.html`, `js/`, `css/`, `database/`, `pages/`, `components/`, `utils/`, `reports/`, and `assets/` together (not a parent folder or missing subfolders).
  3. **Clear stale local Service Worker cache on `127.0.0.1:5500`:** If you previously tested another app or an earlier build on port `5500`, click **Clear Cache & Reload** on the diagnostic box (or press `F12` → **Application** → **Service Workers** → **Unregister** → Hard Refresh `Ctrl+Shift+R`).
- **Blank page when opening `index.html` directly (`file://`):** Always run via VS Code **Live Server**, `npx serve`, `python3 -m http.server`, or GitHub Pages HTTPS. Browsers block ES Modules (`type="module"`) on `file://` URLs.
- **PWA "Install" button doesn't appear:** Make sure you are accessing via `https://` (like GitHub Pages) or `http://localhost`, and wait a few seconds for the Service Worker to finish caching.
- **Browser shows old version after updating GitHub Pages:** Click **Reload Now** on the blue update banner, or wait one reload for the updated Service Worker to activate.
- **WhatsApp didn't attach the PDF automatically:** On desktop browsers (Windows/macOS), browsers do not support `navigator.canShare({ files })`. CONSTRUCT PRO automatically downloads the report file and gives you an **Open WhatsApp** link so you can attach the downloaded file manually.
- **Storage warning appears:** Open **Backup & Restore** to save a `.json` backup, then use **Admin Dashboard** to archive old builds or remove unnecessary site photos.
