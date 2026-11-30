# .matsuko（プロジェクトファイル）の書類アイコンを作る：書類の形（黒）＋アプリのアイコン＋「MATSUKO」の帯
# 使い方：python3 icon-src/make-document.py [アプリのアイコン（角が透明な PNG）] [出力]
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

app_path = sys.argv[1] if len(sys.argv) > 1 else 'icon-src/icon-rounded.png'
out_path = sys.argv[2] if len(sys.argv) > 2 else 'icon-src/document.png'
# 書類の地は黒、折り返した角と縁は少し明るいグレー（暗い背景でも形が分かるように）
PAGE, FOLD, LINE, BAND = (24, 24, 28, 255), (72, 74, 82, 255), (96, 99, 108, 255), (0, 88, 255, 255)
S = 1024
im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
L, T, R, B = 170, 60, 854, 964
fold, rad = 170, 40
page = Image.new('L', (S, S), 0)
d = ImageDraw.Draw(page)
d.rounded_rectangle([L, T, R, B], radius=rad, fill=255)
d.polygon([(R - fold, T - 2), (R + 2, T - 2), (R + 2, T + fold)], fill=0)
# 影
sh = page.filter(ImageFilter.GaussianBlur(18))
shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
shadow.putalpha(sh.point(lambda v: int(v * 0.28)))
shadow = shadow.transform((S, S), Image.AFFINE, (1, 0, 0, 0, 1, -10))
im.alpha_composite(shadow)
im.paste(Image.new('RGBA', (S, S), PAGE), (0, 0), page)
bd = ImageDraw.Draw(im)
bd.rounded_rectangle([L, T, R, B], radius=rad, outline=LINE, width=6)
# 折り返した角
bd.polygon([(R - fold, T), (R - fold, T + fold - rad // 2), (R - fold + rad // 2, T + fold), (R, T + fold)], fill=FOLD)
bd.line([(R - fold, T), (R, T + fold)], fill=LINE, width=6)
cut = Image.new('L', (S, S), 0)
ImageDraw.Draw(cut).polygon([(R - fold + 3, T - 10), (R + 12, T - 10), (R + 12, T + fold - 3)], fill=255)
im.paste((0, 0, 0, 0), (0, 0), cut)
# アプリのアイコンと帯
app = Image.open(app_path).convert('RGBA').resize((430, 430), Image.LANCZOS)
im.alpha_composite(app, ((S - 430) // 2, 330))
bd.rounded_rectangle([L + 70, 800, R - 70, 880], radius=40, fill=BAND)
f = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 58)
t = 'MATSUKO'
bd.text(((S - bd.textlength(t, font=f)) / 2, 840), t, font=f, fill=(255, 255, 255, 255), anchor='lm')
im.save(out_path)
