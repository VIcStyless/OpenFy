// SPDX-License-Identifier: AGPL-3.0-only
// Identify uploaded files by their content (magic bytes), never by the client-supplied
// filename or Content-Type.
import "server-only";

export type SniffResult = { mime: string; ext: string } | null;

export function sniffAudio(buf: Buffer): SniffResult {
  if (buf.length < 12) return null;
  const ascii = (o: number, n: number) => buf.subarray(o, o + n).toString("latin1");
  if (ascii(0, 3) === "ID3") return { mime: "audio/mpeg", ext: "mp3" };
  if (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0) {
    // MPEG audio frame sync (MP3) vs ADTS AAC (layer bits == 00)
    return (buf[1]! & 0x06) === 0 ? { mime: "audio/aac", ext: "aac" } : { mime: "audio/mpeg", ext: "mp3" };
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE") return { mime: "audio/wav", ext: "wav" };
  if (ascii(0, 4) === "fLaC") return { mime: "audio/flac", ext: "flac" };
  if (ascii(0, 4) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
  if (ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (["M4A ", "M4B ", "mp42", "isom", "dash", "mp41"].includes(brand)) return { mime: "audio/mp4", ext: "m4a" };
  }
  return null;
}

export function sniffImage(buf: Buffer): SniffResult {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG") return { mime: "image/png", ext: "png" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null; // SVG and others intentionally rejected (script risk)
}
