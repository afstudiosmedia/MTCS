"""Generate fictional digital, raster and filled-form PDFs for real Android OCR tests."""
from pathlib import Path
import io
import fitz
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / 'app/src/androidTest/assets'
out.mkdir(parents=True, exist_ok=True)
lines = [
    (40, 48, 'IN THE GENERAL SESSIONS COURT FOR FICTIONAL COUNTY, TENNESSEE', 10),
    (40, 86, 'Case No.', 12), (160, 86, '26-LAYOUT-001', 12),
    (40, 115, 'Hearing Date', 12), (160, 115, '12/31/2026', 12),
    (40, 175, 'PLAINTIFF', 12), (330, 175, 'DEFENDANT / RESPONDENT', 11),
    (40, 198, 'Fictional Company', 12), (330, 198, 'Jordan Example', 12),
    (40, 221, '999 Other Road', 12), (330, 221, '123 Fictional Lane', 12),
    (40, 244, 'Demo Town, KY 22222', 12), (330, 244, 'Apt 4B', 12),
    (330, 267, 'Demo Town, TN 11111', 12),
    (40, 330, 'ATTORNEY FOR PLAINTIFF', 11), (40, 353, 'Fictional Lawyer', 12),
    (40, 376, '888 Counsel Street', 12), (40, 399, 'Demo Town, AL 33333', 12),
    (40, 470, 'SUMMONS - FICTIONAL TEST DOCUMENT ONLY', 11),
]
digital = fitz.open()
page = digital.new_page(width=612, height=792)
for x, y, text, size in lines:
    page.insert_text((x, y), text, fontsize=size)
digital.save(out / 'layout-vector.pdf', deflate=True)

image = Image.new('RGB', (2448, 3168), 'white')
draw = ImageDraw.Draw(image)
for x, y, text, size in lines:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', round(size * 4))
    draw.text((x * 4, (y - size) * 4), text, font=font, fill='black')
buffer = io.BytesIO()
image.save(buffer, format='JPEG', quality=93)
raster = fitz.open()
page = raster.new_page(width=612, height=792)
page.insert_image(page.rect, stream=buffer.getvalue())
raster.save(out / 'layout-raster.pdf', deflate=True)

form = fitz.open()
page = form.new_page(width=612, height=792)
page.insert_text((40, 40), 'FICTIONAL FILLED FORM - NO REAL CASE DATA', fontsize=12)
for label, value, y, height in [
    ('Case Number', '26-LAYOUT-001', 75, 25),
    ('Respondent Name', 'Jordan Example', 115, 25),
    ('Respondent Address', '123 Fictional Lane\nApt 4B\nDemo Town, TN 11111', 155, 75),
    ('Court', 'GENERAL SESSIONS COURT', 245, 25),
    ('County', 'FICTIONAL', 285, 25),
    ('State', 'TENNESSEE', 325, 25),
    ('Court Date', '12/31/2026', 365, 25),
]:
    page.insert_text((40, y + 15), label, fontsize=11)
    widget = fitz.Widget()
    widget.field_name = label
    widget.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    widget.field_value = value
    widget.rect = fitz.Rect(190, y, 570, y + height)
    widget.text_fontsize = 11
    if '\n' in value:
        widget.field_flags = fitz.PDF_TX_FIELD_IS_MULTILINE
    page.add_widget(widget)
form.save(out / 'layout-form.pdf', deflate=True)
print('Generated three fictional Android PDF fixtures (digital, raster, filled form).')
