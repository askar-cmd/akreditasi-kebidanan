/**
 * Server Dashboard Terintegrasi Mutu dan Akreditasi Jurusan Kebidanan
 * Poltekkes Kemenkes Makassar (Google Apps Script)
 * ------------------------------------------------------------------
 * Data dokumen, pengguna, dan riwayat disimpan di Google Sheet; berkas
 * dokumen disimpan di folder Google Drive pemilik skrip, terpisah per
 * program studi dan per kriteria. Berkas TIDAK dibagikan ke publik;
 * pengguna membukanya lewat aplikasi setelah masuk.
 *
 * Cara pasang singkat (panduan lengkap: PANDUAN-PASANG.md):
 *   1. Tempel seluruh isi berkas ini di script.google.com (proyek baru).
 *   2. Pilih fungsi "setup", tekan Jalankan, izinkan akses.
 *      Log menampilkan ID admin dan PIN awal Pj. Gugus Mutu Jurusan.
 *   3. Terapkan > Deployment baru > Aplikasi web:
 *      Jalankan sebagai "Saya", Yang memiliki akses "Siapa saja".
 *   4. Salin URL aplikasi web ke berkas web/config.js (API_URL).
 */

var NAMA_SPREADSHEET = 'Dashboard Akreditasi Kebidanan (Data Aplikasi)';
var NAMA_FOLDER = 'Dashboard Akreditasi Kebidanan - Berkas Dokumen';
var ZONA_WAKTU = 'Asia/Makassar';
var MAKS_MB = 20;          // batas ukuran satu berkas
var LAMA_SESI_DETIK = 21600; // 6 jam

var SHEET_PENGGUNA = 'Pengguna';
var SHEET_DOKUMEN = 'Dokumen';
var SHEET_RIWAYAT = 'Riwayat';
var SHEET_IMPOR = 'Impor Akun';
var SHEET_BUTIR = 'Butir';
var JUDUL_IMPOR = ['Nama Lengkap', 'ID Pengguna (NIDN untuk akun dosen, NIP untuk akun pejabat/tendik)', 'Peran', 'Program Studi', 'Hasil Impor'];

var KOLOM = {};
KOLOM[SHEET_PENGGUNA] = [
  ['id', 'ID Akun'], ['nama', 'Nama Lengkap'], ['login', 'ID Pengguna (login)'], ['peran', 'Peran'],
  ['prodi', 'Program Studi'], ['aktif', 'Aktif'], ['salt', 'Salt PIN'], ['pinHash', 'Sidik PIN (SHA-256)'],
  ['wajibGantiPin', 'Wajib Ganti PIN'], ['dibuat', 'Dibuat']];
KOLOM[SHEET_DOKUMEN] = [
  ['id', 'ID Dokumen'], ['prodi', 'Program Studi'], ['kriteria', 'Kriteria'], ['butir', 'No. Butir Dokumen Pendukung (0 = butir 1; -1 = lainnya)'],
  ['nama', 'Nama Dokumen'], ['keterangan', 'Keterangan'], ['berkasNama', 'Nama Berkas'], ['berkasMime', 'Jenis Berkas'],
  ['berkasUkuran', 'Ukuran (byte)'], ['fileId', 'ID Berkas Drive'], ['versi', 'Versi'], ['status', 'Status'],
  ['pengunggahId', 'ID Pengunggah'], ['pengunggahNama', 'Pengunggah'], ['pengunggahPeran', 'Peran Pengunggah'],
  ['diunggah', 'Diunggah'], ['diperbarui', 'Diperbarui'], ['verifikatorNama', 'Verifikator'],
  ['diverifikasi', 'Waktu Verifikasi'], ['catatan', 'Catatan Verifikator']];
KOLOM[SHEET_RIWAYAT] = [
  ['idDokumen', 'ID Dokumen'], ['waktu', 'Waktu'], ['oleh', 'Oleh'], ['peran', 'Peran'], ['aksi', 'Aksi'],
  ['catatan', 'Catatan'], ['fileId', 'ID Berkas Drive'], ['versi', 'Versi']];

// Perubahan daftar butir dokumen pendukung: butir tambahan, ubahan teks atau sub kriteria, dan butir yang dihapus.
KOLOM[SHEET_BUTIR] = [
  ['id', 'ID Butir'], ['prodi', 'Unit'], ['kriteria', 'Kriteria'], ['indeks', 'No. Butir (0 = butir 1)'],
  ['jenis', 'Jenis (tambah/ubah)'], ['teks', 'Uraian Butir (kosong = teks instrumen)'], ['sub', 'Sub Kriteria (kosong = bawaan)'],
  ['aktif', 'Aktif'], ['oleh', 'Diubah Oleh'], ['waktu', 'Waktu']];

/* =================== Fungsi yang dijalankan pemilik =================== */

function setup() {
  var ss = ambilSpreadsheet_(true);
  var folder = ambilFolderInduk_(true);
  var S = penyimpanan_();
  var admin = S.penggunaSemua().filter(function (u) { return u.peran === 'pjgm'; })[0];
  Logger.log('================ PENGATURAN SELESAI ================');
  Logger.log('Spreadsheet data : ' + ss.getUrl());
  Logger.log('Folder berkas    : ' + folder.getUrl());
  if (!admin) {
    var pin = INTI.PIN_AWAL;
    var salt = INTI.acak(16);
    S.penggunaSimpan({ id: 'U-ADMIN', nama: 'Pj. Gugus Mutu Jurusan', login: 'admin', peran: 'pjgm', prodi: 'JUR',
      aktif: true, salt: salt, pinHash: INTI.hashPin(salt, pin), wajibGantiPin: true, dibuat: sekarang_() });
    Logger.log('Akun admin dibuat. ID pengguna: admin   PIN awal: ' + pin);
    Logger.log('Masuk ke aplikasi dengan akun ini, ganti PIN, lalu ubah nama dan ID di menu Pengguna.');
  } else {
    Logger.log('Akun Pj. Gugus Mutu sudah ada (' + admin.login + '). Lupa PIN? Jalankan fungsi resetPinAdmin (PIN kembali ke PIN awal).');
  }
  Logger.log('Langkah berikutnya: Terapkan > Deployment baru > Aplikasi web.');
}

/**
 * Membuat banyak akun sekaligus dari lembar "Impor Akun".
 * Isi kolom Nama, ID Pengguna, Peran, dan Program Studi (boleh salin-tempel dari Excel),
 * lalu jalankan fungsi ini. Semua akun baru memakai PIN awal dan wajib menggantinya.
 * Peran: Ketua Jurusan, Sekretaris Jurusan, Pj. Gugus Mutu Jurusan, Ketua Program Studi, Dosen, Tenaga Kependidikan.
 * Program Studi: D3 Kebidanan, Sarjana Terapan Kebidanan, Pendidikan Profesi Bidan, atau Lintas prodi.
 */
function imporPengguna() {
  var ss = ambilSpreadsheet_(false);
  var sh = ss.getSheetByName(SHEET_IMPOR);
  if (!sh) { siapkanImpor_(ss.insertSheet()); Logger.log('Lembar "Impor Akun" dibuat. Isi datanya lalu jalankan lagi.'); return; }
  var S = penyimpanan_();
  var peranDari = {}, prodiDari = { 'lintas prodi': 'JUR', 'jurusan': 'JUR' };
  Object.keys(INTI.PERAN).forEach(function (k) { peranDari[INTI.PERAN[k].toLowerCase()] = k; peranDari[k] = k; });
  Object.keys(INTI.PRODI_PENGGUNA).forEach(function (k) { prodiDari[INTI.PRODI_PENGGUNA[k].toLowerCase()] = k; prodiDari[k.toLowerCase()] = k; });
  var n = sh.getLastRow() - 1;
  if (n < 1) { Logger.log('Lembar "Impor Akun" masih kosong.'); return; }
  var data = sh.getRange(2, 1, n, 5).getDisplayValues();
  var dibuat = 0, dilewati = 0;
  data.forEach(function (r, i) {
    var hasil;
    var nama = String(r[0]).trim(), login = INTI.normalLogin(r[1]);
    var peran = peranDari[String(r[2]).trim().toLowerCase()];
    var prodi = prodiDari[String(r[3]).trim().toLowerCase()];
    if (!prodi && /sarjana terapan/i.test(r[3]) && /profesi/i.test(r[3])) prodi = 'JUR';
    if (!nama && !login) return;
    if (!nama || login.length < 3) hasil = 'Dilewati: nama atau ID kosong';
    else if (/e\+/i.test(r[1])) hasil = 'Dilewati: ID rusak (notasi ilmiah), ketik ulang sebagai teks';
    else if (!peran) hasil = 'Dilewati: peran tidak dikenal';
    else if (INTI.PERAN_JURUSAN.indexOf(peran) < 0 && !prodi) hasil = 'Dilewati: program studi tidak dikenal';
    else if (peran === 'kaprodi' && (!prodi || prodi === 'JUR')) hasil = 'Dilewati: Kaprodi harus satu program studi';
    else if (S.penggunaByLogin(login)) hasil = 'Sudah ada';
    else {
      var salt = INTI.acak(16);
      S.penggunaSimpan({ id: 'U-' + INTI.acak(8).toUpperCase(), nama: nama, login: login, peran: peran,
        prodi: INTI.PERAN_JURUSAN.indexOf(peran) >= 0 ? 'JUR' : prodi, aktif: true, salt: salt,
        pinHash: INTI.hashPin(salt, INTI.PIN_AWAL), wajibGantiPin: true, dibuat: sekarang_() });
      hasil = 'Dibuat, PIN awal ' + INTI.PIN_AWAL;
    }
    if (hasil.indexOf('Dibuat') === 0) dibuat++; else dilewati++;
    sh.getRange(i + 2, 5).setValue(hasil);
  });
  Logger.log('Impor selesai: ' + dibuat + ' akun dibuat, ' + dilewati + ' dilewati. Lihat kolom Hasil Impor.');
}

function siapkanImpor_(sheet) {
  sheet.setName(SHEET_IMPOR);
  sheet.getRange(1, 1, 1, JUDUL_IMPOR.length).setValues([JUDUL_IMPOR])
    .setFontWeight('bold').setBackground('#00796f').setFontColor('#ffffff').setFontFamily('Arial');
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, sheet.getMaxRows(), JUDUL_IMPOR.length).setNumberFormat('@');
}

/** Membuat PIN baru untuk akun Pj. Gugus Mutu pertama (bila lupa PIN). */
function resetPinAdmin() {
  var S = penyimpanan_();
  // Utamakan akun admin bawaan (ID pengguna "admin"), agar PIN akun Pj. Gugus Mutu lain tidak ikut tereset.
  var semua = S.penggunaSemua();
  var admin = semua.filter(function (u) { return u.id === 'U-ADMIN' || u.login === 'admin'; })[0] ||
    semua.filter(function (u) { return u.peran === 'pjgm'; })[0];
  if (!admin) { Logger.log('Belum ada akun admin. Jalankan setup.'); return; }
  admin.peran = 'pjgm'; admin.prodi = 'JUR';
  var pin = INTI.PIN_AWAL;
  admin.salt = INTI.acak(16); admin.pinHash = INTI.hashPin(admin.salt, pin); admin.wajibGantiPin = true; admin.aktif = true;
  S.penggunaSimpan(admin);
  Logger.log('ID pengguna: ' + admin.login + '   PIN baru: ' + pin);
}

/* =================== Pintu masuk aplikasi web =================== */

function doGet() {
  return balas_({ ok: true, app: 'dashboard-akreditasi-kebidanan', versi: 1 });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return balas_({ ok: false, error: 'Permintaan tidak dapat dibaca.' });
  }
  var S = penyimpanan_();
  if (INTI.AKSI_BACA.indexOf(req.action) >= 0) {
    try { return balas_(berhasil_(INTI.jalankan(S, req))); } catch (err) { return balas_(gagal_(err)); }
  }
  var lock = LockService.getScriptLock();
  try { lock.waitLock(28000); } catch (err) {
    return balas_({ ok: false, error: 'Server sedang ramai, silakan coba lagi.', code: 'SIBUK' });
  }
  try {
    return balas_(berhasil_(INTI.jalankan(S, req)));
  } catch (err) {
    return balas_(gagal_(err));
  } finally {
    lock.releaseLock();
  }
}

function berhasil_(hasil) { hasil = hasil || {}; hasil.ok = true; return hasil; }
function gagal_(err) { return { ok: false, error: String((err && err.message) || err), code: (err && err.code) || 'GALAT' }; }
function balas_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function sekarang_() { return Utilities.formatDate(new Date(), ZONA_WAKTU, "yyyy-MM-dd'T'HH:mm:ss"); }

/* =================== Penyimpanan: Sheet, Drive, Cache =================== */

function penyimpanan_() {
  var cache = CacheService.getScriptCache();
  return {
    maksByte: MAKS_MB * 1048576,
    sekarang: sekarang_,
    cacheAmbil: function (k) { return cache.get(k); },
    cacheSimpan: function (k, v, detik) { cache.put(k, v, detik); },
    cacheHapus: function (k) { cache.remove(k); },
    sesiAmbil: function (t) { var id = cache.get('sesi_' + t); if (id) cache.put('sesi_' + t, id, LAMA_SESI_DETIK); return id; },
    sesiSimpan: function (t, id) { cache.put('sesi_' + t, id, LAMA_SESI_DETIK); },
    sesiHapus: function (t) { cache.remove('sesi_' + t); },

    penggunaSemua: function () { return bacaSemua_(SHEET_PENGGUNA); },
    penggunaById: function (id) { return cariSatu_(SHEET_PENGGUNA, 'id', id); },
    penggunaByLogin: function (login) { return cariSatu_(SHEET_PENGGUNA, 'login', login); },
    penggunaSimpan: function (u) { simpanBaris_(SHEET_PENGGUNA, 'id', u); },

    dokumenSemua: function () { return bacaSemua_(SHEET_DOKUMEN); },
    dokumenById: function (id) { return cariSatu_(SHEET_DOKUMEN, 'id', id); },
    dokumenSimpan: function (d) { simpanBaris_(SHEET_DOKUMEN, 'id', d); },
    dokumenHapus: function (id) {
      var d = cariSatu_(SHEET_DOKUMEN, 'id', id);
      if (d && d.fileId) { try { DriveApp.getFileById(d.fileId).setTrashed(true); } catch (e) { /* abaikan */ } }
      hapusBaris_(SHEET_DOKUMEN, 'id', id);
    },

    butirSemua: function () { return bacaSemua_(SHEET_BUTIR); },
    butirSimpan: function (b) { simpanBaris_(SHEET_BUTIR, 'id', b); },

    riwayatTambah: function (r) {
      tambahBaris_(ambilSheet_(SHEET_RIWAYAT), KOLOM[SHEET_RIWAYAT].map(function (k) { return keSel_(r[k[0]]); }));
    },
    riwayatDokumen: function (id) { return bacaSemua_(SHEET_RIWAYAT).filter(function (r) { return r.idDokumen === id; }); },

    berkasSimpan: function (prodi, kriteria, nama, mime, base64) {
      var folder = folderKriteria_(prodi, kriteria);
      var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime, nama));
      return f.getId();
    },
    berkasAmbil: function (id) {
      var f = DriveApp.getFileById(id);
      var b = f.getBlob();
      return { nama: f.getName().replace(/^DOK-[^_]+_v\d+_/, ''), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
    }
  };
}

var NAMA_FOLDER_PRODI = { D3: '1. D3 Kebidanan', STP: '2. Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan' };

function folderKriteria_(prodi, kriteria) {
  var induk = ambilFolderInduk_(false);
  var fp = anakFolder_(induk, NAMA_FOLDER_PRODI[prodi] || prodi);
  return anakFolder_(fp, 'Kriteria ' + kriteria);
}
function anakFolder_(induk, nama) {
  var it = induk.getFoldersByName(nama);
  return it.hasNext() ? it.next() : induk.createFolder(nama);
}
function ambilFolderInduk_(bolehBuat) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { if (!bolehBuat) throw e; } }
  if (!bolehBuat) throw new Error('Server belum diatur. Jalankan fungsi setup terlebih dahulu.');
  var f = DriveApp.createFolder(NAMA_FOLDER);
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}
function ambilSpreadsheet_(bolehBuat) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { if (!bolehBuat) throw e; } }
  if (!bolehBuat) throw new Error('Server belum diatur. Jalankan fungsi setup terlebih dahulu.');
  var ss = SpreadsheetApp.create(NAMA_SPREADSHEET);
  siapkanSheet_(ss.getSheets()[0], SHEET_DOKUMEN);
  siapkanSheet_(ss.insertSheet(), SHEET_RIWAYAT);
  siapkanSheet_(ss.insertSheet(), SHEET_PENGGUNA);
  siapkanImpor_(ss.insertSheet());
  siapkanSheet_(ss.insertSheet(), SHEET_BUTIR);
  props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}
function siapkanSheet_(sheet, nama) {
  var judul = KOLOM[nama].map(function (k) { return k[1]; });
  sheet.setName(nama);
  sheet.getRange(1, 1, 1, judul.length).setValues([judul])
    .setFontWeight('bold').setBackground('#00796f').setFontColor('#ffffff').setFontFamily('Arial');
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, sheet.getMaxRows(), judul.length).setNumberFormat('@');
}
function ambilSheet_(nama) {
  var ss = ambilSpreadsheet_(false);
  var sh = ss.getSheetByName(nama);
  if (!sh) { sh = ss.insertSheet(); siapkanSheet_(sh, nama); }
  return sh;
}
function keSel_(v) {
  if (v === true) return 'YA';
  if (v === false) return 'TIDAK';
  return v == null ? '' : String(v);
}
function dariSel_(k, v) {
  if (k === 'aktif' || k === 'wajibGantiPin') return v === 'YA';
  if (k === 'kriteria' || k === 'butir' || k === 'versi' || k === 'berkasUkuran' || k === 'indeks') return v === '' ? 0 : Number(v);
  return v;
}
function bacaSemua_(nama) {
  var sh = ambilSheet_(nama);
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var kol = KOLOM[nama];
  return sh.getRange(2, 1, n, kol.length).getDisplayValues().map(function (r) {
    var o = {};
    kol.forEach(function (k, i) { o[k[0]] = dariSel_(k[0], r[i]); });
    return o;
  }).filter(function (o) { return o[kol[0][0]]; });
}
function cariBaris_(nama, kunci, nilai) {
  var sh = ambilSheet_(nama);
  var kol = KOLOM[nama].map(function (k) { return k[0]; });
  var c = kol.indexOf(kunci) + 1;
  var n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  var hasil = sh.getRange(2, c, n, 1).createTextFinder(String(nilai)).matchEntireCell(true).findNext();
  return hasil ? hasil.getRow() : 0;
}
function cariSatu_(nama, kunci, nilai) {
  if (!nilai) return null;
  var baris = cariBaris_(nama, kunci, nilai);
  if (!baris) return null;
  var kol = KOLOM[nama];
  var r = ambilSheet_(nama).getRange(baris, 1, 1, kol.length).getDisplayValues()[0];
  var o = {};
  kol.forEach(function (k, i) { o[k[0]] = dariSel_(k[0], r[i]); });
  return o;
}
function simpanBaris_(nama, kunci, obj) {
  var sh = ambilSheet_(nama);
  var nilai = [KOLOM[nama].map(function (k) { return keSel_(obj[k[0]]); })];
  var baris = cariBaris_(nama, kunci, obj[kunci]);
  if (baris) sh.getRange(baris, 1, 1, nilai[0].length).setValues(nilai);
  else tambahBaris_(sh, nilai[0]);
}
/** Baris baru selalu berformat teks supaya tanggal dan angka tidak diubah otomatis oleh Sheet. */
function tambahBaris_(sh, isi) {
  var r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, isi.length).setNumberFormat('@').setValues([isi]);
}
function hapusBaris_(nama, kunci, nilai) {
  var baris = cariBaris_(nama, kunci, nilai);
  if (baris) ambilSheet_(nama).deleteRow(baris);
}

/* =================== INTI ATURAN (sama dengan web/inti.js) =================== */
/**
 * INTI ATURAN APLIKASI (dipakai bersama oleh server Apps Script dan mode pratinjau).
 * ------------------------------------------------------------------------------
 * Semua aturan peran, unggah, verifikasi, dan PIN ada di sini supaya server dan
 * pratinjau berperilaku sama. Penyimpanan diserahkan ke objek "S" (lihat adaptor).
 */
var INTI = (function () {
  // Unit dokumen akreditasi. Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan
  // memakai satu instrumen LAM-PTKes (Sarjana Kebidanan dan Pendidikan Profesi Bidan),
  // sehingga dokumennya disatukan dalam satu unit (keputusan Pak Askar, 22 Des 2026).
  var PRODI = {
    D3: 'D3 Kebidanan',
    STP: 'Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan'
  };
  // Program studi tempat pengguna terdaftar (untuk Kaprodi, dosen, tendik).
  var PRODI_PENGGUNA = {
    D3: 'D3 Kebidanan',
    STR: 'Sarjana Terapan Kebidanan',
    PRO: 'Pendidikan Profesi Bidan'
  };
  function unitDari(p) { return p === 'D3' ? 'D3' : (p === 'STR' || p === 'PRO' || p === 'STP' ? 'STP' : ''); }
  var PERAN = {
    kajur: 'Ketua Jurusan',
    sekjur: 'Sekretaris Jurusan',
    pjgm: 'Pj. Gugus Mutu Jurusan',
    kaprodi: 'Ketua Program Studi',
    dosen: 'Dosen',
    tendik: 'Tenaga Kependidikan'
  };
  // Peran tingkat jurusan selalu lintas prodi.
  var PERAN_JURUSAN = ['kajur', 'sekjur', 'pjgm'];
  var PIN_AWAL = '123123';
  var STATUS = {
    menunggu: 'Menunggu verifikasi',
    perbaikan: 'Perlu perbaikan',
    terverifikasi: 'Terverifikasi'
  };
  var JENIS_BERKAS = {
    'application/pdf': 'PDF',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
    'application/msword': 'Word',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
    'application/vnd.ms-excel': 'Excel',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
    'application/vnd.ms-powerpoint': 'PowerPoint',
    'image/jpeg': 'Gambar',
    'image/png': 'Gambar'
  };
  var MAKS_PERCOBAAN = 5;
  // Kode sub kriteria dan jumlah butir dokumen pendukung bawaan instrumen per kriteria
  // (D3 dan Sarjana Kebidanan/Profesi Bidan sama jumlahnya). Dipakai untuk fitur kelola butir.
  var SUB_KRITERIA = {
    1: ['1.1'], 2: ['2.1', '2.2', '2.3', '2.4', '2.5'], 3: ['3.1', '3.2', '3.3', '3.4'], 4: ['4.1', '4.2', '4.3', '4.4'],
    5: ['5.1', '5.2', '5.3', '5.4', '5.5', '5.6'], 6: ['6.1', '6.2', '6.3', '6.4'], 7: ['7.1'], 8: ['8.1', '8.2', '8.3']
  };
  var BUTIR_DASAR = { 1: 5, 2: 13, 3: 10, 4: 9, 5: 18, 6: 14, 7: 7, 8: 9 };

  function galat(pesan, kode) { var e = new Error(pesan); e.code = kode || 'GALAT'; return e; }
  function teks(v, maks) {
    v = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim();
    return maks ? v.slice(0, maks) : v;
  }
  function teksPanjang(v, maks) {
    return String(v == null ? '' : v).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, maks || 2000);
  }

  /* ---------- SHA-256 murni (tanpa pustaka) ---------- */
  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var utf = unescape(encodeURIComponent(ascii)), i, j, words = [], hash = [], k = [];
    var isPrime = {}, cand = 2, n = 0;
    while (n < 64) {
      if (!isPrime[cand]) {
        for (i = cand * cand; i < 313; i += cand) isPrime[i] = 1;
        if (n < 8) hash[n] = (Math.pow(cand, 0.5) * 4294967296) | 0;
        k[n++] = (Math.pow(cand, 1 / 3) * 4294967296) | 0;
      }
      cand++;
    }
    var len = utf.length * 8;
    utf += '\x80';
    while (utf.length % 64 - 56) utf += '\x00';
    for (i = 0; i < utf.length; i++) words[i >> 2] |= utf.charCodeAt(i) << ((3 - i) % 4) * 8;
    words[words.length] = (len / 4294967296) | 0;
    words[words.length] = len;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), old = hash.slice(0);
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    var hex = '';
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; hex += (b < 16 ? '0' : '') + b.toString(16); }
    return hex;
  }

  function acak(n, abjad) {
    abjad = abjad || 'abcdefghjkmnpqrstuvwxyz23456789';
    var s = '';
    for (var i = 0; i < n; i++) s += abjad.charAt(Math.floor(Math.random() * abjad.length));
    return s;
  }
  function buatPin() { return acak(6, '0123456789'); }
  function hashPin(salt, pin) { return sha256(salt + '|' + String(pin)); }
  function normalLogin(v) { return teks(v, 60).toLowerCase().replace(/\s+/g, ''); }

  /* ---------- Peran dan hak ---------- */
  function cakupanProdi(u) {
    if (PERAN_JURUSAN.indexOf(u.peran) >= 0 || u.prodi === 'JUR') return Object.keys(PRODI);
    return [unitDari(u.prodi)];
  }
  function bolehUnggah(u, prodi) { return cakupanProdi(u).indexOf(prodi) >= 0; }
  // Pejabat juga punya akun dosen (NIDN); nama yang sama dianggap orang yang sama.
  function namaKunci(n) { return String(n || '').toLowerCase().split(',')[0].replace(/^(dr|drs|dra|hj|h|ir)\.?\s+/g, '').replace(/[^a-z]/g, ''); }
  function unggahanSendiri(u, d) { return d.pengunggahId === u.id || (namaKunci(u.nama) && namaKunci(u.nama) === namaKunci(d.pengunggahNama)); }
  function bolehCatatPimpinan(u, d) { return !!d && PERAN_PIMPINAN.indexOf(u.peran) >= 0 && !unggahanSendiri(u, d); }
  function bolehVerifikasi(u, d) {
    if (!d || d.status !== 'menunggu') return false;
    if (unggahanSendiri(u, d)) return false; // tidak memverifikasi unggahan sendiri, dari akun mana pun
    if (u.peran === 'pjgm') return true;
    return u.peran === 'kaprodi' && unitDari(u.prodi) === d.prodi;
  }
  // Pimpinan jurusan (Ketua dan Sekretaris Jurusan) dapat mengembalikan dokumen dengan catatan.
  var PERAN_PIMPINAN = ['kajur', 'sekjur'];

  function bolehUbah(u, d) {
    if (!d || d.status === 'terverifikasi') return u.peran === 'pjgm' && !!d;
    return d.pengunggahId === u.id || u.peran === 'pjgm';
  }
  function bolehHapus(u, d) {
    if (!d) return false;
    if (u.peran === 'pjgm') return true;
    return d.pengunggahId === u.id && d.status !== 'terverifikasi';
  }

  /* ---------- Butir dokumen pendukung (tambah, ubah, hapus) ---------- */
  function unitKelolaButir(u) {
    if (u.peran === 'pjgm') return Object.keys(PRODI);
    if (u.peran === 'kaprodi' && unitDari(u.prodi)) return [unitDari(u.prodi)];
    return [];
  }
  function idButir(prodi, kriteria, indeks) { return prodi + '-' + kriteria + '-' + indeks; }
  function cariButir(S, prodi, kriteria, indeks) {
    var id = idButir(prodi, kriteria, indeks);
    return S.butirSemua().filter(function (b) { return b.id === id; })[0] || null;
  }
  // Butir masih tampil: butir instrumen yang tidak dihapus, atau butir tambahan yang aktif.
  function butirAktif(S, prodi, kriteria, indeks) {
    if (!(indeks >= 0)) return false;
    var r = cariButir(S, prodi, kriteria, indeks);
    if (indeks < BUTIR_DASAR[kriteria]) return !(r && r.aktif === false);
    return !!(r && r.jenis === 'tambah' && r.aktif !== false);
  }
  function cekKelolaButir(S, req, u) {
    var prodi = teks(req.prodi, 5);
    if (!PRODI[prodi]) throw galat('Unit dokumen tidak dikenal.');
    if (unitKelolaButir(u).indexOf(prodi) < 0) throw galat('Butir hanya dapat dikelola oleh Pj. Gugus Mutu Jurusan atau Kaprodi unit ini.');
    var kriteria = Number(req.kriteria);
    if (!(kriteria >= 1 && kriteria <= 8)) throw galat('Pilih kriteria 1 sampai 8.');
    return { prodi: prodi, kriteria: kriteria };
  }

  function publikPengguna(u) {
    return { id: u.id, nama: u.nama, login: u.login, peran: u.peran, prodi: u.prodi, aktif: u.aktif !== false, wajibGantiPin: !!u.wajibGantiPin };
  }
  function hakPengguna(u) {
    return {
      cakupan: cakupanProdi(u),
      verifikator: u.peran === 'pjgm' || u.peran === 'kaprodi',
      pimpinan: PERAN_PIMPINAN.indexOf(u.peran) >= 0,
      admin: u.peran === 'pjgm',
      kelolaButir: unitKelolaButir(u)
    };
  }
  function lengkapiDokumen(u, d) {
    var x = {};
    for (var k in d) if (k !== 'fileId') x[k] = d[k];
    x.bolehVerifikasi = bolehVerifikasi(u, d);
    x.bolehCatatPimpinan = bolehCatatPimpinan(u, d);
    x.bolehUbah = bolehUbah(u, d);
    x.bolehHapus = bolehHapus(u, d);
    return x;
  }

  /* ---------- Sesi ---------- */
  function penggunaDariToken(S, token, bolehTanpaGanti) {
    var id = token ? S.sesiAmbil(String(token)) : null;
    if (!id) throw galat('Sesi Anda sudah berakhir. Silakan masuk kembali.', 'SESI');
    var u = S.penggunaById(id);
    if (!u || u.aktif === false) throw galat('Akun tidak aktif. Hubungi Pj. Gugus Mutu Jurusan.', 'SESI');
    if (u.wajibGantiPin && !bolehTanpaGanti) throw galat('Ganti PIN awal terlebih dahulu sebelum memakai aplikasi.', 'GANTI_PIN');
    return u;
  }

  function cekBerkas(b, maksByte) {
    if (!b || !b.data) throw galat('Berkas belum dipilih.');
    var mime = teks(b.mime, 120);
    if (!JENIS_BERKAS[mime]) throw galat('Jenis berkas tidak didukung. Gunakan PDF, Word, Excel, PowerPoint, JPG, atau PNG.');
    var data = String(b.data).replace(/^data:[^,]*,/, '');
    var ukuran = Math.floor(data.length * 3 / 4);
    if (ukuran > maksByte) throw galat('Ukuran berkas melebihi batas ' + Math.round(maksByte / 1048576) + ' MB.');
    var nama = teks(b.nama, 150).replace(/[\\\/:*?"<>|]/g, '_') || 'berkas';
    return { nama: nama, mime: mime, data: data, ukuran: ukuran };
  }

  /* ---------- Aksi ---------- */
  var AKSI = {
    ping: function () { return { ok: true }; },

    masuk: function (S, req) {
      var login = normalLogin(req.login);
      var pin = teks(req.pin, 20);
      if (!login || !pin) throw galat('Isi ID pengguna dan PIN.');
      var kunciGagal = 'gagal_' + login;
      var gagal = Number(S.cacheAmbil(kunciGagal) || 0);
      if (gagal >= MAKS_PERCOBAAN) throw galat('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 'KUNCI');
      var u = S.penggunaByLogin(login);
      if (!u || u.aktif === false || u.pinHash !== hashPin(u.salt, pin)) {
        S.cacheSimpan(kunciGagal, String(gagal + 1), 900);
        throw galat('ID pengguna atau PIN salah.', 'LOGIN');
      }
      S.cacheHapus(kunciGagal);
      var token = acak(32);
      S.sesiSimpan(token, u.id);
      return { token: token, pengguna: publikPengguna(u), hak: hakPengguna(u) };
    },

    keluar: function (S, req) { if (req.token) S.sesiHapus(String(req.token)); return { ok: true }; },

    saya: function (S, req) {
      var u = penggunaDariToken(S, req.token, true);
      return { pengguna: publikPengguna(u), hak: hakPengguna(u) };
    },

    gantiPin: function (S, req) {
      var u = penggunaDariToken(S, req.token, true);
      if (u.pinHash !== hashPin(u.salt, teks(req.pinLama, 20))) throw galat('PIN lama salah.');
      var baru = teks(req.pinBaru, 20);
      if (!/^\d{6,12}$/.test(baru)) throw galat('PIN baru harus 6 sampai 12 angka.');
      if (/^(\d)\1+$/.test(baru) || '0123456789012'.indexOf(baru) >= 0 || '9876543210'.indexOf(baru) >= 0 || baru === PIN_AWAL) throw galat('PIN terlalu mudah ditebak atau sama dengan PIN awal. Pilih angka lain.');
      u.salt = acak(16);
      u.pinHash = hashPin(u.salt, baru);
      u.wajibGantiPin = false;
      S.penggunaSimpan(u);
      return { ok: true };
    },

    muat: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var docs = S.dokumenSemua().map(function (d) { return lengkapiDokumen(u, d); });
      return { pengguna: publikPengguna(u), hak: hakPengguna(u), dokumen: docs, butir: S.butirSemua(), waktu: S.sekarang() };
    },

    unggah: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var prodi = teks(req.prodi, 5);
      if (!PRODI[prodi]) throw galat('Unit dokumen tidak dikenal.');
      if (!bolehUnggah(u, prodi)) throw galat('Anda tidak terdaftar pada program studi ini.');
      var kriteria = Number(req.kriteria);
      if (!(kriteria >= 1 && kriteria <= 8)) throw galat('Pilih kriteria 1 sampai 8.');
      var butir = req.butir === '' || req.butir == null ? -1 : Number(req.butir);
      if (isNaN(butir) || butir < 0) butir = -1;
      if (butir >= 0 && !butirAktif(S, prodi, kriteria, butir)) throw galat('Butir dokumen pendukung ini sudah dihapus. Muat ulang halaman lalu pilih butir lain.');
      var nama = teks(req.nama, 200);
      if (nama.length < 3) throw galat('Nama dokumen wajib diisi.');
      var b = cekBerkas(req.berkas, S.maksByte);
      var id = 'DOK-' + S.sekarang().slice(0, 10).replace(/-/g, '') + '-' + acak(5).toUpperCase();
      var fileId = S.berkasSimpan(prodi, kriteria, id + '_v1_' + b.nama, b.mime, b.data);
      var d = {
        id: id, prodi: prodi, kriteria: kriteria, butir: butir, nama: nama,
        keterangan: teksPanjang(req.keterangan, 1000),
        berkasNama: b.nama, berkasMime: b.mime, berkasUkuran: b.ukuran, fileId: fileId, versi: 1,
        status: 'menunggu', pengunggahId: u.id, pengunggahNama: u.nama, pengunggahPeran: u.peran,
        diunggah: S.sekarang(), diperbarui: S.sekarang(),
        verifikatorNama: '', diverifikasi: '', catatan: ''
      };
      S.dokumenSimpan(d);
      S.riwayatTambah({ idDokumen: id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: 'Diunggah (versi 1)', catatan: '', fileId: fileId, versi: 1 });
      return { dokumen: lengkapiDokumen(u, d) };
    },

    unggahUlang: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      if (!bolehUbah(u, d)) throw galat('Hanya pengunggah dokumen atau Pj. Gugus Mutu yang dapat mengunggah ulang.');
      var b = cekBerkas(req.berkas, S.maksByte);
      var versi = Number(d.versi || 1) + 1;
      var fileId = S.berkasSimpan(d.prodi, d.kriteria, d.id + '_v' + versi + '_' + b.nama, b.mime, b.data);
      d.berkasNama = b.nama; d.berkasMime = b.mime; d.berkasUkuran = b.ukuran; d.fileId = fileId; d.versi = versi;
      if (req.nama && teks(req.nama, 200).length >= 3) d.nama = teks(req.nama, 200);
      if (req.keterangan != null) d.keterangan = teksPanjang(req.keterangan, 1000);
      d.status = 'menunggu'; d.diperbarui = S.sekarang();
      S.dokumenSimpan(d);
      S.riwayatTambah({ idDokumen: d.id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: 'Diunggah ulang (versi ' + versi + ')', catatan: teksPanjang(req.tanggapan, 1000), fileId: fileId, versi: versi });
      return { dokumen: lengkapiDokumen(u, d) };
    },

    verifikasi: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      if (unggahanSendiri(u, d)) throw galat('Dokumen unggahan sendiri (termasuk dari akun dosen Anda) diverifikasi oleh verifikator lain.');
      if (!bolehVerifikasi(u, d)) throw galat('Anda tidak berwenang memverifikasi dokumen ini, atau dokumen sudah diproses.');
      var keputusan = req.keputusan === 'setuju' ? 'setuju' : (req.keputusan === 'perbaikan' ? 'perbaikan' : '');
      if (!keputusan) throw galat('Pilih keputusan verifikasi.');
      var catatan = teksPanjang(req.catatan, 2000);
      if (keputusan === 'perbaikan' && catatan.length < 5) throw galat('Tuliskan catatan perbaikan untuk pengunggah.');
      d.status = keputusan === 'setuju' ? 'terverifikasi' : 'perbaikan';
      d.catatan = catatan;
      d.verifikatorNama = u.nama + ' (' + PERAN[u.peran] + ')';
      d.diverifikasi = S.sekarang(); d.diperbarui = S.sekarang();
      S.dokumenSimpan(d);
      S.riwayatTambah({ idDokumen: d.id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: keputusan === 'setuju' ? 'Diverifikasi: sesuai' : 'Dikembalikan untuk perbaikan', catatan: catatan, fileId: '', versi: d.versi });
      return { dokumen: lengkapiDokumen(u, d) };
    },

    catatanPimpinan: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      if (!bolehCatatPimpinan(u, d)) throw galat('Catatan pimpinan hanya dapat diberikan oleh Ketua atau Sekretaris Jurusan pada dokumen unggahan orang lain.');
      var catatan = teksPanjang(req.catatan, 2000);
      if (catatan.length < 5) throw galat('Tuliskan catatan perbaikan untuk pengunggah.');
      d.status = 'perbaikan';
      d.catatan = catatan;
      d.verifikatorNama = u.nama + ' (' + PERAN[u.peran] + ')';
      d.diverifikasi = S.sekarang(); d.diperbarui = S.sekarang();
      S.dokumenSimpan(d);
      S.riwayatTambah({ idDokumen: d.id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: 'Catatan perbaikan dari pimpinan', catatan: catatan, fileId: '', versi: d.versi });
      return { dokumen: lengkapiDokumen(u, d) };
    },

    batalVerifikasi: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      if (u.peran !== 'pjgm') throw galat('Hanya Pj. Gugus Mutu Jurusan yang dapat membuka kembali verifikasi.');
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      d.status = 'menunggu'; d.diperbarui = S.sekarang();
      S.dokumenSimpan(d);
      S.riwayatTambah({ idDokumen: d.id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: 'Verifikasi dibuka kembali', catatan: teksPanjang(req.catatan, 1000), fileId: '', versi: d.versi });
      return { dokumen: lengkapiDokumen(u, d) };
    },

    hapus: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      if (!bolehHapus(u, d)) throw galat('Dokumen ini tidak dapat Anda hapus.');
      S.dokumenHapus(d.id);
      S.riwayatTambah({ idDokumen: d.id, waktu: S.sekarang(), oleh: u.nama, peran: u.peran, aksi: 'Dihapus', catatan: d.nama, fileId: '', versi: d.versi });
      return { ok: true };
    },

    berkas: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var d = S.dokumenById(teks(req.id, 40));
      if (!d) throw galat('Dokumen tidak ditemukan.');
      var fileId = d.fileId, nama = d.berkasNama, mime = d.berkasMime;
      if (req.versi && Number(req.versi) !== Number(d.versi)) {
        var lama = S.riwayatDokumen(d.id).filter(function (r) { return r.fileId && Number(r.versi) === Number(req.versi); })[0];
        if (!lama) throw galat('Versi berkas tidak ditemukan.');
        fileId = lama.fileId;
      }
      var f = S.berkasAmbil(fileId);
      return { nama: f.nama || nama, mime: f.mime || mime, data: f.data };
    },

    riwayat: function (S, req) {
      penggunaDariToken(S, req.token);
      var r = S.riwayatDokumen(teks(req.id, 40)).map(function (x) {
        return { waktu: x.waktu, oleh: x.oleh, peran: x.peran, aksi: x.aksi, catatan: x.catatan, versi: x.versi, adaBerkas: !!x.fileId };
      });
      return { riwayat: r };
    },

    daftarPengguna: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      if (u.peran !== 'pjgm') throw galat('Menu ini khusus Pj. Gugus Mutu Jurusan.');
      return { pengguna: S.penggunaSemua().map(publikPengguna) };
    },

    simpanPengguna: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      if (u.peran !== 'pjgm') throw galat('Menu ini khusus Pj. Gugus Mutu Jurusan.');
      var p = req.data || {};
      var peran = PERAN[p.peran] ? p.peran : '';
      if (!peran) throw galat('Pilih peran pengguna.');
      var prodi = p.prodi === 'JUR' || PRODI_PENGGUNA[p.prodi] ? p.prodi : '';
      if (PERAN_JURUSAN.indexOf(peran) >= 0) prodi = 'JUR';
      if (!prodi) throw galat('Pilih program studi.');
      if (peran === 'kaprodi' && prodi === 'JUR') throw galat('Ketua Program Studi harus terkait satu program studi.');
      var nama = teks(p.nama, 120);
      if (nama.length < 3) throw galat('Nama lengkap wajib diisi.');
      var login = normalLogin(p.login);
      if (login.length < 3) throw galat('ID pengguna wajib diisi (NIDN untuk akun dosen, NIP untuk akun pejabat).');
      var lain = S.penggunaByLogin(login);
      var lama = p.id ? S.penggunaById(String(p.id)) : null;
      if (lain && (!lama || lain.id !== lama.id)) throw galat('ID pengguna sudah dipakai akun lain.');
      var akunBaru = !lama;
      if (!lama) {
        lama = { id: 'U-' + acak(8).toUpperCase(), salt: acak(16), dibuat: S.sekarang() };
        lama.pinHash = hashPin(lama.salt, PIN_AWAL);
        lama.wajibGantiPin = true;
      }
      if (lama.id === u.id && (p.aktif === false || peran !== 'pjgm')) throw galat('Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.');
      lama.nama = nama; lama.login = login; lama.peran = peran; lama.prodi = prodi; lama.aktif = p.aktif !== false;
      S.penggunaSimpan(lama);
      return { pengguna: publikPengguna(lama), pinAwal: akunBaru ? PIN_AWAL : '' };
    },

    simpanButir: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var x = cekKelolaButir(S, req, u);
      var kodeSah = SUB_KRITERIA[x.kriteria];
      var sub = (Array.isArray(req.sub) ? req.sub : []).map(function (c) { return teks(c, 5); })
        .filter(function (c, i, a) { return kodeSah.indexOf(c) >= 0 && a.indexOf(c) === i; });
      var isi = teks(req.teks, 600);
      var baru = req.indeks === '' || req.indeks == null;
      var r;
      if (baru) {
        if (isi.length < 5) throw galat('Tuliskan uraian butir dokumen pendukung.');
        if (!sub.length) throw galat('Pilih sedikitnya satu sub kriteria.');
        var maks = BUTIR_DASAR[x.kriteria] - 1;
        S.butirSemua().forEach(function (b) { if (b.prodi === x.prodi && b.kriteria === x.kriteria && b.indeks > maks) maks = b.indeks; });
        r = { id: idButir(x.prodi, x.kriteria, maks + 1), prodi: x.prodi, kriteria: x.kriteria, indeks: maks + 1, jenis: 'tambah' };
      } else {
        var indeks = Number(req.indeks);
        if (!butirAktif(S, x.prodi, x.kriteria, indeks)) throw galat('Butir tidak ditemukan atau sudah dihapus.');
        r = cariButir(S, x.prodi, x.kriteria, indeks) ||
          { id: idButir(x.prodi, x.kriteria, indeks), prodi: x.prodi, kriteria: x.kriteria, indeks: indeks, jenis: 'ubah' };
        if (req.kembalikan && r.jenis === 'ubah') { isi = ''; sub = []; }
        else {
          if (isi.length < 5) throw galat('Tuliskan uraian butir dokumen pendukung.');
          if (!sub.length) throw galat('Pilih sedikitnya satu sub kriteria.');
        }
      }
      r.teks = isi; r.sub = sub.join(','); r.aktif = true; r.oleh = u.nama; r.waktu = S.sekarang();
      S.butirSimpan(r);
      return { butir: r };
    },

    hapusButir: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var x = cekKelolaButir(S, req, u);
      var indeks = Number(req.indeks);
      if (!butirAktif(S, x.prodi, x.kriteria, indeks)) throw galat('Butir tidak ditemukan atau sudah dihapus.');
      var n = S.dokumenSemua().filter(function (d) { return d.prodi === x.prodi && Number(d.kriteria) === x.kriteria && Number(d.butir) === indeks; }).length;
      if (n) throw galat('Butir ini masih memiliki ' + n + ' dokumen. Hapus dokumennya lebih dulu, atau unggah ulang ke butir lain.');
      var r = cariButir(S, x.prodi, x.kriteria, indeks) ||
        { id: idButir(x.prodi, x.kriteria, indeks), prodi: x.prodi, kriteria: x.kriteria, indeks: indeks, jenis: 'ubah', teks: '', sub: '' };
      r.aktif = false; r.oleh = u.nama; r.waktu = S.sekarang();
      S.butirSimpan(r);
      return { butir: r };
    },

    pulihkanButir: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      var x = cekKelolaButir(S, req, u);
      var r = cariButir(S, x.prodi, x.kriteria, Number(req.indeks));
      if (!r || r.aktif !== false) throw galat('Butir tidak ditemukan di daftar butir yang dihapus.');
      r.aktif = true; r.oleh = u.nama; r.waktu = S.sekarang();
      S.butirSimpan(r);
      return { butir: r };
    },

    resetPin: function (S, req) {
      var u = penggunaDariToken(S, req.token);
      if (u.peran !== 'pjgm') throw galat('Menu ini khusus Pj. Gugus Mutu Jurusan.');
      var p = S.penggunaById(teks(req.id, 40));
      if (!p) throw galat('Pengguna tidak ditemukan.');
      p.salt = acak(16); p.pinHash = hashPin(p.salt, PIN_AWAL); p.wajibGantiPin = true;
      S.penggunaSimpan(p);
      return { pin: PIN_AWAL };
    }
  };

  var AKSI_BACA = ['ping', 'saya', 'muat', 'berkas', 'riwayat', 'daftarPengguna'];

  function jalankan(S, req) {
    var f = AKSI[req && req.action];
    if (!f) throw galat('Aksi tidak dikenal.');
    return f(S, req || {});
  }

  return {
    PRODI: PRODI, PRODI_PENGGUNA: PRODI_PENGGUNA, unitDari: unitDari, PERAN: PERAN, PERAN_JURUSAN: PERAN_JURUSAN, PIN_AWAL: PIN_AWAL, STATUS: STATUS, JENIS_BERKAS: JENIS_BERKAS, AKSI_BACA: AKSI_BACA, SUB_KRITERIA: SUB_KRITERIA, BUTIR_DASAR: BUTIR_DASAR,
    jalankan: jalankan, hashPin: hashPin, acak: acak, buatPin: buatPin, normalLogin: normalLogin, sha256: sha256
  };
})();
