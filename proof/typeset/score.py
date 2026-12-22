"""Compare two MusicXML scores note by note (independent of homr's own parser).

A tied note counts as one note per notehead. Grace notes are ignored.
A wrong duration also shifts later notes in the same measure, so wrong_rhythm
counts the notes a listener would hear at the wrong time, not the number of misreads.
"""
import itertools, sys, xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from fractions import Fraction

STEP = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)

def streams(text):
    """-> list of staves; a staff is a list of measures; a measure is a Counter of (onset, midi, duration)."""
    result = []
    for part in ET.fromstring(text).findall("part"):
        measures = part.findall("measure")
        staves = defaultdict(lambda: [Counter() for _ in measures])
        div = 1
        for i, m in enumerate(measures):
            t = start = Fraction(0)
            for el in m:
                if el.tag == "attributes":
                    div = int(el.findtext("divisions") or div)
                elif el.tag in ("backup", "forward"):
                    d = Fraction(int(float(el.findtext("duration"))), div)
                    t = max(Fraction(0), t + (d if el.tag == "forward" else -d))
                elif el.tag == "note" and el.find("grace") is None:
                    d = Fraction(int(float(el.findtext("duration") or 0)), div)
                    if el.find("chord") is None:
                        start, t = t, t + d
                    p = el.find("pitch")
                    staff = staves[el.findtext("staff") or "1"]
                    if p is not None:
                        midi = 12 * (int(p.findtext("octave")) + 1) + STEP[p.findtext("step")] + int(float(p.findtext("alter") or 0))
                        staff[i][(start, midi, d)] += 1
        result += [staves[k] for k in sorted(staves)]
    return [s for s in result if any(s)]

def pitches(m):
    c = Counter()
    for (_, p, _), n in m.items():
        c[p] += n
    return c

def similarity(a, b):
    if not a and not b:
        return 0.1
    return 2 * (a & b).total() + (pitches(a) & pitches(b)).total()

def align(a, b):
    """Order-preserving measure pairing with the highest similarity -> (score, [(i|None, j|None)])."""
    S = [[0.0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i, j in itertools.product(range(1, len(a) + 1), range(1, len(b) + 1)):
        S[i][j] = max(S[i-1][j], S[i][j-1], S[i-1][j-1] + similarity(a[i-1], b[j-1]))
    i, j, pairs = len(a), len(b), []
    while i and j:
        if S[i][j] == S[i-1][j-1] + similarity(a[i-1], b[j-1]):
            i, j = i - 1, j - 1; pairs.append((i, j))
        elif S[i][j] == S[i-1][j]:
            i -= 1; pairs.append((i, None))
        else:
            j -= 1; pairs.append((None, j))
    pairs += [(k, None) for k in range(i)] + [(None, k) for k in range(j)]
    return S[-1][-1], pairs

def pair_off(a, b, key):
    """Remove notes that agree on key from both counters; return how many."""
    n = 0
    for x in list(a.elements()):
        y = next((y for y in b.elements() if key(x) == key(y)), None)
        if y:
            a[x] -= 1; b[y] -= 1; n += 1
    return n

def compare(truth, pred):
    return compare_streams(streams(truth), streams(pred))

def compare_streams(T, P):
    T, P = list(T), list(P)
    n = max(len(T), len(P))
    T += [[]] * (n - len(T)); P += [[]] * (n - len(P))
    score = [[align(t, p) for p in P] for t in T]
    best = max(itertools.permutations(range(n)), key=lambda perm: sum(score[i][j][0] for i, j in enumerate(perm)))
    r = Counter(notes=0, correct=0, wrong_rhythm=0, wrong_pitch=0, missing=0, extra=0, measures=0, perfect_measures=0)
    r["bad"] = []
    for i, j in enumerate(best):
        for ti, pj in score[i][j][1]:
            a = Counter(T[i][ti]) if ti is not None else Counter()
            b = Counter(P[j][pj]) if pj is not None else Counter()
            r["notes"] += a.total()
            if a:
                r["measures"] += 1; r["perfect_measures"] += a == b
            if a != b:
                r["bad"].append((i, ti, sorted((a - b).elements()), sorted((b - a).elements())))
            r["correct"] += pair_off(a, b, lambda x: x)
            r["wrong_rhythm"] += pair_off(a, b, lambda x: x[:2]) + pair_off(a, b, lambda x: x[1])
            r["wrong_pitch"] += pair_off(a, b, lambda x: x[0])
            r["missing"] += a.total(); r["extra"] += b.total()
    return r
