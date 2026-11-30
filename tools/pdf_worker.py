"""Local PDF worker. Originals, OCR input, and generated packets use pipes and memory."""

import base64
import hashlib
import io
import json
import os
import subprocess
import sys
from contextlib import closing

import pypdfium2 as pdfium
from pypdf import PdfReader, PdfWriter
from PIL import Image
from email import policy
from email.parser import BytesParser

MAX_BYTES = 15 * 1024 * 1024
MAX_PAGES = 200


def read_image(source):
    tesseract = os.environ.get("MTCS_TESSERACT")
    if not tesseract:
        raise ValueError("Local OCR is not configured.")
    with Image.open(io.BytesIO(source)) as image:
        if image.format not in ("JPEG", "PNG") or image.width * image.height > 20_000_000:
            raise ValueError("Invalid or oversized image.")
        image.thumbnail((2400, 2400))
        data = io.BytesIO()
        image.convert("RGB").save(data, format="PNG")
        result = subprocess.run([tesseract, "stdin", "stdout", "--psm", "3"],
                                input=data.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=20, check=True)
        return result.stdout.decode("utf-8", "replace")[:120000]


def read_email(source):
    message = BytesParser(policy=policy.default).parsebytes(source)
    body = message.get_body(preferencelist=("plain",))
    return str(body.get_content())[:120000] if body else ""


def extract(document):
    rows = []
    tesseract = os.environ.get("MTCS_TESSERACT")
    for index in range(len(document)):
        with closing(document[index]) as page:
            with closing(page.get_textpage()) as text_page:
                text = text_page.get_text_range().strip()
            # Render at a size bounded by pixels, including oversized paper formats.
            width, height = page.get_size()
            if not width > 0 or not height > 0:
                raise ValueError("PDF has an invalid page size.")
            scale = min(2.5, 1800 / max(width, height))
            with closing(page.render(scale=scale, rev_byteorder=True)) as bitmap:
                image = bitmap.to_pil()
                digest = hashlib.sha256(image.tobytes()).hexdigest()
                method = "embedded"
                if not text and tesseract:
                    stream = io.BytesIO()
                    image.save(stream, format="PNG")
                    result = subprocess.run(
                        [tesseract, "stdin", "stdout", "--psm", "3"],
                        input=stream.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                        timeout=20, check=False,
                    )
                    if result.returncode != 0:
                        raise ValueError("Local OCR failed. Check the Tesseract installation.")
                    text = result.stdout.decode("utf-8", errors="replace").strip()
                    method = "ocr"
                if not text:
                    method = "manual"
                rows.append({"page": index + 1, "fingerprint": digest, "text": text[:6000], "method": method})
    return rows


def packet(original, pages):
    reader = PdfReader(io.BytesIO(original))
    writer = PdfWriter()
    if not pages or len(pages) > MAX_PAGES or len(set(pages)) != len(pages):
        raise ValueError("Select unique PDF pages.")
    for page in pages:
        if not 1 <= page <= len(reader.pages):
            raise ValueError("Page number is outside the original PDF.")
        copied = writer.add_page(reader.pages[page - 1], excluded_keys=("/AA",))
        for reference in copied.get("/Annots", []):
            annotation = reference.get_object()
            annotation.pop("/A", None)
            annotation.pop("/AA", None)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def main():
    original = sys.stdin.buffer.read(MAX_BYTES + 1)
    operation = sys.argv[1]
    if operation == "email" and len(original) <= 2 * 1024 * 1024:
        print(json.dumps({"text": read_email(original)}))
        return
    if operation == "image" and len(original) <= MAX_BYTES:
        print(json.dumps({"text": read_image(original)}))
        return
    if len(original) > MAX_BYTES or not original.startswith(b"%PDF-"):
        raise ValueError("Choose a PDF no larger than 15 MiB.")
    if sys.argv[1] == "packet":
        sys.stdout.buffer.write(packet(original, list(map(int, sys.argv[2].split(",")))))
        return
    with pdfium.PdfDocument(original) as document:
        if not 1 <= len(document) <= MAX_PAGES:
            raise ValueError("The PDF must contain between 1 and 200 pages.")
        print(json.dumps({
            "sha256": hashlib.sha256(original).hexdigest(),
            "original": base64.b64encode(original).decode("ascii"),
            "pages": extract(document),
        }))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, subprocess.TimeoutExpired) as error:
        # Error text is fixed at the call site and contains no page or case data.
        print("PDF or OCR processing could not finish. Check the document and local OCR setup.", file=sys.stderr)
        sys.exit(2)
    except Exception:
        print("PDF could not be processed. Check the file and local dependencies.", file=sys.stderr)
        sys.exit(3)
