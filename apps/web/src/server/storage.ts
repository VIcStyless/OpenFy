// SPDX-License-Identifier: AGPL-3.0-only
// Object storage abstraction: local filesystem (default) or any S3-compatible service
// (AWS S3, Cloudflare R2, MinIO, Backblaze B2…). Keys are always server-generated.
import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { AwsClient } from "aws4fetch";
import { env } from "./env";

export interface ObjectRange { start: number; end: number }
export interface ObjectStream { body: ReadableStream<Uint8Array>; size: number; range: ObjectRange | null; contentType?: string }

export interface StorageDriver {
  name: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string, range?: ObjectRange | null): Promise<ObjectStream | null>;
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
  usage(prefix?: string): Promise<{ objects: number; bytes: number }>;
}

const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{0,250}$/i;
function assertKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
}

class LocalDriver implements StorageDriver {
  name = "local";
  private root: string;
  constructor(dir: string) {
    // Relative STORAGE_DIR is resolved against the monorepo root (two levels above apps/web).
    this.root = isAbsolute(dir) ? dir : resolve(process.cwd(), "../..", dir);
  }
  private path(key: string) {
    assertKey(key);
    const p = normalize(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error("Invalid storage key");
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data, { flag: "wx" });
  }
  async size(key: string) {
    try { return (await stat(this.path(key))).size; } catch { return null; }
  }
  async get(key: string, range?: ObjectRange | null) {
    const size = await this.size(key);
    if (size == null) return null;
    const r = range ? { start: range.start, end: Math.min(range.end, size - 1) } : null;
    const node = createReadStream(this.path(key), r ? { start: r.start, end: r.end } : undefined);
    return { body: Readable.toWeb(node) as ReadableStream<Uint8Array>, size, range: r };
  }
  async delete(key: string) { await rm(this.path(key), { force: true }); }
  async usage(prefix = "") {
    let objects = 0, bytes = 0;
    const walk = async (d: string) => {
      let entries;
      try { entries = await readdir(d, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const p = join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else { objects++; bytes += (await stat(p)).size; }
      }
    };
    await walk(join(this.root, prefix));
    return { objects, bytes };
  }
}

class S3Driver implements StorageDriver {
  name = "s3";
  private client: AwsClient;
  constructor(private cfg: typeof env.s3) {
    this.client = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, region: cfg.region, service: "s3" });
  }
  private url(key: string, query = "") {
    assertKey(key);
    return `${this.cfg.endpoint.replace(/\/$/, "")}/${this.cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}${query}`;
  }
  async put(key: string, data: Buffer, contentType: string) {
    const res = await this.client.fetch(this.url(key), { method: "PUT", body: new Uint8Array(data), headers: { "Content-Type": contentType } });
    if (!res.ok) throw new Error(`S3 put failed: ${res.status}`);
  }
  async size(key: string) {
    const res = await this.client.fetch(this.url(key), { method: "HEAD" });
    return res.ok ? Number(res.headers.get("content-length")) : null;
  }
  async get(key: string, range?: ObjectRange | null) {
    const res = await this.client.fetch(this.url(key), { headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {} });
    if (res.status === 404 || !res.body) return null;
    if (!res.ok) throw new Error(`S3 get failed: ${res.status}`);
    const cr = res.headers.get("content-range"); // bytes start-end/size
    const m = cr ? /bytes (\d+)-(\d+)\/(\d+)/.exec(cr) : null;
    return {
      body: res.body,
      size: m ? Number(m[3]) : Number(res.headers.get("content-length")),
      range: m ? { start: Number(m[1]), end: Number(m[2]) } : null,
      contentType: res.headers.get("content-type") ?? undefined,
    };
  }
  async delete(key: string) { await this.client.fetch(this.url(key), { method: "DELETE" }); }
  async usage(prefix = "") {
    let objects = 0, bytes = 0, token: string | null = null;
    do {
      const q = `?list-type=2&prefix=${encodeURIComponent(prefix)}${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
      const res = await this.client.fetch(`${this.cfg.endpoint.replace(/\/$/, "")}/${this.cfg.bucket}${q}`);
      if (!res.ok) break;
      const xml = await res.text();
      for (const m of xml.matchAll(/<Size>(\d+)<\/Size>/g)) { objects++; bytes += Number(m[1]); }
      token = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null;
    } while (token);
    return { objects, bytes };
  }
}

let driver: StorageDriver | null = null;
export function storage(): StorageDriver {
  if (!driver) driver = env.storageDriver === "s3" ? new S3Driver(env.s3) : new LocalDriver(env.storageDir);
  return driver;
}

/** Parses a single `Range: bytes=a-b` header. Multi-range requests are served in full. */
export function parseRange(header: string | null, size: number): ObjectRange | null | "invalid" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  let start: number, end: number;
  if (m[1] === "" && m[2] !== "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  if (!Number.isFinite(start) || start >= size || end < start) return "invalid";
  return { start, end };
}

/** Streams an object with HTTP range support (required for seeking in <audio>). */
export async function serveObject(key: string, rangeHeader: string | null, contentType: string, cacheControl = "private, max-age=3600"): Promise<Response> {
  const s = storage();
  const size = await s.size(key);
  if (size == null) return new Response("Not found", { status: 404 });
  const range = parseRange(rangeHeader, size);
  if (range === "invalid") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const obj = await s.get(key, range);
  if (!obj) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  if (obj.range) {
    headers["Content-Range"] = `bytes ${obj.range.start}-${obj.range.end}/${size}`;
    headers["Content-Length"] = String(obj.range.end - obj.range.start + 1);
    return new Response(obj.body, { status: 206, headers });
  }
  headers["Content-Length"] = String(size);
  return new Response(obj.body, { status: 200, headers });
}
