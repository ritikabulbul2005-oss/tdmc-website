# Tilak Dhari Memorial College — Website with Backend

Full-stack school website: static site + Node.js/Express API + SQLite database + file storage for student assignment submissions.

## What's included

```
tdmc-app/
├── server.js          # Express server + REST API + SQLite schema & seed data
├── package.json
├── public/
│   ├── index.html     # The full school website (logos & photos embedded)
│   └── admin.html     # Teacher/office panel (post assignments & notices, view submissions & enquiries)
├── uploads/           # Student-submitted photos/PDFs are stored here
└── tdmc.db            # SQLite database (auto-created & seeded on first run)
```

## Requirements

- Node.js **22.5 or newer** (uses the built-in `node:sqlite` — no native compilation needed)

## Run it locally (easiest)

**Windows:** double-click `start-windows.bat`
**Mac/Linux:** run `./start-linux-mac.sh`

Installs dependencies on first run, starts the server, opens the site. Local admin key: `tdmc-local-2026`.

Manual way:

```bash
npm install
ADMIN_KEY="your-secret-key" npm start
```

Then open:
- Website → http://localhost:3000
- Admin panel → http://localhost:3000/admin.html (enter the same ADMIN_KEY)

If you skip ADMIN_KEY it defaults to `tdmc-change-this-key` — **change it before going live.**

## What the backend does

| Feature | How it works |
|---|---|
| Student portal | Student enters name + class → assignments load from the database → uploads photos/PDFs (max 15 MB each, 10 files) → stored in `uploads/`, recorded in DB |
| Admission enquiries | Contact form saves name/phone/message to the `enquiries` table |
| Notice board | Notices load from the DB; office staff publish new ones from the admin panel |
| Teacher panel | Post/delete assignments, publish notices, view & download every submission, read enquiries — all key-protected |
| Teachers' portal | Teachers sign in on the website itself (Teacher ID + password, scrypt-hashed) to post assignments and review/download submissions by registration number |

## Database (dataset)

Five tables: `assignments`, `submissions`, `submission_files`, `enquiries`, `notices`.
On first run the DB is seeded with 13 starter assignments (Classes VI–XII) and 4 notices — edit or replace them from the admin panel.

To inspect the data directly: `sqlite3 tdmc.db "SELECT * FROM enquiries;"`

## Deploying

**VPS (recommended — DigitalOcean/Hostinger/AWS Lightsail, ₹300–500/mo):**
```bash
# on the server
git clone <your-repo> && cd tdmc-app && npm install
ADMIN_KEY="strong-secret" PORT=3000 npm start
# keep it alive:
npm i -g pm2 && ADMIN_KEY="strong-secret" pm2 start server.js --name tdmc
```
Put Nginx in front for HTTPS (Let's Encrypt) and point tdmcjaunpur.com's DNS at the server.

**Render / Railway (free tier to start):** connect the repo, set `ADMIN_KEY` as an environment variable, add a persistent disk mounted at the app folder so `tdmc.db` and `uploads/` survive restarts.

> Note: plain shared hosting (cPanel without Node.js support) cannot run this backend.

## Teacher accounts

Three starter accounts are seeded on first run: `T001`, `T002`, `T003` — password `teach@123`.
Replace them before going live via the admin API:

```bash
curl -X POST http://localhost:3000/api/admin/teachers \
  -H "X-Admin-Key: <your ADMIN_KEY>" -H "Content-Type: application/json" \
  -d '{"teacher_id":"T010","name":"Full Name","subject":"Physics","password":"strong-password"}'
```

## Before going live — checklist

- [ ] Set a strong `ADMIN_KEY`
- [ ] Replace the seeded T001-T003 teacher accounts with real ones
- [ ] Serve over HTTPS (uploads contain student work)
- [ ] Back up `tdmc.db` + `uploads/` regularly (a daily `cron` copying both to Google Drive/rclone is enough)
- [ ] Replace placeholder phone number in index.html; email found in CBSE records: tdmcjnp@gmail.com (verify with office)
- [ ] Verify PIN code (222001 vs 222107 vs 222180 appear in different records)
