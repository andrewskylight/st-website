import sys
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
box = (226, 102, 798, 626)              # cart mark + glow, above the text
crop = im.crop(box)
cw, ch = crop.size
# feathered alpha so the crop blends into the new background
m = Image.new('L', crop.size, 0)
F = 36
md = m.load()
for y in range(ch):
    for x in range(cw):
        e = min(x, cw-1-x, y, ch-1-y) / F
        md[x, y] = round(255*max(0, min(1, e))**1.5)
crop.putalpha(m)

def bg_old(n):
    # radial navy gradient sampled from the logo background
    inner, outer = (30, 45, 85), (12, 19, 38)
    g = Image.new('RGB', (n, n))
    d = g.load(); c = (n-1)/2; R = (2**0.5)*c
    for y in range(n):
        for x in range(n):
            t = min(1, (((x-c)**2+(y-c)**2)**0.5)/R*1.15)
            d[x, y] = tuple(round(inner[i]+(outer[i]-inner[i])*t) for i in range(3))
    return g

edge = [crop.getpixel((x, y))[:3] for x in range(0, cw, 4) for y in (40, ch-20)] + \
       [crop.getpixel((x, y))[:3] for y in range(0, ch, 4) for x in (40, cw-41)]
EDGE = tuple(round(sum(p[i] for p in edge)/len(edge)) for i in range(3))
print('edge colour', EDGE)
def bg(n): return Image.new('RGB', (n, n), EDGE)
def vignette(img):
    n = img.size[0]; v = Image.new('L', (n, n)); d = v.load(); c = (n-1)/2; R = (2**0.5)*c
    for y in range(n):
        for x in range(n):
            t = (((x-c)**2+(y-c)**2)**0.5)/R
            d[x, y] = round(255*(1-0.5*t**1.6))
    black = Image.new('RGB', (n, n))
    return Image.composite(img, black, v)
def master(n, frac):
    canvas = bg(n)
    w = round(n*frac*cw/492)  # 492 = cart width inside the crop
    h = round(w*ch/cw)
    c = crop.resize((w, h), Image.LANCZOS)
    # centre the cart body (not the glow box); wheels sit a bit low, nudge up
    canvas.paste(c, ((n-w)//2, (n-h)//2 + round(n*0.01)), c)
    return vignette(canvas)

any_ = master(1024, 0.80)
mask = master(1024, 0.60)
def save(img, n, name):
    img.resize((n, n), Image.LANCZOS).save(f'{out}/{name}', optimize=True)
save(any_, 512, 'icon-512.png'); save(any_, 192, 'icon-192.png')
save(any_, 180, 'apple-touch-icon.png'); save(any_, 32, 'favicon-32.png')
save(mask, 512, 'icon-maskable-512.png'); save(mask, 192, 'icon-maskable-192.png')
any_.resize((256, 256), Image.LANCZOS).save(f'{out}/favicon.ico', sizes=[(16,16),(32,32),(48,48)])
any_.save(f'{out}/preview-any.png'); mask.save(f'{out}/preview-maskable.png')
