// Upload audio/files/{folder}/*.mp3 to the R2 bucket mushaf-audio. Safe to run again.
//   CLOUDFLARE_ACCOUNT_ID=... node tools/audio/upload.mjs
// Local test: UPLOAD_KEY=... node tools/audio/upload.mjs --url http://127.0.0.1:8788 --files <dir>
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const { values: args } = parseArgs({ options: { url: { type: "string" }, files: { type: "string" }, jobs: { type: "string", default: "24" } } });
const files = resolve(args.files ?? join(root, "audio/files"));
const FOLDERS = ["Husary_128kbps", "Husary_128kbps_Mujawwad", "Husary_Muallim_128kbps",
  "Minshawy_Murattal_128kbps", "Minshawy_Mujawwad_192kbps", "Minshawy_Teacher_128kbps"];
const verses = JSON.parse(readFileSync(join(root, "raw/chapters.json"), "utf8")).chapters.flatMap(c =>
  Array.from({ length: c.verses_count }, (_, i) => String(c.id).padStart(3, "0") + String(i + 1).padStart(3, "0") + ".mp3"));

if (!args.url && !process.env.CLOUDFLARE_ACCOUNT_ID) throw Error("Set CLOUDFLARE_ACCOUNT_ID to the account that holds the audio.");

const local = [];
for (const folder of FOLDERS) {
  const present = new Set(existsSync(join(files, folder)) ? readdirSync(join(files, folder)) : []);
  const names = verses.filter(n => present.has(n));
  if (!args.url && names.length !== verses.length) throw Error(`${folder}: ${names.length} of ${verses.length} files in ${files}`);
  for (const name of names) local.push({ key: `${folder}/${name}`, path: join(files, folder, name), size: statSync(join(files, folder, name)).size });
}

const wrangler = (command, input) => execSync(`npx -y wrangler@4 ${command}`, { cwd: here, input, encoding: "utf8", stdio: "pipe" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = args.url ? process.env.UPLOAD_KEY : randomBytes(32).toString("hex");
let base = args.url, deployed = false;

function removeWorker() {
  if (!deployed) return;
  try {
    wrangler("delete -c wrangler.upload.jsonc --force");
    deployed = false;
    console.log("Temporary upload Worker deleted.");
  } catch {
    console.error("Could not delete the temporary Worker. Run: npx wrangler@4 delete -c tools/audio/wrangler.upload.jsonc");
    process.exitCode = 1;
  }
}
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => { removeWorker(); process.exit(130); });

async function call(path, init = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(base + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(300_000) });
      if (response.ok) return response;
      await response.body?.cancel();
      throw Error(`HTTP ${response.status}`);
    } catch (error) {
      if (attempt === 8) throw Error(`${path}: ${error.message}`);
      await sleep(Math.min(1000 * 2 ** attempt, 30_000));
    }
  }
}

async function remoteSizes() {
  const sizes = new Map();
  for (const folder of FOLDERS) {
    let cursor = "";
    do {
      const page = await (await call(`/list?prefix=${folder}/&cursor=${encodeURIComponent(cursor)}`)).json();
      for (const [k, size] of page.objects) sizes.set(k, size);
      cursor = page.cursor;
    } while (cursor);
  }
  return sizes;
}

try {
  if (!args.url) {
    try { wrangler("r2 bucket create mushaf-audio -c wrangler.upload.jsonc"); console.log("Bucket mushaf-audio created."); }
    catch (e) { if (!/already (exists|own)/i.test(e.stdout + e.stderr)) throw Error(`Could not create the bucket. Is R2 on?\n${e.stdout}${e.stderr}`); }
    deployed = true;
    const out = wrangler("deploy -c wrangler.upload.jsonc");
    base = out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0];
    if (!base) throw Error(`No workers.dev address in the deploy output:\n${out}`);
    wrangler("secret put UPLOAD_KEY -c wrangler.upload.jsonc", key);
    console.log("Temporary upload Worker deployed. Waiting for it to answer.");
    await sleep(10_000);
  }
  if (!key) throw Error("Set UPLOAD_KEY for a local test.");

  const existing = await remoteSizes();
  const todo = local.filter(f => existing.get(f.key) !== f.size);
  const total = todo.reduce((sum, f) => sum + f.size, 0);
  console.log(`${local.length} local files, ${local.length - todo.length} already uploaded, ${todo.length} to upload (${(total / 1e9).toFixed(2)} GB).`);

  let next = 0, done = 0, bytes = 0;
  const failed = [], started = Date.now();
  const progress = () => {
    const rate = bytes / (Math.max(Date.now() - started, 1) / 1000);
    console.log(`${done}/${todo.length} files, ${(bytes / 1e9).toFixed(2)}/${(total / 1e9).toFixed(2)} GB, ${(rate / 1e6).toFixed(1)} MB/s, ${rate ? Math.ceil((total - bytes) / rate / 60) : "?"} min left, ${failed.length} failed`);
  };
  const timer = setInterval(progress, 10_000);
  await Promise.all(Array.from({ length: Number(args.jobs) }, async () => {
    while (next < todo.length) {
      const file = todo[next++];
      try {
        const body = readFileSync(file.path);
        await call(`/${file.key}`, { method: "PUT", body, headers: { "X-MD5": createHash("md5").update(body).digest("hex") } });
        done++; bytes += file.size;
      } catch (error) { failed.push(error.message); }
    }
  }));
  clearInterval(timer);
  progress();

  const after = await remoteSizes();
  for (const folder of FOLDERS) {
    const mine = local.filter(f => f.key.startsWith(folder + "/"));
    console.log(`${folder}: ${mine.filter(f => after.get(f.key) === f.size).length}/${mine.length}`);
  }
  const wrong = local.filter(f => after.get(f.key) !== f.size).length;
  if (wrong) {
    console.error(`${wrong} files are not uploaded. Run the command again.`, failed.slice(0, 5));
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  removeWorker();
}
