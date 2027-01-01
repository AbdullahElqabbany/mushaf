// Answers what is not a file of the site: /audio/{folder}/{SSSAAA}.mp3, from the bucket.
const PATH = /^\/audio\/(Husary_128kbps|Husary_128kbps_Mujawwad|Husary_Muallim_128kbps|Minshawy_Murattal_128kbps|Minshawy_Mujawwad_192kbps|Minshawy_Teacher_128kbps)\/\d{6}\.mp3$/;
const CORS = { "Access-Control-Allow-Origin": "*" };
const notFound = () => new Response("Not found", { status: 404, headers: CORS });

// A file that is not in the bucket yet comes from the site it is copied from.
async function fromSource(request, key) {
  const range = request.headers.get("Range");
  const r = await fetch(`https://everyayah.com/data/${key}`, { method: request.method, headers: range ? { Range: range } : {} });
  if (!r.ok) return notFound();
  const headers = new Headers({ ...CORS, "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400" });
  for (const h of ["Content-Length", "Content-Range"]) if (r.headers.has(h)) headers.set(h, r.headers.get(h));
  return new Response(r.body, { status: r.status, headers });
}

// null: ignore the header and send the whole file. false: cannot be satisfied (416).
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const n = Math.min(Number(m[2]), size);
    return n ? { offset: size - n, length: n } : false;
  }
  const start = Number(m[1]), end = m[2] ? Number(m[2]) : Infinity;
  if (end < start) return null;
  if (start >= size) return false;
  return { offset: start, length: Math.min(end, size - 1) - start + 1 };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const get = request.method === "GET";
    if ((!get && request.method !== "HEAD") || !PATH.test(pathname)) return notFound();
    const key = pathname.slice("/audio/".length);
    const wanted = get && request.headers.get("Range");
    const cached = request.headers.get("If-None-Match");

    // A plain GET reads once. The other cases need the size or the ETag first.
    let object = get && !wanted && !cached ? await env.AUDIO.get(key) : await env.AUDIO.head(key);
    if (!object) return fromSource(request, key);

    const headers = new Headers({
      ...CORS,
      "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, ETag",
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: object.httpEtag,
    });
    if (cached?.split(",").some(t => t.trim().replace(/^W\//, "") === object.httpEtag))
      return new Response(null, { status: 304, headers });

    const ifRange = request.headers.get("If-Range");
    const range = wanted && (!ifRange || ifRange === object.httpEtag) ? parseRange(wanted, object.size) : null;
    if (range === false) {
      headers.set("Content-Range", `bytes */${object.size}`);
      headers.delete("Cache-Control");
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Length", range ? range.length : object.size);
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    if (!get) return new Response(null, { headers });
    if (!object.body) object = await env.AUDIO.get(key, range ? { range } : undefined);
    if (!object) return notFound();
    return new Response(object.body, { status: range ? 206 : 200, headers });
  },
};
