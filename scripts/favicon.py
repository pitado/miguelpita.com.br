"""Gera os ícones do site (favicon.ico, apple-touch-icon e ícones do manifest).

Uso:
  python3 scripts/favicon.py                   # placeholder: "M" branco no quadrado preto
  python3 scripts/favicon.py caminho/logo.png  # a partir do logo (de preferência quadrado, 512px+)
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"


def placeholder(size=1024):
    img = Image.new("RGBA", (size, size), "#000")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, int(size * 0.78))
    left, top, right, bottom = draw.textbbox((0, 0), "M", font=font)
    x = (size - (right - left)) / 2 - left
    y = (size - (bottom - top)) / 2 - top
    draw.text((x, y), "M", font=font, fill="#fff")
    return img


def square(img):
    img = img.convert("RGBA")
    side = max(img.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return canvas


def main():
    src = square(Image.open(sys.argv[1])) if len(sys.argv) > 1 else placeholder()

    def resize(n):
        return src.resize((n, n), Image.LANCZOS)

    resize(48).save(ROOT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    resize(32).save(ROOT / "favicon-32.png")
    # iOS não lida bem com transparência: fundo branco.
    apple = Image.new("RGBA", (180, 180), "#fff")
    apple.alpha_composite(resize(180))
    apple.convert("RGB").save(ROOT / "apple-touch-icon.png")
    resize(192).save(ROOT / "icon-192.png")
    resize(512).save(ROOT / "icon-512.png")
    print("ícones gerados em", ROOT)


if __name__ == "__main__":
    main()
