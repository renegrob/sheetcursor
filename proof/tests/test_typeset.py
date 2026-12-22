from PIL import Image

from read import SPIKE, read_pages, results_folder
from render import brace_piano, drawn_notes, engrave, pages_svg, pdf_to_images
from score import compare

SONG = (SPIKE / "vendor/photos/scans/slub-1822847370-zehn-kleine-lieder-p4/reference.musicxml").read_text()


def scale(steps):
    notes = "".join(f"<note><pitch><step>{s}</step><octave>4</octave></pitch><duration>1</duration>"
                    "<type>quarter</type></note>" for s in steps)
    return ("<score-partwise><part-list><score-part id='P1'><part-name/></score-part></part-list><part id='P1'>"
            "<measure number='1'><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type>"
            f"</time><clef><sign>G</sign><line>2</line></clef></attributes>{notes}</measure></part></score-partwise>")


def test_engraved_pdf_is_a4_at_200_dpi(tmp_path):
    engrave(SONG, tmp_path / "t.pdf")
    images = pdf_to_images(tmp_path / "t.pdf", tmp_path)
    assert images
    for image in images:
        width, height = Image.open(image).size
        assert abs(width - 1654) <= 2 and abs(height - 2339) <= 2


def test_engraving_keeps_every_note():
    # so a scoring gap can only come from homr
    assert drawn_notes(SONG) == SONG.count("<pitch>")


def test_read_pages_joins_several_images(tmp_path):
    first, second = scale("CDEF"), scale("GABG")
    images = []
    for name, xml in (("a", first), ("b", second)):
        engrave(xml, tmp_path / f"{name}.pdf")
        images += pdf_to_images(tmp_path / f"{name}.pdf", tmp_path)
    both = first.replace("</part></score-partwise>", "") + second[second.index("<measure"):]
    assert compare(both, read_pages(images))["correct"] == 8


def test_piano_parts_get_the_brace_the_printed_page_has():
    # like the scores that read.py engraves: each staff is a part called Piano, and nothing says they belong together
    measure = ("<measure number='1'><attributes><divisions>1</divisions><clef><sign>G</sign><line>2</line></clef>"
               "</attributes><note><rest/><duration>4</duration><type>whole</type></note></measure>")
    piano = ("<score-partwise><part-list><score-part id='P1'><part-name>Piano</part-name></score-part>"
             "<score-part id='P2'><part-name>Piano</part-name></score-part></part-list>"
             f"<part id='P1'>{measure}</part><part id='P2'>{measure}</part></score-partwise>")
    assert 'class="grpSym"' not in "".join(pages_svg(piano))
    assert 'class="grpSym"' in "".join(pages_svg(brace_piano(piano)))


def test_each_engraving_mode_keeps_its_own_results():
    assert results_folder(no_brace=False).parts[-2:] == ("typeset", "brace")
    assert results_folder(no_brace=True).parts[-2:] == ("typeset", "no-brace")
