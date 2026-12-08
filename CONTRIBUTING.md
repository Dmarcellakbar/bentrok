# Berkontribusi ke BENTROK

Terima kasih sudah mau membantu! Semua perubahan masuk lewat **issue → pull request ke branch `cadangan`**. Push langsung ke repo ini tidak bisa dilakukan, dan pull request ke `master` akan ditolak.

## Branch

| Branch | Fungsi |
|---|---|
| `cadangan` | Branch pengembangan. **Semua pull request diarahkan ke sini.** |
| `master` | Versi stabil. Hanya diisi maintainer dengan menggabungkan `cadangan`. |

## Alur kerja

1. **Pilih atau buat issue.** Cari di tab *Issues*, atau buat issue baru dengan template *Laporan bug* / *Usulan fitur*.
2. **Ambil issue.** Tulis komentar `/take` di issue tersebut. Bot akan meng-assign issue ke kamu jika belum ada yang mengambil. Tidak jadi mengerjakan? Komentari `/lepas`.
3. **Fork dan buat branch** dari `cadangan`:
   ```bash
   git clone https://github.com/<username-kamu>/bentrok.git
   cd bentrok
   git checkout cadangan
   git checkout -b fitur/nama-singkat
   ```
4. **Kerjakan dan tes**:
   ```bash
   npm install
   npm start          # buka http://localhost:3000
   npm run assets     # hanya jika mengubah daftar animasi
   ```
5. **Buka pull request ke `cadangan`.** Di deskripsi tulis `Closes #<nomor-issue>`.
6. **Tunggu pengecekan dan review.** Pengecekan otomatis *Cek PR* memastikan PR mengarah ke `cadangan` dan terhubung ke issue milikmu. Maintainer harus menyetujui sebelum PR digabung.

Jika *Cek PR* gagal, baca pesannya, perbaiki (misalnya tambahkan `Closes #12` atau ambil issue dengan `/take`), lalu edit deskripsi pull request agar pengecekan berjalan lagi.

## Panduan kode

- Logika pertarungan ada di `shared/game.js` dan dipakai oleh browser maupun server. Jaga agar tetap deterministik dan bisa di-serialisasi ke JSON.
- Jurus baru: tambahkan di `MOVES` dengan `anim` berisi nama klip KayKit, lalu jalankan `npm run assets`.
- Teks yang tampil ke pemain memakai Bahasa Indonesia.
