"""Engrave the 7 human-checked pages, let homr read the PDFs and count the notes it got right.

    python proof/typeset/read.py [--spike DIR] [--no-brace]

The spike folder (default ../spike next to the repository, or $SPIKE_DIR) holds the reference scores.
The printed pages have a brace on the piano, which the reference files leave out, so it is added before engraving;
--no-brace engraves the files as stored. PDFs, page images and homr's output are left in proof/results/typeset/brace
or .../no-brace.
"""
import argparse
import os
from collections import Counter
from pathlib import Path

from render import brace_piano, engrave, pdf_to_images
from score import compare

REPOSITORY = Path(__file__).resolve().parents[2]
SPIKE = Path(os.environ.get("SPIKE_DIR", REPOSITORY.parent / "spike"))
COUNTS = ("correct", "wrong_pitch", "wrong_rhythm", "missing", "extra")


def read_pages(images: list[Path]) -> str:
    """The MusicXML homr reads from the pages of one piece; homr also writes it next to the first image."""
    from homr.main import ProcessingConfig, run_homr
    from homr.music_xml_generator import XmlGeneratorArguments

    config = ProcessingConfig(False, False, False, False, -1, False, False, False, False)
    run_homr([str(image) for image in images], config, XmlGeneratorArguments(False, None, None))
    return images[0].with_suffix(".musicxml").read_text()


def results_folder(no_brace: bool) -> Path:
    return REPOSITORY / "proof/results/typeset" / ("no-brace" if no_brace else "brace")


def row(name: str, counts: Counter) -> str:
    share = 100 * counts["correct"] / counts["notes"]
    return f"| {name} | {counts['notes']} | {share:.1f}% | " + " | ".join(str(counts[k]) for k in COUNTS[1:]) + " |"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--spike", type=Path, default=SPIKE)
    parser.add_argument("--no-brace", action="store_true")
    arguments = parser.parse_args()
    references = sorted(arguments.spike.glob("vendor/photos/scans/own-*/page.musicxml"))
    if len(references) != 7:
        raise SystemExit(f"Expected 7 reference pages, found {len(references)}")

    out = results_folder(arguments.no_brace)
    out.mkdir(parents=True, exist_ok=True)
    total, rows = Counter(), []
    for reference in references:
        name = reference.parent.name.removeprefix("own-")
        musicxml = reference.read_text()
        engrave(musicxml if arguments.no_brace else brace_piano(musicxml), out / f"{name}.pdf")
        images = pdf_to_images(out / f"{name}.pdf", out)
        result = compare(musicxml, read_pages(images))
        counts = Counter({k: result[k] for k in ("notes", *COUNTS)})
        total += counts
        rows.append(row(f"{name} ({len(images)} sheet{'s' * (len(images) > 1)})", counts))

    print("| Page | Notes | Fully right | Wrong pitch | Wrong rhythm | Missing | Extra |")
    print("|---|---|---|---|---|---|---|")
    print(*rows, row("All 7", total), sep="\n")


if __name__ == "__main__":
    main()
