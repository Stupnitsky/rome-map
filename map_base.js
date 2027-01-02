/* Основа карты Рима: подложка в светлых тонах, значки, транспорт, границы районов и муниципиев.
   Взято из карты квартир (rome-listings/kirpich/map_base.js, 28.12.2026) и приспособлено под отдельную страницу.
   Подложка – OpenFreeMap (OpenStreetMap), линии и станции – data/transit.js, автобусы – data/bus_stops.json (OpenStreetMap, 25.12.2026),
   границы районов – data/zones_geo.json (immobiliare.it, 25.12.2026). */
window.RomeMap = (() => {
  const LINE_COLOR = { A: '#f68b1f', B: '#1f6fc4', C: '#008751' };
  const ENDS = ['Battistini', 'Anagnina', 'Rebibbia', 'Laurentina', 'Jonio', 'Monte Compatri - Pantano'];
  const FC = features => ({ type: 'FeatureCollection', features });
  const point = (at, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at } });

  // ---- стиль: positron, перекрашенный под immobiliare
  function restyle(style) {
    const by = id => style.layers.find(l => l.id === id);
    const paint = (id, p) => { const l = by(id); if (l) l.paint = { ...l.paint, ...p }; };
    paint('background', { 'background-color': '#f6f4f0' });
    paint('park', { 'fill-color': '#e8f2da' });
    paint('landcover_wood', { 'fill-color': '#e8f2da' });
    paint('water', { 'fill-color': '#c3dcf0' });
    paint('waterway', { 'line-color': '#c3dcf0' });
    style.layers = style.layers.filter(l => !['landuse_residential', 'highway_major_casing', 'highway_motorway_casing', 'highway_motorway_bridge_casing', 'tunnel_motorway_casing', 'highway_path', 'boundary_3'].includes(l.id));
    paint('highway_minor', { 'line-color': '#ffffff', 'line-opacity': 1, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 1, 14, 3, 16, 9, 20, 34] });
    paint('highway_major_inner', { 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, 2, 14, 6.5, 16, 14, 20, 44] });
    paint('highway_major_subtle', { 'line-color': '#ffffff' });
    paint('highway_motorway_inner', { 'line-color': '#ffffff' });
    paint('highway_motorway_bridge_inner', { 'line-color': '#ffffff' });
    paint('highway_motorway_subtle', { 'line-color': '#ffffff' });
    paint('tunnel_motorway_inner', { 'line-color': '#fbfaf8' });
    const build = by('building');
    if (build) { build.minzoom = 15; build.paint = { 'fill-color': '#eeebe5' }; }
    for (const id of ['highway-name-minor', 'highway-name-major', 'highway-name-path']) paint(id, { 'text-color': '#5f6068', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 });
    const minor = by('highway-name-minor'); if (minor) minor.minzoom = 13.6;
    style.transition = { duration: 0, delay: 0 }; // иначе новые линии на миг вспыхивают чёрным и только потом светлеют
    for (const l of style.layers) {
      if (l.id === 'label_city_capital') l.filter = ['all', l.filter, ['==', ['get', 'name'], 'Roma']]; // рядом вторая столица – Ватикан
      if (l.id.startsWith('label_country')) l.filter = ['all', l.filter, ['!', ['in', 'Vatican', ['coalesce', ['get', 'name'], '']]]]; // на мелком масштабе подпись страны ложилась поверх Рима
      if (/^label_/.test(l.id)) { l.paint = { ...l.paint, 'text-color': '#6f6a5c' }; l.layout = { ...l.layout, 'text-field': ['get', 'name'] }; }
      if (/shield/.test(l.id)) l.maxzoom = 13;
    }
    const area = (id, source, classes, color) => ({ id, type: 'fill', source: 'openmaptiles', 'source-layer': source, filter: ['match', ['get', 'class'], classes, true, false], paint: { 'fill-color': color } });
    style.layers.splice(style.layers.findIndex(l => l.id === 'park') + 1, 0,
      area('green', 'landcover', ['grass'], '#e8f2da'),
      area('green-use', 'landuse', ['cemetery', 'pitch', 'playground'], '#e8f2da'),
      area('school', 'landuse', ['school', 'kindergarten', 'university', 'college'], '#f0eada'),
      area('hospital', 'landuse', ['hospital'], '#f6e7e3'));
    style.layers.push({ id: 'solid', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'fill-extrusion-color': '#e7e2d8', 'fill-extrusion-opacity': 0.85, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } });
    style.layers.push({ id: 'places', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 14, filter: ['match', ['get', 'class'], ['school', 'hospital', 'park'], true, false],
      layout: { 'text-field': ['coalesce', ['get', 'name'], ''], 'text-font': ['Noto Sans Italic'], 'text-size': 11.5, 'text-max-width': 9, 'text-padding': 12 },
      paint: { 'text-color': '#7a766b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 } });
    return style;
  }

  // ---- значки
  const svg = (w, h, body) => new Promise((ok, no) => {
    const i = new Image(w * 2, h * 2); i.onload = () => ok(i); i.onerror = no;
    i.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
  });
  const pin = (fill, dot, rim = '#fff') => [32, 40, `<path d="M16 39C13 34 1.500 24.500 1.500 15.500a14.500 14.500 0 0 1 29 0C30.500 24.500 19 34 16 39z" fill="${fill}" stroke="${rim}" stroke-width="1.500"/><circle cx="16" cy="15.500" r="5" fill="${dot}"/>`];
  const letters = s => [s.length * 17 + 1, 18, [...s].map((c, i) => `<rect x="${i * 17 + .5}" y=".5" width="17" height="17" rx="3" fill="${LINE_COLOR[c]}" stroke="#fff"/><text x="${i * 17 + 9}" y="13.800" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="13" fill="#fff">${c}</text>`).join('')];
  const rail = c => [18, 18, `<rect x=".5" y=".5" width="17" height="17" rx="3" fill="${c}" stroke="#fff"/><path d="M6.500 3.500h5A1.500 1.500 0 0 1 13 5v6a1.500 1.500 0 0 1-1.500 1.500l1.300 2h-1.500l-1.300-2H8l-1.300 2H5.200l1.300-2A1.500 1.500 0 0 1 5 11V5a1.500 1.500 0 0 1 1.500-1.500z" fill="#fff"/><path d="M6.300 5.300h5.400v3H6.300z" fill="${c}"/><circle cx="7.200" cy="10.500" r=".8" fill="${c}"/><circle cx="10.800" cy="10.500" r=".8" fill="${c}"/>`];
  const bus = c => [18, 18, `<rect x=".5" y=".5" width="17" height="17" rx="3" fill="${c}" stroke="#fff"/><path d="M5.500 3.800h7a1.300 1.300 0 0 1 1.300 1.300v7.400h-1.100v1.200h-1.700v-1.200H7v1.200H5.300v-1.200H4.200V5.100a1.300 1.300 0 0 1 1.300-1.300z" fill="#fff"/><path d="M5.500 5.500h7v3.400h-7z" fill="${c}"/><circle cx="6.300" cy="10.700" r=".8" fill="${c}"/><circle cx="11.700" cy="10.700" r=".8" fill="${c}"/>`];
  // Цвета меток: заливка, точка, кайма. Первый – цвета римского щита, он же цвет по умолчанию
  const PLACE = { red: ['#980a2b', '#fbb900', '#ffd500'], blue: ['#0075bc', '#fff'], green: ['#2e8b57', '#fff'], ochre: ['#efb01f', '#fff'], purple: ['#8052b0', '#fff'], ink: ['#46525c', '#fff'] };
  const ICONS = {
    ...Object.fromEntries(Object.entries(PLACE).map(([k, c]) => ['place-' + k, pin(...c)])), 'place-spot': pin('#1f2120', '#fff'),
    'stop-train': rail('#46525c'), 'stop-surface': rail('#6a55b8'), 'stop-tram': rail('#d6336c'), 'stop-bus': bus('#8a5a1c'),
    'line-A': letters('A'), 'line-B': letters('B'), 'line-C': letters('C'), 'line-AB': letters('AB'), 'line-AC': letters('AC'), 'line-BC': letters('BC'),
  };

  // Стиль и значки вместе; addIcons – после style.load
  async function load() {
    const [r, ...imgs] = await Promise.all([fetch('https://tiles.openfreemap.org/styles/positron'), ...Object.values(ICONS).map(i => svg(...i))]);
    if (!r.ok) throw new Error(r.status);
    return { style: restyle(await r.json()), addIcons: map => Object.keys(ICONS).forEach((k, n) => map.addImage(k, imgs[n], { pixelRatio: 2 })) };
  }

  // ---- общественный транспорт: пять видов, у каждого линии и остановки; меню «ТРАНСПОРТ» с общей галочкой
  const chip = (text, color) => `<b style="background:${color}">${text}</b>`;
  const KINDS = [
    { id: 'metro', name: 'Метро', note: 'линии A, B и C', chips: chip('A', LINE_COLOR.A) + chip('B', LINE_COLOR.B) + chip('C', LINE_COLOR.C) },
    { id: 'surface', name: 'Наземное метро', note: 'Metromare (Roma – Ostia) и Roma – Viterbo', color: '#6a55b8' },
    { id: 'tram', name: 'Трамваи', note: 'маршруты 2, 3, 5, 8, 14, 19', color: '#d6336c' },
    { id: 'train', name: 'Поезда', note: 'пригородные линии FL1 – FL8', color: '#46525c' },
    { id: 'bus', name: 'Автобусы', note: 'нажми на остановку – увидишь, когда придёт автобус', color: '#8a5a1c' },
  ];
  // Дороги – отдельно от транспорта, в общую галочку не входят. GRA включена сразу: по ней видны очертания города
  const ROAD = { line: '#fff0c9', case: '#dfc389' }, GRA = { line: '#ffcf5c', case: '#b98718' };
  const ROADS = [
    { id: 'roads', name: 'Дороги', note: 'автострады, Aurelia, Cassia, Appia…', color: ROAD },
    { id: 'gra', name: 'GRA', note: 'кольцевая автострада A90 – очертания города', color: GRA },
  ];
  const colorOf = id => KINDS.find(k => k.id === id).color;
  const isAbc = p => p.kind === 'metro' && /\b[ABC]\b/.test(p.refs || p.ref || '');
  const kindOf = p => p.kind === 'metro' ? (isAbc(p) ? 'metro' : 'surface') : p.kind;
  const LAYERS = { metro: ['metro-case', 'metro-line', 'metro-dot', 'metro-icon', 'metro-end'], surface: ['surface-case', 'surface-line', 'surface-dot', 'surface-icon'], tram: ['tram-case', 'tram-line', 'tram-dot', 'tram-name'], train: ['train-case', 'train-line', 'train-dot', 'train-icon'], bus: ['bus-dot', 'bus-icon'], roads: ['roads-case', 'roads-line'], gra: ['gra-case', 'gra-line', 'gra-near-case', 'gra-near-line'] };
  const STOPS = ['route-stops', 'metro-end', 'metro-icon', 'metro-dot', 'surface-icon', 'surface-dot', 'train-icon', 'train-dot', 'tram-name', 'tram-dot', 'bus-icon', 'bus-dot'];
  const REF_NAME = { RV: 'Roma – Viterbo' };

  // Звать после заливок и до addTransit: дороги ложатся поверх заливок, под названия улиц. Кольцо вблизи – точно по дороге из тайлов
  function addRoads(map, muni, road = ROAD) { // road – свой цвет дорог: на раскрашенных зонах бледные не видны
    const layout = { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' };
    const wide = (w, extra) => ['interpolate', ['exponential', 1.4], ['zoom'], 9, w * 0.45 + extra, 12, w + extra, 14, w * 2.4 + extra, 16, w * 5 + extra, 20, w * 16 + extra];
    const add = (id, from, w, c) => { for (const part of ['case', 'line']) map.addLayer({ id: `${id}-${part}`, type: 'line', layout, ...from, paint: { 'line-color': c[part], 'line-width': wide(w, part === 'case' ? 1.6 : 0) } }); };
    add('roads', { source: 'openmaptiles', 'source-layer': 'transportation', filter: ['all', ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, false], ['!=', ['coalesce', ['get', 'ramp'], 0], 1]] }, 2.2, road);
    map.addSource('gra', { type: 'geojson', data: lines(muni.gra) });
    add('gra', { source: 'gra', maxzoom: 12.5 }, 3, GRA);
    add('gra-near', { source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 12.5, filter: ['==', ['get', 'ref'], 'A90'] }, 2.8, GRA);
    for (const l of ['highway-name-path', 'highway-name-minor', 'highway-name-major', 'highway-shield-non-us']) if (map.getLayer(l)) map.moveLayer(l); // названия и номера – поверх дорог
  }

  function addTransit(map) {
    const lines = LINES.features.map(f => ({ ...f, properties: { kind: kindOf(f.properties), color: kindOf(f.properties) === 'metro' ? LINE_COLOR[f.properties.ref] : colorOf(kindOf(f.properties)) } }));
    const stops = STATIONS.features.map(f => {
      const p = f.properties, kind = kindOf(p), abc = kind === 'metro' ? p.refs.match(/\b[ABC]\b/g).join('') : '';
      return { ...f, properties: { kind, name: p.name, refs: p.refs.split(', ').map(r => REF_NAME[r] || r).join(', '), icon: abc ? 'line-' + abc : 'stop-' + kind, color: LINE_COLOR[abc[0]] || colorOf(kind), end: ENDS.includes(p.name) && kind === 'metro' } };
    });
    map.addSource('lines', { type: 'geojson', data: FC(lines) });
    map.addSource('stops', { type: 'geojson', data: FC(stops) });
    map.addSource('bus', { type: 'geojson', data: FC([]) });
    const only = k => ['==', ['get', 'kind'], k], off = { visibility: 'none' };
    const width = (w, extra) => ['interpolate', ['linear'], ['zoom'], 9, w * 0.55 + extra, 12, w + extra, 15, w * 1.7 + extra];
    const ink = { 'text-color': '#4f4f60', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 };
    const text = { 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 0.85], 'text-optional': true, 'text-max-width': 9 };
    for (const [k, w] of [['train', 2.2], ['tram', 2.2], ['surface', 3], ['metro', 3.6]]) {
      map.addLayer({ id: k + '-case', type: 'line', source: 'lines', filter: only(k), layout: { 'line-cap': 'round', 'line-join': 'round', ...off }, paint: { 'line-color': '#ffffff', 'line-width': width(w, 2) } });
      map.addLayer({ id: k + '-line', type: 'line', source: 'lines', filter: only(k), layout: { 'line-cap': 'round', 'line-join': 'round', ...off }, paint: { 'line-color': ['get', 'color'], 'line-width': width(w, 0) } });
    }
    map.addLayer({ id: 'bus-dot', type: 'circle', source: 'bus', minzoom: 12, maxzoom: 14.5, layout: off, paint: { 'circle-color': colorOf('bus'), 'circle-opacity': 0.75, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 12, 1.6, 14.5, 3.6] } });
    map.addLayer({ id: 'bus-icon', type: 'symbol', source: 'bus', minzoom: 14.5, layout: { ...text, ...off, 'icon-image': 'stop-bus', 'icon-allow-overlap': true, 'icon-size': 0.8, 'text-size': 11.5, 'text-field': ['step', ['zoom'], '', 15.6, ['get', 'refs']] }, paint: { ...ink, 'text-color': '#6b430f' } });
    for (const [k, until] of [['tram', 24], ['train', 12], ['surface', 12], ['metro', 12]])
      map.addLayer({ id: k + '-dot', type: 'circle', source: 'stops', maxzoom: until, filter: only(k), layout: off,
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 1.6, 12, 3.2, 15, 5], 'circle-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-stroke-color': ['get', 'color'] } });
    map.addLayer({ id: 'tram-name', type: 'symbol', source: 'stops', minzoom: 14.6, filter: only('tram'), layout: { ...text, ...off, 'text-offset': [0, 0.6], 'text-size': 11.5, 'text-field': ['get', 'name'] }, paint: ink });
    for (const k of ['train', 'surface', 'metro'])
      map.addLayer({ id: k + '-icon', type: 'symbol', source: 'stops', minzoom: 12, filter: only(k), layout: { ...text, ...off, 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.75, 14, 1.05], 'text-field': ['step', ['zoom'], '', 13, ['get', 'name']] }, paint: ink });
    map.addLayer({ id: 'metro-end', type: 'symbol', source: 'stops', maxzoom: 12, filter: ['get', 'end'], layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-size': 0.95, ...off } });
    RomeMap.live?.addLayers(map); // маршруты и машины – arrivals.js
  }

  let busLoaded = false;
  function showKind(map, id, on) {
    for (const l of LAYERS[id]) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
    if (id === 'bus' && on && !busLoaded) {
      busLoaded = true;
      (RomeMap.live?.stops() || Promise.reject()).catch(() => fetch('data/bus_stops.json').then(r => r.json())).then(d => map.getSource('bus').setData(FC(d.map(([x, y, name, refs, id = '']) => point([x, y], { kind: 'bus', name, refs, id }))))).catch(e => { busLoaded = false; console.error(e); });
    }
  }

  // Остановка или станция под пальцем: { ll, name, sub } или null. Ищет только среди включённых видов транспорта
  function stopAt(map, at, pad = 10) {
    const layers = STOPS.filter(l => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none');
    const [hit] = layers.length ? map.queryRenderedFeatures([[at.x - pad, at.y - pad], [at.x + pad, at.y + pad]], { layers }) : [];
    if (!hit) return null;
    const p = hit.properties, kind = KINDS.find(k => k.id === p.kind);
    return { ll: hit.geometry.coordinates.slice(0, 2), name: p.name || 'Остановка', sub: `${kind.name}: ${p.refs}`, kind: p.kind, id: p.id || '' };
  }
  // Все станции рельсового транспорта – для поиска по названию
  const stations = () => STATIONS.features.map(f => { const p = f.properties, kind = kindOf(p); return { ll: f.geometry.coordinates, name: p.name, kind, sub: `${KINDS.find(k => k.id === kind).name}: ${p.refs.split(', ').map(r => REF_NAME[r] || r).join(', ')}` }; });

  // ---- границы районов: ломаные Google (точность 5 знаков)
  function decode(s) {
    const out = []; let i = 0, la = 0, lo = 0;
    const next = () => { let sh = 0, r = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < s.length) { la += next(); lo += next(); out.push([lo / 1e5, la / 1e5]); }
    return out;
  }
  const ring = s => { const R = decode(s), a = R[0], b = R.at(-1); if (R.length && (a[0] !== b[0] || a[1] !== b[1])) R.push(a); return R; };
  const lines = list => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: list.map(decode) } });
  const shape = (z, properties) => ({ type: 'Feature', properties, geometry: { type: 'MultiPolygon', coordinates: z.line.map(l => [ring(l)]) } });
  let zonesOnce = null; // файл нужен карте, поиску и подсказке – читаем один раз
  const zones = () => zonesOnce ||= fetch('data/zones_geo.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { zonesOnce = null; throw e; });
  let muniOnce = null; // муниципии и кольцо GRA – карте и мини-карте района
  const municipi = () => muniOnce ||= fetch('data/municipi.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { muniOnce = null; throw e; });
  const extend = (bounds, f) => { f.geometry.coordinates.forEach(p => p[0].forEach(c => bounds.extend(c))); return bounds; };

  // ---- муниципии: тонкая линия с белой каймой, рядом с рельсами – точки; римские цифры – шрифтом страницы, поэтому надписи поверх карты
  const thick = (z9, z14) => ['interpolate', ['linear'], ['zoom'], 9, z9, 14, z14];
  let romans = []; // цифры на карте
  function addMunicipi(map, muni) {
    // Несколько выбранных муниципиев: лёгкая заливка и свой контур каждого (точки те же, что у общих линий)
    map.addSource('muni-area', { type: 'geojson', data: FC(muni.areas.map(a => shape(a, { name: a.name }))) });
    map.addLayer({ id: 'muni-fill', type: 'fill', source: 'muni-area', layout: { visibility: 'none' }, paint: { 'fill-color': '#4b5a65', 'fill-opacity': 0.09 } });
    const layout = { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' };
    for (const id of ['outer', 'inner', 'area']) {
      if (id !== 'area') map.addSource('muni-' + id, { type: 'geojson', data: lines(muni[id]) });
      map.addLayer({ id: `muni-${id}-case`, type: 'line', source: 'muni-' + id, layout, paint: { 'line-color': '#ffffff', 'line-width': thick(2.6, 5), 'line-opacity': 0.85 } });
      map.addLayer({ id: `muni-${id}-line`, type: 'line', source: 'muni-' + id, layout, paint: { 'line-opacity': id === 'outer' ? 0.6 : 1 } });
    }
  }
  function addMunicipiNames(map, muni) {
    // Невидимая надпись держит место под цифрой, чтобы имена районов её обходили
    map.addSource('muni-at', { type: 'geojson', data: FC(muni.labels.map(m => point(m.at, { name: m.name }))) });
    map.addLayer({ id: 'muni-space', type: 'symbol', source: 'muni-at', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 22, 'text-padding': 4, 'text-allow-overlap': true }, paint: { 'text-opacity': 0 } });
    romans = [];
    for (const m of muni.labels) { const n = document.createElement('div'); n.className = 'd-roman'; n.textContent = m.name; romans.push(n); new maplibregl.Marker({ element: n }).setLngLat(m.at).addTo(map); }
  }
  // pick – true (все), false или Set цифр; lit – муниципий, который выделить заливкой и среди всех
  function showMunicipi(map, pick, trains, lit) {
    const all = pick === true || pick?.size === romans.length, on = all || !!pick?.size, has = n => all || !!pick?.has?.(n);
    const some = on && !all ? ['in', ['get', 'name'], ['literal', [...pick]]] : ['==', ['get', 'name'], lit || ''];
    const show = (l, v) => map.setLayoutProperty(l, 'visibility', v ? 'visible' : 'none');
    show('muni-fill', on); map.setFilter('muni-fill', some); for (const l of ['case', 'line']) map.setFilter('muni-area-' + l, some);
    romans.forEach(n => n.classList.toggle('off', !has(n.textContent))); map.setFilter('muni-space', all ? null : some);
    for (const id of ['outer', 'inner', 'area']) {
      const seen = on && (id === 'area' ? !all : all && !(trains && id === 'outer')), l = `muni-${id}-line`;
      show(`muni-${id}-case`, seen && !trains); show(l, seen);
      map.setPaintProperty(l, 'line-color', trains ? '#a59b89' : '#7d8a95'); map.setPaintProperty(l, 'line-width', trains ? thick(1.4, 2.6) : thick(0.9, 1.2)); map.setPaintProperty(l, 'line-dasharray', trains ? [0, 2.4] : null);
    }
    show('muni-space', on); if (map.getLayer('label_city_capital')) show('label_city_capital', !has('I')); // «Roma» закрывает цифру I
    map.getContainer().classList.toggle('show-muni', on);
  }

  // Район, на который нажали, – жёлтым поверх всего; звать после остальных слоёв
  function addHint(map, zones) {
    const all = zones.flatMap(z => [z, ...z.small]);
    map.addSource('hint', { type: 'geojson', data: FC([]) });
    map.addLayer({ id: 'hint-fill', type: 'fill', source: 'hint', paint: { 'fill-color': '#efb01f', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'soft'], 0.22, 0.26], 12.5, ['case', ['get', 'soft'], 0.08, 0.14]] } }); // издалека плотнее: район маленький
    map.addLayer({ id: 'hint-line', type: 'line', source: 'hint', layout: { 'line-join': 'round' }, paint: { 'line-color': '#c08a12', 'line-width': thick(0.8, 1.3), 'line-opacity': 0.9 } });
    let over = null, kept = null;
    const draw = () => map.getSource('hint').setData(FC([[kept, true], [over !== kept && over, false]].flatMap(([name, soft]) => { const z = name && all.find(x => x.name === name); return z ? [shape(z, { soft })] : []; })));
    RomeMap.keep = name => { kept = name; draw(); };  // нажали на название – территория остаётся
  }

  // ---- белые чипы с названиями: издалека большие районы, ближе – подрайоны. Чип – картинка шрифтом страницы, поэтому чипы не налезают друг на друга, а булавки лежат поверх
  const SIDE = { center: '#c8452b', north: '#2f6fbf', east: '#b87a00', south: '#2e8b57', west: '#8052b0', outside: '#6b6e70' }, NEAR = 11.7, CHIPS = ['chips-small', 'chips-inner', 'chips-big', 'chips-on-near', 'chips-on-far'];
  function chipImage({ name, big, part }, on) {
    const S = 2, size = (big ? 13 : 12) * S, font = `600 ${size}px "Fira Sans",sans-serif`, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    const parts = name.split(', '), text = parts.length > 3 ? parts.slice(0, 3).join(', ') + '…' : name, wide = t => g.measureText(t).width; g.font = font;
    let lines = [text];
    if (wide(text) > 130 * S) { // длинное – в две строки, делим ровнее
      const cut = [...text.matchAll(/, | - /g)].map(m => m.index + (m[0] === ', ' ? 1 : 2)).map(i => [text.slice(0, i).trim(), text.slice(i).trim()]);
      if (cut.length) lines = cut.sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0];
    }
    const mark = big ? 14 * S : 0, step = size + 3 * S, W = Math.ceil(Math.max(...lines.map(wide))) + mark + 16 * S, H = lines.length * step + 8 * S, m = 4 * S;
    c.width = W + 2 * m; c.height = H + 2 * m; g.font = font; g.textBaseline = 'middle';
    const box = (x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.shadowColor = 'rgba(31,33,32,.3)'; g.shadowBlur = 3 * S; g.shadowOffsetY = S; box(m, m, W, H, 8 * S, on ? '#0075bc' : '#ffffff'); g.shadowColor = 'transparent';
    if (big) box(m + 7 * S, m + H / 2 - 4 * S, 8 * S, 8 * S, 2.5 * S, on ? '#ffffff' : SIDE[part]);
    g.fillStyle = on ? '#ffffff' : big ? '#1f2120' : '#373a47'; lines.forEach((t, i) => g.fillText(t, m + 8 * S + mark, m + 4 * S + step * (i + 0.5) + S / 2));
    return g.getImageData(0, 0, c.width, c.height);
  }
  const chipFont = () => document.fonts.load('600 26px "Fira Sans"').catch(() => {});
  // Возвращает { paint(выбранные названия, вес(название)), show(да/нет) }; layout – где чип относительно точки. Звать после заливок, до цифр муниципиев и булавок
  function addChips(map, zones, layout = {}, off = () => [0, 0]) { // off(название) – сдвиг чипа, если layout берёт его из свойства off
    const all = zones.flatMap(z => [{ name: z.name, at: z.at, big: true, part: z.part, small: z.small.map(s => s.name) }, ...z.small.map(s => ({ name: s.name, at: s.at, big: false, zone: z.name }))]);
    const image = (c, on) => { const id = (on ? 'chip-on:' : 'chip:') + c.name; if (!map.hasImage(id)) map.addImage(id, chipImage(c, on), { pixelRatio: 2 }); return id; };
    map.addSource('chips', { type: 'geojson', data: FC([]) });
    // Выбранные (chips-on-…) видны на любом масштабе и ни от чего не прячутся; остальные – по месту
    // chips-inner – подрайоны показанной зоны, когда других названий нет: большая зона целиком видна только издалека, а место для них есть
    for (const id of CHIPS) {
      const inner = id === 'chips-inner', far = inner || id === 'chips-big' || id === 'chips-on-far', fixed = id.startsWith('chips-on');
      map.addLayer({ id, type: 'symbol', source: 'chips', ...(far ? { maxzoom: NEAR } : { minzoom: NEAR }), ...(inner ? { minzoom: 10 } : {}), filter: fixed ? ['get', far ? 'far' : 'near'] : ['all', ['!', ['get', 'on']], inner ? ['get', 'inner'] : ['==', ['get', 'big'], far]],
        layout: { 'icon-image': ['get', 'icon'], 'icon-padding': 2, 'symbol-sort-key': ['coalesce', ['get', 'sort'], 0], 'icon-allow-overlap': fixed, ...layout } });
    }
    return {
      paint(on, weight = () => 0, shown = null) { // shown – Set названий, которые остаются; null – все
        const list = shown ? all.filter(c => shown.has(c.name)) : all;
        // Издалека зона, выбранная целиком, – одним чипом, вблизи – чипами подрайонов. Выбрано очень много – чипы снова уступают друг другу
        const far = c => on.has(c.name) && (c.big || !on.has(c.zone)), near = c => on.has(c.name) && (!c.big || !c.small.every(s => on.has(s))), many = list.filter(far).length > 20;
        map.getSource('chips').setData(FC(list.map(c => { const is = on.has(c.name) && !many; return point(c.at, { name: c.name, big: c.big, off: off(c.name), icon: image(c, on.has(c.name)), on: is, far: is && far(c), near: is && near(c), inner: !!shown && !c.big, sort: on.has(c.name) ? -1e6 : -weight(c.name) }); })));
      },
      show: v => CHIPS.forEach(l => map.setLayoutProperty(l, 'visibility', v ? 'visible' : 'none')),
    };
  }
  const chipAt = (map, p) => map.queryRenderedFeatures(p, { layers: CHIPS.filter(l => map.getLayer(l)) })[0]?.properties.name || null;
  // Рамка с запасом: вокруг района видно соседей, без сильного приближения
  const roomy = (b, k = 1.6) => { const [[x0, y0], [x1, y1]] = b.toArray(), x = (x1 - x0) * (k - 1) / 2, y = (y1 - y0) * (k - 1) / 2; return new maplibregl.LngLatBounds([x0 - x, y0 - y], [x1 + x, y1 + y]); };

  // ---- поиск понимает и «Оттавия», и «Ottavia», с одной или двумя согласными
  const RU = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'io', ж: 'g', з: 's', и: 'i', й: 'i', к: 'c', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 's', ч: 'c', ш: 'sc', щ: 'sc', ъ: '', ы: 'i', ь: 'i', э: 'e', ю: 'iu', я: 'ia' };
  const plain = s => s.toLowerCase().replace(/дж/g, 'g').replace(/[а-яё]/g, c => RU[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ch(?=[ei])/g, 'c').replace(/qu/g, 'cv').replace(/gli/g, 'li').replace(/gn/g, 'ni').replace(/z/g, 's').replace(/k/g, 'c').replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1').replace(/([cg])i(?=[aou])/g, '$1');

  const LOCALE = { 'GeolocateControl.FindMyLocation': 'Где я', 'GeolocateControl.LocationNotAvailable': 'Местоположение недоступно', 'AttributionControl.ToggleAttribution': 'Откуда данные карты', 'AttributionControl.MapFeedback': 'Сообщить об ошибке на карте',
    'NavigationControl.ZoomIn': 'Приблизить', 'NavigationControl.ZoomOut': 'Отдалить', 'NavigationControl.ResetBearing': 'Повернуть на север', 'ScaleControl.Meters': 'м', 'ScaleControl.Kilometers': 'км' };
  return { load, addRoads, addTransit, showKind, stopAt, stations, KINDS, ROADS, PLACE, LINE_COLOR, zones, municipi, shape, lines, extend, addMunicipi, addMunicipiNames, showMunicipi, addHint, addChips, chipAt, chipFont, roomy, thick, plain, FC, point, LOCALE };
})();
