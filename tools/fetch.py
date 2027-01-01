"""Download the sources into raw/ and the page fonts into site/fonts/. What is already there is kept.

The Mus'haf     the 604 pages of the King Fahd Complex print (QCF V2): words and lines from api.quran.com, one font for each page
The tafsirs     al-Sa'di (the printed edition), al-Baghawi and the i'rab of al-Da'as, from Tarteel's library through github.com/spa5k/tafsir_api
"""
import json, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).parent.parent
API = "https://api.quran.com/api/v4"

def get(job):
    url, path = job
    if path.exists():
        return
    for wait in (2, 5, 15, 0):
        try:
            body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
            if path.suffix == ".json":
                json.loads(body)
            path.write_bytes(body)
            return
        except Exception as e:
            error = e
            time.sleep(wait)
    raise SystemExit(f"{url}: {error}")

jobs = [(f"{API}/chapters?language=ar", ROOT / "raw/chapters.json")]
for n in range(1, 605):
    jobs.append((f"{API}/verses/by_page/{n}?words=true&word_fields=code_v2,text_uthmani,line_number,page_number&mushaf=1&per_page=50", ROOT / f"raw/v2_{n}.json"))
    jobs.append((f"https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p{n}.woff2", ROOT / f"site/fonts/p{n}.woff2"))
for s in range(1, 115):
    for name, folder in (("b308", "ar-tafsir-as-saadi"), ("baghawi", "ar-tafsir-al-baghawi"), ("daas", "alrab-al-quran-li-da-as")):
        jobs.append((f"https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/{folder}/{s}.json", ROOT / f"raw/{name}_{s}.json"))
for folder in ("raw", "site/fonts"):
    (ROOT / folder).mkdir(exist_ok=True)
with ThreadPoolExecutor(8) as pool:
    list(pool.map(get, jobs))
print(len(jobs), "files are here")
