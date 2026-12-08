# BENTROK — Duel Arena 3D

Game fighting 3D di browser. Bisa dimainkan sendiri melawan CPU, atau online berdua dengan kode room.

## Menjalankan

```bash
npm install
npm start
```

Lalu buka http://localhost:3000.

## Deploy dengan Docker

Image: `dickymarcell/bentrok:latest`.

**Build & push** (dari komputer ini, multi-arsitektur agar jalan di server amd64 maupun arm64):

```bash
docker login
docker buildx create --use --name bentrok-builder   # sekali saja
docker buildx build --platform linux/amd64,linux/arm64 -t dickymarcell/bentrok:latest --push .
```

**Jalankan di server** (salin `docker-compose.yml` ke server):

```bash
docker compose pull
docker compose up -d
```

Game berjalan di port `3000`. HTTP dan WebSocket memakai port yang sama.

Jika memakai reverse proxy (misalnya nginx dengan domain/HTTPS), WebSocket harus diteruskan:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

Untuk update: build & push ulang, lalu jalankan `docker compose pull && docker compose up -d` di server.

## Aset karakter

File asli KayKit ada di `assets-src/kaykit/`. Game memakai versi yang sudah dioptimasi di `public/assets/kaykit/`:
- satu GLB per karakter, berisi mesh saja dan dikompres meshopt (±150 KB);
- `animations.glb`, berisi rig bersama dan hanya klip animasi yang dipakai game (±750 KB).

Setelah menambah atau mengganti animasi (`anim` di `MOVES`, atau nama klip di `public/fighter.js`), bangun ulang aset:

```bash
npm install
npm run assets
```

Browser hanya mengunduh animasi bersama dan karakter yang sedang tampil. Karakter lain diunduh saat dipilih. Server mengirim file dengan gzip dan ETag, jadi kunjungan berikutnya hanya mengecek perubahan (respons 304).

## Mode

- **Singleplayer**: lawan CPU dengan tingkat Mudah, Normal, atau Sulit.
- **Multiplayer**: satu pemain menekan **Buat Room** dan mendapat kode 4 huruf. Pemain lain memasukkan kode itu lalu menekan **Gabung**. Tombol **Salin Link** membuat link `/?room=KODE` yang langsung mengisi kode.

Agar teman di jaringan lain bisa ikut, server harus bisa diakses mereka:
- Satu WiFi/LAN: teman membuka `http://IP-komputermu:3000`.
- Internet: deploy ke hosting Node yang mendukung WebSocket (misalnya Render, Railway, Fly.io), atau pakai tunnel seperti `ngrok http 3000`. Port dibaca dari variabel `PORT`.

## Main di HP / tablet

Kontrol sentuh muncul otomatis di perangkat layar sentuh:
- **Joystick kiri**: geser kiri/kanan untuk maju/mundur, ke atas untuk lompat, ke bawah untuk jongkok.
- **Tombol kanan**: `U` `I` pukulan, `J` `K` tendangan, `L` senjata, `P` ultimate (menyala saat energi penuh).
- **Tombol kecil**: langkah samping (⤒ ⤓) dan bantingan (`O`).
- `✕` kembali ke menu, `⛶` layar penuh.

Main dalam posisi landscape. Saat posisi portrait muncul ajakan memutar HP, dan mode CPU dijeda. Di Android game otomatis masuk layar penuh. Di iPhone/Safari fitur layar penuh tidak didukung browser, jadi gunakan "Tambahkan ke Layar Utama" untuk tampilan tanpa bar browser.

Agar HP bisa membuka game dari komputermu, sambungkan keduanya ke WiFi yang sama lalu buka `http://IP-komputermu:3000` di HP.

## Kontrol

| Tombol | Aksi |
|---|---|
| A / D atau ← / → | Maju / mundur. Mundur atau diam = blok serangan atas & tengah |
| S / ↓ | Jongkok: blok serangan bawah, menghindari serangan atas |
| W / ↑ | Lompat (tekan tombol serang di udara = tendangan lompat) |
| Q / E | Langkah samping ke dalam / ke luar layar |
| U / I | Pukulan kiri / kanan |
| J / K | Tendangan kiri / kanan |
| O | Bantingan: tidak bisa diblok, gagal jika lawan jongkok |
| L | Serangan senjata (lihat tabel senjata di bawah) |
| P | Ultimate (butuh bar energi penuh) |
| Esc | Kembali ke menu |

Jurus:
- `U, I, K`: kombo jab, pukulan silang, tendangan akhir
- `I, J`: hook lalu tendangan tengah
- Maju + `I`: uppercut peluncur. Lawan terlempar dan bisa dipukul lagi di udara (juggle)
- Maju + `J`: tendangan dorong
- Jongkok + `K`: sapuan bawah yang menjatuhkan lawan

## Senjata & jurus karakter

Tombol `L` memakai senjata. Arah yang ditekan bersamaan memberi jurus berbeda. Menekan `L` lagi saat serangan mengenai lawan melanjutkan kombo.

| Karakter | Senjata | `L` (kombo) | Maju + `L` | Jongkok + `L` | Mundur + `L` |
|---|---|---|---|---|---|
| KSATRIA | Pedang & Perisai | Tebasan Pedang → Tebasan Balik | Tusukan Ksatria (jangkauan jauh) | Tebasan Kaki (bawah) | Hantaman Perisai (menahan serangan atas/tengah saat ancang-ancang) |
| BARBAR | Kapak Besar | Belah Kapak (menjatuhkan) | Putaran Badai (jangkauan lebar) | Sabetan Rendah (bawah, menjatuhkan) | Sodokan Gagang |
| BANDIT | Pisau Ganda & Panah Silang | Tusukan Kembar → Silang Pisau → Cabikan Akhir | Terjangan (maju cepat) | Sayatan Kaki (bawah) | Panah Silang (proyektil atas) |
| PENYIHIR | Tongkat Sihir | Pukulan Tongkat → Hantam Tongkat | Bola Api (proyektil) | Gempa Sihir (bawah, menjatuhkan) | Pilar Cahaya (peluncur juggle) |
| BAYANGAN | Belati & Pisau Lempar | Tikaman → Sabetan Bayangan | Langkah Kilat (maju cepat) | Belati Rendah (bawah) | Pisau Lempar (proyektil) |

Proyektil bisa diblok, dihindari dengan langkah samping, dan saling menghancurkan jika bertabrakan. Tiap pemain hanya bisa punya satu proyektil di layar.

## Energi & Ultimate

Bar **ENERGI** biru ada di bawah bar darah. Energi terisi saat memukul lawan, saat kena pukul (lebih sedikit), dan saat memblok. Energi tidak hilang di antara ronde. Saat bar penuh, bar berkilau dan muncul aura biru di kaki petarung.

Tekan `P` untuk Ultimate. Layar membeku sebentar, kamera mendekat ke pengguna, dan nama jurus muncul. Ultimate kebal serangan selama ancang-ancang. Ultimate juga bisa langsung dipakai setelah serangan biasa yang mengenai lawan (misalnya `U` lalu `P`), tapi tetap bisa diblok.

| Karakter | Ultimate | Efek |
|---|---|---|
| KSATRIA | Pedang Suci | Menerjang dengan 3 tebasan, tebasan terakhir menjatuhkan |
| BARBAR | Amukan Raksasa | Putaran kapak 4 kali, jangkauan lebar |
| BANDIT | Hujan Panah | 5 anak panah beruntun |
| PENYIHIR | Badai Meteor | Meteor jatuh di posisi lawan hingga 5 meter, melempar lawan ke udara |
| BAYANGAN | Seribu Bayangan | Menghilang lalu muncul di belakang lawan, 3 serangan |

## Struktur

- `shared/game.js`: simulasi pertarungan (frame data, hit, blok, juggle, ronde). Dipakai oleh browser dan server.
- `server.js`: server HTTP + WebSocket. Mengelola room dan menjalankan simulasi secara otoritatif pada 60 tick per detik.
- `public/main.js`: render, UI, input, loop singleplayer, dan koneksi online.
- `public/fighter.js`: memuat model KayKit (GLB), menyembunyikan senjata, dan memutar animasi sesuai frame simulasi.
- `assets-src/kaykit/` (asli) dan `public/assets/kaykit/` (dioptimasi oleh `scripts/build-assets.mjs`): model karakter dari [KayKit Adventurers](https://kaylousberg.itch.io/kaykit-adventurers) oleh Kay Lousberg, lisensi CC0 (lihat `LICENSE.txt`).
- `public/ai.js`: otak CPU.
- `public/world.js`: arena, cahaya, efek percikan.
- `public/sfx.js`: efek suara sintetis.

Untuk menambah jurus, tambahkan entri di `MOVES` (`shared/game.js`) dengan `anim` berisi nama klip KayKit. Untuk jurus senjata, daftarkan di `weapon` karakter di `CHARACTERS`. Senjata yang tampil diatur di `WEAPON_VIEW` (`public/fighter.js`). Waktu benturan tiap klip dihitung otomatis saat model dimuat.

## Kontribusi

Kontribusi diterima lewat issue dan pull request ke branch `cadangan`. Ambil issue dengan komentar `/take`, lalu ikuti [CONTRIBUTING.md](CONTRIBUTING.md).
