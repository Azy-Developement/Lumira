# Extra theme emojis (same purple sticker style): python3 scripts/makeEmojis.py
from PIL import Image, ImageDraw, ImageFilter
import math, os
S = 512
OUT = os.path.join(os.path.dirname(__file__), '../assets/emojis')

def base():
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((14, 14, 498, 498), fill=(255, 255, 255, 255))           # sticker border
    # gradient disc
    g = Image.new('RGBA', (S, S))
    gd = ImageDraw.Draw(g)
    for y in range(S):
        t = y / S
        c = (int(160 - 60 * t), int(130 - 60 * t), int(240 - 40 * t), 255)
        gd.line((0, y, S, y), fill=c)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).ellipse((34, 34, 478, 478), fill=255)
    im.paste(g, (0, 0), mask)
    d = ImageDraw.Draw(im)
    d.ellipse((34, 34, 478, 478), outline=(82, 62, 168, 255), width=8)
    # gloss
    gl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(gl).ellipse((90, 60, 330, 190), fill=(255, 255, 255, 60))
    im.alpha_composite(gl)
    return im

def flower(im):
    cx, cy = 400, 400
    d = ImageDraw.Draw(im)
    pts = [(cx + 44 * math.cos(math.radians(a - 90)), cy + 44 * math.sin(math.radians(a - 90))) for a in range(0, 360, 72)]
    d.ellipse((cx - 92, cy - 92, cx + 92, cy + 92), fill=(255, 255, 255, 255))
    for x, y in pts: d.ellipse((x - 40, y - 40, x + 40, y + 40), fill=(255, 255, 255, 255))
    for x, y in pts: d.ellipse((x - 34, y - 34, x + 34, y + 34), fill=(248, 168, 205, 255), outline=(228, 120, 170, 255), width=4)
    d.ellipse((cx - 24, cy - 24, cx + 24, cy + 24), fill=(255, 209, 102, 255), outline=(240, 160, 60, 255), width=4)

W = (255, 255, 255, 255)
P = (96, 72, 190, 255)

def rline(d, a, b, w, fill=W):
    d.line([a, b], fill=fill, width=w)
    for p in (a, b): d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=fill)

def g_lock(d, open_=False):
    if open_:
        d.arc((230, 120, 350, 250), 180, 360, fill=W, width=30); rline(d, (350 - 15, 185), (350 - 15, 240), 30)
    else:
        d.arc((196, 130, 316, 260), 180, 360, fill=W, width=30); d.rectangle((196 - 15, 195, 196 - 1, 250), fill=W); d.rectangle((316 + 1, 195, 316 + 15, 250), fill=W)
    d.rounded_rectangle((160, 232, 352, 372), 28, fill=W)
    d.ellipse((240, 274, 272, 306), fill=P); d.rectangle((250, 296, 262, 334), fill=P)

def g_eye(d, off=False):
    d.ellipse((120, 180, 392, 332), outline=W, width=30); d.ellipse((216, 216, 296, 296), fill=W)
    if off:
        rline(d, (160, 372), (352, 140), 50, P); rline(d, (160, 372), (352, 140), 28)

def g_pencil(im):
    l = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(l)
    d.rounded_rectangle((226, 110, 286, 150), 14, fill=W)
    d.rectangle((226, 160, 286, 330), fill=W); d.polygon([(226, 340), (286, 340), (256, 396)], fill=W)
    l = l.rotate(-40, center=(256, 256), resample=Image.BICUBIC); im.alpha_composite(l)

def g_users(d):
    d.ellipse((206, 150, 306, 250), fill=W); d.pieslice((156, 262, 356, 462), 180, 360, fill=W)

def g_crown(d):
    d.polygon([(140, 350), (140, 200), (200, 262), (256, 170), (312, 262), (372, 200), (372, 350)], fill=W)
    d.rounded_rectangle((140, 350, 372, 386), 14, fill=W)
    for x in (140, 256, 372): d.ellipse((x - 18, (200 if x != 256 else 170) - 18, x + 18, (200 if x != 256 else 170) + 18), fill=W)

def g_trash(d):
    d.rounded_rectangle((160, 170, 352, 202), 12, fill=W); d.rounded_rectangle((220, 140, 292, 176), 10, fill=W)
    d.polygon([(184, 218), (328, 218), (312, 366), (200, 366)], fill=W)
    for x in (232, 256, 280): rline(d, (x, 242), (x, 340), 14, P)

def g_queue(d):
    for y in (190, 256, 322):
        d.ellipse((150, y - 16, 182, y + 16), fill=W); d.rounded_rectangle((206, y - 15, 362, y + 15), 15, fill=W)

def g_note(d):
    d.ellipse((150, 310, 246, 386), fill=W); d.rectangle((226, 150, 256, 350), fill=W)
    d.polygon([(256, 150), (352, 196), (352, 250), (256, 212)], fill=W)

def g_mute(d):
    d.polygon([(130, 226), (190, 226), (250, 172), (250, 340), (190, 286), (130, 286)], fill=W)
    rline(d, (294, 220), (372, 298), 28); rline(d, (372, 220), (294, 298), 28)

def g_eq(d):
    for x, y in ((180, 230), (256, 310), (332, 200)):
        rline(d, (x, 150), (x, 362), 22); d.ellipse((x - 36, y - 36, x + 36, y + 36), fill=W); d.ellipse((x - 14, y - 14, x + 14, y + 14), fill=P)

def make(name, fn, special=False):
    im = base(); d = ImageDraw.Draw(im)
    if special: fn(im)
    else: fn(d)
    flower(im)
    im.resize((128, 128), Image.LANCZOS).save(os.path.join(OUT, name + '.png'))

make('lock', lambda d: g_lock(d)); make('unlock', lambda d: g_lock(d, True))
make('eye', lambda d: g_eye(d)); make('eyeoff', lambda d: g_eye(d, True))
make('pencil', g_pencil, True); make('users', g_users); make('crown', g_crown)
make('trash', g_trash); make('queue', g_queue); make('note', g_note)
make('mute', g_mute); make('eq', g_eq)
print('ok')
