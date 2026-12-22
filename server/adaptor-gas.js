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
