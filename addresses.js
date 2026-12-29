/* Адреса Рима: поиск улицы и дома, ближайший адрес к точке, район точки, номера домов при сильном увеличении.
   Данные – data/addresses.json.gz (ANNCSU, государственный архив номеров домов, CC BY 4.0; как собирается – rome-listings/kirpich/work/make_addresses.py).
   Файл лежит на этой же странице: то, что введено в поиск, никуда не уходит. Читается один раз, когда открыли поиск, выбрали точку или приблизили карту до домов.
   Логика поиска – из карты квартир (rome-listings/kirpich/address.js, 28.12.2026). */
RomeMap.addresses = (() => {
  const { FC, point, plain } = RomeMap, NEAR = 17, INK = '#1f2120';
  let map = null;

  // ---- данные: улицы и дома одним массивом
  let base = null, loading = null;
  // Сервер может отдать файл как есть или уже распакованным – смотрим на первые байты
  async function read(r) {
    if (!r.ok) throw new Error(r.status);
    const bytes = new Uint8Array(await r.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
    return JSON.parse(packed ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(bytes));
  }
  const load = () => loading ||= fetch('data/addresses.json.gz').then(read).then(unpack).catch(e => { loading = null; throw e; });
  const split = s => s.toLowerCase().replace(/['’`]/g, ' ').split(/[^0-9a-zа-яё\u00e0-\u00ff]+/).filter(Boolean);
  const TYPES = new Set(['via', 'viale', 'vicolo', 'piazza', 'piazzale', 'piazzetta', 'largo', 'circonvallazione', 'corso', 'lungotevere', 'salita', 'borgo', 'di', 'da', 'de', 'dei', 'del', 'della', 'delle', 'degli', 'dello', 'dell', 'd', 'a', 'al', 'alla', 'la', 'il', 'e', 'in'].map(plain));
  function unpack({ streets }) {
    const total = streets.reduce((a, s) => a + s[1].split(',').length, 0), x = new Float64Array(total), y = new Float64Array(total), street = new Uint16Array(total), n = new Array(total); let k = 0;
    const list = streets.map(([name, homes, at], i) => {
      const from = k, d = at.split(','); let px = 0, py = 0;
      homes.split(',').forEach((h, j) => { px += +d[2 * j]; py += +d[2 * j + 1]; x[k] = 12.2 + px / 1e5; y[k] = 41.6 + py / 1e5; street[k] = i; n[k++] = h; });
      const words = split(name).map(plain); return { name, words, key: words.join(''), core: words.filter(w => !TYPES.has(w)).length, from, to: k };
    });
    return base = { list, x, y, n, street };
  }

  // ---- разбор введённого: «Via dei Castani 100», «castani 100/A», «виа казилина 900», адрес из объявления с индексом и «Roma»
  const SHORT = { v: 'via', vle: 'viale', pza: 'piazza', pzza: 'piazza', ple: 'piazzale', lgo: 'largo', cso: 'corso', vco: 'vicolo', snc: '' };
  function parse(text) {
    const s = text.trim().replace(/[,\s]+00\d{3}\b.*$/, '').replace(/,\s*roma\b.*$/i, '').replace(/(\d\s*\/?\s*[a-z]?)[,\s]+roma\b.*$/i, '$1').replace(/\b(v|p|l|c)\.\s?(le|za|zza|go|so|co)\b\.?/gi, '$1$2');
    const m = s.match(/^(.*?\D)[\s,]*\b(\d{1,5})\s*[/-]?\s*([a-z]|bis|ter)?$/i);
    const words = t => split(t).map(w => w in SHORT ? SHORT[w] : w).filter(Boolean).map(plain).filter(Boolean);
    return [...(m ? [{ words: words(m[1]), n: m[2], letter: (m[3] || '').toLowerCase() }] : []), { words: words(s), n: '', letter: '' }].filter(q => q.words.length);
  }
  const close = (a, b) => { // одна ошибка в слове: лишняя, пропущенная или другая буква
    if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  };
  function home(s, q) { // дом с этим номером; нет – ближайший по той же стороне улицы
    if (!q.n) return null; let near = -1, gap = 1e9; const want = +q.n;
    for (let i = s.from; i < s.to; i++) {
      if (base.n[i].toLowerCase() === q.n + q.letter) return { i, exact: true };
      const v = parseInt(base.n[i]), d = Math.abs(v - want) + ((v - want) % 2 ? 0.5 : 0); if (d < gap) { gap = d; near = i; }
    }
    return near < 0 ? null : { i: near, exact: gap === 0 && !q.letter };
  }
  function match(text) {
    const best = new Map();
    for (const q of parse(text)) {
      const whole = q.words.join(''), main = q.words.filter(w => !TYPES.has(w)), use = main.length ? main : q.words;
      const pass = loose => base.list.forEach(s => {
        let rank = s.key === whole ? 0 : s.key.startsWith(whole) ? 1 : use.every(t => s.words.some(w => w === t)) ? 2 : use.every(t => s.words.some(w => w.startsWith(t))) ? 3 : 9;
        if (rank === 9 && loose && use.every(t => s.words.some(w => w.startsWith(t) || (t.length > 3 && (close(t, w) || (w.length > t.length && close(t, w.slice(0, t.length)))))))) rank = 4;
        if (rank === 9) return;
        const h = home(s, q), typed = q.words.filter(w => s.words.includes(w)).length;
        const score = rank * 1e3 + (q.n && !h?.exact ? 700 : 0) + (s.core - use.length) * 60 - typed * 20 - Math.min(19, (s.to - s.from) / 60);
        if (!best.has(s) || best.get(s).score > score) best.set(s, { s, h, q, score, rank });
      });
      pass(false); if (!best.size) pass(true);
    }
    // Введён номер и улица узнана – улицы, у которых лишь похожее начало и нет такого номера, не показываем
    const all = [...best.values()], sure = all.some(f => f.h && f.rank < 3);
    return all.filter(f => !sure || f.rank < 3 || f.h?.exact).sort((a, b) => a.score - b.score || (a.s.name < b.s.name ? -1 : 1)).slice(0, 7);
  }
  // Найденное для списка: дом – точка; улица без номера – все её дома (homes) и точка у дома, ближайшего к середине
  function search(text) {
    if (!base) return [];
    return match(text).map(({ s, h, q }) => {
      const { x, y, n } = base;
      if (h) return { name: s.name + ' ' + n[h.i], ll: [x[h.i], y[h.i]], note: h.exact ? '' : `номера ${q.n + q.letter.toUpperCase()} нет, это ближайший` };
      const homes = []; for (let k = s.from; k < s.to; k++) homes.push([x[k], y[k]]);
      const mid = homes.reduce((a, p) => [a[0] + p[0] / homes.length, a[1] + p[1] / homes.length], [0, 0]);
      return { name: s.name, ll: homes.reduce((a, p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) < Math.hypot(a[0] - mid[0], a[1] - mid[1]) ? p : a), homes, note: 'улица целиком' };
    });
  }

  // ---- ближайший дом к точке, не дальше max метров
  function nearest(lng, lat, max = 40) {
    if (!base) return null;
    const { x, y, n, street, list } = base, kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540; let best = -1, d2 = max * max;
    for (let i = 0; i < n.length; i++) {
      const dx = (x[i] - lng) * kx; if (dx > max || dx < -max) continue;
      const dy = (y[i] - lat) * ky, d = dx * dx + dy * dy; if (d < d2) { d2 = d; best = i; }
    }
    return best < 0 ? null : { name: list[street[best]].name + ' ' + n[best], ll: [x[best], y[best]], meters: Math.sqrt(d2) };
  }

  // ---- в каком районе точка
  let areas = null;
  RomeMap.zones().then(z => areas = z.flatMap(z => z.small.map(s => ({ name: s.name, rings: RomeMap.shape(s, {}).geometry.coordinates.map(p => p[0]) })))).catch(console.error);
  const where = (x, y) => areas?.find(a => a.rings.some(R => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > y) !== (R[j][1] > y) && x < (R[j][0] - R[i][0]) * (y - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; }))?.name || '';

  // ---- номера домов: только когда видно сами дома
  let last = '';
  function numbers() {
    if (map.getZoom() < NEAR - 0.3) return; // чуть раньше порога, чтобы номера были готовы
    if (!base) return void load().then(numbers, console.error);
    const b = map.getBounds(), w = (b.getEast() - b.getWest()) / 2, t = (b.getNorth() - b.getSouth()) / 2, [x0, x1, y0, y1] = [b.getWest() - w, b.getEast() + w, b.getSouth() - t, b.getNorth() + t], key = [x0, y0].map(v => v.toFixed(5)) + map.getZoom().toFixed(2);
    if (key === last) return; last = key; const out = [], { x, y, n } = base;
    for (let i = 0; i < n.length; i++) if (x[i] > x0 && x[i] < x1 && y[i] > y0 && y[i] < y1) out.push(point([x[i], y[i]], { n: n[i], sort: /\D/.test(n[i]) ? 1 : 0 }));
    map.getSource('homes').setData(FC(out));
  }
  // Дома найденной улицы точками; null – убрать
  const street = homes => map?.getSource('address-street')?.setData(FC((homes || []).map(p => point(p, {}))));

  // Звать после своих слоёв; before – слой, под который класть точки улицы
  function attach(m, before) {
    map = m;
    map.addSource('homes', { type: 'geojson', data: FC([]), attribution: 'Номера домов – <a href="https://www.anncsu.gov.it" target="_blank" rel="noopener">ANNCSU</a>' });
    // Под названиями улиц: тесно – остаётся улица, а из номеров – те, что без буквы
    map.addLayer({ id: 'homes', type: 'symbol', source: 'homes', minzoom: NEAR, layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], NEAR, 10.5, 18.5, 13], 'text-padding': 3, 'symbol-sort-key': ['get', 'sort'] },
      paint: { 'text-color': '#6d6a64', 'text-halo-color': 'rgba(246,244,240,.95)', 'text-halo-width': 1.4 } }, ['highway-name-path', 'highway-name-minor'].find(l => map.getLayer(l)));
    map.addSource('address-street', { type: 'geojson', data: FC([]) });
    map.addLayer({ id: 'address-street', type: 'circle', source: 'address-street', paint: { 'circle-color': INK, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.4, 17, 3.2], 'circle-opacity': 0.75 } }, before);
    map.on('moveend', numbers); numbers();
  }

  return { load, ready: () => !!base, search, nearest, where, street, attach };
})();
