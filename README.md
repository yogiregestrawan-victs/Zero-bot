# ZeroBot (`The Zero`) — Panduan Arsitektur, Operasional & Peringatan

ZeroBot adalah bot Discord berbasis Node.js dan `discord.js` v14 untuk membuat struktur server dari template JSON sekaligus menyediakan fitur komunitas dan feed otomatis.

> **Untuk developer dan sesi AI berikutnya:** Baca bagian [Keputusan arsitektur](#1-keputusan-arsitektur-pilih-satu-mode) dan [Peringatan kritis](#2-peringatan-kritis) sebelum mengubah kode, menambah bot, atau menyarankan perubahan template. Jangan mengasumsikan fitur tetap berjalan setelah proses ZeroBot dimatikan.

## Ringkasan fitur

- Slash command untuk melihat template, preview, membuat struktur server, dan menghapus hasil setup.
- Tombol self-role, welcome dan auto-role, TempVoice, serta tiket privat.
- Server Stats yang diperbarui tiap 10 menit.
- Mod-log untuk pesan dihapus/diedit dan member keluar/di-ban; auto-react 👍👎 di channel saran.
- Feed film bioskop Indonesia dari TMDB, game gratis dari GamerPower, dan episode anime dari AniList.

Fitur-fitur yang merespons event Discord dan semua scheduler feed berjalan **hanya saat proses Node.js aktif**. Channel, role, pesan, dan struktur hasil `/setup` tetap berada di Discord setelah bot mati.

## 1. Keputusan Arsitektur: Pilih Satu Mode

ZeroBot saat ini dijalankan sebagai proses Node.js lokal atau self-hosted. Tentukan mode operasional server dan sesuaikan panel bot serta dokumentasi server dengannya:

- [ ] **Mode A — Hybrid tanpa VPS.** Jalankan ZeroBot sesekali dari komputer lokal hanya untuk `/setup` atau `/undo-setup`. Operasional harian dialihkan ke bot publik yang dikonfigurasi dengan benar. Untuk jadwal film, gunakan Discord Webhook dan workflow GitHub Actions terjadwal.
- [ ] **Mode B — ZeroBot 24/7 (self-hosted).** Jalankan ZeroBot terus-menerus pada VPS/server dengan disk persisten. Fitur komunitas dan feed ditangani ZeroBot; bot publik spesialis tidak diperlukan untuk fungsi yang sama.

**Status implementasi saat ini:** scheduler film, game, dan anime semuanya berada di `modules/feeds.js`; masing-masing berjalan setiap 6 jam, 2 jam, dan 1 jam. Scheduler tersebut berhenti saat ZeroBot mati. Skrip TMDB terpisah dan workflow GitHub Actions untuk Mode A **belum disediakan dalam repository ini**; keduanya perlu dibuat dan diuji secara terpisah.

### Mode A — panduan bot publik

1. Gunakan **satu bot inti** (`Sapphire` atau `Carl-bot`) untuk Welcome, AutoRole, Self-Role, dan Mod-Log. Alternatif Self-Role tanpa bot adalah Discord Onboarding (*Server Settings → Onboarding*). Hindari membagi fitur inti ke banyak dashboard; fitur gratis MEE6/Dyno juga dapat dibatasi paywall.
2. Batasi bot spesialis hingga maksimal empat, di luar bot hiburan yang sudah ada (`Jockie Music`, `Mudae`, `Minigames`):
   - TempVoice (`tempvoice.xyz`) untuk `➕・Buat Ruangan`.
   - Ticket Tool untuk `🎫・bantuan-lapor`.
   - FreeStuff (`freestuffbot.xyz`) untuk `🎁・gratisan`.
   - ServerStats untuk tiga channel penghitung member.
   - Opsional untuk `📺・rilis-anime`: `Midori` atau `MonitoRSS`.
3. Jika ZeroBot tidak berjalan 24/7, bersihkan komponen interaktif yang ditinggalkannya:
   - Hapus pesan panel tombol ZeroBot di `#✨・pilih-role` dan `#🎫・bantuan-lapor`, lalu ganti dengan panel dari bot pengganti. Tombol lama memerlukan proses ZeroBot untuk menerima interaksi dan dapat menampilkan `This interaction failed`.
   - Hapus tiga channel Server Stats buatan ZeroBot jika bot ServerStats sudah mengambil alih, agar penghitung tidak ganda atau stale.
4. Isolasi akses bot eksternal:
   - Jangan berikan izin `Administrator` kepada bot hiburan/publik kecuali benar-benar diperlukan dan sudah ditinjau.
   - Untuk slash command, batasi channel di *Server Settings → Integrations → Manage → Channels*; matikan *All Channels* lalu izinkan channel target saja.
   - Untuk prefix command seperti `$wa` Mudae, cabut `Send Messages` dari role bot secara umum dan berikan izin hanya pada channel target, misalnya `#👾・mudae`.

### Mode A — feed film bioskop Indonesia

Feed ZeroBot memakai TMDB dengan `region=ID` dan `language=id-ID`, tetapi saat ini tetap membutuhkan ZeroBot aktif dan `TMDB_API_KEY`. Jika memilih Mode A dan hanya ingin mengirim jadwal film tanpa menjalankan bot 24/7:

1. Buat Discord Webhook di pengaturan channel `#🍿・film-bioskop`.
2. Buat skrip TMDB terpisah dan workflow GitHub Actions dengan jadwal harian.
3. Simpan `TMDB_API_KEY` dan URL webhook sebagai GitHub Actions Secrets; jangan tulis nilai rahasia di workflow atau repository.
4. Uji deduplikasi, format tanggal, dan pesan webhook sebelum mengaktifkan jadwal rutin.

Bot publik Discord mungkin tidak menyediakan jadwal bioskop Indonesia dengan sinopsis bahasa Indonesia dan poster sesuai kebutuhan. GitHub Actions bukan bagian dari implementasi repository ini saat ini.

### Mode B — hosting dan penyimpanan

- `data/state.json` dibuat otomatis dan menyimpan state setiap guild: ID channel/role, self-role, stats, welcome, tiket aktif, TempVoice aktif, dan ID posting feed (`posted.movies`, `posted.games`, `posted.anime`).
- Jangan deploy ke platform dengan *ephemeral filesystem* atau tanpa persistent disk. Jika file hilang saat restart, bot kehilangan pemetaan resource; deduplikasi feed juga dapat hilang dan sebagian tombol lama tidak lagi dikenali.
- Pastikan direktori proyek dapat ditulis, gunakan disk persisten, dan buat backup `data/state.json` secara aman. File tersebut berisi ID Discord dan state operasional; jangan mengunggahnya ke repository.
- State dipisahkan berdasarkan guild ID di dalam **satu file JSON bersama**. Ini bukan isolasi file per server. Jika ZeroBot digunakan di beberapa server aktif atau ada operasi bersamaan, pertimbangkan file per guild (`data/state-<guildId>.json`) atau database persisten seperti SQLite. Uji migrasi sebelum mengganti format.
- Jangan menjalankan beberapa instance ZeroBot yang menulis file state yang sama tanpa mekanisme koordinasi.

## 2. Peringatan Kritis

- **Intents Discord:** aktifkan `Server Members Intent` dan `Message Content Intent` di Discord Developer Portal. Fitur welcome/auto-role dan pengambilan anggota membutuhkan member intent; auto-react dan mod-log pesan membutuhkan akses event/pesan yang sesuai.
- **Izin bot:** berikan izin minimum yang diperlukan. ZeroBot memerlukan izin untuk mengelola channel dan role, mengirim pesan/embed, membaca riwayat, menambahkan reaksi, serta mengelola/memindahkan voice channel untuk fitur yang digunakan. Posisi role bot harus di atas role yang akan dikelolanya. Jangan memakai `Administrator` sebagai jalan pintas tanpa meninjau risikonya.
- **Privasi mod-log:** pesan dari channel yang namanya mengandung `curhat` atau `staff-chat`, channel yang namanya diawali `tiket-`, serta channel mod-log itu sendiri tidak diteruskan ke mod-log. Hindari mengganti pola nama channel privat tersebut tanpa meninjau `modules/community.js`.
- **`/undo-setup` bersifat destruktif:** command ini menghapus channel dan role yang tercatat sebagai buatan ZeroBot untuk guild tersebut, termasuk resource TempVoice/tiket yang dilacak. Pastikan state tersedia dan periksa server sebelum mengonfirmasi `yakin: true`.
- **Jangan commit rahasia:** `.env` berisi token/API key dan tidak boleh dibagikan. Simpan hanya `.env.example` berisi nama variabel/contoh kosong; jangan pernah menaruh token aktif di README, source code, issue, atau log.
- **Feed bukan layanan terpisah:** film memerlukan `TMDB_API_KEY`; tanpa key, sinkronisasi film dilewati. Game dan anime mengambil data dari layanan eksternal GamerPower dan AniList. Feed anime hanya memilih anime asal Jepang yang non-dewasa dan mencapai ambang popularitas. Kegagalan jaringan/API dapat membuat feed tertunda atau tidak terkirim.
- **Jangan mengandalkan channel state sebagai backup:** resource yang sudah dibuat tetap ada di Discord, tetapi tanpa `data/state.json` ZeroBot dapat kehilangan kemampuan mengenali, memperbarui, atau membersihkannya.

## 3. Kebutuhan dan konfigurasi

- **Node.js 22+ disarankan.** `package.json` saat ini mendeklarasikan `engines.node` minimal `>=18`.
- npm.
- Aplikasi bot Discord dengan token dan Application ID.
- `TMDB_API_KEY` opsional untuk feed film. Pakai **API Key (v3)** dari themoviedb.org, bukan Read Access Token.
- `ANILIST_MIN_POPULARITY` opsional untuk ambang popularitas anime; default `20000`.

Buat `.env` dari `.env.example`, lalu isi nilai secara lokal:

```env
DISCORD_TOKEN=
CLIENT_ID=
GUILD_ID=
TMDB_API_KEY=
ANILIST_MIN_POPULARITY=20000
```

`GUILD_ID` dan `ANILIST_MIN_POPULARITY` opsional: `GUILD_ID` membatasi pendaftaran slash command ke satu server untuk pengujian (tanpa nilai ini, command didaftarkan secara global); `ANILIST_MIN_POPULARITY` mengatur popularitas minimum anime dan default-nya `20000`. Nilai `DISCORD_TOKEN`, `CLIENT_ID`, `TMDB_API_KEY`, dan URL webhook jangan dimasukkan ke Git.

### Menjalankan

```bash
npm install
npm run deploy
npm start
```

Pastikan `.env` sudah diisi sebelum menjalankan `deploy` atau bot. Untuk pengembangan, atur `GUILD_ID` agar pendaftaran command hanya berlaku pada server uji.

### Slash command

- `/templates` — daftar template yang tersedia.
- `/preview template:<nama>` — melihat struktur template tanpa membuat apa pun.
- `/setup template:<nama> [hanya:<kata-kategori>]` — membuat role, kategori, channel, dan panel yang didefinisikan template. `hanya` opsional; pisahkan beberapa kata dengan koma, misalnya `welcome,notify`.
- `/undo-setup yakin:true` — menghapus resource yang dilacak sebagai buatan ZeroBot. Hanya gunakan setelah memeriksa dampaknya.

`/setup` dan `/undo-setup` hanya untuk Administrator. Nama template yang tersedia dibaca dari file `.json` di folder `templates/` saat command didaftarkan. Pada setup penuh, ZeroBot juga memberi catatan jika template tidak menyediakan channel yang dibutuhkan fitur seperti TempVoice, tiket, mod-log, atau feed; template `komunitas-gemini` mencakup channel fitur tersebut.

### Menyesuaikan template

Salin salah satu file di `templates/`, ubah JSON-nya, lalu jalankan `npm run deploy` lagi agar pilihan template command diperbarui.

Jenis channel yang didukung: `text`, `announcement`, `forum`, `voice`, dan `stage`. Jika server belum mendukung `announcement`, `forum`, atau `stage`, bot mencoba fallback ke tipe yang sesuai (`text` atau `voice`).

Properti yang digunakan template mencakup:

- Role: `name`, `color`, `hoist`, `mentionable`, `permissions`, dan `self`.
- Template: `roles`, `autoRole`, dan `categories`.
- Kategori/channel: `name`, `type`, `desc`, `about`, `topic`, `private`, `readonly`, `locked`, `stat`, `purpose`, `roleMenu`, `intro`, `guide`, dan `key`.
- `private: ["Admin"]` membatasi akses ke role yang disebut. `readonly` membatasi pengiriman pesan; `locked` membatasi koneksi voice.
- `stat: all|humans|bots` membuat channel penghitung member. Discord membatasi rename channel; ZeroBot memperbarui stats tiap 10 menit.
- `purpose: "welcome"` menandai channel sambutan; `autoRole` memilih role otomatis untuk member baru; role dengan `self: true` dapat dipilih melalui tombol.
- `roleMenu: true` membuat panel self-role. `intro` menjadi pesan pembuka, `guide` membuat panduan channel, dan `topic`/`desc` dapat menjadi topik channel.
- Properti izin kategori diwariskan ke channel di bawahnya kecuali ditimpa pada channel.

## 4. Struktur proyek

```text
ZeroBot/
├── .env                          # lokal saja; token dan API key, jangan commit
├── .env.example                  # contoh nama variabel tanpa rahasia
├── .gitignore                    # mengecualikan .env, node_modules, dan state runtime; jangan isi token aktif di .env.example
├── deploy-commands.js            # registrasi slash command dari template
├── index.js                      # entry point dan handler setup/undo/welcome/stats
├── index - Copy.js               # salinan file lama; bukan entry point package
├── data/
│   └── state.json                # state runtime; dibuat otomatis dan tidak di-commit
├── utils/
│   └── state.js                  # helper baca/tulis state berdasarkan guild ID
├── modules/
│   ├── feeds.js                  # TMDB (film ID), GamerPower (game), AniList (anime)
│   ├── tempVoice.js              # pembuatan dan pembersihan voice sementara
│   ├── tickets.js                # panel dan handler tiket
│   └── community.js              # auto-react saran dan mod-log
└── templates/
    ├── gaming-mini.json          # template gaming
    ├── komunitas.json            # v1: struktur dasar, tidak mencakup semua fitur bot
    └── komunitas-gemini.json     # v2: mencakup channel untuk semua fitur
```

`index - Copy.js` tidak digunakan sebagai entry point (`package.json` memakai `index.js`). Pertahankan hanya jika memang dibutuhkan sebagai arsip; jangan mengedit salinannya dengan asumsi perubahan akan dijalankan.
