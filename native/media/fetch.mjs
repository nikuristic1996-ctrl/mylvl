// Downloads the OCR and pose files that are packed into the native apps (never into the web app) from their official
// sources into native/media/files. Every download must match the pinned checksum in media.lock.json.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, "files");
const lockText = await readFile(join(here, "media.lock.json"), "utf8");

/** The regular files of a tar archive (npm packages: ustar with short names). */
export function tarEntries(tar) {
  const entries = new Map();
  for (let offset = 0; offset + 512 <= tar.length && tar[offset] !== 0;) {
    const text = (start, length) => tar.subarray(offset + start, offset + start + length).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(text(124, 12).trim(), 8), type = text(156, 1), prefix = text(345, 155);
    if (type === "0" || type === "") entries.set((prefix ? `${prefix}/` : "") + text(0, 100), tar.subarray(offset + 512, offset + 512 + size));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

async function download({ name, url, integrity }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (`sha512-${createHash("sha512").update(bytes).digest("base64")}` !== integrity) throw new Error("checksum does not match media.lock.json");
      return bytes;
    } catch (error) {
      if (attempt === 3) throw new Error(`${name}: ${error.message}`);
      await new Promise((resolve) => { setTimeout(resolve, 2_000 * attempt); });
    }
  }
}

const stamp = createHash("sha256").update(lockText).digest("hex");
if (await readFile(join(target, "stamp"), "utf8").catch(() => "") === stamp) process.exit(0);
const { packages } = JSON.parse(lockText);
const work = `${target}.new`;
await rm(work, { recursive: true, force: true });
const notices = ["OCR and pose recognition in this app use these unmodified components:", ""];
for (const item of packages) {
  const bytes = await download(item);
  const entries = item.url.endsWith(".tgz") ? tarEntries(gunzipSync(bytes)) : new Map([["", bytes]]);
  for (const [from, to] of Object.entries(item.files)) {
    const content = entries.get(from);
    if (!content) throw new Error(`${item.name}: ${from} is missing`);
    await mkdir(dirname(join(work, to)), { recursive: true });
    // Language data is stored unpacked: Android's packager silently removes a ".gz" ending from app files.
    await writeFile(join(work, to), from.endsWith(".gz") ? gunzipSync(content) : content);
  }
  notices.push(`${item.name} – ${item.license} – ${item.url}`);
}
await writeFile(join(work, "licenses/NOTICE.txt"), `${notices.join("\n")}\n`);
await writeFile(join(work, "stamp"), stamp);
await rm(target, { recursive: true, force: true });
await rename(work, target);
console.log(`${packages.length} media packages verified and unpacked.`);
