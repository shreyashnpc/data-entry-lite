# Data Entry Lite

A fast, lightweight data entry web application with a local multi-record ledger, zero-dependency Excel (`.xlsx`), CSV, and JSON export/import, and optional SMTP email delivery.

Built with vanilla HTML, CSS, JavaScript, and Node.js — **1 production dependency (`nodemailer`, 0 vulnerabilities)** and **zero external CDNs**.

## Highlights

- **Ultra-Lightweight**: Native Node.js HTTP server (`node:http`) with only `nodemailer` installed (~580 KB `node_modules`). No Express, no bloated frontend frameworks, no CDN scripts.
- **Multi-Entry Local Ledger**: Save entries locally in the browser, search & filter by category, edit existing rows, copy formatted summaries, and batch-export all records.
- **Built-in Excel (`.xlsx`), CSV & JSON Export/Import**: Generates valid OOXML `.xlsx` workbooks with styled headers, UTF-8 CSV (with formula-injection protection), and JSON backups completely offline.
- **SMTP Email Delivery (Optional)**: Sends clean HTML + plain-text emails to you and an optional client/CC address with the `.xlsx` record attached. Works seamlessly in **Local Mode** even without SMTP configured.
- **Hardened by Default**: Static assets sandboxed to `public/` (never exposes `.env` or server files), strict CSP, sliding-window API rate limiting, and HTML entity escaping.
- **Modern Accessible UI**: Automatic light/dark mode (`color-scheme` + `light-dark()`), deferred `:user-invalid` validation, native `<dialog>` confirmations, top-layer popover toasts, and a container-query responsive table.

## Quick Start

### Prerequisites
- Node.js **18+** (uses built-in `node --watch` for dev)

### Install & Run

```bash
git clone https://github.com/shreyashnpc/data-entry-lite.git
cd data-entry-lite
npm install
npm start
```

Open **http://localhost:3000** in your browser.

> **Local Mode**: You can use the app immediately for capturing records and exporting `.xlsx`/`.csv`/`.json` files without configuring email.

### Enable SMTP Email Delivery (Optional)

1. Copy the template environment file:
   ```bash
   cp .env.example .env
   ```
2. Add your credentials to `.env`:
   ```env
   PORT=3000
   EMAIL_USER=your-email@gmail.com
   EMAIL_PASS=your-16-char-app-password
   ```
   For Gmail, enable 2-Step Verification and generate an App Password (see [EMAIL_SETUP_GUIDE.md](EMAIL_SETUP_GUIDE.md)). Custom SMTP hosts are also supported via `SMTP_HOST`, `SMTP_PORT`, and `SMTP_SECURE`.
3. Restart the server (`npm start`) and click the **SMTP** status pill in the header to send a test email.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` / `Cmd` + `Enter` | Submit (Save & Email) |
| `Ctrl` / `Cmd` + `S` | Save Locally |
| `Ctrl` / `Cmd` + `E` | Export Current Entry (`.xlsx`) |
| `Ctrl` / `Cmd` + `K` | Clear Form |

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ status, emailConfigured, smtpVerified }` |
| `POST` | `/api/submit` | Validates input and sends HTML/text email with optional `.xlsx` attachment |
| `POST` | `/api/test-email` | Sends a test email to `EMAIL_USER` to verify SMTP credentials |

## Project Structure

```text
data-entry-lite/
├── server.js              # Zero-framework Node.js HTTP server & SMTP mailer
├── public/
│   ├── index.html         # Semantic HTML workspace
│   ├── styles.css         # Modern responsive CSS & theming
│   ├── theme-init.js      # FOUC-free theme initializer
│   ├── app.js             # Ledger, validation, CSV/JSON & API client
│   └── xlsx-lite.js       # Shared zero-dependency .xlsx workbook builder
├── .env.example           # Environment template
├── EMAIL_SETUP_GUIDE.md   # Gmail & custom SMTP setup guide
├── start.sh               # Convenience launch script
└── package.json
```

## Development

```bash
npm run dev
```

Runs `node --watch server.js` for automatic restarts on backend edits.

## License

MIT — see [LICENSE](LICENSE).
