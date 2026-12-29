/* Общий список меток Rome map: один файл places.json в закрытом репозитории на GitHub, его читают и пишут все подключённые устройства.
   Здесь только разговор с хранилищем: прочитать файл, записать файл, узнать владельца ключа, нарисовать QR-код.
   Что с чем складывать и когда сверять – решает app.js.
   Запись идёт с отметкой прежней версии файла (sha). Если другое устройство успело записать раньше, GitHub отвечает 409:
   app.js читает файл заново, складывает и пишет ещё раз – правки двух устройств не затирают друг друга.
   Ключ (личный токен GitHub с доступом к одному этому репозиторию) лежит в памяти браузера и уходит только на api.github.com. */
(() => {
  'use strict';
  const API = 'https://api.github.com', FILE = 'places.json', REPO = 'rome-map-places';
  // Проверка на своём компьютере: адрес хранилища можно подменить, но только когда и страница открыта с этого же компьютера
  const base = () => { try { return (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('rome-map-sync-api')) || API; } catch { return API; } };
  // Что пошло не так: net – нет связи, key – ключ не действует, gone – хранилища не видно, right – нет права записи, limit – просят подождать, server – сбой у GitHub
  const fault = (kind, status) => Object.assign(new Error('хранилище: ' + kind + (status ? ' ' + status : '')), { kind });
  const repo = st => `/repos/${encodeURIComponent(st.o)}/${encodeURIComponent(st.r)}`;

  async function call(token, url, init = {}) {
    let r;
    try {
      r = await fetch(base() + url, { ...init, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, ...init.headers }, signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined });
    } catch { throw fault('net'); }
    if (r.status === 401) throw fault('key');
    if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.has('retry-after')))) throw fault('limit');
    if (r.status === 403) throw fault('right');
    if (r.status >= 500) throw fault('server', r.status);
    return r;
  }
  const body = async r => { try { return await r.json(); } catch { throw fault('server', r.status); } };

  // Прочитать список. { same } – с прошлого раза не менялся, { none } – файла ещё нет, иначе { text, sha, etag }
  async function read(st) {
    const r = await call(st.t, repo(st) + '/contents/' + FILE, { headers: st.etag ? { 'If-None-Match': st.etag } : {} });
    if (r.status === 304) return { same: true };
    if (r.status === 404) { // нет файла или не видно самого хранилища?
      const home = await call(st.t, repo(st));
      if (home.status === 404) throw fault('gone'); if (!home.ok) throw fault('server', home.status);
      return { none: true };
    }
    if (!r.ok) throw fault('server', r.status);
    const j = await body(r); let text;
    if (j.encoding === 'base64' && j.content) text = new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\s/g, '')), c => c.charCodeAt(0)));
    else { // файл больше мегабайта отдают только целиком, без обёртки
      const raw = await call(st.t, repo(st) + '/contents/' + FILE, { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (!raw.ok) throw fault('server', raw.status); text = await raw.text();
    }
    return { text, sha: j.sha, etag: r.headers.get('etag') };
  }

  // Записать список поверх версии st.sha. { sha } – записано, { conflict } – файл успели изменить, нужно прочитать заново
  async function write(st, text, note) {
    const bytes = new TextEncoder().encode(text); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const r = await call(st.t, repo(st) + '/contents/' + FILE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: note, content: btoa(s), ...(st.sha ? { sha: st.sha } : {}) }) });
    if (r.status === 409 || r.status === 422) return { conflict: true };
    if (r.status === 404) throw fault('gone');
    if (!r.ok) throw fault('server', r.status);
    const sha = (await body(r))?.content?.sha; if (!sha) throw fault('server', r.status);
    return { sha };
  }

  // Чей это ключ: имя владельца на GitHub
  async function who(token) { const r = await call(token, '/user'); if (!r.ok) throw fault('server', r.status); const login = (await body(r)).login; if (!login) throw fault('server', r.status); return login; }

  // QR-код: сценарий подгружается только когда нужен
  let lib = null;
  const load = () => lib ||= new Promise((ok, no) => { if (window.qrcode) return ok(); const s = document.createElement('script'); s.src = 'vendor/qrcode.js'; s.onload = ok; s.onerror = () => { lib = null; no(new Error('QR-код не загрузился')); }; document.head.append(s); });
  async function qr(text) {
    await load(); const q = window.qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
    const n = q.getModuleCount(), pad = 4, size = n + pad * 2; let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (!q.isDark(y, x)) continue; let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += `M${x + pad} ${y + pad}h${w}v1h-${w}z`; x += w - 1; }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR-код для подключения устройства');
    svg.innerHTML = `<rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/>`;
    return svg;
  }

  RomeMap.cloud = { read, write, who, qr, REPO };
})();
