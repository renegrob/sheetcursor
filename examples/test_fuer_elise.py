"""The built-in example. Needs verovio."""
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "proof/typeset")]
import fuer_elise
import score


def test_every_bar_adds_up():
    lengths = [[sum(length for _, length, _ in bar) for bar in hand] for hand in (fuer_elise.RIGHT, fuer_elise.LEFT)]
    assert lengths[0] == lengths[1] == [2] + [6] * 21 + [4]  # in sixteenths; the last bar and the upbeat make one


def test_piece_is_read_from_the_picture_like_a_scan():
    piece, layout, xml = fuer_elise.example(fuer_elise.draw())
    assert piece == {"title": "Für Elise", "composer": "Ludwig van Beethoven", "tempo": 72, "pages": ["page-1"]}
    assert len(layout["systems"]) == 4 and sum(len(line["bars"]) - 1 for line in layout["systems"]) == 23
    in_score = sum(sum(bar.values()) for hand in score.streams(xml) for bar in hand)
    assert xml.count('type="start"') == xml.count('type="stop"') == 14  # pedal

    measures = iter(ET.fromstring(xml, ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))).find("part").findall("measure"))
    found = 0
    for line in layout["systems"]:
        places = {"1": [], "2": []}
        for _ in line["bars"][1:]:
            for note in next(measures).findall("note"):
                comment = next(el.text for el in note if el.tag is ET.Comment)
                x, y = map(int, re.fullmatch(r" imgpos: (\d+), (\d+) ", comment).groups())
                assert line["bars"][0] < x / layout["width"] < line["bars"][-1] and line["top"] < y / layout["height"] < line["bottom"]
                if note.find("pitch") is not None:
                    places[note.findtext("staff")].append(x)
        for hand in places.values():
            found += len(hand)
            assert hand == sorted(hand)
    assert found == in_score == 147
