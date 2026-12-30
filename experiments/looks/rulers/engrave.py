"""Turns four old pictures into one-color engravings. engrave.py <folder with the originals> <output folder>
Each figure becomes two masks: <name>-paper (what was light) and <name>-ink (what was dark), so CSS can give both any color."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
blur = lambda a, r: np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(r)), float) / 255

def load(name):
    im = Image.open(f'{SRC}/{name}.jpg').convert('RGB')
    return im, np.asarray(im, float) / 255

def levels(a, low, high, gamma=1.0):
    return np.clip((a - low) / (high - low), 0, 1) ** gamma

def shape(size, scale, *polygons):
    m = Image.new('L', size)
    for p in polygons: ImageDraw.Draw(m).polygon([(x * scale, y * scale) for x, y in p], fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(2.2)), float) / 255

def trim(dark, mask, reach):
    """Eats away empty paper from the rough outline until it meets drawn lines."""
    wall = blur(dark, reach) > .16
    free = Image.fromarray(np.uint8(np.where((mask < .5) | ~wall, 255, 0)))
    free = free.resize((free.width // 2, free.height // 2), Image.NEAREST)
    # Only paper that hangs together with the outside goes, so light places inside the figure stay.
    pad = Image.new('L', (free.width + 2, free.height + 2), 255); pad.paste(free, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    out = Image.fromarray(np.uint8(np.where(np.asarray(pad) == 128, 0, 255))).crop((1, 1, free.width + 1, free.height + 1)).resize((mask.shape[1], mask.shape[0]), Image.BICUBIC)
    return np.minimum(mask, levels(blur(np.asarray(out, float) / 255, 2.5), .35, .8))

def save(name, light, mask, box=None, width=1500):
    for kind, a in (('paper', light * mask), ('ink', (1 - light) * mask)):
        im = Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255))
        if box: im = im.crop(box)
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.putalpha(im)
        out.save(f'{OUT}/{name}-{kind}.webp', quality=80, alpha_quality=82, method=6)

# Caesar, Aegidius Sadeler after Titian. The dark ground of the plate becomes the color itself.
im, a = load('caesar'); g = a.mean(2)
save('caesar', levels(g, .24, .80, 1.05), np.ones(g.shape), (205, 232, 1748, 2150))

# Alexander, Dutch, around 1600. Only the round picture without its frame.
im, a = load('alexander'); g = a.mean(2); h, w = g.shape
y, x = np.mgrid[:h, :w]; r = np.hypot(x - 903, y - 960)
save('alexander', levels(g, .26, .80), np.clip(782 - r, 0, 1), (903 - 784, 960 - 784, 903 + 784, 960 + 784))

# Genghis Khan, Clara Nargeot. The brightest channel ignores the hand coloring and keeps the engraved lines.
im, a = load('genghis'); k = im.width / 1000
figure = shape(im.size, k,
    [(300,73),(345,88),(402,143),(444,200),(474,262),(496,318),(476,320),(428,268),(382,212),(336,152)],
    [(474,58),(512,74),(548,130),(566,190),(576,260),(582,338),(560,334),(537,250),(512,180),(490,120)],
    [(514,186),(527,322),(497,322)],
    [(492,316),(540,316),(590,338),(620,372),(637,410),(622,432),(628,520),(632,620),(644,690),(702,726),(744,770),(776,824),(802,900),(815,982),(830,1058),(782,1032),(700,1058),(570,1074),(440,1058),(300,1028),(172,1020),(135,1036),(110,962),(103,915),(140,876),(168,828),(198,768),(238,722),(290,692),(334,676),(358,630),(378,570),(386,500),(390,442),(380,438),(383,400),(404,368),(440,334)])
v = a.max(2) * .72 + a.mean(2) * .28
feather = np.clip((blur(a.max(2) - a.min(2), 3) - .10) * 9, 0, 1) * (np.mgrid[:im.height, :im.width][0] < 372 * k)
figure = np.maximum(trim(1 - v, figure, 4), feather * figure)
save('genghis', levels(v, .27, .84), figure, (int(90*k), int(40*k), int(840*k), int(1078*k)))

# Qin Shi Huang, Korean album. It is a painting with flat color, so lines are added that follow the form.
im, a = load('qin'); k = im.width / 1000
body = shape(im.size, k,
    [(40,1290),(38,1022),(64,970),(84,900),(100,848),(150,794),(210,768),(266,750),(278,725),(303,690),(333,650),(346,632),(328,600),(314,560),(316,500),(328,460),(346,440),(352,340),(262,312),(262,300),(345,252),(480,288),(540,286),(566,308),(788,358),(784,380),(722,414),(700,410),(562,378),(566,418),(612,440),(642,478),(640,560),(648,622),(692,658),(732,700),(742,742),(728,792),(702,842),(762,918),(812,1000),(852,1080),(887,1170),(907,1230),(925,1290)])
beads = shape(im.size, k, [(244,520),(246,400),(256,314),(348,340),(340,480),(300,496)], [(700,612),(702,414),(724,416),(784,382),(784,574)]) * (1 - body)
v, tone = a.max(2), a.mean(2)
lines = levels(v, .30, .86)
wide = np.pad(body, ((0, 400), (0, 0)), mode='edge')  # the figure goes on below the picture, so no shading there
soft = blur(wide, 60)[:body.shape[0]]
yy, xx = np.mgrid[:v.shape[0], :v.shape[1]]
shade = np.clip(.95 * (1 - levels(blur(tone, 5), .30, .88)) + .62 * np.clip(1.25 - soft * 1.35, 0, 1), 0, 1)
phase = (yy + 150 * soft + 22 * np.sin(xx / 170)) / 7.4
wave = .5 + .5 * np.cos(2 * np.pi * phase)
hatch = np.clip((shade * 1.02 - wave) * 4 + .15, 0, 1) * (shade > .06)
light = lines * (1 - .92 * hatch)
drops = np.clip((1 - levels(v, .45, .84)) * 1.3, 0, 1) * beads
light = light * body + drops * (1 - body)
save('qin', light, np.maximum(body, beads * np.clip(drops * 3, 0, 1)), (int(30*k), int(236*k), int(935*k), int(1215*k)))
