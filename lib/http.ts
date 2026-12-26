import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { gzip, gzipSync } from "node:zlib";
import { clubMode } from "./club-mode";

const gzipAsync = promisify(gzip);

/** On a court's own computer the most a range without an end ("from here on") is answered with. A browser opens six
 *  connections to it at most (plain HTTP/1.1 in the club), and a clip's page has a `<video>` for every camera: each
 *  of them held one with the whole file behind it, so that with six cameras nothing else on the page got an answer for
 *  14 seconds, and the seventh and eighth picture stayed black (2026-12-24). The player asks for the next piece by
 *  itself; 4 MB were still too much. Not for a download (`?download=1`): a phone goes on with one that broke off by
 *  such a range, and would take the piece for the whole file. */
const OPEN_RANGE_MAX = 1024 * 1024;

/** Serve a local file with HTTP Range support, so a `<video>` element can
 *  seek inside a saved clip without downloading it whole. */
export async function serveFile(
  req: Request,
  absPath: string,
  contentType = "video/mp4",
  downloadName?: string,
): Promise<Response> {
  let size: number;
  try {
    size = (await stat(absPath)).size;
  } catch {
    return new Response("not found", { status: 404 });
  }
  return serveBytes(req, size, (start, end) => createReadStream(absPath, { start, end }), contentType, downloadName);
}

/** The same for bytes that lie in no file of their own: `read` gives those from `start` to `end`, both included
 *  (lib/game-film.ts). `tag`: names exactly these bytes; a download that broke off only goes on in the same ones.
 *  `save`: to be kept, not looked at (a browser inside another app downloads nothing else). */
export function serveBytes(
  req: Request,
  size: number,
  read: (start: number, end: number) => Readable,
  contentType = "video/mp4",
  downloadName?: string,
  { tag, save = false }: { tag?: string; save?: boolean } = {},
): Response {
  const base: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  };
  if (tag) base.ETag = `"${tag}"`;
  // A header has plain letters only: the name as it is goes in the second form, which every browser prefers. (Its
  // apostrophes, brackets and stars mean something there.)
  if (downloadName) {
    const own = encodeURIComponent(downloadName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    base["Content-Disposition"] = `${save ? "attachment" : "inline"}; filename="${downloadName.replace(/[^\w.-]+/g, "_")}"; filename*=UTF-8''${own}`;
  }

  const only = req.headers.get("if-range");
  const range = tag && only && only !== base.ETag ? null : req.headers.get("range");
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (m) {
    let start: number;
    let end: number;
    if (m[1] === "") {
      // suffix range: last N bytes
      const n = Number(m[2]);
      start = Math.max(0, size - n);
      end = size - 1;
    } else {
      start = Number(m[1]);
      const inPieces = clubMode() && new URL(req.url).searchParams.get("download") !== "1";
      const to = m[2] !== "" ? Number(m[2]) : inPieces ? start + OPEN_RANGE_MAX - 1 : size - 1;
      end = Math.min(to, size - 1);
    }
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    return new Response(Readable.toWeb(read(start, end)) as unknown as ReadableStream, {
      status: 206,
      headers: {
        ...base,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }

  return new Response(Readable.toWeb(read(0, size - 1)) as unknown as ReadableStream, {
    status: 200,
    headers: { ...base, "Content-Length": String(size) },
  });
}

/** Bodies up to this size are gzipped in place (~0.2 ms at most: less than
 *  handing them to another thread and back); larger ones on zlib's threads. */
const GZIP_IN_PLACE_MAX = 16 * 1024;

/** A text body that may go out many times: its bytes, and its gzip made once
 *  and kept. A camera's full replay playlist goes to every player that starts
 *  (lib/recordings.ts playlistBody), the court's marks to every replay page
 *  (lib/marks.ts). A large gzip runs on zlib's threads, not on the one
 *  JavaScript thread: a 4 h playlist (0.4-0.5 MB of text with 2 s segments,
 *  ~1 MB with a detector camera's 1 s ones) took 2-4 ms of gzipSync on the
 *  event loop (measured 2026-12-10; ~7 ms at 1 MB) for every player start,
 *  other viewers' segments waiting behind it. Read by shape, never
 *  `instanceof`: the dev server gives each route its own copy of this
 *  module. */
export class TextBody {
  readonly raw: Buffer;
  /** The gzip, once made. */
  gz: Buffer | null = null;
  private making: Promise<Buffer> | null = null;

  constructor(text: string) {
    this.raw = Buffer.from(text, "utf8");
  }

  /** The gzip if it is made, or made now when the body is small. */
  gzipped(): Buffer | null {
    if (!this.gz && this.raw.length <= GZIP_IN_PLACE_MAX) this.gz = gzipSync(this.raw, { level: 6 });
    return this.gz;
  }

  gzip(): Promise<Buffer> {
    if (this.gz) return Promise.resolve(this.gz);
    return (this.making ??= gzipAsync(this.raw, { level: 6 }).then(
      (g) => (this.gz = g),
      (e: unknown) => {
        this.making = null; // the next response tries again
        throw e;
      },
    ));
  }
}

/** A text response, gzipped when the client accepts it and it is worth it.
 *  Used for HLS playlists: four hours of segments is ~400 KB of text that
 *  compresses about tenfold, and the host proxy does not compress
 *  application/vnd.apple.mpegurl by itself. Pass a TextBody to reuse its
 *  gzip across responses. Returns at once, so callers can still set headers
 *  on it: a large gzip not made yet streams as soon as zlib has it (no
 *  Content-Length on that one response). */
export function textResponse(req: Request, body: string | TextBody, contentType: string, status = 200): Response {
  const b = typeof body === "string" ? new TextBody(body) : body;
  const headers: Record<string, string> = { "Content-Type": contentType, "Cache-Control": "no-store", Vary: "Accept-Encoding" };
  if (b.raw.length > 2048 && /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) {
    headers["Content-Encoding"] = "gzip";
    const done = b.gzipped();
    if (done) {
      headers["Content-Length"] = String(done.length);
      return new Response(done as unknown as BodyInit, { status, headers });
    }
    const gz = b.gzip();
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        try {
          // a copy: the kept gzip is shared by every response of this body
          c.enqueue(new Uint8Array(await gz));
          c.close();
        } catch (e) {
          c.error(e);
        }
      },
    });
    return new Response(stream, { status, headers });
  }
  headers["Content-Length"] = String(b.raw.length);
  return new Response(b.raw as unknown as BodyInit, { status, headers });
}

/** True when the request's If-None-Match names `etag`. Compared without W/
 *  and quotes, and without the "-gzip" / "-zstd" / "-br" a compressing proxy
 *  may add to a tag it passes on (the same rule as /api/overlay/<camera>). */
export function etagMatches(req: Request, etag: string): boolean {
  const have = req.headers.get("if-none-match");
  if (!have) return false;
  const norm = (v: string) =>
    v
      .trim()
      .replace(/^W\//, "")
      .replace(/"/g, "")
      .replace(/-(gzip|zstd|br)$/, "");
  const want = norm(etag);
  return have.split(",").some((v) => v.trim() === "*" || norm(v) === want);
}

/** Bytes that never change for a given URL (content-addressed or cut from a
 *  finished recording): the browser may keep them. */
export function immutableBytes(buf: Buffer, contentType: string): Response {
  return new Response(buf as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
