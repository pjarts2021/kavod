// Guarda o app no aparelho para abrir mesmo sem internet.
const CACHE = 'kavod-v9';
const FILES = ['./', 'index.html', 'versao-2.html', 'versao-3.html', 'app.js', 'manifest.webmanifest', 'icon.svg', 'logo.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
// "Compartilhar → Kavod" no Android: recebe as músicas, guarda numa caixa de entrada e abre o app
function abrirInbox(){ return new Promise((res, rej) => { const r = indexedDB.open('kavod-inbox', 1); r.onupgradeneeded = () => r.result.createObjectStore('arquivos', {autoIncrement: true}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function receberCompartilhado(req){
  try {
    const form = await req.formData();
    const itens = [];
    for (const f of form.getAll('audio')) if (f && typeof f !== 'string') itens.push({name: f.name, type: f.type, mod: f.lastModified, data: f});
    const db = await abrirInbox();
    await new Promise((res, rej) => { const t = db.transaction('arquivos', 'readwrite'); const st = t.objectStore('arquivos'); itens.forEach(x => st.add(x)); t.oncomplete = res; t.onerror = () => rej(t.error); });
    db.close();
  } catch (err) {}
  return Response.redirect(new URL('./?compartilhado=1', self.registration.scope).href, 303);
}
self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && new URL(e.request.url).pathname.endsWith('/compartilhar')){ e.respondWith(receberCompartilhado(e.request)); return; }
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  // rede primeiro (pega atualizações do GitHub), cache se estiver offline
  e.respondWith((async () => {
    const guardado = caches.match(e.request, {ignoreSearch: true});
    const rede = fetch(e.request).then(r => { if (r.ok){ const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; });
    const limite = new Promise(res => setTimeout(res, 3000));
    try {
      const r = await Promise.race([rede, limite.then(async () => (await guardado) || rede)]);
      return r || (await guardado) || rede;
    } catch { return (await guardado) || Response.error(); }
  })());
});
