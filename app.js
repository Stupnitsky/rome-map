/* Rome map – карта Рима для телефона и планшета: свои метки, поиск адреса, транспорт, районы.
   Основа карты – map_base.js, адреса – addresses.js, сведения о районе – hint.js.
   Метки лежат в памяти браузера на устройстве (localStorage «rome-map-places»); между устройствами переносятся ссылкой или файлом,
   а с включённым общим списком сверяются сами через файл в закрытом хранилище на GitHub (sync.js).
   У каждой метки есть id и время правки, удалённые помечаются, а не стираются: так списки двух устройств складываются без потерь. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s), msg = $('#msg');
  // Не вышло начать: объясняем и даём кнопку, а не оставляем «Карта загружается…» навсегда
  const fail = text => { const t = document.createElement('span'), b = document.createElement('button'); t.textContent = text; b.type = 'button'; b.textContent = 'Обновить'; b.onclick = () => location.reload(); msg.hidden = false; msg.replaceChildren(t, b); };
  if (!window.maplibregl || !window.RomeMap || !RomeMap.addresses || !RomeMap.live || !RomeMap.hint || !RomeMap.cloud || !window.LINES || !window.STATIONS) {
    // Часть файлов не дошла или пришла в прежней версии (страница обновилась наполовину). Один раз пробуем заново сами, потом говорим
    try { if (!sessionStorage.getItem('rome-map-retry')) { sessionStorage.setItem('rome-map-retry', '1'); return void setTimeout(() => location.reload(), 700); } } catch {}
    return fail('Карта загрузилась не полностью. Проверь интернет и обнови страницу.');
  }
  try { sessionStorage.removeItem('rome-map-retry'); } catch {}
  const { FC, point, plain, PLACE } = RomeMap, A = RomeMap.addresses;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('calm'), wide = matchMedia('(min-width: 700px)');
  const ROME = [[12.36, 41.79], [12.64, 41.99]], INK = '#1f2120';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; };
  const mem = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  };

  // ---- значки
  const ICON = {
    star: '<path d="M10 2.6l2.3 4.7 5.2.8-3.7 3.6.9 5.1L10 14.4l-4.7 2.4.9-5.1L2.5 8.1l5.2-.8z"/>',
    starFill: '<path d="M10 2.6l2.3 4.7 5.2.8-3.7 3.6.9 5.1L10 14.4l-4.7 2.4.9-5.1L2.5 8.1l5.2-.8z" fill="currentColor"/>',
    route: '<path d="M4.5 17V9.5a3 3 0 0 1 3-3h8"/><path d="M12.5 3.5l3 3-3 3"/>',
    eye: '<path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z"/><circle cx="10" cy="10" r="2.5"/>',
    share: '<path d="M10 12.5V3M6.5 6 10 2.5 13.5 6"/><path d="M6 9.5H4.5V17h11V9.5H14"/>',
    edit: '<path d="M3 17l1-4 9.5-9.5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L7 16z"/><path d="M12 5l3 3"/>',
    pin: '<path d="M10 18c-2-3-5.5-6.2-5.5-10a5.500 5.500 0 0 1 11 0c0 3.800-3.500 7-5.500 10z"/><circle cx="10" cy="8" r="2"/>',
    district: '<path d="M2.800 5.500 7.300 3.500l5.400 2 4.500-2v11l-4.500 2-5.400-2-4.500 2z"/><path d="M7.300 3.500v11M12.700 5.500v11"/>',
    stop: '<rect x="5" y="3" width="10" height="11" rx="2.500"/><path d="M5 9h10M7.300 17l1.400-3M12.700 17l-1.400-3"/>',
    globe: '<circle cx="10" cy="10" r="7.500"/><path d="M2.500 10h15M10 2.500c2.800 2.700 2.800 12.300 0 15M10 2.500c-2.800 2.700-2.800 12.300 0 15"/>',
    chevron: '<path d="M7.500 4.500 13 10l-5.500 5.500"/>',
    up: '<path d="M4.500 12.500 10 7l5.500 5.500"/>',
    download: '<path d="M10 3v9.500M6.500 9 10 12.500 13.500 9M4 16.500h12"/>',
    upload: '<path d="M10 13V3.500M6.500 7 10 3.500 13.500 7M4 16.500h12"/>',
    sync: '<path d="M3.5 9.5a6.5 6.5 0 0 1 11.6-3.5M16.5 10.5a6.5 6.5 0 0 1-11.6 3.5"/><path d="M15.5 2.5V6H12M4.5 17.5V14H8"/>',
    qr: '<path d="M3 3h5.5v5.5H3zM11.5 3H17v5.5h-5.5zM3 11.5h5.5V17H3z"/><path d="M11.5 11.5h2v2h-2zM15.5 15.5H17V17h-1.5zM16 11.5h1M11.5 16v1"/>',
    copy: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M4.5 13H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v.5"/>',
    paste: '<rect x="4.5" y="4" width="11" height="13.5" rx="2"/><path d="M7.5 4.5V3.2a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.3z"/>',
    off: '<circle cx="10" cy="10" r="7.5"/><path d="M4.7 4.7l10.6 10.6"/>',
  };
  const tpl = document.createElement('template');
  const icon = (name, size = 20) => { tpl.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`; return tpl.content.firstChild; };
  const pinIcon = (color, h = 34) => { const [fill, dot, rim = '#fff'] = Array.isArray(color) ? color : PLACE[color] || PLACE.red; tpl.innerHTML = `<svg class="pin" width="${h * 0.8}" height="${h}" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39C13 34 1.500 24.500 1.500 15.500a14.500 14.500 0 0 1 29 0C30.500 24.500 19 34 16 39z" fill="${fill}" stroke="${rim}" stroke-width="1.500"/><circle cx="16" cy="15.500" r="5" fill="${dot}"/></svg>`; return tpl.content.firstChild; };
  const COLOR_NAME = { red: 'Бордовый', blue: 'Синий', green: 'Зелёный', ochre: 'Жёлтый', purple: 'Фиолетовый', ink: 'Серый' };

  // ---- короткое сообщение внизу; action – кнопка в нём
  const toast = $('#toast'); let toastT = 0;
  const hush = () => toast.classList.remove('on');
  function say(text, action, ms) {
    toast.replaceChildren(el('span', '', text));
    if (action) { const b = el('button', '', action.text); b.onclick = () => { hush(); action.run(); }; toast.append(b); }
    toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(hush, ms || (action ? 7000 : 3500));
  }

  // ---- метки
  const KEY = 'rome-map-places', HALF_YEAR = 180 * 864e5;
  let places = mem.get(KEY, []); if (!Array.isArray(places)) places = [];
  const alive = p => !(p.deleted && Date.now() - p.updated > HALF_YEAR); // удалённую метку помним полгода, потом её забывают все устройства
  places = places.filter(p => p && typeof p.id === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lng) && alive(p));
  const live = () => places.filter(p => !p.deleted);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const stamp = p => Math.max(Date.now(), (+p.updated || 0) + 1); // время правки: всегда позже прежнего, даже если часы этого устройства отстают от часов другого
  const meters = (a, b) => { const r = Math.PI / 180; return 6371000 * Math.hypot((b[0] - a[0]) * r * Math.cos((a[1] + b[1]) / 2 * r), (b[1] - a[1]) * r); };
  const savedAt = ll => live().find(p => meters([p.lng, p.lat], ll) < 3) || null;
  let durable = false;
  function keep(mine = true) { // записать метки и перерисовать всё, что от них зависит; mine – правка сделана здесь, её надо отнести в общий список
    const ok = mem.set(KEY, places);
    if (ok && !durable && places.length) { durable = true; navigator.storage?.persist?.().catch(() => {}); } // просим браузер не стирать метки при нехватке места
    if (!ok) say('Метки не записались: браузер не даёт хранить данные. Так бывает в частном режиме.', null, 6000);
    $('#mine-n').textContent = live().length; drawPlaces(); paintChips(); if (mine) soon(); return ok;
  }
  function addPlace({ ll, name, address = '' }) {
    const now = Date.now(), zone = A.where(ll[0], ll[1]);
    const p = { id: uid(), lat: +ll[1].toFixed(6), lng: +ll[0].toFixed(6), name: (name || (zone ? 'Метка: ' + zone : 'Метка ' + (live().length + 1))).slice(0, 80), note: '', color: 'red', address: address.slice(0, 120), created: now, updated: now };
    places.push(p); keep(); navigator.storage?.persist?.().catch(() => {}); return p;
  }
  function removePlace(p) {
    p.deleted = true; p.updated = stamp(p); keep();
    if (current?.type === 'place' && current.place === p) shut(); else if (current?.type === 'list') drawList();
    say('Метка удалена', { text: 'Вернуть', run: () => { delete p.deleted; p.updated = stamp(p); keep(); if (current?.type === 'list') drawList(); } });
  }

  // ---- расстояние от меня: по прямой, обновляется вместе с положением
  let me = null;
  const far = m => m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' м' : (m < 9950 ? (m / 1000).toFixed(1).replace('.', ',') : Math.round(m / 1000)) + ' км';
  const away = ll => me ? far(meters(me, ll)) + ' от тебя по прямой' : '';
  const awayNode = (tag, cls, ll) => { const n = el(tag, cls + ' away', away(ll)); n.dataset.ll = ll.join(); n.hidden = !me; return n; };
  const refreshAway = () => document.querySelectorAll('.away').forEach(n => { n.textContent = away(n.dataset.ll.split(',').map(Number)); n.hidden = !me; });
  const locate = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { me = [p.coords.longitude, p.coords.latitude]; refreshAway(); ok(me); }, no, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }) : no(new Error('no geolocation')));
  const whyNot = e => e?.code === 1 ? 'Нет доступа к местоположению. Разреши его этому сайту в настройках браузера.' : 'Не получилось определить, где ты. Попробуй ещё раз под открытым небом.';

  // ---- координаты и ссылки карт: «41.9028, 12.4964», 41°54'10.1"N 12°29'47.0"E, ссылка Google Maps или Apple Maps с координатами
  function parseLL(text) {
    const t = String(text).trim(), num = s => +s.replace(',', '.'); let m;
    const ok = (lat, lng) => { if (lat > 5 && lat < 20 && lng > 35 && lng < 48) [lat, lng] = [lng, lat]; return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [+lng.toFixed(6), +lat.toFixed(6)] : null; }; // долгота и широта Италии перепутаны местами – меняем
    if ((m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/))) return ok(+m[1], +m[2]); // само место в ссылке Google Maps
    if ((m = t.match(/[?&#](?:q|query|ll|sll|center|destination|daddr|coordinate|viewpoint|at)=(?:loc:)?(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i))) return ok(+m[1], +m[2]);
    if ((m = t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/))) return ok(+m[1], +m[2]); // центр карты в ссылке Google Maps
    if ((m = t.match(/^(-?\d{1,2}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)$/))) return ok(num(m[1]), num(m[2]));
    if ((m = t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*([EW])/i)))
      return ok((+m[1] + m[2] / 60 + num(m[3]) / 3600) * (/s/i.test(m[4]) ? -1 : 1), (+m[5] + m[6] / 60 + num(m[7]) / 3600) * (/w/i.test(m[8]) ? -1 : 1));
    return null;
  }
  const fmtLL = ll => ll[1].toFixed(5) + ', ' + ll[0].toFixed(5);
  const gmaps = ll => ll[1].toFixed(6) + ',' + ll[0].toFixed(6);

  // ---- карта
  let map = null, ready = false, zonesList = [], shapes = {}, chips = null, geo = null;
  const layers = { metro: true, surface: false, tram: false, train: false, bus: true, roads: false, gra: true, names: true, muni: false, ...mem.get('rome-map-layers', {}), solid: false }; // объём при открытии всегда выключен
  if (!mem.get('rome-map-bus-on', false)) { layers.bus = true; mem.set('rome-map-bus-on', true); } // время автобусов появилось 02.01.2027: один раз включаем остановки всем
  function applyLayers() {
    mem.set('rome-map-layers', layers); if (!ready) return;
    for (const k of [...RomeMap.KINDS, ...RomeMap.ROADS]) RomeMap.showKind(map, k.id, !!layers[k.id]);
    RomeMap.showMunicipi(map, !!layers.muni, !!layers.train);
    map.setLayoutProperty('solid', 'visibility', layers.solid ? 'visible' : 'none');
    if ((map.getPitch() > 1) !== !!layers.solid) map.easeTo({ pitch: layers.solid ? 55 : 0, zoom: layers.solid ? Math.max(map.getZoom(), 15.5) : map.getZoom(), duration: calm ? 0 : 600 });
    paintChips();
  }
  // Названия районов: все или только тот, на который нажали; в приоритете районы, где есть свои метки
  function paintChips() {
    if (!ready || !chips) return;
    const sel = current?.type === 'zone' ? current.name : null, on = new Set(sel ? [sel] : []), n = {};
    for (const p of live()) { const z = A.where(p.lng, p.lat); if (z) n[z] = (n[z] || 0) + 1; }
    zonesList.forEach(z => { n[z.name] = z.small.reduce((a, s) => a + (n[s.name] || 0), 0); });
    chips.show(!!layers.names || !!sel); chips.paint(on, name => n[name] || 0, layers.names ? null : on);
    RomeMap.keep(sel);
  }
  function drawPlaces() {
    if (!ready) return;
    const sel = current?.type === 'place' ? current.place : null, tone = p => 'place-' + (PLACE[p.color] ? p.color : 'red');
    map.getSource('marks').setData(FC(live().filter(p => p !== sel).map(p => point([p.lng, p.lat], { id: p.id, name: p.name, icon: tone(p), sort: p.created }))));
    map.getSource('picked').setData(FC(sel && !sel.deleted ? [point([sel.lng, sel.lat], { id: sel.id, name: sel.name, icon: tone(sel) })] : current?.type === 'spot' ? [point(current.ll, { name: '', icon: 'place-spot' })] : []));
  }
  function addPlaceLayers() {
    const text = { 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 0.2], 'text-max-width': 9, 'text-optional': true };
    for (const id of ['marks', 'picked']) map.addSource(id, { type: 'geojson', data: FC([]) }); // «places» занято: так в основе называются подписи школ и парков
    map.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { ...text, 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['coalesce', ['get', 'sort'], 0],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.62, 14, 0.95], 'text-field': ['step', ['zoom'], '', 12.5, ['get', 'name']] }, paint: { 'text-color': INK, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });
    map.addLayer({ id: 'picked-halo', type: 'circle', source: 'picked', paint: { 'circle-color': INK, 'circle-radius': 17, 'circle-opacity': 0.13 } });
    map.addLayer({ id: 'picked', type: 'symbol', source: 'picked', layout: { ...text, 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-allow-overlap': true, 'icon-size': 1.15, 'text-field': ['get', 'name'] },
      paint: { 'text-color': INK, 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } });
  }
  // Поля карты, занятые поиском и карточкой: свободное место – над карточкой на телефоне, справа от неё на планшете
  function room() {
    const c = map.getContainer().getBoundingClientRect(), s = sheet.hidden ? null : sheet.getBoundingClientRect(), bar = $('#search').getBoundingClientRect();
    const r = wide.matches ? { top: 24, bottom: 24, left: (s ? s.right - c.left : 0) + 24, right: 24 } : { top: Math.min(bar.top + 50, bar.bottom) - c.top + 16, bottom: (s ? c.bottom - s.top : 0) + 16, left: 16, right: 16 };
    return r.left + r.right > c.width - 90 || r.top + r.bottom > c.height - 90 ? { top: 16, bottom: 16, left: 16, right: 16 } : r;
  }
  // Точка должна быть видна: в поле зрения – карту не трогаем; zoom – приблизить не меньше чем до него
  function reveal(ll, zoom = null) {
    if (!ready) return;
    const r = room(), c = map.getContainer(), offset = [(r.left - r.right) / 2, (r.top - r.bottom) / 2], p = map.project(ll);
    const seen = p.x > r.left && p.x < c.clientWidth - r.right && p.y > r.top + 30 && p.y < c.clientHeight - r.bottom;
    if (zoom != null && (!seen || map.getZoom() < zoom - 0.4)) map.flyTo({ center: ll, zoom: Math.max(map.getZoom(), zoom), offset, duration: calm ? 0 : 900 });
    else if (!seen) map.easeTo({ center: ll, offset, duration: calm ? 0 : 350 });
  }
  const fit = (bounds, maxZoom) => ready && map.fitBounds(bounds, { padding: room(), maxZoom, duration: calm ? 0 : 800, pitch: map.getPitch(), bearing: map.getBearing() }); // поворот карты не сбиваем

  // ---- карточка: на телефоне снизу, на планшете слева
  const sheet = $('#sheet'), sheetTitle = $('#sheet-title'), sheetLead = $('#sheet-lead'), sheetBody = $('#sheet-body');
  // Строка свёрнутой карточки. Страница могла обновиться наполовину (index.html прежний) – тогда строку создаём сами
  const sheetPeek = $('#sheet-peek') || sheetBody.insertAdjacentElement('beforebegin', Object.assign(el('button', 'sheet-peek'), { id: 'sheet-peek' }));
  const setPeek = on => { sheet.classList.toggle('peek', on); sheetPeek.hidden = !on; sheetPeek.setAttribute('aria-expanded', String(!on)); };
  let current = null; // что открыто: { type: 'spot' | 'place' | 'zone' | 'list' | 'layers' | 'import', … }
  const measure = () => document.documentElement.style.setProperty('--sheet-h', (sheet.hidden || wide.matches ? 0 : sheet.offsetHeight) + 'px');
  // peek – карточка умеет быть свёрнутой: на телефоне видна только строка под картой (название и peek.text), остальное – по нажатию.
  // Свёрнута ли она сейчас – current.low
  function show({ title, lead = null, body, tall = false, cls = '', peek = null }) {
    const again = !sheet.hidden && sheetTitle.textContent === title;
    if (keepQuery) { askedFor = current; keepQuery = false; } else if (current !== askedFor) wipe(); // запрос остаётся только при карточке, выбранной из поиска
    sheetTitle.textContent = title; sheetLead.replaceChildren(...(lead ? [lead] : [])); sheetBody.replaceChildren(...body); sheetBody.className = 'sheet-body' + (cls ? ' ' + cls : '');
    if (peek) sheetPeek.replaceChildren(el('span', '', peek.text), el('b', '', 'Подробнее'), icon('up', 18));
    setPeek(!!peek && current?.low === true && !wide.matches);
    sheet.classList.toggle('tall', tall); sheet.style.transform = ''; sheet.hidden = false; if (!again) sheetBody.scrollTop = 0;
    document.body.classList.add('sheet-open'); document.body.classList.toggle('sheet-tall', tall); measure(); layer();
  }
  function shut() { // закрыть карточку и снять выбор с карты
    if (sheet.hidden && !current) return;
    sheet.hidden = true; current = null; if (ready) RomeMap.live.clear(map); wipe(); document.body.classList.remove('sheet-open', 'sheet-tall'); A.street(null); measure(); drawPlaces(); paintChips(); layer();
  }
  new ResizeObserver(measure).observe(sheet); wide.addEventListener('change', () => { setPeek(!wide.matches && current?.low === true && !sheet.hidden); measure(); });
  $('#sheet-x').onclick = shut;
  function rise() { // раскрыть свёрнутую карточку
    if (!sheet.classList.contains('peek')) return;
    setPeek(false); if (current) current.low = false; measure();
    if (current?.type === 'zone') seeZone(current.name);
  }
  function sink() { // свернуть обратно; false – эта карточка не сворачивается
    if (!current || current.low == null || wide.matches) return false;
    current.low = true; setPeek(true); measure(); return true;
  }
  sheetPeek.onclick = rise;
  // За верхний край: свёрнутую – потянуть вверх или нажать, раскроется; раскрытую – смахнуть вниз
  for (const n of sheet.querySelectorAll('.sheet-grip, .sheet-head')) {
    let from = null, dy = 0;
    n.addEventListener('pointerdown', e => { if (wide.matches || e.target.closest('button')) return; from = e.clientY; dy = 0; try { n.setPointerCapture(e.pointerId); } catch {} });
    n.addEventListener('pointermove', e => { if (from == null) return; dy = e.clientY - from; sheet.style.transform = `translateY(${Math.max(0, dy)}px)`; });
    const end = up => {
      if (from == null) return; from = null; const low = sheet.classList.contains('peek');
      if (up && low && dy < 12) rise(); else if (dy > 80 && (low || !sink())) shut(); // раскрытая карточка района сначала сворачивается
      sheet.style.transform = '';
    };
    n.addEventListener('pointerup', () => end(true)); n.addEventListener('pointercancel', () => end(false));
  }

  const acts = list => { // ряд кнопок действий: значок и подпись
    const box = el('div', 'acts');
    for (const a of list) {
      const n = el(a.href ? 'a' : 'button', 'act' + (a.cls ? ' ' + a.cls : ''));
      if (a.href) { n.href = a.href; n.target = '_blank'; n.rel = 'noopener'; } else n.onclick = a.run;
      n.append(icon(a.icon, 22), el('span', '', a.text)); box.append(n);
    }
    return box;
  };
  const route = ll => ({ icon: 'route', text: 'Маршрут', href: 'https://www.google.com/maps/dir/?api=1&destination=' + gmaps(ll) });
  const pano = ll => ({ icon: 'eye', text: 'Street View', href: 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + gmaps(ll) });
  const placeLink = (ll, name) => location.origin + location.pathname + '#at=' + ll[1].toFixed(5) + ',' + ll[0].toFixed(5) + (name ? '&n=' + encodeURIComponent(name) : '');
  const send = (ll, name) => ({ icon: 'share', text: 'Поделиться', run: () => share(name || 'Точка на карте Рима', placeLink(ll, name)) });
  async function share(title, url) {
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); say('Ссылка скопирована'); } catch { window.prompt('Скопируй ссылку', url); }
  }
  const zoneLink = name => { const b = el('button', 'zone-link'); b.append(name, icon('chevron', 16)); b.setAttribute('aria-label', 'Район ' + name + ': сведения'); b.onclick = () => openZone(name, true); return b; };

  // Точка: нажали на карту, выбрали адрес, станцию или пришли по ссылке. s = { ll, title?, sub?, address?, homes? }
  async function openSpot(s, { zoom = null } = {}) {
    const mine = savedAt(s.ll); if (mine) return openPlace(mine, { zoom, stop: s.stop });
    const cur = current = { type: 'spot', ...s }; if (s.stop) cur.board = boardOf(cur, s.stop); A.street(s.homes || null); drawPlaces(); paintChips(); drawSpot();
    if (s.homes?.length > 1) fit(s.homes.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds()), 17.4); else reveal(s.ll, zoom);
    if (cur.title) return;
    try { await A.load(); } catch (e) { console.error(e); } // ближайший адрес – когда подгрузится список домов
    if (current !== cur) return;
    const n = A.nearest(cur.ll[0], cur.ll[1]); if (n) { cur.title = cur.address = n.name; cur.near = true; drawSpot(); }
  }
  function drawSpot() {
    const s = current, zone = A.where(s.ll[0], s.ll[1]), body = [];
    const sub = s.near ? 'Ближайший дом к этой точке' : s.sub; if (sub && sub !== zone) body.push(el('p', 'sub', sub)); // район ниже и так стоит ссылкой
    if (s.board) body.push(s.board);
    body.push(awayNode('p', 'sub', s.ll)); if (zone) body.push(zoneLink(zone));
    if (!s.stop) body.push(el('p', 'sub', fmtLL(s.ll)));
    body.push(acts([{ icon: 'star', text: 'Сохранить', cls: 'main', run: () => { const p = addPlace({ ll: s.ll, name: s.title, address: s.address || '' }); say('Сохранено в «Мои места»'); openPlace(p); } }, route(s.ll), pano(s.ll), send(s.ll, s.title)]));
    show({ title: s.title || 'Точка на карте', lead: s.stop ? icon('stop', 26) : pinIcon([INK, '#fff']), body });
  }

  // Своя метка
  function openPlace(p, { zoom = null, stop = null } = {}) {
    const cur = current = { type: 'place', place: p }; if (stop) cur.board = boardOf(cur, stop);
    else if (p.name) RomeMap.live.stops().then(l => { const s = l.find(s => s[2] === p.name && RomeMap.live.meters([p.lng, p.lat], s) < 20); if (s && current === cur) { cur.board = boardOf(cur, { id: s[4], kind: 'bus', ll: [s[0], s[1]] }); drawPlace(); } }).catch(() => {}); // сохранённая остановка – тоже с табло
    A.street(null); drawPlaces(); paintChips(); drawPlace(); reveal([p.lng, p.lat], zoom); }
  function drawPlace() {
    const p = current.place, ll = [p.lng, p.lat], zone = A.where(p.lng, p.lat), body = [];
    if (p.address && p.address !== p.name) body.push(el('p', 'sub', p.address)); if (current.board) body.push(current.board);
    body.push(awayNode('p', 'sub', ll)); if (zone) body.push(zoneLink(zone));
    if (p.note) body.push(el('p', 'note', p.note));
    body.push(acts([route(ll), pano(ll), send(ll, p.name), { icon: 'edit', text: 'Изменить', run: () => openEditor(p) }]));
    show({ title: p.name, lead: pinIcon(p.color), body });
  }

  // Табло остановки: когда что придёт; нажали на строку – маршрут на карте
  const boardOf = (cur, stop) => RomeMap.live.board(stop, { open: () => current === cur, pick: openLine });

  // Маршрут: линия, остановки и машины на ней. На телефоне – одна строка под картой, чтобы карту не закрывать
  async function openLine(id) {
    const cur = current = { type: 'line', id, low: true }; A.street(null); drawPlaces(); paintChips(); let info = null, n;
    const words = () => n === undefined ? 'Смотрю, кто на линии…' : n === null ? 'Живых данных сейчас нет' : n ? 'Сейчас на линии: ' + n : 'Сейчас на линии никого не видно';
    const draw = () => { if (current !== cur) return; show({ title: info ? info.ends.join(' – ') : 'Маршрут', lead: info ? RomeMap.live.badge(info.name, info.kind) : null, peek: { text: words() }, body: [el('p', 'sub', words()), el('p', 'sub', 'Зелёные кружки – машины по GPS, место обновляется каждые 20 секунд. Нажми на остановку линии, чтобы узнать, когда придёт ближайшая.')] }); };
    draw();
    try { info = await RomeMap.live.route(map, id, { count: k => { n = k; draw(); } }); } catch (e) { console.error(e); if (current === cur) { shut(); say('Маршрут не загрузился. Проверь интернет.'); } return; }
    if (!info || current !== cur) return; RomeMap.live.raise(map); draw(); fit(info.bounds, 15);
  }

  // Район: закрашен на карте, в карточке – где он, чем доехать, цена, соседи. fit – показать целиком, даже если виден.
  // На телефоне карточка карту не закрывает: внизу только строка с названием, сведения – по нажатию на неё
  async function openZone(name, fitAll) {
    if (!fitAll && current?.type === 'zone' && current.name === name) return shut(); // второе нажатие на то же название – убрать
    const cur = current = { type: 'zone', name, low: true }; A.street(null); drawPlaces(); paintChips();
    show({ title: name, body: [el('p', 'wait', 'Загружаю сведения о районе…')], cls: 'zone', peek: { text: 'Загружаю сведения…' } });
    let f = null; try { f = await RomeMap.hint.facts(name); } catch (e) { console.error(e); }
    if (current !== cur) return;
    show({ title: name, body: f ? [f.rows, f.map] : [el('p', 'wait', 'Про этот район сведений нет.')], cls: 'zone', peek: { text: f ? f.short : 'Сведений нет' } });
    seeZone(name, fitAll);
  }
  function seeZone(name, fitAll) { // район целиком в свободной части карты; углы берём все четыре – карта может быть повёрнута
    const shape = shapes[name]; if (!shape || !ready) return;
    const b = RomeMap.extend(new maplibregl.LngLatBounds(), shape), r = room(), c = map.getContainer(), pts = [b.getNorthWest(), b.getNorthEast(), b.getSouthEast(), b.getSouthWest()].map(x => map.project(x)), xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    if (fitAll || Math.min(...xs) < r.left || Math.min(...ys) < r.top || Math.max(...xs) > c.clientWidth - r.right || Math.max(...ys) > c.clientHeight - r.bottom) fit(RomeMap.roomy(b, 1.25), 14.5);
  }

  // Слои карты
  function openLayers() {
    current = { type: 'layers' }; A.street(null); drawPlaces(); paintChips();
    const sw = (id, name, note, sample) => {
      const l = el('label', 'lay'), t = el('span', 'lay-t', name), i = el('input'); i.type = 'checkbox'; i.checked = !!layers[id];
      if (note) t.append(el('small', '', note)); l.append(t); if (sample) l.append(sample); l.append(i);
      i.onchange = () => { layers[id] = i.checked; applyLayers(); }; return l;
    };
    const tone = k => { const s = el('span', 'lay-c'); if (k.id === 'metro') for (const c of 'ABC') { const b = el('b', '', c); b.style.background = RomeMap.LINE_COLOR[c]; s.append(b); } else if (k.color.line) { const i = el('i'); i.style.background = k.color.line; i.style.borderColor = k.color.case; s.append(i); } else { const b = el('b'); b.style.background = k.color; s.append(b); } return s; };
    show({ title: 'Слои карты', body: [
      el('p', 'cap', 'Транспорт'), ...RomeMap.KINDS.map(k => sw(k.id, k.name, k.note, tone(k))),
      el('p', 'cap', 'Дороги'), ...RomeMap.ROADS.map(k => sw(k.id, k.name, k.note, tone(k))),
      el('p', 'cap', 'Районы'), sw('names', 'Названия районов', 'нажми на название – сведения о районе'), sw('muni', 'Municipi', '15 официальных округов Рима'),
      el('p', 'cap', 'Вид'), sw('solid', 'Дома в объёме', 'карта наклоняется, вблизи видны высоты домов'),
    ] });
  }

  // Список своих меток
  const tool = (ic, text, run, cls = '') => { const b = el('button', 'tool' + (cls ? ' ' + cls : '')); b.append(icon(ic), el('span', '', text)); b.onclick = () => run(); return b; };
  let sort = mem.get('rome-map-sort', 'new'), allLink = null;
  function openList() { current = { type: 'list' }; A.street(null); drawPlaces(); paintChips(); drawList(); }
  function drawList() {
    const list = live(), body = [];
    if (!list.length) body.push(el('p', 'empty', 'Пока пусто. Нажми на карту или найди адрес и сохрани место – оно появится здесь.'));
    else {
      if (list.length > 1) {
        const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Порядок списка');
        for (const [id, text] of [['new', 'Новые'], ['near', 'Ближе ко мне'], ['name', 'По имени']]) {
          const b = el('button', '', text); b.setAttribute('aria-pressed', sort === id && (id !== 'near' || !!me));
          b.onclick = () => { sort = id; mem.set('rome-map-sort', id); if (id === 'near' && !me) { say('Определяю, где ты…'); locate().then(() => current?.type === 'list' && drawList(), e => say(whyNot(e), null, 6000)); } drawList(); };
          seg.append(b);
        }
        body.push(seg);
      }
      const by = sort === 'near' && me ? (a, b) => meters(me, [a.lng, a.lat]) - meters(me, [b.lng, b.lat]) : sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'ru') : (a, b) => b.created - a.created;
      for (const p of list.sort(by)) {
        const r = el('button', 'row'), t = el('span', 'row-t'), zone = A.where(p.lng, p.lat), where = [p.address && p.address !== p.name ? p.address : '', zone].filter(Boolean).join(' • ');
        t.append(el('b', '', p.name)); if (where) t.append(el('small', '', where)); if (p.note) t.append(el('small', 'one', p.note)); t.append(awayNode('small', '', [p.lng, p.lat]));
        r.append(pinIcon(p.color, 30), t, icon('chevron', 16)); r.onclick = () => openPlace(p, { zoom: 15.5 }); body.push(r);
      }
    }
    const tools = el('div', 'tools'), shared = tool('sync', st ? 'Общий список включён' : 'Общий список для всех устройств', openShared);
    if (st) shared.lastChild.append(stateNode('small')); tools.append(shared);
    if (list.length) { tools.append(tool('share', 'Передать на другое устройство', sendAll), tool('download', 'Сохранить список в файл', toFile)); allLink = null; linkOfAll().then(u => { allLink = u; }, console.error); }
    tools.append(tool('upload', 'Загрузить список из файла', () => $('#file').click()));
    body.push(tools, el('p', 'fine', st ? 'Метки хранятся на этом устройстве и в общем списке. Что сохраняешь или меняешь здесь, появляется на остальных подключённых устройствах. Без интернета всё работает, сверка пройдёт позже.'
      : 'Метки хранятся на этом устройстве, в памяти браузера. Чтобы на телефоне, планшете и компьютере список был один, включи общий список. Разово перенести метки можно ссылкой или файлом: списки складываются, ничего не теряется.'));
    // Safari на iPhone и iPad стирает память сайта, если неделю на него не заходить; у страницы на экране «Домой» такого срока нет (webkit.org/tracking-prevention)
    if (navigator.standalone === false) body.push(el('p', 'fine warn', (st ? 'Это Safari: если неделю не открывать карту, он может стереть память сайта. Метки останутся в общем списке, но подключать его придётся заново.' : 'Это Safari: если неделю не открывать карту, он может стереть метки.')
      + ' Добавь карту на экран «Домой» – кнопка «Поделиться», затем «На экран „Домой“» (Share » Add to Home Screen). Там ничего не стирается.'));
    show({ title: 'Мои места', body, tall: true });
  }

  // ---- перенос меток между устройствами: ссылка со всеми метками внутри или файл
  const row = p => [p.id, p.lat, p.lng, p.name, p.color, p.note || '', p.address || '', p.created, p.updated, p.deleted ? 1 : 0];
  const pack = list => JSON.stringify({ v: 1, p: list.map(row) });
  const clean = a => {
    if (!Array.isArray(a)) return null; const [id, lat, lng, name, color, note, address, created, updated, deleted] = a;
    if (typeof id !== 'string' || !/^[a-z0-9]{6,24}$/.test(id) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { id, lat, lng, name: String(name || 'Метка').slice(0, 80), note: String(note || '').slice(0, 500), color: PLACE[color] ? color : 'red', address: String(address || '').slice(0, 120), created: +created || Date.now(), updated: +updated || Date.now(), ...(deleted ? { deleted: true } : {}) };
  };
  const unpack = text => { const d = JSON.parse(text); if (d?.v !== 1 || !Array.isArray(d.p)) throw new Error('не тот вид'); return d.p.slice(0, 5000).map(clean).filter(Boolean); };
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function squeeze(text) { const raw = new TextEncoder().encode(text); try { return 'z' + b64(await through(raw, new CompressionStream('deflate-raw'))); } catch { return 'j' + b64(raw); } }
  async function unsqueeze(s) { const bytes = unb64(s.slice(1)); return new TextDecoder().decode(s[0] === 'z' ? await through(bytes, new DecompressionStream('deflate-raw')) : bytes); }
  const linkOfAll = async () => location.origin + location.pathname + '#places=' + await squeeze(pack(places));
  async function sendAll() { share('Мои места на карте Рима', allLink || await linkOfAll()); }
  async function toFile() {
    const name = 'rome-map-places-' + new Date().toISOString().slice(0, 10) + '.json', text = pack(places);
    // На телефоне и планшете – системное «Поделиться»: оттуда файл кладут в «Файлы», в почту или мессенджер. Где так нельзя – обычная загрузка
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; console.warn(e); }
    const a = el('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function bring(packed, from) { // from – 'ссылки' или 'файла'
    let list; try { list = unpack(packed.trimStart().startsWith('{') ? packed : await unsqueeze(packed)); } catch (e) { console.error(e); return say(from === 'файла' ? 'Это не файл с метками Rome map.' : 'Метки из ссылки не читаются: ссылка обрезана или повреждена.', null, 6000); }
    const mine = new Map(places.map(p => [p.id, p])), fresh = list.filter(p => !p.deleted && !mine.has(p.id)), newer = list.filter(p => mine.has(p.id) && p.updated > mine.get(p.id).updated);
    const changed = newer.filter(p => !p.deleted).length, gone = newer.filter(p => p.deleted && !mine.get(p.id).deleted).length;
    if (!fresh.length && !changed && !gone) return say(`Все метки из ${from} здесь уже есть`);
    current = { type: 'import' }; A.street(null); drawPlaces(); paintChips();
    const parts = [fresh.length && `новых – ${fresh.length}`, changed && `изменённых – ${changed}`, gone && `удалённых на другом устройстве – ${gone}`].filter(Boolean), body = [el('p', 'sub', `Меток из ${from}: ${parts.join(', ')}. Здесь сейчас ${live().length}.`)];
    for (const p of fresh.slice(0, 8)) { const r = el('div', 'row'), t = el('span', 'row-t'); t.append(el('b', '', p.name)); if (p.address && p.address !== p.name) t.append(el('small', '', p.address)); r.append(pinIcon(p.color, 30), t); body.push(r); }
    if (fresh.length > 8) body.push(el('p', 'fine', `и ещё ${fresh.length - 8}`));
    const tools = el('div', 'tools'), yes = el('button', 'tool main', fresh.length ? 'Добавить к моим' : 'Обновить мои'), no = el('button', 'tool plain', 'Не надо'); tools.append(yes, no); body.push(tools);
    yes.onclick = () => { for (const p of [...fresh, ...newer]) mine.set(p.id, p); places = [...mine.values()]; keep(); say('Готово: меток теперь ' + live().length); openList(); };
    no.onclick = shut;
    show({ title: 'Метки с другого устройства', body });
  }
  $('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 3e6) return say('Файл слишком большой для списка меток'); bring(await f.text(), 'файла'); };

  // ---- общий список: один файл в закрытом хранилище на GitHub, его читают и пишут все подключённые устройства (sync.js).
  // У каждого устройства полный список свой; сверка – прочитать файл, сложить со своим и записать, если здесь есть что добавить.
  // Поэтому без сети всё работает как раньше, а пропавший или испорченный файл восстановит первое же устройство.
  const SYNC = 'rome-map-sync', cloud = RomeMap.cloud;
  let st = mem.get(SYNC, null); if (!st || typeof st.t !== 'string' || typeof st.o !== 'string' || typeof st.r !== 'string') st = null; // { o, r – чьё и какое хранилище, t – ключ, sha, etag, mark – что там лежит, at – когда сверено, err }
  let syncing = false, loud = false, again = false, pending = false, soonT = 0, lastTry = 0, warned = false;
  // Файл: метка на строку, по порядку id – в истории хранилища видно, что изменилось
  const canon = list => '{"v":1,"p":[\n' + list.filter(alive).map(row).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(r => JSON.stringify(r)).join(',\n') + '\n]}\n';
  const print = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return s.length + ':' + (h >>> 0).toString(36); }; // отпечаток текста: по нему видно, отличается ли свой список от записанного
  const readList = text => { // null – файл не читается, его надо записать заново
    let d; try { d = JSON.parse(text); } catch { return null; }
    if (Number.isFinite(d?.v) && d.v > 1) throw Object.assign(new Error('список записан более новой версией карты'), { kind: 'old' });
    return d?.v === 1 && Array.isArray(d.p) ? d.p.slice(0, 5000).map(clean).filter(Boolean).filter(alive) : null;
  };
  const beats = (a, b) => a.updated !== b.updated ? a.updated > b.updated : JSON.stringify(row(a)) > JSON.stringify(row(b)); // время правки одно – решает содержимое, чтобы все устройства выбрали одно и то же
  function mergeIn(list) { // чужие метки – в свои, на месте: открытая карточка держит ссылку на ту же метку. Возвращает, сколько здесь изменилось
    const mine = new Map(places.map(p => [p.id, p])); let n = 0;
    for (const p of list) { const m = mine.get(p.id); if (!m) { places.push(p); mine.set(p.id, p); n++; } else if (beats(p, m)) { for (const k of Object.keys(m)) delete m[k]; Object.assign(m, p); n++; } }
    return n;
  }
  function redrawOpen() { // после сверки открытая карточка и список показывают уже сложенное
    if (current?.type === 'place') { if (current.place.deleted) { shut(); say('Эту метку удалили на другом устройстве'); } else drawPlace(); }
    else if (current?.type === 'list') drawList();
  }
  const WHY = {
    net: 'Нет связи с хранилищем. Изменения уйдут, когда появится интернет.',
    key: 'Ключ перестал работать: его удалили на GitHub или у него вышел срок. Нужен новый код.',
    gone: 'Хранилище не найдено, или у ключа больше нет к нему доступа. Нужен новый код.',
    right: 'У ключа нет права записи в хранилище. Нужен новый код.',
    limit: 'GitHub просит подождать: слишком много обращений. Сверю позже.',
    server: 'GitHub сейчас не отвечает. Сверю позже.',
    old: 'Список записан более новой версией карты. Обнови страницу.',
    other: 'Сверить не получилось. Попробую ещё раз позже.',
  };
  const stuck = () => !!st && ['key', 'gone', 'right', 'old'].includes(st.err); // само не пройдёт: нужен новый код или обновление страницы
  const when = t => { const d = new Date(t), hm = d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? 'сегодня в ' + hm : d.toLocaleDateString('ru', { day: 'numeric', month: 'long' }) + ' в ' + hm; };
  const syncLine = () => !st ? '' : syncing && loud ? 'Сверяю…' : st.err ? WHY[st.err] || WHY.other : st.at ? 'Сверено ' + when(st.at) : 'Ещё не сверено';
  const stateNode = tag => { const n = el(tag, 'sync-state', syncLine()); n.classList.toggle('bad', stuck()); return n; }; // красным – только то, что само не пройдёт
  const paintSync = () => document.querySelectorAll('.sync-state').forEach(n => { n.textContent = syncLine(); n.classList.toggle('bad', stuck() && !(syncing && loud)); });
  const saveSync = () => { if (st) mem.set(SYNC, st); else try { localStorage.removeItem(SYNC); } catch {} paintSync(); };
  async function sync(show = false) {
    if (!st) return false; if (syncing) { again = true; return false; }
    const me = st; let ok = false; syncing = true; loud = show; pending = false; lastTry = Date.now(); clearTimeout(soonT); paintSync();
    try {
      for (let turn = 0; ; turn++) {
        const got = await cloud.read(me);
        if (got.none) { me.sha = me.etag = null; me.mark = ''; }
        else if (!got.same) {
          const list = readList(got.text); if (!list) console.warn('Файл общего списка не читается – записываю его заново');
          me.sha = got.sha; me.etag = got.etag; me.mark = list ? print(canon(list)) : '';
          if (st === me && list && mergeIn(list)) { keep(false); redrawOpen(); }
        }
        if (st !== me) break; // пока сверяли, устройство отключили или подключили к другому списку
        const text = canon(places); if (print(text) === me.mark) { ok = true; break; } // добавить нечего
        const put = await cloud.write(me, text, 'Rome map: меток ' + live().length);
        if (!put.conflict) { me.sha = put.sha; me.etag = '"' + put.sha + '"'; me.mark = print(text); ok = true; break; }
        if (turn >= 3) throw Object.assign(new Error('запись в хранилище не проходит'), { kind: 'server' });
        me.etag = null; await new Promise(r => setTimeout(r, 400 * (turn + 1))); // другое устройство записало раньше: читаем заново, складываем, пишем ещё раз
      }
      if (ok) { me.at = Date.now(); me.err = null; }
    } catch (e) { me.err = e.kind || 'other'; if (!e.kind) console.error(e); }
    syncing = false; loud = false; ok = ok && st === me;
    if (st === me) { saveSync(); if (again) soon(300); } else paintSync();
    again = false;
    if (st === me && current?.type === 'shared' && current.view === 'state' && current.stuck !== stuck()) drawShared(null, false); // кнопка «Ввести новый код» появляется и уходит вместе с причиной
    if (!ok && st === me && stuck() && !warned) { warned = true; say('Общий список не сверяется. Открой «Мои места» » «Общий список».', { text: 'Открыть', run: () => openShared() }, 9000); }
    return ok;
  }
  // Когда сверять: вскоре после своей правки, при возвращении на страницу, раз в минуту, пока она открыта, и когда вернулась сеть
  function soon(ms = 2500) { if (!st) return; pending = true; clearTimeout(soonT); soonT = setTimeout(() => { if (!stuck()) sync(); }, ms); }
  const due = gap => !!st && !stuck() && Date.now() - lastTry > (st.err === 'limit' ? 6e5 : gap); // GitHub попросил подождать – ждём десять минут
  setInterval(() => { if (!document.hidden && navigator.onLine !== false && due(55000)) sync(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (pending && due(0)) sync(); } else if (due(15000)) sync(); });
  addEventListener('online', () => { if (due(0)) soon(800); });
  // Та же карта во второй вкладке этого браузера: что записали там, подхватываем здесь – иначе вкладки затирали бы записи друг друга
  addEventListener('storage', e => {
    if (e.storageArea !== localStorage) return;
    if (e.key === KEY) { const list = mem.get(KEY, []); if (Array.isArray(list) && mergeIn(list.map(p => p && typeof p === 'object' ? clean(row(p)) : null).filter(Boolean).filter(alive))) { keep(false); redrawOpen(); } }
    if (e.key !== SYNC) return;
    let next = mem.get(SYNC, null); if (!next || typeof next.t !== 'string' || typeof next.o !== 'string' || typeof next.r !== 'string') next = null;
    if (!next === !st && (!st || (next.o === st.o && next.r === st.r && next.t === st.t))) return; // подключение то же – своё знание о файле у каждой вкладки своё
    st = next; warned = false; clearTimeout(soonT); paintSync(); if (st) soon(800); // там подключили, отключили или ввели новый код
    if (current?.type === 'list') drawList(); else if (current?.type === 'shared') openShared();
  });

  // Код общего списка: «владелец/хранилище:ключ», ссылка с #join=… или сам ключ GitHub (тогда хранилище – rome-map-places у владельца ключа)
  const readCode = text => {
    const t = String(text || '').trim(), m = t.match(/(?:^|join=)([\w.-]{1,40})\/([\w.-]{1,100}):([\w-]{20,255})$/);
    return m ? { o: m[1], r: m[2], t: m[3] } : /^(github_pat_|gh[a-z]_)[\w-]{20,255}$/.test(t) ? { t } : null;
  };
  const joinLink = () => location.origin + location.pathname + '#join=' + st.o + '/' + st.r + ':' + st.t;
  const NO_JOIN = {
    net: 'Нет связи с GitHub. Проверь интернет и попробуй ещё раз.',
    key: 'Ключ не подошёл: GitHub его не узнаёт. Проверь, что код скопирован целиком.',
    gone: 'Ключ рабочий, но хранилище ему не видно. При создании ключа в Repository access нужно выбрать Only select repositories и отметить rome-map-places.',
    right: 'Ключ видит хранилище, но не может в него писать. Нужен ключ с правом Contents: Read and write.',
    old: 'Список записан более новой версией карты. Обнови страницу и попробуй ещё раз.',
    other: 'GitHub сейчас не отвечает. Попробуй через несколько минут.',
  };
  async function connect(c, btn, err) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Подключаю…'; err.hidden = true;
    const prev = st; let why = null; warned = true; // пока подключаемся, о неудаче говорит сама карточка
    try {
      const next = { o: c.o || await cloud.who(c.t), r: c.r || cloud.REPO, t: c.t, sha: null, etag: null, mark: null, at: 0, err: null };
      while (syncing) await new Promise(r => setTimeout(r, 120)); // идущая сверка прежнего списка пусть закончится
      clearTimeout(soonT); st = next; if (!await sync(true)) why = next.err || 'other';
    } catch (e) { why = e.kind || 'other'; if (!e.kind) console.error(e); }
    warned = false;
    if (why) { st = prev; saveSync(); btn.disabled = false; btn.textContent = label; err.textContent = NO_JOIN[why] || NO_JOIN.other; err.hidden = false; return; }
    say('Общий список включён. Меток в нём: ' + live().length); if (current?.type === 'shared') openShared();
  }
  function unlink() {
    const old = st; st = null; warned = false; clearTimeout(soonT); saveSync(); openList();
    say('Общий список на этом устройстве отключён. Метки остались здесь.', { text: 'Вернуть', run: () => { st = old; saveSync(); sync(); if (current?.type === 'list') drawList(); } }, 9000);
  }
  // Карточка общего списка. c – код из ссылки или QR-кода: подключаем только после согласия, чужая ссылка не должна сама увести метки в чужое хранилище
  function openShared(c = null, form = false) { current = { type: 'shared', view: c ? 'join' : st && !form ? 'state' : 'form' }; A.street(null); drawPlaces(); paintChips(); drawShared(c, form); }
  function drawShared(c, form) {
    const body = [], err = el('p', 'fine bad'), tools = el('div', 'tools'); err.hidden = true; err.setAttribute('role', 'alert');
    if (c) {
      const yes = el('button', 'tool main', 'Подключить'), no = el('button', 'tool plain', 'Не надо'), n = live().length; tools.append(yes, no);
      body.push(el('p', 'sub', `Подключить это устройство к общему списку меток${c.o ? ' ' + c.o + '/' + c.r : ''}?`), el('p', 'sub', n ? `Меток на этом устройстве: ${n}. Они добавятся в общий список, а метки из списка появятся здесь.` : 'Метки из списка появятся здесь.'));
      if (st) body.push(el('p', 'fine warn', `Сейчас устройство подключено к списку ${st.o}/${st.r}. Оно переключится на новый.`));
      body.push(err, tools); yes.onclick = () => connect(c, yes, err); no.onclick = shut;
    } else if (st && !form) {
      tools.append(tool('qr', 'Подключить другое устройство', openPair), tool('sync', 'Сверить сейчас', async () => { if (await sync(true)) say('Сверено. Меток в списке: ' + live().length); else if (st?.err) say(WHY[st.err] || WHY.other, null, 6000); }));
      current.stuck = stuck(); if (current.stuck && st.err !== 'old') tools.append(tool('paste', 'Ввести новый код', () => openShared(null, true)));
      tools.append(tool('off', 'Отключить на этом устройстве', unlink, 'plain'));
      body.push(el('p', 'sub', 'Метки на этом и на остальных подключённых устройствах – один список. Что сохраняешь или меняешь здесь, появляется там, и наоборот.'), stateNode('p'), tools);
      if (navigator.standalone === false) body.push(el('p', 'fine warn', 'Это Safari. Карта на экране «Домой» подключается отдельно: нажми «Подключить другое устройство», скопируй код, открой карту с экрана «Домой» и вставь код там в «Общий список».'));
      body.push(el('p', 'fine', `Хранилище – закрытый репозиторий ${st.o}/${st.r} на GitHub. Каждая правка остаётся в его истории: случайно удалённое можно вернуть.`));
    } else {
      const f = el('form', 'join'), field = el('label', 'field'), input = el('input'), go = el('button', 'tool main', 'Подключить');
      input.type = 'text'; input.name = 'code'; input.placeholder = 'Вставь код'; for (const [k, v] of [['autocomplete', 'off'], ['autocorrect', 'off'], ['autocapitalize', 'off'], ['spellcheck', 'false'], ['aria-label', 'Код общего списка']]) input.setAttribute(k, v);
      go.type = 'submit'; field.append(el('span', '', 'Код общего списка'), input); tools.append(go);
      if (navigator.clipboard?.readText) tools.append(tool('paste', 'Вставить из буфера', async () => { try { input.value = (await navigator.clipboard.readText()).trim(); } catch { say('Браузер не дал прочитать буфер. Нажми на поле и вставь код сам.', null, 6000); } }));
      f.append(field, err, tools);
      f.onsubmit = e => { e.preventDefault(); const code = readCode(input.value); if (code) return connect(code, go, err); err.textContent = 'Это не похоже на код общего списка. Код – это ссылка с «#join=» или ключ, который начинается с github_pat_.'; err.hidden = false; };
      const first = el('details', 'first'), steps = el('ol'), li = el('li'), a = el('a', 'link', 'страницу ключа на GitHub');
      a.href = 'https://github.com/settings/personal-access-tokens/new?name=Rome+map&description=Shared+list+of+places+for+Rome+map&expires_in=none&contents=write'; a.target = '_blank'; a.rel = 'noopener';
      li.append('Открой ', a, ' – нужное там уже заполнено.');
      steps.append(li, el('li', '', `В разделе Repository access выбери Only select repositories и отметь ${cloud.REPO}.`), el('li', '', 'Внизу нажми Generate token, скопируй ключ – он начинается с github_pat_ – и вставь его в поле выше.'));
      first.append(el('summary', '', 'Включаю впервые'), el('p', 'fine', `Общий список хранится в закрытом репозитории ${cloud.REPO} на GitHub. Чтобы карта могла его читать и писать, нужен ключ – его делают один раз, на любом устройстве.`), steps,
        el('p', 'fine', 'Ключ даёт доступ только к этому репозиторию. Удалить его можно в любой момент: GitHub » Settings » Developer settings » Personal access tokens » Fine-grained tokens.'));
      body.push(el('p', 'sub', 'Один список меток на телефоне, планшете и компьютере: сохраняешь место на одном устройстве – оно появляется на остальных.'), f,
        el('p', 'fine', 'Код показывает устройство, где общий список уже включён: «Мои места» » «Общий список» » «Подключить другое устройство». Там же QR-код – его достаточно снять камерой.'), first);
    }
    show({ title: 'Общий список', body, tall: !c && (!st || form) });
  }
  // Подключить ещё одно устройство: QR-код и код текстом
  async function openPair() {
    if (!st) return; const cur = current = { type: 'pair' }, link = joinLink(), box = el('div', 'qr'), tools = el('div', 'tools'); A.street(null); drawPlaces(); paintChips();
    tools.append(tool('copy', 'Скопировать код', async () => { try { await navigator.clipboard.writeText(link); say('Код скопирован'); } catch { window.prompt('Скопируй код', link); } }), tool('sync', 'Назад к общему списку', openShared, 'plain'));
    show({ title: 'Подключить устройство', tall: true, body: [el('p', 'sub', 'Наведи камеру телефона или планшета на этот код и открой ссылку: карта там сама предложит подключиться.'), box, tools,
      el('p', 'fine', 'Карта, добавленная на экран «Домой» на iPhone или iPad, хранит всё отдельно от Safari. Чтобы подключить её, скопируй код здесь, перешли его себе на то устройство и вставь там: «Мои места» » «Общий список».'),
      el('p', 'fine warn', 'Код открывает доступ к списку меток. Не показывай и не пересылай его посторонним.')] });
    try { const svg = await cloud.qr(link); if (current === cur) box.append(svg); } catch (e) { console.error(e); if (current === cur) box.append(el('p', 'wait', 'QR-код не нарисовался. Скопируй код и перешли его на другое устройство.')); }
  }

  // ---- правка метки
  const editor = $('#editor'), form = $('#editor-form'); let editing = null;
  $('#editor-colors').append(...Object.keys(PLACE).map(c => { const l = el('label'), i = el('input'), dot = el('i'); i.type = 'radio'; i.name = 'color'; i.value = c; i.setAttribute('aria-label', COLOR_NAME[c]); l.style.setProperty('--c', PLACE[c][0]); l.append(i, dot); return l; }));
  function openEditor(p) {
    editing = p; form.elements.name.value = p.name; form.elements.note.value = p.note || ''; form.elements.color.value = PLACE[p.color] ? p.color : 'red';
    editor.hidden = false; layer(); form.elements.name.focus({ preventScroll: true });
  }
  function closeEditor() { if (editor.hidden) return; editor.hidden = true; editing = null; document.activeElement?.blur?.(); layer(); }
  form.addEventListener('submit', e => {
    e.preventDefault(); const p = editing; if (!p) return;
    p.name = form.elements.name.value.trim().slice(0, 80) || p.name; p.note = form.elements.note.value.trim().slice(0, 500); p.color = form.elements.color.value || 'red'; p.updated = stamp(p);
    keep(); closeEditor(); if (current?.type === 'place' && current.place === p) drawPlace();
  });
  $('#editor-cancel').onclick = closeEditor;
  $('#editor-delete').onclick = () => { const p = editing; closeEditor(); if (p) removePlace(p); };
  editor.addEventListener('pointerdown', e => { if (e.target === editor) closeEditor(); });

  // ---- поиск: свои метки, районы, станции, адреса Рима; по отдельной кнопке – OpenStreetMap
  const q = $('#q'), qx = $('#q-x'), results = $('#results');
  let searching = false, found = [], at = -1, runT = 0, online = null, addrFailed = false, zoneIndex = [], stationIndex = [], busIndex = null, lineIndex = null, keepQuery = false, askedFor = null;
  function wipe() { askedFor = null; if (searching || !q.value) return; q.value = ''; qx.hidden = true; online = null; }
  function beginSearch() {
    if (searching) return; searching = true; document.body.classList.add('searching'); layer();
    if (!busIndex) Promise.all([RomeMap.live.stops(), RomeMap.live.lines()]).then(([s, l]) => { busIndex = s.map(s => ({ s, key: plain(s[2]) })); lineIndex = l; if (searching) run(); }, console.error);
    if (!A.ready()) A.load().then(() => { addrFailed = false; }, e => { console.error(e); addrFailed = true; }).then(() => searching && run());
    run();
  }
  function endSearch(picked) { if (!searching) return; searching = false; clearTimeout(runT); document.body.classList.remove('searching'); results.hidden = true; q.setAttribute('aria-expanded', 'false'); q.blur(); keepQuery = !!picked; if (!picked) wipe(); layer(); }
  const spotRow = (s, ic, named = true) => ({ icon: icon(ic), title: s.title, sub: s.sub, pick: () => { endSearch(true); openSpot(s, { zoom: 16.5 }); }, save: () => addPlace({ ll: s.ll, name: named ? s.title : '', address: s.address || '' }), saved: !!savedAt(s.ll) });
  const placeRow = p => ({ icon: pinIcon(p.color, 30), pin: true, title: p.name, sub: [p.address && p.address !== p.name ? p.address : '', A.where(p.lng, p.lat), away([p.lng, p.lat])].filter(Boolean).join(' • '), pick: () => { endSearch(true); openPlace(p, { zoom: 15.5 }); } });
  const first = key => (a, b) => (b.key.startsWith(key) - a.key.startsWith(key)) || a.key.length - b.key.length;
  function run() {
    if (!searching) return;
    const text = q.value.trim(), key = plain(text), rows = [], c = parseLL(text);
    if (!text) {
      const mine = live().sort((a, b) => b.created - a.created).slice(0, 6);
      if (mine.length) rows.push({ cap: 'Мои места' }, ...mine.map(placeRow));
      rows.push({ note: 'Введи адрес, номер автобуса, остановку, район или станцию. Можно вставить координаты или длинную ссылку Google Maps.' });
    } else if (c) rows.push(spotRow({ ll: c, title: fmtLL(c), sub: 'Точка по координатам' }, 'pin', false));
    else if (/maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs/i.test(text)) rows.push({ note: 'В короткой ссылке Google Maps нет координат, прочитать её не получится. Открой место в Google Maps и вставь сюда его адрес или координаты.' });
    else if (key.length < 2 && !(lineIndex || []).some(l => l[1] === text.toUpperCase())) rows.push({ note: 'Ещё пару букв…' });
    else {
      const mine = live().filter(p => plain([p.name, p.note, p.address].join(' ')).includes(key)).slice(0, 4).map(placeRow);
      const zs = zoneIndex.filter(z => z.key.includes(key)).sort(first(key)).slice(0, 4).map(z => ({ icon: icon('district'), title: z.name, sub: z.zone ? 'Район • ' + z.zone : 'Большой район', pick: () => { endSearch(true); openZone(z.name, true); } }));
      const ss = stationIndex.filter(s => s.key.includes(key)).sort(first(key)).slice(0, 4).map(s => spotRow({ ll: s.ll, title: s.name, sub: s.sub, stop: { ll: s.ll, kind: s.kind } }, 'stop'));
      const num = text.toUpperCase().replace(/^(АВТОБУС|ТРАМВАЙ|BUS|TRAM|LINEA)\s+/, ''), ls = (lineIndex || []).filter(l => l[1].toUpperCase() === num || (/\d/.test(num) && l[1].toUpperCase().startsWith(num))).sort((a, b) => a[1].length - b[1].length).slice(0, 4).map(l => ({ icon: RomeMap.live.badge(l[1], l[2]), pin: true, title: l[3].join(' – '), sub: { bus: 'Автобус ', tram: 'Трамвай ', metro: 'Метро ' }[l[2]] + l[1], pick: () => { endSearch(true); openLine(l[0]); } }));
      const bs = (busIndex || []).filter(b => b.s[4] === text || (!/^\d+$/.test(text) && key.length > 2 && b.key.includes(key))).sort(first(key)).slice(0, 4).map(({ s }) => spotRow({ ll: [s[0], s[1]], title: s[2], sub: `Остановка ${s[4]} • ${s[3]}`, stop: { id: s[4], kind: 'bus', ll: [s[0], s[1]] } }, 'stop'));
      const ad = A.ready() ? A.search(text).map(a => spotRow({ ll: a.ll, title: a.name, sub: [a.note, A.where(a.ll[0], a.ll[1])].filter(Boolean).join(' • '), address: a.name, homes: a.homes }, 'pin')) : [];
      // Номер дома или слово «via», «piazza» в начале – ищут адрес, он идёт первым; иначе сначала районы и станции
      const street = /\d/.test(text) || /^(via|viale|vicolo|piazza|piazzale|largo|corso|lungotevere|borgo|salita|circonvallazione|strada)\s/i.test(text);
      rows.push(...ls, ...mine, ...(street ? [...ad, ...bs, ...zs, ...ss] : [...zs, ...ss, ...bs, ...ad]));
      if (!A.ready()) rows.push({ note: addrFailed ? 'Список адресов Рима не загрузился. Проверь интернет.' : 'Загружаю адреса Рима…' });
      else if (!rows.length) rows.push({ note: 'В Риме такого не нашлось. Проверь написание или поищи в OpenStreetMap.' });
      if (online?.text === text) rows.push({ cap: 'OpenStreetMap' }, ...online.rows);
      else rows.push({ icon: icon('globe'), title: 'Искать в OpenStreetMap', sub: 'Места вне Рима, кафе, магазины. Запрос уйдёт на сервер OpenStreetMap', pick: () => goOnline(text) });
    }
    found = rows.filter(r => r.pick); at = -1;
    results.replaceChildren(...rows.map(r => {
      if (r.cap) return el('p', 'res-cap', r.cap);
      if (r.note) return el('p', 'res-note', r.note);
      const box = el('div', 'res'), main = el('button', 'res-main'), ic = el('span', 'res-ic' + (r.pin ? ' pin' : '')), t = el('span', 'res-t');
      ic.append(r.icon); t.append(el('b', '', r.title)); if (r.sub) t.append(el('small', '', r.sub)); main.append(ic, t); main.setAttribute('role', 'option'); main.onclick = r.pick; box.append(main);
      if (r.save) {
        const s = el('button', 'res-save' + (r.saved ? ' on' : '')); s.append(icon(r.saved ? 'starFill' : 'star', 22)); s.setAttribute('aria-label', r.saved ? 'Уже в «Мои места»' : 'Сохранить в «Мои места»: ' + r.title);
        s.onclick = () => { if (s.classList.contains('on')) return say('Это место уже в «Мои места»'); r.save(); s.classList.add('on'); s.replaceChildren(icon('starFill', 22)); s.setAttribute('aria-label', 'Уже в «Мои места»'); say('Сохранено в «Мои места»'); };
        box.append(s);
      }
      r.node = box; return box;
    }));
    results.hidden = false; results.scrollTop = 0; q.setAttribute('aria-expanded', 'true');
  }
  async function goOnline(text) {
    online = { text, rows: [{ note: 'Ищу в OpenStreetMap…' }] }; run();
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=it&countrycodes=it&viewbox=11.6,42.5,13.4,41.3&q=' + encodeURIComponent(text), { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(r.status);
      const list = (await r.json()).filter(x => Number.isFinite(+x.lat) && Number.isFinite(+x.lon));
      online = { text, rows: list.length ? list.map(x => { const parts = String(x.display_name || '').split(', '), title = String(x.name || parts[0] || 'Место').slice(0, 80); return spotRow({ ll: [+x.lon, +x.lat], title, sub: parts.filter(p => p !== title).slice(0, 4).join(', ') }, 'globe'); }) : [{ note: 'OpenStreetMap тоже ничего не нашёл.' }] };
    } catch (e) { console.error(e); online = { text, rows: [{ note: 'OpenStreetMap не ответил. Проверь интернет и попробуй ещё раз.' }] }; }
    if (searching && q.value.trim() === text) run();
  }
  const mark = i => { at = i; found.forEach((r, k) => r.node.classList.toggle('at', k === i)); found[i]?.node.scrollIntoView({ block: 'nearest' }); };
  q.addEventListener('focus', beginSearch);
  q.addEventListener('input', () => { qx.hidden = !q.value; beginSearch(); clearTimeout(runT); runT = setTimeout(run, 80); });
  q.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && found.length) { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endSearch(); }
  });
  $('#search-form').addEventListener('submit', e => { e.preventDefault(); clearTimeout(runT); run(); (found[at] || found[0])?.pick(); });
  qx.onclick = () => { q.value = ''; qx.hidden = true; online = null; q.focus(); beginSearch(); run(); };

  // ---- кнопка «Назад» на Android закрывает открытое (правку, поиск, карточку), а не уводит со страницы
  let held = false, layerT = 0;
  const anyOpen = () => !editor.hidden || searching || !sheet.hidden;
  function layer() { clearTimeout(layerT); layerT = setTimeout(() => { const open = anyOpen(); if (open && !held) { held = true; history.pushState({ rm: 1 }, ''); } else if (!open && held) { held = false; history.back(); } }, 0); }
  function closeTop() { if (!editor.hidden) closeEditor(); else if (searching) endSearch(); else shut(); }
  addEventListener('popstate', () => { if (!held) return; held = false; closeTop(); layer(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && anyOpen()) { e.preventDefault(); closeTop(); } });

  // ---- нажатия на карту
  let skip = 0, tapT = 0, lastTap = null;
  function tap(e, forced) {
    if (Date.now() - skip < 700) return;
    clearTimeout(tapT); const pt = e.point;
    const hit = map.queryRenderedFeatures([[pt.x - 12, pt.y - 12], [pt.x + 12, pt.y + 14]], { layers: ['picked', 'marks'] }).find(f => f.properties.id);
    const mine = hit && places.find(p => p.id === hit.properties.id); if (mine) return openPlace(mine);
    const car = RomeMap.live.carAt(map, pt); if (car) return say(car);
    // Табличка района лежит поверх станций и остановок: открывается то, что видно под пальцем
    const name = RomeMap.chipAt(map, pt); if (name) return openZone(name);
    const stop = RomeMap.stopAt(map, pt); if (stop) return openSpot({ ll: stop.ll, title: stop.name, sub: stop.sub, stop });
    const ll = e.lngLat.toArray(); if (forced) return openSpot({ ll });
    // Пустое место. Два касания подряд – это приближение двойным нажатием, тогда ничего не выбираем
    const now = Date.now(), twice = lastTap && now - lastTap.t < 330 && Math.hypot(pt.x - lastTap.x, pt.y - lastTap.y) < 40; lastTap = { t: now, x: pt.x, y: pt.y };
    if (!twice) tapT = setTimeout(() => { if (!sheet.hidden) shut(); else openSpot({ ll }); }, 280);
  }
  // Долгое нажатие ставит точку всегда, даже когда открыта карточка
  function longPress(cv) {
    let t = 0, from = null; const stop = () => { clearTimeout(t); from = null; };
    cv.addEventListener('pointerdown', e => {
      stop(); if (e.pointerType === 'mouse' || !e.isPrimary) return; from = [e.clientX, e.clientY];
      t = setTimeout(() => { const r = cv.getBoundingClientRect(), pt = new maplibregl.Point(from[0] - r.left, from[1] - r.top); from = null; tap({ point: pt, lngLat: map.unproject(pt) }, true); skip = Date.now(); }, 550);
    });
    cv.addEventListener('pointermove', e => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) stop(); });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(type, stop);
    map.on('zoomstart', stop); map.on('dragstart', stop);
  }
  document.addEventListener('pointerdown', e => { if (searching && !$('#search').contains(e.target)) { endSearch(); if ($('#map').contains(e.target)) skip = Date.now(); } }, true); // касание карты во время поиска только закрывает поиск

  // ---- ссылки: #at=41.90123,12.50123&n=Название – точка; #places=… – метки с другого устройства; #join=… – подключить устройство к общему списку
  function fromHash() {
    const h = new URLSearchParams(location.hash.slice(1)), packed = h.get('places'), join = h.get('join'), c = parseLL(h.get('at') || '');
    if (!packed && !c && !join) return;
    history.replaceState(history.state, '', location.pathname + location.search); // код из ссылки в адресной строке не оставляем
    if (join) {
      const code = readCode(join); if (!code) return say('Код общего списка в ссылке не читается: ссылка обрезана.', null, 6000);
      if (st && st.t === code.t && st.r === code.r && st.o.toLowerCase() === String(code.o).toLowerCase()) { say('Это устройство уже подключено к общему списку'); return openShared(); }
      return openShared(code);
    }
    if (packed) bring(packed, 'ссылки'); else openSpot({ ll: c, title: (h.get('n') || '').trim().slice(0, 80) || undefined, sub: h.get('n') ? 'Место из ссылки' : undefined }, { zoom: 16 });
  }
  addEventListener('hashchange', () => ready && fromHash());

  // ---- запуск
  $('#b-layers').onclick = () => current?.type === 'layers' ? shut() : openLayers();
  $('#b-mine').onclick = () => current?.type === 'list' ? shut() : openList();
  $('#mine-n').textContent = live().length;
  if (st) sync();
  const vv = window.visualViewport; if (vv) { const f = () => document.documentElement.style.setProperty('--vvh', vv.height + 'px'); vv.addEventListener('resize', f); f(); }
  (async () => {
    try {
      const [base, muni, zones] = await Promise.all([RomeMap.load(), RomeMap.municipi(), RomeMap.zones(), RomeMap.chipFont()]);
      zonesList = zones;
      for (const z of zones) { shapes[z.name] = RomeMap.shape(z, {}); zoneIndex.push({ name: z.name, key: plain(z.name) }); for (const s of z.small) { shapes[s.name] ||= RomeMap.shape(s, {}); if (s.name !== z.name) zoneIndex.push({ name: s.name, key: plain(s.name), zone: z.name }); } }
      const seen = new Set(); for (const s of RomeMap.stations()) { const k = s.kind + s.name; if (s.name && !seen.has(k)) { seen.add(k); stationIndex.push({ ...s, key: plain(s.name) }); } }
      const view = mem.get('rome-map-view', null), back = view && Array.isArray(view.c) && view.c.length === 2 && view.c.every(Number.isFinite) && Number.isFinite(view.z);
      map = new maplibregl.Map({ container: 'map', style: base.style, ...(back ? { center: view.c, zoom: view.z } : { bounds: ROME, fitBoundsOptions: { padding: 24 } }), attributionControl: false, minZoom: 4, maxZoom: 18.5,
        fadeDuration: 0, // без плавной смены: иначе остаются крупные булавки прежнего масштаба
        dragRotate: false, pitchWithRotate: false, touchPitch: false, locale: RomeMap.LOCALE });
      map.keyboard.disableRotation(); // карту крутят двумя пальцами, на компьютере – за компас; наклон – только слоем «Дома в объёме»
      RomeMap.map = map; // для проверки из консоли
      map.addControl(new maplibregl.AttributionControl({ customAttribution: 'Границы районов – immobiliare.it' }), 'bottom-right');
      geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 15000 }, trackUserLocation: true, showAccuracyCircle: true, fitBoundsOptions: { maxZoom: 16, duration: calm ? 0 : 900 } });
      let quiet = false; // точку «где я» показали сами, без нажатия: о неудаче тогда молчим
      const geoBtn = map.getContainer().querySelector('.maplibregl-ctrl-bottom-right'); // кнопка появится в этом углу
      geo.on('geolocate', e => { me = [e.coords.longitude, e.coords.latitude]; refreshAway(); geoBtn.querySelector('.geo-off')?.classList.remove('geo-off'); });
      geo.on('error', e => { if (!quiet) say(whyNot(e), null, 7000); });
      map.addControl(geo, 'bottom-right');
      { // Нет доступа к местоположению – библиотека гасит кнопку, и нажатие молчит. Оставляем её живой: нажал – узнал, в чём дело
        const b = geoBtn.querySelector('.maplibregl-ctrl-geolocate');
        const wake = () => { if (b.title && b.disabled) { b.disabled = false; b.classList.add('geo-off'); } };
        new MutationObserver(wake).observe(b, { attributes: true, attributeFilter: ['disabled', 'title'] });
        b.addEventListener('click', e => {
          quiet = false; if (!b.classList.contains('geo-off')) return;
          e.stopImmediatePropagation(); say('Определяю, где ты…'); // доступа не было: пробуем сами, вдруг его уже дали
          locate().then(() => { b.classList.remove('geo-off'); geo.trigger(); }, err => say(whyNot(err), null, 7000));
        }, true);
        // Разрешение уже дано – точка «где я» появляется сама. Карта при этом не едет: к себе – кнопкой
        const showMe = (n = 0) => {
          if (!geo._setup) return void (n < 20 && setTimeout(showMe, 150, n + 1));
          if (geo._watchState !== 'OFF' || b.disabled || b.classList.contains('geo-off')) return;
          quiet = true; if (!geo.trigger() || geo._watchState !== 'WAITING_ACTIVE') return;
          geo._watchState = 'BACKGROUND'; b.classList.remove('maplibregl-ctrl-geolocate-waiting', 'maplibregl-ctrl-geolocate-active'); b.classList.add('maplibregl-ctrl-geolocate-background');
        };
        navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') showMe(); }).catch(() => {});
      }
      // Компас: на компьютере карту крутят, потянув за него, нажатие возвращает север наверх. На телефоне он виден, только пока карта повёрнута
      const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
      map.addControl(new maplibregl.NavigationControl({ showZoom: fine, showCompass: true, visualizePitch: false }), 'bottom-right');
      if (!fine) { const box = map.getContainer().querySelector('.maplibregl-ctrl-compass').parentElement, turn = () => { box.hidden = Math.abs(map.getBearing()) < 0.5; }; map.on('rotate', turn); turn(); }
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left');
      const credit = document.querySelector('.maplibregl-ctrl-attrib'); if (credit?.classList.contains('maplibregl-compact')) { credit.removeAttribute('open'); credit.classList.remove('maplibregl-compact-show'); } // на телефоне – свёрнуто под значок, иначе закрывает кнопки
      map.on('error', e => console.warn(e.error?.message || e));
      map.once('style.load', () => { try {
        base.addIcons(map);
        RomeMap.addMunicipi(map, muni); RomeMap.addRoads(map, muni); RomeMap.addTransit(map);
        RomeMap.addHint(map, zones); chips = RomeMap.addChips(map, zones); RomeMap.addMunicipiNames(map, muni);
        addPlaceLayers(); A.attach(map, 'marks');
        ready = true; msg.hidden = true; applyLayers(); drawPlaces(); fromHash();
        map.on('click', e => tap(e, false));
        map.on('contextmenu', e => { e.preventDefault(); tap(e, true); skip = Date.now(); });
        longPress(map.getCanvasContainer());
        map.on('moveend', () => { const c = map.getCenter(); mem.set('rome-map-view', { c: [+c.lng.toFixed(5), +c.lat.toFixed(5)], z: +map.getZoom().toFixed(2) }); });
        if (!mem.get('rome-map-hello', 0)) { mem.set('rome-map-hello', 1); setTimeout(() => !anyOpen() && say('Нажми на карту или найди адрес – место можно сохранить в «Мои места»', null, 7000), 1500); }
      } catch (e) { console.error(e); fail('Карта не собралась. Обнови страницу.'); } });
    } catch (e) { console.error(e); fail('Карта не загрузилась: нет связи с сервером карт. Обнови страницу, когда появится интернет.'); }
  })();

  // Страница открывается и без сети: служебный сценарий хранит её файлы и просмотренные участки карты
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
})();
