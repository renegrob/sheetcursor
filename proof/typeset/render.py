"""Engrave MusicXML as an A4 PDF, the way notation software would, and turn a PDF into page images."""
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import pypdfium2
import verovio

# A4 in tenths of a millimetre; at scale 100 the staff is 7.2 mm high, a usual print size
OPTIONS = {"pageWidth": 2100, "pageHeight": 2970, "scale": 100, "svgViewBox": True, "header": "none", "footer": "none"}
HTML = """<!DOCTYPE html><style>@page {{ size: A4; margin: 0 }} body {{ margin: 0 }}
body > svg {{ display: block; width: 210mm; height: 297mm; break-after: page }}</style>{}"""


def brace_piano(musicxml: str) -> str:
    """Join two neighbouring parts called Piano with a brace and through barlines, as piano music is printed."""
    score = ET.fromstring(musicxml)
    part_list = score.find("part-list")
    piano = [i for i, part in enumerate(part_list) if part.findtext("part-name") == "Piano"]
    if len(piano) != 2 or piano[1] != piano[0] + 1:
        return musicxml
    start = ET.Element("part-group", type="start", number="1")
    ET.SubElement(start, "group-symbol").text = "brace"
    ET.SubElement(start, "group-barline").text = "yes"
    part_list.insert(piano[0], start)
    part_list.insert(piano[1] + 2, ET.Element("part-group", type="stop", number="1"))
    return ET.tostring(score, encoding="unicode")


def pages_svg(musicxml: str) -> list[str]:
    toolkit = verovio.toolkit()
    toolkit.setOptions(OPTIONS)
    if not toolkit.loadData(musicxml):
        raise ValueError("Verovio cannot read this MusicXML")
    return [toolkit.renderToSVG(page) for page in range(1, toolkit.getPageCount() + 1)]


def drawn_notes(musicxml: str) -> int:
    return sum(element.get("class") == "note" for svg in pages_svg(musicxml) for element in ET.fromstring(svg).iter())


def engrave(musicxml: str, pdf: Path) -> None:
    with tempfile.TemporaryDirectory() as work:
        page = Path(work) / "score.html"
        page.write_text(HTML.format("".join(pages_svg(musicxml))))
        subprocess.run(
            ["google-chrome", "--headless=new", f"--user-data-dir={work}/profile", "--no-pdf-header-footer",
             f"--print-to-pdf={pdf.resolve()}", page.as_uri()],
            check=True, capture_output=True, timeout=120)


def pdf_to_images(pdf: Path, out: Path, dpi: int = 200) -> list[Path]:
    images = []
    document = pypdfium2.PdfDocument(pdf)
    for number, page in enumerate(document, 1):
        images.append(out / f"{pdf.stem}-{number}.png")
        page.render(scale=dpi / 72).to_pil().save(images[-1])
    document.close()
    return images
