"""Мокапы и гифки для README из снимков tools/shots/shots.mjs.

python3 tools/shots/compose.py папка-со-снимками docs/media
Нужны Pillow и ffmpeg.
"""
import os, sys, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
TEAL = (31, 211, 189)


def load(name):
    return Image.open(os.path.join(SRC, name + '.png')).convert('RGBA')


def rounded(img, r):
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, img.width - 1, img.height - 1), r, fill=255)
    out = img.copy()
    out.putalpha(m)
    return out


def drop(canvas, img, xy, blur=40, alpha=150, dy=24):
    sh = Image.new('RGBA', (img.width + blur * 4, img.height + blur * 4), (0, 0, 0, 0))
    a = img.split()[3].point(lambda v: v * alpha // 255)
    sh.paste((0, 0, 0, 255), (blur * 2, blur * 2), a)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(sh, (xy[0] - blur * 2, xy[1] - blur * 2 + dy))
    canvas.alpha_composite(img, xy)


def backdrop(w, h):
    """Тёмный графит с мягким бирюзовым свечением: читается и в светлой, и в тёмной теме GitHub."""
    bg = Image.new('RGBA', (w, h), (16, 16, 18, 255))
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(glow)
    d.ellipse((int(w * .55), int(-h * .35), int(w * 1.25), int(h * .65)), fill=TEAL + (70,))
    d.ellipse((int(-w * .25), int(h * .45), int(w * .45), int(h * 1.35)), fill=(120, 120, 140, 60))
    glow = glow.filter(ImageFilter.GaussianBlur(min(w, h) // 5))
    bg.alpha_composite(glow)
    return bg


def window(img, width):
    img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, img.width - 1, img.height - 1), max(8, width // 90), outline=(255, 255, 255, 40), width=2)
    return rounded(img, max(8, width // 90))


def status_bar(img):
    """Часы и батарея поверх отступа под вырез: снимки phone.mjs оставляют сверху 59 px, как на iPhone 15."""
    out = img.copy()
    top = round(img.height * 59 / 852)
    ink = (13, 13, 14, 255) if sum(img.getpixel((5, 5))[:3]) > 380 else (250, 250, 250, 255)
    d = ImageDraw.Draw(out)
    try:
        f = ImageFont.truetype('DejaVuSans-Bold.ttf', round(top * .3))
    except OSError:
        f = ImageFont.load_default()
    d.text((round(img.width * .14), round(top * .55)), '9:41', font=f, fill=ink, anchor='mm')
    x, y, bh = img.width - round(img.width * .08), round(top * .55), round(top * .2)
    d.rounded_rectangle((x - round(bh * 2.2), y - bh // 2, x, y + bh // 2), 6, outline=ink, width=4)
    d.rectangle((x - round(bh * 2.2) + 8, y - bh // 2 + 8, x - 8, y + bh // 2 - 8), fill=ink)
    return out


def phone(img, width):
    """Корпус телефона вокруг снимка 390×844."""
    img = status_bar(img)
    bez = round(width * .045)
    inner_w = width - 2 * bez
    scr = img.resize((inner_w, round(img.height * inner_w / img.width)), Image.LANCZOS)
    h = scr.height + 2 * bez
    body = Image.new('RGBA', (width, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)
    d.rounded_rectangle((0, 0, width - 1, h - 1), round(width * .16), fill=(10, 10, 11, 255), outline=(70, 70, 76, 255), width=3)
    body.alpha_composite(rounded(scr, round(width * .12)), (bez, bez))
    # Полоска «Домой» внизу экрана.
    hw, hy = round(width * .34), h - bez - round(width * .035)
    hc = (13, 13, 14, 255) if sum(scr.getpixel((scr.width // 2, scr.height - 4))[:3]) > 380 else (250, 250, 250, 255)
    d.rounded_rectangle(((width - hw) // 2, hy - 5, (width + hw) // 2, hy + 5), 5, fill=hc)
    iw, ih = round(width * .3), round(width * .085)
    d.rounded_rectangle(((width - iw) // 2, bez + round(width * .03), (width + iw) // 2, bez + round(width * .03) + ih), ih // 2, fill=(0, 0, 0, 255))
    return body


def save(img, name, w=None):
    if w and img.width > w:
        img = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
    p = os.path.join(OUT, name + '.png')
    img.save(p, optimize=True)
    print(name, img.size, os.path.getsize(p) // 1024, 'КБ')


# Главная картинка: окно программы и телефон рядом.
W, H = 2400, 1420
hero = backdrop(W, H)
drop(hero, window(load('review'), 1880), (110, 120), blur=50, alpha=170, dy=30)
ph = phone(load('phone-today'), 470)
drop(hero, ph, (W - ph.width - 90, H - ph.height - 70), blur=40, alpha=200)
save(hero, 'hero', 2400)

# Экраны программы: окно на том же фоне.
for name in ['today', 'review', 'library', 'openings', 'endings', 'progress', 'train', 'play']:
    try:
        img = load(name)
    except FileNotFoundError:
        continue
    pad = 70
    win = window(img, 1600)
    c = backdrop(win.width + 2 * pad, win.height + 2 * pad)
    drop(c, win, (pad, pad - 10), blur=30, alpha=160, dy=18)
    save(c, name, 1600)

# Светлая и тёмная тема: один экран, разрезанный наискосок.
a, b = load('today'), load('dark-today')
m = Image.new('L', a.size, 0)
ImageDraw.Draw(m).polygon([(a.width * .58, 0), (a.width, 0), (a.width, a.height), (a.width * .42, a.height)], fill=255)
mix = a.copy()
mix.paste(b, (0, 0), m)
ImageDraw.Draw(mix).line([(a.width * .58, 0), (a.width * .42, a.height)], fill=TEAL + (255,), width=6)
pad = 70
win = window(mix, 1600)
c = backdrop(win.width + 2 * pad, win.height + 2 * pad)
drop(c, win, (pad, pad - 10), blur=30, alpha=160, dy=18)
save(c, 'themes', 1600)

# Телефоны: разбор, «Сегодня» и меню «Ещё».
p1, p2, p3 = phone(load('phone-review'), 500), phone(load('phone-today'), 500), phone(load('phone-more'), 500)
c = backdrop(3 * 500 + 2 * 70 + 2 * 90, p1.height + 160)
for i, ph in enumerate([p2, p1, p3]):
    drop(c, ph, (90 + i * (ph.width + 70), 80), blur=36, alpha=200)
save(c, 'phone', 1600)
p1, p2 = phone(load('phone-dark-today'), 500), phone(load('phone-dark-review'), 500)
c = backdrop(1200, p1.height + 160)
drop(c, p1, (70, 80), blur=36, alpha=200)
drop(c, p2, (1200 - 70 - p2.width, 80), blur=36, alpha=200)
save(c, 'phone-dark', 1200)


# Гифки из кадров с временем в имени.
def gif(film, name, width=1100, fps=15):
    d = os.path.join(SRC, 'film-' + film)
    fr = sorted(f for f in os.listdir(d) if f.endswith('.jpg'))
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as t:
        for i, f in enumerate(fr):
            nxt = int(fr[i + 1][:-4]) if i + 1 < len(fr) else int(f[:-4]) + 1500
            t.write(f"file '{os.path.abspath(os.path.join(d, f))}'\nduration {max(1, nxt - int(f[:-4])) / 1000:.3f}\n")
        t.write(f"file '{os.path.abspath(os.path.join(d, fr[-1]))}'\n")
    out = os.path.join(OUT, name + '.gif')
    vf = f'fps={fps},scale={width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', t.name, '-vf', vf, '-loop', '0', out], check=True)
    print(name, len(fr), 'кадров', os.path.getsize(out) // 1024, 'КБ')


gif('review', 'review')


# Обход экранов из снимков: каждый экран держится две секунды и плавно сменяется следующим.
def tour(names, name, width=1000, hold=2.2, fade=2, step=.08):
    frames = [load(n).convert('RGB').resize((width, round(1800 * width / 2880)), Image.LANCZOS) for n in names]
    with tempfile.TemporaryDirectory() as t:
        lst, k = [], 0
        for i, a in enumerate(frames):
            b = frames[(i + 1) % len(frames)]
            seq = [(a, hold)] + [(Image.blend(a, b, j / (fade + 1)), step) for j in range(1, fade + 1)]
            for im, dur in seq:
                im.save(f'{t}/{k:04d}.png'); lst.append(f"file '{t}/{k:04d}.png'\nduration {dur}"); k += 1
        lst.append(f"file '{t}/0000.png'")
        open(f'{t}/list.txt', 'w').write('\n'.join(lst) + '\n')
        out = os.path.join(OUT, name + '.gif')
        vf = 'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=5'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{t}/list.txt', '-vf', vf, '-vsync', 'vfr', '-loop', '0', out], check=True)
    print(name, k, 'кадров', os.path.getsize(out) // 1024, 'КБ')


tour(['today', 'review', 'openings', 'train', 'endings', 'progress'], 'tour')
