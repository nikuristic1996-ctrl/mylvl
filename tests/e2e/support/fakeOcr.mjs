// Phase 8.4c: local stand-in for the Tesseract CDN module (fixed synthetic word boxes, no image leaves the page).
// Two OCR passes disagree on the day, so the date is flagged as uncertain and must be reviewed.
export const TESSERACT_PATTERN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@6\.0\.1\/dist\/tesseract\.esm\.min\.js/;
const w = (text, x0, y0, x1, y1) => ({ text, x0, y0, x1, y1 });
const header = (day) => [w("Laufen", 20, 20, 120, 50), w(day + ".", 20, 60, 44, 80), w("Okt.", 50, 60, 100, 80), w("2026", 106, 60, 160, 80), w("@", 166, 60, 180, 80), w("07:05", 186, 60, 250, 80)];
const metrics = [w("8,40", 20, 120, 90, 150), w("km", 96, 126, 130, 150), w("Distanz", 20, 160, 110, 180), w("0:42:00", 260, 120, 370, 150), w("Gesamtzeit", 260, 160, 380, 180)];
const ocrReads = [[...header("5"), ...metrics], [...header("6"), ...metrics]];

/** Text lines of a synthetic screen as word boxes, top to bottom; two spaces or more separate columns. */
const linesToWords = (lines) => lines.flatMap((line, row) => line.split(/ {2,}/).flatMap((cell, column) => { let x = 20 + column * 230; return cell.split(" ").map((text) => { const word = w(text, x, 20 + row * 34, x + text.length * 11, 42 + row * 34); x = word.x1 + 7; return word; }); }));
/** `delayMs` slows every recognition pass down so the progress view can be observed. */
export function fakeTesseract({ delayMs = 0, lines } = {}) {
  const ocrReadsUsed = lines ? [linesToWords(lines)] : ocrReads;
  return `
const reads = ${JSON.stringify(ocrReadsUsed)};
const box = (word, f) => ({ x0: word.x0 * f, y0: word.y0 * f, x1: word.x1 * f, y1: word.y1 * f });
const scale = (word, f) => ({ text: word.text, confidence: 95, bbox: box(word, f), symbols: [...word.text].map((ch, i, all) => { const step = (word.x1 - word.x0) / all.length; return { text: ch, confidence: 95, bbox: { x0: (word.x0 + i * step) * f, y0: word.y0 * f, x1: (word.x0 + (i + 1) * step) * f, y1: word.y1 * f } }; }) });
export default { createWorker: async () => { let call = 0; return { setParameters: async () => {}, terminate: async () => {},
  recognize: async (canvas) => { await new Promise((r) => setTimeout(r, ${Number(delayMs)})); const words = reads[Math.min(call, reads.length - 1)]; call += 1;
    return { data: { text: "", confidence: 90, blocks: [{ paragraphs: [{ lines: [{ words: words.map((word) => scale(word, canvas.width / 500)) }] }] }] } }; } }; } };`;
}

/** A white synthetic PNG created in the page (no real screenshot). */
export async function syntheticPng(page) {
  const data = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 500; c.height = 900; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 500, 900); return c.toDataURL("image/png"); });
  return Buffer.from(data.split(",")[1], "base64");
}
