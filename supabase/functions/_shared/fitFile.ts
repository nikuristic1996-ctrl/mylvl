import { recordingCollector, type Recording } from "../../../shared/domain/activitySections/recording.ts";

/**
 * Reads a FIT activity file (or the ZIP that Garmin delivers) in memory, with fixed limits. The file is never stored or
 * logged. The decoder is the official Garmin FIT JavaScript SDK; it is passed in, so nothing of it is part of this
 * repository (licence: docs/GARMIN_SECTIONS.md).
 */
export const FIT_LIMITS = Object.freeze({
  /** Upload or download, and unpacked file. An hour of running recorded every second is about 0.2 MB. */
  bytes: 4_000_000, zipEntries: 10, messages: 200_000, milliseconds: 5_000,
});
export type FitErrorCode = "file_too_large" | "not_a_fit_file" | "zip_unsupported" | "zip_damaged" | "file_too_complex" | "file_unreadable";
/** Carries only a fixed code: messages of the decoder could quote the content of the file. */
export class FitFileError extends Error { readonly code: FitErrorCode; constructor(code: FitErrorCode) { super(code); this.name = "FitFileError"; this.code = code; } }

type Definition = { developerFieldDefinitions?: Array<{ size: number }>; fieldDefinitions?: Array<{ size: number }> };
export type FitSdk = {
  Stream: { fromArrayBuffer(buffer: ArrayBuffer): unknown };
  // deno-lint-ignore no-explicit-any
  Decoder: new (stream: any) => { isFIT(): boolean; read(options: Record<string, unknown>): { errors: unknown[] } };
};

/** Reads a body up to the limit and stops there, whatever its header promises. */
export async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number = FIT_LIMITS.bytes): Promise<Uint8Array> {
  if (!body) throw new FitFileError("not_a_fit_file");
  const reader = body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel().catch(() => undefined); throw new FitFileError("file_too_large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(size); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

const isZip = (b: Uint8Array) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
/** Unpacks the only .fit file of a ZIP. Names are used to choose it and never leave this function. */
export async function unzipFit(bytes: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), damaged = () => new FitFileError("zip_damaged");
  try {
    let end = bytes.length - 22; const stop = Math.max(0, end - 65_535);
    while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < stop) throw damaged();
    const count = view.getUint16(end + 10, true); let at = view.getUint32(end + 16, true);
    if (count > FIT_LIMITS.zipEntries) throw new FitFileError("zip_unsupported");
    const found: Array<{ flags: number; method: number; packed: number; size: number; offset: number }> = [];
    for (let i = 0; i < count; i += 1) {
      if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
      const name = view.getUint16(at + 28, true), text = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name));
      if (/\.fit$/i.test(text)) found.push({ flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true) });
      at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    if (found.length !== 1) throw new FitFileError("zip_unsupported");
    const f = found[0];
    if (f.flags & 1 || (f.method !== 0 && f.method !== 8)) throw new FitFileError("zip_unsupported");
    if (f.size > FIT_LIMITS.bytes) throw new FitFileError("file_too_large");
    if (view.getUint32(f.offset, true) !== 0x04034b50) throw damaged();
    const from = f.offset + 30 + view.getUint16(f.offset + 26, true) + view.getUint16(f.offset + 28, true);
    if (from + f.packed > bytes.length) throw damaged();
    const packed = bytes.slice(from, from + f.packed);
    const out = f.method === 0 ? packed : await readLimited(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")));
    if (out.length !== f.size) throw damaged();
    return out;
  } catch (e) { throw e instanceof FitFileError ? e : damaged(); }
}

/** Decodes a FIT file. A cut off file gives what could be read, marked as incomplete; anything else unusable is an error. */
export async function readFitFile(input: Uint8Array, sdk: FitSdk, clock: () => number = () => performance.now()): Promise<Recording> {
  if (input.length > FIT_LIMITS.bytes) throw new FitFileError("file_too_large");
  const bytes = isZip(input) ? await unzipFit(input) : input;
  const collector = recordingCollector(), start = clock(); let limit = false;
  const guard = (bad: boolean) => { if (bad) { limit = true; throw new Error("limit"); } };
  let intact = false;
  try {
    const decoder = new sdk.Decoder(sdk.Stream.fromArrayBuffer(bytes.slice().buffer as ArrayBuffer));
    if (!decoder.isFIT()) throw new FitFileError("not_a_fit_file");
    const { errors } = decoder.read({
      // Fields without a length would let a tiny file keep the decoder busy for very long.
      mesgDefinitionListener: (d: Definition) => guard([...(d.fieldDefinitions ?? []), ...(d.developerFieldDefinitions ?? [])].some((f) => !(f.size > 0)) || clock() - start > FIT_LIMITS.milliseconds),
      mesgListener: (kind: number, message: Record<string, unknown>) => { guard(collector.messages >= FIT_LIMITS.messages || (collector.messages % 500 === 0 && clock() - start > FIT_LIMITS.milliseconds)); collector.add(kind, message); },
      mergeHeartRates: false, decodeMemoGlobs: false, includeUnknownData: false,
    });
    intact = errors.length === 0;
  } catch (e) { throw e instanceof FitFileError ? e : new FitFileError("file_unreadable"); }
  if (limit) throw new FitFileError("file_too_complex");
  if (!intact && collector.messages < 2) throw new FitFileError("file_unreadable");
  return collector.finish(intact);
}
