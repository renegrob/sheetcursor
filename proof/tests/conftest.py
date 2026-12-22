import sys
from pathlib import Path

PROOF = Path(__file__).parents[1]
sys.path[:0] = [str(PROOF), str(PROOF / "typeset")]
