(function () {
  'use strict';

  var sb = null;
  var sessionDatabaseProvider = null;
  var APP_SETTING = null;
  var MORNING_CUTOFF = '07:00';
  var CURRENT_USER = null;
  var STORAGE_BUCKET = (window.APP_CONFIG && window.APP_CONFIG.STORAGE_BUCKET) || 'selfie-absensi';
  var FOTO_BUCKET = (window.APP_CONFIG && window.APP_CONFIG.FOTO_BUCKET) || 'foto-siswa';
  var SCAN_SOUND_BUCKET = (window.APP_CONFIG && window.APP_CONFIG.SCAN_SOUND_BUCKET) || 'scan-sounds';

  var modeSiswa = 'masuk';
  var modeGuru = 'masuk';
  var html5Scanner = null;
  var jedaScan = false;
  var prosesScanKiosk = false;
  var prosesScanGuru = false;
  var guruStream = null;
  var gpsWatchId = null;
  var guruLat = null;
  var guruLng = null;
  var guruJarak = null;
  var guruKameraLiveSiap = false;
  var guruFallbackImg = null;
  var uploadFotoTargetSiswaId = null;

  var cacheJadwal = [];
  var cacheKelasJadwal = {};
  var cacheAllSiswa = [];
  var cacheAllGuru = [];
  var cacheLapGuru = [];
  var cacheLapSiswa = [];
  var guruWaliClassesCache = null;

  var DAYS_META = [
    { key: '1', short: 'Sen', full: 'Senin',  defAktif: true,  defMasuk: '07:30', defPulang: '14:00' },
    { key: '2', short: 'Sel', full: 'Selasa', defAktif: true,  defMasuk: '07:30', defPulang: '14:00' },
    { key: '3', short: 'Rab', full: 'Rabu',   defAktif: true,  defMasuk: '07:30', defPulang: '14:00' },
    { key: '4', short: 'Kam', full: 'Kamis',  defAktif: true,  defMasuk: '07:30', defPulang: '14:00' },
    { key: '5', short: 'Jum', full: 'Jumat',  defAktif: true,  defMasuk: '07:30', defPulang: '11:30' },
    { key: '6', short: 'Sab', full: 'Sabtu',  defAktif: true,  defMasuk: '07:30', defPulang: '13:00' },
    { key: '7', short: 'Min', full: 'Minggu', defAktif: false, defMasuk: '07:30', defPulang: '14:00' }
  ];

  // ==================== TOAST NOTIFICATION ENGINE ====================
  var TOAST_ICONS = {
    success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    warning: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    error:   '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    info:    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
  };

  var TOAST_TITLES = {
    success: 'Berhasil',
    warning: 'Perhatian',
    error: 'Terjadi Kesalahan',
    info: 'Informasi'
  };

  window.showToast = function (type, message, title, durationMs) {
    var container = document.getElementById('toastContainer');
    if (!container) return;
    var t = (type === 'success' || type === 'warning' || type === 'error' || type === 'info') ? type : 'info';
    var dur = durationMs || 3800;

    var item = document.createElement('div');
    item.className = 'toast-item toast-' + t;
    item.innerHTML =
      '<div class="toast-icon">' + TOAST_ICONS[t] + '</div>' +
      '<div class="toast-body">' +
        '<div class="toast-title">' + esc(title || TOAST_TITLES[t]) + '</div>' +
        '<div class="toast-msg">' + esc(message || '') + '</div>' +
      '</div>' +
      '<button type="button" class="toast-close" aria-label="Tutup">&times;</button>' +
      '<div class="toast-progress" style="animation-duration:' + dur + 'ms;"></div>';

    var closed = false;
    function dismiss() {
      if (closed) return;
      closed = true;
      item.classList.add('toast-leaving');
      setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 230);
    }

    item.querySelector('.toast-close').addEventListener('click', dismiss);
    container.appendChild(item);
    setTimeout(dismiss, dur);
  };

  // ==================== MODAL CONTROLS ====================
  window.openModal = function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('open');
  };

  window.closeModal = function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
  };

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach(function (m) {
        m.classList.remove('open');
      });
    }
  });

  // ==================== HELPERS ====================
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function todayISO(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function getDeviceTimestamp() {
    var d = new Date();
    var date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
    return date + 'T' + String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
  }

  function getTodayIsoDow() {
    var d = new Date().getDay(); // 0=Sun..6=Sat
    return d === 0 ? '7' : String(d);
  }

  function formatShortDate(iso) {
    var p = String(iso).split('-');
    return p.length === 3 ? (p[2] + '/' + p[1]) : iso;
  }

  function formatIndoDate(dateObj) {
    var bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    var d = dateObj || new Date();
    return d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
  }

  function getGreetingIndo() {
    var h = new Date().getHours();
    if (h >= 4 && h < 11) return 'Selamat Pagi';
    if (h >= 11 && h < 15) return 'Selamat Siang';
    if (h >= 15 && h < 18) return 'Selamat Sore';
    return 'Selamat Malam';
  }

  function getInitials(name) {
    var parts = String(name || '').trim().split(/\s+/);
    var out = '';
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) {
        out += parts[i].charAt(0).toUpperCase();
        if (out.length >= 2) break;
      }
    }
    return out || 'U';
  }

  function randomToken(prefix) {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < 8; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return (prefix || 'SISWA') + '-' + out;
  }

  function hitungJarakJS(lat1, lon1, lat2, lon2) {
    var R = 6371000;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  function playBeep(ok) {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = ok ? 'sine' : 'sawtooth';
      osc.frequency.value = ok ? 920 : 280;
      gain.gain.value = 0.16;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(function () { osc.stop(); ctx.close(); }, ok ? 140 : 280);
    } catch (e) {}
  }

  function scanSoundKey(kind) {
    return 'absensi_scan_sound_' + kind;
  }

  async function refreshScanSoundStatus() {
    if (sb) {
      try {
        var manifestUrl = sb.storage.from(SCAN_SOUND_BUCKET).getPublicUrl('manifest.json').data.publicUrl + '?t=' + Date.now();
        var manifestRes = await fetch(manifestUrl);
        if (manifestRes.ok) {
          var manifest = await manifestRes.json();
          ['success', 'failed', 'already'].forEach(function (kind) {
            if (manifest[kind]) localStorage.setItem(scanSoundKey(kind), manifest[kind]);
          });
        }
      } catch (e) {}
    }
    ['success', 'failed', 'already'].forEach(function (kind) {
      var el = document.getElementById('sound' + (kind.charAt(0).toUpperCase() + kind.slice(1)) + 'Status');
      if (!el) return;
      el.textContent = localStorage.getItem(scanSoundKey(kind)) ? 'Suara tersimpan di Supabase.' : 'Belum ada suara.';
    });
  }

  function playScanSound(kind) {
    var url = localStorage.getItem(scanSoundKey(kind));
    if (!url) {
      playBeep(kind === 'success');
      return;
    }
    try {
      var audio = new Audio(url);
      var playResult = audio.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(function () { playBeep(kind === 'success'); });
      }
    } catch (e) {
      playBeep(kind === 'success');
    }
  }

  window.uploadScanSound = async function (kind) {
    var inputMap = { success: 'soundSuccess', failed: 'soundFailed', already: 'soundAlready' };
    var input = document.getElementById(inputMap[kind]);
    if (!input || !input.files || !input.files.length) {
      window.showToast('warning', 'Pilih file suara terlebih dahulu.');
      return;
    }
    var file = input.files[0];
    var ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    var allowedExt = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'webm', 'mpeg', 'mp4'];
    var isAudio = (file.type && file.type.indexOf('audio/') === 0) || allowedExt.indexOf(ext) !== -1;
    if (!isAudio) {
      window.showToast('warning', 'File harus berupa audio (MP3, WAV, OGG, dan format audio lain).');
      return;
    }
    ext = ext || 'audio';
    var path = kind + '/current.' + ext;
    try {
      window.showToast('info', 'Mengunggah file suara ke Supabase...');
      var up = await sb.storage.from(SCAN_SOUND_BUCKET).upload(path, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true
      });
      if (up.error) throw up.error;
      var publicUrl = sb.storage.from(SCAN_SOUND_BUCKET).getPublicUrl(path).data.publicUrl + '?t=' + Date.now();
      localStorage.setItem(scanSoundKey(kind), publicUrl);
      var manifest = {};
      ['success', 'failed', 'already'].forEach(function (item) {
        manifest[item] = localStorage.getItem(scanSoundKey(item)) || '';
      });
      var manifestUp = await sb.storage.from(SCAN_SOUND_BUCKET).upload('manifest.json', new Blob([JSON.stringify(manifest)], { type: 'application/json' }), {
        contentType: 'application/json',
        upsert: true
      });
      if (manifestUp.error) {
        refreshScanSoundStatus();
        window.showToast('warning', 'Audio tersimpan, tetapi manifest gagal diperbarui: ' + manifestUp.error.message);
        return;
      }
      refreshScanSoundStatus();
      window.showToast('success', 'File suara tersimpan ke Supabase.', 'Suara Tersimpan');
    } catch (e) {
      var detail = e.message || e;
      window.showToast('error', 'Gagal mengunggah suara: ' + detail + '. Pastikan bucket scan-sounds sudah dibuat dan bersifat public dengan policy upload untuk anon.');
    }
  };

  function ucapkan(teks) {
    var chk = document.getElementById('chkSuaraSiswa');
    if (chk && !chk.checked) return;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(teks);
        u.lang = 'id-ID';
        u.rate = 1.05;
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }
  }

  function showNotif(elId, type, msg) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.className = 'alert alert-' + (type === 'success' ? 'success' : (type === 'warning' ? 'warning' : 'error'));
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function normalizeDetailHari(j) {
    var out = {};
    var src = (j && j.detail_hari && typeof j.detail_hari === 'object') ? j.detail_hari : null;
    var fallbackIn = j && j.jam_masuk ? String(j.jam_masuk).slice(0, 5) : '07:30';
    var fallbackOut = j && j.jam_pulang ? String(j.jam_pulang).slice(0, 5) : '14:00';
    var fallbackFri = j && j.jam_pulang_jumat ? String(j.jam_pulang_jumat).slice(0, 5) : fallbackOut;

    DAYS_META.forEach(function (d) {
      if (src && src[d.key]) {
        out[d.key] = {
          aktif: src[d.key].aktif !== false,
          masuk: String(src[d.key].masuk || fallbackIn).slice(0, 5),
          pulang: String(src[d.key].pulang || fallbackOut).slice(0, 5)
        };
      } else {
        out[d.key] = {
          aktif: d.defAktif,
          masuk: j ? fallbackIn : d.defMasuk,
          pulang: j ? (d.key === '5' ? fallbackFri : fallbackOut) : d.defPulang
        };
      }
    });
    return out;
  }

  function waktuMenit(value) {
    var parts = String(value || '').split(':');
    if (parts.length < 2) return null;
    var minutes = Number(parts[0]) * 60 + Number(parts[1]) + Number(parts[2] || 0) / 60;
    return isFinite(minutes) ? minutes : null;
  }

  function getBatasMasukPagi() {
    return MORNING_CUTOFF;
  }

  function getBatasMasukPagiMenit() {
    var minutes = waktuMenit(getBatasMasukPagi());
    if (minutes == null) throw new Error('Batas Masuk Pagi tidak valid.');
    return minutes;
  }

  function getKeteranganKetepatan(waktuMasuk) {
    var time = waktuMenit(waktuMasuk);
    if (time == null) return '-';
    var limit = getBatasMasukPagiMenit();
    return time <= limit ? 'Tepat Waktu' : 'Terlambat';
  }

  function getStatusKehadiranPagi(waktuMasuk) {
    return getKeteranganKetepatan(waktuMasuk) === 'Terlambat' ? 'Terlambat' : 'Hadir';
  }

  function getCatatanKehadiran(keterangan, status, ketepatan) {
    if (!keterangan || keterangan === status || keterangan === ketepatan) return '';
    return String(keterangan);
  }

  function syncBatasMasukPagiInputs(value) {
    ['lapGuruPagi', 'lapSiswaPagi'].forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.value = value;
    });
  }

  async function refreshBatasMasukPagi() {
    var res = await sb.from('pengaturan_sekolah')
      .select('batas_masuk_pagi')
      .limit(1)
      .maybeSingle();
    if (res.error) throw new Error('Gagal memuat Batas Masuk Pagi: ' + (res.error.message || res.error));
    if (res.data && res.data.batas_masuk_pagi) {
      MORNING_CUTOFF = String(res.data.batas_masuk_pagi).slice(0, 5);
      syncBatasMasukPagiInputs(MORNING_CUTOFF);
    }
  }

  window.simpanBatasMasukPagi = async function (laporan) {
    var input = document.getElementById(laporan === 'guru' ? 'lapGuruPagi' : 'lapSiswaPagi');
    var value = input && input.value;
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''))) {
      window.showToast('error', 'Isi Batas Masuk Pagi dengan waktu yang valid.');
      return;
    }
    if (!APP_SETTING || !APP_SETTING.id) {
      window.showToast('error', 'Pengaturan sekolah belum termuat. Muat ulang aplikasi lalu coba lagi.');
      return;
    }

    var res = await sb.from('pengaturan_sekolah')
      .update({ batas_masuk_pagi: value + ':00' })
      .eq('id', APP_SETTING.id);
    if (res.error) {
      window.showToast('error', 'Gagal menyimpan Batas Masuk Pagi: ' + (res.error.message || res.error));
      return;
    }

    MORNING_CUTOFF = value;
    APP_SETTING.batas_masuk_pagi = value + ':00';
    syncBatasMasukPagiInputs(value);
    window.showToast('success', 'Batas Masuk Pagi ' + value + ' berhasil disimpan dan digunakan untuk laporan serta presensi.', 'Pengaturan Disimpan');

    try {
      if (laporan === 'guru') await window.loadLaporanGuru();
      else await window.loadLaporanSiswa();
    } catch (err) {
      window.showToast('error', 'Batas tersimpan, tetapi laporan gagal diperbarui: ' + (err.message || err));
    }
  };

  function getTodaySlotForJadwal(j) {
    var dow = getTodayIsoDow();
    var det = normalizeDetailHari(j);
    var dayMeta = DAYS_META[parseInt(dow, 10) - 1] || DAYS_META[0];
    var slot = det[dow] || { aktif: true, masuk: '07:30', pulang: '14:00' };
    return { hari: dayMeta.full, aktif: slot.aktif, masuk: slot.masuk, pulang: slot.pulang };
  }

  function findJadwalById(id) {
    for (var i = 0; i < cacheJadwal.length; i++) {
      if (String(cacheJadwal[i].id) === String(id)) return cacheJadwal[i];
    }
    return null;
  }

  function getJadwalNamaForKelas(kelas) {
    var kj = cacheKelasJadwal[kelas];
    if (kj) {
      var j = findJadwalById(kj.jadwal_id);
      if (j) return j.nama_jadwal;
    }
    return cacheJadwal.length ? cacheJadwal[0].nama_jadwal : 'Reguler';
  }

  function getEffectiveJadwalForGuru(guruObj) {
    var jid = (guruObj && guruObj.jadwal_id) || (APP_SETTING && APP_SETTING.default_jadwal_guru_id);
    var j = findJadwalById(jid);
    if (!j && cacheJadwal.length) j = cacheJadwal[0];
    return j;
  }

  function compressImageFile(file, maxW, maxH, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var w = img.width, h = img.height;
          var ratio = Math.min(maxW / w, maxH / h, 1);
          var tw = Math.max(1, Math.round(w * ratio));
          var th = Math.max(1, Math.round(h * ratio));
          var cv = document.createElement('canvas');
          cv.width = tw;
          cv.height = th;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);
          var dataUrl = cv.toDataURL('image/jpeg', quality || 0.8);
          cv.toBlob(function (blob) { resolve({ blob: blob, dataUrl: dataUrl }); }, 'image/jpeg', quality || 0.8);
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadToBucketOrFallback(bucket, path, blob, fallbackDataUrl) {
    try {
      var up = await sb.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      if (up.error) throw up.error;
      return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl + '?t=' + Date.now();
    } catch (e) {
      return fallbackDataUrl;
    }
  }

  function getSavedCredentials() {
    var cfgUrl = (window.APP_CONFIG && window.APP_CONFIG.SUPABASE_URL) || '';
    var cfgKey = (window.APP_CONFIG && window.APP_CONFIG.SUPABASE_ANON_KEY) || '';
    var lsUrl = localStorage.getItem('absensi_supa_url') || '';
    var lsKey = localStorage.getItem('absensi_supa_key') || '';
    var validCfgUrl = cfgUrl && cfgUrl.indexOf('GANTI-') === -1 ? cfgUrl : '';
    var validCfgKey = cfgKey && cfgKey.indexOf('GANTI-') === -1 ? cfgKey : '';
    var url = lsUrl || validCfgUrl;
    var key = lsKey || validCfgKey;
    return { url: url.trim(), key: key.trim() };
  }

  function getDatabaseProvider() {
    if (sessionDatabaseProvider === 'mysql' || sessionDatabaseProvider === 'supabase') {
      return sessionDatabaseProvider;
    }
    var mysqlDefaultMigration = 'absensi_default_mysql_v1';
    if (!localStorage.getItem(mysqlDefaultMigration)) {
      localStorage.setItem('absensi_database_provider', 'mysql');
      localStorage.setItem(mysqlDefaultMigration, '1');
    }
    var provider = localStorage.getItem('absensi_database_provider');
    if (provider !== 'mysql' && provider !== 'supabase') {
      provider = 'mysql';
      localStorage.setItem('absensi_database_provider', provider);
    }
    return provider;
  }

  async function readDatabaseDefault(client, label, failures) {
    try {
      var res = await client.from('app_preferences')
        .select('provider, updated_at')
        .eq('id', 'database_default')
        .maybeSingle();
      if (res.error) throw new Error(res.error.message || 'Gagal membaca preferensi database.');
      if (!res.data || (res.data.provider !== 'mysql' && res.data.provider !== 'supabase')) return null;
      return { provider: res.data.provider, updatedAt: Date.parse(res.data.updated_at) || 0 };
    } catch (err) {
      failures.push(label + ': ' + (err && err.message ? err.message : String(err)));
      return null;
    }
  }

  async function restoreDatabaseDefault() {
    if (localStorage.getItem('absensi_database_provider_default_enabled') === '1') return;

    var failures = [];
    var clients = [{
      label: 'MySQL',
      client: window.createMysqlClient(localStorage.getItem('absensi_mysql_api') || 'api/mysql.php')
    }];
    var creds = getSavedCredentials();
    if (creds.url && creds.key && window.supabase) {
      try {
        clients.push({
          label: 'Supabase',
          client: window.supabase.createClient(creds.url, creds.key)
        });
      } catch (err) {
        failures.push('Supabase: ' + (err && err.message ? err.message : String(err)));
      }
    }

    var preferences = await Promise.all(clients.map(function (entry) {
      return readDatabaseDefault(entry.client, entry.label, failures);
    }));
    var saved = preferences.filter(Boolean).sort(function (a, b) { return b.updatedAt - a.updatedAt; })[0];
    if (saved) {
      localStorage.setItem('absensi_database_provider', saved.provider);
      localStorage.setItem('absensi_database_provider_default_enabled', '1');
      document.getElementById('databaseProviderDefault').checked = true;
    }
    if (failures.length) {
      var warning = saved
        ? 'Preferensi ' + saved.provider + ' dipakai, tetapi database lain gagal diperiksa. '
        : 'Preferensi default lintas perangkat tidak dapat dibaca. ';
      window.showToast('warning', warning + failures.join(' • '), 'Preferensi Database');
    }
  }

  async function saveDatabaseDefault(provider) {
    var res = await sb.rpc('rpc_save_database_default', { p_provider: provider });
    if (res.error) throw new Error(res.error.message || 'Gagal menyimpan preferensi database.');
    if (!res.data || res.data.status !== 'success') {
      throw new Error((res.data && res.data.message) || 'Database tidak mengonfirmasi penyimpanan preferensi.');
    }
  }

  function updateDatabaseProviderStatus() {
    var provider = getDatabaseProvider();
    var providerLabel = provider === 'mysql' ? 'MySQL XAMPP' : 'Supabase Cloud';
    var loginStatus = document.getElementById('loginDatabaseStatus');
    if (loginStatus) {
      loginStatus.innerHTML = '<span class="dot-live"></span> Absen Smart v2.0 • ' + providerLabel;
    }
    var sidebarStatus = document.getElementById('sideDatabaseStatus');
    if (sidebarStatus) {
      sidebarStatus.innerHTML = '<span class="dot-live"></span> v2.0 • ' + (provider === 'mysql' ? 'MySQL XAMPP' : 'Supabase');
    }
  }

  function initSupabaseClient() {
    var provider = getDatabaseProvider();
    if (provider === 'mysql') {
      var mysqlUrl = localStorage.getItem('absensi_mysql_api') || 'api/mysql.php';
      sb = window.createMysqlClient(mysqlUrl);
      return true;
    }
    var creds = getSavedCredentials();
    if (!creds.url || !creds.key) return false;
    localStorage.setItem('absensi_supa_url', creds.url);
    localStorage.setItem('absensi_supa_key', creds.key);
    sb = window.supabase.createClient(creds.url, creds.key);
    return true;
  }

  // ==================== UI SHELL CONTROLS ====================
  window.toggleSidebar = function (open) {
    var el = document.getElementById('appSidebar');
    var bd = document.getElementById('sidebarBackdrop');
    if (!el || !bd) return;
    if (open) { el.classList.add('open'); bd.classList.add('open'); }
    else { el.classList.remove('open'); bd.classList.remove('open'); }
  };

  window.toggleTheme = function () {
    var html = document.documentElement;
    var next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    try { localStorage.setItem('absensi_theme', next); } catch (e) {}
  };

  window.openFotoModal = function (src, title) {
    document.getElementById('globalFotoTitle').textContent = title || 'Pratinjau Foto';
    document.getElementById('globalFotoImg').src = src;
    window.openModal('globalFotoModal');
  };

  window.closeFotoModal = function () {
    window.closeModal('globalFotoModal');
  };

  window.copyAppLink = function (btn) {
    var txt = document.getElementById('txtAppLink').textContent;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(txt).then(function () {
        var prev = btn.textContent;
        btn.textContent = 'Tersalin!';
        window.showToast('info', 'Tautan aplikasi berhasil disalin ke clipboard.', 'Disalin');
        setTimeout(function () { btn.textContent = prev; }, 1500);
      });
    }
  };

  function startClocks() {
    function tick() {
      var str = new Date().toLocaleTimeString('id-ID', { hour12: false });
      document.querySelectorAll('.live-clock').forEach(function (el) { el.textContent = str; });
    }
    tick();
    setInterval(tick, 1000);
  }

  function stopScannerSiswa() {
    if (html5Scanner) {
      try { html5Scanner.clear(); } catch (e) {}
      html5Scanner = null;
    }
  }

  function stopGuruSensors() {
    if (guruStream) {
      guruStream.getTracks().forEach(function (t) { t.stop(); });
      guruStream = null;
    }
    if (gpsWatchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
    guruLat = null;
    guruLng = null;
    guruJarak = null;
    guruKameraLiveSiap = false;
  }

  function setGuruGpsEnabled(enabled) {
    var box = document.getElementById('boxGpsGuru');
    if (!enabled) {
      if (gpsWatchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchId);
        gpsWatchId = null;
      }
      guruLat = null;
      guruLng = null;
      guruJarak = null;
      box.className = 'alert alert-info';
      box.textContent = 'GPS dan radius tidak digunakan untuk presensi Sakit/Izin.';
      updateGuruBtnState();
      return;
    }

    if (gpsWatchId !== null || !('geolocation' in navigator)) return;
    box.className = 'alert alert-info';
    box.textContent = 'Mencari titik lokasi GPS perangkat... Pastikan izin lokasi aktif.';
    gpsWatchId = navigator.geolocation.watchPosition(
      function (pos) {
        if (modeGuru === 'masuk'
          && (document.getElementById('chkSakitGuru').checked || document.getElementById('chkIzinGuru').checked)) return;
        guruLat = pos.coords.latitude;
        guruLng = pos.coords.longitude;
        var acc = Math.round(pos.coords.accuracy);
        var maxRad = (APP_SETTING && APP_SETTING.radius_meter) || 100;
        guruJarak = hitungJarakJS(APP_SETTING.latitude, APP_SETTING.longitude, guruLat, guruLng);

        if (guruJarak <= maxRad) {
          box.className = 'alert alert-success';
          box.innerHTML = '<div><strong>GPS Valid:</strong> Dalam radius sekolah (' + guruJarak + ' m / batas ' + maxRad + ' m, akurasi ±' + acc + 'm).</div>';
        } else {
          box.className = 'alert alert-warning';
          box.innerHTML = '<div><strong>Di Luar Radius:</strong> Jarak Anda ' + guruJarak + ' m dari sekolah (batas ' + maxRad + ' m, akurasi ±' + acc + 'm).</div>';
        }
        updateGuruBtnState();
      },
      function () {
        box.className = 'alert alert-error';
        box.textContent = 'Gagal membaca GPS. Aktifkan lokasi perangkat lalu muat ulang.';
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  }

  var NAV_ICONS = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    siswa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>',
    guru: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
    'laporan-guru': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    'laporan-siswa': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
    'rekap-kehadiran': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',
    jadwal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    kartu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    'kartu-guru': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2"/><path d="M12 10h7M12 14h5"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3 1.2 0 2.3-.1 3.3-.3"/><path d="m16 18 2 2 4-4"/></svg>',
    apk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>'
  };
  NAV_ICONS['kehadiran-guru'] = NAV_ICONS['rekap-kehadiran'];

  var VIEW_TITLES = {
    dashboard: 'Dashboard Overview',
    siswa: 'Scan QR Guru & Siswa',
    guru: 'Absensi GPS & Selfie Guru',
    'laporan-guru': 'Laporan Absensi Guru',
    'laporan-siswa': 'Laporan Absensi Siswa',
    'rekap-kehadiran': 'Rekap Kehadiran',
    'kehadiran-guru': 'Kehadiran Guru',
    jadwal: 'Kelola Jadwal Kustom',
    admin: 'Panel Administrator',
    kartu: 'Cetak Kartu Pelajar Landscape',
    'kartu-guru': 'Cetak Kartu Absensi Guru'
  };

  function renderSidebar(activeView) {
    if (!CURRENT_USER) return;
    document.getElementById('sideSchoolName').textContent = (APP_SETTING && APP_SETTING.nama_sekolah) || 'Absen Smart';
    updateDatabaseProviderStatus();
    if (APP_SETTING && APP_SETTING.logo_url) {
      document.getElementById('sideLogoWrap').innerHTML = '<img src="' + esc(APP_SETTING.logo_url) + '" alt="Logo" style="width:100%;height:100%;object-fit:cover;">';
    }
    document.getElementById('sideAvatar').textContent = getInitials(CURRENT_USER.nama_lengkap);
    document.getElementById('sideUserName').textContent = CURRENT_USER.nama_lengkap;
    document.getElementById('sideUserRole').textContent = CURRENT_USER.role + ' • ' + CURRENT_USER.username;
    document.getElementById('topbarTitle').textContent = VIEW_TITLES[activeView] || 'Dashboard';

    var role = String(CURRENT_USER.role || '').trim().toLowerCase();
    function navBtn(id, label) {
      return '<button type="button" class="nav-item nav-item-btn ' + (activeView === id ? 'active' : '') + '" onclick="navigate(\'' + id + '\')">' + NAV_ICONS[id] + '<span>' + label + '</span></button>';
    }

    var html = '<div class="nav-section-label">Menu Utama</div>';
    html += navBtn('dashboard', 'Dashboard');
    if (role === 'admin' || role === 'guru') html += navBtn('guru', 'Absen GPS & Selfie');
    if (role === 'admin') html += navBtn('siswa', 'Scan Barcode Guru & Siswa');

    html += '<div class="nav-section-label">Laporan &amp; Cetak</div>';
    html += navBtn('laporan-guru', 'Laporan Guru');
    if (role !== 'guru') html += navBtn('laporan-siswa', 'Laporan Siswa');
    if (role === 'admin') html += navBtn('kehadiran-guru', 'Rekap Kehadiran Guru');
    if (role === 'admin' || role === 'piket' || role === 'guru') html += navBtn('rekap-kehadiran', 'Rekap Kehadiran Siswa');

    if (role === 'admin') {
      html += '<div class="nav-section-label">Administrasi</div>';
      html += navBtn('admin', 'Panel Admin');
      html += navBtn('jadwal', 'Jadwal Kustom');
      html += navBtn('kartu-guru', 'Kartu Guru');
      html += navBtn('kartu', 'Kartu Pelajar');

      html += '<a class="nav-item nav-item-btn" href="downloads/AbsenSmart.apk" download="AbsenSmart.apk">' + NAV_ICONS.apk + '<span>Download APK</span></a>';
      html += '<button type="button" class="nav-item nav-item-btn" onclick="bukaModalBackupRestore()">' + NAV_ICONS.backup + '<span>BakUp / Restore</span></button>';
    }
    document.getElementById('sidebarNav').innerHTML = html;
  }

  async function loadSettingAndSchedules() {
    if (!sb) return;
    var [resSet, resJad, resKJ] = await Promise.all([
      sb.from('pengaturan_sekolah').select('*').limit(1).maybeSingle(),
      sb.from('jadwal').select('*').order('id', { ascending: true }),
      sb.from('kelas_jadwal').select('*').order('kelas', { ascending: true })
    ]);
    if (resSet.error) throw new Error(resSet.error.message || 'Gagal membaca pengaturan sekolah.');
    if (resJad.error) throw new Error(resJad.error.message || 'Gagal membaca jadwal.');
    if (resKJ.error) throw new Error(resKJ.error.message || 'Gagal membaca jadwal kelas.');
    if (resSet.data) {
      APP_SETTING = resSet.data;
      MORNING_CUTOFF = String(APP_SETTING.batas_masuk_pagi || '07:00').slice(0, 5);
      syncBatasMasukPagiInputs(MORNING_CUTOFF);
      document.title = APP_SETTING.nama_sekolah + ' — Absen Smart v2.0';
      var lsn = document.getElementById('loginSchoolName');
      if (lsn) lsn.textContent = APP_SETTING.nama_sekolah;
      var lhm = document.getElementById('loginHeroMeta');
      if (lhm) {
        lhm.innerHTML = 'Tahun Ajaran: <strong>' + esc(APP_SETTING.tahun_ajaran || '2026/2027') + '</strong> &bull; Radius GPS: <strong>' + (APP_SETTING.radius_meter || 100) + 'm</strong>';
      }
    }
    cacheJadwal = resJad.data || [];
    cacheKelasJadwal = {};
    (resKJ.data || []).forEach(function (r) { cacheKelasJadwal[r.kelas] = r; });
  }

  window.navigate = async function (viewName) {
    stopScannerSiswa();
    stopGuruSensors();
    toggleSidebar(false);

    var sSetup = document.getElementById('screen-setup');
    var sLogin = document.getElementById('screen-login');
    var shell = document.getElementById('appShell');

    sSetup.classList.add('hidden');
    sLogin.classList.add('hidden');
    shell.classList.add('hidden');

    if (!sb || viewName === 'setup') {
      sSetup.classList.remove('hidden');
      return;
    }

    if (!CURRENT_USER || viewName === 'login') {
      sLogin.classList.remove('hidden');
      return;
    }
    var role = String(CURRENT_USER.role || '').trim().toLowerCase();
    if ((viewName === 'kehadiran-guru' || viewName === 'siswa') && role !== 'admin') viewName = 'dashboard';

    shell.classList.remove('hidden');
    ['dashboard', 'siswa', 'guru', 'laporan-guru', 'laporan-siswa', 'rekap-kehadiran', 'kehadiran-guru', 'jadwal', 'admin', 'kartu', 'kartu-guru'].forEach(function (v) {
      var el = document.getElementById('view-' + v);
      if (el) el.classList.add('hidden');
    });

    renderSidebar(viewName);
    var target = document.getElementById('view-' + viewName);
    if (target) target.classList.remove('hidden');

    if (viewName === 'dashboard') await loadDashboard();
    else if (viewName === 'siswa') await initViewSiswa();
    else if (viewName === 'guru') await initViewGuru();
    else if (viewName === 'laporan-guru') await initViewLaporanGuru();
    else if (viewName === 'laporan-siswa') await initViewLaporanSiswa();
    else if (viewName === 'rekap-kehadiran') await initViewRekapKehadiran();
    else if (viewName === 'kehadiran-guru') await initViewKehadiranGuru();
    else if (viewName === 'jadwal') await initViewJadwal();
    else if (viewName === 'admin') await initViewAdmin();
    else if (viewName === 'kartu') await initViewKartu();
    else if (viewName === 'kartu-guru') await initViewKartuGuru();
  };

  window.bukaModalSetup = function () {
    var creds = getSavedCredentials();
    document.getElementById('setupUrl').value = creds.url;
    document.getElementById('setupKey').value = creds.key;
    navigate('setup');
  };

  window.logoutApp = function () {
    localStorage.removeItem('absensi_supa_user');
    CURRENT_USER = null;
    guruWaliClassesCache = null;
    window.showToast('info', 'Anda telah keluar dari sesi aplikasi.', 'Logout');
    navigate('login');
  };

  // ==================== DASHBOARD ANALITIK ====================
  async function loadDashboard() {
    await loadSettingAndSchedules();
    renderSidebar('dashboard');
    var today = todayISO();
    var start7 = todayISO(-6);

    document.getElementById('dashEyebrow').textContent = '📅 ' + formatIndoDate(new Date()) + ' • Absen Smart v2.0';
    document.getElementById('dashWelcome').textContent = getGreetingIndo() + ', ' + CURRENT_USER.nama_lengkap;

    var defJad = findJadwalById(APP_SETTING && APP_SETTING.default_jadwal_guru_id) || cacheJadwal[0];
    var todaySlot = defJad ? getTodaySlotForJadwal(defJad) : null;
    document.getElementById('dashHeroMeta').innerHTML =
      '<span class="hero-chip">🗓️ Default Guru: <strong>' + esc(defJad ? defJad.nama_jadwal : 'Reguler') + '</strong>' + (todaySlot ? ' (' + (todaySlot.aktif ? (todaySlot.masuk + '–' + todaySlot.pulang) : 'Libur') + ')' : '') + '</span>' +
      '<span class="hero-chip">📍 Radius GPS: <strong>' + ((APP_SETTING && APP_SETTING.radius_meter) || 100) + 'm</strong></span>' +
      '<span class="hero-chip">📚 TA: <strong>' + esc((APP_SETTING && APP_SETTING.tahun_ajaran) || '2026/2027') + '</strong></span>' +
      '<span class="hero-chip">🌐 Zona: <strong>' + esc((APP_SETTING && APP_SETTING.zona_waktu) || 'Asia/Jakarta') + '</strong></span>';

    var role = String(CURRENT_USER.role || '').trim().toLowerCase();
    var actBtns = [];
    if (role === 'admin') actBtns.push('<button type="button" class="btn btn-white" onclick="navigate(\'siswa\')">📷 Scan Siswa</button>');
    if (role === 'admin' || role === 'guru') actBtns.push('<button type="button" class="btn btn-glass" onclick="navigate(\'guru\')">📍 Absen Guru</button>');
    document.getElementById('dashHeroActions').innerHTML = actBtns.join('');

    var [rS, rG, rAS7, rAG7] = await Promise.all([
      sb.from('siswa').select('*', { count: 'exact', head: true }),
      sb.from('guru').select('*', { count: 'exact', head: true }),
      sb.from('absensi_siswa').select('tanggal, waktu_masuk, status, jadwal_nama, siswa(nama, kelas)').gte('tanggal', start7).lte('tanggal', today),
      sb.from('absensi_guru').select('tanggal, waktu_masuk, waktu_pulang, status, jadwal_nama, guru(nama, jabatan)').gte('tanggal', start7).lte('tanggal', today)
    ]);

    var totalSiswa = rS.count || 0;
    var totalGuru = rG.count || 0;
    var absS7 = rAS7.data || [];
    var absG7 = rAG7.data || [];

    var todayS = absS7.filter(function (x) { return x.tanggal === today; });
    var todayG = absG7.filter(function (x) { return x.tanggal === today; });

    var hadirSiswa = todayS.filter(function (x) { return x.status === 'Hadir' || x.status === 'Terlambat'; }).length;
    var telatSiswa = todayS.filter(function (x) { return x.status === 'Terlambat'; }).length;
    var hadirGuru = todayG.filter(function (x) { return x.status === 'Hadir' || x.status === 'Terlambat' || x.status === 'Dinas Luar'; }).length;
    var telatGuru = todayG.filter(function (x) { return x.status === 'Terlambat'; }).length;

    var pctSiswa = totalSiswa > 0 ? Math.round((hadirSiswa / totalSiswa) * 100) : 0;
    var pctGuru = totalGuru > 0 ? Math.round((hadirGuru / totalGuru) * 100) : 0;
    var totalTelat = telatSiswa + telatGuru;
    var belumSiswa = Math.max(0, totalSiswa - hadirSiswa);
    var pctBelum = totalSiswa > 0 ? Math.round((belumSiswa / totalSiswa) * 100) : 0;
    var pctTelat = (hadirSiswa + hadirGuru) > 0 ? Math.min(100, Math.round((totalTelat / (hadirSiswa + hadirGuru)) * 100)) : 0;

    document.getElementById('statTotalSiswa').textContent = totalSiswa;
    document.getElementById('statHadirSiswa').textContent = hadirSiswa;
    document.getElementById('barPctSiswa').style.width = pctSiswa + '%';
    document.getElementById('txtPctSiswa').textContent = pctSiswa + '%';

    document.getElementById('statTotalGuru').textContent = totalGuru;
    document.getElementById('statHadirGuru').textContent = hadirGuru;
    document.getElementById('barPctGuru').style.width = pctGuru + '%';
    document.getElementById('txtPctGuru').textContent = pctGuru + '%';

    document.getElementById('statTerlambat').textContent = totalTelat;
    document.getElementById('statTelatSiswa').textContent = telatSiswa;
    document.getElementById('statTelatGuru').textContent = telatGuru;
    document.getElementById('barPctTelat').style.width = pctTelat + '%';

    document.getElementById('statTotalJadwal').textContent = cacheJadwal.length;
    document.getElementById('statBelumSiswa').textContent = belumSiswa;
    document.getElementById('barPctBelum').style.width = pctBelum + '%';
    document.getElementById('txtPctBelum').textContent = pctBelum + '%';

    var days = [];
    var maxVal = 1;
    for (var i = -6; i <= 0; i++) {
      var dIso = todayISO(i);
      var sC = absS7.filter(function (x) { return x.tanggal === dIso && (x.status === 'Hadir' || x.status === 'Terlambat'); }).length;
      var gC = absG7.filter(function (x) { return x.tanggal === dIso && (x.status === 'Hadir' || x.status === 'Terlambat' || x.status === 'Dinas Luar'); }).length;
      if (sC > maxVal) maxVal = sC;
      if (gC > maxVal) maxVal = gC;
      days.push({ iso: dIso, lbl: formatShortDate(dIso), s: sC, g: gC });
    }
    document.getElementById('dashBarChart').innerHTML = days.map(function (d) {
      var hS = Math.max(4, Math.round((d.s / maxVal) * 130));
      var hG = Math.max(4, Math.round((d.g / maxVal) * 130));
      return '<div class="bar-col" title="' + d.iso + ': Siswa ' + d.s + ', Guru ' + d.g + '">' +
        '<div style="font-size:10.5px;color:var(--text-muted);font-weight:700;">' + d.s + '/' + d.g + '</div>' +
        '<div class="bar-pair"><div class="bar-stick siswa" style="height:' + hS + 'px;"></div><div class="bar-stick guru" style="height:' + hG + 'px;"></div></div>' +
        '<div class="bar-label">' + d.lbl + '</div></div>';
    }).join('');

    var feed = [];
    todayG.forEach(function (g) {
      var obj = g.guru || {};
      feed.push({ nama: obj.nama || 'Guru', sub: (g.jadwal_nama || obj.jabatan || ''), jam: g.waktu_masuk || g.waktu_pulang || '', status: g.status, tipe: 'Guru' });
    });
    todayS.forEach(function (s) {
      var obj = s.siswa || {};
      feed.push({ nama: obj.nama || 'Siswa', sub: (obj.kelas || '') + (s.jadwal_nama ? ' • ' + s.jadwal_nama : ''), jam: s.waktu_masuk || '', status: s.status, tipe: 'Siswa' });
    });
    feed.sort(function (a, b) { return String(b.jam).localeCompare(String(a.jam)); });
    feed = feed.slice(0, 7);

    var feedEl = document.getElementById('dashFeedList');
    if (!feed.length) {
      feedEl.innerHTML = '<div style="text-align:center;padding:30px 12px;color:var(--text-muted);font-size:13.5px;">Belum ada aktivitas absensi hari ini.</div>';
    } else {
      feedEl.innerHTML = feed.map(function (f) {
        var bCls = f.status === 'Terlambat' ? 'badge-warning' : (f.status === 'Dinas Luar' ? 'badge-info' : 'badge-success');
        var grad = f.tipe === 'Guru' ? 'linear-gradient(135deg,#10b981,#0ea5e9)' : 'linear-gradient(135deg,#6366f1,#3b82f6)';
        return '<div class="feed-item">' +
          '<div class="avatar avatar-sm" style="background:' + grad + ';">' + esc(getInitials(f.nama)) + '</div>' +
          '<div class="feed-body"><div class="feed-name">' + esc(f.nama) + '</div><div class="feed-meta">' + esc(f.tipe) + ' &bull; ' + esc(f.sub) + ' &bull; ' + esc(f.jam) + '</div></div>' +
          '<span class="badge ' + bCls + '">' + esc(f.status) + '</span></div>';
      }).join('');
    }

    var totalAll = totalSiswa + totalGuru;
    var hadirAll = hadirSiswa + hadirGuru;
    var pctAll = totalAll > 0 ? Math.round((hadirAll / totalAll) * 100) : 0;
    var circ = 2 * Math.PI * 56;
    document.getElementById('donutArc').setAttribute('stroke-dashoffset', (circ * (1 - pctAll / 100)).toFixed(2));
    document.getElementById('donutPctText').textContent = pctAll + '%';
    document.getElementById('donutTepat').textContent = Math.max(0, hadirAll - totalTelat);
    document.getElementById('donutTelat').textContent = totalTelat;
    document.getElementById('donutBelum').textContent = Math.max(0, totalAll - hadirAll);

    var appUrl = window.location.href.split('#')[0].split('?')[0];
    document.getElementById('txtAppLink').textContent = appUrl;
    var qrBox = document.getElementById('qrAppLinkBox');
    if (window.OfflineCodes && appUrl.length <= 42) {
      OfflineCodes.renderQR(qrBox, appUrl, 114);
    } else {
      qrBox.innerHTML = '<div style="width:114px;height:114px;display:flex;align-items:center;justify-content:center;font-size:11px;color:#64748b;text-align:center;padding:8px;">Salin URL di samping</div>';
    }
  }

  // ==================== SCANNER GURU & SISWA ====================
  async function kirimTokenGuru(nip, options) {
    var scanOptions = options || {};
    var normalizedNip = String(nip || '').trim();
    if (!normalizedNip) return;
    if (prosesScanGuru) {
      showNotif(scanOptions.notificationId || 'notifSiswa', 'warning', 'Scan sebelumnya masih diproses. Tunggu hingga selesai.');
      return;
    }
    prosesScanGuru = true;
    var scanMode = scanOptions.mode || 'masuk';
    var selectedStatus = scanOptions.status || (scanMode === 'masuk' ? getSelectedStatus('statusScanSiswa') : 'Hadir');
    var notificationId = scanOptions.notificationId || 'notifSiswa';
    var scanSoundPlayed = false;
    var scanAccepted = false;
    var deviceTimestamp;
    showNotif(notificationId, 'warning', 'Barcode guru terbaca. Sedang menyimpan kehadiran...');
    try {
      await refreshBatasMasukPagi();
      deviceTimestamp = getDeviceTimestamp();
      var res = await sb.rpc('rpc_absen_guru_barcode', {
        p_nip: normalizedNip,
        p_mode: scanMode,
        p_device_timestamp: deviceTimestamp,
        p_batas_masuk_pagi: getBatasMasukPagi()
      });
      if (res.error) throw res.error;
      var result = res.data || {};
      var message = result.message || 'Absensi barcode guru diproses.';
      scanAccepted = result.status === 'success';
      playScanSound(result.status === 'success' ? 'success' : 'failed');
      scanSoundPlayed = true;
      if (result.status === 'success') {
        if (scanMode === 'masuk') {
          if (!result.guru || !result.guru.id) throw new Error('Data guru dari hasil scan tidak ditemukan.');
          var attendanceStatus = selectedStatus === 'Hadir'
            ? getStatusKehadiranPagi(deviceTimestamp.slice(11))
            : selectedStatus;
          await applyStatusScanGuru(result.guru.id, attendanceStatus, deviceTimestamp.slice(0, 10));
          if (selectedStatus !== 'Hadir') {
            message += ' • Status manual: ' + selectedStatus;
          } else {
            message += ' • ' + getKeteranganKetepatan(deviceTimestamp.slice(11));
          }
        }
      }
      showNotif(notificationId, result.status || 'error', message);
      window.showToast(result.status || 'error', message, result.status === 'success' ? 'Kehadiran Tercatat' : 'Scan Guru');
    } catch (err) {
      var errorMessage = scanAccepted
        ? 'Kehadiran guru sudah tercatat, tetapi proses lanjutan gagal: ' + (err.message || err)
        : 'Gagal memproses barcode guru: ' + (err.message || err);
      showNotif(notificationId, 'error', errorMessage);
      window.showToast('error', errorMessage);
      if (!scanSoundPlayed) playScanSound('failed');
    } finally {
      prosesScanGuru = false;
    }
  }

  window.setModeSiswa = function (m) {
    modeSiswa = m === 'pulang' ? 'pulang' : 'masuk';
    document.getElementById('btnSiswaMasuk').className = 'mode-btn' + (modeSiswa === 'masuk' ? ' active-masuk' : '');
    document.getElementById('btnSiswaPulang').className = 'mode-btn' + (modeSiswa === 'pulang' ? ' active-pulang' : '');
    updateStatusScanVisibility('fieldsetStatusScanSiswa', modeSiswa === 'masuk');
    document.getElementById('inputBarcodeSiswa').focus();
  };

  async function loadRiwayatScanHariIni() {
    var today = todayISO();
    var res = await sb
      .from('absensi_siswa')
      .select('id, tanggal, waktu_masuk, waktu_pulang, status, jadwal_nama, siswa(nama, kelas)')
      .eq('tanggal', today)
      .order('id', { ascending: false })
      .limit(25);
    if (res.error) throw new Error(res.error.message || String(res.error));

    var rows = res.data || [];
    var cM = 0, cT = 0, cP = 0;
    rows.forEach(function (r) {
      if (r.waktu_masuk) cM++;
      if (r.status === 'Terlambat') cT++;
      if (r.waktu_pulang) cP++;
    });
    document.getElementById('pillSiswaMasuk').textContent = cM;
    document.getElementById('pillSiswaTelat').textContent = cT;
    document.getElementById('pillSiswaPulang').textContent = cP;

    var tbody = document.getElementById('tbodyScanHariIni');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:26px;">Belum ada scan hari ini.</td></tr>';
      syncSelectAllScan('selectAllScanSiswa', 'scanSiswaAttendance');
      return;
    }
    tbody.innerHTML = rows.map(function (r) {
      var s = r.siswa || {};
      var bCls = r.status === 'Terlambat' ? 'badge-warning' : 'badge-success';
      var ketepatan = getKeteranganKetepatan(r.waktu_masuk);
      return '<tr><td><input type="checkbox" name="scanSiswaAttendance" value="' + esc(r.id) + '" aria-label="Pilih kehadiran ' + esc(s.nama || 'Siswa') + '" onchange="syncSelectAllScanSiswa()"></td><td><strong>' + esc(s.nama) + '</strong><br><small style="color:var(--text-muted);">' + esc(s.kelas) + '</small></td><td><span class="schedule-pill">' + esc(r.jadwal_nama || '-') + '</span></td><td>' + esc(r.waktu_masuk || '-') + '</td><td>' + esc(r.waktu_pulang || '-') + '</td><td><span class="badge ' + bCls + '">' + esc(r.status) + '</span></td><td>' + esc(ketepatan) + '</td></tr>';
    }).join('');
    syncSelectAllScan('selectAllScanSiswa', 'scanSiswaAttendance');
  }

  function syncSelectAllScan(masterId, itemName) {
    var master = document.getElementById(masterId);
    var items = Array.from(document.querySelectorAll('input[name="' + itemName + '"]'));
    var selectedCount = items.filter(function (item) { return item.checked; }).length;
    master.checked = items.length > 0 && selectedCount === items.length;
    master.indeterminate = selectedCount > 0 && selectedCount < items.length;
  }

  function pilihSemuaScan(masterId, itemName, checked) {
    document.querySelectorAll('input[name="' + itemName + '"]').forEach(function (item) {
      item.checked = checked;
    });
    syncSelectAllScan(masterId, itemName);
  }

  async function hapusKehadiranTerpilih(table, itemName, masterId, label, reloadRows) {
    var ids = Array.from(document.querySelectorAll('input[name="' + itemName + '"]:checked'))
      .map(function (item) { return item.value; })
      .filter(Boolean);
    if (!ids.length) {
      window.showToast('warning', 'Pilih setidaknya satu catatan kehadiran untuk dihapus.');
      return;
    }
    if (!window.confirm('Hapus ' + ids.length + ' catatan kehadiran ' + label + ' yang dipilih? Data induk dan akun tidak akan dihapus. Data kehadiran tidak dapat dikembalikan.')) return;

    var res;
    try {
      res = await sb.from(table).delete().in('id', ids);
      if (res.error) throw new Error(res.error.message || String(res.error));
    } catch (err) {
      window.showToast('error', 'Gagal menghapus catatan kehadiran ' + label + ': ' + (err.message || err));
      return;
    }

    window.showToast('success', ids.length + ' catatan kehadiran ' + label + ' berhasil dihapus.');
    var master = document.getElementById(masterId);
    if (master) {
      master.checked = false;
      master.indeterminate = false;
    }
    try {
      await reloadRows();
    } catch (err) {
      window.showToast('error', 'Catatan sudah dihapus, tetapi daftar tidak dapat diperbarui: ' + (err.message || err));
    }
  }

  window.pilihSemuaScanSiswa = function (checked) {
    pilihSemuaScan('selectAllScanSiswa', 'scanSiswaAttendance', checked);
  };
  window.syncSelectAllScanSiswa = function () {
    syncSelectAllScan('selectAllScanSiswa', 'scanSiswaAttendance');
  };
  window.hapusScanSiswaTerpilih = function () {
    return hapusKehadiranTerpilih('absensi_siswa', 'scanSiswaAttendance', 'selectAllScanSiswa', 'siswa', loadRiwayatScanHariIni);
  };

  function canDeleteReportAttendance() {
    return !!CURRENT_USER && (CURRENT_USER.role === 'admin' || CURRENT_USER.role === 'piket');
  }

  function requireReportAttendanceDeletePermission() {
    if (canDeleteReportAttendance()) return true;
    window.showToast('error', 'Hanya Admin atau Petugas Piket yang dapat menghapus catatan kehadiran.');
    return false;
  }

  window.pilihSemuaLaporanGuru = function (checked) {
    pilihSemuaScan('selectAllLapGuru', 'lapGuruAttendance', checked);
  };
  window.syncSelectAllLaporanGuru = function () {
    syncSelectAllScan('selectAllLapGuru', 'lapGuruAttendance');
  };
  window.hapusLaporanGuruTerpilih = function () {
    if (!requireReportAttendanceDeletePermission()) return;
    return hapusKehadiranTerpilih('absensi_guru', 'lapGuruAttendance', 'selectAllLapGuru', 'guru', window.loadLaporanGuru);
  };
  window.pilihSemuaLaporanSiswa = function (checked) {
    pilihSemuaScan('selectAllLapSiswa', 'lapSiswaAttendance', checked);
  };
  window.syncSelectAllLaporanSiswa = function () {
    syncSelectAllScan('selectAllLapSiswa', 'lapSiswaAttendance');
  };
  window.hapusLaporanSiswaTerpilih = function () {
    if (!requireReportAttendanceDeletePermission()) return;
    return hapusKehadiranTerpilih('absensi_siswa', 'lapSiswaAttendance', 'selectAllLapSiswa', 'siswa', window.loadLaporanSiswa);
  };

  async function kirimTokenSiswa(token) {
    if (prosesScanKiosk) {
      showNotif('notifSiswa', 'warning', 'Scan sebelumnya masih diproses. Tunggu hingga selesai.');
      return;
    }
    prosesScanKiosk = true;
    try {
      var guruRes = await sb.from('guru')
        .select('id')
        .eq('nip', String(token || '').trim())
        .limit(1);
      if (guruRes.error) throw guruRes.error;
      if ((guruRes.data || []).length) {
        await kirimTokenGuru(token, {
          mode: modeSiswa,
          status: modeSiswa === 'masuk' ? getSelectedStatus('statusScanSiswa') : 'Hadir',
          notificationId: 'notifSiswa'
        });
        return;
      }

      var scanMode = modeSiswa;
      var selectedStatus = scanMode === 'masuk' ? getSelectedStatus('statusScanSiswa') : 'Hadir';
      await refreshBatasMasukPagi();
      var deviceTimestamp = getDeviceTimestamp();
      var res = await sb.rpc('rpc_absen_siswa', {
        p_token: token,
        p_mode: scanMode,
        p_device_timestamp: deviceTimestamp,
        p_batas_masuk_pagi: getBatasMasukPagi()
      });
      if (res.error) throw res.error;
      var data = res.data;
      var attendanceStatus = selectedStatus === 'Hadir' && scanMode === 'masuk'
        ? getStatusKehadiranPagi(deviceTimestamp.slice(11))
        : selectedStatus;
      if (data.status === 'success' && scanMode === 'masuk' && data.siswa && data.siswa.nisn) {
        await applyStatusScanSiswa(data.siswa.nisn, attendanceStatus, deviceTimestamp.slice(0, 10));
      }
      var msgText = data.message || '';
      if (data.status === 'success' && scanMode === 'masuk' && selectedStatus !== 'Hadir') msgText += ' • Status manual: ' + selectedStatus;
      else if (data.status === 'success' && scanMode === 'masuk') msgText += ' • ' + getKeteranganKetepatan(deviceTimestamp.slice(11));
      if (data.status === 'success' && data.wa) {
        if (data.wa.wa_status === 'queued') msgText += ' • 📲 WA Fonnte dikirim ke ' + (data.wa.phone || 'ortu');
        else if (data.wa.wa_status === 'skipped_no_phone') msgText += ' • (No. WA ortu belum diisi)';
        else if (data.wa.wa_status === 'error') msgText += ' • (WA gagal: ' + (data.wa.detail || 'cek log') + ')';
      }
      showNotif('notifSiswa', data.status, msgText);
      window.showToast(data.status, msgText, data.status === 'success' ? 'Presensi Tercatat' : 'Info Presensi');
      var already = data.status !== 'success' && /sudah|duplikat|telah/i.test(msgText);
      playScanSound(data.status === 'success' ? 'success' : (already ? 'already' : 'failed'));
      if (data.status === 'success' && data.siswa) {
        ucapkan(data.siswa.nama + ', ' + (scanMode === 'masuk' ? attendanceStatus : data.ket_status));
        loadRiwayatScanHariIni();
      }
    } catch (err) {
      var errMsg = 'Gagal memproses: ' + (err.message || err);
      showNotif('notifSiswa', 'error', errMsg);
      window.showToast('error', errMsg);
      playScanSound('failed');
    } finally {
      prosesScanKiosk = false;
    }
  }

  function getSelectedStatus(name) {
    var selected = document.querySelector('input[name="' + name + '"]:checked');
    return selected ? selected.value : 'Hadir';
  }

  async function applyStatusScanGuru(guruId, status, attendanceDate) {
    var rowsRes = await sb.from('absensi_guru')
      .select('id')
      .eq('guru_id', guruId)
      .eq('tanggal', attendanceDate || todayISO())
      .order('id', { ascending: false })
      .limit(1);
    if (rowsRes.error) throw rowsRes.error;
    var row = (rowsRes.data || [])[0];
    if (!row) throw new Error('Catatan scan masuk guru hari ini tidak ditemukan.');
    var updateRes = await sb.from('absensi_guru')
      .update({ status: status, keterangan: status })
      .eq('id', row.id);
    if (updateRes.error) throw updateRes.error;
  }

  async function applyStatusScanSiswa(nisn, status, attendanceDate) {
    var rowsRes = await sb
      .from('absensi_siswa')
      .select('id, siswa(nisn)')
      .eq('tanggal', attendanceDate || todayISO());
    if (rowsRes.error) throw rowsRes.error;
    var row = (rowsRes.data || []).find(function (r) {
      return r.siswa && String(r.siswa.nisn) === String(nisn);
    });
    if (!row) throw new Error('Catatan scan masuk siswa hari ini tidak ditemukan.');
    var patch = { status: status, keterangan: status };
    var updateRes = await sb.from('absensi_siswa').update(patch).eq('id', row.id);
    if (updateRes.error) throw updateRes.error;
  }

  async function initViewSiswa() {
    updateStatusScanVisibility('fieldsetStatusScanSiswa', modeSiswa === 'masuk');
    document.getElementById('notifSiswa').classList.add('hidden');
    await loadRiwayatScanHariIni();
    document.getElementById('inputBarcodeSiswa').focus();

    if (typeof Html5QrcodeScanner !== 'undefined' && !html5Scanner) {
      html5Scanner = new Html5QrcodeScanner('reader', { fps: 10, qrbox: { width: 240, height: 180 } }, false);
      html5Scanner.render(function (decodedText) {
        if (jedaScan) return;
        jedaScan = true;
        kirimTokenSiswa(decodedText);
        setTimeout(function () { jedaScan = false; }, 2200);
      });
    }
  }

  function updateStatusScanVisibility(fieldsetId, isMasuk) {
    var fieldset = document.getElementById(fieldsetId);
    if (!fieldset) return;
    fieldset.classList.toggle('hidden', !isMasuk);
    if (!isMasuk) {
      fieldset.querySelectorAll('input[type="checkbox"]').forEach(function (checkbox) {
        checkbox.checked = checkbox.value === 'Hadir';
      });
    }
  }

  // ==================== ABSEN GURU (GPS + SELFIE + JADWAL HARIAN) ====================
  window.setModeGuru = function (m) {
    modeGuru = m;
    if (m === 'pulang') {
      document.getElementById('chkSakitGuru').checked = false;
      document.getElementById('chkIzinGuru').checked = false;
    }
    document.getElementById('btnGuruMasuk').className = 'mode-btn' + (m === 'masuk' ? ' active-masuk' : '');
    document.getElementById('btnGuruPulang').className = 'mode-btn' + (m === 'pulang' ? ' active-pulang' : '');
    updateGuruStatusControls();
    updateGuruBtnState();
  };

  function updateGuruStatusControls() {
    var masuk = modeGuru === 'masuk';
    var izin = masuk && document.getElementById('chkIzinGuru').checked;
    var sakit = masuk && document.getElementById('chkSakitGuru').checked;
    document.getElementById('wrapStatusGuru').classList.toggle('hidden', !masuk);
    document.getElementById('wrapKetDinas').classList.toggle('hidden', !document.getElementById('chkDinasLuar').checked);
    document.getElementById('wrapKetStatusGuru').classList.toggle('hidden', !(sakit || izin));
    document.getElementById('badgeGuruRadiusWrap').classList.toggle('hidden', sakit || izin);
    setGuruGpsEnabled(!(sakit || izin));
  }

  window.onSelectGuruAbsenChange = function () {
    var sel = document.getElementById('selectGuruAbsen');
    var gid = sel.value;
    var box = document.getElementById('boxJadwalGuruAktif');
    if (!gid) {
      box.classList.add('hidden');
      return;
    }
    var gObj = null;
    for (var i = 0; i < cacheAllGuru.length; i++) {
      if (String(cacheAllGuru[i].id) === String(gid)) { gObj = cacheAllGuru[i]; break; }
    }
    var jad = getEffectiveJadwalForGuru(gObj);
    if (jad) {
      var slot = getTodaySlotForJadwal(jad);
      var jenis = (gObj && gObj.jadwal_id) ? 'Jadwal Pengecualian' : 'Jadwal Default Guru';
      var jamTxt = slot.aktif
        ? ('Masuk <strong>' + slot.masuk + '</strong> (+' + (jad.toleransi_menit || 0) + ' mnt) &bull; Pulang <strong>' + slot.pulang + '</strong>')
        : '<strong>Hari ini (' + slot.hari + ') ditandai Libur</strong>';
      box.innerHTML = '<div><strong>🗓️ ' + esc(jad.nama_jadwal) + '</strong> (' + jenis + ') — ' + slot.hari + ': ' + jamTxt + '</div>';
      box.classList.remove('hidden');
    }
  };

  function updateGuruBtnState() {
    var btn = document.getElementById('btnKirimAbsenGuru');
    var dinas = document.getElementById('chkDinasLuar').checked;
    var sakit = modeGuru === 'masuk' && document.getElementById('chkSakitGuru').checked;
    var izin = modeGuru === 'masuk' && document.getElementById('chkIzinGuru').checked;
    var maxRad = (APP_SETTING && APP_SETTING.radius_meter) || 100;
    var fotoOk = guruKameraLiveSiap || (guruFallbackImg !== null);
    var keteranganOk = (!dinas || document.getElementById('inputKetDinas').value.trim() !== '')
      && (!(sakit || izin) || document.getElementById('inputKetStatusGuru').value.trim() !== '');
    var dalamRadius = (guruJarak !== null && guruJarak <= maxRad);
    btn.disabled = !(fotoOk && ((sakit || izin) || (guruLat !== null && (dalamRadius || dinas))) && keteranganOk);
  }

  function aktifkanFallbackCamGuru() {
    document.getElementById('wrapLiveCamGuru').classList.add('hidden');
    document.getElementById('wrapFallbackCamGuru').classList.remove('hidden');
    document.getElementById('btnKirimAbsenGuru').textContent = '📤 Kirim Foto Selfie & Absen';
  }

  async function loadFeedGuruHariIni() {
    var today = todayISO();
    var res = await sb.from('absensi_guru')
      .select('waktu_masuk, waktu_pulang, jarak_masuk, status, jadwal_nama, foto_masuk, guru(nama)')
      .eq('tanggal', today)
      .order('id', { ascending: false })
      .limit(8);
    var list = res.data || [];
    document.getElementById('countFeedGuru').textContent = list.length;
    var container = document.getElementById('feedGuruHariIni');
    if (!list.length) {
      container.innerHTML = '<div style="text-align:center;padding:22px;color:var(--text-muted);font-size:13px;">Belum ada guru yang absen hari ini.</div>';
      return;
    }
    container.innerHTML = list.map(function (lg) {
      var gNama = (lg.guru && lg.guru.nama) || 'Guru';
      var avatarHtml = lg.foto_masuk
        ? '<img class="thumb" style="width:38px;height:38px;" src="' + esc(lg.foto_masuk) + '" alt="Selfie" onclick="openFotoModal(this.src, \'' + esc(gNama) + '\')">'
        : '<div class="avatar avatar-sm">' + esc(getInitials(gNama)) + '</div>';
      var bCls = lg.status === 'Terlambat' ? 'badge-warning' : 'badge-success';
      return '<div class="feed-item">' + avatarHtml +
        '<div class="feed-body"><div class="feed-name">' + esc(gNama) + '</div><div class="feed-meta">' + esc(lg.jadwal_nama || 'Reguler') + ' &bull; ' + esc(lg.waktu_masuk || '-') + '</div></div>' +
        '<span class="badge ' + bCls + '">' + esc(lg.status) + '</span></div>';
    }).join('');
  }

  async function initViewGuru() {
    await loadSettingAndSchedules();
    document.getElementById('notifGuru').classList.add('hidden');
    guruFallbackImg = null;
    document.getElementById('wrapLiveCamGuru').classList.remove('hidden');
    document.getElementById('wrapFallbackCamGuru').classList.add('hidden');
    document.getElementById('btnKirimAbsenGuru').textContent = '📸 Ambil Selfie & Kirim Absen';

    var defJad = findJadwalById(APP_SETTING && APP_SETTING.default_jadwal_guru_id) || cacheJadwal[0];
    var slot = defJad ? getTodaySlotForJadwal(defJad) : null;
    document.getElementById('badgeGuruRadius').textContent = (APP_SETTING && APP_SETTING.radius_meter) || 100;
    document.getElementById('infoAturanGuru').innerHTML =
      '<div>• Jadwal default guru: <strong style="color:var(--text-main);">' + esc(defJad ? defJad.nama_jadwal : 'Reguler') + '</strong>' + (slot ? (' (' + slot.hari + ': ' + (slot.aktif ? (slot.masuk + '–' + slot.pulang) : 'Libur') + ')') : '') + '.</div>' +
      '<div>• Jam masuk &amp; pulang otomatis mengikuti pengaturan harian jadwal masing-masing guru.</div>' +
      '<div>• Radius GPS ' + ((APP_SETTING && APP_SETTING.radius_meter) || 100) + ' meter berlaku untuk presensi biasa; Sakit/Izin tidak menggunakan GPS atau radius dan wajib disertai keterangan.</div>' +
      '<div>• Centang <strong>Dinas Luar</strong> bila sedang bertugas di luar sekolah.</div>';

    var sel = document.getElementById('selectGuruAbsen');
    var q = sb.from('guru').select('id, nip, nama, jabatan, jadwal_id').order('nama', { ascending: true });
    if (CURRENT_USER.role === 'guru' && CURRENT_USER.guru_id) q = q.eq('id', CURRENT_USER.guru_id);
    var res = await q;
    var list = res.data || [];
    cacheAllGuru = list;
    sel.innerHTML = (list.length > 1 ? '<option value="">-- Pilih Nama Guru --</option>' : '') +
      list.map(function (g) {
        return '<option value="' + g.id + '" data-nama="' + esc(g.nama) + '">' + esc(g.nama) + ' — ' + esc(g.jabatan) + '</option>';
      }).join('');
    window.onSelectGuruAbsenChange();
    loadFeedGuruHariIni();

    var video = document.getElementById('videoGuru');
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        guruStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        video.srcObject = guruStream;
        guruKameraLiveSiap = true;
        updateGuruBtnState();
      } catch (e) { aktifkanFallbackCamGuru(); }
    } else {
      aktifkanFallbackCamGuru();
    }

    setGuruGpsEnabled(true);
  }

  // ==================== LAPORAN TERPISAH: GURU & SISWA ====================
  function fillLetterhead(prefix, periodText) {
    var logoEl = document.getElementById('kopLogo' + prefix);
    if (APP_SETTING && APP_SETTING.logo_url) {
      logoEl.src = APP_SETTING.logo_url;
      logoEl.classList.remove('hidden');
    } else {
      logoEl.classList.add('hidden');
    }
    document.getElementById('kopSchool' + prefix).textContent = (APP_SETTING && APP_SETTING.nama_sekolah) || 'NAMA SEKOLAH';
    document.getElementById('kopAddr' + prefix).textContent = ((APP_SETTING && APP_SETTING.alamat) || '') + ' • Tahun Ajaran ' + ((APP_SETTING && APP_SETTING.tahun_ajaran) || '2026/2027');
    document.getElementById('kopPeriod' + prefix).textContent = periodText;

    var kota = (APP_SETTING && APP_SETTING.kota_ttd) || 'Kota Sekolah';
    document.getElementById('ttdKotaTgl' + prefix).textContent = kota + ', ' + formatIndoDate(new Date());
    document.getElementById('ttdNamaKepsek' + prefix).textContent = (APP_SETTING && APP_SETTING.nama_kepsek) || 'Kepala Sekolah';
    document.getElementById('ttdNipKepsek' + prefix).textContent = 'NIP. ' + ((APP_SETTING && APP_SETTING.nip_kepsek) || '-');
  }

  async function initViewLaporanGuru() {
    await loadSettingAndSchedules();
    var canDelete = canDeleteReportAttendance();
    document.getElementById('bulkLapGuruActions').classList.toggle('hidden', !canDelete);
    document.getElementById('lapGuruSelectColumn').classList.toggle('hidden', !canDelete);
    var today = todayISO();
    if (!document.getElementById('lapGuruDari').value) document.getElementById('lapGuruDari').value = today;
    if (!document.getElementById('lapGuruSampai').value) document.getElementById('lapGuruSampai').value = today;

    var wrapFilter = document.getElementById('wrapFilterNamaGuru');
    if (CURRENT_USER.role === 'guru') {
      wrapFilter.classList.add('hidden');
    } else {
      wrapFilter.classList.remove('hidden');
      var resG = await sb.from('guru').select('id, nama').order('nama', { ascending: true });
      var sel = document.getElementById('lapGuruFilterId');
      var prev = sel.value;
      sel.innerHTML = '<option value="">Semua Guru</option>' + (resG.data || []).map(function (g) {
        return '<option value="' + g.id + '"' + (String(prev) === String(g.id) ? ' selected' : '') + '>' + esc(g.nama) + '</option>';
      }).join('');
    }
    await window.loadLaporanGuru();
  }

  window.loadLaporanGuru = async function () {
    var dari = document.getElementById('lapGuruDari').value || todayISO();
    var sampai = document.getElementById('lapGuruSampai').value || todayISO();
    var filterGid = CURRENT_USER.role === 'guru' ? CURRENT_USER.guru_id : document.getElementById('lapGuruFilterId').value;

    fillLetterhead('Guru', 'Periode: ' + dari + ' s.d. ' + sampai);

    var q = sb.from('absensi_guru')
      .select('*, guru(nip, nama, jabatan, jadwal_id)')
      .gte('tanggal', dari).lte('tanggal', sampai)
      .order('tanggal', { ascending: false }).order('id', { ascending: false });
    if (filterGid) q = q.eq('guru_id', filterGid);

    var res = await q;
    if (res.error) throw new Error(res.error.message || String(res.error));
    cacheLapGuru = res.data || [];
    document.getElementById('countLapGuru').textContent = cacheLapGuru.length;

    var cH = 0, cT = 0, cD = 0;
    cacheLapGuru.forEach(function (r) {
      if (r.status === 'Hadir') cH++;
      else if (r.status === 'Terlambat') cT++;
      else if (r.status === 'Dinas Luar') cD++;
    });
    document.getElementById('sumLapGuruHadir').textContent = cH;
    document.getElementById('sumLapGuruTelat').textContent = cT;
    document.getElementById('sumLapGuruDinas').textContent = cD;

    var tb = document.getElementById('tbodyLapGuru');
    if (!cacheLapGuru.length) {
      tb.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:26px;">Tidak ada data absensi guru pada periode ini.</td></tr>';
      syncSelectAllScan('selectAllLapGuru', 'lapGuruAttendance');
      return;
    }
    tb.innerHTML = cacheLapGuru.map(function (r) {
      var g = r.guru || {};
      var ketepatan = getKeteranganKetepatan(r.waktu_masuk);
      var catatan = getCatatanKehadiran(r.keterangan, r.status, ketepatan);
      var bCls = r.status === 'Terlambat' ? 'badge-warning' : (r.status === 'Dinas Luar' || r.status === 'Sakit' || r.status === 'Izin' ? 'badge-info' : 'badge-success');
      var peta = [];
      ['masuk', 'pulang'].forEach(function (mode) {
        var lat = r['lat_' + mode];
        var lng = r['lng_' + mode];
        if (lat === null || lat === undefined || lng === null || lng === undefined) return;
        var distance = r['jarak_' + mode];
        peta.push('<div><strong>' + (mode === 'masuk' ? 'Masuk' : 'Pulang') + (distance !== null && distance !== undefined ? ': ' + esc(distance) + ' m' : '') + '</strong><br><a class="no-print" href="https://maps.google.com/?q=' + encodeURIComponent(lat + ',' + lng) + '" target="_blank" rel="noopener" style="font-size:12px;font-weight:600;">📍 Peta</a></div>');
      });
      peta = peta.length ? peta.join('') : '-';
      var fotos = '<div style="display:flex;gap:6px;">';
      if (r.foto_masuk) fotos += '<img class="thumb" src="' + esc(r.foto_masuk) + '" alt="Masuk" onclick="openFotoModal(this.src, \'Selfie Masuk — ' + esc(g.nama) + '\')">';
      if (r.foto_pulang) fotos += '<img class="thumb" src="' + esc(r.foto_pulang) + '" alt="Pulang" onclick="openFotoModal(this.src, \'Selfie Pulang — ' + esc(g.nama) + '\')">';
      if (r.lampiran_keterangan) fotos += '<a href="' + esc(r.lampiran_keterangan) + '" target="_blank" rel="noopener">Bukti Sakit</a>';
      fotos += '</div>';

      return '<tr>' +
        '<td class="no-print' + (canDeleteReportAttendance() ? '' : ' hidden') + '"><input type="checkbox" name="lapGuruAttendance" value="' + esc(r.id) + '" aria-label="Pilih catatan kehadiran ' + esc(g.nama || 'Guru') + ' tanggal ' + esc(r.tanggal) + '" onchange="syncSelectAllLaporanGuru()"></td>' +
        '<td>' + esc(r.tanggal) + '</td>' +
        '<td><strong>' + esc(g.nama) + '</strong><br><small style="color:var(--text-muted);">' + esc(g.nip) + '</small></td>' +
        '<td><span class="schedule-pill">' + esc(r.jadwal_nama || 'Reguler') + '</span></td>' +
        '<td>' + esc(r.waktu_masuk || '-') + '</td>' +
        '<td>' + esc(r.waktu_pulang || '-') + '</td>' +
        '<td>' + peta + '</td>' +
        '<td class="no-print">' + fotos + '</td>' +
        '<td><span class="badge ' + bCls + '">' + esc(r.status) + '</span></td>' +
        '<td>' + esc(ketepatan) + (catatan ? '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + esc(catatan) + '</div>' : '') + '</td></tr>';
    }).join('');
    syncSelectAllScan('selectAllLapGuru', 'lapGuruAttendance');
  };

  async function initViewLaporanSiswa() {
    await loadSettingAndSchedules();
    var canDelete = canDeleteReportAttendance();
    document.getElementById('bulkLapSiswaActions').classList.toggle('hidden', !canDelete);
    document.getElementById('lapSiswaSelectColumn').classList.toggle('hidden', !canDelete);
    var today = todayISO();
    if (!document.getElementById('lapSiswaDari').value) document.getElementById('lapSiswaDari').value = today;
    if (!document.getElementById('lapSiswaSampai').value) document.getElementById('lapSiswaSampai').value = today;

    var resK = await sb.from('siswa').select('kelas').order('kelas', { ascending: true });
    var kelasUnik = [];
    (resK.data || []).forEach(function (r) {
      if (r.kelas && kelasUnik.indexOf(r.kelas) === -1) kelasUnik.push(r.kelas);
    });
    var sel = document.getElementById('lapSiswaKelas');
    var prev = sel.value;
    sel.innerHTML = '<option value="">Semua Kelas</option>' + kelasUnik.map(function (k) {
      return '<option value="' + esc(k) + '"' + (prev === k ? ' selected' : '') + '>' + esc(k) + '</option>';
    }).join('');

    await window.loadLaporanSiswa();
  }

  window.loadLaporanSiswa = async function () {
    var dari = document.getElementById('lapSiswaDari').value || todayISO();
    var sampai = document.getElementById('lapSiswaSampai').value || todayISO();
    var kelas = document.getElementById('lapSiswaKelas').value;

    fillLetterhead('Siswa', 'Kelas: ' + (kelas || 'Semua Kelas') + ' • Periode: ' + dari + ' s.d. ' + sampai);

    var kj = kelas ? cacheKelasJadwal[kelas] : null;
    document.getElementById('ttdLabelWali').textContent = kelas ? ('Wali Kelas ' + kelas) : 'Koordinator Piket / Kesiswaan';
    document.getElementById('ttdNamaWali').textContent = (kj && kj.wali_kelas) ? kj.wali_kelas : '( ________________________ )';
    document.getElementById('ttdNipWali').textContent = 'NIP. ' + ((kj && kj.nip_wali) ? kj.nip_wali : '-');

    var res = await sb.from('absensi_siswa')
      .select('*, siswa(nisn, nama, kelas)')
      .gte('tanggal', dari).lte('tanggal', sampai)
      .order('tanggal', { ascending: false }).order('id', { ascending: false });
    if (res.error) throw new Error(res.error.message || String(res.error));

    var rows = (res.data || []).filter(function (r) { return !kelas || (r.siswa && r.siswa.kelas === kelas); });
    cacheLapSiswa = rows;
    document.getElementById('countLapSiswa').textContent = rows.length;

    var cH = 0, cT = 0;
    rows.forEach(function (r) {
      if (r.status === 'Hadir') cH++;
      else if (r.status === 'Terlambat') cT++;
    });
    document.getElementById('sumLapSiswaHadir').textContent = cH;
    document.getElementById('sumLapSiswaTelat').textContent = cT;

    var tb = document.getElementById('tbodyLapSiswa');
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:26px;">Tidak ada data absensi siswa pada periode ini.</td></tr>';
      syncSelectAllScan('selectAllLapSiswa', 'lapSiswaAttendance');
      return;
    }
    tb.innerHTML = rows.map(function (r) {
      var s = r.siswa || {};
      var ketepatan = getKeteranganKetepatan(r.waktu_masuk);
      var catatan = getCatatanKehadiran(r.keterangan, r.status, ketepatan);
      var bCls = r.status === 'Terlambat' ? 'badge-warning' : 'badge-success';
      return '<tr>' +
        '<td class="no-print' + (canDeleteReportAttendance() ? '' : ' hidden') + '"><input type="checkbox" name="lapSiswaAttendance" value="' + esc(r.id) + '" aria-label="Pilih catatan kehadiran ' + esc(s.nama || 'Siswa') + ' tanggal ' + esc(r.tanggal) + '" onchange="syncSelectAllLaporanSiswa()"></td>' +
        '<td>' + esc(r.tanggal) + '</td>' +
        '<td><code>' + esc(s.nisn) + '</code></td>' +
        '<td><strong>' + esc(s.nama) + '</strong></td>' +
        '<td><span class="badge badge-info">' + esc(s.kelas) + '</span></td>' +
        '<td><span class="schedule-pill">' + esc(r.jadwal_nama || 'Reguler') + '</span></td>' +
        '<td>' + esc(r.waktu_masuk || '-') + '</td>' +
        '<td>' + esc(r.waktu_pulang || '-') + '</td>' +
        '<td><span class="badge ' + bCls + '">' + esc(r.status) + '</span></td>' +
        '<td>' + esc(ketepatan) + (catatan ? '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + esc(catatan) + '</div>' : '') + '</td></tr>';
    }).join('');
    syncSelectAllScan('selectAllLapSiswa', 'lapSiswaAttendance');
  };

  async function initViewRekapKehadiran() {
    var monthInput = document.getElementById('rekapBulan');
    if (!monthInput.value) monthInput.value = todayISO().slice(0, 7);
    var res = await sb.from('siswa').select('kelas').order('kelas', { ascending: true });
    var classes = [];
    (res.data || []).forEach(function (r) {
      if (r.kelas && classes.indexOf(r.kelas) === -1) classes.push(r.kelas);
    });
    classes.sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); });
    var sel = document.getElementById('rekapKelas');
    var previous = sel.value;
    var waliClasses = await getGuruWaliClasses();
    if (waliClasses.length) classes = classes.filter(function (k) { return waliClasses.indexOf(k) !== -1; });
    var allowAll = !(CURRENT_USER && CURRENT_USER.role === 'guru' && waliClasses.length);
    sel.innerHTML = (allowAll ? '<option value="">Semua Kelas</option>' : '') + classes.map(function (k) {
      return '<option value="' + esc(k) + '"' + (previous === k ? ' selected' : '') + '>' + esc(k) + '</option>';
    }).join('');
    if (CURRENT_USER && CURRENT_USER.role === 'guru' && waliClasses.length && (!sel.value || waliClasses.indexOf(sel.value) === -1)) {
      sel.value = classes[0] || '';
    }
    await window.loadRekapKehadiran();
  }

  async function getGuruWaliClasses() {
    if (!CURRENT_USER || CURRENT_USER.role !== 'guru') return [];
    if (guruWaliClassesCache !== null) return guruWaliClassesCache;
    var nip = String(CURRENT_USER.nip || CURRENT_USER.username || '').trim();
    if (!nip) { guruWaliClassesCache = []; return []; }
    try {
      var res = await sb.from('kelas_jadwal').select('kelas,nip_wali');
      guruWaliClassesCache = (res.data || []).filter(function (r) {
        return String(r.nip_wali || '').trim() === nip;
      }).map(function (r) { return String(r.kelas || '').trim(); }).filter(Boolean);
    } catch (e) {
      guruWaliClassesCache = [];
    }
    return guruWaliClassesCache;
  }

  window.loadRekapKehadiran = async function () {
    var bulan = document.getElementById('rekapBulan').value;
    var kelas = document.getElementById('rekapKelas').value;
    if (!bulan) return;
    var waliClasses = await getGuruWaliClasses();
    if (waliClasses.length) {
      if (waliClasses.indexOf(kelas) === -1) {
        kelas = waliClasses[0];
        document.getElementById('rekapKelas').value = kelas;
      }
    }
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var parts = bulan.split('-');
    document.getElementById('rekapJudul').textContent = 'Rekap Kehadiran ' + monthNames[Number(parts[1]) - 1] + ' ' + parts[0] + (kelas ? ' - Kelas ' + kelas : '');

    var studentQuery = sb.from('siswa').select('id, nisn, nama, kelas').order('nama', { ascending: true });
    if (kelas) studentQuery = studentQuery.eq('kelas', kelas);
    var studentRes = await studentQuery;
    var students = (studentRes.data || []).map(function (s) {
      return { key: String(s.nisn || s.nama || s.id || ''), nisn: s.nisn || '', name: s.nama || '', kelas: s.kelas || '' };
    }).filter(function (s) { return s.key; });
    students.sort(function (a, b) {
      var classCompare = String(a.kelas || '').localeCompare(String(b.kelas || ''), undefined, { numeric: true, sensitivity: 'base' });
      return classCompare !== 0 ? classCompare : String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' });
    });

    var year = Number(parts[0]), month = Number(parts[1]);
    var start = bulan + '-01';
    var end = year + '-' + String(month).padStart(2, '0') + '-' + String(new Date(year, month, 0).getDate()).padStart(2, '0');
    var attendanceRes = await sb.from('absensi_siswa')
      .select('tanggal, waktu_masuk, status, keterangan, siswa_id, siswa(nisn, nama, kelas)')
      .gte('tanggal', start).lte('tanggal', end).order('tanggal', { ascending: true });
    var attendance = attendanceRes.data || [];

    var statusCode = function (r) {
      var text = ((r.status || '') + ' ' + (r.keterangan || '')).toLowerCase();
      if (text.indexOf('sakit') !== -1) return 'S';
      if (text.indexOf('izin') !== -1) return 'I';
      if (text.indexOf('alpa') !== -1 || text.indexOf('alpha') !== -1) return 'A';
      if (text.indexOf('hadir') !== -1 || text.indexOf('terlambat') !== -1) return 'H';
      return '';
    };
    var studentKey = function (r) {
      var s = r.siswa || {};
      return String(s.nisn || s.nama || r.siswa_id || '');
    };
    var timeMinutes = function (value) {
      var p = String(value || '').split(':');
      if (p.length < 2) return null;
      var m = Number(p[0]) * 60 + Number(p[1]);
      return isFinite(m) ? m : null;
    };
    var thresholdValue = getBatasMasukPagi();
    var threshold = timeMinutes(thresholdValue);
    if (threshold == null) threshold = 420;

    var perStudentDay = {};
    attendance.forEach(function (r) {
      var key = studentKey(r), day = Number(String(r.tanggal).slice(8, 10));
      if (!perStudentDay[key]) perStudentDay[key] = {};
      var code = statusCode(r);
      if (code && (!perStudentDay[key][day] || code === 'H')) perStudentDay[key][day] = code;
    });

    var thead = document.getElementById('theadRekapKehadiran');
    var tbody = document.getElementById('tbodyRekapKehadiran');
    thead.innerHTML = '<tr><th colspan="4">Identitas Siswa</th><th colspan="31">Tanggal</th><th colspan="5">Ringkasan</th></tr>' +
      '<tr><th>No.</th><th>Nama</th><th>NISN</th><th>Kelas</th>' +
      (function () { var h = ''; for (var d = 1; d <= 31; d++) h += '<th>' + d + '</th>'; return h; }()) +
      '<th>H</th><th>S</th><th>I</th><th>A</th><th>&lt; ' + esc(thresholdValue) + '</th></tr>';

    var fills = { H: '#86efac', S: '#fde047', I: '#93c5fd', A: '#fca5a5' };
    var html = '';
    students.forEach(function (s, index) {
      html += '<tr><td>' + (index + 1) + '</td><td>' + esc(s.name) + '</td><td>' + esc(s.nisn) + '</td><td>' + esc(s.kelas) + '</td>';
      var counts = { H: 0, S: 0, I: 0, A: 0 }, earlyCount = 0;
      for (var day = 1; day <= 31; day++) {
        var code = (perStudentDay[s.key] || {})[day] || '';
        if (counts[code] !== undefined) counts[code]++;
        if (code === 'H') {
          var early = attendance.some(function (r) {
            var m = timeMinutes(r.waktu_masuk);
            return studentKey(r) === s.key && Number(String(r.tanggal).slice(8, 10)) === day && statusCode(r) === 'H' && m != null && m < threshold;
          });
          if (early) earlyCount++;
        }
        html += '<td style="text-align:center;' + (fills[code] ? 'background:' + fills[code] + ';font-weight:700;' : '') + '">' + code + '</td>';
      }
      html += '<td>' + counts.H + '</td><td>' + counts.S + '</td><td>' + counts.I + '</td><td>' + counts.A + '</td><td>' + earlyCount + '</td></tr>';
    });

    var classes = [];
    students.forEach(function (s) { if (s.kelas && classes.indexOf(s.kelas) === -1) classes.push(s.kelas); });
    classes.sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); });
    classes.forEach(function (className) {
      html += '<tr style="font-weight:700;"><td colspan="3">Jumlah Total H - ' + esc(className) + '</td><td>' + esc(className) + '</td>';
      for (var day = 1; day <= 31; day++) {
        var keys = {};
        attendance.forEach(function (r) {
          var s = r.siswa || {};
          if (String(s.kelas || '') === className && Number(String(r.tanggal).slice(8, 10)) === day && statusCode(r) === 'H') keys[studentKey(r)] = true;
        });
        html += '<td style="text-align:center;">' + Object.keys(keys).length + '</td>';
      }
      html += '<td colspan="5"></td></tr>';
    });
    tbody.innerHTML = html;
  };

  function statusCodeGuru(row) {
    var status = String(row.status || '').toLowerCase();
    if (status.indexOf('sakit') !== -1) return 'S';
    if (status.indexOf('izin') !== -1) return 'I';
    if (status.indexOf('alpa') !== -1 || status.indexOf('alpha') !== -1) return 'A';
    if (status.indexOf('hadir') !== -1 || status.indexOf('terlambat') !== -1 ||
        status.indexOf('dinas luar') !== -1 || row.waktu_masuk || row.waktu_pulang) return 'H';
    return '';
  }

  function waktuMenitGuru(value) {
    var parts = String(value || '').split(':');
    if (parts.length < 2) return null;
    var minutes = Number(parts[0]) * 60 + Number(parts[1]);
    return isFinite(minutes) ? minutes : null;
  }

  async function getKehadiranGuruData(month) {
    var match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) throw new Error('Pilih bulan rekap terlebih dahulu.');
    var year = Number(match[1]);
    var monthNumber = Number(match[2]);
    if (monthNumber < 1 || monthNumber > 12) throw new Error('Bulan rekap tidak valid.');

    var daysInMonth = new Date(year, monthNumber, 0).getDate();
    var startDate = month + '-01';
    var endDate = year + '-' + String(monthNumber).padStart(2, '0') + '-' + String(daysInMonth).padStart(2, '0');
    var thresholdValue = getBatasMasukPagi();
    var threshold = waktuMenitGuru(thresholdValue);
    if (threshold == null) throw new Error('Batas masuk pagi tidak valid.');

    var [guruRes, attendanceRes] = await Promise.all([
      sb.from('guru').select('id, nip, nama').order('nama', { ascending: true }).limit(100000),
      sb.from('absensi_guru').select('guru_id, tanggal, waktu_masuk, waktu_pulang, status')
        .gte('tanggal', startDate).lte('tanggal', endDate).order('tanggal', { ascending: true }).limit(100000)
    ]);
    if (guruRes.error) throw new Error('Data guru: ' + (guruRes.error.message || guruRes.error));
    if (attendanceRes.error) throw new Error('Data absensi: ' + (attendanceRes.error.message || attendanceRes.error));

    var attendanceByGuru = {};
    (attendanceRes.data || []).forEach(function (row) {
      var code = statusCodeGuru(row);
      if (!code) return;
      var key = String(row.guru_id);
      var day = Number(String(row.tanggal).slice(8, 10));
      var time = waktuMenitGuru(row.waktu_masuk);
      var record = { code: code, early: code === 'H' && time != null && time < threshold };
      if (!attendanceByGuru[key]) attendanceByGuru[key] = {};
      var current = attendanceByGuru[key][day];
      if (!current || (code === 'H' && current.code !== 'H')) {
        attendanceByGuru[key][day] = record;
      } else if (code === 'H' && current.code === 'H') {
        current.early = current.early || record.early;
      }
    });

    return {
      year: year,
      monthNumber: monthNumber,
      daysInMonth: daysInMonth,
      thresholdValue: thresholdValue,
      guruList: guruRes.data || [],
      attendanceByGuru: attendanceByGuru
    };
  }

  async function initViewKehadiranGuru() {
    if (!CURRENT_USER || CURRENT_USER.role !== 'admin') return;
    var monthInput = document.getElementById('kehadiranGuruBulan');
    if (!monthInput.value) monthInput.value = todayISO().slice(0, 7);
    await window.loadKehadiranGuru();
  }

  window.loadKehadiranGuru = async function () {
    if (!CURRENT_USER || CURRENT_USER.role !== 'admin') {
      window.showToast('error', 'Menu Kehadiran Guru hanya dapat diakses super admin.');
      return;
    }

    try {
      var month = document.getElementById('kehadiranGuruBulan').value;
      var data = await getKehadiranGuruData(month);
      var year = data.year;
      var monthNumber = data.monthNumber;
      var daysInMonth = data.daysInMonth;
      var thresholdValue = data.thresholdValue;
      var guruList = data.guruList;
      var attendanceByGuru = data.attendanceByGuru;
      var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      document.getElementById('kehadiranGuruJudul').textContent = 'Rekap Kehadiran Guru ' + monthNames[monthNumber - 1] + ' ' + year;

      var summaryHeaders = ['H', 'S', 'I', 'A', '<' + thresholdValue.replace(':', '.')];
      var thead = document.getElementById('theadKehadiranGuru');
      var tbody = document.getElementById('tbodyKehadiranGuru');
      thead.innerHTML = '<tr><th colspan="3">Identitas Guru</th><th colspan="31">Tanggal</th><th colspan="5">Ringkasan</th></tr>' +
        '<tr><th>No.</th><th>Nama</th><th>NIP/NIK</th>' +
        (function () { var headers = ''; for (var day = 1; day <= 31; day++) headers += '<th>' + day + '</th>'; return headers; }()) +
        summaryHeaders.map(function (header) { return '<th>' + esc(header) + '</th>'; }).join('') + '</tr>';

      if (!guruList.length) {
        tbody.innerHTML = '<tr><td colspan="39" style="text-align:center;padding:24px;">Belum ada data guru.</td></tr>';
        return;
      }

      var dailyTotals = {};
      var summaryTotals = { H: 0, S: 0, I: 0, A: 0, early: 0 };
      var statusFills = { H: '#86efac', S: '#fde047', I: '#93c5fd', A: '#fca5a5' };
      var rowsHtml = guruList.map(function (guru, index) {
        var dayMap = attendanceByGuru[String(guru.id)] || {};
        var counts = { H: 0, S: 0, I: 0, A: 0, early: 0 };
        var cells = '';
        for (var day = 1; day <= 31; day++) {
          var record = day <= daysInMonth ? dayMap[day] : null;
          var code = record ? record.code : '';
          if (code && counts[code] !== undefined) {
            counts[code]++;
            summaryTotals[code]++;
            if (code === 'H') dailyTotals[day] = (dailyTotals[day] || 0) + 1;
          }
          if (record && record.early) {
            counts.early++;
            summaryTotals.early++;
          }
          cells += '<td style="text-align:center;' + (statusFills[code] ? 'background:' + statusFills[code] + ';font-weight:700;' : '') + '">' + code + '</td>';
        }
        var summaryCells = [counts.H, counts.S, counts.I, counts.A, counts.early]
          .map(function (count) { return '<td style="text-align:center;">' + count + '</td>'; }).join('');
        return '<tr><td>' + (index + 1) + '</td><td>' + esc(guru.nama || '') + '</td><td>' + esc(guru.nip || '') + '</td>' + cells + summaryCells + '</tr>';
      }).join('');

      var totalsHtml = '<tr style="font-weight:700;"><td colspan="3">Jumlah Hadir</td>';
      for (var totalDay = 1; totalDay <= 31; totalDay++) {
        totalsHtml += '<td style="text-align:center;">' + (totalDay <= daysInMonth ? (dailyTotals[totalDay] || 0) : '') + '</td>';
      }
      [summaryTotals.H, summaryTotals.S, summaryTotals.I, summaryTotals.A, summaryTotals.early].forEach(function (count) {
        totalsHtml += '<td style="text-align:center;">' + count + '</td>';
      });
      tbody.innerHTML = rowsHtml + totalsHtml + '</tr>';
    } catch (err) {
      window.showToast('error', 'Gagal memuat rekap kehadiran guru: ' + (err.message || err));
    }
  };

  window.downloadKehadiranGuruExcel = async function () {
    if (!CURRENT_USER || CURRENT_USER.role !== 'admin') {
      window.showToast('error', 'Unduh rekap Kehadiran Guru hanya dapat dilakukan super admin.');
      return;
    }
    if (!window.ExcelJS) {
      window.showToast('error', 'Pustaka Excel belum termuat. Periksa koneksi internet lalu coba lagi.', 'Unduh Gagal');
      return;
    }

    try {
      var month = document.getElementById('kehadiranGuruBulan').value;
      var data = await getKehadiranGuruData(month);
      var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      var thresholdLabel = '<' + data.thresholdValue.replace(':', '.');
      var workbook = new ExcelJS.Workbook();
      workbook.creator = 'Absen Smart';
      workbook.created = new Date();

      var detail = workbook.addWorksheet('Data Hasil');
      detail.addRow(['Tanggal', 'NIP/NIK', 'Nama Guru', 'Masuk', 'Pulang', 'Status']);
      var startDate = month + '-01';
      var endDate = data.year + '-' + String(data.monthNumber).padStart(2, '0') + '-' + String(data.daysInMonth).padStart(2, '0');
      var attendanceRes = await sb.from('absensi_guru')
        .select('guru_id, tanggal, waktu_masuk, waktu_pulang, status')
        .gte('tanggal', startDate).lte('tanggal', endDate).order('tanggal', { ascending: true }).limit(100000);
      if (attendanceRes.error) throw new Error('Data absensi: ' + (attendanceRes.error.message || attendanceRes.error));
      var guruById = {};
      data.guruList.forEach(function (guru) { guruById[String(guru.id)] = guru; });
      (attendanceRes.data || []).forEach(function (row) {
        var guru = guruById[String(row.guru_id)] || {};
        detail.addRow([row.tanggal, guru.nip || '', guru.nama || '', row.waktu_masuk || '', row.waktu_pulang || '', row.status || '']);
      });
      [14, 20, 32, 12, 12, 18].forEach(function (width, index) { detail.getColumn(index + 1).width = width; });
      detail.views = [{ state: 'frozen', ySplit: 1 }];

      var ws = workbook.addWorksheet(monthNames[data.monthNumber - 1] + ' ' + data.year);
      var thin = { style: 'thin', color: { argb: 'FF64748B' } };
      var border = { top: thin, left: thin, bottom: thin, right: thin };
      var headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      var fills = {
        H: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF86EFAC' } },
        S: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE047' } },
        I: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF93C5FD' } },
        A: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCA5A5' } }
      };
      ws.mergeCells('D1:AH1');
      ws.mergeCells('AI1:AM1');
      ws.getCell('D1').value = 'Tanggal';
      ws.getCell('AI1').value = 'Ringkasan';
      ws.getCell('D1').fill = ws.getCell('AI1').fill = headerFill;
      ws.getCell('D1').font = ws.getCell('AI1').font = { bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getCell('D1').alignment = ws.getCell('AI1').alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell('A2').value = 'No.';
      ws.getCell('B2').value = 'Nama';
      ws.getCell('C2').value = 'NIP/NIK';
      for (var day = 1; day <= 31; day++) ws.getCell(2, day + 3).value = day;
      ['H', 'S', 'I', 'A', thresholdLabel].forEach(function (label, index) { ws.getCell(2, index + 35).value = label; });
      ws.getRow(2).eachCell(function (cell) {
        cell.fill = headerFill;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
        cell.border = border;
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });

      var dailyTotals = {};
      var summaryTotals = { H: 0, S: 0, I: 0, A: 0, early: 0 };
      data.guruList.forEach(function (guru, index) {
        var rowNumber = index + 3;
        var dayMap = data.attendanceByGuru[String(guru.id)] || {};
        var counts = { H: 0, S: 0, I: 0, A: 0, early: 0 };
        ws.getCell(rowNumber, 1).value = index + 1;
        ws.getCell(rowNumber, 2).value = guru.nama || '';
        ws.getCell(rowNumber, 3).value = String(guru.nip || '');
        for (var currentDay = 1; currentDay <= 31; currentDay++) {
          var record = currentDay <= data.daysInMonth ? dayMap[currentDay] : null;
          var code = record ? record.code : '';
          var cell = ws.getCell(rowNumber, currentDay + 3);
          cell.value = code;
          cell.border = border;
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          if (fills[code]) cell.fill = fills[code];
          if (code && counts[code] !== undefined) {
            counts[code]++;
            summaryTotals[code]++;
            if (code === 'H') dailyTotals[currentDay] = (dailyTotals[currentDay] || 0) + 1;
          }
          if (record && record.early) {
            counts.early++;
            summaryTotals.early++;
          }
        }
        [counts.H, counts.S, counts.I, counts.A, counts.early].forEach(function (count, summaryIndex) {
          var cell = ws.getCell(rowNumber, summaryIndex + 35);
          cell.value = count;
          cell.border = border;
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        });
        for (var column = 1; column <= 39; column++) ws.getCell(rowNumber, column).border = border;
      });

      var totalRow = data.guruList.length + 3;
      ws.mergeCells(totalRow, 1, totalRow, 3);
      ws.getCell(totalRow, 1).value = 'Jumlah Hadir';
      for (var totalDay = 1; totalDay <= 31; totalDay++) {
        ws.getCell(totalRow, totalDay + 3).value = totalDay <= data.daysInMonth ? (dailyTotals[totalDay] || 0) : '';
      }
      [summaryTotals.H, summaryTotals.S, summaryTotals.I, summaryTotals.A, summaryTotals.early].forEach(function (count, summaryIndex) {
        ws.getCell(totalRow, summaryIndex + 35).value = count;
      });
      ws.getRow(totalRow).eachCell(function (cell) {
        cell.border = border;
        cell.font = { bold: true };
      });

      ws.getColumn(1).width = 6;
      ws.getColumn(2).width = 28;
      ws.getColumn(3).width = 18;
      for (var dateColumn = 4; dateColumn <= 34; dateColumn++) ws.getColumn(dateColumn).width = 4;
      for (var summaryColumn = 35; summaryColumn <= 39; summaryColumn++) ws.getColumn(summaryColumn).width = 11;
      ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];
      ws.pageSetup.orientation = 'landscape';
      ws.pageSetup.fitToPage = true;
      ws.pageSetup.fitToWidth = 1;

      var buffer = await workbook.xlsx.writeBuffer();
      var blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'kehadiran_guru_' + month + '.xlsx';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      window.showToast('success', 'Rekap kehadiran guru berhasil diunduh.', 'Unduh Berhasil');
    } catch (err) {
      window.showToast('error', 'Gagal mengunduh rekap kehadiran guru: ' + (err.message || err), 'Unduh Gagal');
    }
  };

  window.downloadRekapExcel = async function () {
    if (!window.ExcelJS) {
      window.showToast('error', 'Pustaka Excel belum termuat. Periksa koneksi internet lalu coba lagi.', 'Unduh Gagal');
      return;
    }
    var bulan = document.getElementById('rekapBulan').value;
    var selectedClass = document.getElementById('rekapKelas').value;
    var waliClasses = await getGuruWaliClasses();
    if (waliClasses.length) {
      if (waliClasses.indexOf(selectedClass) === -1) {
        selectedClass = waliClasses[0];
        document.getElementById('rekapKelas').value = selectedClass;
      }
    }
    if (!bulan) {
      window.showToast('error', 'Pilih bulan terlebih dahulu.', 'Unduh Gagal');
      return;
    }

    var studentQuery = sb.from('siswa').select('id, nisn, nama, kelas').order('nama', { ascending: true });
    if (selectedClass) studentQuery = studentQuery.eq('kelas', selectedClass);
    var studentRes = await studentQuery;
    if (studentRes.error) throw studentRes.error;
    var students = (studentRes.data || []).map(function (s) {
      return { key: String(s.nisn || s.nama || s.id || ''), nisn: s.nisn || '', name: s.nama || '', kelas: s.kelas || '' };
    }).filter(function (s) { return s.key; });
    students.sort(function (a, b) {
      var classCompare = String(a.kelas || '').localeCompare(String(b.kelas || ''), undefined, { numeric: true, sensitivity: 'base' });
      return classCompare !== 0 ? classCompare : String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' });
    });

    var parts = bulan.split('-');
    var year = Number(parts[0]), month = Number(parts[1]);
    var start = bulan + '-01';
    var end = bulan + '-' + String(new Date(year, month, 0).getDate()).padStart(2, '0');
    var attendanceRes = await sb.from('absensi_siswa')
      .select('tanggal, waktu_masuk, status, keterangan, siswa_id, siswa(nisn, nama, kelas)')
      .gte('tanggal', start).lte('tanggal', end).order('tanggal', { ascending: true });
    if (attendanceRes.error) throw attendanceRes.error;
    var attendance = attendanceRes.data || [];

    var statusCode = function (r) {
      var text = ((r.status || '') + ' ' + (r.keterangan || '')).toLowerCase();
      if (text.indexOf('sakit') !== -1) return 'S';
      if (text.indexOf('izin') !== -1) return 'I';
      if (text.indexOf('alpa') !== -1 || text.indexOf('alpha') !== -1) return 'A';
      if (text.indexOf('hadir') !== -1 || text.indexOf('terlambat') !== -1) return 'H';
      return '';
    };
    var studentKey = function (r) {
      var s = r.siswa || {};
      return String(s.nisn || s.nama || r.siswa_id || '');
    };
    var timeMinutes = function (value) {
      var p = String(value || '').split(':');
      if (p.length < 2) return null;
      var m = Number(p[0]) * 60 + Number(p[1]);
      return isFinite(m) ? m : null;
    };
    var thresholdValue = getBatasMasukPagi();
    var threshold = timeMinutes(thresholdValue);
    if (threshold == null) threshold = 420;

    var workbook = new ExcelJS.Workbook();
    workbook.creator = 'Absen Smart';
    workbook.created = new Date();
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    var detail = workbook.addWorksheet('Data Hasil');
    detail.addRow(['Tanggal', 'NISN', 'Nama Siswa', 'Kelas', 'Masuk', 'Pulang', 'Status', 'Keterangan']);
    attendance.forEach(function (r) {
      var s = r.siswa || {};
      detail.addRow([r.tanggal, s.nisn || '', s.nama || '', s.kelas || '', r.waktu_masuk || '', '', r.status || '', r.keterangan || '']);
    });
    [12, 16, 24, 12, 12, 12, 16, 28].forEach(function (w, i) { detail.getColumn(i + 1).width = w; });
    detail.views = [{ state: 'frozen', ySplit: 1 }];

    var ws = workbook.addWorksheet(monthNames[month - 1] + ' ' + year);
    var thin = { style: 'thin', color: { argb: 'FF64748B' } };
    var border = { top: thin, left: thin, bottom: thin, right: thin };
    var headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    var fills = {
      H: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF86EFAC' } },
      S: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE047' } },
      I: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF93C5FD' } },
      A: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCA5A5' } }
    };
    ws.mergeCells('E1:AI1'); ws.getCell('E1').value = 'Tanggal';
    ws.mergeCells('AJ1:AN1'); ws.getCell('AJ1').value = 'Ringkasan';
    ws.getCell('E1').fill = ws.getCell('AJ1').fill = headerFill;
    ws.getCell('E1').font = ws.getCell('AJ1').font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getCell('E1').alignment = ws.getCell('AJ1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell('A2').value = 'No.'; ws.getCell('B2').value = 'Nama'; ws.getCell('C2').value = 'NISN'; ws.getCell('D2').value = 'Kelas';
    for (var d = 1; d <= 31; d++) ws.getCell(2, 4 + d).value = d;
    ['H', 'S', 'I', 'A', '< ' + thresholdValue].forEach(function (v, i) { ws.getCell(2, 36 + i).value = v; });
    ws.getRow(2).eachCell(function (cell) {
      cell.fill = headerFill; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }; cell.border = border;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    var perStudentDay = {};
    attendance.forEach(function (r) {
      var key = studentKey(r), day = Number(String(r.tanggal).slice(8, 10));
      if (!perStudentDay[key]) perStudentDay[key] = {};
      var code = statusCode(r);
      if (code && (!perStudentDay[key][day] || code === 'H')) perStudentDay[key][day] = code;
    });
    students.forEach(function (st, idx) {
      var rowNum = idx + 3;
      ws.getCell(rowNum, 1).value = idx + 1;
      ws.getCell(rowNum, 2).value = st.name;
      ws.getCell(rowNum, 3).value = String(st.nisn);
      ws.getCell(rowNum, 4).value = st.kelas;
      var counts = { H: 0, S: 0, I: 0, A: 0 }, earlyDays = {};
      for (var day = 1; day <= 31; day++) {
        var code = (perStudentDay[st.key] || {})[day] || '';
        var cell = ws.getCell(rowNum, 4 + day);
        cell.value = code; cell.border = border; cell.alignment = { horizontal: 'center', vertical: 'middle' };
        if (fills[code]) cell.fill = fills[code];
        if (counts[code] !== undefined) counts[code]++;
        attendance.forEach(function (r) {
          var m = timeMinutes(r.waktu_masuk);
          if (code === 'H' && studentKey(r) === st.key && Number(String(r.tanggal).slice(8, 10)) === day && statusCode(r) === 'H' && m != null && m < threshold) earlyDays[day] = true;
        });
      }
      ['H', 'S', 'I', 'A'].forEach(function (code, i) { ws.getCell(rowNum, 36 + i).value = counts[code] || 0; });
      ws.getCell(rowNum, 40).value = Object.keys(earlyDays).length;
      for (var c = 1; c <= 40; c++) { ws.getCell(rowNum, c).border = border; }
    });

    var classes = [];
    students.forEach(function (s) { if (s.kelas && classes.indexOf(s.kelas) === -1) classes.push(s.kelas); });
    classes.sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); });
    var bottom = students.length + 3;
    classes.forEach(function (className, classIndex) {
      var totalRow = bottom + classIndex;
      ws.mergeCells(totalRow, 1, totalRow, 3);
      ws.getCell(totalRow, 1).value = 'Jumlah Total H - ' + className;
      ws.getCell(totalRow, 4).value = className;
      for (var day = 1; day <= 31; day++) {
        var keys = {};
        attendance.forEach(function (r) {
          var s = r.siswa || {};
          if (String(s.kelas || '') === className && Number(String(r.tanggal).slice(8, 10)) === day && statusCode(r) === 'H') keys[studentKey(r)] = true;
        });
        ws.getCell(totalRow, 4 + day).value = Object.keys(keys).length;
      }
      ws.getRow(totalRow).eachCell(function (cell) { cell.border = border; cell.font = { bold: true }; });
    });

    ws.getColumn(1).width = 6; ws.getColumn(2).width = 24; ws.getColumn(3).width = 16; ws.getColumn(4).width = 12;
    for (var dc = 5; dc <= 35; dc++) ws.getColumn(dc).width = 4;
    for (var sc = 36; sc <= 40; sc++) ws.getColumn(sc).width = 11;
    ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 2 }];
    ws.pageSetup.orientation = 'landscape';
    ws.pageSetup.fitToPage = true;
    ws.pageSetup.fitToWidth = 1;

    var buffer = await workbook.xlsx.writeBuffer();
    var blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'rekap_kehadiran_' + (selectedClass ? selectedClass + '_' : '') + bulan + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    window.showToast('success', 'File rekap Excel berhasil diunduh.', 'Unduh Berhasil');
  };

  window.cetakLaporan = function () { window.print(); };

  window.exportLaporanCSV = async function (tipe) {
    var lines = [];
    function csvRow(arr) {
      return arr.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
    }

    var filename = '';
    if (tipe === 'guru') {
      var d1 = document.getElementById('lapGuruDari').value || todayISO();
      var d2 = document.getElementById('lapGuruSampai').value || todayISO();
      filename = 'laporan_guru_' + d1 + '_sd_' + d2 + '.csv';
      lines.push(csvRow(['Tanggal', 'NIP', 'Nama Guru', 'Jabatan', 'Jadwal', 'Masuk', 'Pulang', 'Jarak Masuk (m)', 'Jarak Pulang (m)', 'Status', 'Keterangan', 'Catatan', 'Lampiran']));
      cacheLapGuru.forEach(function (r) {
        var g = r.guru || {};
        var ketepatan = getKeteranganKetepatan(r.waktu_masuk);
        lines.push(csvRow([r.tanggal, g.nip, g.nama, g.jabatan, r.jadwal_nama || '', r.waktu_masuk || '', r.waktu_pulang || '', r.jarak_masuk || '', r.jarak_pulang || '', r.status, ketepatan, getCatatanKehadiran(r.keterangan, r.status, ketepatan), r.lampiran_keterangan || '']));
      });
      var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      window.showToast('success', 'File ' + filename + ' berhasil diekspor.', 'Ekspor Berhasil');
      return;
    }

    var s1 = document.getElementById('lapSiswaDari').value || todayISO();
    var s2 = document.getElementById('lapSiswaSampai').value || todayISO();
    var kls = document.getElementById('lapSiswaKelas').value || 'semua_kelas';
    filename = 'laporan_siswa_' + kls + '_' + s1 + '_sd_' + s2 + '.xlsx';
    if (!window.ExcelJS) {
      window.showToast('error', 'Pustaka Excel belum termuat. Periksa koneksi internet lalu coba lagi.', 'Ekspor Gagal');
      return;
    }
    if (!cacheLapSiswa.length) {
      window.showToast('error', 'Tidak ada data hasil scan pada periode ini.', 'Ekspor Gagal');
      return;
    }

    var selectedClass = document.getElementById('lapSiswaKelas').value;
    var allStudentsQuery = sb.from('siswa').select('id, nisn, nama, kelas').order('nama', { ascending: true });
    if (selectedClass) allStudentsQuery = allStudentsQuery.eq('kelas', selectedClass);
    var allStudentsRes = await allStudentsQuery;
    if (allStudentsRes.error) throw allStudentsRes.error;
    var allStudents = (allStudentsRes.data || []).map(function (s) {
      return {
        key: String(s.nisn || s.nama || s.id || ''),
        name: s.nama || '',
        kelas: s.kelas || '',
        nisn: s.nisn || ''
      };
    }).filter(function (s) { return s.key; });
    if (!allStudents.length) {
      var fallbackStudents = {};
      cacheLapSiswa.forEach(function (r) {
        var s = r.siswa || {};
        var key = studentKey(r);
        if (key) fallbackStudents[key] = { key: key, name: s.nama || '', kelas: s.kelas || '', nisn: s.nisn || '' };
      });
      allStudents = Object.keys(fallbackStudents).map(function (key) { return fallbackStudents[key]; });
    }
    allStudents.sort(function (a, b) {
      var classCompare = String(a.kelas || '').localeCompare(String(b.kelas || ''), undefined, { numeric: true, sensitivity: 'base' });
      if (classCompare !== 0) return classCompare;
      return String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' });
    });
    var studentClassByKey = {};
    allStudents.forEach(function (s) { studentClassByKey[s.key] = s.kelas || ''; });

    var workbook = new ExcelJS.Workbook();
    workbook.creator = 'Absen Smart';
    workbook.created = new Date();

    var statusCode = function (r) {
      var text = ((r.status || '') + ' ' + (r.keterangan || '')).toLowerCase();
      if (text.indexOf('sakit') !== -1) return 'S';
      if (text.indexOf('izin') !== -1) return 'I';
      if (text.indexOf('alpa') !== -1 || text.indexOf('alpha') !== -1) return 'A';
      if (text.indexOf('hadir') !== -1 || text.indexOf('terlambat') !== -1) return 'H';
      return '';
    };
    var studentKey = function (r) {
      var s = r.siswa || {};
      return String(s.nisn || s.nama || r.siswa_id || '');
    };
    var timeMinutes = function (value) {
      var parts = String(value || '').trim().split(':');
      if (parts.length < 2) return null;
      var minutes = Number(parts[0]) * 60 + Number(parts[1]);
      return isFinite(minutes) ? minutes : null;
    };
    var threshold = timeMinutes(getBatasMasukPagi());
    if (threshold == null) threshold = 420;

    var thin = { style: 'thin', color: { argb: 'FF64748B' } };
    var border = { top: thin, left: thin, bottom: thin, right: thin };
    var headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    var fills = {
      H: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF86EFAC' } },
      S: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE047' } },
      I: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF93C5FD' } },
      A: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCA5A5' } }
    };

    var detail = workbook.addWorksheet('Data Hasil');
    detail.addRow(['Tanggal', 'NISN', 'Nama Siswa', 'Kelas', 'Jadwal', 'Masuk', 'Pulang', 'Status', 'Keterangan', 'Catatan']);
    detail.getRow(1).eachCell(function (cell) {
      cell.fill = headerFill; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.border = border;
    });
    cacheLapSiswa.forEach(function (r) {
      var s = r.siswa || {};
      var ketepatan = getKeteranganKetepatan(r.waktu_masuk);
      detail.addRow([r.tanggal, s.nisn || '', s.nama || '', s.kelas || '', r.jadwal_nama || '', r.waktu_masuk || '', r.waktu_pulang || '', r.status || '', ketepatan, getCatatanKehadiran(r.keterangan, r.status, ketepatan)]);
    });
    detail.views = [{ state: 'frozen', ySplit: 1 }];
    detail.autoFilter = { from: 'A1', to: 'J' + Math.max(1, detail.rowCount) };
    [12, 16, 24, 12, 18, 12, 12, 16, 16, 28].forEach(function (w, i) { detail.getColumn(i + 1).width = w; });

    var years = {};
    cacheLapSiswa.forEach(function (r) {
      var year = String(r.tanggal || '').slice(0, 4);
      if (/^\d{4}$/.test(year)) years[year] = true;
    });
    var monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

    Object.keys(years).sort().forEach(function (year) {
      var yearRows = cacheLapSiswa.filter(function (r) { return String(r.tanggal || '').slice(0, 4) === year; });
      var studentList = allStudents.slice().sort(function (a, b) {
        var classCompare = String(a.kelas || '').localeCompare(String(b.kelas || ''), undefined, { numeric: true, sensitivity: 'base' });
        if (classCompare !== 0) return classCompare;
        return String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' });
      });

      for (var month = 1; month <= 12; month++) {
        var ym = year + '-' + String(month).padStart(2, '0');
        var rows = yearRows.filter(function (r) { return String(r.tanggal || '').slice(0, 7) === ym; });
        var ws = workbook.addWorksheet(monthNames[month - 1] + ' ' + year);
        ws.mergeCells('E1:AI1'); ws.getCell('E1').value = 'Tanggal';
        ws.mergeCells('AJ1:AN1'); ws.getCell('AJ1').value = 'Ringkasan';
        ws.getCell('E1').alignment = ws.getCell('AJ1').alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getCell('E1').fill = ws.getCell('AJ1').fill = headerFill;
        ws.getCell('E1').font = ws.getCell('AJ1').font = { bold: true, color: { argb: 'FFFFFFFF' } };

        ws.getCell('A2').value = 'No.';
        ws.getCell('B2').value = 'Nama';
        ws.getCell('C2').value = 'NISN';
        ws.getCell('D2').value = 'Kelas';
        for (var d = 1; d <= 31; d++) ws.getCell(2, 4 + d).value = d;
        var thresholdText = getBatasMasukPagi();
        ['H', 'S', 'I', 'A', '< ' + thresholdText].forEach(function (v, i) { ws.getCell(2, 36 + i).value = v; });
        ws.getRow(2).eachCell(function (cell) {
          cell.fill = headerFill; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }; cell.border = border;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });

        var perStudentDay = {};
        rows.forEach(function (r) {
          var key = studentKey(r);
          var day = Number(String(r.tanggal).slice(8, 10));
          if (!perStudentDay[key]) perStudentDay[key] = {};
          var code = statusCode(r);
          if (code && (!perStudentDay[key][day] || code === 'H')) perStudentDay[key][day] = code;
        });

        studentList.forEach(function (st, idx) {
          var rowNum = idx + 3;
          ws.getCell(rowNum, 1).value = idx + 1;
          ws.getCell(rowNum, 2).value = st.name;
          ws.getCell(rowNum, 3).value = String(st.nisn);
          ws.getCell(rowNum, 4).value = st.kelas;
          for (var day = 1; day <= 31; day++) {
            var code = (perStudentDay[st.key] || {})[day] || '';
            var cell = ws.getCell(rowNum, 4 + day);
            cell.value = code;
            cell.border = border;
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            if (fills[code]) cell.fill = fills[code];
          }
          var counts = { H: 0, S: 0, I: 0, A: 0 };
          Object.keys(perStudentDay[st.key] || {}).forEach(function (dayKey) {
            var code = perStudentDay[st.key][dayKey];
            counts[code] = (counts[code] || 0) + 1;
          });
          ['H', 'S', 'I', 'A'].forEach(function (code, i) { ws.getCell(rowNum, 36 + i).value = counts[code] || 0; });
          var earlyDays = {};
          rows.forEach(function (r) {
            if (studentKey(r) === st.key && statusCode(r) === 'H') {
              var minutes = timeMinutes(r.waktu_masuk);
              if (minutes != null && minutes < threshold) earlyDays[String(r.tanggal).slice(8, 10)] = true;
            }
          });
          ws.getCell(rowNum, 40).value = Object.keys(earlyDays).length;
          for (var c = 1; c <= 40; c++) {
            ws.getCell(rowNum, c).border = border;
            ws.getCell(rowNum, c).alignment = ws.getCell(rowNum, c).alignment || { vertical: 'middle' };
          }
        });

        var classes = [];
        studentList.forEach(function (st) {
          var className = String(st.kelas || '');
          if (className && classes.indexOf(className) === -1) classes.push(className);
        });
        classes.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); });
        var bottom = studentList.length + 3;
        classes.forEach(function (className, classIndex) {
          var totalRow = bottom + classIndex;
          ws.mergeCells(totalRow, 1, totalRow, 3);
          ws.getCell(totalRow, 1).value = 'Jumlah Total H - ' + className;
          ws.getCell(totalRow, 4).value = className;
          for (var mergeCol = 1; mergeCol <= 4; mergeCol++) {
            ws.getCell(totalRow, mergeCol).border = border;
          }
          for (var day2 = 1; day2 <= 31; day2++) {
            var attendingStudents = {};
            rows.forEach(function (r) {
              var key = studentKey(r);
              var s = r.siswa || {};
              var isClass = String(s.kelas || studentClassByKey[key] || '') === className;
              if (isClass && Number(String(r.tanggal).slice(8, 10)) === day2 && statusCode(r) === 'H') {
                attendingStudents[studentKey(r)] = true;
              }
            });
            ws.getCell(totalRow, 4 + day2).value = Object.keys(attendingStudents).length;
          }
          ws.getRow(totalRow).eachCell(function (cell) {
            cell.border = border; cell.font = { bold: true }; cell.alignment = { horizontal: 'center', vertical: 'middle' };
          });
        });
        ws.getColumn(1).width = 6; ws.getColumn(2).width = 24; ws.getColumn(3).width = 12; ws.getColumn(4).width = 16;
        for (var dc = 5; dc <= 35; dc++) ws.getColumn(dc).width = 4;
        for (var sc = 36; sc <= 40; sc++) ws.getColumn(sc).width = 11;
        ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 2 }];
        ws.pageSetup.orientation = 'landscape';
        ws.pageSetup.fitToPage = true;
        ws.pageSetup.fitToWidth = 1;
      }
    });

    var buffer = await workbook.xlsx.writeBuffer();
    var blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    window.showToast('success', 'File ' + filename + ' berhasil diekspor.', 'Ekspor Berhasil');
  };

  // ==================== KELOLA JADWAL KUSTOM (PER HARI + MODAL) ====================
  function renderModalJadwalDaysTable(detailObj) {
    var tb = document.getElementById('tbodyModalJadwalHari');
    tb.innerHTML = DAYS_META.map(function (d) {
      var cfg = detailObj[d.key] || { aktif: d.defAktif, masuk: d.defMasuk, pulang: d.defPulang };
      return '<tr id="rowDay_' + d.key + '" class="' + (cfg.aktif ? '' : 'day-off') + '">' +
        '<td><strong>' + d.full + '</strong></td>' +
        '<td><label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0;font-weight:600;">' +
          '<input type="checkbox" id="dayAktif_' + d.key + '" ' + (cfg.aktif ? 'checked' : '') + ' onchange="onToggleDayAktif(\'' + d.key + '\')">' +
          '<span id="dayLbl_' + d.key + '">' + (cfg.aktif ? 'Aktif' : 'Libur') + '</span>' +
        '</label></td>' +
        '<td><input type="time" id="dayMasuk_' + d.key + '" class="form-control" style="padding:6px 9px;" value="' + esc(cfg.masuk) + '" ' + (cfg.aktif ? '' : 'disabled') + ' required></td>' +
        '<td><input type="time" id="dayPulang_' + d.key + '" class="form-control" style="padding:6px 9px;" value="' + esc(cfg.pulang) + '" ' + (cfg.aktif ? '' : 'disabled') + ' required></td>' +
        '</tr>';
    }).join('');
  }

  window.onToggleDayAktif = function (dayKey) {
    var chk = document.getElementById('dayAktif_' + dayKey);
    var on = chk && chk.checked;
    var row = document.getElementById('rowDay_' + dayKey);
    var lbl = document.getElementById('dayLbl_' + dayKey);
    var mIn = document.getElementById('dayMasuk_' + dayKey);
    var mOut = document.getElementById('dayPulang_' + dayKey);
    if (row) row.classList.toggle('day-off', !on);
    if (lbl) lbl.textContent = on ? 'Aktif' : 'Libur';
    if (mIn) mIn.disabled = !on;
    if (mOut) mOut.disabled = !on;
  };

  window.samakanJamSenin = function () {
    var inSen = document.getElementById('dayMasuk_1').value || '07:30';
    var outSen = document.getElementById('dayPulang_1').value || '14:00';
    DAYS_META.forEach(function (d) {
      if (d.key === '1') return;
      var chk = document.getElementById('dayAktif_' + d.key);
      if (chk && chk.checked) {
        document.getElementById('dayMasuk_' + d.key).value = inSen;
        document.getElementById('dayPulang_' + d.key).value = outSen;
      }
    });
    window.showToast('info', 'Jam Senin (' + inSen + ' – ' + outSen + ') disalin ke semua hari aktif.', 'Jam Disamakan');
  };

  window.openModalJadwal = function (editId) {
    var j = editId ? findJadwalById(editId) : null;
    document.getElementById('jadEditId').value = j ? j.id : '';
    document.getElementById('jadNama').value = j ? (j.nama_jadwal || '') : '';
    document.getElementById('jadToleransi').value = j && j.toleransi_menit != null ? j.toleransi_menit : 5;
    document.getElementById('jadKet').value = j ? (j.keterangan || '') : '';
    document.getElementById('titleModalJadwal').textContent = j ? ('✏️ Edit Jadwal: ' + j.nama_jadwal) : '➕ Buat Jadwal Kustom Baru';
    document.getElementById('btnSimpanJadwal').textContent = j ? '💾 Simpan Perubahan' : '💾 Simpan Jadwal';
    renderModalJadwalDaysTable(normalizeDetailHari(j));
    window.openModal('modalJadwal');
  };

  window.hapusMasterJadwal = async function (id) {
    if (cacheJadwal.length <= 1) {
      window.showToast('warning', 'Minimal harus ada 1 jadwal aktif di sistem.');
      return;
    }
    if (!confirm('Hapus jadwal ini? Pastikan tidak ada kelas yang sedang menggunakannya.')) return;
    var res = await sb.from('jadwal').delete().eq('id', id);
    if (res.error) window.showToast('error', 'Gagal menghapus jadwal (mungkin masih dipakai kelas siswa): ' + res.error.message, 'Gagal Hapus');
    else {
      window.showToast('success', 'Jadwal kustom berhasil dihapus.', 'Jadwal Dihapus');
      await initViewJadwal();
    }
  };

  window.simpanJadwalKelas = async function (idx, kelas) {
    var sel = document.getElementById('selJadKelas_' + idx);
    var wali = document.getElementById('inWaliKelas_' + idx);
    if (!sel) return;
    var payload = {
      kelas: kelas,
      jadwal_id: parseInt(sel.value, 10),
      wali_kelas: wali ? wali.value.trim() : '',
      updated_at: new Date().toISOString()
    };
    var res = await sb.from('kelas_jadwal').upsert(payload, { onConflict: 'kelas' });
    if (res.error) window.showToast('error', 'Gagal menyimpan jadwal kelas ' + kelas + ': ' + res.error.message);
    else {
      window.showToast('success', 'Jadwal & wali kelas ' + kelas + ' berhasil disimpan.', 'Jadwal Kelas Disimpan');
      await loadSettingAndSchedules();
    }
  };

  window.terapkanJadwalSemuaGuru = async function () {
    var jid = parseInt(document.getElementById('selectDefaultJadwalGuru').value, 10);
    var resetEx = document.getElementById('chkResetPengecualianGuru').checked;
    if (!jid) return window.showToast('warning', 'Pilih jadwal terlebih dahulu.');
    var res = await sb.rpc('rpc_apply_jadwal_all_guru', {
      p_admin_id: CURRENT_USER.id,
      p_jadwal_id: jid,
      p_reset_pengecualian: resetEx
    });
    if (res.error) window.showToast('error', res.error.message);
    else {
      window.showToast(res.data.status, res.data.message, 'Jadwal Guru Diperbarui');
      await initViewJadwal();
    }
  };

  window.simpanJadwalGuruSatu = async function (guruId) {
    var sel = document.getElementById('selJadGuru_' + guruId);
    if (!sel) return;
    var val = sel.value === '' ? null : parseInt(sel.value, 10);
    var res = await sb.from('guru').update({ jadwal_id: val }).eq('id', guruId);
    if (res.error) window.showToast('error', 'Gagal menyimpan jadwal guru: ' + res.error.message);
    else {
      window.showToast('success', val ? 'Pengecualian jadwal khusus guru berhasil disimpan.' : 'Guru dikembalikan mengikuti Jadwal Default Semua Guru.', 'Jadwal Guru Disimpan');
      await initViewJadwal();
    }
  };

  async function initViewJadwal() {
    await loadSettingAndSchedules();

    document.getElementById('countMasterJadwal').textContent = cacheJadwal.length;
    var defGid = APP_SETTING && APP_SETTING.default_jadwal_guru_id;

    document.getElementById('tbodyMasterJadwal').innerHTML = cacheJadwal.map(function (j) {
      var isDef = String(j.id) === String(defGid);
      var det = normalizeDetailHari(j);
      var chipsHtml = '<div class="day-chip-list">' + DAYS_META.map(function (d) {
        var c = det[d.key];
        if (!c.aktif) return '<span class="day-chip off">' + d.short + ': Libur</span>';
        return '<span class="day-chip">' + d.short + ' ' + esc(c.masuk) + '–' + esc(c.pulang) + '</span>';
      }).join('') + '</div>';

      return '<tr>' +
        '<td style="min-width:170px;"><strong>' + esc(j.nama_jadwal) + '</strong>' + (isDef ? '<br><span class="badge badge-success" style="margin-top:4px;">Default Guru</span>' : '') + (j.keterangan ? '<div style="font-size:11px;color:var(--text-muted);margin-top:3px;">' + esc(j.keterangan) + '</div>' : '') + '</td>' +
        '<td>' + chipsHtml + '</td>' +
        '<td style="white-space:nowrap;">+' + (j.toleransi_menit || 0) + ' mnt</td>' +
        '<td style="white-space:nowrap;display:flex;gap:6px;">' +
          '<button type="button" class="btn btn-outline btn-sm" onclick="openModalJadwal(' + j.id + ')">✏️ Edit</button>' +
          '<button type="button" class="btn btn-danger btn-sm" onclick="hapusMasterJadwal(' + j.id + ')">Hapus</button>' +
        '</td></tr>';
    }).join('');

    var selDefG = document.getElementById('selectDefaultJadwalGuru');
    selDefG.innerHTML = cacheJadwal.map(function (j) {
      return '<option value="' + j.id + '"' + (String(j.id) === String(defGid) ? ' selected' : '') + '>' + esc(j.nama_jadwal) + '</option>';
    }).join('');

    var resS = await sb.from('siswa').select('kelas').order('kelas', { ascending: true });
    var kelasUnik = [];
    (resS.data || []).forEach(function (r) {
      if (r.kelas && kelasUnik.indexOf(r.kelas) === -1) kelasUnik.push(r.kelas);
    });
    Object.keys(cacheKelasJadwal).forEach(function (k) {
      if (kelasUnik.indexOf(k) === -1) kelasUnik.push(k);
    });
    kelasUnik.sort();

    var tbKJ = document.getElementById('tbodyKelasJadwal');
    if (!kelasUnik.length) {
      tbKJ.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:20px;">Tambahkan data siswa terlebih dahulu agar daftar kelas muncul.</td></tr>';
    } else {
      tbKJ.innerHTML = kelasUnik.map(function (k, idx) {
        var cur = cacheKelasJadwal[k];
        var curJid = cur ? cur.jadwal_id : (cacheJadwal[0] ? cacheJadwal[0].id : '');
        var curWali = cur ? (cur.wali_kelas || '') : '';
        var opts = cacheJadwal.map(function (j) {
          return '<option value="' + j.id + '"' + (String(j.id) === String(curJid) ? ' selected' : '') + '>' + esc(j.nama_jadwal) + '</option>';
        }).join('');
        return '<tr>' +
          '<td><span class="badge badge-info">' + esc(k) + '</span></td>' +
          '<td><select id="selJadKelas_' + idx + '" class="form-control" style="min-width:130px;padding:6px 8px;font-size:13px;">' + opts + '</select></td>' +
          '<td><input type="text" id="inWaliKelas_' + idx + '" class="form-control" style="min-width:125px;padding:6px 8px;font-size:13px;" value="' + esc(curWali) + '" placeholder="Nama Wali Kelas"></td>' +
          '<td><button type="button" class="btn btn-supa btn-sm" onclick="simpanJadwalKelas(' + idx + ', \'' + esc(k).replace(/'/g, '') + '\')">Simpan</button></td>' +
          '</tr>';
      }).join('');
    }

    var resG = await sb.from('guru').select('id, nama, jabatan, jadwal_id').order('nama', { ascending: true });
    var gurus = resG.data || [];
    var defObj = findJadwalById(defGid) || cacheJadwal[0];
    var defLbl = defObj ? ('Ikut Default (' + defObj.nama_jadwal + ')') : 'Ikut Default Guru';

    document.getElementById('tbodyGuruJadwal').innerHTML = gurus.map(function (g) {
      var opts = '<option value=""' + (!g.jadwal_id ? ' selected' : '') + '>' + esc(defLbl) + '</option>' +
        cacheJadwal.map(function (j) {
          return '<option value="' + j.id + '"' + (String(g.jadwal_id) === String(j.id) ? ' selected' : '') + '>★ Khusus: ' + esc(j.nama_jadwal) + '</option>';
        }).join('');
      return '<tr>' +
        '<td><strong>' + esc(g.nama) + '</strong><br><small style="color:var(--text-muted);">' + esc(g.jabatan) + '</small></td>' +
        '<td><select id="selJadGuru_' + g.id + '" class="form-control" style="padding:6px 8px;font-size:13px;">' + opts + '</select></td>' +
        '<td><button type="button" class="btn btn-outline btn-sm" onclick="simpanJadwalGuruSatu(' + g.id + ')">Simpan</button></td></tr>';
    }).join('');
  }

  // ==================== PANEL ADMIN (BIG TILES + MODALS) ====================
  window.bukaAdminTab = function (nama, btn) {
    document.querySelectorAll('.admin-pane').forEach(function (p) { p.classList.add('hidden'); });
    document.querySelectorAll('.admin-tile-btn').forEach(function (b) { b.classList.remove('active'); });
    document.getElementById('admin-tab-' + nama).classList.remove('hidden');
    if (btn) btn.classList.add('active');
  };

  async function initViewAdmin() {
    await loadSettingAndSchedules();
    if (APP_SETTING) {
      document.getElementById('setNama').value = APP_SETTING.nama_sekolah || '';
      document.getElementById('setAlamat').value = APP_SETTING.alamat || '';
      document.getElementById('setTahunAjaran').value = APP_SETTING.tahun_ajaran || '2026/2027';
      document.getElementById('setLat').value = APP_SETTING.latitude || '';
      document.getElementById('setLng').value = APP_SETTING.longitude || '';
      document.getElementById('setRadius').value = APP_SETTING.radius_meter || 100;
      document.getElementById('setZona').value = APP_SETTING.zona_waktu || 'Asia/Jakarta';
      document.getElementById('setKepsek').value = APP_SETTING.nama_kepsek || '';
      document.getElementById('setNipKepsek').value = APP_SETTING.nip_kepsek || '';
      document.getElementById('setKotaTtd').value = APP_SETTING.kota_ttd || '';

      var prevLogo = document.getElementById('previewLogoSekolah');
      if (APP_SETTING.logo_url) {
        prevLogo.src = APP_SETTING.logo_url;
        prevLogo.classList.remove('hidden');
      } else {
        prevLogo.classList.add('hidden');
      }
    }

    await Promise.all([loadAdminSiswa(), loadAdminGuru(), loadWaSettings(), loadWaLogs(false)]);
  }

  window.uploadLogoSekolah = async function () {
    var inp = document.getElementById('inputLogoSekolah');
    if (!inp.files || !inp.files[0]) return window.showToast('warning', 'Pilih file gambar logo sekolah terlebih dahulu.');
    var btn = document.getElementById('btnUploadLogo');
    btn.disabled = true;
    btn.textContent = 'Mengunggah...';
    try {
      var comp = await compressImageFile(inp.files[0], 220, 220, 0.85);
      var url = await uploadToBucketOrFallback(FOTO_BUCKET, 'logo/school_logo.jpg', comp.blob, comp.dataUrl);
      if (!url || url === '') throw new Error('Server tidak mengembalikan URL logo');
      var res = await sb.from('pengaturan_sekolah').update({ logo_url: url }).eq('id', APP_SETTING.id);
      if (res.error) throw res.error;
      await loadSettingAndSchedules();
      renderSidebar('admin');
      var prev = document.getElementById('previewLogoSekolah');
      prev.src = url;
      prev.classList.remove('hidden');
      inp.value = '';
      window.showToast('success', 'Logo sekolah berhasil dipasang untuk kartu pelajar & kop laporan.', 'Logo Tersimpan');
    } catch (err) {
      window.showToast('error', 'Gagal mengunggah logo: ' + (err.message || err));
    } finally {
      btn.disabled = false;
      btn.textContent = '⬆️ Unggah & Pasang Logo';
    }
  };

  // Modal Tambah / Edit Siswa
  window.openModalSiswa = function (siswaId) {
    var s = null;
    if (siswaId) {
      for (var i = 0; i < cacheAllSiswa.length; i++) {
        if (String(cacheAllSiswa[i].id) === String(siswaId)) { s = cacheAllSiswa[i]; break; }
      }
    }
    document.getElementById('formModalSiswa').reset();
    document.getElementById('siswaEditId').value = s ? s.id : '';
    document.getElementById('inSiswaNisn').value = s ? (s.nisn || '') : '';
    document.getElementById('inSiswaKelas').value = s ? (s.kelas || '') : '';
    document.getElementById('inSiswaNama').value = s ? (s.nama || '') : '';
    document.getElementById('inSiswaHp').value = s ? (s.no_hp_ortu || '') : '';
    document.getElementById('inSiswaAkunBelajar').value = s ? (s.akun_belajar || '') : '';
    document.getElementById('titleModalSiswa').textContent = s ? ('✏️ Edit Siswa: ' + s.nama) : '➕ Tambah Siswa Baru';
    document.getElementById('btnSimpanSiswa').textContent = s ? '💾 Simpan Perubahan' : '💾 Simpan Siswa';
    window.openModal('modalSiswa');
  };

  // Modal Tambah / Edit Guru
  window.openModalGuru = function (guruId) {
    var g = null;
    if (guruId) {
      for (var i = 0; i < cacheAllGuru.length; i++) {
        if (String(cacheAllGuru[i].id) === String(guruId)) { g = cacheAllGuru[i]; break; }
      }
    }
    var selG = document.getElementById('inGuruJadwal');
    selG.innerHTML = '<option value="">Ikut Jadwal Default Guru</option>' + cacheJadwal.map(function (j) {
      return '<option value="' + j.id + '">Pengecualian: ' + esc(j.nama_jadwal) + '</option>';
    }).join('');

    document.getElementById('formModalGuru').reset();
    document.getElementById('guruEditId').value = g ? g.id : '';
    document.getElementById('inGuruNip').value = g ? (g.nip || '') : '';
    document.getElementById('inGuruNip').readOnly = Boolean(g);
    document.getElementById('inGuruNama').value = g ? (g.nama || '') : '';
    document.getElementById('inGuruJabatan').value = g ? (g.jabatan || '') : '';
    document.getElementById('inGuruJadwal').value = (g && g.jadwal_id) ? String(g.jadwal_id) : '';
    document.getElementById('wrapInGuruPass').classList.toggle('hidden', Boolean(g));
    document.getElementById('inGuruPass').value = 'guru123';
    document.getElementById('titleModalGuru').textContent = g ? ('✏️ Edit Guru: ' + g.nama) : '➕ Tambah Guru Baru';
    document.getElementById('btnSimpanGuru').textContent = g ? '💾 Simpan Perubahan' : '💾 Simpan Guru';
    window.openModal('modalGuru');
  };

  async function loadAdminSiswa() {
    var res = await sb.from('siswa').select('*').order('kelas', { ascending: true }).order('nama', { ascending: true });
    var rows = res.data || [];
    cacheAllSiswa = rows;
    document.getElementById('countAdminSiswa').textContent = rows.length;
    document.getElementById('tabCountSiswa').textContent = rows.length;
    if (!rows.length) {
      document.getElementById('tbodyAdminSiswa').innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:26px;">Belum ada data siswa. Klik tombol <strong>Tambah Siswa</strong> di kanan atas.</td></tr>';
      return;
    }
    document.getElementById('tbodyAdminSiswa').innerHTML = rows.map(function (s) {
      var fotoHtml = s.foto_url
        ? '<img class="photo-thumb-sm" src="' + esc(s.foto_url) + '" alt="Foto" style="cursor:pointer;" onclick="openFotoModal(this.src, \'' + esc(s.nama).replace(/'/g, '') + '\')">'
        : '<div class="avatar avatar-sm">' + esc(getInitials(s.nama)) + '</div>';
      var hpText = s.no_hp_ortu ? '<code>' + esc(s.no_hp_ortu) + '</code>' : '<span style="color:var(--text-light);font-size:12px;">Belum diisi</span>';
      var jadName = getJadwalNamaForKelas(s.kelas);
      return '<tr>' +
        '<td>' + fotoHtml + '</td>' +
        '<td><strong>' + esc(s.nama) + '</strong><br><small style="color:var(--text-muted);">NISN: ' + esc(s.nisn) + '</small></td>' +
        '<td><span class="badge badge-info">' + esc(s.kelas) + '</span><br><small style="color:var(--text-muted);">🗓️ ' + esc(jadName) + '</small></td>' +
        '<td>' + hpText + '</td>' +
        '<td>' + (s.akun_belajar ? '<code>' + esc(s.akun_belajar) + '</code>' : '<span style="color:var(--text-light);font-size:12px;">Belum diisi</span>') + '</td>' +
        '<td><code>' + esc(s.barcode_token) + '</code></td>' +
        '<td style="white-space:nowrap;display:flex;gap:5px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-outline btn-sm" onclick="openModalSiswa(' + s.id + ')">✏️ Edit</button>' +
          '<button type="button" class="btn btn-outline btn-sm" onclick="triggerUploadFotoSiswa(' + s.id + ')">📷 Foto</button>' +
          '<button type="button" class="btn btn-danger btn-sm" onclick="hapusSiswa(' + s.id + ')">Hapus</button>' +
        '</td></tr>';
    }).join('');
  }

  window.triggerUploadFotoSiswa = function (siswaId) {
    uploadFotoTargetSiswaId = siswaId;
    var inp = document.getElementById('hiddenUploadFotoSiswa');
    inp.value = '';
    inp.click();
  };

  window.triggerUploadFotoSiswaMassal = function () {
    var inp = document.getElementById('hiddenUploadFotoSiswaMassal');
    inp.value = '';
    inp.click();
  };

  window.triggerUploadFotoGuruMassal = function () {
    var inp = document.getElementById('hiddenUploadFotoGuruMassal');
    inp.value = '';
    inp.click();
  };

  async function loadAdminGuru() {
    var res = await sb.from('guru').select('*').order('nama', { ascending: true });
    var rows = res.data || [];
    cacheAllGuru = rows;
    document.getElementById('countAdminGuru').textContent = rows.length;
    document.getElementById('tabCountGuru').textContent = rows.length;
    if (!rows.length) {
      document.getElementById('tbodyAdminGuru').innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:26px;">Belum ada data guru. Klik tombol <strong>Tambah Guru</strong> di kanan atas.</td></tr>';
      return;
    }
    document.getElementById('tbodyAdminGuru').innerHTML = rows.map(function (g) {
      var jad = getEffectiveJadwalForGuru(g);
      var jadLabel = g.jadwal_id
        ? '<span class="badge badge-warning">★ Pengecualian: ' + esc(jad ? jad.nama_jadwal : '-') + '</span>'
        : '<span class="badge badge-success">Default: ' + esc(jad ? jad.nama_jadwal : 'Reguler') + '</span>';
      return '<tr>' +
        '<td><code>' + esc(g.nip) + '</code></td>' +
        '<td><strong>' + esc(g.nama) + '</strong></td>' +
        '<td>' + esc(g.jabatan) + '</td>' +
        '<td>' + jadLabel + '</td>' +
        '<td style="white-space:nowrap;display:flex;gap:6px;">' +
          '<button type="button" class="btn btn-outline btn-sm" onclick="openModalGuru(' + g.id + ')">✏️ Edit</button>' +
          '<button type="button" class="btn btn-danger btn-sm" onclick="hapusGuru(' + g.id + ')">Hapus</button>' +
        '</td></tr>';
    }).join('');
  }

  window.ambilGpsSekolah = function () {
    if (!navigator.geolocation) return window.showToast('error', 'Browser tidak mendukung GPS.');
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        document.getElementById('setLat').value = pos.coords.latitude.toFixed(8);
        document.getElementById('setLng').value = pos.coords.longitude.toFixed(8);
        window.showToast('success', 'Koordinat lokasi saat ini berhasil diisi. Klik Simpan Pengaturan Sekolah.', 'GPS Diambil');
      },
      function () { window.showToast('error', 'Gagal mengambil GPS. Pastikan izin lokasi aktif.'); },
      { enableHighAccuracy: true }
    );
  };

  window.hapusSiswa = async function (id) {
    if (!confirm('Hapus data siswa ini?')) return;
    var res = await sb.from('siswa').delete().eq('id', id);
    if (res.error) window.showToast('error', res.error.message, 'Gagal Hapus');
    else {
      window.showToast('success', 'Data siswa berhasil dihapus.', 'Siswa Dihapus');
      await loadAdminSiswa();
    }
  };

  window.hapusGuru = async function (id) {
    if (!confirm('Hapus data guru beserta akun loginnya?')) return;
    var res = await sb.from('guru').delete().eq('id', id);
    if (res.error) window.showToast('error', res.error.message, 'Gagal Hapus');
    else {
      window.showToast('success', 'Data guru & akun loginnya berhasil dihapus.', 'Guru Dihapus');
      await loadAdminGuru();
    }
  };

  window.hapusSemuaSiswa = async function () {
    if (!confirm('Hapus seluruh data siswa? Tindakan ini tidak dapat dibatalkan.')) return;
    var res = await sb.from('siswa').delete().not('id', 'is', null);
    if (res.error) window.showToast('error', res.error.message, 'Gagal Hapus');
    else {
      window.showToast('success', 'Seluruh data siswa berhasil dihapus.', 'Data Siswa Dikosongkan');
      await loadAdminSiswa();
    }
  };

  window.hapusSemuaGuru = async function () {
    if (!confirm('Hapus seluruh data guru beserta akun login guru? Tindakan ini tidak dapat dibatalkan.')) return;
    var res = await sb.from('guru').delete().not('id', 'is', null);
    if (res.error) window.showToast('error', res.error.message, 'Gagal Hapus');
    else {
      window.showToast('success', 'Seluruh data guru berhasil dihapus.', 'Data Guru Dikosongkan');
      await loadAdminGuru();
    }
  };

  // ==================== WA FONNTE GATEWAY ====================
  var WA_PROVIDER_URLS = {
    fonnte: 'https://api.fonnte.com/send',
    wablas: 'https://pati.wablas.com/api/send-message',
    starsender: 'https://api.starsender.online/api/send',
    custom: ''
  };

  window.onWaProviderChange = function () {
    var prov = document.getElementById('waProvider').value;
    var urlInput = document.getElementById('waApiUrl');
    if (prov !== 'custom' && WA_PROVIDER_URLS[prov]) urlInput.value = WA_PROVIDER_URLS[prov];
  };

  window.toggleWaTokenVisibility = function () {
    var inp = document.getElementById('waApiToken');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  };

  async function loadWaSettings() {
    try {
      var res = await sb.rpc('rpc_get_wa_settings');
      if (res.error || !res.data || res.data.status !== 'success') return;
      var d = res.data.data;
      document.getElementById('waEnabled').checked = Boolean(d.is_enabled);
      document.getElementById('waProvider').value = d.provider || 'fonnte';
      document.getElementById('waApiUrl').value = d.api_url || WA_PROVIDER_URLS.fonnte;
      document.getElementById('waSendRule').value = d.send_rule || 'semua';
      document.getElementById('waTplMasuk').value = d.template_masuk || '';
      document.getElementById('waTplPulang').value = d.template_pulang || '';
      document.getElementById('waApiToken').value = '';

      document.getElementById('waTokenHint').textContent = d.has_token ? '(Tersimpan aman: ' + d.token_masked + ')' : '(Belum diisi)';
      var badge = document.getElementById('badgeWaStatus');
      var tileSub = document.getElementById('tileWaSub');
      if (d.is_enabled && (d.has_token || d.provider === 'custom')) {
        badge.className = 'badge badge-success';
        badge.textContent = 'Aktif • ' + String(d.provider || '').toUpperCase();
        if (tileSub) tileSub.textContent = 'Aktif • ' + String(d.provider || '').toUpperCase();
      } else if (d.is_enabled) {
        badge.className = 'badge badge-danger';
        badge.textContent = 'Token Kosong';
        if (tileSub) tileSub.textContent = 'Token Belum Diisi';
      } else {
        badge.className = 'badge badge-warning';
        badge.textContent = 'Nonaktif';
        if (tileSub) tileSub.textContent = 'Status: Nonaktif';
      }
    } catch (e) {}
  }

  window.loadWaLogs = async function (showInfoToast) {
    var tb = document.getElementById('tbodyWaLogs');
    if (!tb) return;
    try {
      var res = await sb.rpc('rpc_get_wa_logs', { p_limit: 30 });
      if (res.error || !res.data || res.data.status !== 'success') {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">Jalankan <code>supabase_upgrade_v2.sql</code> di SQL Editor Supabase.</td></tr>';
        return;
      }
      var logs = res.data.logs || [];
      if (!logs.length) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Belum ada riwayat pengiriman WA.</td></tr>';
      } else {
        tb.innerHTML = logs.map(function (l) {
          var bCls = l.wa_status === 'sent' ? 'badge-success' : (l.wa_status === 'queued' ? 'badge-info' : 'badge-danger');
          var label = l.wa_status === 'sent' ? ('Terkirim (HTTP ' + l.http_code + ')') : (l.wa_status === 'queued' ? 'Antrean' : ('Gagal' + (l.http_code ? ' (HTTP ' + l.http_code + ')' : '')));
          return '<tr>' +
            '<td style="white-space:nowrap;">' + esc(l.created_at) + '</td>' +
            '<td><strong>' + esc(l.siswa_nama) + '</strong>' + (l.kelas && l.kelas !== '-' ? ' <small style="color:var(--text-muted);">(' + esc(l.kelas) + ')</small>' : '') + '</td>' +
            '<td><code>' + esc(l.target_phone) + '</code></td>' +
            '<td><span class="badge badge-info">' + esc(String(l.mode || '').toUpperCase()) + '</span></td>' +
            '<td>' + esc(l.provider) + '</td>' +
            '<td><span class="badge ' + bCls + '">' + esc(label) + '</span>' + (l.response_preview ? '<div style="font-size:11px;color:var(--text-muted);margin-top:3px;max-width:260px;word-break:break-word;">' + esc(l.response_preview) + '</div>' : '') + '</td>' +
            '</tr>';
        }).join('');
      }
      if (showInfoToast) window.showToast('info', 'Riwayat log pengiriman WA berhasil dimuat ulang.', 'Log Diperbarui');
    } catch (e) {
      tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">Gagal memuat log WA.</td></tr>';
    }
  };

  window.importCsvSiswa = async function () {
    var input = document.getElementById('fileCsvSiswa');
    if (!input.files || !input.files[0]) return window.showToast('warning', 'Pilih file CSV terlebih dahulu.');
    var btn = document.getElementById('btnImportCsv');
    btn.disabled = true;
    btn.textContent = 'Mengimpor...';
    try {
      var file = input.files[0];
      var buffer = await file.arrayBuffer();
      var bytes = new Uint8Array(buffer);
      var text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
      } catch (e) {
        text = new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
      }
      var rows = parseCsvRows(text);
      if (!rows.length) throw new Error('File kosong atau format CSV tidak dikenali.');

      var header = rows[0].map(function (v) {
        return String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      });
      var aliases = {
        nisn: ['nisn', 'nis', 'nomorinduk'],
        nama: ['nama', 'namasiswa', 'namalengkap'],
        kelas: ['kelas', 'rombel', 'class'],
        no_hp_ortu: ['nohp', 'nohportu', 'nohporangtua', 'nowa', 'nowaortu', 'telepon', 'hp'],
        akun_belajar: ['akunbelajar', 'akun', 'emailbelajar', 'email']
      };
      function findColumn(names) {
        for (var i = 0; i < header.length; i++) {
          if (names.indexOf(header[i]) !== -1) return i;
        }
        return -1;
      }
      var cols = {
        nisn: findColumn(aliases.nisn),
        nama: findColumn(aliases.nama),
        kelas: findColumn(aliases.kelas),
        no_hp_ortu: findColumn(aliases.no_hp_ortu),
        akun_belajar: findColumn(aliases.akun_belajar)
      };
      var hasHeader = cols.nisn !== -1 && cols.nama !== -1;
      if (!hasHeader) cols = { nisn: 0, nama: 1, kelas: 2, no_hp_ortu: 3, akun_belajar: 4 };

      var records = [];
      rows.slice(hasHeader ? 1 : 0).forEach(function (row) {
        var nisn = String(row[cols.nisn] || '').trim();
        var nama = String(row[cols.nama] || '').trim();
        if (!nisn || !nama) return;
        records.push({
          nisn: nisn,
          nama: nama,
          kelas: String(row[cols.kelas] || '').trim(),
          barcode_token: randomToken('SISWA'),
          no_hp_ortu: String(row[cols.no_hp_ortu] || '').trim(),
          akun_belajar: String(row[cols.akun_belajar] || '').trim()
        });
      });

      if (!records.length) {
        window.showToast('warning', 'Tidak ada baris valid. Pastikan kolom NISN dan Nama terisi.');
        return;
      }
      var res = await sb.from('siswa').upsert(records, { onConflict: 'nisn', ignoreDuplicates: true });
      if (res.error) throw res.error;
      input.value = '';
      window.closeModal('modalImportCsv');
      window.showToast('success', 'Impor CSV selesai (' + records.length + ' baris diproses). Baris NISN duplikat dilewati.', 'Impor Berhasil');
      await loadAdminSiswa();
    } catch (err) {
      window.showToast('error', 'Gagal impor CSV: ' + (err.message || err));
    } finally {
      btn.disabled = false;
      btn.textContent = '⬆️ Unggah & Impor';
    }
  };

  function parseCsvRows(text) {
    text = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var delimiters = [',', ';', '\t'];
    var firstLine = text.split('\n')[0] || '';
    function countOutsideQuotes(line, delimiter) {
      var inQuotes = false, count = 0;
      for (var i = 0; i < line.length; i++) {
        if (line[i] === '"') {
          if (inQuotes && line[i + 1] === '"') i++;
          else inQuotes = !inQuotes;
        } else if (!inQuotes && line[i] === delimiter) count++;
      }
      return count;
    }
    var delimiter = delimiters.reduce(function (best, candidate) {
      return countOutsideQuotes(firstLine, candidate) > countOutsideQuotes(firstLine, best) ? candidate : best;
    }, delimiters[0]);

    var rows = [], row = [], value = '', inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '"') {
        if (inQuotes && text[i + 1] === '"') { value += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        row.push(value.trim()); value = '';
      } else if (ch === '\n' && !inQuotes) {
        row.push(value.trim()); value = '';
        if (row.some(function (v) { return String(v).trim() !== ''; })) rows.push(row);
        row = [];
      } else {
        value += ch;
      }
    }
    row.push(value.trim());
    if (row.some(function (v) { return String(v).trim() !== ''; })) rows.push(row);
    return rows;
  }

  window.importCsvGuru = async function () {
    var input = document.getElementById('fileCsvGuru');
    if (!input.files || !input.files[0]) return window.showToast('warning', 'Pilih file CSV guru terlebih dahulu.');
    var btn = document.getElementById('btnImportCsvGuru');
    btn.disabled = true;
    btn.textContent = 'Mengimpor...';
    var successCount = 0;
    var failed = [];
    try {
      var text = await input.files[0].text();
      var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
      for (var i = 0; i < lines.length; i++) {
        var cols = lines[i].split(',').map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
        if (i === 0 && /nip/i.test(cols[0])) continue;
        if (!cols[0] || !cols[1]) continue;
        var res = await sb.rpc('rpc_add_guru', {
          p_nip: cols[0],
          p_nama: cols[1],
          p_jabatan: cols[2] || 'Guru',
          p_password: cols[3] || 'guru123',
          p_jadwal_id: null
        });
        if (res.error || (res.data && res.data.status !== 'success')) failed.push(cols[0]);
        else successCount++;
      }
      input.value = '';
      window.closeModal('modalImportGuruCsv');
      if (failed.length) window.showToast('warning', successCount + ' guru berhasil, ' + failed.length + ' gagal/duplikat.', 'Impor Sebagian');
      else window.showToast('success', 'Impor CSV guru selesai (' + successCount + ' guru).', 'Impor Berhasil');
      await loadAdminGuru();
    } catch (err) {
      window.showToast('error', 'Gagal impor CSV guru: ' + (err.message || err));
    } finally {
      btn.disabled = false;
      btn.textContent = '⬆️ Unggah & Import';
    }
  };

  // ==================== CETAK KARTU PELAJAR LANDSCAPE MODERN (CR80) ====================
  async function initViewKartu() {
    await loadSettingAndSchedules();
    var res = await sb.from('siswa').select('*').order('kelas', { ascending: true }).order('nama', { ascending: true });
    cacheAllSiswa = res.data || [];

    var kelasUnik = [];
    cacheAllSiswa.forEach(function (s) {
      if (s.kelas && kelasUnik.indexOf(s.kelas) === -1) kelasUnik.push(s.kelas);
    });
    document.getElementById('kartuFilterKelas').innerHTML = '<option value="">Semua Kelas</option>' + kelasUnik.map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
    }).join('');
    window.renderKartuSiswa();
  }

  window.renderKartuSiswa = function () {
    var kelas = document.getElementById('kartuFilterKelas').value;
    var tema = document.getElementById('kartuTema').value || 'indigo';
    var showBc = document.getElementById('kartuBarcodeFooter').value === 'ya';
    var schoolName = (APP_SETTING && APP_SETTING.nama_sekolah) || 'Sekolah';
    var tahunAjaran = (APP_SETTING && APP_SETTING.tahun_ajaran) || '2026/2027';
    var logoHtml = (APP_SETTING && APP_SETTING.logo_url)
      ? '<img src="' + esc(APP_SETTING.logo_url) + '" alt="Logo">'
      : esc(getInitials(schoolName));

    var list = cacheAllSiswa.filter(function (s) { return !kelas || s.kelas === kelas; });
    var grid = document.getElementById('gridKartuSiswa');

    if (!list.length) {
      grid.innerHTML = '<div class="card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">Belum ada data siswa untuk dicetak.</div>';
      return;
    }

    grid.innerHTML = list.map(function (s) {
      var attendanceToken = String(s.barcode_token || s.nisn || '').trim();
      var fotoInner = s.foto_url
        ? '<img src="' + esc(s.foto_url) + '" alt="Foto ' + esc(s.nama) + '">'
        : esc(getInitials(s.nama));
      var jadName = getJadwalNamaForKelas(s.kelas);
      var akunBelajar = String(s.akun_belajar || '-');
      var akunAtIndex = akunBelajar.indexOf('@');
      var akunBelajarHtml = akunAtIndex > 0
        ? esc(akunBelajar.slice(0, akunAtIndex)) + '<br>' + esc(akunBelajar.slice(akunAtIndex))
        : esc(akunBelajar);

      return '<div class="idcard" data-accent="' + esc(tema) + '">' +
        '<div class="idcard-head">' +
          '<div class="idcard-logo">' + logoHtml + '</div>' +
          '<div class="idcard-head-text">' +
            '<div class="idcard-head-title">KARTU PELAJAR &amp; PRESENSI</div>' +
            '<div class="idcard-head-school">' + esc(schoolName) + '</div>' +
            '<div class="idcard-head-year">Tahun Ajaran ' + esc(tahunAjaran) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="idcard-body">' +
          '<div class="idcard-photo">' + fotoInner + '</div>' +
          '<div class="idcard-info">' +
            '<div class="idcard-name">' + esc(s.nama) + '</div>' +
            '<div class="idcard-kelas-pill">KELAS ' + esc(s.kelas) + '</div>' +
            '<div class="idcard-row">NISN : <strong>' + esc(s.nisn) + '</strong></div>' +
           // '<div class="idcard-row">Jadwal : <strong>' + esc(jadName) + '</strong></div>' +
            '<div class="idcard-row idcard-row-account">Akun Belajar : <strong>' + akunBelajarHtml + '</strong></div>' +
          '</div>' +
          '<div class="idcard-qr-wrap">' +
              '<div class="idcard-qr-box" data-token="' + esc(attendanceToken) + '"></div>' +
              '<div class="idcard-token-mini">' + esc(attendanceToken) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="idcard-foot">' +
          '<span class="idcard-foot-note">Scan saat masuk &amp; pulang sekolah</span>' +
          (showBc ? '<div class="idcard-bc-mini" data-token="' + esc(s.barcode_token) + '"></div>' : '<span class="idcard-foot-note">shohibul_ahsan @2027</span>') +
        '</div>' +
      '</div>';
    }).join('');

    grid.querySelectorAll('.idcard-qr-box').forEach(function (el) {
      var token = el.getAttribute('data-token') || '';
      if (token) OfflineCodes.renderQR(el, token, 76);
    });
    grid.querySelectorAll('.idcard-bc-mini').forEach(function (el) {
      OfflineCodes.renderBarcode128(el, el.getAttribute('data-token'), 20);
    });
  };

  async function initViewKartuGuru() {
    var grid = document.getElementById('gridKartuGuru');
    if (!grid) return;
    try {
      await loadSettingAndSchedules();
      var res = await sb.from('guru').select('*').order('nama', { ascending: true });
      if (res.error) throw res.error;
      cacheAllGuru = res.data || [];
      var schoolName = (APP_SETTING && APP_SETTING.nama_sekolah) || 'Sekolah';
      var tahunAjaran = (APP_SETTING && APP_SETTING.tahun_ajaran) || '2026/2027';

      if (!cacheAllGuru.length) {
        grid.innerHTML = '<div class="card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">Belum ada data guru untuk dicetak.</div>';
        return;
      }
      window.renderKartuGuru();
    } catch (err) {
      grid.innerHTML = '<div class="card" style="grid-column:1/-1;text-align:center;color:var(--danger);">Gagal membuat kartu guru: ' + esc(err.message || err) + '</div>';
    }
  }

  window.renderKartuGuru = function () {
    var grid = document.getElementById('gridKartuGuru');
    if (!grid) return;
    var temaEl = document.getElementById('kartuGuruTema');
    var footerEl = document.getElementById('kartuGuruBarcodeFooter');
    var tema = temaEl ? temaEl.value : 'blue';
    var showBc = !footerEl || footerEl.value === 'ya';
    var schoolName = (APP_SETTING && APP_SETTING.nama_sekolah) || 'Sekolah';
    var tahunAjaran = (APP_SETTING && APP_SETTING.tahun_ajaran) || '2026/2027';
    var logoHtml = (APP_SETTING && APP_SETTING.logo_url)
      ? '<img src="' + esc(APP_SETTING.logo_url) + '" alt="Logo">'
      : esc(getInitials(schoolName));

    if (!cacheAllGuru.length) {
      grid.innerHTML = '<div class="card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">Belum ada data guru untuk dicetak.</div>';
      return;
    }

    grid.innerHTML = cacheAllGuru.map(function (g) {
      var nip = String(g.nip || '').trim();
      var fotoInner = g.foto_url
        ? '<img src="' + esc(g.foto_url) + '" alt="Foto ' + esc(g.nama || '') + '">'
        : esc(getInitials(g.nama || 'Guru'));
      return '<div class="idcard" data-accent="' + esc(tema) + '">' +
        '<div class="idcard-head">' +
          '<div class="idcard-logo">' + logoHtml + '</div>' +
          '<div class="idcard-head-text">' +
            '<div class="idcard-head-title">PRESENSI GURU</div>' +
            '<div class="idcard-head-school">' + esc(schoolName) + '</div>' +
            '<div class="idcard-head-year">Tahun Ajaran ' + esc(tahunAjaran) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="idcard-body">' +
          '<div class="idcard-photo">' + fotoInner + '</div>' +
          '<div class="idcard-info">' +
            '<div class="idcard-name">' + esc(g.nama || '') + '</div>' +
            '<div class="idcard-kelas-pill">GURU</div>' +
            '<div class="idcard-row">NIP/NIK : <strong>' + esc(nip) + '</strong></div>' +
            '<div class="idcard-row">Jabatan : <strong>' + esc(g.jabatan || '-') + '</strong></div>' +
          '</div>' +
          '<div class="idcard-qr-wrap">' +
            '<div class="idcard-qr-box" data-token="' + esc(nip) + '"></div>' +
            '<div class="idcard-token-mini">' + esc(nip) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="idcard-foot">' +
          '<span class="idcard-foot-note">https://hd.smpn1wanasaba.my.id/presensi/</span>' +
          (showBc ? '<div class="idcard-bc-mini" data-token="' + esc(nip) + '"></div>' : '<span class="idcard-foot-note">shohibul_ahsan @2027</span>') +
        '</div>' +
      '</div>';
    }).join('');

    grid.querySelectorAll('.idcard-qr-box').forEach(function (el) {
      var token = el.getAttribute('data-token') || '';
      if (token && window.OfflineCodes) window.OfflineCodes.renderQR(el, token, 76);
    });
    grid.querySelectorAll('.idcard-bc-mini').forEach(function (el) {
      if (window.OfflineCodes) window.OfflineCodes.renderBarcode128(el, el.getAttribute('data-token') || '', 20);
    });
  };

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    updateDatabaseProviderStatus();
    document.getElementById('btnTogglePass').addEventListener('click', function () {
      var inp = document.getElementById('loginPassword');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    var providerSelect = document.getElementById('databaseProvider');
    if (providerSelect) {
      function toggleProviderFields() {
        var mysql = providerSelect.value === 'mysql';
        document.getElementById('supabaseSetupFields').classList.toggle('hidden', mysql);
        document.getElementById('mysqlSetupFields').classList.toggle('hidden', !mysql);
      }
      function fillDatabaseSetupFields() {
        var creds = getSavedCredentials();
        var setupUrl = document.getElementById('setupUrl');
        var setupKey = document.getElementById('setupKey');
        var mysqlApiUrl = document.getElementById('mysqlApiUrl');
        if (setupUrl && !setupUrl.value) setupUrl.value = creds.url;
        if (setupKey && !setupKey.value) setupKey.value = creds.key;
        if (mysqlApiUrl) mysqlApiUrl.value = localStorage.getItem('absensi_mysql_api') || 'api/mysql.php';
      }
      fillDatabaseSetupFields();
      document.getElementById('databaseProviderDefault').checked =
        localStorage.getItem('absensi_database_provider_default_enabled') === '1';
      providerSelect.addEventListener('change', function () {
        toggleProviderFields();
        fillDatabaseSetupFields();
      });
      providerSelect.value = getDatabaseProvider();
      toggleProviderFields();
    }

    var setupUrl = document.getElementById('setupUrl');
    var setupKey = document.getElementById('setupKey');
    var mysqlApiUrl = document.getElementById('mysqlApiUrl');
    if (setupUrl) setupUrl.addEventListener('input', function () {
      localStorage.setItem('absensi_supa_url', setupUrl.value.trim());
    });
    if (setupKey) setupKey.addEventListener('input', function () {
      localStorage.setItem('absensi_supa_key', setupKey.value.trim());
    });
    if (mysqlApiUrl) mysqlApiUrl.addEventListener('input', function () {
      localStorage.setItem('absensi_mysql_api', mysqlApiUrl.value.trim() || 'api/mysql.php');
    });

    document.getElementById('formDatabaseSetup').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type="submit"]');
      var setupAlert = document.getElementById('databaseSetupAlert');
      var labelAsli = btn.textContent;
      var provider = document.getElementById('databaseProvider').value;
      var connectionStep = 'membuat koneksi';
      btn.disabled = true;
      btn.textContent = 'Menghubungkan...';
      setupAlert.classList.add('hidden');
      try {
        var previousProvider = getDatabaseProvider();
        if (previousProvider !== provider) {
          localStorage.removeItem('absensi_supa_user');
          CURRENT_USER = null;
        }
        var rememberProvider = document.getElementById('databaseProviderDefault').checked;
        sessionDatabaseProvider = provider;
        updateDatabaseProviderStatus();
        if (provider === 'mysql') {
          localStorage.setItem('absensi_mysql_api', document.getElementById('mysqlApiUrl').value.trim() || 'api/mysql.php');
        } else {
          localStorage.setItem('absensi_supa_url', document.getElementById('setupUrl').value.trim());
          localStorage.setItem('absensi_supa_key', document.getElementById('setupKey').value.trim());
        }
        if (!initSupabaseClient()) {
          throw new Error('URL dan anon key Supabase wajib diisi.');
        }
        connectionStep = 'memuat pengaturan dan jadwal';
        await loadSettingAndSchedules();
        if (rememberProvider) {
          connectionStep = 'menyimpan pilihan default di database ' + provider;
          await saveDatabaseDefault(provider);
        }
        if (rememberProvider) {
          localStorage.setItem('absensi_database_provider', provider);
          localStorage.setItem('absensi_database_provider_default_enabled', '1');
          sessionDatabaseProvider = null;
        } else {
          localStorage.removeItem('absensi_database_provider_default_enabled');
        }
        window.showToast('success', 'Koneksi ' + (provider === 'mysql' ? 'MySQL' : 'Supabase') + ' berhasil disimpan.', 'Terhubung');
        navigate('login');
      } catch (err) {
        var detail = err && err.message ? err.message : String(err);
        setupAlert.textContent = 'Gagal ' + connectionStep + ' (' + (provider === 'mysql' ? 'MySQL' : 'Supabase') + '): ' + detail
          + (provider === 'mysql'
            ? ' Periksa MySQL XAMPP, database absen_smart, dan URL API.'
            : (detail.indexOf('fetch') !== -1
              ? ' Periksa URL Project Supabase, anon key, akses internet, dan apakah endpoint Supabase dapat dijangkau.'
              : ''));
        setupAlert.classList.remove('hidden');
        window.showToast('error', setupAlert.textContent, 'Koneksi Gagal');
      } finally {
        btn.disabled = false;
        btn.textContent = labelAsli;
      }
    });

    document.getElementById('formLogin').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnLoginSubmit');
      var alertEl = document.getElementById('loginAlert');
      alertEl.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'Memverifikasi...';

      try {
        var res = await sb.rpc('rpc_login', {
          p_username: document.getElementById('loginUsername').value.trim(),
          p_password: document.getElementById('loginPassword').value
        });
        if (res.error) throw res.error;
        if (res.data.status !== 'success') {
          alertEl.textContent = res.data.message || 'Login gagal.';
          alertEl.classList.remove('hidden');
        } else {
          CURRENT_USER = res.data.user;
          guruWaliClassesCache = null;
          localStorage.setItem('absensi_supa_user', JSON.stringify(CURRENT_USER));
          document.getElementById('loginPassword').value = '';
          window.showToast('success', 'Selamat datang, ' + CURRENT_USER.nama_lengkap + '!', 'Login Berhasil');
          if (CURRENT_USER.role === 'guru') navigate('guru');
          else if (CURRENT_USER.role === 'piket') navigate('siswa');
          else navigate('dashboard');
        }
      } catch (err) {
        alertEl.textContent = 'Koneksi Supabase gagal: ' + (err.message || err);
        alertEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Masuk ke Dashboard';
      }
    });

    document.getElementById('formScanManual').addEventListener('submit', function (e) {
      e.preventDefault();
      var inp = document.getElementById('inputBarcodeSiswa');
      if (inp.value.trim()) {
        kirimTokenSiswa(inp.value.trim());
        inp.value = '';
        inp.focus();
      }
    });

    document.querySelectorAll('input[name="statusScanSiswa"]').forEach(function (checkbox) {
      checkbox.addEventListener('change', function () {
        if (!this.checked) return;
        document.querySelectorAll('input[name="statusScanSiswa"]').forEach(function (other) {
          if (other !== checkbox) other.checked = false;
        });
      });
    });

    document.getElementById('chkDinasLuar').addEventListener('change', function () {
      if (this.checked) {
        document.getElementById('chkSakitGuru').checked = false;
        document.getElementById('chkIzinGuru').checked = false;
      }
      updateGuruStatusControls();
      updateGuruBtnState();
    });

    document.getElementById('chkSakitGuru').addEventListener('change', function () {
      if (this.checked) {
        document.getElementById('chkIzinGuru').checked = false;
        document.getElementById('chkDinasLuar').checked = false;
      }
      updateGuruStatusControls();
      updateGuruBtnState();
    });

    document.getElementById('chkIzinGuru').addEventListener('change', function () {
      if (this.checked) {
        document.getElementById('chkSakitGuru').checked = false;
        document.getElementById('chkDinasLuar').checked = false;
      }
      updateGuruStatusControls();
      updateGuruBtnState();
    });

    ['inputKetDinas', 'inputKetStatusGuru'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateGuruBtnState);
    });

    updateGuruStatusControls();

    document.getElementById('inputFotoGuruHp').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          guruFallbackImg = img;
          var prev = document.getElementById('previewFallbackGuru');
          prev.src = ev.target.result;
          prev.classList.remove('hidden');
          updateGuruBtnState();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('hiddenUploadFotoSiswa').addEventListener('change', async function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file || !uploadFotoTargetSiswaId) return;
      try {
        var targetStudent = cacheAllSiswa.find(function (s) { return String(s.id) === String(uploadFotoTargetSiswaId); });
        var targetNisn = targetStudent ? String(targetStudent.nisn || '').trim() : String(uploadFotoTargetSiswaId);
        var comp = await compressImageFile(file, 260, 340, 0.82);
        var safeNisn = targetNisn.replace(/[^a-zA-Z0-9_-]/g, '_');
        var url = await uploadToBucketOrFallback(FOTO_BUCKET, 'siswa/' + safeNisn + '.jpg', comp.blob, comp.dataUrl);
        var res = await sb.from('siswa').update({ foto_url: url }).eq('id', uploadFotoTargetSiswaId);
        if (res.error) throw res.error;
        window.showToast('success', 'Foto pelajar berhasil diperbarui dan siap dicetak di Kartu Pelajar.', 'Foto Tersimpan');
        uploadFotoTargetSiswaId = null;
        await loadAdminSiswa();
      } catch (err) {
        window.showToast('error', 'Gagal mengunggah foto siswa: ' + (err.message || err));
      }
    });

    document.getElementById('hiddenUploadFotoSiswaMassal').addEventListener('change', async function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      var button = null;
      var successCount = 0;
      var unmatched = [];
      var failed = [];

      try {
        var studentsByNisn = {};
        cacheAllSiswa.forEach(function (s) {
          studentsByNisn[String(s.nisn || '').trim()] = s;
        });

        for (var i = 0; i < files.length; i++) {
          var file = files[i];
          var nisn = String(file.name || '').replace(/\.[^.]+$/, '').trim();
          var student = studentsByNisn[nisn];
          if (!student) {
            unmatched.push(file.name);
            continue;
          }

          try {
            var comp = await compressImageFile(file, 260, 340, 0.82);
            var safeNisn = nisn.replace(/[^a-zA-Z0-9_-]/g, '_');
            var url = await uploadToBucketOrFallback(FOTO_BUCKET, 'siswa/' + safeNisn + '.jpg', comp.blob, comp.dataUrl);
            var res = await sb.from('siswa').update({ foto_url: url }).eq('id', student.id);
            if (res.error) throw res.error;
            successCount++;
          } catch (err) {
            failed.push(file.name);
          }
        }

        await loadAdminSiswa();
        if (failed.length || unmatched.length) {
          var detail = [];
          if (failed.length) detail.push(failed.length + ' gagal');
          if (unmatched.length) detail.push(unmatched.length + ' NISN tidak ditemukan');
          window.showToast('warning', successCount + ' foto berhasil dipasang. ' + detail.join(', ') + '.', 'Upload Sebagian');
        } else {
          window.showToast('success', successCount + ' foto berhasil dipasang berdasarkan nama file NISN.', 'Upload Photo');
        }
      } catch (err) {
        window.showToast('error', 'Gagal memproses upload foto: ' + (err.message || err));
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('hiddenUploadFotoGuruMassal').addEventListener('change', async function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      var successCount = 0;
      var unmatched = [];
      var failed = [];
      var guruByNip = {};
      var guruRes = await sb.from('guru').select('*').order('nama', { ascending: true });
      (guruRes.data || []).forEach(function (g) {
        guruByNip[String(g.nip || '').trim()] = g;
      });

      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        var nip = String(file.name || '').replace(/\.[^.]+$/, '').trim();
        var guru = guruByNip[nip];
        if (!guru) {
          unmatched.push(file.name);
          continue;
        }
        try {
          var comp = await compressImageFile(file, 260, 340, 0.82);
          var safeNip = nip.replace(/[^a-zA-Z0-9_-]/g, '_');
          var url = await uploadToBucketOrFallback(FOTO_BUCKET, 'guru/' + safeNip + '.jpg', comp.blob, comp.dataUrl);
          var res = await sb.from('guru').update({ foto_url: url }).eq('id', guru.id);
          if (res.error) throw res.error;
          successCount++;
        } catch (err) {
          failed.push(file.name);
        }
      }

      await loadAdminGuru();
      var detail = [];
      if (failed.length) detail.push(failed.length + ' gagal');
      if (unmatched.length) detail.push(unmatched.length + ' NIP/NIK tidak ditemukan');
      if (detail.length) window.showToast('warning', successCount + ' foto guru berhasil dipasang. ' + detail.join(', ') + '.', 'Upload Sebagian');
      else window.showToast('success', successCount + ' foto guru berhasil dipasang berdasarkan nama file NIP/NIK.', 'Upload Foto Guru');
      e.target.value = '';
    });

    document.getElementById('btnKirimAbsenGuru').addEventListener('click', async function () {
      var sel = document.getElementById('selectGuruAbsen');
      var guruId = parseInt(sel.value, 10);
      if (!guruId) return window.showToast('warning', 'Pilih nama guru terlebih dahulu.');

      var dinas = document.getElementById('chkDinasLuar').checked;
      var sakit = modeGuru === 'masuk' && document.getElementById('chkSakitGuru').checked;
      var izin = modeGuru === 'masuk' && document.getElementById('chkIzinGuru').checked;
      var keteranganStatus = document.getElementById('inputKetStatusGuru').value.trim();
      var keteranganDinas = document.getElementById('inputKetDinas').value.trim();
      if (dinas && !keteranganDinas) return window.showToast('warning', 'Isi keterangan tugas untuk mode Dinas Luar.');
      if ((sakit || izin) && !keteranganStatus) return window.showToast('warning', 'Isi keterangan absensi untuk status Sakit/Izin.');
      var statusKhusus = sakit ? 'Sakit' : (izin ? 'Izin' : '');
      var ket = dinas ? keteranganDinas : (statusKhusus ? keteranganStatus : '');

      var btn = document.getElementById('btnKirimAbsenGuru');
      var labelAsli = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Mengunggah selfie & memvalidasi...';

      try {
        var video = document.getElementById('videoGuru');
        var kanvas = document.getElementById('kanvasGuru');
        var namaGuru = sel.options[sel.selectedIndex].getAttribute('data-nama') || '';

        var sumber = guruKameraLiveSiap ? video : guruFallbackImg;
        var srcW = guruKameraLiveSiap ? (video.videoWidth || 480) : guruFallbackImg.width;
        var srcH = guruKameraLiveSiap ? (video.videoHeight || 360) : guruFallbackImg.height;
        var lebar = 480;
        var tinggi = Math.round((srcH / (srcW || 1)) * lebar) || 360;
        kanvas.width = lebar;
        kanvas.height = tinggi;

        var ctx = kanvas.getContext('2d');
        ctx.drawImage(sumber, 0, 0, lebar, tinggi);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(0, tinggi - 46, lebar, 46);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(namaGuru + ' (' + modeGuru.toUpperCase() + ')', 10, tinggi - 26);
        ctx.font = '12px sans-serif';
        var stampLokasi = statusKhusus ? statusKhusus + ' | ' + ket
          : new Date().toLocaleString('id-ID') + ' | ' + guruLat.toFixed(5) + ', ' + guruLng.toFixed(5) + ' (' + guruJarak + 'm)';
        ctx.fillText(stampLokasi, 10, tinggi - 9);

        var dataUrl = kanvas.toDataURL('image/jpeg', 0.76);
        var blob = await new Promise(function (resolve) { kanvas.toBlob(resolve, 'image/jpeg', 0.76); });
        var fotoUrl = await uploadToBucketOrFallback(STORAGE_BUCKET, todayISO() + '/guru_' + guruId + '_' + modeGuru + '_' + Date.now() + '.jpg', blob, dataUrl);

        var res = await sb.rpc('rpc_absen_guru', {
          p_guru_id: guruId,
          p_mode: modeGuru,
          p_lat: statusKhusus ? null : guruLat,
          p_lng: statusKhusus ? null : guruLng,
          p_foto_url: fotoUrl,
          p_dinas_luar: dinas,
          p_keterangan: ket,
          p_device_timestamp: getDeviceTimestamp(),
          p_batas_masuk_pagi: getBatasMasukPagi(),
          p_status: statusKhusus
        });
        if (res.error) throw res.error;
        showNotif('notifGuru', res.data.status, res.data.message);
        window.showToast(res.data.status, res.data.message, res.data.status === 'success' ? 'Absen Guru Tercatat' : 'Info Absensi');
        if (res.data.status === 'success') loadFeedGuruHariIni();
      } catch (err) {
        var msg = 'Gagal mengirim absen: ' + (err.message || err);
        showNotif('notifGuru', 'error', msg);
        window.showToast('error', msg);
      } finally {
        btn.textContent = labelAsli;
        updateGuruBtnState();
      }
    });

    // Simpan / Edit Master Jadwal (Per Hari via Modal)
    document.getElementById('formMasterJadwal').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnSimpanJadwal');
      btn.disabled = true;
      try {
        var editId = document.getElementById('jadEditId').value;
        var detailHari = {};
        var hariAktifList = [];
        var firstIn = '07:30', firstOut = '14:00', friOut = '11:30';
        var gotFirst = false;

        DAYS_META.forEach(function (d) {
          var aktif = document.getElementById('dayAktif_' + d.key).checked;
          var mIn = document.getElementById('dayMasuk_' + d.key).value || d.defMasuk;
          var mOut = document.getElementById('dayPulang_' + d.key).value || d.defPulang;
          detailHari[d.key] = { aktif: aktif, masuk: mIn, pulang: mOut };
          if (aktif) {
            hariAktifList.push(d.short);
            if (!gotFirst) { firstIn = mIn; firstOut = mOut; gotFirst = true; }
          }
          if (d.key === '5') friOut = mOut;
        });

        var payload = {
          nama_jadwal: document.getElementById('jadNama').value.trim(),
          jam_masuk: firstIn + ':00',
          jam_pulang: firstOut + ':00',
          jam_pulang_jumat: friOut + ':00',
          toleransi_menit: Math.max(0, parseInt(document.getElementById('jadToleransi').value, 10) || 0),
          hari_aktif: hariAktifList.join(',') || 'Sen,Sel,Rab,Kam,Jum',
          keterangan: document.getElementById('jadKet').value.trim(),
          detail_hari: detailHari
        };

        var res = editId
          ? await sb.from('jadwal').update(payload).eq('id', editId)
          : await sb.from('jadwal').insert(payload);

        if (res.error) throw res.error;
        window.closeModal('modalJadwal');
        window.showToast('success', editId ? 'Perubahan jadwal harian berhasil disimpan.' : 'Jadwal kustom baru berhasil dibuat.', editId ? 'Jadwal Diperbarui' : 'Jadwal Dibuat');
        await initViewJadwal();
      } catch (err) {
        window.showToast('error', 'Gagal menyimpan jadwal: ' + (err.message || err));
      } finally {
        btn.disabled = false;
      }
    });

    // Simpan Pengaturan Sekolah & Kop
    document.getElementById('formSetting').addEventListener('submit', async function (e) {
      e.preventDefault();
      var payload = {
        nama_sekolah: document.getElementById('setNama').value.trim(),
        alamat: document.getElementById('setAlamat').value.trim(),
        tahun_ajaran: document.getElementById('setTahunAjaran').value.trim() || '2026/2027',
        latitude: parseFloat(document.getElementById('setLat').value),
        longitude: parseFloat(document.getElementById('setLng').value),
        radius_meter: Math.max(10, parseInt(document.getElementById('setRadius').value, 10) || 100),
        zona_waktu: document.getElementById('setZona').value,
        nama_kepsek: document.getElementById('setKepsek').value.trim() || 'Kepala Sekolah',
        nip_kepsek: document.getElementById('setNipKepsek').value.trim() || '-',
        kota_ttd: document.getElementById('setKotaTtd').value.trim() || 'Kota Sekolah'
      };
      var res = await sb.from('pengaturan_sekolah').update(payload).eq('id', APP_SETTING.id);
      if (res.error) window.showToast('error', res.error.message);
      else {
        await loadSettingAndSchedules();
        renderSidebar('admin');
        window.showToast('success', 'Pengaturan sekolah, geofencing, dan kop laporan berhasil disimpan.', 'Pengaturan Disimpan');
      }
    });

    document.getElementById('formGantiPass').addEventListener('submit', async function (e) {
      e.preventDefault();
      var pass = document.getElementById('inputPassBaru').value;
      var res = await sb.rpc('rpc_change_password', { p_user_id: CURRENT_USER.id, p_new_password: pass });
      if (res.error) window.showToast('error', res.error.message);
      else {
        window.showToast(res.data.status, res.data.message, 'Password Diperbarui');
        document.getElementById('inputPassBaru').value = '';
      }
    });

    // Simpan / Edit Siswa (via Modal)
    document.getElementById('formModalSiswa').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnSimpanSiswa');
      var editId = document.getElementById('siswaEditId').value;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        var nisn = document.getElementById('inSiswaNisn').value.trim();
        var nama = document.getElementById('inSiswaNama').value.trim();
        var kelas = document.getElementById('inSiswaKelas').value.trim();
        var hp = document.getElementById('inSiswaHp').value.trim();
        var akunBelajar = document.getElementById('inSiswaAkunBelajar').value.trim();
        var fotoInput = document.getElementById('inSiswaFoto');
        var fotoUrl = null;

        if (fotoInput.files && fotoInput.files[0]) {
          var comp = await compressImageFile(fotoInput.files[0], 260, 340, 0.82);
          fotoUrl = await uploadToBucketOrFallback(FOTO_BUCKET, 'siswa/nisn_' + nisn + '_' + Date.now() + '.jpg', comp.blob, comp.dataUrl);
        }

        var res;
        if (editId) {
          var upd = { nisn: nisn, nama: nama, kelas: kelas, no_hp_ortu: hp, akun_belajar: akunBelajar };
          if (fotoUrl !== null) upd.foto_url = fotoUrl;
          res = await sb.from('siswa').update(upd).eq('id', editId);
        } else {
          var token = randomToken('SISWA');
          res = await sb.from('siswa').insert({
            nisn: nisn, nama: nama, kelas: kelas, no_hp_ortu: hp, akun_belajar: akunBelajar,
            foto_url: fotoUrl || '', barcode_token: token
          });
        }
        if (res.error) throw res.error;
        window.closeModal('modalSiswa');
        window.showToast('success', editId ? ('Data siswa ' + nama + ' berhasil diperbarui.') : ('Siswa ' + nama + ' berhasil ditambahkan.'), editId ? 'Siswa Diperbarui' : 'Siswa Ditambahkan');
        await loadAdminSiswa();
      } catch (err) {
        window.showToast('error', err.message || err);
      } finally {
        btn.disabled = false;
        btn.textContent = editId ? '💾 Simpan Perubahan' : '💾 Simpan Siswa';
      }
    });

    // Simpan / Edit Guru (via Modal)
    document.getElementById('formModalGuru').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnSimpanGuru');
      var editId = document.getElementById('guruEditId').value;
      var jadVal = document.getElementById('inGuruJadwal').value;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        var res;
        if (editId) {
          res = await sb.rpc('rpc_update_guru', {
            p_guru_id: parseInt(editId, 10),
            p_nama: document.getElementById('inGuruNama').value.trim(),
            p_jabatan: document.getElementById('inGuruJabatan').value.trim(),
            p_jadwal_id: jadVal ? parseInt(jadVal, 10) : null
          });
        } else {
          res = await sb.rpc('rpc_add_guru', {
            p_nip: document.getElementById('inGuruNip').value.trim(),
            p_nama: document.getElementById('inGuruNama').value.trim(),
            p_jabatan: document.getElementById('inGuruJabatan').value.trim(),
            p_password: document.getElementById('inGuruPass').value.trim(),
            p_jadwal_id: jadVal ? parseInt(jadVal, 10) : null
          });
        }
        if (res.error) throw res.error;
        if (res.data.status !== 'success') {
          window.showToast('error', res.data.message);
        } else {
          window.closeModal('modalGuru');
          window.showToast('success', res.data.message, editId ? 'Guru Diperbarui' : 'Guru Ditambahkan');
          await loadAdminGuru();
        }
      } catch (err) {
        window.showToast('error', err.message || err);
      } finally {
        btn.disabled = false;
        btn.textContent = editId ? '💾 Simpan Perubahan' : '💾 Simpan Guru';
      }
    });

    document.getElementById('formWaSetting').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnSaveWa');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        var res = await sb.rpc('rpc_save_wa_settings', {
          p_admin_id: CURRENT_USER.id,
          p_is_enabled: document.getElementById('waEnabled').checked,
          p_provider: document.getElementById('waProvider').value,
          p_api_url: document.getElementById('waApiUrl').value.trim(),
          p_api_token: document.getElementById('waApiToken').value.trim(),
          p_send_rule: document.getElementById('waSendRule').value,
          p_template_masuk: document.getElementById('waTplMasuk').value,
          p_template_pulang: document.getElementById('waTplPulang').value
        });
        if (res.error) throw res.error;
        window.showToast(res.data.status, res.data.message, 'Pengaturan WA Disimpan');
        await loadWaSettings();
      } catch (err) {
        window.showToast('error', 'Gagal menyimpan pengaturan WA: ' + (err.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = '💾 Simpan Pengaturan WA Fonnte';
      }
    });

    document.getElementById('formTestWa').addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = document.getElementById('btnTestWa');
      btn.disabled = true;
      btn.textContent = 'Mengirim uji coba...';
      try {
        var res = await sb.rpc('rpc_test_wa', {
          p_admin_id: CURRENT_USER.id,
          p_phone: document.getElementById('waTestPhone').value.trim(),
          p_message: document.getElementById('waTestMsg').value.trim()
        });
        if (res.error) throw res.error;
        window.showToast(res.data.status, res.data.message, 'Uji Kirim WA');
        setTimeout(function () { loadWaLogs(false); }, 2500);
      } catch (err) {
        window.showToast('error', 'Gagal mengirim uji coba: ' + (err.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = '📲 Kirim Pesan Uji Coba';
      }
    });
  }

  // ==================== BAKUP / RESTORE ====================
  var BACKUP_TABLES = ['pengaturan_sekolah', 'jadwal', 'kelas_jadwal', 'siswa', 'guru', 'absensi_siswa', 'absensi_guru', 'wa_settings', 'wa_logs'];

  function backupProvider() {
    return getDatabaseProvider();
  }

  function localStorageBackup() {
    var result = {};
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (key === 'absensi_theme' || key.indexOf('absensi_scan_sound_') === 0) {
        result[key] = localStorage.getItem(key);
      }
    }
    return result;
  }

  function removeBackupCredentials(tables) {
    if (!tables || typeof tables !== 'object') return;
    delete tables.users;
    if (Array.isArray(tables.guru)) {
      tables.guru = tables.guru.map(function (row) {
        var teacher = Object.assign({}, row);
        delete teacher.password;
        return teacher;
      });
    }
  }

  window.bukaModalBackupRestore = function () {
    var modal = document.getElementById('modalBackupRestore');
    if (modal) modal.classList.add('open');
  };

  window.buatBackupAplikasi = async function () {
    if (!sb) {
      alert('Database belum terhubung.');
      return;
    }
    try {
      var provider = backupProvider();
      var tables = {};
      if (provider === 'supabase') {
        var backupRes = await sb.rpc('rpc_backup_application', { p_admin_id: CURRENT_USER.id });
        if (backupRes.error) throw backupRes.error;
        tables = backupRes.data && backupRes.data.tables ? backupRes.data.tables : {};
      } else {
        for (var i = 0; i < BACKUP_TABLES.length; i++) {
          var logical = BACKUP_TABLES[i];
          var res = await sb.from(logical).select('*').limit(100000);
          if (res.error) throw new Error((logical + ': ' + (res.error.message || res.error)));
          tables[logical] = res.data || [];
        }
      }
      removeBackupCredentials(tables);
      var payload = {
        format: 'absen-smart-backup',
        version: 1,
        created_at: new Date().toISOString(),
        provider: provider,
        localStorage: localStorageBackup(),
        tables: tables
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'backup-absen-smart-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      window.showToast('success', 'Cadangan aplikasi berhasil dibuat.', 'BakUp Selesai');
    } catch (err) {
      window.showToast('error', err.message || String(err), 'BakUp Gagal');
    }
  };

  async function deleteTableRows(physical) {
    var res = await sb.from(physical).delete().not('id', 'is', null);
    if (res.error) throw new Error((physical + ': ' + (res.error.message || res.error)));
  }

  async function insertTableRows(physical, rows) {
    if (!rows || !rows.length) return;
    var chunkSize = 500;
    for (var i = 0; i < rows.length; i += chunkSize) {
      var res = await sb.from(physical).insert(rows.slice(i, i + chunkSize));
      if (res.error) throw new Error((physical + ': ' + (res.error.message || res.error)));
    }
  }

  window.restoreBackupAplikasi = async function () {
    var input = document.getElementById('inputBackupRestore');
    if (!input || !input.files || !input.files[0]) {
      alert('Pilih file cadangan JSON terlebih dahulu.');
      return;
    }
    if (!confirm('Restore akan mengganti semua data dan pengaturan aplikasi yang ada. Lanjutkan?')) return;
    if (!sb) {
      alert('Database belum terhubung.');
      return;
    }

    try {
      var text = await input.files[0].text();
      var backup = JSON.parse(text);
      if (!backup || backup.format !== 'absen-smart-backup' || !backup.tables) throw new Error('Format file cadangan tidak valid.');
      removeBackupCredentials(backup.tables);

      var provider = backupProvider();
      if (provider === 'supabase') {
        var restoreRes = await sb.rpc('rpc_restore_application', {
          p_admin_id: CURRENT_USER.id,
          p_backup: backup
        });
        if (restoreRes.error) throw restoreRes.error;
        if (restoreRes.data && restoreRes.data.status === 'error') throw new Error(restoreRes.data.message || 'Restore Supabase gagal.');
      } else {
        var existingGuruPasswords = {};
        var guruPasswordsRes = await sb.from('guru').select('nip,password').limit(100000);
        if (guruPasswordsRes.error) throw new Error('guru: ' + (guruPasswordsRes.error.message || guruPasswordsRes.error));
        (guruPasswordsRes.data || []).forEach(function (guru) {
          if (guru.nip) existingGuruPasswords[guru.nip] = guru.password;
        });
        var deleteOrder = ['wa_logs', 'absensi_siswa', 'absensi_guru', 'kelas_jadwal', 'siswa', 'guru', 'wa_settings', 'pengaturan_sekolah', 'jadwal'];
        for (var d = 0; d < deleteOrder.length; d++) {
          await deleteTableRows(deleteOrder[d]);
        }

        var insertOrder = ['jadwal', 'pengaturan_sekolah', 'guru', 'kelas_jadwal', 'siswa', 'wa_settings', 'absensi_siswa', 'absensi_guru', 'wa_logs'];
        for (var n = 0; n < insertOrder.length; n++) {
          var logical = insertOrder[n];
          var rows = backup.tables[logical] || [];
          if (logical === 'guru') {
            rows = rows.map(function (row) {
              var teacher = Object.assign({}, row);
              teacher.password = teacher.nip && Object.prototype.hasOwnProperty.call(existingGuruPasswords, teacher.nip)
                ? existingGuruPasswords[teacher.nip]
                : '';
              return teacher;
            });
          }
          await insertTableRows(logical, rows);
        }
      }

      if (backup.localStorage && typeof backup.localStorage === 'object') {
        Object.keys(backup.localStorage).forEach(function (key) {
          if (key === 'absensi_theme' || key.indexOf('absensi_scan_sound_') === 0) {
            localStorage.setItem(key, backup.localStorage[key]);
          }
        });
      }
      closeModal('modalBackupRestore');
      window.showToast('success', 'Data dan pengaturan berhasil dipulihkan. Halaman akan dimuat ulang.', 'Restore Selesai');
      setTimeout(function () { location.reload(); }, 1200);
    } catch (err) {
      window.showToast('error', err.message || String(err), 'Restore Gagal');
    }
  };

  // ==================== BOOTSTRAP ====================
  document.addEventListener('DOMContentLoaded', async function () {
    startClocks();
    bindEvents();

    await restoreDatabaseDefault();
    updateDatabaseProviderStatus();
    var providerSelect = document.getElementById('databaseProvider');
    if (providerSelect) {
      providerSelect.value = getDatabaseProvider();
      providerSelect.dispatchEvent(new Event('change'));
    }

    if (!initSupabaseClient()) {
      navigate('setup');
      return;
    }
    refreshScanSoundStatus();

    try {
      await loadSettingAndSchedules();
    } catch (err) {
      window.showToast('error', 'Gagal memuat database: ' + (err.message || err), 'Koneksi Database');
    }

    var savedUser = localStorage.getItem('absensi_supa_user');
    if (savedUser) {
      try { CURRENT_USER = JSON.parse(savedUser); } catch (e) { CURRENT_USER = null; }
    }

    if (CURRENT_USER) navigate('dashboard');
    else navigate('login');
  });
})();
