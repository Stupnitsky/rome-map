/* Живой транспорт: когда что придёт на остановку, маршрут на карте и машины, которые сейчас на линии.
   Расписание и маршруты – ветка schedule этого репозитория, каждую ночь собирает GitHub (tools/make_schedule.py).
   Живое время – посредник на Cloudflare (worker/live.js): сам город чужим страницам свои данные не отдаёт.
   Не ответил посредник – остаётся расписание, не открылось расписание – остаётся живое время. */
(() => {
  const { FC, point } = RomeMap, EVERY = 20000, AHEAD = 90 * 60, PARTS = 128;
  const own = key => { try { return location.hostname === 'localhost' && localStorage.getItem(key); } catch { return null; } }; // другой адрес – только для проверки на своём компьютере
  const PLAN = own('rome-map-schedule-api') || 'https://raw.githubusercontent.com/Stupnitsky/rome-map/schedule/', LIVE = own('rome-map-live-api') || 'https://rome-live.gstupnitsky.workers.dev/';
  const COLOR = { bus: '#8a5a1c', tram: '#d6336c', metro: '#1f2120' }, NAME = { bus: 'Автобус', tram: 'Трамвай', metro: 'Метро' };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; };
  const get = async (url, wait = 9000) => { const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait); try { const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw Object.assign(new Error(url + ' ' + r.status), { code: r.status }); return await r.json(); } finally { clearTimeout(t); } };
  // Файлы расписания держим до конца дня: за ночь они меняются
  const kept = new Map(), plan = name => { const key = today() + name; if (!kept.has(key)) { const p = get(PLAN + name, 20000); kept.set(key, p); p.catch(() => kept.delete(key)); } return kept.get(key); };

  // ---- время Рима
  const parts = t => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(t).map(p => [p.type, p.value]));
  const dateOf = t => { const p = parts(t); return p.year + p.month + p.day; }, today = () => dateOf(Date.now());
  const startOf = d => { // начало суток расписания: полдень по Риму минус 12 часов
    const y = +d.slice(0, 4), m = +d.slice(4, 6) - 1, day = +d.slice(6), noon = Date.UTC(y, m, day, 12), p = parts(noon); return (noon - (+p.hour - 12) * 36e5) / 1000 - 43200;
  };
  const before = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6) - 1)).toISOString().slice(0, 10).replaceAll('-', '');
  const clock = t => { const p = parts(t * 1000); return p.hour + ':' + p.minute; };
  const partOf = stop => { let n = 0; for (const c of stop) n = (n * 31 + c.charCodeAt(0)) % 100003; return n % PARTS; }; // то же в tools/make_schedule.py

  // ---- остановки и маршруты
  const meters = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111320;
  const stops = () => plan('stops.json'), lines = () => plan('lines.json');
  async function idsOf(s) { // номера остановок расписания для точки на карте
    if (s.id) return [s.id]; if (s.kind === 'bus') { const list = await stops(), near = list.map(r => [meters(s.ll, r), r]).filter(r => r[0] < 30).sort((a, b) => a[0] - b[0]); return near.slice(0, 1).map(r => r[1][4]); }
    if (s.kind !== 'tram' && s.kind !== 'metro') return [];
    const rails = (await plan('rails.json')).filter(r => r[2] === s.kind && meters(s.ll, r) < (s.kind === 'metro' ? 260 : 70)).map(r => r[3]);
    return [...new Set(s.kind === 'metro' ? rails : [...rails, ...(await stops()).filter(r => meters(s.ll, r) < 45).map(r => r[4])])].slice(0, 12); // часть трамваев ходит автобусами, их остановки рядом
  }
  async function arrivals(ids, rail) {
    const now = Date.now() / 1000, day = today(), days = [day]; if (now - startOf(day) < 6 * 3600) days.push(before(day)); // рейсы после полуночи записаны вчерашним днём
    const files = Promise.all(days.flatMap(d => [...new Set(ids.map(partOf))].map(n => plan(`day/${d}/${n}.json`).then(f => ({ d, f })))));
    const [p, l, names] = await Promise.allSettled([files, get(LIVE + 'stop?ids=' + ids.join(',')), lines()]);
    const fresh = l.status === 'fulfilled' && now - l.value.stamp < 300 ? l.value : null; // старше пяти минут – уже не живые
    if (p.status === 'rejected' && !fresh) throw p.reason;
    const line = new Map(names.status === 'fulfilled' ? names.value.map(r => [r[0], r]) : []), head = new Map(), out = [], seen = new Set(), moving = new Set(fresh?.live), silent = new Set(fresh?.plan);
    const planned = []; for (const { d, f } of p.value || []) { const zero = startOf(d); for (const id of ids) for (const [at, route, h, trip] of f.stops[id] || []) { head.set(trip, f.heads[h]); planned.push({ route, trip, at: zero + at, live: false }); } }
    for (const [trip, route, at] of fresh?.rows || []) if (at >= now - 20 && at <= now + AHEAD && !seen.has(trip)) { seen.add(trip); out.push({ route, trip, at, live: true }); }
    for (const a of planned) if (a.at >= now - 20 && a.at <= now + AHEAD && !seen.has(a.trip) && (!moving.has(a.trip) || silent.has(a.trip))) { seen.add(a.trip); out.push(a); } // едет, но этой остановки впереди нет – уже проехал
    const rows = out.map(a => { const r = line.get(a.route); return { ...a, to: head.get(a.trip) || r?.[3].join(' – ') || '', name: r?.[1] || a.route, kind: r?.[2] || 'bus' }; }).filter(a => !rail || a.kind === 'metro').sort((a, b) => a.at - b.at);
    return { now, rows, live: !!fresh, plan: p.status === 'fulfilled' };
  }

  const badge = (name, kind) => { const b = el('b', 'tr-line', name); b.style.background = COLOR[kind] || COLOR.bus; return b; };
  // ---- табло: open() – карточка ещё открыта; pick(id) – нажали на строку маршрута; changed() – высота поменялась
  function board(s, { open, pick }) {
    const box = el('div', 'tr-board'); if (s.kind === 'train' || s.kind === 'surface') { box.append(el('p', 'tr-note', 'Времени этих поездов в открытых данных города нет.')); return box; }
    box.append(el('p', 'tr-note', 'Смотрю, что едет…')); let ids = null, timer = 0, busy = false;
    async function tick() {
      clearTimeout(timer); if (!open()) return document.removeEventListener('visibilitychange', wake); if (busy) return;
      if (!document.hidden) { busy = true; try { ids ||= await idsOf(s); const d = ids.length ? await arrivals(ids, s.kind === 'metro') : { rows: [], live: true, now: 0, plan: true }; if (open()) draw(d); } catch (e) { console.error(e); ids = ids?.length ? ids : null; if (open()) box.replaceChildren(el('p', 'tr-note', 'Время не загрузилось. Проверь интернет, сейчас попробую ещё раз.')); } busy = false; }
      timer = setTimeout(tick, EVERY);
    }
    const wake = () => { if (!document.hidden) tick(); }; document.addEventListener('visibilitychange', wake); // вернулись на страницу – сразу свежее время
    function draw({ rows, now, live }) {
      const groups = new Map(); for (const r of rows) { const k = r.route + '|' + r.to; groups.has(k) ? groups.get(k).push(r) : groups.set(k, [r]); }
      const list = [...groups.values()].map(g => {
        const r = g[0], m = Math.floor((r.at - now) / 60), b = el('button', 'tr-row'), t = el('span', 'tr-at' + (r.live ? ' live' : ''), !r.live ? clock(r.at) : m < 1 ? 'сейчас' : m + ' мин');
        if (g.length > 1) t.append(el('small', '', 'потом ' + g.slice(1, 3).map(x => clock(x.at)).join(', ')));
        b.append(badge(r.name, r.kind), el('span', 'tr-to', r.to), t); b.setAttribute('aria-label', `${NAME[r.kind]} ${r.name}, ${r.to}: ${t.firstChild.textContent}. Показать маршрут`); b.onclick = () => pick(r.route); return b;
      });
      const note = !list.length ? s.kind === 'metro' ? 'Времени поездов метро на сегодня в данных города нет.' : 'В ближайшие полтора часа здесь ничего не идёт.' : live ? 'Зелёная точка – едет, виден по GPS. Без точки – по расписанию.' : 'Живого времени сейчас нет, показываю расписание.';
      box.replaceChildren(...list, el('p', 'tr-note', note));
    }
    tick(); return box;
  }

  // ---- маршрут на карте
  let shown = 0;
  function clear(map) { shown++; for (const k of ['route', 'route-stops', 'route-cars']) map.getSource(k)?.setData(FC([])); }
  async function route(map, id, { count }) { // рисует линию и следит за машинами, пока не убрали; возвращает { name, kind, ends, bounds }
    clear(map); const me = shown, d = await plan('line/' + encodeURIComponent(id) + '.json'); if (me !== shown) return null;
    const color = COLOR[d.kind] || COLOR.bus, all = new Map(); d.ways.forEach(w => w.stops.forEach(([x, y, name, stop]) => all.set(stop, point([x, y], { kind: d.kind, name, refs: d.name, id: stop, color }))));
    map.getSource('route').setData(FC(d.ways.map(w => ({ type: 'Feature', properties: { color }, geometry: { type: 'LineString', coordinates: w.line } })))); map.getSource('route-stops').setData(FC([...all.values()]));
    const ends = [...new Set(d.ways.map(w => w.to))];
    (async function follow() {
      if (me !== shown) return;
      if (!document.hidden) try {
        const c = await get(LIVE + 'cars?route=' + encodeURIComponent(id)); if (me !== shown) return; const now = Date.now() / 1000, cars = c.cars.filter(v => now - v[2] < 300), old = now - c.stamp > 300;
        map.getSource('route-cars').setData(FC(cars.map(([x, y, at]) => point([x, y], { line: d.name, kind: d.kind, at })))); count(old ? null : cars.length);
      } catch (e) { console.error(e); if (me === shown) count(null); }
      if (me === shown) setTimeout(follow, EVERY);
    })();
    return { name: d.name, kind: d.kind, ends, bounds: d.ways.reduce((b, w) => w.line.reduce((b, p) => b.extend(p), b), new maplibregl.LngLatBounds()) };
  }
  const carAt = (map, at) => { const [hit] = map.queryRenderedFeatures([[at.x - 12, at.y - 12], [at.x + 12, at.y + 12]], { layers: ['route-cars'] }); return hit ? `${NAME[hit.properties.kind]} ${hit.properties.line}: был здесь в ${clock(hit.properties.at)}` : null; };
  function addLayers(map) { // зовёт addTransit: линия – под остановками; машины поднимает raise
    for (const k of ['route', 'route-stops', 'route-cars']) map.addSource(k, { type: 'geojson', data: FC([]), ...(k === 'route' ? { attribution: 'Автобусы – <a href="https://romamobilita.it/" target="_blank" rel="noopener">Roma Mobilità</a>' } : {}) });
    const layout = { 'line-cap': 'round', 'line-join': 'round' }, w = x => ['interpolate', ['linear'], ['zoom'], 10, 3 + x, 15, 5.5 + x];
    map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout, paint: { 'line-color': '#fff', 'line-width': w(3) } }, 'bus-dot');
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout, paint: { 'line-color': ['get', 'color'], 'line-width': w(0) } }, 'bus-dot');
    map.addLayer({ id: 'route-stops', type: 'circle', source: 'route-stops', minzoom: 11.5, paint: { 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 1.8, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.5, 1.8, 15, 5.5] } });
    map.addLayer({ id: 'route-cars', type: 'circle', source: 'route-cars', paint: { 'circle-color': '#1a7f4b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 7, 15, 13] } });
    map.addLayer({ id: 'route-cars-name', type: 'symbol', source: 'route-cars', minzoom: 12.5, layout: { 'text-field': ['get', 'line'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 8.5, 15, 11], 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  }
  const raise = map => { for (const l of ['route-cars', 'route-cars-name']) map.moveLayer(l, map.getLayer('marks') ? 'marks' : undefined); }; // поверх названий районов, под своими метками
  RomeMap.live = { stops, lines, board, route, clear, carAt, addLayers, raise, badge, meters };
})();
