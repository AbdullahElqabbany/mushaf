# Mushaf

A simple Arabic website for reading the Quran with Tafsir al-Sa'di. The Mus'haf page is on the right. The tafsir of its verses is on the left.

## Run it

```
python -m http.server 8790
```

Then open http://localhost:8790. The site is plain files, with no build step for the page.

## Files

| Path | What it holds |
| --- | --- |
| `index.html` | the whole page: HTML, CSS and JavaScript |
| `data/` | one file for each Mus'haf page (its lines and its tafsir), and `index.json` |
| `fonts/` | one font for each Mus'haf page, plus Amiri and Readex Pro |
| `tools/fetch.py` | downloads the sources into `raw/` (not in git) |
| `tools/build.py` | turns `raw/` into `data/`, and stops if a verse or a line is missing |
| `audio/` | the recitations (not in git, about 18.5 GB) |

## Sources

- Mus'haf: the 604 pages of the King Fahd Complex print (QCF V2), through api.quran.com. The Quran text is never edited here. `tools/build.py` only moves four words to the line they belong on, because the source has them one line too high.
- Tafsir al-Sa'di: the printed edition, through github.com/spa5k/tafsir_api.
- Recitations: everyayah.com. Al-Husari and al-Minshawi, each murattal, mujawwad and teaching.

## Look

The style follows asaneed.net: one beige surface, Amiri for the text, Readex Pro for the menus, and pink only for what is chosen. Light mode only.

## Next: listening

- Choose the reciter (al-Husari or al-Minshawi) and the style (murattal, mujawwad, teaching).
- Repetition: from verse, to verse, times for each verse, wait between recitations, times for the whole passage.
- The verse being recited is marked, and the page turns by itself.
