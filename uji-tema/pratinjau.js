/**
 * MODE PRATINJAU
 * Meniru server Apps Script di dalam browser, memakai aturan yang sama (shared/inti.js).
 * Data contoh tersimpan di browser ini saja dan bisa dikembalikan ke awal.
 * Berkas ini tidak dipakai lagi setelah API_URL diisi.
 */
var PRATINJAU = (function () {
  var KUNCI = 'dak-pratinjau-v3';
  var PIN_CONTOH = INTI.PIN_AWAL;
  var db = null;          // { pengguna, dokumen, riwayat, berkas }
  var cache = {};
  var sesi = {};

  function sekarang(geserMenit) {
    var d = new Date(Date.now() + (geserMenit || 0) * 60000);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function pdfContoh(judul, baris2) {
    function esc(s) { return String(s).replace(/[()\\]/g, ' ').replace(/[^\x20-\x7e]/g, ' '); }
    var isi = 'BT /F1 18 Tf 60 760 Td (' + esc(judul).slice(0, 60) + ') Tj ET\n' +
      'BT /F1 12 Tf 60 730 Td (' + esc(baris2).slice(0, 90) + ') Tj ET\n' +
      'BT /F1 11 Tf 60 700 Td (Berkas contoh untuk mode pratinjau aplikasi.) Tj ET';
    var obj = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
      '<< /Length ' + isi.length + ' >>\nstream\n' + isi + '\nendstream',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    ];
    var s = '%PDF-1.4\n', off = [];
    obj.forEach(function (o, i) { off.push(s.length); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var x = s.length;
    s += 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n';
    off.forEach(function (o) { s += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    s += 'trailer\n<< /Size ' + (obj.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF';
    return btoa(s);
  }

  function benih() {
    var u = [
      ['U-KAJUR', 'Ketua Jurusan (contoh)', 'kajur', 'kajur', 'JUR'],
      ['U-SEKJUR', 'Sekretaris Jurusan (contoh)', 'sekjur', 'sekjur', 'JUR'],
      ['U-PJGM', 'Pj. Gugus Mutu Jurusan (contoh)', 'gugusmutu', 'pjgm', 'JUR'],
      ['U-KD3', 'Kaprodi D3 Kebidanan (contoh)', 'kaprodid3', 'kaprodi', 'D3'],
      ['U-KSTR', 'Kaprodi Sarjana Terapan Kebidanan (contoh)', 'kaprodistr', 'kaprodi', 'STR'],
      ['U-KPRO', 'Kaprodi Pendidikan Profesi Bidan (contoh)', 'kaprodipro', 'kaprodi', 'PRO'],
      ['U-DSN', 'Dosen D3 Kebidanan (contoh)', 'dosen', 'dosen', 'D3'],
      ['U-TDK', 'Tendik Jurusan (contoh)', 'tendik', 'tendik', 'JUR']
    ].map(function (r) {
      var salt = INTI.acak(16);
      return { id: r[0], nama: r[1], login: r[2], peran: r[3], prodi: r[4], aktif: true, salt: salt, pinHash: INTI.hashPin(salt, PIN_CONTOH), wajibGantiPin: false, dibuat: sekarang(-9000) };
    });
    var cari = function (id) { return u.filter(function (x) { return x.id === id; })[0]; };
    // [prodi, kriteria, butir, nama, pengunggah, status, catatan, geser menit, verifikator]
    var contoh = [
      ['D3', 1, 0, 'Notulen Rapat Perumusan Visi, Misi, dan Unggulan Prodi 2025', 'U-TDK', 'terverifikasi', '', -8000, 'U-KD3'],
      ['D3', 1, 3, 'Renstra Jurusan Kebidanan 2025-2029 dan Renop 2026', 'U-PJGM', 'terverifikasi', '', -7600, 'U-KD3'],
      ['D3', 1, 2, 'Tangkapan Layar Publikasi Visi Misi di Laman dan Media Sosial', 'U-TDK', 'menunggu', '', -300, ''],
      ['D3', 2, 1, 'Buku Kurikulum D3 Kebidanan 2025', 'U-KD3', 'terverifikasi', '', -7000, 'U-PJGM'],
      ['D3', 2, 1, 'Kumpulan RPS Semester Ganjil 2026/2027', 'U-DSN', 'perbaikan', 'RPS mata kuliah Asuhan Kebidanan Persalinan belum memuat Sub-CPMK dan bobot penilaian. Lengkapi lalu unggah ulang dalam satu berkas PDF.', -2000, 'U-KD3'],
      ['D3', 2, 7, 'Laporan Tracer Study Lulusan 2025', 'U-TDK', 'menunggu', '', -120, ''],
      ['D3', 3, 0, 'SOP Penilaian Pembelajaran', 'U-DSN', 'menunggu', '', -60, ''],
      ['D3', 7, 2, 'Laporan Audit Mutu Internal 2025', 'U-PJGM', 'terverifikasi', '', -5000, 'U-KD3'],
      ['STP', 1, 3, 'Renstra Jurusan Kebidanan 2025-2029 dan Renop 2026', 'U-PJGM', 'terverifikasi', '', -7500, 'U-KSTR'],
      ['STP', 2, 1, 'Buku Kurikulum Sarjana Terapan Kebidanan 2025', 'U-KSTR', 'menunggu', '', -400, ''],
      ['STP', 4, 5, 'Laporan Survei Kepuasan Mahasiswa terhadap Proses Pendidikan 2025', 'U-TDK', 'perbaikan', 'Lampirkan instrumen survei dan jumlah responden per angkatan.', -1500, 'U-KSTR'],
      ['STP', 8, 0, 'SK Struktur Organisasi Jurusan dan Uraian Tugas', 'U-TDK', 'terverifikasi', '', -4000, 'U-PJGM'],
      ['STP', 2, 3, 'Daftar Wahana Praktik Klinik Profesi Bidan 2026', 'U-KPRO', 'terverifikasi', '', -4200, 'U-PJGM'],
      ['STP', 6, 4, 'Daftar Manekin Laboratorium Keterampilan Klinik', 'U-TDK', 'menunggu', '', -90, '']
    ];
    var dok = [], riw = [], berkas = {};
    contoh.forEach(function (c, i) {
      var p = cari(c[4]);
      var id = 'DOK-CONTOH-' + (i + 1);
      var fid = 'F-' + id;
      var nb = c[3].replace(/[^\w ]+/g, '').replace(/\s+/g, '_').slice(0, 60) + '.pdf';
      berkas[fid] = { nama: nb, mime: 'application/pdf', data: pdfContoh(c[3], INTI.PRODI[c[0]] + ', Kriteria ' + c[1]) };
      var d = {
        id: id, prodi: c[0], kriteria: c[1], butir: c[2], nama: c[3], keterangan: '',
        berkasNama: nb, berkasMime: 'application/pdf', berkasUkuran: Math.round(atob(berkas[fid].data).length), fileId: fid, versi: 1,
        status: c[5], pengunggahId: p.id, pengunggahNama: p.nama, pengunggahPeran: p.peran,
        diunggah: sekarang(c[7]), diperbarui: sekarang(c[7] + 30), verifikatorNama: '', diverifikasi: '', catatan: c[6]
      };
      riw.push({ idDokumen: id, waktu: d.diunggah, oleh: p.nama, peran: p.peran, aksi: 'Diunggah (versi 1)', catatan: '', fileId: fid, versi: 1 });
      if (c[8]) {
        var v = cari(c[8]);
        d.verifikatorNama = v.nama + ' (' + INTI.PERAN[v.peran] + ')';
        d.diverifikasi = sekarang(c[7] + 30);
        riw.push({ idDokumen: id, waktu: d.diverifikasi, oleh: v.nama, peran: v.peran, aksi: c[5] === 'terverifikasi' ? 'Diverifikasi: sesuai' : 'Dikembalikan untuk perbaikan', catatan: c[6], fileId: '', versi: 1 });
      }
      dok.push(d);
    });
    return { pengguna: u, dokumen: dok, riwayat: riw, berkas: berkas };
  }

  function simpan() {
    try { localStorage.setItem(KUNCI, JSON.stringify(db)); } catch (e) { /* penyimpanan browser penuh atau dimatikan: tetap jalan di memori */ }
  }
  function muat() {
    if (db) return;
    try { db = JSON.parse(localStorage.getItem(KUNCI) || 'null'); } catch (e) { db = null; }
    if (!db || !db.pengguna) { db = benih(); simpan(); }
  }
  function salin(o) { return JSON.parse(JSON.stringify(o)); }

  var S = {
    maksByte: 5 * 1048576,
    sekarang: function () { return sekarang(0); },
    cacheAmbil: function (k) { return cache[k]; },
    cacheSimpan: function (k, v) { cache[k] = v; },
    cacheHapus: function (k) { delete cache[k]; },
    sesiAmbil: function (t) { return sesi[t]; },
    sesiSimpan: function (t, id) { sesi[t] = id; try { sessionStorage.setItem('dak-sesi-' + t, id); } catch (e) { } },
    sesiHapus: function (t) { delete sesi[t]; try { sessionStorage.removeItem('dak-sesi-' + t); } catch (e) { } },
    penggunaSemua: function () { return salin(db.pengguna); },
    penggunaById: function (id) { var x = db.pengguna.filter(function (u) { return u.id === id; })[0]; return x ? salin(x) : null; },
    penggunaByLogin: function (l) { var x = db.pengguna.filter(function (u) { return u.login === l; })[0]; return x ? salin(x) : null; },
    penggunaSimpan: function (u) {
      var i = db.pengguna.map(function (x) { return x.id; }).indexOf(u.id);
      if (i >= 0) db.pengguna[i] = salin(u); else db.pengguna.push(salin(u));
      simpan();
    },
    dokumenSemua: function () { return salin(db.dokumen); },
    dokumenById: function (id) { var x = db.dokumen.filter(function (d) { return d.id === id; })[0]; return x ? salin(x) : null; },
    dokumenSimpan: function (d) {
      var i = db.dokumen.map(function (x) { return x.id; }).indexOf(d.id);
      if (i >= 0) db.dokumen[i] = salin(d); else db.dokumen.push(salin(d));
      simpan();
    },
    dokumenHapus: function (id) { db.dokumen = db.dokumen.filter(function (d) { return d.id !== id; }); simpan(); },
    butirSemua: function () { return salin(db.butir || []); },
    butirSimpan: function (b) {
      db.butir = db.butir || [];
      var i = db.butir.map(function (x) { return x.id; }).indexOf(b.id);
      if (i >= 0) db.butir[i] = salin(b); else db.butir.push(salin(b));
      simpan();
    },
    riwayatTambah: function (r) { db.riwayat.push(salin(r)); simpan(); },
    riwayatDokumen: function (id) { return salin(db.riwayat.filter(function (r) { return r.idDokumen === id; })); },
    berkasSimpan: function (prodi, kriteria, nama, mime, data) {
      var fid = 'F-' + INTI.acak(10);
      db.berkas[fid] = { nama: nama.replace(/^DOK-[^_]+_v\d+_/, ''), mime: mime, data: data };
      simpan();
      return fid;
    },
    berkasAmbil: function (fid) {
      var f = db.berkas[fid];
      if (!f) throw new Error('Berkas contoh tidak tersedia lagi.');
      return f;
    }
  };

  // Sesi bertahan saat halaman dimuat ulang (hanya di tab ini).
  function pulihkanSesi(token) {
    try { var id = sessionStorage.getItem('dak-sesi-' + token); if (id) sesi[token] = id; } catch (e) { }
  }

  return {
    PIN_CONTOH: PIN_CONTOH,
    akunContoh: function () {
      muat();
      return db.pengguna.map(function (u) { return { login: u.login, nama: u.nama, peran: u.peran, prodi: u.prodi }; });
    },
    panggil: function (req) {
      muat();
      if (req.token) pulihkanSesi(req.token);
      return new Promise(function (ok) {
        setTimeout(function () {
          try { var h = INTI.jalankan(S, req); h.ok = true; ok(h); }
          catch (e) { ok({ ok: false, error: e.message, code: e.code }); }
        }, 180);
      });
    },
    setelUlang: function () {
      db = benih(); simpan(); sesi = {};
      try { sessionStorage.clear(); } catch (e) { }
    }
  };
})();
