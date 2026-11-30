'use strict';
const $ = s => document.querySelector(s);
const isIOS = /iP(hone|od|ad)/.test(navigator.platform) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;

/* ================= Leitura de tags ID3 (capa, título, artista, álbum) ================= */
const syncsafe = (b, i) => (b[i] & 0x7f) << 21 | (b[i+1] & 0x7f) << 14 | (b[i+2] & 0x7f) << 7 | (b[i+3] & 0x7f);
const u32 = (b, i) => ((b[i] << 24) | (b[i+1] << 16) | (b[i+2] << 8) | b[i+3]) >>> 0;
function unsync(b){ const o = []; for (let i = 0; i < b.length; i++){ o.push(b[i]); if (b[i] === 0xff && b[i+1] === 0) i++; } return new Uint8Array(o); }
function decoderFor(enc, bytes){
  if (enc === 0) return new TextDecoder('iso-8859-1');
  if (enc === 3) return new TextDecoder('utf-8');
  if (enc === 2) return new TextDecoder('utf-16be');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be');
  return new TextDecoder('utf-16le');
}
function termEnd(b, start, enc){ // posição do terminador nulo
  if (enc === 1 || enc === 2){ for (let i = start; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i+1] === 0) return i; return b.length; }
  for (let i = start; i < b.length; i++) if (b[i] === 0) return i; return b.length;
}
function readText(b){
  const enc = b[0], body = b.subarray(1);
  return decoderFor(enc, body).decode(body).replace(/^﻿/, '').split('\0')[0].trim();
}
function picMime(data, hint){
  if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg';
  if (data[0] === 0x89 && data[1] === 0x50) return 'image/png';
  if (data[0] === 0x47 && data[1] === 0x49) return 'image/gif';
  if (data[8] === 0x57 && data[9] === 0x45) return 'image/webp';
  return /png/i.test(hint) ? 'image/png' : 'image/jpeg';
}
async function readTags(file){
  const out = {};
  try {
    const h = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return out; // "ID3"
    const ver = h[3], flags = h[5], size = syncsafe(h, 6);
    let b = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
    if ((flags & 0x80) && ver < 4) b = unsync(b);
    let p = 0;
    if (flags & 0x40) p = ver === 4 ? syncsafe(b, 0) : u32(b, 0) + 4;
    let bestPic = null;
    const T = ver === 2 ? {TT2:'title',TP1:'artist',TAL:'album',TYE:'year',TDA:'ddmm'} : {TIT2:'title',TPE1:'artist',TALB:'album',TDRC:'date',TDRL:'rdate',TYER:'year',TDAT:'ddmm'};
    while (p < b.length){
      let id, fs, hl;
      if (ver === 2){ if (p + 6 > b.length) break; id = String.fromCharCode(b[p],b[p+1],b[p+2]); fs = b[p+3]<<16 | b[p+4]<<8 | b[p+5]; hl = 6; }
      else { if (p + 10 > b.length) break; id = String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]); fs = ver === 4 ? syncsafe(b, p+4) : u32(b, p+4); hl = 10; }
      if (!/^[A-Z0-9]{3,4}$/.test(id) || fs <= 0 || p + hl + fs > b.length + 16) break;
      let d = b.subarray(p + hl, p + hl + fs);
      let skip = false;
      if (ver === 4){ const ff = b[p+9]; if (ff & 0x0c) skip = true; if (ff & 0x01) d = d.subarray(4); if (ff & 0x02) d = unsync(d); }
      if (!skip){
        if (T[id] && !out[T[id]]) out[T[id]] = readText(d);
        else if (id === 'APIC' || id === 'PIC'){
          const enc = d[0]; let i, mime = '';
          if (id === 'PIC'){ mime = String.fromCharCode(d[1],d[2],d[3]); i = 4; }
          else { const e = termEnd(d, 1, 0); mime = new TextDecoder('iso-8859-1').decode(d.subarray(1, e)); i = e + 1; }
          const type = d[i++];
          const e2 = termEnd(d, i, enc); i = e2 + ((enc === 1 || enc === 2) ? 2 : 1);
          const data = d.subarray(i);
          if (data.length > 32 && (!bestPic || (type === 3 && bestPic.type !== 3))) bestPic = {type, data, mime};
        }
      }
      p += hl + fs;
    }
    if (bestPic) out.cover = new Blob([bestPic.data.slice()], {type: picMime(bestPic.data, bestPic.mime)});
  } catch (e) { /* arquivo sem tag ou tag quebrada: segue sem capa */ }
  return out;
}

/* ================= Símbolo Kavod ================= */
const LOGO_VB = '56 22 208 300';
const LOGO_INNER = `<style>.kv-flame{transform-box:fill-box;transform-origin:50% 100%;animation:kvf 1.8s ease-in-out infinite}@keyframes kvf{0%,100%{transform:scale(1,1)}50%{transform:scale(.95,1.05) skewX(-1.5deg)}}@media (prefers-reduced-motion:reduce){.kv-flame{animation:none}}</style> <defs> <linearGradient id="kv-ouro" x1="0" y1="0" x2="1" y2="1"> <stop offset="0" stop-color="#fbe49c"/> <stop offset=".4" stop-color="#e6b94b"/> <stop offset="1" stop-color="#a8781c"/> </linearGradient> <linearGradient id="kv-chama" x1="0" y1="1" x2="0" y2="0"> <stop offset="0" stop-color="#c38b1d"/> <stop offset=".55" stop-color="#f0c357"/> <stop offset="1" stop-color="#fff0bd"/> </linearGradient> </defs> <g fill="url(#kv-ouro)"> <rect x="149" y="116" width="1.8" height="172" rx=".9"/> <rect x="155.5" y="116" width="1.8" height="176" rx=".9"/> <rect x="162" y="116" width="1.8" height="178" rx=".9"/> <rect x="168.5" y="116" width="2.8" height="176" rx="1.4"/> <path d="M73 108 C90 116 107 120 123 125 C130 127 135 131 139 137 L242 282 C248 293 249 307 245 320 C238 313 228 307 216 303 L101 148 C94 143 86 141 79 141 C78 130 76 119 73 108 Z"/> <path d="M182 104 C204 116 228 134 250 151 C237 166 221 182 207 199 L193 180 C201 170 210 162 219 155 C206 147 193 128 182 104 Z"/> <path d="M111 162 L130 188 C114 212 102 240 95 268 C91 284 84 298 73 309 C72 291 75 270 79 250 C85 218 96 188 111 162 Z"/> <ellipse cx="146" cy="285" rx="18" ry="16" transform="rotate(-15 146 285)"/> <path d="M119 283 C119 304 133 316 152 316 C167 316 178 306 180 292 C174 303 163 309 151 309 C135 309 124 299 119 283 Z"/> </g> <g class="kv-flame"> <path fill="url(#kv-chama)" d="M161 124 C147 119 141 104 146 91 C148 85 152 80 156 76 C155 85 157 91 160 94 C156 79 159 62 166 49 C169 42 169 35 167 28 C177 38 183 53 181 69 C187 78 187 92 183 103 C179 115 171 122 161 124 Z"/> <path fill="#0b0a08" d="M162 118 C156 113 155 104 159 97 C161 103 165 105 168 101 C167 93 169 85 174 79 C176 89 178 97 175 106 C173 112 168 117 162 118 Z"/> </g>`;

/* ================= Capa padrão (quando a música não tem) ================= */
function hashHue(s){ let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 360; }
function fallbackCover(name){
  const h = hashHue(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><radialGradient id="fb" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="hsl(${h},42%,19%)"/><stop offset=".65" stop-color="hsl(${h},28%,8%)"/><stop offset="1" stop-color="#060504"/></radialGradient></defs><rect width="400" height="400" fill="url(#fb)"/><svg x="128" y="96" width="144" height="208" viewBox="${LOGO_VB}">${LOGO_INNER.replace(/<style>.*?<\/style>/, '')}</svg></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* ================= Biblioteca salva no aparelho (IndexedDB) =================
   "faixas" = só dados leves (nome, capa pequena, data). "audio" = a música, lida só na hora de tocar.
   Assim o app abre rápido e não estoura a memória do celular com muitas músicas. */
const DB = (() => {
  let dbp;
  const open = () => dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('kavod', 2);
    r.onupgradeneeded = e => {
      const db = r.result, tx = r.transaction;
      if (!db.objectStoreNames.contains('faixas')) db.createObjectStore('faixas', {keyPath: 'id'});
      if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', {keyPath: 'id'});
      if (e.oldVersion >= 1 && e.oldVersion < 2){ // muda as músicas já salvas para o formato novo, sem apagar nenhuma
        const fx = tx.objectStore('faixas'), au = tx.objectStore('audio');
        fx.openCursor().onsuccess = ev => {
          const c = ev.target.result; if (!c) return;
          const v = c.value, data = v.data || v.file;
          if (data){
            au.put({id: v.id, data});
            const meta = Object.assign({}, v); delete meta.data; delete meta.file;
            meta.name = v.name || (v.file && v.file.name) || 'musica.mp3';
            meta.size = (data.byteLength != null ? data.byteLength : data.size) || 0;
            if (!meta.mod && v.file && v.file.lastModified) meta.mod = v.file.lastModified;
            meta.needsMeta = true;
            c.update(meta);
          }
          c.continue();
        };
      }
    };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => db.close(); res(db); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => toast('Feche as outras janelas do Kavod para terminar de atualizar', 8000);
  });
  const tx = async (stores, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(stores, mode); const out = fn(t); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {
    metas: () => tx(['faixas'], 'readonly', t => t.objectStore('faixas').getAll()),
    audio: id => tx(['audio'], 'readonly', t => t.objectStore('audio').get(id)),
    putMeta: m => tx(['faixas'], 'readwrite', t => t.objectStore('faixas').put(m)),
    save: (m, data) => tx(['faixas', 'audio'], 'readwrite', t => { t.objectStore('audio').put({id: m.id, data}); return t.objectStore('faixas').put(m); }),
    del: id => tx(['faixas', 'audio'], 'readwrite', t => { t.objectStore('audio').delete(id); return t.objectStore('faixas').delete(id); }),
    clear: () => tx(['faixas', 'audio'], 'readwrite', t => { t.objectStore('audio').clear(); return t.objectStore('faixas').clear(); }),
  };
})();

/* ================= Estado ================= */
const audio = new Audio(); audio.preload = 'metadata';
// iPhone: o player precisa estar na página e tocar "inline"
audio.setAttribute('playsinline', ''); audio.setAttribute('webkit-playsinline', ''); audio.style.display = 'none';
document.body.appendChild(audio);
let tracks = [], cur = -1, queue = [], qpos = -1, seeking = false, objUrl = null;
const prefs = (() => { try { return Object.assign({vol: .8, shuffle: false, repeat: 'off', sort: 'recentes'}, JSON.parse(localStorage.getItem('kavod-prefs') || '{}')); } catch { return {vol: .8, shuffle: false, repeat: 'off', sort: 'recentes'}; } })();
const savePrefs = () => { try { localStorage.setItem('kavod-prefs', JSON.stringify(prefs)); } catch {} };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmt = s => { if (!isFinite(s) || s < 0) return '0:00'; s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2,'0')}:${x}` : `${m}:${x}`; };
const cleanName = n => n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
function toast(msg, ms = 2400){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
let usedMB = '';
async function storageInfo(){
  try { const e = await navigator.storage.estimate(); usedMB = e.usage ? ` (${Math.max(1, Math.round(e.usage / 1048576))} MB)` : ''; } catch { usedMB = ''; }
  updateCount();
}
function updateCount(){
  const n = tracks.length, nao = tracks.filter(t => !t.saved).length;
  $('#count').textContent = !n ? '' : `${n === 1 ? '1 música' : n + ' músicas'} · ${nao ? (nao === 1 ? '1 não salva' : nao + ' não salvas') : (n === 1 ? 'salva no aparelho ✓' : 'salvas no aparelho ✓') + usedMB}`;
}

// tipo do arquivo pela extensão (o iPhone às vezes não informa o tipo)
const MIME = {mp3:'audio/mpeg', m4a:'audio/mp4', mp4:'audio/mp4', aac:'audio/aac', wav:'audio/wav', ogg:'audio/ogg', oga:'audio/ogg', opus:'audio/ogg', flac:'audio/flac', webm:'audio/webm'};
function mimeFor(name, type){
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
  return (ext && MIME[ext.toLowerCase()]) || (type && type.startsWith('audio/') ? type : 'audio/mpeg');
}
// durações ficam num cantinho separado (não precisa regravar a música)
const durs = (() => { try { return JSON.parse(localStorage.getItem('kavod-dur') || '{}'); } catch { return {}; } })();
const saveDur = (id, d) => { durs[id] = d; try { localStorage.setItem('kavod-dur', JSON.stringify(durs)); } catch {} };
// data de criação da música (milissegundos)
function songDate(tags, rec){
  const d = tags.date || tags.rdate || '';
  let m = d.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (m) return {ms: new Date(+m[1], +m[2] - 1, +(m[3] || 1), 12).getTime(), yearOnly: false};
  const y = (d.match(/^(\d{4})/) || [])[1] || (tags.year || '').match(/\d{4}/)?.[0];
  if (y && /^\d{4}$/.test(tags.ddmm || '')) return {ms: new Date(+y, +tags.ddmm.slice(2) - 1, +tags.ddmm.slice(0, 2), 12).getTime(), yearOnly: false};
  // só o ano no MP3: usa a data do arquivo se for do mesmo ano, senão fica o ano
  if (y && !(rec.mod && new Date(rec.mod).getFullYear() === +y)) return {ms: new Date(+y, 0, 1, 12).getTime(), yearOnly: true};
  if (rec.mod) return {ms: rec.mod, yearOnly: false};
  return {ms: rec.added || 0, yearOnly: false};
}
const fmtDate = t => !t.date ? '' : t.dateYearOnly ? String(new Date(t.date).getFullYear()) : new Date(t.date).toLocaleDateString('pt-BR');

// ordem da lista
const SORTS = {
  recentes: (a, b) => (b.date || 0) - (a.date || 0) || a.ordem - b.ordem,
  antigas:  (a, b) => (a.date || Infinity) - (b.date || Infinity) || a.ordem - b.ordem,
  az:       (a, b) => a.title.localeCompare(b.title, 'pt-BR', {numeric: true, sensitivity: 'base'}),
  ordem:    (a, b) => a.ordem - b.ordem,
};
function sortTracks(){
  const atual = tracks[cur];
  tracks.sort(SORTS[prefs.sort] || SORTS.recentes);
  cur = atual ? tracks.indexOf(atual) : -1;
  buildQueue();
}

const isPhone = isIOS || /Android/i.test(navigator.userAgent);
const memAudio = new Map(); // músicas que não couberam no aparelho: tocam só nesta sessão

// capa diminuída (economiza memória e espaço)
function shrinkImage(blob, max = 512){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(b => b ? res(b) : rej(new Error('capa')), 'image/jpeg', .86);
      } catch (e) { URL.revokeObjectURL(url); rej(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('capa')); };
    img.src = url;
  });
}
// dados leves de uma música a partir das tags
async function buildMeta(base, tags){
  const nm = cleanName(base.name);
  let title = tags.title, artist = tags.artist || '';
  if (!title){ const m = nm.split(' - '); if (m.length > 1 && !artist){ artist = m[0].trim(); title = m.slice(1).join(' - ').trim(); } else title = nm; }
  const d = songDate(tags, base);
  let coverData = null, coverType = '';
  if (tags.cover){
    try { const small = await shrinkImage(tags.cover); coverData = await small.arrayBuffer(); coverType = 'image/jpeg'; }
    catch { if (tags.cover.size < 400000){ coverData = await tags.cover.arrayBuffer(); coverType = tags.cover.type; } }
  }
  const out = Object.assign({}, base, {title, artist, album: tags.album || '', date: d.ms, dateYearOnly: d.yearOnly, coverData, coverType, v: 2});
  delete out.needsMeta;
  return out;
}
function metaToTrack(m){
  let cover = null;
  if (m.coverData){ try { cover = URL.createObjectURL(new Blob([m.coverData], {type: m.coverType || 'image/jpeg'})); } catch {} }
  const name = m.name || 'musica.mp3';
  return { id: m.id, name, type: mimeFor(name, m.type), size: m.size || 0, ordem: m.ordem || 0, mod: m.mod || 0, added: m.added || 0,
           title: m.title || cleanName(name), artist: m.artist || '', album: m.album || '',
           date: m.date != null ? m.date : songDate({}, m).ms, dateYearOnly: !!m.dateYearOnly,
           cover: cover || fallbackCover(name), hasCover: !!cover, duration: m.duration || durs[m.id] || 0,
           saved: true, needsMeta: !!m.needsMeta || !m.title, meta: m };
}
// pega a música para tocar (do aparelho), só quando precisa
async function loadAudio(t){
  if (memAudio.has(t.id)) return memAudio.get(t.id);
  const rec = await DB.audio(t.id);
  if (!rec || !rec.data) throw new Error('sem áudio');
  const d = rec.data;
  if (d instanceof Blob) return d.type ? d : new Blob([d], {type: t.type});
  return new Blob([d], {type: t.type});
}
// duração (no computador/Android lê na hora de adicionar; no iPhone quando toca)
function probeDuration(blob){
  if (isIOS) return Promise.resolve(0);
  return new Promise(res => {
    const a = new Audio(), url = URL.createObjectURL(blob); a.preload = 'metadata'; a.muted = true;
    let fim = false;
    const done = v => { if (fim) return; fim = true; a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); URL.revokeObjectURL(url); res(isFinite(v) ? v : 0); };
    a.onloadedmetadata = () => done(a.duration); a.onerror = () => done(0); setTimeout(() => done(0), 3000);
    a.src = url;
  });
}
function refreshTrack(old, m){
  const t = metaToTrack(m); t.needsMeta = false;
  const i = tracks.indexOf(old); if (i < 0) return;
  if (old.hasCover) URL.revokeObjectURL(old.cover);
  tracks[i] = t;
  if (i === cur) showNow(t);
}
// completa nome/capa das músicas que vieram do formato antigo, uma de cada vez (pouca memória)
async function fillMissing(){
  let mudou = false;
  for (const t of tracks.slice()){
    if (!t.needsMeta) continue;
    try {
      const blob = await loadAudio(t);
      const m = await buildMeta(Object.assign({}, t.meta, {size: blob.size || t.size}), await readTags(blob));
      m.duration = t.duration || 0;
      await DB.putMeta(m); refreshTrack(t, m); mudou = true;
    } catch { t.needsMeta = false; t.broken = true; }
  }
  if (mudou){ sortTracks(); render(); }
}

async function addFiles(fileList){
  const files = [...fileList].filter(f => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT.test(f.name))
    .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'pt-BR', {numeric: true}));
  if (!files.length){ toast('Nenhum arquivo de áudio encontrado'); return []; }
  let ordem = tracks.reduce((m, t) => Math.max(m, t.ordem), 0);
  const wasEmpty = !tracks.length;
  let falhou = 0, repetidas = 0;
  const novos = [];
  if (files.length > 3) toast(`Salvando ${files.length} músicas no aparelho…`, 60000);
  for (const f of files){
    const dup = tracks.find(t => t.name === f.name && t.size === f.size);
    if (dup){ novos.push(dup); repetidas++; continue; }
    const base = {id: uid(), name: f.name, type: mimeFor(f.name, f.type), size: f.size, ordem: ++ordem, mod: f.lastModified || 0, added: Date.now()};
    let m;
    try { m = await buildMeta(base, await readTags(f)); } catch { m = await buildMeta(base, {}); }
    m.duration = await probeDuration(f);
    let ok = false;
    try {
      // grava uma CÓPIA da música (nunca só o "atalho" para o arquivo)
      const bytes = await f.arrayBuffer();
      await DB.save(m, isIOS ? bytes : new Blob([bytes], {type: base.type}));
      ok = true;
    } catch { falhou++; memAudio.set(base.id, f); }
    const t = metaToTrack(m); t.needsMeta = false; t.saved = ok;
    tracks.push(t); novos.push(t);
    if (files.length > 3 && novos.length % 3 === 0){ sortTracks(); render(); }
  }
  sortTracks(); render(); storageInfo();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const n = files.length - falhou - repetidas;
  if (!n && !falhou) toast(repetidas === 1 ? 'Essa música já está na lista' : 'Essas músicas já estão na lista');
  else if (falhou) toast(`${falhou === 1 ? '1 música não foi salva' : falhou + ' músicas não foram salvas'} (pouco espaço?). Tocam só agora.`, 5000);
  else toast(n === 1 ? '1 música salva no aparelho ✓' : `${n} músicas salvas no aparelho ✓`);
  if (wasEmpty && cur < 0 && tracks.length) select(0, false);
  return novos;
}

async function removeTrack(i){
  const t = tracks[i];
  if (i === cur){ loadToken++; audio.pause(); audio.removeAttribute('src'); audio.load(); cur = -1; showNow(null); }
  if (t.hasCover) URL.revokeObjectURL(t.cover);
  tracks.splice(i, 1);
  if (cur > i) cur--;
  memAudio.delete(t.id);
  DB.del(t.id).catch(() => {}).then(storageInfo);
  buildQueue(); render();
}

/* ================= Fila / ordem ================= */
function buildQueue(){
  queue = tracks.map((_, i) => i);
  if (prefs.shuffle){
    for (let i = queue.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
    if (cur >= 0){ queue.splice(queue.indexOf(cur), 1); queue.unshift(cur); }
  }
  qpos = queue.indexOf(cur);
}
function next(auto){
  if (!tracks.length) return;
  if (auto && prefs.repeat === 'one'){ audio.currentTime = 0; play(); return; }
  let p = qpos + 1;
  if (p >= queue.length){
    if (auto && prefs.repeat === 'off'){ audio.pause(); audio.currentTime = 0; return; }
    if (prefs.shuffle){ const last = cur; buildQueue(); if (queue.length > 1 && queue[0] === last) queue.push(queue.shift()); }
    p = 0;
  }
  select(queue[p], true);
}
function prev(){
  if (!tracks.length) return;
  if (audio.currentTime > 3){ audio.currentTime = 0; return; }
  const p = qpos - 1 < 0 ? queue.length - 1 : qpos - 1;
  select(queue[p], true);
}

/* ================= Tocar ================= */
let loadToken = 0, loading = false, wantPlay = false, unlocked = false;
// iPhone: "destrava" o player no toque, antes de buscar a música salva
const SILENT = (() => {
  const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const w = (o, txt) => { for (let k = 0; k < txt.length; k++) b[o + k] = txt.charCodeAt(k); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], {type: 'audio/wav'}));
})();
function unlockAudio(){
  if (unlocked || !isIOS) return; unlocked = true;
  try { audio.src = SILENT; const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch {}
}
async function select(i, autoplay){
  const t = tracks[i]; if (!t) return;
  cur = i; qpos = queue.indexOf(i);
  showNow(t); markCurrent();
  if (autoplay){ wantPlay = true; unlockAudio(); }
  const my = ++loadToken; loading = true;
  let blob = null;
  try { blob = await loadAudio(t); } catch {}
  if (my !== loadToken) return;
  loading = false;
  if (!blob){ wantPlay = false; toast('Essa música não abriu — remova e adicione de novo', 6000); return; }
  if (objUrl) URL.revokeObjectURL(objUrl);
  objUrl = URL.createObjectURL(blob);
  audio.src = objUrl;
  if (wantPlay){ wantPlay = false; play(); }
}
function play(){
  if (cur < 0){ if (tracks.length) select(queue[0] ?? 0, true); else $('#fileIn').click(); return; }
  if (loading){ wantPlay = true; unlockAudio(); return; }
  setupViz();
  if (actx && actx.state === 'suspended') actx.resume();
  const p = audio.play();
  if (p && p.catch) p.catch(e => {
    if (e && e.name === 'NotAllowedError') toast('Toque no ▶ para tocar', 3000);
    else if (e && e.name !== 'AbortError') toast('Não tocou: ' + (e.message || e.name), 7000);
  });
}
function toggle(){ audio.paused ? play() : audio.pause(); }

function showNow(t){
  $('#title').textContent = t ? t.title : 'Escolha uma música';
  $('#artist').textContent = t ? ([t.artist, t.album].filter(Boolean).join(' · ') || 'Artista desconhecido') : 'Seu player, sem anúncios';
  const src = t ? t.cover : fallbackCover('kavod');
  $('#cover').src = src;
  setBg(src);
  document.title = t ? `${t.title} — Kavod` : 'Kavod';
  if (t) setAccent(t);
  if ('mediaSession' in navigator){
    navigator.mediaSession.metadata = t ? new MediaMetadata({ title: t.title, artist: t.artist, album: t.album,
      artwork: t.hasCover ? [{src: t.cover, sizes: '512x512', type: 'image/jpeg'}] : [{src: 'icon-512.png', sizes: '512x512', type: 'image/png'}] }) : null;
  }
}

/* fundo com a capa: no celular, miniatura de 32px esticada (já parece desfocada e não pesa) */
let bgToken = 0;
function setBg(src){
  const bg = $('#bg');
  if (!isPhone){ bg.style.backgroundImage = `url("${src}")`; return; }
  const my = ++bgToken, img = new Image();
  img.onload = () => {
    if (my !== bgToken) return;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      c.getContext('2d').drawImage(img, 0, 0, 32, 32);
      bg.style.backgroundImage = `url("${c.toDataURL('image/jpeg', .7)}")`;
    } catch { bg.style.backgroundImage = 'none'; }
  };
  img.onerror = () => { if (my === bgToken) bg.style.backgroundImage = 'none'; };
  img.src = src;
}

/* cor de destaque tirada da capa */
function setAccent(t){
  const apply = (h, s, l) => {
    const r = document.documentElement.style;
    r.setProperty('--accent', `hsl(${h} ${s}% ${l}%)`); accentColor = `hsl(${h} ${s}% ${l}%)`;
    r.setProperty('--accent-soft', `hsl(${h} ${s}% ${l}% / .16)`);
  };
  if (!t.hasCover){ apply(42, 72, 60); return; }
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data;
      let best = null, bestScore = -1;
      for (let i = 0; i < d.length; i += 4){
        const r = d[i]/255, gg = d[i+1]/255, b = d[i+2]/255, mx = Math.max(r,gg,b), mn = Math.min(r,gg,b), l = (mx+mn)/2, s = mx === mn ? 0 : (mx-mn) / (1 - Math.abs(2*l - 1));
        const score = s * (1 - Math.abs(l - .55));
        if (score > bestScore){ bestScore = score; best = [r, gg, b, mx, mn]; }
      }
      const [r, gg, b, mx, mn] = best; let h = 0;
      if (mx !== mn){ const dd = mx - mn; h = mx === r ? ((gg - b) / dd) % 6 : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h = Math.round(h * 60 + 360) % 360; }
      apply(h, bestScore < .15 ? 20 : 78, 68);
    } catch { apply(250, 80, 70); }
  };
  img.src = t.cover;
}

/* ================= Visualizador ================= */
let actx = null, analyser = null, vizData = null;
function setupViz(){
  // No celular (iPhone e Android) o Web Audio para o som quando a tela apaga.
  if (actx || isPhone) return; // no celular as barras são só decoração: o som não passa por elas
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const src = actx.createMediaElementSource(audio);
    analyser = actx.createAnalyser(); analyser.fftSize = 128; analyser.smoothingTimeConstant = .8;
    src.connect(analyser); analyser.connect(actx.destination);
    vizData = new Uint8Array(analyser.frequencyBinCount);
  } catch { actx = null; analyser = null; }
}
const cv = $('#viz'), cx = cv.getContext('2d');
let smooth = new Float32Array(40), accentColor = '', vizOn = false, lastDraw = 0;
function drawViz(){
  const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (w < 60 || h < 4) return;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)){ cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
  const n = 40, gap = 4, bw = (w - gap * (n - 1)) / n;
  const playing = !audio.paused;
  if (analyser && playing) analyser.getByteFrequencyData(vizData);
  const tm = performance.now() / 1000;
  cx.fillStyle = accentColor || (accentColor = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#e6b94b');
  for (let k = 0; k < n; k++){
    let v;
    if (!playing) v = 0;
    else if (analyser) v = vizData[Math.floor(k * vizData.length * .75 / n)] / 255;
    else v = .25 + .35 * Math.abs(Math.sin(tm * (1.6 + k % 5 * .4) + k * .7)) * (1 - k / n * .5);
    smooth[k] += (v - smooth[k]) * .25;
    const bh = Math.max(3, smooth[k] * h);
    cx.globalAlpha = .35 + smooth[k] * .65;
    const x = k * (bw + gap), y = (h - bh) / 2;
    cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, bw, bh, Math.min(bw, bh) / 2) : cx.rect(x, y, bw, bh); cx.fill();
  }
  cx.globalAlpha = 1;
}
function vizLoop(ts){
  if (!vizOn) return;
  requestAnimationFrame(vizLoop);
  if (ts - lastDraw < 33) return; // ~30 quadros por segundo bastam
  lastDraw = ts; drawViz();
}
function startViz(){ if (vizOn || document.hidden || audio.paused) return; vizOn = true; requestAnimationFrame(vizLoop); }
function stopViz(){ vizOn = false; smooth.fill(0); drawViz(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) vizOn = false; else startViz(); });
addEventListener('resize', () => { if (!vizOn) drawViz(); });
setTimeout(drawViz, 300);

/* ================= Interface ================= */
function render(){
  const q = $('#q').value.trim().toLowerCase();
  const list = $('#list'); list.textContent = '';
  const frag = document.createDocumentFragment();
  tracks.forEach((t, i) => {
    if (q && !`${t.title} ${t.artist} ${t.album} ${t.name}`.toLowerCase().includes(q)) return;
    const li = document.createElement('li'); li.dataset.id = t.id; li.dataset.i = i;
    if (i === cur) li.className = 'current';
    li.innerHTML = `<img class="thumb" loading="lazy" alt=""><div class="t-meta"><div class="t-title"></div><div class="t-sub"></div></div><div class="t-right"><span class="eq"><i></i><i></i><i></i></span><span class="t-dur"></span><button class="t-del" aria-label="Remover"><svg width="16" height="16"><use href="#i-x"/></svg></button></div>`;
    li.querySelector('.thumb').src = t.cover;
    li.querySelector('.t-title').textContent = t.title;
    li.querySelector('.t-sub').textContent = [t.artist || 'Artista desconhecido', fmtDate(t)].filter(Boolean).join(' · ');
    if (t.album) li.querySelector('.t-sub').title = t.album;
    li.querySelector('.t-dur').textContent = t.duration ? fmt(t.duration) : '';
    frag.appendChild(li);
  });
  list.appendChild(frag);
  $('#empty').hidden = tracks.length > 0;
  $('#clearBtn').hidden = !tracks.length;
  updateCount();
}
function markCurrent(){
  document.querySelectorAll('.list li').forEach(li => li.classList.toggle('current', +li.dataset.i === cur));
  const el = document.querySelector('.list li.current'), L = $('#list');
  if (el){ // rola só a lista, nunca a página
    const r = el.getBoundingClientRect(), lr = L.getBoundingClientRect();
    if (r.top < lr.top) L.scrollTop += r.top - lr.top - 8; else if (r.bottom > lr.bottom) L.scrollTop += r.bottom - lr.bottom + 8;
  }
}
function paintRange(el){ el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min) * 100 + '%'); }
function updateModes(){
  $('#shuffleBtn').classList.toggle('on', prefs.shuffle);
  $('#repeatBtn').classList.toggle('on', prefs.repeat !== 'off');
  $('#repeatBadge').textContent = prefs.repeat === 'one' ? '1' : '';
  $('#repeatBtn').setAttribute('aria-label', {off: 'Repetir: desligado', all: 'Repetir: todas', one: 'Repetir: esta'}[prefs.repeat]);
}
function updateVol(){
  $('#vol').value = Math.round(prefs.vol * 100); paintRange($('#vol'));
  $('#volIcon').setAttribute('href', audio.muted || prefs.vol === 0 ? '#i-mute' : '#i-vol');
}

$('#list').addEventListener('click', e => {
  const li = e.target.closest('li'); if (!li) return;
  const i = +li.dataset.i;
  if (e.target.closest('.t-del')){ removeTrack(i); return; }
  if (i === cur) toggle(); else select(i, true);
  if (matchMedia('(max-width:860px)').matches) $('#lib').classList.remove('open');
});
$('#q').addEventListener('input', render);
(() => { // seletor "Ordenar"
  const bar = document.createElement('div'); bar.className = 'sortbar';
  bar.innerHTML = `<style>.sortbar{display:flex;align-items:center;gap:8px;padding:0 20px 10px;color:var(--muted);font-size:13px}
.sortbar select{appearance:none;-webkit-appearance:none;font:inherit;font-size:14px;font-weight:600;color:var(--text);background:rgba(127,127,127,.12);border:1px solid var(--line);border-radius:999px;padding:7px 30px 7px 14px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 15px) 52%,calc(100% - 10px) 52%;background-size:5px 5px;background-repeat:no-repeat;cursor:pointer;outline:none}
.sortbar select option{color:#111}</style>
<span>Ordenar:</span><select id="sortSel" aria-label="Ordenar músicas"><option value="recentes">Mais recentes</option><option value="antigas">Mais antigas</option><option value="az">A–Z</option><option value="ordem">Ordem que adicionei</option></select>`;
  const anchor = $('#count').parentNode; anchor.parentNode.insertBefore(bar, anchor);
  const sel = bar.querySelector('select'); sel.value = prefs.sort;
  sel.onchange = () => { prefs.sort = sel.value; savePrefs(); sortTracks(); render(); };
})();
$('#addBtn').onclick = () => $('#fileIn').click();
$('#folderBtn').onclick = () => $('#dirIn').click();
if (isIOS || !('webkitdirectory' in document.createElement('input'))) $('#folderBtn').hidden = true;
if (matchMedia('(hover:none)').matches) document.querySelector('.desk-tip').hidden = true;
$('#fileIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#dirIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#clearBtn').onclick = async () => {
  if (!confirm('Tirar todas as músicas da lista? (Os arquivos originais não são apagados.)')) return;
  audio.pause(); audio.removeAttribute('src'); audio.load();
  tracks.forEach(t => t.hasCover && URL.revokeObjectURL(t.cover));
  tracks = []; cur = -1; buildQueue(); render(); showNow(null);
  DB.clear().catch(() => {}).then(storageInfo);
};
$('#openLib').onclick = () => $('#lib').classList.add('open');
$('#closeLib').onclick = () => $('#lib').classList.remove('open');

$('#playBtn').onclick = toggle;
$('#nextBtn').onclick = () => next(false);
$('#prevBtn').onclick = prev;
$('#shuffleBtn').onclick = () => { prefs.shuffle = !prefs.shuffle; buildQueue(); updateModes(); savePrefs(); toast(prefs.shuffle ? 'Aleatório ligado' : 'Aleatório desligado'); };
$('#repeatBtn').onclick = () => { prefs.repeat = {off: 'all', all: 'one', one: 'off'}[prefs.repeat]; updateModes(); savePrefs(); toast({off: 'Repetir desligado', all: 'Repetir todas', one: 'Repetir esta música'}[prefs.repeat]); };

const seek = $('#seek');
seek.addEventListener('input', () => { seeking = true; paintRange(seek); $('#tCur').textContent = fmt(seek.value / 1000 * (audio.duration || 0)); });
seek.addEventListener('change', () => { if (isFinite(audio.duration)) audio.currentTime = seek.value / 1000 * audio.duration; seeking = false; });
$('#vol').addEventListener('input', e => { prefs.vol = e.target.value / 100; audio.volume = prefs.vol; audio.muted = false; updateVol(); savePrefs(); });
$('#muteBtn').onclick = () => { audio.muted = !audio.muted; updateVol(); };

audio.addEventListener('timeupdate', () => {
  if (!seeking && isFinite(audio.duration)){ seek.value = audio.currentTime / audio.duration * 1000; paintRange(seek); $('#tCur').textContent = fmt(audio.currentTime); }
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(audio.duration)){
    try { navigator.mediaSession.setPositionState({duration: audio.duration, position: audio.currentTime, playbackRate: audio.playbackRate}); } catch {}
  }
});
audio.addEventListener('loadedmetadata', () => {
  $('#tDur').textContent = fmt(audio.duration);
  const t = tracks[cur]; if (t && !t.duration && isFinite(audio.duration)){ t.duration = audio.duration; saveDur(t.id, t.duration); const el = document.querySelector(`[data-id="${t.id}"] .t-dur`); if (el) el.textContent = fmt(t.duration); }
});
audio.addEventListener('play', () => { startViz(); document.body.classList.add('playing'); document.body.classList.remove('paused'); $('#playIcon').setAttribute('href', '#i-pause'); $('#playBtn').setAttribute('aria-label', 'Pausar'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
audio.addEventListener('pause', () => { stopViz(); document.body.classList.remove('playing'); document.body.classList.add('paused'); $('#playIcon').setAttribute('href', '#i-play'); $('#playBtn').setAttribute('aria-label', 'Tocar'); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; });
audio.addEventListener('ended', () => next(true));
audio.addEventListener('error', () => {
  if (cur < 0 || !audio.src) return;
  const c = audio.error ? audio.error.code : 0;
  const why = {2: 'o arquivo salvo não pôde ser lido — remova e adicione de novo', 3: 'arquivo danificado', 4: 'formato não suportado neste aparelho'}[c] || 'erro desconhecido';
  toast(`Não tocou (erro ${c}): ${why}`, 7000);
});

if ('mediaSession' in navigator){
  const ms = navigator.mediaSession, set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  set('play', play); set('pause', () => audio.pause());
  set('previoustrack', prev); set('nexttrack', () => next(false));
  set('seekto', d => { audio.currentTime = d.seekTime; });
  set('seekbackward', d => { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); });
  set('seekforward', d => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset || 10)); });
}

document.addEventListener('keydown', e => {
  if (e.target.matches('input[type=search],input[type=text]')) return;
  const k = e.key.toLowerCase();
  if (k === ' '){ e.preventDefault(); toggle(); }
  else if (k === 'arrowright') audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
  else if (k === 'arrowleft') audio.currentTime = Math.max(0, audio.currentTime - 5);
  else if (k === 'n') next(false);
  else if (k === 'p') prev();
  else if (k === 'm'){ audio.muted = !audio.muted; updateVol(); }
  else if (k === 'arrowup'){ prefs.vol = Math.min(1, prefs.vol + .05); audio.volume = prefs.vol; updateVol(); savePrefs(); e.preventDefault(); }
  else if (k === 'arrowdown'){ prefs.vol = Math.max(0, prefs.vol - .05); audio.volume = prefs.vol; updateVol(); savePrefs(); e.preventDefault(); }
});

/* arrastar e soltar (computador), aceita pastas */
let dragDepth = 0;
addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')){ dragDepth++; $('#drop').classList.add('show'); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0){ dragDepth = 0; $('#drop').classList.remove('show'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); dragDepth = 0; $('#drop').classList.remove('show');
  const dt = e.dataTransfer;
  const entries = [...dt.items].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length){ addFiles(dt.files); return; }
  const out = [];
  const walk = async en => {
    if (en.isFile) out.push(await new Promise((r, j) => en.file(r, j)));
    else if (en.isDirectory){ const rd = en.createReader(); let batch; do { batch = await new Promise((r, j) => rd.readEntries(r, j)); for (const c of batch) await walk(c); } while (batch.length); }
  };
  for (const en of entries){ try { await walk(en); } catch {} }
  addFiles(out);
});

/* ================= Recebe músicas do "Compartilhar" do Android ================= */
async function importShared(){
  if (!/[?&]compartilhado=/.test(location.search)) return;
  try { history.replaceState(null, '', location.pathname); } catch {}
  let itens = [];
  try {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('kavod-inbox', 1); r.onupgradeneeded = () => r.result.createObjectStore('arquivos', {autoIncrement: true}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    itens = await new Promise((res, rej) => { const t = db.transaction('arquivos', 'readwrite'); const st = t.objectStore('arquivos'); let out = []; const g = st.getAll(); g.onsuccess = () => { out = g.result || []; st.clear(); }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); });
    db.close();
  } catch {}
  if (!itens.length){ toast('Nenhuma música chegou pelo Compartilhar', 4000); return; }
  const files = itens.map(x => new File([x.data], x.name || 'musica.mp3', {type: x.type || '', lastModified: x.mod || Date.now()}));
  const novos = await addFiles(files);
  if (novos && novos.length){ const i = tracks.indexOf(novos[0]); if (i >= 0) select(i, true); }
}

/* ================= Início ================= */
(async () => {
  audio.volume = prefs.vol; updateVol(); updateModes(); showNow(null); render();
  try {
    const metas = await DB.metas() || [];
    for (const m of metas){ try { tracks.push(metaToTrack(m)); } catch {} } // uma com problema não esconde as outras
    if (tracks.length){ sortTracks(); render(); select(prefs.shuffle ? queue[0] : 0, false); }
  } catch { toast('Não consegui abrir a biblioteca salva — feche e abra o app de novo', 6000); }
  await importShared();
  storageInfo();
  fillMissing();
  if (tracks.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();

/* ================= Celular leve ================= */
if (isPhone){
  const st = document.createElement('style');
  st.textContent = `.bg{filter:none!important;transform:none!important;inset:0!important;opacity:.55!important}
*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
.grain{display:none!important}`;
  document.head.appendChild(st);
}

/* ================= Abertura com o símbolo ================= */
(() => {
  const st = document.createElement('style');
  st.textContent = `#kv-splash{position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:radial-gradient(circle at 50% 42%,#2b2110,#0c0a07 58%,#050404);transition:opacity .7s ease,visibility .7s}
#kv-splash.out{opacity:0;visibility:hidden}
#kv-splash .in{display:flex;flex-direction:column;align-items:center;gap:16px;animation:kvup 1s cubic-bezier(.2,.8,.2,1) both}
#kv-splash svg{width:118px;height:170px;filter:drop-shadow(0 0 30px rgba(230,185,75,.35))}
#kv-splash .nm{font:600 28px/1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.32em;padding-left:.32em;color:#f1d68e;text-transform:uppercase}
#kv-splash .he{font:400 18px/1 Georgia,serif;color:#b4893a;margin-top:-4px}
@keyframes kvup{from{opacity:0;transform:translateY(14px) scale(.96)}}`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'kv-splash';
  el.innerHTML = `<div class="in"><svg viewBox="${LOGO_VB}">${LOGO_INNER}</svg><div class="nm">Kavod</div><div class="he">כָּבוֹד</div></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', () => el.classList.add('out'));
  setTimeout(() => el.classList.add('out'), 1500);
  setTimeout(() => el.remove(), 2400);
})();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
