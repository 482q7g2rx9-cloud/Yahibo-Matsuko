# インストーラーの絵を作る（アイコンを変えたら、make-icons.py のあとに実行する）
#  - Windows（NSIS）：はじめ・終わりの画面の左の絵（164×314）と、途中の画面の上の絵（150×57）。BMP
#  - Mac（DMG）：ウインドウの背景（660×400）。アプリのアイコンを左、アプリケーションのフォルダーを右に置く
from PIL import Image, ImageDraw, ImageFont

app = Image.open('icon-src/icon-rounded.png').convert('RGBA')
full = Image.open('icon-src/icon-full.png').convert('RGB')
bold = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', s)
rs = lambda im, s: im.resize((s, s), Image.LANCZOS)
c0, c1 = full.getpixel((4, 60)), full.getpixel((4, full.height - 60))

def grad(w, h):
    g = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(g)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(round(c0[i] + (c1[i] - c0[i]) * t) for i in range(3)))
    return g

# はじめ・終わりの画面の左の絵：青いグラデーションに、白い M と名前
side = grad(164, 314)
# 白い M だけ（赤の値は、青の地で小さく、白で 255）
m = rs(full, 150).split()[0].point(lambda v: max(0, min(255, (v - 40) * 255 // 215)))
side.paste(Image.new('RGB', (150, 150), (255, 255, 255)), (7, 55), m)
d = ImageDraw.Draw(side)
for i, t in enumerate(['Matsuko', 'Editor']):
    f = bold(22)
    d.text(((164 - d.textlength(t, font=f)) / 2, 212 + i * 28), t, font=f, fill=(255, 255, 255))
side.save('src-tauri/installer/sidebar.bmp')

# 途中の画面の上の絵：白地の右にアイコン
head = Image.new('RGBA', (150, 57), (255, 255, 255, 255))
head.alpha_composite(rs(app, 45), (150 - 45 - 8, 6))
head.convert('RGB').save('src-tauri/installer/header.bmp')

# Mac のインストーラー（DMG）の背景：明るいグレーに、アプリの位置（左）からフォルダーの位置（右）への矢印と、名前
bg = Image.new('RGB', (660, 400), (242, 244, 248))
d = ImageDraw.Draw(bg)
f = bold(26)
t = 'Matsuko Editor'
d.text(((660 - d.textlength(t, font=f)) / 2, 44), t, font=f, fill=(30, 34, 44))
y = 210
d.line([(270, y), (380, y)], fill=(150, 158, 172), width=6)
d.polygon([(380, y - 16), (404, y), (380, y + 16)], fill=(150, 158, 172))
bg.save('src-tauri/installer/dmg-background.png')
print('ok')
