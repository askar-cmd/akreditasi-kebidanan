# Dashboard Terintegrasi Mutu dan Akreditasi Jurusan Kebidanan

Aplikasi web Jurusan Kebidanan Poltekkes Kemenkes Makassar untuk mengumpulkan dan memverifikasi dokumen akreditasi per Kriteria 1 sampai 8 instrumen LAM-PTKes, untuk dua unit dokumen: D3 Kebidanan, serta Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan.

- **Halaman aplikasi:** berkas di folder utama (GitHub Pages).
- **Server:** `server/Code.gs` (Google Apps Script) dengan data di Google Sheet dan berkas di Google Drive pemilik.
- **Aturan bersama:** `shared/inti.js`; jalankan `sh build.sh` setelah mengubahnya.
- **Pemasangan:** lihat `PANDUAN-PASANG.md`.

Selama `API_URL` di `config.js` kosong, aplikasi berjalan dalam mode pratinjau dengan data contoh di browser.
