"""Create a raster-only fictional 50-detainer / 100-page PDF for Android offline OCR tests."""
from pathlib import Path
import io
import fitz
from PIL import Image, ImageDraw, ImageFont
root=Path(__file__).resolve().parents[1]
out=root/'app/src/androidTest/assets/fictional-50-detainers.pdf'
out.parent.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',32)
document=fitz.open()
for case in range(1,51):
 for side in (1,2):
  image=Image.new('RGB',(1600,2070),'white');draw=ImageDraw.Draw(image)
  lines=['FICTIONAL RECORD - AUTOMATED TEST ONLY',f'Case: 26-FAKE-{case:03d}',f'Page {side} of 2', 'Detainer warrant' if side==1 else 'Return of service']
  if side==1:lines += ['Court: Example Sessions Court','County: Imaginary','State: Tennessee','Plaintiff: Fictional Company',f'Defendant: Fictional Person {case}',f'Service Address: {case} Fictional Lane','Court Date: 12/15/2026','Service Deadline: 12/10/2026']
  for index,line in enumerate(lines):draw.text((100,120+index*85),line,font=font,fill='black')
  buffer=io.BytesIO();image.save(buffer,format='JPEG',quality=88)
  page=document.new_page(width=612,height=792);page.insert_image(page.rect,stream=buffer.getvalue())
document.save(out,deflate=True);print(f'Generated fictional fixture: {out.name}, 100 raster pages')
