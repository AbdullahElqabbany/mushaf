"""Turn raw/ into data/. Run tools/fetch.py first.

data/index.json      surahs (name, verses, page), the page of every verse, the first page of every juz
data/pages/N.json    l: the lines of the Mus'haf page, t: the tafsir of its verses
"""
import collections, json, re
from pathlib import Path

ROOT = Path(__file__).parent.parent
RAW = ROOT / "raw"
read = lambda name: json.loads((RAW / name).read_text("utf-8"))

def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")

# The source puts these four words, each the last of its line, one line too high: that line is too wide to fit and
# the next one too narrow by the same amount. The widths of the letters in the fonts show it. (verse, word): line
MOVED = {("2:181", 5): 15, ("8:6", 10): 12, ("29:33", 11): 6, ("36:52", 10): 13}

surahs = read("chapters.json")["chapters"]
SPELLING = {"ابراهيم": "إبراهيم", "الانسان": "الإنسان", "الإنفطار": "الانفطار", "الإنشقاق": "الانشقاق"}  # slips in the source
for c in surahs:
    c["name_arabic"] = SPELLING.get(c["name_arabic"], c["name_arabic"])
words = collections.defaultdict(lambda: collections.defaultdict(list))  # page, line: (surah, verse, glyph)
page_of, juz_page, seen = {}, {}, []
for n in range(1, 605):
    for v in read(f"v2_{n}.json")["verses"]:
        s, a = map(int, v["verse_key"].split(":"))
        seen.append((s, a))
        for w in v["words"]:
            line = MOVED.get((v["verse_key"], w["position"]), w["line_number"])
            words[w["page_number"]][line].append((s, a, w["code_v2"]))
        pages = {w["page_number"] for w in v["words"]}
        assert len(pages) == 1, f"{s}:{a} is on two pages"
        page_of[s, a] = pages.pop()
        juz_page.setdefault(v["juz_number"], page_of[s, a])
assert seen == [(c["id"], a) for c in surahs for a in range(1, c["verses_count"] + 1)], "a verse is missing or out of order"

# The source leaves the lines of a surah's title and its basmalah empty. They go on the lines above its first verse.
heads = collections.defaultdict(dict)
for c in surahs:
    s = c["id"]
    page = page_of[s, 1]
    line = min(l for l, ws in words[page].items() if any(w[:2] == (s, 1) for w in ws))
    for kind in ["h"] if s in (1, 9) else ["b", "h"]:
        page, line = (page, line - 1) if line > 1 else (page - 1, 15)
        assert line not in words[page] and line not in heads[page], f"line {line} of page {page} is taken"
        heads[page][line] = [kind, s]
for p in range(3, 605):
    assert set(words[p]) | set(heads[p]) == set(range(1, 16)), f"page {p} does not have 15 lines"

# The tafsir comes in passages. Inside a passage, {6} or {8 - 9} says which verses the next words explain.
MARK = re.compile(r"\{\s*(\d+)(?:\s*[ـ\-–]+\s*\d+)*?(?:\s*[ـ\-–]+\s*(\d+))?\s*\}")
tafsir = collections.defaultdict(list)  # page: [surah, from, to, text]
for c in surahs:
    s, passages = c["id"], []
    for x in read(f"b308_{s}.json"):
        if passages and passages[-1][2] == x["text"]:
            passages[-1][1] = x["ayah"]
        else:
            passages.append([x["ayah"], x["ayah"], x["text"]])
    for first, last, text in passages:
        marks = list(MARK.finditer(text))
        cuts = [(int(m[1]), int(m[2] or m[1]), m.end(), n.start() if n else len(text)) for m, n in zip(marks, marks[1:] + [None])]
        if not cuts or any(not first <= a <= b <= last for a, b, *_ in cuts):  # a misprinted number: keep the passage whole
            cuts = [(first, last, 0, len(text))]
        for a, b, i, j in cuts:
            body = "\n".join(l.strip() for l in text[i:j].split("\n") if l.strip(" *"))
            if body:
                for p in sorted({page_of[s, v] for v in range(a, b + 1)}):
                    tafsir[p].append([s, a, b, body])

(ROOT / "data/pages").mkdir(parents=True, exist_ok=True)
for p in range(1, 605):
    lines = []
    for l in sorted(set(words[p]) | set(heads[p])):
        if l in heads[p]:
            lines.append(heads[p][l])
            continue
        runs = []  # the words of one verse on this line, joined
        for s, a, g in words[p][l]:
            if runs and runs[-1][:2] == [s, a]:
                runs[-1][2] += " " + g
            else:
                runs.append([s, a, g])
        lines.append(runs)
    write(ROOT / f"data/pages/{p}.json", {"l": lines, "t": tafsir[p]})
write(ROOT / "data/index.json", {
    "surahs": [[c["name_arabic"], c["verses_count"]] for c in surahs],
    "pages": [[page_of[c["id"], a] for a in range(1, c["verses_count"] + 1)] for c in surahs],
    "juz": [juz_page[j] for j in range(1, 31)],
    "basmalah": " ".join(w[2] for w in words[1][2][:-1]),  # without the verse number
})
print("604 pages,", sum(len(t) for t in tafsir.values()), "tafsir entries, pages without tafsir:", [p for p in range(1, 605) if not tafsir[p]])
