"""Расписание транспорта Рима для карты: открытые данные Roma Mobilità -> мелкие файлы JSON.
Запуск: python3 -I tools/make_schedule.py <куда> [готовый rome_static_gtfs.zip]. Каждый день это делает GitHub (.github/workflows/schedule.yml), ветка schedule.
  lines.json          маршруты: [id, номер, вид, [конечные]]
  line/<id>.json      линия и остановки в обе стороны: { name, kind, ways: [{ to, line, stops }] }
  stops.json          автобусные остановки: [x, y, название, маршруты, номер]
  rails.json          платформы трамвая и метро: [x, y, вид, номер]
  day/<дата>/<n>.json прибытия по остановкам, n – остаток от деления номера остановки: { heads, stops: { номер: [[минуты-секунды, маршрут, направление, рейс]] } }
Последняя остановка рейса не входит: там выходят, а не ждут."""
import collections
import csv
import datetime as dt
import io
import json
import os
import sys
import tempfile
import urllib.request
import zipfile
from zoneinfo import ZoneInfo

URL = "https://romamobilita.it/wp-content/uploads/shared/rome_static_gtfs.zip"
PARTS = 128
KIND = {"0": "tram", "1": "metro", "3": "bus"}
METRO = {"MEA": "A", "MEB": "B", "MEB1": "B1", "MEC": "C"}


def part(stop):  # то же считает transit.js
    n = 0
    for c in stop:
        n = (n * 31 + ord(c)) % 100003
    return n % PARTS


def save(root, name, data):
    path = os.path.join(root, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def main(out, zpath):
    with zipfile.ZipFile(zpath) as z:
        rows = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), "utf-8-sig"))
        today = dt.datetime.now(ZoneInfo("Europe/Rome")).date()
        keep = {(today + dt.timedelta(d)).strftime("%Y%m%d") for d in range(-1, 5)}  # вчера – ради рейсов после полуночи, вперёд – запас, если обновление сорвётся
        when = collections.defaultdict(list)
        for r in rows("calendar_dates.txt"):
            if r["date"] in keep and r["exception_type"] == "1":
                when[r["service_id"]].append(r["date"])
        routes = {r["route_id"]: (METRO.get(r["route_short_name"], r["route_short_name"]), KIND.get(r["route_type"], "bus")) for r in rows("routes.txt")}
        stops = {r["stop_id"]: (round(float(r["stop_lon"]), 5), round(float(r["stop_lat"]), 5), r["stop_name"].strip()) for r in rows("stops.txt")}
        trips, shapes, heads, sample = {}, collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter), {}
        for r in rows("trips.txt"):
            if r["service_id"] not in when:
                continue
            way, head = (r["route_id"], r["direction_id"]), r["trip_headsign"].strip()
            trips[r["trip_id"]] = (r["route_id"], head, when[r["service_id"]])
            shapes[way][r["shape_id"]] += 1
            heads[way, r["shape_id"]][head] += 1
            sample.setdefault((way, r["shape_id"]), r["trip_id"])
        best = {way: c.most_common(1)[0][0] for way, c in shapes.items()}  # самый частый вариант маршрута в каждую сторону
        want = {sample[way, s]: way for way, s in best.items()}
        path, serves = collections.defaultdict(list), collections.defaultdict(set)
        days = {d: [collections.defaultdict(list) for _ in range(PARTS)] for d in keep}

        def close(name, calls):
            route, head, dates = trips[name]
            for _, s, _ in calls:
                serves[s].add(route)
            for _, s, at in calls[:-1]:
                for d in dates:
                    days[d][part(s)][s].append((at, route, head, name))
            if name in want:
                path[want[name]] = [s for _, s, _ in calls]
        name, calls = None, []
        for r in rows("stop_times.txt"):
            if r["trip_id"] != name:
                if calls:
                    close(name, calls)
                name, calls = r["trip_id"], []
            if name in trips:
                h, m, s = r["departure_time"].split(":")
                calls.append((int(r["stop_sequence"]), r["stop_id"], int(h) * 3600 + int(m) * 60 + int(s)))
        if calls:
            close(name, calls)
        need, line = set(best.values()), collections.defaultdict(list)
        for r in rows("shapes.txt"):
            if r["shape_id"] in need:
                line[r["shape_id"]].append((int(r["shape_pt_sequence"]), round(float(r["shape_pt_lon"]), 5), round(float(r["shape_pt_lat"]), 5)))
    if len(trips) < 1000 or not all(any(p for p in days[(today + dt.timedelta(d)).strftime("%Y%m%d")]) for d in (0, 1)):
        sys.exit("В расписании города нет сегодняшнего или завтрашнего дня – прежние файлы остаются.")
    order = lambda n: (not n.isdigit(), int(n) if n.isdigit() else 0, n)
    for d, parts in days.items():
        for n, stock in enumerate(parts):
            names = sorted({a[2] for calls in stock.values() for a in calls})
            num = {h: i for i, h in enumerate(names)}
            save(out, f"day/{d}/{n}.json", {"heads": names, "stops": {s: [[at, r, num[h], t] for at, r, h, t in sorted(calls)] for s, calls in stock.items()}})
    ways = collections.defaultdict(list)
    for way, shape in sorted(best.items()):
        ways[way[0]].append({"to": heads[way, shape].most_common(1)[0][0], "line": [p[1:] for p in sorted(line[shape])], "stops": [[*stops[s], s] for s in path[way] if s in stops]})
    for r, w in ways.items():
        save(out, f"line/{r}.json", {"name": routes[r][0], "kind": routes[r][1], "ways": w})
    save(out, "lines.json", [[r, *routes[r], list(dict.fromkeys(w["to"] for w in ways[r]))] for r in sorted(ways, key=lambda r: order(routes[r][0]))])
    bus = lambda rs: sorted({routes[r][0] for r in rs if routes[r][1] == "bus"}, key=order)
    save(out, "stops.json", [[*stops[s], ", ".join(bus(rs)), s] for s, rs in sorted(serves.items()) if s in stops and bus(rs)])
    save(out, "rails.json", [[*stops[s][:2], k, s] for s, rs in sorted(serves.items()) if s in stops for k in sorted({routes[r][1] for r in rs} - {"bus"})])
    save(out, "about.json", {"built": today.isoformat(), "source": "Roma Mobilità, open data"})


if __name__ == "__main__":
    if len(sys.argv) > 2:
        main(sys.argv[1], sys.argv[2])
    else:
        with tempfile.TemporaryDirectory() as tmp:
            got = os.path.join(tmp, "static.zip")
            urllib.request.urlretrieve(URL, got)
            main(sys.argv[1], got)
