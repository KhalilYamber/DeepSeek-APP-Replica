"""Generate DS Echo launcher icons and splash screens from one source image.

Usage:
  python tools/gen-icons.py --source tools/icon-source.jpg

The source is the rounded blue tile with the white whale tail. The script
removes the surrounding black border, fills the rounded corners with the tile
blue, then emits:

  res/mipmap-*/ic_launcher.png           legacy square icon
  res/mipmap-*/ic_launcher_round.png     legacy round icon
  res/mipmap-*/ic_launcher_foreground.png adaptive foreground (transparent)
  res/drawable*/splash.png               splash screens
  screenshots/icon-preview.png           human preview

Requires Pillow and numpy (both ship with the DSH runtime).
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
BLUE = (47, 133, 252)
ICON_DP = 48
FOREGROUND_DP = 108
FOREGROUND_MASTER = FOREGROUND_DP * 8
CORNER_RATIO = 0.16

DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}

SPLASH = {
    "drawable": (480, 320),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
}


def crop_black_border(image: Image.Image) -> Image.Image:
    arr = np.asarray(image.convert("RGB")).astype(np.int16)
    mask = arr.sum(axis=2) > 45
    ys, xs = np.where(mask)
    return image.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def square(image: Image.Image) -> Image.Image:
    width, height = image.size
    side = max(width, height)
    canvas = Image.new("RGB", (side, side), BLUE)
    canvas.paste(image, ((side - width) // 2, (side - height) // 2))
    return canvas


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


def circle_mask(size: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
    return mask


def fill_corners(tile: Image.Image) -> Image.Image:
    """The rounded tile has black outside its corners; paint those blue."""
    arr = np.asarray(tile.convert("RGB")).copy()
    dark = arr.sum(axis=2) < 160
    arr[dark] = BLUE
    size = tile.size[0]
    outside = np.asarray(rounded_mask(size, round(size * 0.18))) == 0
    arr[outside] = BLUE
    return Image.fromarray(arr, "RGB")


def extract_subject(tile: Image.Image) -> Image.Image:
    """White/light subject on blue -> RGBA, alpha from pixel lightness."""
    arr = np.asarray(tile.convert("RGB")).astype(np.float32)
    red, green, blue = arr[..., 0], arr[..., 1], arr[..., 2]
    blue_background = (blue - red > 60) & (blue - green > 20) & (red < 140)
    lightness = arr.min(axis=2)
    alpha = np.clip((lightness - 40.0) / 150.0, 0.0, 1.0)
    alpha[blue_background] = 0.0
    soft = Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(
        ImageFilter.GaussianBlur(0.35)
    )
    rgba = tile.convert("RGBA")
    rgba.putalpha(soft)
    return rgba


def fit(image: Image.Image, box: int, ratio: float = 1.0) -> Image.Image:
    width, height = image.size
    scale = min(box * ratio / width, box * ratio / height)
    return image.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.LANCZOS)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default=str(ROOT / "tools/icon-source.jpg"))
    args = parser.parse_args()

    source = Image.open(args.source).convert("RGB")
    tile = fill_corners(square(crop_black_border(source)))
    side = tile.size[0]

    subject = extract_subject(tile)
    # Render the foreground once at 8x the mdpi canvas, then downscale. Building
    # it at 108 first and enlarging it to 432 blurs the whale by 4.5x.
    master = FOREGROUND_MASTER
    subject_master = fit(subject, round(master * 0.86))
    foreground_master = Image.new("RGBA", (master, master), (0, 0, 0, 0))
    offset = (
        (master - subject_master.size[0]) // 2,
        (master - subject_master.size[1]) // 2,
    )
    # alpha_composite, not paste(..., subject_master): pasting an RGBA image with
    # itself as mask premultiplies RGB and squares alpha, washing out the ripples.
    foreground_master.alpha_composite(subject_master, offset)

    # Self-check: compositing onto a transparent canvas must keep source alpha.
    # A regressed paste(..., self) squares it, and this assertion stops the build.
    source_alpha = subject_master.getchannel("A")
    merged_alpha = foreground_master.getchannel("A")
    max_diff = 0
    for y in range(0, subject_master.height, 8):
        for x in range(0, subject_master.width, 8):
            alpha = source_alpha.getpixel((x, y))
            if alpha > 128:
                max_diff = max(
                    max_diff,
                    abs(alpha - merged_alpha.getpixel((x + offset[0], y + offset[1]))),
                )
    assert max_diff <= 2, f"前景 alpha 合成异常：{max_diff}"

    round_tile = tile.copy()
    round_tile.putalpha(circle_mask(side))

    for name, scale in DENSITIES.items():
        folder = RES / f"mipmap-{name}"
        folder.mkdir(parents=True, exist_ok=True)
        px = round(ICON_DP * scale)
        tile.resize((px, px), Image.LANCZOS).save(folder / "ic_launcher.png", optimize=True)
        round_tile.resize((px, px), Image.LANCZOS).save(
            folder / "ic_launcher_round.png", optimize=True
        )
        fg_px = round(FOREGROUND_DP * scale)
        foreground_master.resize((fg_px, fg_px), Image.LANCZOS).save(
            folder / "ic_launcher_foreground.png", optimize=True
        )

    for folder_name, (width, height) in SPLASH.items():
        folder = RES / folder_name
        folder.mkdir(parents=True, exist_ok=True)
        canvas = Image.new("RGB", (width, height), BLUE)
        target = round(min(width, height) * 0.52)
        mark = fit(subject, target)
        canvas.paste(mark, ((width - mark.size[0]) // 2, (height - mark.size[1]) // 2), mark)
        canvas.save(folder / "splash.png", optimize=True)

    preview = Image.new("RGB", (1120, 420), (245, 246, 248))
    preview.paste(tile.resize((256, 256), Image.LANCZOS), (76, 82))
    preview.paste(round_tile.resize((256, 256), Image.LANCZOS), (432, 82), round_tile.resize((256, 256), Image.LANCZOS))
    splash_preview = Image.new("RGB", (300, 256), BLUE)
    mark = fit(subject, 120)
    splash_preview.paste(mark, ((300 - mark.size[0]) // 2, (256 - mark.size[1]) // 2), mark)
    preview.paste(splash_preview, (788, 82))
    shots = ROOT / "screenshots"
    shots.mkdir(parents=True, exist_ok=True)
    preview.save(shots / "icon-preview.png", optimize=True)
    print("generated:", RES)
    print("preview:", shots / "icon-preview.png")


if __name__ == "__main__":
    main()
