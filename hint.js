/* Карточка района: мини-карта Рима, где он закрашен, и факты словами (data/hints.json; как считается – rome-listings/kirpich/work/make_hints.py).
   Из карты квартир (rome-listings/kirpich/hint.js, 28.12.2026), без всплывающей подсказки под мышь: здесь факты пишутся в карточку снизу.
   RomeMap.hint.facts(название) -> { map, rows } или null, если про район ничего нет. */
RomeMap.hint = (() => {
  const LINE = RomeMap.LINE_COLOR;
  const NAME = { RV: 'Roma – Viterbo' }, num = x => String(x).replace('.', ','), money = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0€/\u2060м²'; // не рвётся на две строки
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  let data = null, city = null, loading = null;
  const load = () => loading ||= fetch('data/hints.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => data = d).catch(e => { loading = null; throw e; });
  const of = name => data && (data.small[name] || data.zones[name]);

  // ---- мини-карта: километры от угла, чтобы не искажалась
  const X = p => ((p[0] - 12.2) * 82.8).toFixed(2), Y = p => ((42.2 - p[1]) * 111.2).toFixed(2);
  const path = (lines, end = '') => lines.map(l => 'M' + l.map(p => X(p) + ' ' + Y(p)).join('L') + end).join('');
  async function town() {
    const [zones, muni] = await Promise.all([RomeMap.zones(), RomeMap.municipi()]);
    const rings = z => RomeMap.shape(z, {}).geometry.coordinates.map(p => p[0]), shapes = {}, gra = RomeMap.lines(muni.gra).geometry.coordinates;
    zones.forEach(z => { shapes[z.name] = path(rings(z), 'Z'); z.small.forEach(s => shapes[s.name] = path(rings(s), 'Z')); });
    const box = (pts, m) => { const x = pts.map(p => +X(p)), y = pts.map(p => +Y(p)), a = Math.min(...x) - m, b = Math.min(...y) - m; return [a, b, Math.max(...x) + m - a, Math.max(...y) + m - b]; };
    const metro = (window.LINES?.features || []).filter(f => LINE[f.properties.ref]).map(f => `<path d="${path([f.geometry.coordinates])}" stroke="${LINE[f.properties.ref]}"/>`).join('');
    city = { shapes, all: path(zones.flatMap(rings), 'Z'), gra: path(gra), metro, near: box(gra.flat(), 1), far: box(zones.flatMap(rings).flat(), 1) };
  }
  function mini(name, inside) {
    const [x, y, w, h] = inside ? city.near : city.far, u = w / 280; // u – сколько километров в пикселе
    return `<svg viewBox="${x} ${y} ${w} ${h}" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${city.all}" fill="#E5E5E1" stroke="#fff" stroke-width="${u}"/>` +
      `<g stroke-width="${2 * u}" opacity=".75">${city.metro}</g><path d="${city.gra}" stroke="#8d908c" stroke-width="${1.6 * u}"/>` +
      `<path d="${city.shapes[name]}" fill="#EFB01F" fill-opacity=".9" stroke="#1F2120" stroke-width="${1.4 * u}"/>` +
      `<circle cx="${X([12.4823])}" cy="${Y([0, 41.8958])}" r="${3.5 * u}" fill="#1F2120" stroke="#fff" stroke-width="${1.2 * u}"/></svg>`;
  }

  // ---- факты строками
  const row = (label, ...what) => { const p = el('p'); p.append(el('span', 'hint-k', label)); const v = el('span'); v.append(...what); p.append(v); return p; };
  const same = (a, b) => a[0] === b[0] && a[0] !== 'metro' && a[2].join() === b[2].join(); // разные поезда на одних станциях – одной строкой
  async function facts(name) {
    await load(); if (!city) await town();
    const f = of(name); if (!f) return null;
    const out = [], map = el('div', 'hint-map'); map.innerHTML = mini(name, f.in);
    map.append(el('p', 'hint-key', f.in ? 'Точка – центр, кольцо – GRA' : 'Весь Рим: точка – центр, кольцо – GRA'));
    out.push(row('Где', `${f.side[0].toUpperCase() + f.side.slice(1)}, ${num(f.km)} км от центра, ${f.in ? 'внутри кольца GRA' : 'за кольцом GRA'}`));
    const lines = f.stops.filter(s => s[0] !== 'tram').reduce((l, s) => { const t = l.find(x => same(x[0], s)); t ? t.push(s) : l.push([s]); return l; }, []);
    const go = lines.map(group => { const [k, , names] = group[0], s = el('span', 'hint-go'); for (const [, r] of group) { const b = el('b', '', NAME[r] || r); b.style.background = LINE[r] || (k === 'surface' ? '#6a55b8' : '#46525c'); s.append(b, ' '); } s.append((names.length > 4 ? names.slice(0, 4).join(', ') + ' и ещё ' + (names.length - 4) : names.join(', '))); return s; });
    const trams = f.stops.filter(s => s[0] === 'tram').map(s => s[1]); if (trams.length) go.push(el('span', 'hint-go', (trams.length > 1 ? 'трамваи ' : 'трамвай ') + trams.join(', ')));
    if (f.metro) { const s = el('span', 'hint-go'), b = el('b', '', f.metro[0]); b.style.background = LINE[f.metro[0]]; s.append(go.length ? 'до метро ' : 'станций внутри нет, до метро ', b, ` ${f.metro[1]} ${num(f.metro[2])} км`); go.push(s); }
    if (go.length) out.push(row('Доехать', ...go));
    if (f.price) out.push(row('Цена', `${money(f.price)} – ${f.cheaper >= 50 ? 'дешевле ' + f.cheaper : 'дороже ' + (100 - f.cheaper)} % районов Рима`));
    if (f.idx) out.push(row('Неблаго\u00adполучие', `${num(f.idx)} – ${f.idx > 101 ? 'хуже среднего' : f.idx > 100.4 ? 'чуть хуже среднего' : f.idx < 99 ? 'лучше среднего' : f.idx < 99.6 ? 'чуть лучше среднего' : 'как в среднем'} (ISTAT, Рим = 100)`));
    out.push(row('Municipio', f.muni.join(', ')));
    if (f.zone) out.push(row('Входит в', f.zone));
    if (f.near?.length) out.push(row('Рядом', f.near.join(', ')));
    const rows = el('div', 'facts'); rows.append(...out);
    const short = [`${num(f.km)} км от центра`, f.price ? money(f.price) : ''].filter(Boolean).join(' · '); // строка для свёрнутой карточки
    return { map, rows, zone: f.zone || '', short };
  }
  return { facts };
})();
