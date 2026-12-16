"""Turn the single-file offline build of 沧海桑田 into a web build.

The offline build keeps every picture and sound as a base64 data URI in
window.canghaiOffline.media, keyed by the original asset path. The game
looks assets up through that map (function vs), so pointing the map at
real files works the same. Pictures become WebP, WAV sounds become AAC.
"""
import base64
import io
import os
import re
import subprocess
import sys
import tempfile

from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
html = open(SRC, encoding='utf-8').read()

start = html.index('window.canghaiOffline={media:{')
end = html.index('}', start + len('window.canghaiOffline={media:{'))
block = html[start:end]
items = re.findall(r'"([^"]+)":"(data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+))"', block)
print('assets', len(items))

before = after = 0
mapping = {}
for key, uri, mime, b64 in items:
    raw = base64.b64decode(b64)
    before += len(raw)
    base, ext = os.path.splitext(key)
    if mime == 'image/png':
        im = Image.open(io.BytesIO(raw))
        im.load()
        has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
        im = im.convert('RGBA' if has_alpha else 'RGB')
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=88, method=6, alpha_quality=95)
        data, rel = buf.getvalue(), base + '.webp'
        if len(data) >= len(raw):
            data, rel = raw, key
    elif mime == 'image/jpeg':
        data, rel = raw, key
    elif mime == 'audio/wav':
        with tempfile.TemporaryDirectory() as td:
            w, m = os.path.join(td, 'a.wav'), os.path.join(td, 'a.m4a')
            open(w, 'wb').write(raw)
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '128000', w, m], check=True)
            data = open(m, 'rb').read()
        rel = base + '.m4a'
    else:
        data, rel = raw, key
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)
    after += len(data)
    mapping[key] = rel

new_block = block
for key, uri, mime, b64 in items:
    new_block = new_block.replace('"%s":"%s"' % (key, uri), '"%s":"%s"' % (key, mapping[key]), 1)
html = html[:start] + new_block + html[end:]
assert 'data:image/png;base64' not in html[start:start + len(new_block)]
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
print('media %.1f MB -> %.1f MB, html %.2f MB' % (before / 1e6, after / 1e6, len(html.encode()) / 1e6))
