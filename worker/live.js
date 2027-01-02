// Посредник Rome map на Cloudflare Workers: город не разрешает чужим страницам читать живые данные, поэтому их читает он.
// Читает только два файла Roma Mobilità, хранит их 15 секунд в памяти, сам о посетителях ничего не хранит (у Cloudflare есть обычный технический журнал запросов).
//   /stop?ids=70001,70002 – рейсы, которые едут к этим остановкам: { stamp, live: [рейсы на линии], rows: [[рейс, маршрут, время]], plan: [рейсы без прогноза] }
//   /cars?route=64        – машины маршрута: { stamp, cars: [[x, y, время, рейс]] }
// Поменял файл – вставь его целиком в редактор кода на dash.cloudflare.com (Workers) и нажми Deploy.
const BASE = 'https://romamobilita.it/wp-content/uploads/shared/rome_rtgtfs_';
const text = new TextDecoder();

// Protobuf читаем вручную, одним проходом и только нужное: на бесплатном тарифе на запрос даётся 10 мс работы процессора
let B, P; // файл и место чтения
const num = () => { let c = B[P++], v = c & 127, m = 128; while (c > 127) { c = B[P++]; v += (c & 127) * m; m *= 128; } return v; };
const skip = kind => { if (kind === 0) { while (B[P++] > 127); } else if (kind === 2) { const n = num(); P += n; } else if (kind === 5) P += 4; else if (kind === 1) P += 8; else throw new Error('protobuf'); };
// Поле want внутри [from, to): вложенное – [начало, конец], число – само число, нет – null
function pick(from, to, want) {
  P = from;
  while (P < to) { const key = num(), kind = key & 7; if (key >>> 3 === want) { if (kind === 0) return num(); if (kind === 2) { const n = num(); return [P, P + n]; } return [P, P + 4]; } skip(kind); }
  return null;
}
const str = f => f ? text.decode(B.subarray(f[0], f[1])) : '';
function* entities(want) { // записи файла, у каждой – нужная вложенная часть
  const end = B.length; let at = 0;
  while (at < end) { P = at; const key = num(); if ((key & 7) !== 2) { skip(key & 7); at = P; continue; } const n = num(), from = P; at = from + n; if (key >>> 3 === 2) { const part = pick(from, at, want); if (part) yield part; } }
}
const stampOf = () => { const h = pick(0, B.length, 1); return h ? pick(h[0], h[1], 3) || 0 : 0; };

function readStop(bytes, ids) {
  B = bytes; const want = ids.map(i => new TextEncoder().encode(i)), stamp = stampOf(), live = [], rows = [], plan = [];
  const same = (from, n) => want.some(w => { if (w.length !== n) return false; for (let i = 0; i < n; i++) if (B[from + i] !== w[i]) return false; return true; });
  for (const [from, to] of entities(3)) {
    let trip = null, last = 0; const hits = []; P = from;
    while (P < to) {
      const key = num(); if ((key & 7) !== 2) { skip(key & 7); continue; }
      const n = num(), a = P, z = P + n;
      if (key === 10) trip = [a, z];
      else if (key === 18) { last = a; while (P < z) { const k = num(); if (k === 34) { const m = num(); if (same(P, m)) hits.push([a, z]); break; } skip(k & 7); } }
      P = z;
    }
    if (!trip) continue; const id = str(pick(trip[0], trip[1], 1)); if (!id) continue; live.push(id);
    if (!hits.length || pick(trip[0], trip[1], 4) === 3) continue; // 3 – рейс отменён
    for (const [a, z] of hits) {
      if (a === last) continue; // на последней остановке только выходят
      const rel = pick(a, z, 5) || 0, t = pick(a, z, 3) || pick(a, z, 2), at = !rel && t ? pick(t[0], t[1], 2) || 0 : 0;
      if (at) rows.push([id, str(pick(trip[0], trip[1], 5)), at]); else if (rel === 2) plan.push(id);
    }
  }
  return { stamp, live, rows, plan };
}
function readCars(bytes, route) {
  B = bytes; const view = new DataView(B.buffer, B.byteOffset, B.byteLength), stamp = stampOf(), cars = [];
  for (const [from, to] of entities(4)) {
    const trip = pick(from, to, 1); if (!trip || str(pick(trip[0], trip[1], 5)) !== route) continue;
    const pos = pick(from, to, 2); if (!pos) continue; const y = pick(pos[0], pos[1], 1), x = pick(pos[0], pos[1], 2); if (!x || !y) continue;
    cars.push([+view.getFloat32(x[0], true).toFixed(5), +view.getFloat32(y[0], true).toFixed(5), pick(from, to, 5) || stamp, str(pick(trip[0], trip[1], 1))]);
  }
  return { stamp, cars };
}

const memory = {}; // пока посредник не уснул, файл скачивается раз в 15 секунд на всех
function load(name) {
  const m = memory[name]; if (m && Date.now() - m.at < 15000) return m.data;
  const data = fetch(BASE + name + '_feed.pb', { cf: { cacheTtl: 15, cacheEverything: true } }).then(async r => { if (!r.ok) throw new Error('feed ' + r.status); return new Uint8Array(await r.arrayBuffer()); });
  memory[name] = { at: Date.now(), data }; data.catch(() => { delete memory[name]; }); return data;
}

const HEAD = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=10', 'X-Content-Type-Options': 'nosniff' };
const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: status === 200 ? HEAD : { ...HEAD, 'Cache-Control': 'no-store' } });

export default {
  async fetch(req) {
    if (req.method !== 'GET') return send({ error: 'GET only' }, 405);
    const u = new URL(req.url);
    try {
      if (u.pathname === '/stop') {
        const ids = (u.searchParams.get('ids') || '').split(',').filter(s => /^\w{1,12}$/.test(s)).slice(0, 12); if (!ids.length) return send({ error: 'ids' }, 400);
        return send(readStop(await load('trip_updates'), ids));
      }
      if (u.pathname === '/cars') {
        const route = u.searchParams.get('route') || ''; if (!/^[\w .-]{1,16}$/.test(route)) return send({ error: 'route' }, 400);
        return send(readCars(await load('vehicle_positions'), route));
      }
      return send({ error: 'not found' }, 404);
    } catch (e) { return send({ error: 'feed' }, 502); }
  },
};
