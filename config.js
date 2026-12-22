/* Pengaturan aplikasi.
 * API_URL: tempel URL Aplikasi Web Apps Script di sini setelah server dipasang.
 * Selama API_URL kosong, aplikasi berjalan dalam MODE PRATINJAU dengan data contoh
 * yang hanya tersimpan di browser yang sedang dipakai. */
window.CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbyN6Mmq1k51zRq_CiGfdW7DA9tQw2f5F-2eCgK3ur4AHoVCkrj43EBm6g30oPyZRF1UlQ/exec',
  NAMA_APLIKASI: 'Dashboard Terintegrasi Mutu dan Akreditasi',
  NAMA_JURUSAN: 'Jurusan Kebidanan Poltekkes Kemenkes Makassar',
  // Instrumen LAM-PTKes yang dipakai tiap program studi (lihat data-kriteria.js).
  INSTRUMEN_PRODI: { D3: 'D3', STP: 'S1P' },
  MAKS_MB: 20
};
