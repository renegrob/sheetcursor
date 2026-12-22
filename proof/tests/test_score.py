from score import compare

def xml(*measures, staves=1):
    """measures: list of lists of (step, octave, dur, chord, staff)"""
    out = "<score-partwise><part id='P1'>"
    for i, m in enumerate(measures):
        out += f"<measure number='{i+1}'>" + ("<attributes><divisions>2</divisions></attributes>" if i == 0 else "")
        for n in m:
            if n == "backup":
                out += "<backup><duration>8</duration></backup>"; continue
            step, octv, dur, chord, staff = (*n, *(0, 1)[len(n) - 3:]) if len(n) < 5 else n
            out += "<note>" + ("<chord/>" if chord else "") + f"<pitch><step>{step}</step><octave>{octv}</octave></pitch><duration>{dur}</duration><staff>{staff}</staff></note>"
        out += "</measure>"
    return out + "</part></score-partwise>"

A = [("C", 4, 2), ("D", 4, 2), ("E", 4, 4)]
B = [("G", 4, 4), ("F", 4, 4)]
C = [("A", 3, 8)]

def test_identical_is_perfect():
    r = compare(xml(A, B), xml(A, B))
    assert (r["notes"], r["correct"], r["perfect_measures"], r["measures"]) == (5, 5, 2, 2)

def test_wrong_pitch():
    r = compare(xml(A), xml([("C", 4, 2), ("D", 4, 2), ("F", 4, 4)]))
    assert (r["correct"], r["wrong_pitch"], r["missing"], r["extra"]) == (2, 1, 0, 0)

def test_wrong_duration_on_last_note():
    r = compare(xml(A), xml([("C", 4, 2), ("D", 4, 2), ("E", 4, 2)]))
    assert (r["correct"], r["wrong_rhythm"]) == (2, 1)

def test_dropped_measure_does_not_shift_the_rest():
    r = compare(xml(A, B, C), xml(A, C))
    assert (r["correct"], r["missing"], r["perfect_measures"]) == (4, 2, 2)

def test_extra_chord_note():
    r = compare(xml(C), xml([("A", 3, 8), ("C", 4, 8, 1)]))
    assert (r["correct"], r["extra"], r["perfect_measures"]) == (1, 1, 0)

def test_grand_staff_equals_two_parts():
    grand = xml([("A", 4, 8, 0, 1), "backup", ("C", 3, 8, 0, 2)])
    two = xml([("C", 3, 8)]).replace("</score-partwise>", "") + xml([("A", 4, 8)]).replace("<score-partwise>", "")
    assert compare(two, grand)["correct"] == 2
