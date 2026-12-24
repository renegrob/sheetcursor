// What the real-scan tests use of the app.
import {readNotes} from "../../src/score/read.ts";

export {createScanner, downloadSize, gpuWorks} from "../../src/scanner/scanner.ts";
export {pageOf} from "../../src/scanner/layout.ts";

/** Everything that decides which keys to play and when. The voice a note is written in doesn't. */
export function music(xml: string) {
  const {bars, notes, parts} = readNotes(xml, 1);
  return {
    parts, bars: bars.map(({length, meter, key}) => [length, meter, key]),
    notes: notes.map(({bar, at, part, staff, step, alter, octave, length, graceTo}) => [bar, at, part, staff, octave, step, alter, length, graceTo].join(" ")).sort(),
  };
}
