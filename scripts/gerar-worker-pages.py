#!/usr/bin/env python3
# Gera um _worker.js que serve o build (dist) inteiro, com os cabeçalhos de public/_headers.
import os, sys, json, base64, mimetypes
dist = sys.argv[1]; out = sys.argv[2]
mimetypes.add_type('image/webp', '.webp'); mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('font/woff2', '.woff2'); mimetypes.add_type('image/svg+xml', '.svg')
mimetypes.add_type('application/manifest+json', '.webmanifest')
files = {}
for root, _, fs in os.walk(dist):
    for f in fs:
        p = '/' + os.path.relpath(os.path.join(root, f), dist).replace(os.sep, '/')
        if p in ('/_headers', '/_redirects'): continue
        t = mimetypes.guess_type(p)[0] or 'application/octet-stream'
        if t.startswith('text/') or t in ('application/json', 'image/svg+xml', 'application/manifest+json'): t += '; charset=utf-8'
        files[p] = [t, base64.b64encode(open(os.path.join(root, f), 'rb').read()).decode()]
# Cabeçalhos globais do bloco "/*" de _headers
glob = {}; cur = None
for line in open(os.path.join(dist, '_headers'), encoding='utf-8'):
    if line.startswith('#') or not line.strip(): continue
    if not line[0].isspace(): cur = line.strip(); continue
    if cur == '/*':
        k, v = line.strip().split(':', 1); glob[k.strip()] = v.strip()
js = """const FILES = %s;
const HEADERS = %s;
const cache = new Map();
function body(p) {
  let b = cache.get(p);
  if (!b) { const s = atob(FILES[p][1]); b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); cache.set(p, b); }
  return b;
}
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Método não permitido.', { status: 405 });
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    let status = 200;
    if (!FILES[p]) {
      if (p.startsWith('/assets/') || /\\.[a-z0-9]+$/i.test(p)) status = 404;
      p = '/index.html';
    }
    const h = new Headers(HEADERS);
    h.set('Content-Type', FILES[p][0]);
    h.set('Cache-Control', p.startsWith('/assets/') && status === 200 ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (status === 404) return new Response('Arquivo não encontrado.', { status, headers: h });
    return new Response(req.method === 'HEAD' ? null : body(p), { status, headers: h });
  },
};
""" % (json.dumps(files, separators=(',', ':')), json.dumps(glob, ensure_ascii=False))
open(out, 'w', encoding='utf-8').write(js)
print(len(files), 'arquivos;', len(js), 'bytes;', list(glob))
