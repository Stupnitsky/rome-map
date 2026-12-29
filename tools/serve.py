#!/usr/bin/env python3
"""Просмотр Rome map на своём компьютере:  python3 tools/serve.py 8798  →  http://localhost:8798

То же, что python3 -m http.server, но с длинной очередью соединений: у обычного она из пяти,
браузер открывает больше, и часть файлов карты обрывается на полпути (ERR_CONNECTION_RESET).
"""
import functools, http.server, os, sys


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get('PORT', 8798))
    print('Rome map: http://localhost:%d' % port, flush=True)
    Server(('127.0.0.1', port), functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)).serve_forever()
