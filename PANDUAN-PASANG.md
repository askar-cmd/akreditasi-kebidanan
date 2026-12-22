# Panduan Pasang Dashboard Mutu dan Akreditasi Jurusan Kebidanan

Pemasangan dilakukan dua bagian: **server** (Google Apps Script di Google Drive Bapak) lalu **halaman aplikasi** (GitHub Pages).

## A. Pasang server (sekitar 10 menit)

1. Buka **script.google.com** dengan akun Google Bapak, tekan **Proyek baru**.
2. Hapus isi editor, lalu tempel seluruh isi berkas `server/Code.gs`. Tekan **Simpan** (ikon disket). Beri nama proyek, misalnya "Server Dashboard Akreditasi Kebidanan".
3. Di bilah atas, pilih fungsi **setup**, tekan **Jalankan**, lalu izinkan akses (Tinjau izin, pilih akun, Lanjutan, Buka proyek, Izinkan).
4. Buka **Log eksekusi**. Di sana tercatat alamat Spreadsheet data, folder berkas, serta akun admin awal (ID `admin`, PIN 123123).
5. Buka Spreadsheet data dari log, masuk ke lembar **Impor Akun**, lalu salin-tempel kolom A sampai D dari berkas Daftar Akun Awal (Nama, ID Pengguna, Peran, Program Studi).
6. Kembali ke editor skrip, pilih fungsi **imporPengguna**, tekan **Jalankan**. Kolom Hasil Impor menunjukkan akun yang dibuat.
7. Tekan **Terapkan**, pilih **Deployment baru**, jenis **Aplikasi web**:
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja**
   Tekan **Terapkan**, lalu salin **URL aplikasi web**.

Pembaruan server berikutnya: **Terapkan, Kelola deployment, ikon pensil, Versi baru, Terapkan**. Jangan memakai "Deployment baru" lagi karena URL akan berubah.

## B. Pasang halaman aplikasi

1. Isi `API_URL` pada `config.js` dengan URL aplikasi web dari langkah A7.
2. Halaman aplikasi sudah ada di repositori GitHub dengan GitHub Pages menyala.
3. Buka alamat Pages, masuk dengan akun Bapak, lalu ganti PIN awal.

## Catatan keamanan

- Daftar akun awal memuat NIP dan NIDN; berkas itu disimpan terpisah dan **tidak** diunggah ke GitHub.
- Berkas dokumen tersimpan di Drive Bapak dan tidak dibagikan ke publik; pengguna membukanya lewat aplikasi setelah masuk.
- PIN disimpan dalam bentuk tersandi (SHA-256 dengan salt). Akun baru dan PIN yang disetel ulang memakai PIN awal 123123 dan wajib diganti saat pertama masuk.
- Lupa PIN admin: jalankan fungsi **resetPinAdmin** di editor skrip.
