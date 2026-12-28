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


ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')


def golos(size, weight=600):
    """Шрифт программы (Golos Text) для часов в строке состояния."""
    f = ImageFont.truetype(os.path.join(ROOT, 'web', 'fonts', 'golos-text-latin-wght-normal.woff2'), size)
    try:
        f.set_variation_by_axes([weight])
    except (OSError, AttributeError):
        pass
    return f


def status_bar(img):
    """Строка состояния iPhone поверх отступа под вырез: снимки phone.mjs оставляют сверху 59 pt, как у iPhone 15.
    Размеры в точках iPhone, k — сколько пикселей в точке."""
    out = img.copy()
    k = img.width / 393
    ink = (13, 13, 14, 255) if sum(img.getpixel((5, 5))[:3]) > 380 else (250, 250, 250, 255)
    d = ImageDraw.Draw(out)
    cy = round(29.5 * k)  # середина «островка» по высоте
    d.text((round(76 * k), cy), '9:41', font=golos(round(17 * k)), fill=ink, anchor='mm')
    # Связь: четыре столбика.
    x = round(290 * k)
    for i, h in enumerate((4, 6.5, 9, 11.5)):
        x0 = x + round(i * 4.6 * k)
        d.rounded_rectangle((x0, cy + round(5.5 * k) - round(h * k), x0 + round(3 * k), cy + round(5.5 * k)), round(.8 * k), fill=ink)
    # Wi-Fi: три дуги и точка.
    wx, wy = round(322 * k), cy + round(5 * k)
    for r in (12.5, 8.5, 4.5):
        rr = round(r * k)
        d.arc((wx - rr, wy - rr, wx + rr, wy + rr), 225, 315, fill=ink, width=round(2.2 * k))
    d.ellipse((wx - round(1.6 * k), wy - round(2.6 * k), wx + round(1.6 * k), wy + round(.6 * k)), fill=ink)
    # Батарея с выступом.
    bx = round(343 * k)
    d.rounded_rectangle((bx, cy - round(6 * k), bx + round(25 * k), cy + round(6 * k)), round(3.5 * k), outline=ink[:3] + (110,), width=max(2, round(1 * k)))
    d.rounded_rectangle((bx + round(2 * k), cy - round(4 * k), bx + round(23 * k), cy + round(4 * k)), round(2 * k), fill=ink)
    d.rounded_rectangle((bx + round(26.3 * k), cy - round(2 * k), bx + round(27.8 * k), cy + round(2 * k)), round(1 * k), fill=ink[:3] + (110,))
    # Полоска «Домой».
    hw, hy = round(134 * k), img.height - round(8 * k)
    hc = (13, 13, 14, 255) if sum(img.getpixel((img.width // 2, img.height - 3))[:3]) > 380 else (250, 250, 250, 255)
    d.rounded_rectangle(((img.width - hw) // 2, hy - round(5 * k), (img.width + hw) // 2, hy), round(2.5 * k), fill=hc)
    return out


def phone(img, width):
    """iPhone 15 Pro вокруг снимка 393×852 pt: титановая рамка, чёрная окантовка, «островок» и боковые кнопки.
    Пропорции корпуса 70,6 × 146,6 мм; кнопки выступают за корпус, поэтому холст чуть шире."""
    scr_w = round(width * .905)
    k = scr_w / 393
    scr = status_bar(img).resize((scr_w, round(852 * k)), Image.LANCZOS)
    rim, bez = max(3, round(width * .012)), round((width - scr_w) / 2) - max(3, round(width * .012))
    h = scr.height + 2 * (rim + bez)
    bw = max(3, round(width * .008))  # насколько кнопки выступают
    body = Image.new('RGBA', (width + 2 * bw, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)
    r_scr = round(55 * k)
    r_body = r_scr + rim + bez
    ti, ti_dark = (128, 128, 133, 255), (72, 72, 77, 255)
    # Кнопки: слева действие и громкость, справа питание.
    for y0, y1 in ((.17, .205), (.255, .315), (.335, .395)):
        d.rounded_rectangle((0, round(h * y0), bw + 4, round(h * y1)), bw, fill=ti_dark)
    d.rounded_rectangle((width + bw - 4, round(h * .27), width + 2 * bw, round(h * .37)), bw, fill=ti_dark)
    # Корпус: титан с бликом по краю, внутри чёрная окантовка и экран.
    d.rounded_rectangle((bw, 0, bw + width - 1, h - 1), r_body, fill=ti)
    d.rounded_rectangle((bw + 1, 1, bw + width - 2, h - 2), r_body - 1, outline=(190, 190, 196, 255), width=1)
    d.rounded_rectangle((bw + rim, rim, bw + width - 1 - rim, h - 1 - rim), r_body - rim, fill=(8, 8, 9, 255))
    body.alpha_composite(rounded(scr, r_scr), (bw + rim + bez, rim + bez))
    # «Островок»: 126 × 37 pt, 11 pt от верха экрана.
    iw, ih, top = round(126 * k), round(37 * k), rim + bez + round(11 * k)
    cx = bw + width // 2
    d.rounded_rectangle((cx - iw // 2, top, cx + iw // 2, top + ih), ih // 2, fill=(0, 0, 0, 255))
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

# Телефоны: «Сегодня», разбор в центре и чуть крупнее, «Прогресс».
mid, side = phone(load('phone-review'), 560), [phone(load(n), 500) for n in ('phone-today', 'phone-progress')]
W2 = 1900
c = backdrop(W2, mid.height + 200)
drop(c, side[0], (150, 150), blur=40, alpha=190)
drop(c, side[1], (W2 - 150 - side[1].width, 150), blur=40, alpha=190)
drop(c, mid, ((W2 - mid.width) // 2, 80), blur=50, alpha=220, dy=30)
save(c, 'phone', 1800)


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
