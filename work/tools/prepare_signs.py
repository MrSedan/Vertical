from pathlib import Path
import os
from PIL import Image, ImageDraw, ImageFont

signs = Image.new("RGBA", (2048, 1536))
draw = ImageDraw.Draw(signs)
font_path = os.environ.get("VERTICAL_SIGN_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf")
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
ads = [
    ("ВТОРОЕ ДЫХАНИЕ", "ФИЛЬТРЫ С ДОСТАВКОЙ", "#7fffe5"),
    ("НЕОН-ЛАПША", "ГОРЯЧАЯ ВСЮ НОЧЬ", "#ff76be"),
    ("ЛИФТ-ЭКСПРЕСС", "ПОДЪЁМ ЗА 12 МИНУТ", "#9aa7ff"),
    ("БЮРО СНА", "КАПСУЛЫ ПО ЧАСАМ", "#dd9fff"),
    ("ТИХИЙ КОНТУР", "РЕМОНТ ДВИГАТЕЛЕЙ", "#ffbc6e"),
    ("ЧИСТАЯ ВОДА", "ДОСТАВКА НА ВАШ ЯРУС", "#83dcff"),
    ("КИНО «ЗЕНИТ»", "ПОСЛЕДНИЙ СЕАНС В 03:40", "#ff8e97"),
    ("НИЖНИЙ РЫНОК", "ПРИНИМАЕМ ЛЮБУЮ ВАЛЮТУ", "#c5ff78"),
]
for index, (name, subtitle, ink) in enumerate(ads, start=16):
    x, y = 512 * (index % 4), 256 * (index // 4)
    for left, side in ((x+25, 1), (x+487, -1)):
        for top, direction in ((y+27, 1), (y+229, -1)):
            draw.line([(left, top+38*direction), (left, top), (left+63*side, top)], fill=ink, width=5)
    font = ImageFont.truetype(font_path, min(68, 710 // len(name)))
    draw.text((x+256,y+90),name,font=font,fill=ink,anchor="mm")
    draw.text((x+256,y+153),subtitle,font=ImageFont.truetype(font_path,25),fill=ink,anchor="mm")
    for dash in range(5):
        start = x+169+dash*35
        draw.line([(start,y+203),(start+21,y+203)],fill=ink,width=4)
    for scanline in range(y+31,y+225,6):
        draw.line([(x+26,scanline),(x+486,scanline)],fill=(0,0,0,0),width=1)
signs.save(Path(__file__).parent.parent / "assets" / "SIGN.webp", quality=92)
