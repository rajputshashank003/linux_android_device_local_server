"""Contact sheets of the film captures (public/ui) for review: out/contact/screens-<theme>.jpg."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
UI, OUT = HERE.parent / 'public' / 'ui', HERE.parent / 'out' / 'contact'
DESKTOP = ['home', 'files', 'files-notes', 'files-photos', 'preview-pdf', 'preview-photo', 'clipboard', 'agentic', 'agentic-empty',
           'hosting', 'hosting-new', 'deployed', 'logs', 'health', 'dev', 'dev-split', 'agentic-mention',
           'split-files-agentic', 'split-home-terminal', 'split-agentic-clipboard', 'split-hosting-terminal']
PHONE = ['phone-home', 'phone-files', 'phone-clipboard', 'phone-agentic', 'phone-hosting', 'phone-dev', 'phone-sheet-terminal', 'phone-sheet-agentic']

try:
    font = ImageFont.truetype('/System/Library/Fonts/SFNSMono.ttf', 22)
except OSError:
    font = ImageFont.load_default()
OUT.mkdir(parents=True, exist_ok=True)
for theme in ('dark', 'light'):
    bg, fg = ((24, 24, 28), (230, 230, 230)) if theme == 'dark' else ((236, 232, 223), (30, 30, 30))
    tw, th, cols, pad, lab, pw, ph = 720, 450, 4, 24, 34, 208, 450
    rows = (len(DESKTOP) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (tw + pad) + pad, rows * (th + lab + pad) + pad + ph + lab + pad), bg)
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(DESKTOP):
        x, y = pad + (i % cols) * (tw + pad), pad + (i // cols) * (th + lab + pad)
        draw.text((x, y), name, fill=fg, font=font)
        sheet.paste(Image.open(UI / f'{name}-{theme}.png').convert('RGB').resize((tw, th), Image.LANCZOS), (x, y + lab))
    y0 = pad + rows * (th + lab + pad)
    for i, name in enumerate(PHONE):
        x = pad + i * (pw + pad * 2)
        draw.text((x, y0), name.replace('phone-', 'phone '), fill=fg, font=font)
        sheet.paste(Image.open(UI / f'{name}-{theme}.png').convert('RGB').resize((pw, ph), Image.LANCZOS), (x, y0 + lab))
    sheet.save(OUT / f'screens-{theme}.jpg', quality=88)
    print(OUT / f'screens-{theme}.jpg')
