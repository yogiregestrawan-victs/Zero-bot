# ciel-lite

Bot Discord untuk membuat role, kategori, dan channel dari template JSON.

## Setup
1. https://discord.com/developers/applications → New Application → tab **Bot** → Reset Token (salin).
2. Di tab Bot, aktifkan **Server Members Intent**.
3. Salin **Application ID** (tab General Information).
4. `cp .env.example .env` lalu isi DISCORD_TOKEN & CLIENT_ID.
5. `npm install`
6. `npm run deploy` (register slash command)
7. `npm start`

## Invite bot
Ganti CLIENT_ID:
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot%20applications.commands&permissions=8

(permissions=8 = Administrator. Boleh diganti Manage Channels + Manage Roles + Manage Messages + View Channels + Send Messages + Embed Links.)

## Command
- `/templates` – daftar template
- `/preview template:komunitas` – lihat isi tanpa membuat apa pun
- `/setup template:komunitas hanya:welcome,notify` – buat semuanya, atau hanya kategori tertentu
- `/undo-setup yakin:true` – hapus semua yang dibuat bot

## Template sendiri
Salin `templates/komunitas.json`, ubah, simpan dengan nama lain, lalu jalankan `npm run deploy` lagi.

Tipe channel: `text`, `announcement`, `forum`, `voice`, `stage`
(announcement/forum/stage butuh fitur Community; kalau belum aktif otomatis jadi text/voice)

Flag: `readonly` (hanya baca), `locked` (voice tidak bisa dimasuki), `private: ["Admin"]` (hanya role tertentu),
`stat: all|humans|bots` (counter member, nama pakai `{n}`), `purpose: "welcome"` (pesan sambutan),
`roleMenu: true` (tombol pilih role, role dengan `"self": true`), `intro` (pesan pertama), `topic`.
Flag di kategori otomatis diwariskan ke channel di dalamnya.

Catatan: Discord membatasi rename channel (stat) 2x/10 menit, jadi counter diperbarui tiap 10 menit.
