"""Draws the placeholder app icon (paper square, ink dot in the centre, ring of people) as PNGs. Stdlib only."""
import math, struct, sys, zlib

PAPER, INK, ACCENT = (246, 239, 224), (43, 37, 32), (166, 90, 46)

def pixel(x, y, s):
    cx = cy = s / 2
    d = math.hypot(x - cx, y - cy)
    if d < s * 0.09: return INK
    for i in range(6):
        a = i * math.pi / 3 - math.pi / 2
        px, py = cx + math.cos(a) * s * 0.28, cy + math.sin(a) * s * 0.28
        if math.hypot(x - px, y - py) < s * 0.055: return ACCENT if i == 0 else INK
        # spoke from centre to each person
        t = max(0, min(1, ((x - cx) * (px - cx) + (y - cy) * (py - cy)) / (s * 0.28) ** 2))
        if math.hypot(x - (cx + t * (px - cx)), y - (cy + t * (py - cy))) < s * 0.012: return INK
    return PAPER

def png(s, path):
    rows = b''.join(b'\0' + bytes(c for x in range(s) for c in pixel(x + .5, y + .5, s)) for y in range(s))
    chunk = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', s, s, 8, 2, 0, 0, 0))
                           + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))

out = sys.argv[1]
for size, name in [(180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png')]:
    png(size, f'{out}/{name}')
