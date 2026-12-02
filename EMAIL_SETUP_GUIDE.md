# Email Setup Guide (Gmail & Custom SMTP)

Data Entry Lite works immediately in **Local Mode** without email configuration. Follow these steps when you want to enable automatic SMTP email delivery with Excel (`.xlsx`) attachments.

## Option 1: Gmail (Recommended)

Gmail rejects regular account passwords over SMTP (`535-5.7.8 Username and Password not accepted`). Use an **App Password** instead:

1. Open your Google Account settings: https://myaccount.google.com/security
2. Enable **2-Step Verification**.
3. Go to **App passwords**, create a new password labeled `Data Entry Lite`, and copy the 16-character code (remove spaces).
4. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```
5. Fill in `.env`:
   ```env
   EMAIL_USER=your-email@gmail.com
   EMAIL_PASS=abcdefghijklmnop
   ```
6. Start the server (`npm start`) and verify by clicking the **SMTP** status pill in the top bar and pressing **Send Test Email** (or running `curl -X POST http://localhost:3000/api/test-email`).

## Option 2: Custom SMTP Provider

Uncomment and configure the SMTP settings in `.env`:

```env
EMAIL_USER=notifications@yourdomain.com
EMAIL_PASS=your-smtp-password
SMTP_HOST=smtp.yourdomain.com
SMTP_PORT=587
SMTP_SECURE=false
```

Use `SMTP_PORT=465` and `SMTP_SECURE=true` if your provider requires implicit TLS.

## Security Reminder

Never commit `.env` or share App Passwords in documentation or repositories. `.env` is excluded in `.gitignore` by default.
