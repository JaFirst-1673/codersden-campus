"""Bake static CSS blur at quarter resolution; motion remains CSS transforms."""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'src/assets/animation'
OUT.mkdir(parents=True, exist_ok=True)

def texture(name, size, blur, rgb, opacity, radial=True):
    scale = 4
    radius = math.ceil(blur * 3 / scale)
    n = size // scale
    width = n + 2 * radius
    sigma = blur / scale
    kernel = [math.exp(-x*x/(2*sigma*sigma)) for x in range(-radius, radius+1)]
    total = sum(kernel)
    kernel = [v / total for v in kernel]
    values = []
    for y in range(width):
        row = []
        for x in range(width):
            d = math.hypot(x-radius-n/2, y-radius-n/2)
            inside = radius <= x < radius+n and radius <= y < radius+n
            a = max(0, 1-d/(n/math.sqrt(2)*.7)) if radial else float(d <= n/2)
            row.append(a * opacity if inside else 0)
        values.append(row)
    horizontal = [[sum(row[j]*kernel[j-x+radius] for j in range(max(0,x-radius),min(width,x+radius+1))) for x in range(width)] for row in values]
    raw = bytearray()
    for y in range(width):
        raw.append(0)
        for x in range(width):
            a = sum(horizontal[j][x]*kernel[j-y+radius] for j in range(max(0,y-radius),min(width,y+radius+1)))
            raw.extend((*rgb, round(a*255)))
    def chunk(kind, data):
        return struct.pack('!I', len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data))
    png = b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',width,width,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    (OUT/name).write_bytes(png)

texture('aurora-blue.png',600,80,(102,126,234),.3)
texture('aurora-pink.png',500,80,(240,147,251),.2)
for name,color,alpha in [('indigo',(99,102,241),.5),('pink',(252,70,107),.4),('green',(16,185,129),.3)]:
    texture('orb-'+name+'.png',400,100,color,alpha,False)
