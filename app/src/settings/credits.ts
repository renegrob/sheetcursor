// What the app is made of: its own entries here, and those of the bundled libraries, which the build collects.
import libraries from "virtual:credits";
import agpl from "../../../LICENSE?raw";
import {english} from "../text/english.ts";
import cc0 from "./licences/cc0-1.0.txt?raw";
import ofl from "./licences/ofl-1.1.txt?raw";
import {pdfjsParts} from "./pdfjs-credits.ts";
import {scannerParts} from "./scanner-credits.ts";

/** Built into something. `files` are licence texts that come with the scanner, by their names in its folder of licences. */
export interface Part { name: string; licence?: string; files?: string[] }

/** `licence` and `about` go through t(), all else is shown as it is here. `file` is one of the scanner's. */
export interface Credit extends Part {
  link: string;
  licence: string;
  text?: string;
  about?: string;
  notes?: string[];
  sources?: ({name: string} & ({link: string} | {file: string}))[];
  contains?: Part[];
}

export const SOURCE = "https://github.com/renegrob/sheetcursor";

const app: Credit = {
  name: "SheetCursor", link: SOURCE, licence: "AGPL-3.0", text: agpl,
  about: english("Free software under the GNU AGPL 3.0, without any warranty."),
};

const media: Credit[] = [
  {
    name: "Upright Piano KW", link: "https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html", licence: "CC0 1.0", text: cc0,
    about: english("The sound of the piano, from the FreePats project, trimmed for this app."),
  },
  {
    name: "FSBS electric guitar", link: "https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html", licence: "CC0 1.0", text: cc0,
    about: english("The sounds of the electric guitar, from the FreePats project, trimmed for this app."),
  },
  {
    name: "Versilian Community Sample Library (VCSL)", link: "https://github.com/sgossner/VCSL", licence: "CC0 1.0", text: cc0,
    about: english("The woodblock of the metronome, trimmed for this app."),
  },
  {
    name: "Für Elise", link: "https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly",
    licence: english("Public domain"),
    about: english("The example, from the Mutopia Project, typeset by Stelios Samelis. Its page was drawn anew with Verovio."),
  },
  {
    name: "Leipzig", link: "https://github.com/rism-digital/leipzig", licence: "SIL Open Font License 1.1", text: ofl,
    about: english("The music font on the page of the example."),
  },
];

const packages: Credit[] = libraries.map(({name, version, link, licence, text}) => ({name: `${name} ${version}`, link, licence, text}));

/** The main things that the app is built with. */
export const parts: Credit[] = [...packages, ...scannerParts, ...media];
export const credits: Credit[] = [app, ...packages, ...pdfjsParts, ...scannerParts, ...media];
