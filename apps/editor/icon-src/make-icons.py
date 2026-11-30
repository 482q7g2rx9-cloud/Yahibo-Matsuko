# アプリのアイコンを作り直す：icon-src/icon-original.png（四隅が黒い正方形の画像）から、
#  - icon-rounded.png：角を透明にした版（デスクトップ版・ファビコン・書類アイコン）
#  - icon-full.png：四隅までグラデーションを伸ばした版（iPad・iPhone のホーム画面。iOS が角を丸める）
#  - public-web/：ホーム画面のアイコン・PWA のアイコン
#  - web.html：ファビコンとホーム画面のアイコン（data:）
# このあと npx tauri icon icon-src/icon-rounded.png -o src-tauri/icons（android・ios のフォルダーは消す）と、
# python3 icon-src/make-document.py を実行する
import base64, io, re
from PIL import Image

src = Image.open('icon-src/icon-original.png').convert('RGBA')
W, H = src.size
px = src.load()
# 青・白はどちらも青の値が 255 なので、青の値を不透明度にして、黒と混ざった縁の色を戻す
out = Image.new('RGBA', (W, H))
po = out.load()
for y in range(H):
    for x in range(W):
        r, g, b, a = px[x, y]
        al = b / 255.0
        po[x, y] = (0, 0, 0, 0) if al <= 0.004 else (min(255, round(r / al)), min(255, round(g / al)), min(255, round(b / al)), round(al * 255))
out.save('icon-src/icon-rounded.png')
avg = lambda L: tuple(round(sum(c[i] for c in L) / len(L)) for i in range(3))
c0 = avg([px[W // 2, y] for y in range(40, 60)])
c1 = avg([px[W // 2, y] for y in range(H - 60, H - 40)])
full = Image.new('RGBA', (W, H))
fp = full.load()
for y in range(H):
    t = min(1, max(0, (y - 40) / (H - 90)))
    col = tuple(round(c0[i] + (c1[i] - c0[i]) * t) for i in range(3))
    for x in range(W):
        fp[x, y] = col + (255,)
full.alpha_composite(out)
full.save('icon-src/icon-full.png')

rs = lambda im, s: im.resize((s, s), Image.LANCZOS)
for name, im, s in [('apple-touch-icon.png', full, 180), ('icon-192.png', full, 192), ('icon-512.png', full, 512), ('favicon-32.png', out, 32)]:
    rs(im, s).save('public-web/' + name, optimize=True)
# Android の丸く切り取るアイコン：背景のグラデーションに、白い M を 80% の大きさで
g = rs(full, 512).convert('RGB')
bg = Image.new('RGB', (512, 512))
bp, gp = bg.load(), g.load()
for y in range(512):
    for x in range(512):
        bp[x, y] = gp[4, y]
m = rs(full, 410).convert('RGB')
bg.paste(Image.new('RGB', (410, 410), (255, 255, 255)), (51, 51), m.split()[0].point(lambda v: max(0, min(255, (v - 40) * 255 // 215))))
bg.save('public-web/icon-maskable-512.png', optimize=True)

def b64(im, s):
    b = io.BytesIO()
    rs(im, s).save(b, 'PNG', optimize=True)
    return base64.b64encode(b.getvalue()).decode()
html = open('web.html', encoding='utf-8').read()
html = re.sub(r'(<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,)[^"]*', lambda m_: m_.group(1) + b64(out, 32), html)
html = re.sub(r'(<link rel="icon" type="image/png" sizes="64x64" href="data:image/png;base64,)[^"]*', lambda m_: m_.group(1) + b64(out, 64), html)
html = re.sub(r'(<link rel="apple-touch-icon" sizes="180x180" href="data:image/png;base64,)[^"]*', lambda m_: m_.group(1) + b64(full, 180), html)
open('web.html', 'w', encoding='utf-8').write(html)
print('ok', c0, c1)
