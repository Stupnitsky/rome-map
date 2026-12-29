#!/usr/bin/env python3
"""Пробное хранилище для проверки общего списка Rome map на своём компьютере.

Отвечает так же, как GitHub на те запросы, которые делает sync.js: владелец ключа, сам репозиторий,
чтение и запись places.json с отметкой версии (sha), отказ 409 при записи поверх чужой правки.
Ничего не хранит на диске и никуда не ходит.

Запуск:  python3 tools/mock_github.py 8799
В карте, открытой с localhost:  localStorage.setItem('rome-map-sync-api', 'http://localhost:8799')
Ключи:   любой со словом test_ внутри – рабочий; с test_readonly_ – только чтение; остальные – «не узнаёт».
Служебное:  GET /__mock/state – что лежит и что спрашивали;  POST /__mock/reset;
            POST /__mock/put (тело – текст файла) – «другое устройство записало»;
            POST /__mock/mode?fail=500|401|slow|conflict|off – сбой, отозванный ключ, медленный ответ, разовый отказ в записи;
            POST /__mock/note (тело – любой текст) и GET /__mock/note – передать что-нибудь со страницы наружу, например рисунок QR-кода.
"""
import base64, hashlib, json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

REPO = 'rome-map-places'
state = {'text': None, 'commits': 0, 'log': [], 'fail': 'off', 'note': ''}


def blob_sha(data: bytes) -> str:
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def send(self, status, body=None, headers=None):
        data = b'' if body is None else (body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode())
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match, Accept')
        self.send_header('Access-Control-Expose-Headers', 'ETag, Retry-After, X-RateLimit-Remaining')
        self.send_header('Cache-Control', 'private, max-age=60, s-maxage=60')
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if status not in (204, 304):
            self.wfile.write(data)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(n) if n else b''

    def do_OPTIONS(self):
        self.send(204)

    def handle_any(self, method):
        u = urlparse(self.path)
        raw = self.body() if method in ('PUT', 'POST') else b''
        if u.path.startswith('/__mock/'):
            return self.control(method, u, raw)
        token = (self.headers.get('Authorization') or '').replace('Bearer ', '')
        state['log'].append({'method': method, 'path': u.path, 'cond': bool(self.headers.get('If-None-Match')), 'key': token[:14]})
        del state['log'][:-200]
        if state['fail'] == 'slow':
            time.sleep(1.5)
        if state['fail'] == '500':
            return self.send(500, {'message': 'Server Error'})
        if 'test_' not in token or state['fail'] == '401':
            return self.send(401, {'message': 'Bad credentials'})
        if u.path == '/user':
            return self.send(200, {'login': 'tester'})
        parts = u.path.strip('/').split('/')
        if len(parts) < 3 or parts[0] != 'repos' or parts[2] != REPO:
            return self.send(404, {'message': 'Not Found'})
        if len(parts) == 3:
            return self.send(200, {'name': REPO, 'private': True})
        if parts[3:] != ['contents', 'places.json']:
            return self.send(404, {'message': 'Not Found'})
        cur = None if state['text'] is None else state['text'].encode()
        sha = None if cur is None else blob_sha(cur)
        if method == 'GET':
            if cur is None:
                return self.send(404, {'message': 'Not Found'})
            etag = '"%s"' % sha
            if self.headers.get('If-None-Match') == etag:
                return self.send(304, None, {'ETag': etag})
            return self.send(200, {'name': 'places.json', 'sha': sha, 'size': len(cur), 'encoding': 'base64', 'content': base64.encodebytes(cur).decode()}, {'ETag': etag})
        if method == 'PUT':
            if 'test_readonly_' in token:
                return self.send(403, {'message': 'Resource not accessible by personal access token'})
            try:
                j = json.loads(raw)
                data = base64.b64decode(j['content'])
            except Exception:
                return self.send(422, {'message': 'Invalid request.'})
            if state['fail'] == 'conflict':  # разовый отказ: будто другое устройство успело раньше
                state['fail'] = 'off'
                return self.send(409, {'message': 'places.json does not match'})
            if cur is not None and not j.get('sha'):
                return self.send(422, {'message': 'Invalid request.\n\n"sha" wasn\'t supplied.'})
            if cur is not None and j.get('sha') != sha:
                return self.send(409, {'message': 'places.json does not match %s' % j.get('sha')})
            state['text'] = data.decode()
            state['commits'] += 1
            state['last_message'] = j.get('message')
            return self.send(201 if cur is None else 200, {'content': {'name': 'places.json', 'sha': blob_sha(data)}, 'commit': {'message': j.get('message')}})
        return self.send(404, {'message': 'Not Found'})

    def control(self, method, u, raw):
        name = u.path[len('/__mock/'):]
        if name == 'state':
            return self.send(200, {k: state.get(k) for k in ('text', 'commits', 'fail', 'last_message')} | {'sha': None if state['text'] is None else blob_sha(state['text'].encode()), 'log': state['log'][-40:]})
        if name == 'reset':
            state.update(text=None, commits=0, log=[], fail='off')
            return self.send(200, {'ok': True})
        if name == 'put':
            state['text'] = raw.decode()
            state['commits'] += 1
            return self.send(200, {'ok': True})
        if name == 'note':
            if method == 'POST':
                state['note'] = raw.decode()
            return self.send(200, state['note'].encode(), {'Content-Type': 'text/plain; charset=utf-8'})
        if name == 'mode':
            state['fail'] = (parse_qs(u.query).get('fail') or ['off'])[0]
            return self.send(200, {'fail': state['fail']})
        return self.send(404, {'message': 'Not Found'})

    def do_GET(self):
        self.handle_any('GET')

    def do_PUT(self):
        self.handle_any('PUT')

    def do_POST(self):
        self.handle_any('POST')


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8799
    print('Пробное хранилище Rome map: http://localhost:%d' % port, flush=True)
    ThreadingHTTPServer.request_queue_size = 128
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
