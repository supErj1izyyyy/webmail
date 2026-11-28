# Temp Webmail (Cloudflare Workers + D1 + Email Routing)

Temporary mail dengan domain sendiri yang bisa diakses dari HP di mana saja via HTTPS.

## Arsitektur
- **Cloudflare Email Routing (Catch-All)** menerima semua email ke `*@domainanda.com` dan meneruskannya ke Worker.
- **Cloudflare Worker (`src/index.ts`)** mem-parse email masuk dengan `postal-mime`, menyimpannya ke **Cloudflare D1**, menyediakan REST API `/api/*`, dan menyajikan Web UI dari folder `public/`.
- **Cron Trigger (`0 * * * *`)** membersihkan email kedaluwarsa secara otomatis setiap jam.

## Cara Setup & Deploy

### 1. Install dependencies
```bash
npm install
```

### 2. Login ke Cloudflare (jika belum)
```bash
npx wrangler login
```

### 3. Buat database Cloudflare D1
```bash
npx wrangler d1 create temp-webmail-db
```
Salin `database_id` yang muncul di terminal, lalu tempelkan ke file `wrangler.jsonc` pada bagian `database_id`.

### 4. Ubah domain Anda di `wrangler.jsonc`
Ganti `MAIL_DOMAIN` dari `"domainanda.com"` ke domain asli Anda yang sudah terhubung ke Cloudflare.

### 5. Buat tabel database
Untuk testing lokal:
```bash
npm run db:init:local
```
Untuk database production di Cloudflare:
```bash
npm run db:init:remote
```

### 6. Deploy ke Cloudflare
```bash
npm run deploy
```

### 7. Aktifkan Email Routing (Catch-All) di Dashboard Cloudflare
1. Buka dashboard Cloudflare > pilih domain Anda > **Email > Email Routing**.
2. Aktifkan Email Routing (izinkan Cloudflare menambahkan DNS record MX & TXT otomatis).
3. Buka tab **Routing rules > Catch-all address**.
4. Aktifkan Catch-all, pilih Action **Send to a Worker**, lalu pilih Worker **`temp-webmail`**.

### 8. Pasang Custom Domain untuk Web UI (agar enak dibuka di HP)
1. Di dashboard Cloudflare > **Workers & Pages > `temp-webmail` > Settings > Domains & Routes**.
2. Klik **Add > Custom Domain**, misalnya `mail.domainanda.com` (atau `domainanda.com`).
3. Buka `https://mail.domainanda.com` dari browser HP Anda. Anda juga bisa memilih **Add to Home Screen** di Chrome/Safari agar tampil seperti aplikasi HP.

## Testing Lokal
Jalankan:
```bash
npm run dev
```
Untuk simulasi email masuk di mode lokal, Anda bisa kirim request test ke endpoint email lokal Wrangler atau langsung test setelah deploy ke Cloudflare.
