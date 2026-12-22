"""The built-in example. Needs verovio."""
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "proof/typeset")]
import fuer_elise
import score


def test_every_bar_adds_up():
    lengths = [[sum(length for _, length, _ in bar) for bar in hand] for hand in (fuer_elise.RIGHT, fuer_elise.LEFT)]
    assert lengths[0] == lengths[1] == [2] + [6] * 21 + [4]  # in sixteenths; the last bar and the upbeat make one


def test_piece_has_the_notes_of_the_score_in_their_places():
    xml, svg = fuer_elise.musicxml(), fuer_elise.draw()
    piece = fuer_elise.piece(svg)
    in_score = sum(sum(bar.values()) for hand in score.streams(xml) for bar in hand)
    assert len(piece["notes"]) == in_score == 147
    assert len(piece["starts"]) == sum(len(line["bars"]) - 1 for line in piece["systems"]) + 1
    assert len(piece["pedalMarks"]) == xml.count('type="start"') == xml.count('type="stop"') == svg.count('class="pedal"') / 2 == 14
    for hand in "RL":
        for line, bars in fuer_elise.bars_by_line(piece):
            places = [n["x"] for n in piece["notes"] if n["h"] == hand and bars[0] <= n["t"] < bars[1]]
            assert places == sorted(places) and all(line["bars"][0] < x < line["bars"][-1] for x in places)
