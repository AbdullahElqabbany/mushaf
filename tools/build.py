"""Turn raw/ into site/data/. Run tools/fetch.py first.

site/data/index.json      surahs (name, verses, page), the page of every verse, the first page of every juz
site/data/lines/N.json    the lines of the Mus'haf page
site/data/<tafsir>/N.json the tafsir of its verses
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

# A tafsir explains verses in passages: the source repeats one text for every verse that it explains.
def passages(name, s):
    found = []
    for x in read(f"{name}_{s}.json"):
        if found and found[-1][2] == x["text"]:
            found[-1][1] = x["ayah"]
        else:
            found.append([x["ayah"], x["ayah"], x["text"]])
    return found

# Inside a passage of al-Sa'di, {6} or {8 - 9} says which verses the next words explain.
MARK = re.compile(r"\{\s*(\d+)(?:\s*[ـ\-–]+\s*\d+)*?(?:\s*[ـ\-–]+\s*(\d+))?\s*\}")
def saadi(s):
    for first, last, text in passages("b308", s):
        marks = list(MARK.finditer(text))
        cuts = [(int(m[1]), int(m[2] or m[1]), m.end(), n.start() if n else len(text)) for m, n in zip(marks, marks[1:] + [None])]
        if not cuts or any(not first <= a <= b <= last for a, b, *_ in cuts):  # a misprinted number: keep the passage whole
            cuts = [(first, last, 0, len(text))]
        for a, b, i, j in cuts:
            yield a, b, text[i:j]

# The printed al-Baghawi has notes of its editors in [[ ]], mostly where a hadith is found. They are not his words, so they are left out.
NOTE = re.compile(r"\s*\[\[(?:(?!\[\[).)*?\]\]", re.S)
FOLIO = re.compile(r"[^\S\n]*(?:\d+\s*/\s*)?\d+\s*[/\\]\s*(?:\d+\s*)?[أاب][^\S\n]*")  # 122/ب: the leaf of the manuscript, in the middle of a sentence
def baghawi(s):
    for a, b, text in passages("baghawi", s):
        while NOTE.search(text):
            text = NOTE.sub("", text)
        text = FOLIO.sub(" ", text)
        yield a, b, re.sub(r" +([.،؛:])", r"\1", text).replace("\\", "").replace("+", "")

def daas(s):
    for a, b, text in passages("daas", s):
        yield a, b, NOTE.sub("", text)

books = {}  # name: page: [surah, from, to, text]
for book in (saadi, baghawi, daas):
    pages = books[book.__name__] = collections.defaultdict(list)
    for c in surahs:
        s = c["id"]
        for a, b, text in book(s):
            body = "\n".join(l.strip() for l in text.split("\n") if l.strip(" *"))
            if body:
                for p in sorted({page_of[s, v] for v in range(a, b + 1)}):
                    pages[p].append([s, a, b, body])

(ROOT / "site/data/lines").mkdir(parents=True, exist_ok=True)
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
    write(ROOT / f"site/data/lines/{p}.json", lines)
write(ROOT / "site/data/index.json", {
    "surahs": [[c["name_arabic"], c["verses_count"]] for c in surahs],
    "pages": [[page_of[c["id"], a] for a in range(1, c["verses_count"] + 1)] for c in surahs],
    "juz": [juz_page[j] for j in range(1, 31)],
    "basmalah": " ".join(w[2] for w in words[1][2][:-1]),  # without the verse number
})
for name, pages in books.items():
    (ROOT / "site/data" / name).mkdir(exist_ok=True)
    for p in range(1, 605):
        write(ROOT / f"site/data/{name}/{p}.json", pages[p])
    told = {(s, v) for entries in pages.values() for s, a, b, _ in entries for v in range(a, b + 1)}
    print(name, len(told), "verses explained, without:", sorted(set(seen) - told), "pages without:", [p for p in range(1, 605) if not pages[p]])
