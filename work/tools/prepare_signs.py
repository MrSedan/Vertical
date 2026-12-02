from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

signs = Image.new("RGB", (2048, 1024), "#111f25")
draw = ImageDraw.Draw(signs)
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf"
labels = [
    ("РЫНОК", "ПЕШЕХОДНЫЙ ВХОД", "#ffba81"),
    ("ТЕПЛОСЕТЬ", "СЛУЖЕБНЫЙ ВХОД", "#9dede0"),
    ("ГРУЗОВОЙ ДВОР", "ПОДЪЕЗД С УЛИЦЫ", "#ebaf7c"),
    ("ШАХТА", "ПРОЛЁТ МЕЖДУ ЯРУСАМИ", "#88e9e9"),
    ("БОЛЬШОЙ РЫНОК", "ЦЕНТРАЛЬНЫЕ РЯДЫ", "#ffc088"),
    ("ГРУЗОВОЙ ТЕРМИНАЛ", "ПРИЁМ И ОТПРАВЛЕНИЕ", "#eecc8f"),
    ("ВОКЗАЛ", "ВЕСТИБЮЛЬ И ПЛАТФОРМЫ", "#a2e8ee"),
    ("ЗИМНИЙ САД", "ОБЩЕСТВЕННЫЙ АТРИУМ", "#9fe5ad"),
    ("ГОРОДСКОЙ АРХИВ", "ПОСЕТИТЕЛЬСКАЯ ГАЛЕРЕЯ", "#bcadf7"),
    ("АДМИНИСТРАЦИЯ", "ЦЕНТРАЛЬНЫЙ ВЕСТИБЮЛЬ", "#ffcf9e"),
    ("ЭНЕРГОСТАНЦИЯ", "ТЕХНИЧЕСКАЯ ЗОНА", "#ec8db1"),
    ("ВОЗДУШНЫЙ ПОРТ", "ПОСАДОЧНАЯ ГАЛЕРЕЯ", "#94cfe7"),
    ("ВХОД", "ВЕСТИБЮЛЬ", "#9dede0"),
    ("ЛИФТ", "ЭТАЖИ ЗДАНИЯ", "#ffcf9e"),
    ("ВЫХОД", "НА УЛИЦУ", "#9dede0"),
    ("КОСМОПОРТ", "ШАТТЛ НА ОРБИТУ", "#9edfff"),
]
for i, (name, subtitle, ink) in enumerate(labels):
    x, y = 512 * (i % 4), 256 * (i // 4)
    draw.rectangle((x+3,y+3,x+508,y+252),fill="#263840",outline=ink,width=4)
    draw.rectangle((x+13,y+15,x+499,y+229),fill="#111d22")
    draw.rectangle((x+24,y+31,x+487,y+38),fill=ink)
    draw.rectangle((x+24,y+215,x+487,y+220),fill=ink)
    font = ImageFont.truetype(font_path, min(70, 760 // len(name)))
    small = ImageFont.truetype(font_path, 22)
    draw.text((x+256,y+103),name,font=font,fill=ink,anchor="mm")
    draw.text((x+256,y+163),subtitle,font=small,fill="#b6cecc",anchor="mm")
signs.save(Path(__file__).parent.parent / "assets" / "SIGN.webp", quality=92)
