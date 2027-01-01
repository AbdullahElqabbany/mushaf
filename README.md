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
| `brand/` | the logo, the icons and the picture for shared links; `make.sh` draws the PNG files |
| `tools/fetch.py` | downloads the sources into `raw/` (not in git) |
| `tools/build.py` | turns `raw/` into `data/`, and stops if a verse or a line is missing |
| `tools/audio/` | uploads the recitations to Cloudflare and serves them |
| `audio/` | the recitations (not in git, about 18.5 GB) |

## Sources

- Mus'haf: the 604 pages of the King Fahd Complex print (QCF V2), through api.quran.com. The Quran text is never edited here. `tools/build.py` only moves four words to the line they belong on, because the source has them one line too high.
- Tafsir al-Sa'di: the printed edition, through github.com/spa5k/tafsir_api.
- Recitations: everyayah.com. Al-Husari and al-Minshawi, each murattal, mujawwad and teaching.

## Look

The style follows asaneed.net: one beige surface, Amiri for the text, Readex Pro for the menus, and pink only for what is chosen. Light mode only.

## Listening

- Two reciters (al-Husari and al-Minshawi) in three styles each: murattal, mujawwad and teaching.
- The verse being recited is marked, and the page turns by itself. If the reader turns to another page, the recitation goes on and the page stays.
- Repetition: from verse, to verse, times for each verse, times for the whole passage, and the wait between recitations.
- The audio comes from the address in `AUDIO`, near the top of the script in `index.html`. Now this is everyayah.com.

## Host the audio on Cloudflare

Put the six zips from everyayah.com in `audio/zip/` and unpack the verses into `audio/files/{folder}/`. Switch on R2 for the account. Then:

```
export CLOUDFLARE_ACCOUNT_ID=...
node tools/audio/upload.mjs
npx wrangler@4 deploy -c tools/audio/wrangler.jsonc
```

The last command prints an address. Set `AUDIO` to it. If the upload stops, run it again: it skips the files that are there.
