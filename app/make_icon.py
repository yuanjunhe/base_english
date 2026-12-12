# -*- coding: utf-8 -*-
# app/make_icon.py —— 生成 PWA 图标（512×512，纯绘制不依赖外部图片）
# 运行： python3 app/make_icon.py
# 需要 Pillow：pip3 install pillow（可选，没有图标也能用，只是没有安装图标）
import os

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    print('未安装 Pillow，跳过图标生成（不影响使用，只是 PWA 没有图标）')
    print('安装： pip3 install pillow')
    raise SystemExit(0)

HERE = os.path.dirname(os.path.abspath(__file__))
SIZE = 512

img = Image.new('RGB', (SIZE, SIZE), '#faf6ed')
d = ImageDraw.Draw(img)

# 圆角背景
d.rounded_rectangle([16, 16, SIZE-16, SIZE-16], radius=96, fill='#2a2118')

# 大写 O + 词表横线，做成"字典条目"的样子
try:
    font_big = ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia Bold.ttf', 300)
    font_small = ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia.ttf', 72)
except Exception:
    font_big = font_small = ImageFont.load_default()

d.text((SIZE//2, 200), 'O', font=font_big, fill='#faf6ed', anchor='mm')
d.text((SIZE//2, 380), '850', font=font_small, fill='#d97e4a', anchor='mm')
# 装饰线
d.line([130, 300, SIZE-130, 300], fill='#b3541e', width=6)

img.save(os.path.join(HERE, 'icon.png'))
print('图标已生成:', os.path.join(HERE, 'icon.png'))
