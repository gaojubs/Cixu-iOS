"""Makes the pictures behind the pages from the square wallpapers.

  <id>-tall.webp          the picture of the home page, as tall as a phone
  <id>-day / -night.webp  the same picture behind text: soft, and with so little
                          difference between light and dark that text stays
                          readable everywhere. Its colours and shapes remain.

Usage: python3 scripts/build-wallpapers.py   (needs Pillow, NumPy and cwebp)
"""
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

FOLDER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'wallpapers')
W, H = 1254, 2724            # 440 by 956 points
PT = W / 440
# Enlargement, the point of the photo that stays in the middle, and how much of
# the sky or the water is added above, so the deck button clears the subject.
PHOTOS = {
    'tide': dict(zoom=1.22, focus=.46, top=34),
    'dawn': dict(zoom=1.20, focus=.60, top=62),
    'frost': dict(zoom=1.20, focus=.42, top=66),
    'iris': dict(zoom=1.16, focus=.56, top=26),
}
# How colourful the soft pictures are, by day and at night. Orange that is
# dark turns brown, so the clouds become rather pink at night.
COLOR = {
    'ice': (dict(most=.050), dict(most=.060)),
    'tide': (dict(most=.034), dict(most=.050)),
    'dawn': (dict(most=.044), dict(most=.056, warm=.5)),
    'frost': (dict(most=.042), dict(most=.056)),
    'iris': (dict(most=.044), dict(most=.060)),
}
DAY = (.875, .972)           # lightness (OKLab) from the darkest to the brightest part
NIGHT = (.215, .37)


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def encoded(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566],
               [.0883024619, .2817188376, .6299787005]])
M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099],
               [.0259040371, .7827717662, -.8086757660]])


def to_lab(rgb):
    return np.cbrt(linear(rgb) @ M1.T) @ M2.T


def to_rgb(lab):
    return (lab @ np.linalg.inv(M2).T) ** 3 @ np.linalg.inv(M1).T


def blurred(a, sigma):
    """A blur without dark edges, on a float picture."""
    n = int(sigma * 3) + 1
    kernel = np.exp(-.5 * (np.arange(-n, n + 1) / sigma) ** 2)
    kernel /= kernel.sum()
    for axis in (0, 1):
        size = a.shape[axis]
        wide = np.pad(np.moveaxis(a, axis, 0), ((n, n), (0, 0), (0, 0)), mode='reflect')
        length = wide.shape[0] + 2 * n
        done = np.fft.irfft(np.fft.rfft(wide, length, axis=0) * np.fft.rfft(kernel, length)[:, None, None], length, axis=0)
        a = np.moveaxis(done[2 * n:2 * n + size], 0, axis).astype('float32')
    return a


def tall(photo, zoom, focus, top):
    size = round(W * zoom)
    photo = photo.resize((size, size), Image.LANCZOS)
    left = int(np.clip(focus * size - W / 2, 0, size - W))
    a = np.asarray(photo.crop((left, 0, left + W, size)), 'float32') / 255
    above = round(top * PT)
    below = H - above - size
    # Water, mist and sky go on beyond the edge as in a mirror, softer and softer.
    canvas = np.concatenate([a[:above][::-1], a, a[-below:][::-1]])
    soft, softer = blurred(canvas, 26), blurred(canvas, 110)
    y = np.arange(H, dtype='float32')
    edge = above + size
    first = np.clip(np.maximum((above - y) / max(above, 1), (y - edge + 260) / 420), 0, 1)[:, None, None]
    second = np.clip((y - edge) / 520, 0, 1)[:, None, None]
    mixed = canvas * (1 - first) + soft * first
    return mixed * (1 - second) + softer * second


def quiet(a, low, high, most, warm=1.):
    """The same picture for behind text: a narrow range of lightness, but its own colours."""
    small = np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).resize((660, 1434), Image.LANCZOS), 'float32') / 255
    lab = to_lab(blurred(small, 8))
    light = lab[..., 0]
    a0, a1 = np.percentile(light, 1.5), np.percentile(light, 98.5)
    t = np.clip((light - a0) / max(a1 - a0, .12), 0, 1)
    t = (t * t * (3 - 2 * t) + t) / 2
    color = lab[..., 1:] * [1, warm]
    amount = np.hypot(color[..., 0], color[..., 1])[..., None]
    color = color * np.minimum(.9, most / np.maximum(amount, 1e-6))
    light = (low + (high - low) * t)[..., None]
    # Where a screen has no such colour, take a paler one of the same hue.
    least, best = np.zeros_like(light), np.ones_like(light)
    for _ in range(9):
        middle = (least + best) / 2
        rgb = to_rgb(np.concatenate([light, color * middle], -1))
        fits = ((rgb >= 0) & (rgb <= 1)).all(-1, keepdims=True)
        least, best = np.where(fits, middle, least), np.where(fits, best, middle)
    rgb = encoded(to_rgb(np.concatenate([light, color * least], -1)))
    # A little noise keeps the wide, faint gradients free of steps.
    return np.clip(rgb + np.random.default_rng(7).normal(0, .9 / 255, rgb.shape[:2])[..., None], 0, 1)


def save(a, name, quality):
    with tempfile.NamedTemporaryFile(suffix='.png') as file:
        Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).save(file.name)
        subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-m', '6', '-sharp_yuv', file.name, '-o',
                        os.path.join(FOLDER, name + '.webp')], check=True)


def ice(dark):
    """The drawn wallpaper: light in a wave of ice, with the colours of day or night."""
    y, x = np.mgrid[0:H, 0:W].astype('float32')
    x, y = x / W * 402, y / H * 874
    hexed = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], 'float32') / 255
    pick = lambda day, night: hexed(night if dark else day)

    def ramp(t, stops):
        """Colour and opacity along a gradient."""
        at = [s[0] for s in stops]
        color = np.stack([np.interp(t, at, [s[1][i] for s in stops]) for i in range(3)], -1)
        return color, np.interp(t, at, [s[2] for s in stops])[..., None]

    def over(base, layer, mask=1., strength=1.):
        color, alpha = layer
        alpha = alpha * strength * (mask if np.isscalar(mask) else mask[..., None])
        return base * (1 - alpha) + color * alpha

    def glow(cx, cy, rx, ry, angle=0.):
        r = np.deg2rad(angle)
        dx, dy = x - cx, y - cy
        return np.hypot((dx * np.cos(r) + dy * np.sin(r)) / rx, (-dx * np.sin(r) + dy * np.cos(r)) / ry)

    # The sky, all the way down.
    t = np.clip((x / 402 * .9 * 402 + y * .87) / (402 * .9 + 700 * .87), 0, 1)
    base, _ = ramp(t, [(0, pick('#a9d6fa', '#2f5685'), 1), (.34, pick('#d9f3ff', '#2a5270'), 1),
                       (.6, pick('#c6d8ff', '#34497a'), 1), (.82, pick('#d6e6ff', '#2c4266'), 1),
                       (1, pick('#c4dcfb', '#2b476f'), 1)])
    base = over(base, ramp(glow(118, 214, 300, 190), [(0, pick('#489ef3', '#3072bb'), .84), (.66, pick('#5bbcfb', '#348bd3'), .46), (1, pick('#92d3ff', '#4184ca'), 0)]))
    base = over(base, ramp(glow(330, 520, 260, 210), [(0, pick('#8fb4ff', '#4668b8'), .55), (1, pick('#b9ccff', '#40609f'), 0)]))
    glint = [(0, pick('#ffffff', '#87eaff'), .57 if dark else .92), (.42, pick('#edffff', '#71dcff'), .25 if dark else .61), (1, pick('#ccffff', '#8ad6ff'), 0)]
    base = over(base, ramp(glow(82, 156, 244, 68, -27), glint), strength=.63)

    # The edge of the wave: two cubic curves, as heights over x.
    def curve(points):
        s = np.linspace(0, 1, 400)[:, None]
        rows = [(1 - s) ** 3 * p[0] + 3 * (1 - s) ** 2 * s * p[1] + 3 * (1 - s) * s ** 2 * p[2] + s ** 3 * p[3]
                for p in (np.array(q, 'float64') for q in points)]
        line = np.concatenate(rows)
        order = np.argsort(line[:, 0], kind='stable')
        return np.interp(x[0], line[order, 0], line[order, 1])[None, :]
    upper = curve([[(-40, 335), (77, 347), (135, 296), (206, 209)], [(206, 209), (265, 137), (289, 63), (440, 44)]])
    lower = curve([[(-40, 360), (88, 362), (123, 312), (209, 241)], [(209, 241), (305, 162), (332, 72), (440, 55)]])
    inner = curve([[(-16, 349), (136, 364), (224, 224), (283, 152)], [(283, 152), (317, 114), (335, 84), (420, 58)]])
    outer = curve([[(-16, 349), (145, 350), (239, 189), (278, 145)], [(278, 145), (319, 99), (340, 74), (420, 58)]])
    # Edges as wide as one pixel, whatever the slope.
    slope = lambda line: np.sqrt(1 + np.gradient(line[0], x[0]) ** 2)[None, :]
    step = 402 / W
    side = lambda line: np.clip((y - line) / slope(line) / step + .5, 0, 1)
    above_wave = 1 - side(upper)
    base = over(base, ramp(np.clip((x / 402 * .57 + y / 335 * .8) / 1.2, 0, 1), [(0, pick('#ffffff', '#a6d6ff'), .06), (.35, pick('#ecffff', '#9fecff'), .38), (.61, pick('#fcffff', '#87cfff'), .06), (.81, pick('#85aaff', '#4f78d9'), .35), (1, pick('#8badff', '#5979ca'), 0)]), above_wave)
    base = over(base, ramp(glow(260, 129, 146, 44, -43), glint))
    band = side(upper) * (1 - side(lower))
    across = np.clip((y - upper) / np.maximum(lower - upper, 1), 0, 1)
    base = over(base, ramp(np.clip(x / 402 * .55 + across * .45, 0, 1), [(0, pick('#689def', '#478dda'), .3), (.37, pick('#508bdf', '#2961bc'), .5), (.49, pick('#8deaff', '#68dbf2'), .67), (.6, pick('#faffff', '#bae3ff'), .62), (.82, pick('#99afff', '#7998f4'), .3), (1, pick('#c9d8ff', '#6f8fe0'), .12)]), band)
    base = over(base, ramp(glow(264, 212, 170, 22, -45), glint), strength=.64)
    rim = [(0, hexed('#ffffff'), .25), (.39, hexed('#ffffff'), .94), (.59, hexed('#daf9ff'), .4), (.85, hexed('#ffffff'), 1), (1, hexed('#ffffff'), .4)]
    top_, low_ = np.minimum(inner, outer), np.maximum(inner, outer)
    base = over(base, ramp(x / 402, rim), side(top_) * (1 - side(low_)), .34 if dark else .55)
    distance = np.abs(y - upper) / slope(upper)
    return over(base, ramp(x / 402, rim), np.clip((1.1 - distance) / step * .5, 0, 1))


def main():
    names = sys.argv[1:] or ['ice', *PHOTOS]
    for name in names:
        if name == 'ice':
            day, night = ice(False), ice(True)
            save(day, 'ice-tall', 88)
            save(night, 'ice-tall-night', 88)
        else:
            day = night = tall(Image.open(os.path.join(FOLDER, name + '.webp')).convert('RGB'), **PHOTOS[name])
            save(day, name + '-tall', 80)
        save(quiet(day, *DAY, **COLOR[name][0]), name + '-day', 92)
        save(quiet(night, *NIGHT, **COLOR[name][1]), name + '-night', 92)


if __name__ == '__main__':
    main()
