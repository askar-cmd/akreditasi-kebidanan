/* Dashboard Terintegrasi Mutu dan Akreditasi Jurusan Kebidanan: tampilan dan interaksi. */
{
  const C = window.CONFIG, D = window.DATA_AKREDITASI;
  const PRODI = INTI.PRODI, PRODI_U = INTI.PRODI_PENGGUNA, PERAN = INTI.PERAN, STATUS = INTI.STATUS;
  const KODE_PRODI = Object.keys(PRODI);
  const PRATINJAU_AKTIF = !C.API_URL;
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const app = document.getElementById('app');
  const dlg = document.getElementById('dlg');

  const st = {
    token: simpanan('dak-token', null, sessionStorage),
    pengguna: null, hak: null, dokumen: [], butir: [],
    prodi: simpanan('dak-unit', 'D3'), kriteria: Number(simpanan('dak-kriteria', 1)) || 1, cari: '', sub: ''
  };

  /* ---------- Pembantu ---------- */
  function simpanan(k, awal, tempat) {
    try { const v = (tempat || localStorage).getItem(k); return v == null ? awal : v; } catch (e) { return awal; }
  }
  function simpankan(k, v, tempat) {
    try { if (v == null) (tempat || localStorage).removeItem(k); else (tempat || localStorage).setItem(k, v); } catch (e) { }
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function tgl(s, jam = true) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return esc(s);
    return `${+m[3]} ${BULAN[+m[2] - 1]} ${m[1]}` + (jam && m[4] ? `, ${m[4]}.${m[5]}` : '');
  }
  function ukuran(b) {
    b = Number(b) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }
  const jenis = m => INTI.JENIS_BERKAS[m] || 'Berkas';
  const instrumen = p => D.instrumen[C.INSTRUMEN_PRODI[p]];
  /* Daftar butir yang berlaku: butir instrumen (bisa diubah atau dihapus) ditambah butir tambahan. */
  function daftarButir(p, k) {
    k = Number(k);
    const dasar = instrumen(p).butir[String(k)] || [], subDasar = (D.subButir || {})[String(k)] || [];
    const rek = {};
    st.butir.filter(b => b.prodi === p && Number(b.kriteria) === k).forEach(b => { rek[Number(b.indeks)] = b; });
    const daftar = [];
    dasar.forEach((t, ix) => {
      const r = rek[ix];
      if (r && r.aktif === false) return;
      daftar.push({ ix, teks: r && r.teks ? r.teks : t, asli: t, sub: r && r.sub ? String(r.sub).split(',') : (subDasar[ix] || []),
        tambahan: false, diubah: !!(r && (r.teks || r.sub)) });
    });
    Object.keys(rek).map(Number).sort((a, b) => a - b).forEach(ix => {
      const r = rek[ix];
      if (r.jenis === 'tambah' && r.aktif !== false) daftar.push({ ix, teks: r.teks, asli: '', sub: r.sub ? String(r.sub).split(',') : [], tambahan: true, diubah: false });
    });
    daftar.forEach((b, i) => { b.no = i + 1; });
    return daftar;
  }
  function butirTerhapus(p, k) {
    const dasar = instrumen(p).butir[String(k)] || [];
    return st.butir.filter(b => b.prodi === p && Number(b.kriteria) === Number(k) && b.aktif === false)
      .map(b => ({ ix: Number(b.indeks), teks: b.teks || dasar[Number(b.indeks)] || '', tambahan: b.jenis === 'tambah' }))
      .sort((a, b) => a.ix - b.ix);
  }
  const cariButirIx = (p, k, ix) => daftarButir(p, k).find(b => b.ix === Number(ix));
  const lokasiButir = d => { if (!(d.butir >= 0)) return ', dokumen lain'; const b = cariButirIx(d.prodi, d.kriteria, d.butir); return b ? ', butir ' + b.no : ', dokumen lain'; };
  const namaSub = (k, kode) => ((kriteria(k) || { sub: [] }).sub.find(x => x.split(' ')[0] === kode) || kode);
  const bolehKelolaButir = p => !!(st.hak && (st.hak.kelolaButir || []).includes(p));
  const kriteria = k => D.kriteria.find(x => x.no === Number(k));
  function toast(pesan, galat) {
    const t = document.getElementById('toast');
    t.textContent = pesan; t.className = 'toast' + (galat ? ' galat' : ''); t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, galat ? 6000 : 3500);
  }

  async function api(action, data) {
    const req = Object.assign({ action, token: st.token }, data || {});
    let h;
    try {
      if (PRATINJAU_AKTIF) h = await PRATINJAU.panggil(req);
      else {
        const r = await fetch(C.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) });
        h = await r.json();
      }
    } catch (e) {
      h = { ok: false, error: 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.' };
    }
    if (!h.ok && h.code === 'SESI' && action !== 'masuk') { keluarLokal(); toast(h.error, true); throw new Error(h.error); }
    if (!h.ok && h.code === 'GANTI_PIN') { dialogGantiPin(true); throw new Error(h.error); }
    if (!h.ok) throw new Error(h.error || 'Terjadi kesalahan.');
    return h;
  }

  /* ---------- Hitungan kelengkapan ---------- */
  function hitungProdi(p) {
    const docs = st.dokumen.filter(d => d.prodi === p);
    let total = 0, terpenuhi = 0, terisi = 0;
    const perK = D.kriteria.map(k => {
      const daftar = daftarButir(p, k.no);
      let t = 0, i = 0;
      daftar.forEach(b => {
        const ds = docs.filter(d => d.kriteria === k.no && d.butir === b.ix);
        if (ds.some(d => d.status === 'terverifikasi')) t++;
        if (ds.length) i++;
      });
      total += daftar.length; terpenuhi += t; terisi += i;
      return { no: k.no, jumlah: daftar.length, terpenuhi: t, terisi: i };
    });
    const hit = s => docs.filter(d => d.status === s).length;
    return { total, terpenuhi, terisi, persen: total ? Math.round(terpenuhi * 100 / total) : 0, perK,
      terverifikasi: hit('terverifikasi'), menunggu: hit('menunggu'), perbaikan: hit('perbaikan'), dokumen: docs.length };
  }
  function statusButir(ds) {
    if (!ds.length) return 'kosong';
    if (ds.some(d => d.status === 'terverifikasi')) return 'terverifikasi';
    if (ds.some(d => d.status === 'perbaikan')) return 'perbaikan';
    return 'menunggu';
  }
  const labelButir = { kosong: 'Belum ada dokumen', menunggu: 'Menunggu verifikasi', perbaikan: 'Perlu perbaikan', terverifikasi: 'Terpenuhi' };
  const antreVerifikasi = () => st.dokumen.filter(d => d.bolehVerifikasi);
  const dokumenSaya = () => st.dokumen.filter(d => d.pengunggahId === st.pengguna.id);

  /* ---------- Halaman masuk ---------- */
  function halamanMasuk(pesan) {
    const contoh = PRATINJAU_AKTIF ? PRATINJAU.akunContoh() : [];
    app.innerHTML = `
    <div class="masuk">
      <section class="masuk-kiri">
        <div class="logo"><img src="assets/logo-poltekkes.png" alt="Kemenkes Poltekkes Makassar"></div>
        <div>
          <h1>Dashboard Terintegrasi Mutu dan Akreditasi</h1>
          <p>${esc(C.NAMA_JURUSAN)}. Dokumen akreditasi D3 Kebidanan serta Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan disusun per Kriteria 1 sampai 8 instrumen LAM-PTKes.</p>
        </div>
        <div class="alur">
          <div><b>1. Unggah</b>Dosen, tendik, Kaprodi, dan Pj. Gugus Mutu mengunggah dokumen sesuai kriteria.</div>
          <div><b>2. Verifikasi</b>Kaprodi dan Pj. Gugus Mutu memeriksa; Ketua dan Sekretaris Jurusan dapat memberi catatan.</div>
          <div><b>3. Perbaiki</b>Dokumen yang dikembalikan diperbaiki lalu diunggah ulang.</div>
        </div>
      </section>
      <section class="masuk-kanan">
        <form class="kartu-masuk" id="f-masuk" autocomplete="on">
          <h2>Masuk</h2>
          <p class="sub">Gunakan ID pengguna dan PIN dari Pj. Gugus Mutu Jurusan.</p>
          ${pesan ? `<div class="galat">${esc(pesan)}</div>` : ''}
          <label class="f">ID pengguna <small>(NIDN untuk akun dosen, NIP untuk akun pejabat)</small><input id="m-login" name="username" autocomplete="username" required></label>
          <label class="f">PIN<input id="m-pin" name="password" type="password" inputmode="numeric" autocomplete="current-password" required></label>
          <button class="btn utama" style="width:100%" id="m-tombol">Masuk</button>
          ${PRATINJAU_AKTIF ? `<div class="contoh-akun"><p>Mode pratinjau. Pilih akun contoh (PIN ${PRATINJAU.PIN_CONTOH}) untuk mencoba tiap peran:</p>
            <div>${contoh.map(a => `<button type="button" class="btn kecil" data-login="${esc(a.login)}">${esc(PERAN[a.peran])}${a.peran === 'kaprodi' ? ' ' + esc(a.prodi === 'D3' ? 'D3' : a.prodi === 'STR' ? 'STr' : 'Profesi') : ''}</button>`).join('')}</div></div>` : ''}
        </form>
      </section>
    </div>`;
    const f = document.getElementById('f-masuk');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const b = document.getElementById('m-tombol');
      b.disabled = true; b.textContent = 'Memeriksa...';
      try {
        const h = await api('masuk', { login: document.getElementById('m-login').value, pin: document.getElementById('m-pin').value });
        st.token = h.token; simpankan('dak-token', h.token, sessionStorage);
        st.pengguna = h.pengguna; st.hak = h.hak;
        if (h.pengguna.wajibGantiPin) return dialogGantiPin(true);
        await masukAplikasi();
      } catch (err) { halamanMasuk(err.message); }
    });
    f.querySelectorAll('[data-login]').forEach(b => b.addEventListener('click', () => {
      document.getElementById('m-login').value = b.dataset.login;
      document.getElementById('m-pin').value = PRATINJAU.PIN_CONTOH;
      f.requestSubmit();
    }));
  }

  async function masukAplikasi() {
    await muatData();
    if (!location.hash) location.hash = 'beranda'; else render();
  }
  async function muatData() {
    const h = await api('muat');
    st.pengguna = h.pengguna; st.hak = h.hak; st.dokumen = h.dokumen; st.butir = h.butir || [];
    if (!st.hak.cakupan.includes(st.prodi)) st.prodi = st.hak.cakupan[0];
  }
  function keluarLokal() {
    st.token = null; st.pengguna = null; st.dokumen = []; st.butir = [];
    simpankan('dak-token', null, sessionStorage);
    halamanMasuk();
  }

  /* ---------- Kerangka ---------- */
  const MENU = () => [
    ['beranda', 'Beranda', 0],
    ['dokumen', 'Dokumen Prodi', 0],
    st.hak.verifikator ? ['verifikasi', 'Verifikasi', antreVerifikasi().length] : null,
    ['dokumen-saya', 'Dokumen Saya', dokumenSaya().filter(d => d.status === 'perbaikan').length],
    st.hak.admin ? ['pengguna', 'Pengguna', 0] : null,
    ['panduan', 'Panduan', 0]
  ].filter(Boolean);

  function kerangka(isi, aktif) {
    const u = st.pengguna;
    const ket = INTI.PERAN_JURUSAN.includes(u.peran) ? 'Seluruh prodi' : (u.prodi === 'JUR' ? 'Lintas prodi' : PRODI_U[u.prodi]);
    app.innerHTML = `
      ${PRATINJAU_AKTIF ? `<div class="pita-pratinjau"><div class="wrap"><span><b>Mode pratinjau.</b> Data contoh, tersimpan di browser ini saja. Server Google Drive belum dipasang.</span><button class="btn kecil" id="b-reset">Kembalikan data contoh</button></div></div>` : ''}
      <header class="top"><div class="wrap">
        <img src="assets/logo-poltekkes.png" alt="Kemenkes Poltekkes Makassar">
        <div class="judul-app"><b>${esc(C.NAMA_APLIKASI)}</b><span>${esc(C.NAMA_JURUSAN)}</span></div>
        <div class="akun">
          <div class="nama">${esc(u.nama)}<small>${esc(PERAN[u.peran])} · ${esc(ket)}</small></div>
          <button class="btn kecil" id="b-pin">Ganti PIN</button>
          <button class="btn kecil" id="b-keluar">Keluar</button>
        </div>
      </div></header>
      <nav class="tabs"><div class="wrap">${MENU().map(([id, l, n]) => `<a href="#${id}" ${id === aktif ? 'aria-current="page"' : ''}>${l}${n ? `<span class="lencana">${n}</span>` : ''}</a>`).join('')}</div></nav>
      <main>${isi}</main>
      <footer class="kaki"><div class="wrap">Acuan: ${esc(D.instrumen.D3.nama)} (${esc(D.instrumen.D3.sk)}) dan ${esc(D.instrumen.S1P.nama)} (${esc(D.instrumen.S1P.sk)}).</div></footer>`;
    document.getElementById('b-keluar').onclick = async () => { try { await api('keluar'); } catch (e) { } keluarLokal(); history.replaceState(null, '', location.pathname); };
    document.getElementById('b-pin').onclick = () => dialogGantiPin(false);
    const r = document.getElementById('b-reset');
    if (r) r.onclick = () => dialogKonfirmasi('Kembalikan data contoh?', 'Semua perubahan yang Anda buat di mode pratinjau akan dihapus dan akun contoh dipulihkan.', 'Kembalikan', () => { PRATINJAU.setelUlang(); keluarLokal(); });
  }

  /* ---------- Beranda ---------- */
  function vBeranda() {
    const kartu = KODE_PRODI.map(p => {
      const h = hitungProdi(p);
      return `<article class="kp unit-${p}">
        <h2>${esc(PRODI[p])}</h2>
        <div class="besar">${h.persen}%<small>butir terpenuhi</small></div>
        <div class="bar" role="img" aria-label="${h.persen} persen"><i style="width:${h.persen}%"></i></div>
        <ul><li><b>${h.terpenuhi}</b> dari ${h.total} butir</li><li><b>${h.menunggu}</b> menunggu</li><li><b>${h.perbaikan}</b> perlu perbaikan</li></ul>
        <button class="btn kecil" data-buka="${p}">Buka dokumen</button>
      </article>`;
    }).join('');
    const hs = KODE_PRODI.map(hitungProdi);
    const baris = D.kriteria.map((k, i) => `<tr>
      <td><a class="k" href="#dokumen" data-k="${k.no}"><b>Kriteria ${k.no}</b><br><span style="color:var(--muted);font-size:13.5px">${esc(k.nama)}</span></a></td>
      ${hs.map((h, j) => { const x = h.perK[i]; const pr = x.jumlah ? Math.round(x.terpenuhi * 100 / x.jumlah) : 0;
        return `<td class="unit-${KODE_PRODI[j]}" data-l="${esc(PRODI[KODE_PRODI[j]])}"><div class="mini" title="${x.terpenuhi} dari ${x.jumlah} butir terverifikasi; ${x.terisi} butir sudah ada unggahan"><div class="bar"><i style="width:${pr}%"></i></div><span>${x.terpenuhi}/${x.jumlah}</span></div></td>`; }).join('')}
    </tr>`).join('');
    const tindakan = [];
    if (st.hak.verifikator) {
      const a = antreVerifikasi();
      tindakan.push(a.length ? `<li><div><b>${a.length} dokumen menunggu verifikasi Anda</b><div class="meta">Paling lama: ${esc(a.slice().sort((x, y) => x.diperbarui < y.diperbarui ? -1 : 1)[0].nama)}</div></div><a class="btn kecil utama" href="#verifikasi">Periksa</a></li>` : '<li><div>Tidak ada dokumen yang menunggu verifikasi Anda.</div></li>');
    }
    if (st.hak.pimpinan) {
      const m = st.dokumen.filter(d => d.status === 'menunggu').length, t = st.dokumen.filter(d => d.status === 'terverifikasi').length;
      tindakan.push(`<li><div><b>Tinjauan pimpinan</b><div class="meta">${m} dokumen menunggu verifikasi dan ${t} terverifikasi. Tekan "Beri catatan" pada dokumen untuk meminta perbaikan.</div></div><a class="btn kecil utama" href="#dokumen">Tinjau</a></li>`);
    }
    const pb = dokumenSaya().filter(d => d.status === 'perbaikan');
    tindakan.push(pb.length ? `<li><div><b>${pb.length} dokumen Anda perlu diperbaiki</b><div class="meta">${esc(pb[0].nama)}</div></div><a class="btn kecil utama" href="#dokumen-saya">Perbaiki</a></li>` : '<li><div>Tidak ada dokumen Anda yang dikembalikan untuk perbaikan.</div></li>');
    const terbaru = st.dokumen.slice().sort((a, b) => a.diperbarui < b.diperbarui ? 1 : -1).slice(0, 6).map(d =>
      `<li><div><b>${esc(d.nama)}</b><div class="meta">${esc(PRODI[d.prodi])} · Kriteria ${d.kriteria} · ${tgl(d.diperbarui)}</div></div><span class="pil ${d.status}">${STATUS[d.status]}</span></li>`).join('');
    return `
      <section class="hero"><div class="wrap">
        <h1>Kesiapan dokumen akreditasi</h1>
        <p>Persentase butir dokumen pendukung pada Kriteria 1 sampai 8 yang sudah memiliki sedikitnya satu dokumen terverifikasi.</p>
        <div class="kartu-prodi">${kartu}</div>
      </div></section>
      <section class="bagian"><div class="wrap dua">
        <div class="panel">
          <h2>Kelengkapan per kriteria</h2>
          <p class="sub">Butir terverifikasi dibanding jumlah butir dokumen pendukung (butir instrumen ditambah butir tambahan).</p>
          <div class="scroll"><table class="stack"><thead><tr><th>Kriteria</th>${KODE_PRODI.map(p => `<th class="unit-${p}"><i class="titik"></i>${esc(PRODI[p])}</th>`).join('')}</tr></thead><tbody>${baris}</tbody></table></div>
        </div>
        <div>
          <div class="panel" style="margin-bottom:22px"><h2>Perlu tindakan</h2><ul class="daftar">${tindakan.join('')}</ul></div>
          <div class="panel"><h2>Aktivitas terbaru</h2><ul class="daftar">${terbaru || '<li>Belum ada dokumen.</li>'}</ul></div>
        </div>
      </div></section>`;
  }
  function ikatBeranda() {
    app.querySelectorAll('[data-buka]').forEach(b => b.onclick = () => { st.prodi = b.dataset.buka; simpankan('dak-unit', st.prodi); location.hash = 'dokumen'; });
    app.querySelectorAll('a[data-k]').forEach(a => a.onclick = () => { st.kriteria = Number(a.dataset.k); simpankan('dak-kriteria', st.kriteria); });
  }

  /* ---------- Baris dokumen ---------- */
  function barisDokumen(d, opsi = {}) {
    const k = kriteria(d.kriteria);
    const lokasi = opsi.lokasi ? `<div class="meta">${esc(PRODI[d.prodi])} · Kriteria ${d.kriteria}${lokasiButir(d)}</div>` : '';
    const tombol = [
      `<button class="btn kecil" data-aksi="lihat" data-id="${esc(d.id)}">Lihat</button>`,
      d.bolehVerifikasi ? `<button class="btn kecil utama" data-aksi="verifikasi" data-id="${esc(d.id)}">Verifikasi</button>` : '',
      d.bolehCatatPimpinan ? `<button class="btn kecil" data-aksi="catat" data-id="${esc(d.id)}">Beri catatan</button>` : '',
      d.status === 'perbaikan' && d.pengunggahId === st.pengguna.id ? `<button class="btn kecil utama" data-aksi="ulang" data-id="${esc(d.id)}">Unggah perbaikan</button>` : '',
      d.status === 'menunggu' && d.bolehUbah ? `<button class="btn kecil" data-aksi="ulang" data-id="${esc(d.id)}">Ganti berkas</button>` : '',
      `<button class="btn kecil teks" data-aksi="riwayat" data-id="${esc(d.id)}">Riwayat</button>`,
      st.hak.admin && d.status !== 'menunggu' ? `<button class="btn kecil teks" data-aksi="buka" data-id="${esc(d.id)}">Buka verifikasi</button>` : '',
      d.bolehHapus ? `<button class="btn kecil teks" data-aksi="hapus" data-id="${esc(d.id)}" style="color:var(--fix)">Hapus</button>` : ''
    ].join('');
    let cat = '';
    if (d.status === 'perbaikan' && d.catatan) cat = `<div class="catatan"><b>Catatan perbaikan dari ${esc(d.verifikatorNama)}, ${tgl(d.diverifikasi)}</b>${esc(d.catatan).replace(/\n/g, '<br>')}</div>`;
    else if (d.status === 'terverifikasi') cat = `<div class="catatan ok"><b>Diverifikasi ${esc(d.verifikatorNama)}, ${tgl(d.diverifikasi)}</b>${d.catatan ? esc(d.catatan) : 'Dokumen sesuai.'}</div>`;
    return `<div class="dok"><div class="dok-atas">
      <div>
        <div class="nm">${esc(d.nama)} <span class="pil ${d.status}">${STATUS[d.status]}</span></div>
        ${lokasi}
        <div class="meta"><span class="berkas-ikon">${jenis(d.berkasMime)}</span> ${esc(d.berkasNama)} · ${ukuran(d.berkasUkuran)} · versi ${d.versi} · ${esc(d.pengunggahNama)} (${esc(PERAN[d.pengunggahPeran] || '')}), ${tgl(d.diperbarui)}</div>
        ${d.keterangan ? `<div class="meta">${esc(d.keterangan)}</div>` : ''}
      </div>
      <div class="aksi">${tombol}</div>
      </div>
      ${cat}
    </div>`;
  }
  function ikatAksiDokumen() {
    app.querySelectorAll('[data-aksi]').forEach(b => b.onclick = () => {
      const d = st.dokumen.find(x => x.id === b.dataset.id);
      if (!d) return;
      ({ lihat: dialogLihat, verifikasi: dialogVerifikasi, catat: dialogCatatanPimpinan, ulang: dialogUnggahUlang, riwayat: dialogRiwayat, hapus: dialogHapus, buka: dialogBukaVerifikasi })[b.dataset.aksi](d);
    });
  }

  /* ---------- Dokumen Prodi ---------- */
  function vDokumen() {
    const p = st.prodi, kn = st.kriteria, k = kriteria(kn);
    const h = hitungProdi(p);
    const q = st.cari.trim().toLowerCase();
    const cocok = d => !q || (d.nama + ' ' + d.berkasNama + ' ' + d.pengunggahNama + ' ' + d.keterangan).toLowerCase().includes(q);
    const docs = st.dokumen.filter(d => d.prodi === p && d.kriteria === kn);
    const daftar = daftarButir(p, kn);
    const bisaUnggah = st.hak.cakupan.includes(p);
    const kelola = bolehKelolaButir(p);
    if (st.sub && !k.sub.some(x => x.split(' ')[0] === st.sub)) st.sub = '';
    const butirHtml = daftar.map(b => {
      if (st.sub && !b.sub.includes(st.sub)) return '';
      const ds = docs.filter(d => d.butir === b.ix);
      const tampil = ds.filter(cocok);
      if (q && !tampil.length && !b.teks.toLowerCase().includes(q)) return '';
      const s = statusButir(ds);
      const label = b.sub.map(c => `<span class="label-sub" title="${esc(namaSub(kn, c))}">Sub ${esc(c)}</span>`).join('') +
        (b.tambahan ? '<span class="label-sub tambah">Butir tambahan</span>' : '') + (b.diubah ? '<span class="label-sub ubah">Diubah dari instrumen</span>' : '');
      return `<section class="butir s-${s}">
        <div class="butir-kepala">
          <div class="no">${b.no}</div>
          <div><div class="label-butir">${label}</div><p>${esc(b.teks)}</p>
            ${kelola ? `<div class="kelola-butir"><button class="btn kecil teks" data-ubah-butir="${b.ix}">Edit butir</button><button class="btn kecil teks" data-hapus-butir="${b.ix}" style="color:var(--fix)">Hapus butir</button></div>` : ''}</div>
          <div class="kanan"><span class="pil ${s}">${labelButir[s]}</span>${bisaUnggah ? `<button class="btn kecil" data-unggah="${b.ix}">+ Unggah</button>` : ''}</div>
        </div>
        ${tampil.length ? `<div class="dok-list">${tampil.map(d => barisDokumen(d)).join('')}</div>` : ''}
      </section>`;
    }).join('');
    const ixTampil = daftar.map(b => b.ix);
    const lain = docs.filter(d => !ixTampil.includes(d.butir)).filter(cocok);
    const terhapus = kelola ? butirTerhapus(p, kn) : [];
    const x = h.perK[kn - 1];
    return `<div class="wrap">
      <div class="alat">
        <div class="seg" role="group" aria-label="Unit dokumen">${KODE_PRODI.map(c => `<button class="unit-${c}" data-prodi="${c}" aria-pressed="${c === p}">${esc(PRODI[c])}</button>`).join('')}</div>
        <input class="cari" id="cari" type="search" placeholder="Cari nama dokumen atau pengunggah" value="${esc(st.cari)}">
        ${bisaUnggah ? `<button class="btn utama" data-unggah="">+ Tambah dokumen</button>` : ''}
      </div>
      <div class="krit-tab" role="group" aria-label="Kriteria">${D.kriteria.map((kk, i) => `<button data-krit="${kk.no}" aria-pressed="${kk.no === kn}"><b>Kriteria ${kk.no}</b><span>${h.perK[i].terpenuhi}/${h.perK[i].jumlah} terpenuhi</span></button>`).join('')}</div>
      <div class="kepala-krit">
        <div>
          <h2>Kriteria ${k.no}. ${esc(k.nama)}</h2>
          <div class="lingkup">${esc(PRODI[p])} · acuan ${esc(instrumen(p).nomor)}</div>
          <div class="chips" role="group" aria-label="Saring butir menurut sub kriteria">${k.sub.map(s => {
            const c = s.split(' ')[0], bs = daftar.filter(b => b.sub.includes(c));
            const ok = bs.filter(b => docs.some(d => d.butir === b.ix && d.status === 'terverifikasi')).length;
            return `<button type="button" data-sub="${esc(c)}" aria-pressed="${st.sub === c}" title="Tampilkan hanya butir sub kriteria ini">${esc(s)} <i>${ok}/${bs.length}</i></button>`;
          }).join('')}${st.sub ? '<button type="button" class="reset" data-sub="">Tampilkan semua butir</button>' : ''}</div>
        </div>
        <div class="ringkas"><b>${x.terpenuhi}/${x.jumlah}</b>butir terpenuhi · ${x.terisi} butir sudah ada unggahan</div>
      </div>
      ${butirHtml || '<div class="kosong-besar">Tidak ada yang cocok dengan pencarian.</div>'}
      ${kelola ? `<div class="tambah-butir"><button class="btn" data-butir-baru>+ Tambah butir pada Kriteria ${kn}</button>
        ${terhapus.length ? `<details class="butir-dihapus"><summary>Butir yang dihapus (${terhapus.length})</summary><ul>${terhapus.map(t => `<li><span>${esc(t.teks)}${t.tambahan ? ' <small>(butir tambahan)</small>' : ''}</span><button class="btn kecil" data-pulihkan-butir="${t.ix}">Pulihkan</button></li>`).join('')}</ul></details>` : ''}</div>` : ''}
      <section class="butir">
        <div class="butir-kepala"><div class="no">+</div><div><p><b>Dokumen lain pada kriteria ini</b><br><span style="color:var(--muted);font-size:14px">Daftar instrumen bersifat "tidak terbatas pada"; dokumen tambahan diunggah di sini.</span></p></div>
        <div class="kanan">${bisaUnggah ? `<button class="btn kecil" data-unggah="-1">+ Unggah</button>` : ''}</div></div>
        ${lain.length ? `<div class="dok-list">${lain.map(d => barisDokumen(d)).join('')}</div>` : '<div class="kosong-ket">Belum ada dokumen tambahan.</div>'}
      </section>
      ${bisaUnggah ? '' : `<div class="info">Anda dapat melihat dokumen ${esc(PRODI[p])}, tetapi tidak terdaftar sebagai pengunggah pada program studi ini.</div>`}
    </div>`;
  }
  function ikatDokumen() {
    app.querySelectorAll('[data-prodi]').forEach(b => b.onclick = () => { st.prodi = b.dataset.prodi; simpankan('dak-unit', st.prodi); render(); });
    app.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { st.sub = st.sub === b.dataset.sub ? '' : b.dataset.sub; render(); });
    app.querySelectorAll('[data-krit]').forEach(b => b.onclick = () => { st.sub = ''; st.kriteria = Number(b.dataset.krit); simpankan('dak-kriteria', st.kriteria); render(); });
    app.querySelectorAll('[data-unggah]').forEach(b => b.onclick = () => dialogUnggah({ prodi: st.prodi, kriteria: st.kriteria, butir: b.dataset.unggah === '' ? null : Number(b.dataset.unggah) }));
    app.querySelectorAll('[data-butir-baru]').forEach(b => b.onclick = () => dialogButir(st.prodi, st.kriteria, null));
    app.querySelectorAll('[data-ubah-butir]').forEach(b => b.onclick = () => dialogButir(st.prodi, st.kriteria, cariButirIx(st.prodi, st.kriteria, b.dataset.ubahButir)));
    app.querySelectorAll('[data-hapus-butir]').forEach(b => b.onclick = () => dialogHapusButir(st.prodi, st.kriteria, cariButirIx(st.prodi, st.kriteria, b.dataset.hapusButir)));
    app.querySelectorAll('[data-pulihkan-butir]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { const h = await api('pulihkanButir', { prodi: st.prodi, kriteria: st.kriteria, indeks: Number(b.dataset.pulihkanButir) }); gantiButir(h.butir); toast('Butir dipulihkan.'); render(); }
      catch (err) { toast(err.message, true); b.disabled = false; }
    });
    const c = document.getElementById('cari');
    c.oninput = () => { st.cari = c.value; const pos = c.selectionStart; render(); const c2 = document.getElementById('cari'); c2.focus(); c2.setSelectionRange(pos, pos); };
    const t = app.querySelector('.krit-tab [aria-pressed=true]');
    if (t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    ikatAksiDokumen();
  }

  /* ---------- Verifikasi dan Dokumen Saya ---------- */
  function vVerifikasi() {
    const a = antreVerifikasi().sort((x, y) => x.diperbarui < y.diperbarui ? -1 : 1);
    const cakup = st.pengguna.peran === 'pjgm' ? 'seluruh program studi' : PRODI[INTI.unitDari(st.pengguna.prodi)];
    return `<div class="wrap"><section class="bagian">
      <h2>Menunggu verifikasi</h2>
      <p class="sub">Dokumen ${esc(cakup)} yang menunggu pemeriksaan, paling lama di atas. Dokumen unggahan Anda sendiri diverifikasi oleh verifikator lain.</p>
      ${a.length ? `<div class="butir daftar-dok"><div class="dok-list" style="border-top:0">${a.map(d => barisDokumen(d, { lokasi: true })).join('')}</div></div>` : '<div class="panel kosong-besar">Tidak ada dokumen yang menunggu verifikasi Anda.</div>'}
    </section></div>`;
  }
  function vDokumenSaya() {
    const urut = { perbaikan: 0, menunggu: 1, terverifikasi: 2 };
    const a = dokumenSaya().sort((x, y) => urut[x.status] - urut[y.status] || (x.diperbarui < y.diperbarui ? 1 : -1));
    const n = s => a.filter(d => d.status === s).length;
    return `<div class="wrap"><section class="bagian">
      <h2>Dokumen yang saya unggah</h2>
      <p class="sub">${a.length} dokumen: ${n('perbaikan')} perlu perbaikan, ${n('menunggu')} menunggu verifikasi, ${n('terverifikasi')} terverifikasi.</p>
      ${a.length ? `<div class="butir daftar-dok"><div class="dok-list" style="border-top:0">${a.map(d => barisDokumen(d, { lokasi: true })).join('')}</div></div>` : '<div class="panel kosong-besar">Anda belum mengunggah dokumen. Buka Dokumen Prodi lalu tekan Tambah dokumen.</div>'}
    </section></div>`;
  }

  /* ---------- Pengguna ---------- */
  let daftarPengguna = [];
  function vPengguna() {
    return `<div class="wrap"><section class="bagian">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-end">
        <div><h2>Pengguna</h2><p class="sub">Pejabat (Ketua Jurusan, Sekretaris Jurusan, Pj. Gugus Mutu, Kaprodi) masuk dengan NIP; akun dosennya terpisah dan masuk dengan NIDN. Akun baru dan PIN yang disetel ulang memakai PIN awal ${INTI.PIN_AWAL}, yang wajib diganti saat pertama masuk.</p></div>
        <button class="btn utama" id="b-tambah-pengguna">+ Tambah pengguna</button>
      </div>
      <div class="panel scroll" id="tabel-pengguna"><div class="memuat">Memuat daftar pengguna...</div></div>
    </section></div>`;
  }
  async function ikatPengguna() {
    document.getElementById('b-tambah-pengguna').onclick = () => dialogPengguna(null);
    try { daftarPengguna = (await api('daftarPengguna')).pengguna; } catch (e) { toast(e.message, true); return; }
    const urut = { kajur: 0, sekjur: 1, pjgm: 2, kaprodi: 3, dosen: 4, tendik: 5 };
    daftarPengguna.sort((a, b) => urut[a.peran] - urut[b.peran] || a.nama.localeCompare(b.nama));
    const el = document.getElementById('tabel-pengguna');
    if (!el) return;
    el.innerHTML = `<table class="stack"><thead><tr><th>Nama</th><th>Peran</th><th>Program studi</th><th>Status</th><th></th></tr></thead><tbody>
      ${daftarPengguna.map(u => `<tr><td data-l="Nama"><b>${esc(u.nama)}</b></td><td data-l="Peran">${esc(PERAN[u.peran])}</td>
        <td data-l="Program studi">${u.prodi === 'JUR' ? 'Lintas prodi' : esc(PRODI_U[u.prodi])}</td>
        <td data-l="Status">${u.aktif ? '<span class="pil terverifikasi">Aktif</span>' : '<span class="pil kosong">Nonaktif</span>'}</td>
        <td><button class="btn kecil" data-ubah="${esc(u.id)}">Ubah</button> <button class="btn kecil teks" data-reset="${esc(u.id)}">Setel ulang PIN</button></td></tr>`).join('')}
    </tbody></table>`;
    el.querySelectorAll('[data-ubah]').forEach(b => b.onclick = () => dialogPengguna(daftarPengguna.find(u => u.id === b.dataset.ubah)));
    el.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
      const u = daftarPengguna.find(x => x.id === b.dataset.reset);
      dialogKonfirmasi('Setel ulang PIN?', `PIN baru akan dibuat untuk ${u.nama}. PIN lama tidak berlaku lagi.`, 'Setel ulang', async () => {
        const h = await api('resetPin', { id: u.id });
        dialogPinBaru(u.nama, u.login, h.pin);
      });
    });
  }

  /* ---------- Panduan ---------- */
  function vPanduan() {
    const peran = [
      ['Ketua Jurusan (pimpinan)', 'Melihat seluruh dokumen dan memberi catatan perbaikan; dokumen yang diberi catatan kembali ke pengunggah untuk diperbaiki.'],
      ['Sekretaris Jurusan', 'Mengunggah dan melihat seluruh dokumen, serta memberi catatan perbaikan seperti Ketua Jurusan.'],
      ['Dosen dan tenaga kependidikan', 'Mengunggah dokumen pada program studi tempat terdaftar (akun lintas prodi dapat mengunggah ke kedua unit dokumen), memperbaiki dokumen yang dikembalikan, dan mengganti berkas selama belum diverifikasi.'],
      ['Ketua Program Studi', 'Mengunggah dokumen, dan memverifikasi dokumen unit prodinya: menyatakan sesuai atau mengembalikan dengan catatan perbaikan. Kaprodi Sarjana Terapan dan Kaprodi Profesi Bidan sama-sama memverifikasi unit gabungan.'],
      ['Pj. Gugus Mutu Jurusan', 'Mengunggah dan memverifikasi seluruh dokumen, membuka kembali verifikasi bila perlu, serta mengelola akun pengguna dan PIN.']
    ];
    return `<div class="wrap"><section class="bagian dua">
      <div class="panel">
        <h2>Cara kerja</h2>
        <ol style="padding-left:20px;margin:14px 0 0">
          <li style="margin-bottom:10px"><b>Pilih program studi dan kriteria</b> di menu Dokumen Prodi. Setiap kriteria memuat daftar dokumen pendukung dari Buku III Panduan Penyusunan LED LAM-PTKes.</li>
          <li style="margin-bottom:10px"><b>Unggah dokumen</b> pada butir yang sesuai, atau pada "Dokumen lain" bila tidak ada butir yang cocok. Isi nama dokumen yang jelas, misalnya "SK Tim Kurikulum 2025".</li>
          <li style="margin-bottom:10px"><b>Verifikator memeriksa.</b> Status berubah menjadi Terverifikasi, atau Perlu perbaikan disertai catatan.</li>
          <li style="margin-bottom:10px"><b>Perbaiki dan unggah ulang</b> dari menu Dokumen Saya. Versi lama tetap tersimpan di Riwayat.</li>
          <li style="margin-bottom:10px"><b>Kelola butir</b> (Pj. Gugus Mutu Jurusan dan Kaprodi): pada Dokumen Prodi, tekan "Tambah butir" di bawah daftar butir, atau "Edit butir" dan "Hapus butir" pada butir yang dimaksud. Setiap butir diberi label sub kriteria tempatnya masuk. Butir yang masih memiliki dokumen tidak dapat dihapus, dan butir yang dihapus dapat dipulihkan.</li>
          <li><b>Pantau kesiapan</b> di Beranda: satu butir dihitung terpenuhi bila sedikitnya satu dokumennya terverifikasi.</li>
        </ol>
        <p class="sub" style="margin-top:16px">Berkas yang diterima: PDF, Word, Excel, PowerPoint, JPG, dan PNG, paling besar ${C.MAKS_MB} MB per berkas${PRATINJAU_AKTIF ? ' (pada mode pratinjau 5 MB)' : ''}.</p>
      </div>
      <div class="panel">
        <h2>Peran pengguna</h2>
        <ul class="daftar">${peran.map(p => `<li><div><b>${p[0]}</b><div class="meta">${p[1]}</div></div></li>`).join('')}</ul>
        <p class="sub" style="margin-top:14px">Ketua Jurusan, Kaprodi, dan Pj. Gugus Mutu memiliki dua akun: akun pejabat (masuk dengan NIP) dan akun dosen (masuk dengan NIDN). Pakai akun pejabat untuk memverifikasi atau memberi catatan, dan akun dosen untuk mengunggah dokumen sebagai dosen.</p>
        <h2 style="margin-top:18px">Instrumen acuan</h2>
        <ul class="daftar">
          <li><div><b>D3 Kebidanan</b><div class="meta">${esc(D.instrumen.D3.nama)}, ${esc(D.instrumen.D3.nomor)}, ${esc(D.instrumen.D3.sk)}</div></div></li>
          <li><div><b>Sarjana Terapan Kebidanan dan Pendidikan Profesi Bidan (satu unit dokumen)</b><div class="meta">${esc(D.instrumen.S1P.nama)}, ${esc(D.instrumen.S1P.nomor)}, ${esc(D.instrumen.S1P.sk)}</div></div></li>
        </ul>
      </div>
    </section></div>`;
  }

  /* ---------- Dialog umum ---------- */
  function bukaDialog(html, lebar) {
    dlg.className = lebar ? 'lebar' : '';
    dlg.innerHTML = html;
    dlg.querySelectorAll('[data-tutup]').forEach(b => b.onclick = () => dlg.close());
    if (!dlg.open) dlg.showModal();
  }
  dlg.addEventListener('close', () => { if (dlg._url) { URL.revokeObjectURL(dlg._url); dlg._url = null; } });
  const kepala = j => `<div class="dlg-kepala"><h3>${esc(j)}</h3><button class="btn kecil teks" data-tutup aria-label="Tutup">Tutup</button></div>`;
  function tampilGalat(pesan) {
    const g = dlg.querySelector('.galat-dlg');
    if (g) { g.textContent = pesan; g.hidden = false; g.scrollIntoView({ block: 'nearest' }); } else toast(pesan, true);
  }
  function dialogKonfirmasi(judul, isi, label, aksi) {
    bukaDialog(`${kepala(judul)}<div class="dlg-isi"><div class="galat galat-dlg" hidden></div><p style="margin:0">${esc(isi)}</p></div>
      <div class="dlg-kaki"><button class="btn" data-tutup>Batal</button><button class="btn utama" id="k-ya">${esc(label)}</button></div>`);
    document.getElementById('k-ya').onclick = async e => {
      e.target.disabled = true;
      try { await aksi(); if (dlg.open && document.getElementById('k-ya')) dlg.close(); } catch (err) { tampilGalat(err.message); e.target.disabled = false; }
    };
  }

  function bacaBerkas(file) {
    return new Promise((ok, gagal) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => gagal(new Error('Berkas tidak dapat dibaca.'));
      r.readAsDataURL(file);
    });
  }
  const MIME_EKST = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  async function siapkanBerkas(input) {
    const f = input.files && input.files[0];
    if (!f) throw new Error('Pilih berkas yang akan diunggah.');
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const mime = MIME_EKST[ext] || f.type;
    if (!INTI.JENIS_BERKAS[mime]) throw new Error('Jenis berkas tidak didukung. Gunakan PDF, Word, Excel, PowerPoint, JPG, atau PNG.');
    const maks = (PRATINJAU_AKTIF ? 5 : C.MAKS_MB) * 1048576;
    if (f.size > maks) throw new Error(`Ukuran berkas ${ukuran(f.size)} melebihi batas ${maks / 1048576} MB.`);
    return { nama: f.name, mime, data: await bacaBerkas(f) };
  }
  const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png';

  /* ---------- Dialog unggah ---------- */
  function dialogUnggah(awal) {
    const cak = st.hak.cakupan;
    const p0 = cak.includes(awal.prodi) ? awal.prodi : cak[0];
    bukaDialog(`${kepala('Tambah dokumen')}
      <form id="f-unggah"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <label class="f">Unit dokumen<select id="u-prodi">${cak.map(c => `<option value="${c}" ${c === p0 ? 'selected' : ''}>${esc(PRODI[c])}</option>`).join('')}</select></label>
        <label class="f">Kriteria<select id="u-krit">${D.kriteria.map(k => `<option value="${k.no}" ${k.no === awal.kriteria ? 'selected' : ''}>Kriteria ${k.no}. ${esc(k.nama)}</option>`).join('')}</select></label>
        <label class="f">Butir dokumen pendukung<select id="u-butir"></select></label>
        <label class="f">Nama dokumen<input id="u-nama" maxlength="200" required placeholder="Contoh: Notulen Rapat Perumusan Visi Misi 12 Maret 2025"></label>
        <label class="f">Keterangan <small>(tidak wajib)</small><textarea id="u-ket" maxlength="1000" placeholder="Misalnya tahun, nomor SK, atau isi singkat berkas"></textarea></label>
        <label class="f">Berkas <small>(PDF, Word, Excel, PowerPoint, JPG, PNG; maks. ${PRATINJAU_AKTIF ? 5 : C.MAKS_MB} MB)</small><input id="u-berkas" type="file" accept="${ACCEPT}" required></label>
      </div>
      <div class="dlg-kaki"><button type="button" class="btn" data-tutup>Batal</button><button class="btn utama" id="u-kirim">Unggah</button></div></form>`);
    const sp = document.getElementById('u-prodi'), sk = document.getElementById('u-krit'), sb = document.getElementById('u-butir');
    const isiButir = pilih => {
      const daftar = daftarButir(sp.value, sk.value);
      sb.innerHTML = '<option value="">Pilih butir...</option>' + daftar.map(b => `<option value="${b.ix}" ${pilih === b.ix ? 'selected' : ''}>${b.no}. ${b.sub.length ? '[Sub ' + esc(b.sub.join(', ')) + '] ' : ''}${esc(b.teks.length > 100 ? b.teks.slice(0, 97) + '...' : b.teks)}</option>`).join('') +
        `<option value="-1" ${pilih === -1 ? 'selected' : ''}>Dokumen lain (di luar daftar)</option>`;
    };
    isiButir(awal.butir);
    sp.onchange = () => isiButir(null); sk.onchange = () => isiButir(null);
    document.getElementById('f-unggah').onsubmit = async e => {
      e.preventDefault();
      const b = document.getElementById('u-kirim');
      try {
        if (sb.value === '') throw new Error('Pilih butir dokumen pendukung, atau "Dokumen lain".');
        b.disabled = true; b.textContent = 'Membaca berkas...';
        const berkas = await siapkanBerkas(document.getElementById('u-berkas'));
        b.textContent = 'Mengunggah...';
        const h = await api('unggah', { prodi: sp.value, kriteria: Number(sk.value), butir: Number(sb.value), nama: document.getElementById('u-nama').value, keterangan: document.getElementById('u-ket').value, berkas });
        st.dokumen.push(h.dokumen);
        st.prodi = sp.value; st.kriteria = Number(sk.value);
        dlg.close(); toast('Dokumen terunggah dan menunggu verifikasi.');
        if (location.hash !== '#dokumen') location.hash = 'dokumen'; else render();
      } catch (err) { tampilGalat(err.message); b.disabled = false; b.textContent = 'Unggah'; }
    };
  }

  function dialogUnggahUlang(d) {
    const perbaikan = d.status === 'perbaikan';
    bukaDialog(`${kepala(perbaikan ? 'Unggah perbaikan' : 'Ganti berkas')}
      <form id="f-ulang"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <div class="info"><b>${esc(d.nama)}</b><br>${esc(PRODI[d.prodi])} · Kriteria ${d.kriteria} · versi ${d.versi} saat ini</div>
        ${perbaikan && d.catatan ? `<div class="catatan" style="margin-bottom:14px"><b>Catatan perbaikan dari ${esc(d.verifikatorNama)}</b>${esc(d.catatan).replace(/\n/g, '<br>')}</div>` : ''}
        <label class="f">Nama dokumen<input id="r-nama" maxlength="200" value="${esc(d.nama)}" required></label>
        <label class="f">Keterangan <small>(tidak wajib)</small><textarea id="r-ket" maxlength="1000">${esc(d.keterangan)}</textarea></label>
        ${perbaikan ? `<label class="f">Tanggapan atas catatan <small>(tidak wajib, terlihat di Riwayat)</small><textarea id="r-tanggapan" maxlength="1000" placeholder="Contoh: Sub-CPMK dan bobot penilaian sudah dilengkapi pada halaman 3 sampai 5."></textarea></label>` : ''}
        <label class="f">Berkas baru<input id="r-berkas" type="file" accept="${ACCEPT}" required></label>
      </div>
      <div class="dlg-kaki"><button type="button" class="btn" data-tutup>Batal</button><button class="btn utama" id="r-kirim">${perbaikan ? 'Kirim perbaikan' : 'Ganti berkas'}</button></div></form>`);
    document.getElementById('f-ulang').onsubmit = async e => {
      e.preventDefault();
      const b = document.getElementById('r-kirim');
      try {
        b.disabled = true; b.textContent = 'Mengunggah...';
        const berkas = await siapkanBerkas(document.getElementById('r-berkas'));
        const t = document.getElementById('r-tanggapan');
        const h = await api('unggahUlang', { id: d.id, nama: document.getElementById('r-nama').value, keterangan: document.getElementById('r-ket').value, tanggapan: t ? t.value : '', berkas });
        ganti(h.dokumen); dlg.close(); toast('Versi baru terkirim dan menunggu verifikasi.'); render();
      } catch (err) { tampilGalat(err.message); b.disabled = false; b.textContent = perbaikan ? 'Kirim perbaikan' : 'Ganti berkas'; }
    };
  }
  function ganti(dok) { const i = st.dokumen.findIndex(x => x.id === dok.id); if (i >= 0) st.dokumen[i] = dok; else st.dokumen.push(dok); }

  /* ---------- Lihat berkas ---------- */
  async function ambilBlob(d, versi) {
    const h = await api('berkas', { id: d.id, versi });
    const bin = atob(h.data), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return { blob: new Blob([arr], { type: h.mime }), nama: h.nama, mime: h.mime };
  }
  async function dialogLihat(d, versi) {
    bukaDialog(`${kepala(d.nama)}<div class="dlg-isi"><div class="memuat">Mengambil berkas...</div></div>`, true);
    try {
      const f = await ambilBlob(d, versi);
      const url = URL.createObjectURL(f.blob);
      dlg._url = url;
      const tampil = f.mime === 'application/pdf' ? `<iframe class="penampil" src="${url}" title="${esc(f.nama)}"></iframe>`
        : f.mime.startsWith('image/') ? `<img src="${url}" alt="${esc(f.nama)}" style="max-width:100%;border-radius:8px">`
        : `<div class="info">Berkas ${jenis(f.mime)} tidak dapat ditampilkan langsung di browser. Unduh untuk membukanya di aplikasi ${jenis(f.mime)}.</div>`;
      dlg.querySelector('.dlg-isi').innerHTML = `<div class="meta" style="margin-bottom:10px;color:var(--muted);font-size:14px">${esc(f.nama)}${versi ? ' · versi ' + versi : ''}</div>${tampil}`;
      dlg.insertAdjacentHTML('beforeend', `<div class="dlg-kaki">${d.bolehVerifikasi && !versi ? '<button class="btn utama" id="l-verif">Verifikasi dokumen ini</button>' : ''}<a class="btn" href="${url}" download="${esc(f.nama)}" target="_blank" rel="noopener">Unduh</a><button class="btn" data-tutup>Tutup</button></div>`);
      dlg.querySelectorAll('[data-tutup]').forEach(b => b.onclick = () => dlg.close());
      const v = document.getElementById('l-verif');
      if (v) v.onclick = () => dialogVerifikasi(d);
    } catch (err) {
      dlg.querySelector('.dlg-isi').innerHTML = `<div class="galat">${esc(err.message)}</div>`;
    }
  }

  /* ---------- Verifikasi ---------- */
  function dialogVerifikasi(d) {
    bukaDialog(`${kepala('Verifikasi dokumen')}
      <form id="f-verif"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <div class="info"><b>${esc(d.nama)}</b><br>${esc(PRODI[d.prodi])} · Kriteria ${d.kriteria}${lokasiButir(d)}<br>
          ${esc(d.berkasNama)} · versi ${d.versi} · diunggah ${esc(d.pengunggahNama)}, ${tgl(d.diperbarui)}</div>
        ${cariButirIx(d.prodi, d.kriteria, d.butir) ? `<p style="font-size:14px;color:var(--muted);margin:0 0 14px">Butir: ${esc(cariButirIx(d.prodi, d.kriteria, d.butir).teks)}</p>` : ''}
        <p style="margin:0 0 14px"><button type="button" class="btn kecil" id="v-lihat">Lihat berkas</button></p>
        <div class="pilihan" role="radiogroup" aria-label="Keputusan">
          <label><input type="radio" name="kep" value="setuju"> <span><b>Sesuai</b><br><small>Dokumen memenuhi butir yang dimaksud.</small></span></label>
          <label><input type="radio" name="kep" value="perbaikan"> <span><b>Perlu perbaikan</b><br><small>Dikembalikan ke pengunggah dengan catatan.</small></span></label>
        </div>
        <label class="f">Catatan verifikator <small id="v-wajib">(wajib bila perlu perbaikan)</small><textarea id="v-catatan" maxlength="2000" placeholder="Tuliskan apa yang perlu dilengkapi atau diperbaiki."></textarea></label>
      </div>
      <div class="dlg-kaki"><button type="button" class="btn" data-tutup>Batal</button><button class="btn utama" id="v-kirim">Simpan keputusan</button></div></form>`);
    document.getElementById('v-lihat').onclick = () => dialogLihat(d);
    document.getElementById('f-verif').onsubmit = async e => {
      e.preventDefault();
      const kep = (dlg.querySelector('input[name=kep]:checked') || {}).value;
      const b = document.getElementById('v-kirim');
      try {
        if (!kep) throw new Error('Pilih Sesuai atau Perlu perbaikan.');
        b.disabled = true;
        const h = await api('verifikasi', { id: d.id, keputusan: kep, catatan: document.getElementById('v-catatan').value });
        ganti(h.dokumen); dlg.close();
        toast(kep === 'setuju' ? 'Dokumen terverifikasi.' : 'Dokumen dikembalikan ke pengunggah dengan catatan.');
        render();
      } catch (err) { tampilGalat(err.message); b.disabled = false; }
    };
  }
  function dialogCatatanPimpinan(d) {
    bukaDialog(`${kepala('Catatan pimpinan')}
      <form id="f-catat"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <div class="info"><b>${esc(d.nama)}</b><br>${esc(PRODI[d.prodi])} · Kriteria ${d.kriteria} · ${STATUS[d.status]}<br>${esc(d.berkasNama)} · versi ${d.versi} · ${esc(d.pengunggahNama)}</div>
        <p style="margin:0 0 14px"><button type="button" class="btn kecil" id="c-lihat">Lihat berkas</button></p>
        <label class="f">Catatan perbaikan<textarea id="c-catatan" maxlength="2000" required placeholder="Tuliskan apa yang perlu diperbaiki."></textarea></label>
        <p style="font-size:14px;color:var(--muted);margin:0">Setelah disimpan, status dokumen menjadi Perlu perbaikan dan pengunggah melihat catatan ini${d.status === 'terverifikasi' ? '. Status Terverifikasi dokumen ini akan dibuka kembali' : ''}.</p>
      </div><div class="dlg-kaki"><button type="button" class="btn" data-tutup>Batal</button><button class="btn utama" id="c-kirim">Kirim catatan</button></div></form>`);
    document.getElementById('c-lihat').onclick = () => dialogLihat(d);
    document.getElementById('f-catat').onsubmit = async e => {
      e.preventDefault();
      const b = document.getElementById('c-kirim');
      try {
        b.disabled = true;
        const h = await api('catatanPimpinan', { id: d.id, catatan: document.getElementById('c-catatan').value });
        ganti(h.dokumen); dlg.close(); toast('Catatan terkirim ke pengunggah.'); render();
      } catch (err) { tampilGalat(err.message); b.disabled = false; }
    };
  }
  function dialogBukaVerifikasi(d) {
    dialogKonfirmasi('Buka kembali verifikasi?', `Status "${d.nama}" kembali menjadi Menunggu verifikasi.`, 'Buka kembali', async () => {
      const h = await api('batalVerifikasi', { id: d.id }); ganti(h.dokumen); render();
    });
  }
  function dialogHapus(d) {
    dialogKonfirmasi('Hapus dokumen?', `"${d.nama}" akan dihapus dari daftar dan berkasnya dipindah ke sampah Google Drive.`, 'Hapus', async () => {
      await api('hapus', { id: d.id }); st.dokumen = st.dokumen.filter(x => x.id !== d.id); toast('Dokumen dihapus.'); render();
    });
  }
  /* ---------- Kelola butir dokumen pendukung ---------- */
  function gantiButir(b) {
    const i = st.butir.findIndex(x => x.id === b.id);
    if (i >= 0) st.butir[i] = b; else st.butir.push(b);
  }
  function dialogButir(p, kn, b) {
    const k = kriteria(kn), baru = !b;
    const terpilih = b ? b.sub : (st.sub ? [st.sub] : []);
    bukaDialog(`${kepala(baru ? 'Tambah butir' : 'Edit butir ' + b.no)}
      <form id="f-butir"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <div class="info">${esc(PRODI[p])} · Kriteria ${k.no}. ${esc(k.nama)}</div>
        ${b && !b.tambahan ? `<p style="font-size:14px;color:var(--muted);margin:0 0 14px"><b>Teks asli instrumen:</b> ${esc(b.asli)}</p>` : ''}
        <label class="f">Uraian butir dokumen pendukung<textarea id="b-teks" maxlength="600" required placeholder="Contoh: SK tim penyusun kurikulum dan daftar hadir rapat">${esc(b ? b.teks : '')}</textarea></label>
        <fieldset class="f-sub"><legend>Masuk ke sub kriteria <small>(boleh lebih dari satu)</small></legend>
          ${k.sub.map(s => { const c = s.split(' ')[0]; return `<label><input type="checkbox" name="b-sub" value="${esc(c)}" ${terpilih.includes(c) || (baru && k.sub.length === 1) ? 'checked' : ''}> <span>${esc(s)}</span></label>`; }).join('')}
        </fieldset>
      </div>
      <div class="dlg-kaki">${b && b.diubah ? '<button type="button" class="btn teks" id="b-asli">Kembalikan ke teks instrumen</button>' : ''}<button type="button" class="btn" data-tutup>Batal</button><button class="btn utama" id="b-simpan">${baru ? 'Tambah butir' : 'Simpan'}</button></div></form>`);
    const kirim = async (data, tombol, pesan) => {
      tombol.disabled = true;
      try { const h = await api('simpanButir', Object.assign({ prodi: p, kriteria: kn, indeks: b ? b.ix : null }, data)); gantiButir(h.butir); dlg.close(); toast(pesan); render(); }
      catch (err) { tampilGalat(err.message); tombol.disabled = false; }
    };
    const asli = document.getElementById('b-asli');
    if (asli) asli.onclick = () => kirim({ kembalikan: true }, asli, 'Butir kembali ke teks instrumen.');
    document.getElementById('f-butir').onsubmit = e => {
      e.preventDefault();
      const sub = [...dlg.querySelectorAll('input[name=b-sub]:checked')].map(x => x.value);
      const teks = document.getElementById('b-teks').value.trim();
      if (teks.length < 5) return tampilGalat('Tuliskan uraian butir dokumen pendukung.');
      if (!sub.length) return tampilGalat('Pilih sedikitnya satu sub kriteria.');
      // Tanpa perubahan dari instrumen: simpan sebagai teks instrumen apa adanya.
      const subAwal = b && !b.tambahan ? (((D.subButir || {})[String(kn)] || [])[b.ix] || []) : null;
      if (subAwal && teks === b.asli && sub.slice().sort().join() === subAwal.slice().sort().join()) {
        if (!b.diubah) { dlg.close(); return; }
        return kirim({ kembalikan: true }, document.getElementById('b-simpan'), 'Butir kembali ke teks instrumen.');
      }
      kirim({ teks, sub }, document.getElementById('b-simpan'), baru ? 'Butir ditambahkan.' : 'Butir diperbarui.');
    };
  }
  function dialogHapusButir(p, kn, b) {
    const n = st.dokumen.filter(d => d.prodi === p && d.kriteria === Number(kn) && d.butir === b.ix).length;
    if (n) {
      bukaDialog(`${kepala('Butir belum dapat dihapus')}<div class="dlg-isi"><p style="margin:0">Butir ${b.no} masih memiliki ${n} dokumen. Hapus dokumennya lebih dulu, lalu hapus butir ini.</p></div>
        <div class="dlg-kaki"><button class="btn utama" data-tutup>Mengerti</button></div>`);
      return;
    }
    dialogKonfirmasi(`Hapus butir ${b.no}?`, `"${b.teks}" tidak lagi tampil dan tidak dihitung dalam kesiapan. Butir dapat dipulihkan dari daftar Butir yang dihapus.`, 'Hapus butir', async () => {
      const h = await api('hapusButir', { prodi: p, kriteria: kn, indeks: b.ix }); gantiButir(h.butir); toast('Butir dihapus.'); render();
    });
  }

  async function dialogRiwayat(d) {
    bukaDialog(`${kepala('Riwayat dokumen')}<div class="dlg-isi"><div class="memuat">Memuat riwayat...</div></div>`);
    try {
      const r = (await api('riwayat', { id: d.id })).riwayat;
      dlg.querySelector('.dlg-isi').innerHTML = `<p style="margin:0 0 14px"><b>${esc(d.nama)}</b></p><ol class="lini">${r.map(x => `<li>
        <div class="w">${tgl(x.waktu)}</div><b>${esc(x.aksi)}</b><div>${esc(x.oleh)} (${esc(PERAN[x.peran] || '')})</div>
        ${x.catatan ? `<div style="font-size:14px;margin-top:4px">${esc(x.catatan).replace(/\n/g, '<br>')}</div>` : ''}
        ${x.adaBerkas ? `<button class="btn kecil teks" data-versi="${x.versi}">Lihat versi ${x.versi}</button>` : ''}</li>`).join('')}</ol>`;
      dlg.querySelectorAll('[data-versi]').forEach(b => b.onclick = () => dialogLihat(d, Number(b.dataset.versi)));
    } catch (err) { dlg.querySelector('.dlg-isi').innerHTML = `<div class="galat">${esc(err.message)}</div>`; }
  }

  /* ---------- PIN dan pengguna ---------- */
  function dialogGantiPin(wajib) {
    dlg.oncancel = wajib ? (e => e.preventDefault()) : null;
    bukaDialog(`${kepala(wajib ? 'Buat PIN pribadi' : 'Ganti PIN')}
      <form id="f-pin"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        ${wajib ? '<div class="info">Anda masuk dengan PIN awal. Buat PIN pribadi 6 sampai 12 angka sebelum memakai aplikasi. Jangan bagikan PIN kepada siapa pun.</div>' : ''}
        <label class="f">${wajib ? 'PIN awal' : 'PIN saat ini'}<input id="p-lama" type="password" inputmode="numeric" autocomplete="current-password" required></label>
        <label class="f">PIN baru <small>(6 sampai 12 angka)</small><input id="p-baru" type="password" inputmode="numeric" autocomplete="new-password" required></label>
        <label class="f">Ulangi PIN baru<input id="p-ulang" type="password" inputmode="numeric" autocomplete="new-password" required></label>
      </div><div class="dlg-kaki">${wajib ? '<button type="button" class="btn" id="p-keluar">Keluar</button>' : '<button type="button" class="btn" data-tutup>Batal</button>'}<button class="btn utama">Simpan PIN</button></div></form>`);
    const pk = document.getElementById('p-keluar');
    if (pk) pk.onclick = () => { dlg.oncancel = null; dlg.close(); api('keluar').catch(() => { }); keluarLokal(); };
    document.getElementById('f-pin').onsubmit = async e => {
      e.preventDefault();
      try {
        const baru = document.getElementById('p-baru').value;
        if (baru !== document.getElementById('p-ulang').value) throw new Error('Ulangan PIN baru tidak sama.');
        await api('gantiPin', { pinLama: document.getElementById('p-lama').value, pinBaru: baru });
        st.pengguna.wajibGantiPin = false; dlg.oncancel = null; dlg.close(); toast('PIN berhasil diganti.');
        if (wajib) await masukAplikasi();
      } catch (err) { tampilGalat(err.message); }
    };
  }
  function dialogPengguna(u) {
    const baru = !u;
    u = u || { nama: '', login: '', peran: 'dosen', prodi: 'D3', aktif: true };
    bukaDialog(`${kepala(baru ? 'Tambah pengguna' : 'Ubah pengguna')}
      <form id="f-peng"><div class="dlg-isi">
        <div class="galat galat-dlg" hidden></div>
        <label class="f">Nama lengkap dengan gelar<input id="g-nama" maxlength="120" value="${esc(u.nama)}" required></label>
        <label class="f">ID pengguna <small>(NIDN untuk akun dosen, NIP untuk akun pejabat; tidak ditampilkan ke pengguna lain)</small><input id="g-login" maxlength="60" value="${esc(u.login)}" required autocomplete="off"></label>
        <label class="f">Peran<select id="g-peran">${Object.keys(PERAN).map(k => `<option value="${k}" ${k === u.peran ? 'selected' : ''}>${esc(PERAN[k])}</option>`).join('')}</select></label>
        <label class="f">Program studi<select id="g-prodi">${Object.keys(PRODI_U).map(k => `<option value="${k}" ${k === u.prodi ? 'selected' : ''}>${esc(PRODI_U[k])}</option>`).join('')}<option value="JUR" ${u.prodi === 'JUR' ? 'selected' : ''}>Lintas prodi (seluruh jurusan)</option></select></label>
        ${baru ? '' : `<label class="f" style="display:flex;gap:10px;align-items:center;font-weight:normal"><input id="g-aktif" type="checkbox" ${u.aktif ? 'checked' : ''} style="width:20px;height:20px;min-height:0;margin:0"> Akun aktif</label>`}
        ${baru ? `<div class="info">Akun baru memakai PIN awal ${INTI.PIN_AWAL}. Pengguna wajib menggantinya saat pertama masuk.</div>` : ''}
      </div><div class="dlg-kaki"><button type="button" class="btn" data-tutup>Batal</button><button class="btn utama">Simpan</button></div></form>`);
    const gp = document.getElementById('g-peran'), gd = document.getElementById('g-prodi');
    const sesuai = () => { if (INTI.PERAN_JURUSAN.includes(gp.value)) { gd.value = 'JUR'; gd.disabled = true; } else gd.disabled = false; };
    gp.onchange = sesuai; sesuai();
    document.getElementById('f-peng').onsubmit = async e => {
      e.preventDefault();
      try {
        const a = document.getElementById('g-aktif');
        const h = await api('simpanPengguna', { data: { id: u.id, nama: document.getElementById('g-nama').value, login: document.getElementById('g-login').value, peran: gp.value, prodi: gd.value, aktif: a ? a.checked : true } });
        if (h.pinAwal) dialogPinBaru(h.pengguna.nama, h.pengguna.login, h.pinAwal); else { dlg.close(); toast('Data pengguna tersimpan.'); }
        if (location.hash === '#pengguna') render();
      } catch (err) { tampilGalat(err.message); }
    };
  }
  function dialogPinBaru(nama, login, pin) {
    bukaDialog(`${kepala('PIN untuk ' + nama)}<div class="dlg-isi">
      <p style="margin-top:0">Sampaikan kepada yang bersangkutan. PIN awal wajib diganti saat pertama masuk.</p>
      <div class="info" style="font-size:18px">ID pengguna: <b>${esc(login)}</b><br>PIN awal: <b style="letter-spacing:3px">${esc(pin)}</b></div>
    </div><div class="dlg-kaki"><button class="btn" id="pin-salin">Salin</button><button class="btn utama" data-tutup>Selesai</button></div>`);
    document.getElementById('pin-salin').onclick = async () => {
      try { await navigator.clipboard.writeText(`ID pengguna: ${login}\nPIN awal: ${pin}`); toast('Tersalin.'); } catch (e) { toast('Salin manual dari kotak di atas.', true); }
    };
  }

  /* ---------- Rute ---------- */
  const VIEW = {
    beranda: [vBeranda, ikatBeranda], dokumen: [vDokumen, ikatDokumen],
    verifikasi: [vVerifikasi, ikatAksiDokumen], 'dokumen-saya': [vDokumenSaya, ikatAksiDokumen],
    pengguna: [vPengguna, ikatPengguna], panduan: [vPanduan, () => { }]
  };
  function render() {
    if (!st.pengguna) return halamanMasuk();
    let r = location.hash.slice(1);
    if (!VIEW[r] || (r === 'pengguna' && !st.hak.admin) || (r === 'verifikasi' && !st.hak.verifikator)) r = 'beranda';
    const y = window.scrollY;
    kerangka(VIEW[r][0](), r);
    VIEW[r][1]();
    if (render._r === r) window.scrollTo(0, y);
    render._r = r;
  }
  addEventListener('hashchange', () => { render._r = null; render(); window.scrollTo(0, 0); });

  (async function mulai() {
    if (!st.token) return halamanMasuk();
    try { await muatData(); render(); } catch (e) { if (st.pengguna == null && !dlg.open) halamanMasuk(); }
  })();
}
