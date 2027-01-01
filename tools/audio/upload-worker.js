// Temporary. upload.mjs deploys this, uses it, and deletes it.
const hash = s => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));

export default {
  async fetch(request, env) {
    const given = request.headers.get("Authorization") ?? "";
    if (!env.UPLOAD_KEY || !crypto.subtle.timingSafeEqual(await hash(given), await hash(`Bearer ${env.UPLOAD_KEY}`)))
      return new Response("Unauthorized", { status: 401 });

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/list") {
      const page = await env.AUDIO.list({ prefix: url.searchParams.get("prefix") ?? "", cursor: url.searchParams.get("cursor") ?? undefined });
      return Response.json({ objects: page.objects.map(o => [o.key, o.size]), cursor: page.truncated ? page.cursor : null });
    }
    if (request.method === "PUT" && /^\/\w+\/\d{6}\.mp3$/.test(url.pathname)) {
      // R2 rejects the upload if the bytes do not match the MD5.
      await env.AUDIO.put(url.pathname.slice(1), request.body, {
        md5: request.headers.get("X-MD5"),
        httpMetadata: { contentType: "audio/mpeg" },
      });
      return new Response("ok");
    }
    return new Response("Not found", { status: 404 });
  },
};
