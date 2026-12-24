// Makes small PDF files for the tests, in Node and in the browser.

const A4 = [595.28, 841.89];

/** In points of 1/72 inch. `draw` is what a PDF calls a content stream. `lost`: the file names the page but does not have it. */
interface Page { size?: number[]; draw?: string; lost?: boolean }

/** `locked`: opening it needs a password. */
export function makePdf(pages: Page[], {locked = false} = {}): string {
  const lock = `<</Filter /Standard /V 1 /R 2 /P -4 /O <${"5a".repeat(32)}> /U <${"a5".repeat(32)}>>>`;
  const objects = [
    "<</Type /Catalog /Pages 2 0 R>>",
    `<</Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(" ")}]>>`,
    "<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>",  // not in the file, so it is shown in another
    lock,
    ...pages.flatMap(({size = A4, draw = "", lost}, i) => [
      lost ? "<</Type /Pages /Parent 2 0 R /Count 1 /Kids [999 0 R]>>" : `<</Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.join(" ")}] /Resources <</Font <</F1 3 0 R>>>> /Contents ${6 + 2 * i} 0 R>>`,
      `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`,
    ]),
  ];
  let file = "%PDF-1.4\n";
  const places = objects.map((object, i) => {
    const place = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const table = file.length, trailer = `/Size ${objects.length + 1} /Root 1 0 R /ID [<00> <00>]${locked ? " /Encrypt 4 0 R" : ""}`;
  return `${file}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.join("")}trailer\n<<${trailer}>>\nstartxref\n${table}\n%%EOF\n`;
}
