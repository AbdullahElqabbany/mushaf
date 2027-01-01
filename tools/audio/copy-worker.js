// Copies the recitations from everyayah.com into the bucket, inside Cloudflare, so no computer has to stay on.
// One Copier for each folder works through manifest.txt ("folder/SSSAAA.mp3 md5" on each line), a few files at a time.
// A file that differs from the manifest was replaced on the site after the zips were made: the site's copy is kept and listed as changed.
// Open /start to begin or to go on, and /status to see how far it is.
import { DurableObject } from "cloudflare:workers";

const BATCH = 40, AT_ONCE = 4; // the free plan allows 50 outside requests in one run

export class Copier extends DurableObject {
  async start(folder) {
    await this.ctx.storage.put("folder", folder);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now());
  }

  async status() {
    const s = await this.ctx.storage.get(["next", "total", "bad", "changed", "error"]);
    return { next: s.get("next") ?? 0, total: s.get("total"), bad: s.get("bad") ?? [], changed: s.get("changed") ?? [], error: s.get("error"), running: !!(await this.ctx.storage.getAlarm()) };
  }

  async alarm() {
    const folder = await this.ctx.storage.get("folder");
    this.list ??= (await (await this.env.AUDIO.get("manifest.txt")).text()).split("\n").filter(l => l.startsWith(folder + "/")).map(l => l.split(" "));
    const next = (await this.ctx.storage.get("next")) ?? 0;
    let bad = (await this.ctx.storage.get("bad")) ?? [];
    const changed = (await this.ctx.storage.get("changed")) ?? [];
    const queue = this.list.slice(next, next + BATCH);
    if (!queue.length) { // at the end, try again what failed
      const again = bad.slice(0, BATCH);
      queue.push(...this.list.filter(f => again.includes(f[0])));
      bad = bad.slice(BATCH);
    }
    if (!queue.length) return;
    await this.ctx.storage.setAlarm(Date.now() + 120_000); // if this run is cut short, try again
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let f; (f = queue.shift());) {
        const [key, md5] = f;
        try {
          if ((await this.env.AUDIO.head(key))?.etag === md5) continue;
          const r = await fetch(`https://everyayah.com/data/${key}`);
          if (!r.ok) throw Error(`HTTP ${r.status}`);
          const bytes = await r.arrayBuffer();
          if (bytes.byteLength !== Number(r.headers.get("Content-Length"))) throw Error("cut short");
          const { etag } = await this.env.AUDIO.put(key, bytes, { httpMetadata: { contentType: "audio/mpeg" } });
          if (etag !== md5 && !changed.includes(key)) changed.push(key);
        } catch (e) {
          bad.push(key);
          await this.ctx.storage.put("error", `${key}: ${e.message}`);
        }
      }
    }));
    await this.ctx.storage.put({ next: Math.min(next + BATCH, this.list.length), total: this.list.length, bad, changed });
    if (next + BATCH < this.list.length) await this.ctx.storage.setAlarm(Date.now());
    else if (bad.length) await this.ctx.storage.setAlarm(Date.now() + 30_000);
    else await this.ctx.storage.deleteAlarm();
  }
}

const FOLDERS = ["Husary_128kbps", "Husary_128kbps_Mujawwad", "Husary_Muallim_128kbps", "Minshawy_Murattal_128kbps", "Minshawy_Mujawwad_192kbps", "Minshawy_Teacher_128kbps"];
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const copier = f => env.COPIER.get(env.COPIER.idFromName(f));
    if (pathname === "/list") { // what is in the bucket, a thousand at a time
      const { objects, truncated, cursor } = await env.AUDIO.list({ cursor: new URL(request.url).searchParams.get("cursor") ?? undefined, prefix: new URL(request.url).searchParams.get("prefix") ?? undefined });
      return Response.json({ files: objects.map(o => [o.key, o.size, o.etag]), cursor: truncated ? cursor : null });
    }
    if (pathname === "/start") await Promise.all(FOLDERS.map(f => copier(f).start(f)));
    else if (pathname !== "/status") return new Response("Not found", { status: 404 });
    return Response.json(Object.fromEntries(await Promise.all(FOLDERS.map(async f => [f, await copier(f).status()]))));
  },
};
