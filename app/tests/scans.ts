// What homr found on the four sample pages in proof/web/images: made once outside the browser with scanner/bridge.py.
import faehrmannXml from "../../proof/tests/stored/faehrmann-scan.musicxml?raw";
import type {RawScan} from "../src/scanner/protocol.ts";
import beyerXml from "./pages/beyer.musicxml?raw";
import beyer from "./pages/beyer.scan.json";
import faehrmann from "./pages/faehrmann.scan.json";
import mayerXml from "./pages/mayer.musicxml?raw";
import mayer from "./pages/mayer.scan.json";
import mendelssohnXml from "./pages/mendelssohn.musicxml?raw";
import mendelssohn from "./pages/mendelssohn.scan.json";

// In a JSON file TypeScript sees lists of any length instead of pairs.
const scan = (found: unknown, xml: string) => ({...found as Omit<RawScan, "xml">, xml});

export const scans = {
  beyer: scan(beyer, beyerXml),
  faehrmann: scan(faehrmann, faehrmannXml),
  mayer: scan(mayer, mayerXml),
  mendelssohn: scan(mendelssohn, mendelssohnXml),
};
