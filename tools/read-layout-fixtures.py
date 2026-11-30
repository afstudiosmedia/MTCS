"""Exercise the shared layout format on real fixture PDFs and host Tesseract output.

This is a host-side parser test, not validation of Android ML Kit/PdfRenderer.
"""
from pathlib import Path
import argparse
import csv
import io
import json
import subprocess
import tempfile
import fitz

parser=argparse.ArgumentParser()
parser.add_argument('--output-dir',required=True)
args=parser.parse_args()
out=Path(args.output_dir)
out.mkdir(parents=True,exist_ok=True)
assets=Path(__file__).resolve().parents[1]/'app/src/androidTest/assets'
for fixture in ['raster','vector','form']:
    doc=fitz.open(assets/f'layout-{fixture}.pdf')
    page=doc[0]
    def bounds(rect,width=page.rect.width,height=page.rect.height):
        return [round(rect[0]*1000/width),round(rect[1]*1000/height),round(rect[2]*1000/width),round(rect[3]*1000/height)]
    result={'page':1,'lines':[],'formFields':[]}
    if fixture=='raster':
        scale=2400/page.rect.height
        image=page.get_pixmap(matrix=fitz.Matrix(scale,scale))
        with tempfile.TemporaryDirectory(prefix='mtcs-fictional-ocr-')as temp:
            png=Path(temp)/'fictional-page.png'
            image.save(png)
            tsv=subprocess.check_output(['tesseract',str(png),'stdout','--psm','3','tsv'],text=True,stderr=subprocess.DEVNULL)
        groups={}
        for row in csv.DictReader(io.StringIO(tsv),delimiter='\t'):
            if not row['text'].strip() or float(row['conf'])<0:
                continue
            x,y,w,h=[int(row[key])for key in ['left','top','width','height']]
            group=groups.setdefault((row['block_num'],row['par_num'],row['line_num']),[])
            group.append({'text':row['text'],'box':bounds([x,y,x+w,y+h],image.width,image.height)})
        for words in groups.values():
            result['lines'].append({'text':' '.join(word['text']for word in words),'box':[min(w['box'][0]for w in words),min(w['box'][1]for w in words),max(w['box'][2]for w in words),max(w['box'][3]for w in words)],'words':words,'source':'ocr'})
        result['text']='\n'.join(line['text']for line in result['lines'])
        result['testEngine']='host-tesseract-not-ML-Kit'
    else:
        for block in page.get_text('dict')['blocks']:
            if block['type']!=0:
                continue
            for line in block['lines']:
                result['lines'].append({'text':' '.join(span['text']for span in line['spans']),'box':bounds(line['bbox']),'source':'pdf-text'})
        for widget in page.widgets() or []:
            if widget.field_value:
                result['formFields'].append({'label':widget.field_name,'value':widget.field_value,'box':bounds(widget.rect)})
        result['text']=page.get_text()
        result['testEngine']='host-PyMuPDF-not-Android-PdfRenderer'
    (out/f'{fixture}.json').write_text(json.dumps(result))
print('Read actual raster/digital/filled fixture files. Host OCR/PDF tools only; no Android runtime claim.')
