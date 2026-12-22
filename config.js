/* Pengaturan aplikasi.
 * API_URL: tempel URL Aplikasi Web Apps Script di sini setelah server dipasang.
 * Selama API_URL kosong, aplikasi berjalan dalam MODE PRATINJAU dengan data contoh
 * yang hanya tersimpan di browser yang sedang dipakai. */
window.CONFIG = {
  API_URL: '',
  NAMA_APLIKASI: 'Dashboard Terintegrasi Mutu dan Akreditasi',
  NAMA_JURUSAN: 'Jurusan Kebidanan Poltekkes Kemenkes Makassar',
  // Instrumen LAM-PTKes yang dipakai tiap program studi (lihat data-kriteria.js).
  INSTRUMEN_PRODI: { D3: 'D3', STP: 'S1P' },
  MAKS_MB: 20
};
