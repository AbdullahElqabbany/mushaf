# Ayat al-Quran (آيات القرآن)

A simple Arabic website for reading the Quran with a tafsir beside it: https://ayatulquran.com. The Mus'haf page is on the right. On the left is the tafsir of its verses (al-Sa'di or al-Baghawi) or their i'rab (al-Da'as).

## Run it

```
python -m http.server 8790
```

Then open http://localhost:8790/site/. The site is plain files, with no build step for the page.

## Files

| Path | What it holds |
| --- | --- |
| `site/` | what is published |
| `site/index.html` | the whole page: HTML, CSS and JavaScript |
| `site/data/` | `lines/` (the Mus'haf pages), one folder for each tafsir, and `index.json` |
| `site/fonts/` | one font for each Mus'haf page, plus Amiri and Readex Pro |
| `site/brand/` | the logo, the icons and the picture for shared links; `make.sh` draws the PNG files |
| `worker.js`, `wrangler.jsonc` | the site on Cloudflare: the files of `site/`, and the recitations under `/audio/` |
| `index.html` | sends visitors of the old address, on GitHub Pages, to the new one |
| `tools/fetch.py` | downloads the sources into `raw/` (not in git) |
| `tools/build.py` | turns `raw/` into `site/data/`, and stops if a verse or a line is missing |
| `tools/audio/` | copies the recitations to Cloudflare |
| `audio/` | the recitations (not in git, about 18.5 GB) |

## Sources

- Mus'haf: the 604 pages of the King Fahd Complex print (QCF V2), through api.quran.com. The Quran text is never edited here. `tools/build.py` only moves four words to the line they belong on, because the source has them one line too high.
- Tafsir al-Sa'di, Tafsir al-Baghawi and the i'rab of al-Da'as: through github.com/spa5k/tafsir_api. From al-Baghawi the build leaves out the editors' footnotes and the leaf numbers of the manuscript.
- Recitations: everyayah.com. Al-Husari and al-Minshawi, each murattal, mujawwad and teaching.

## Look

The style follows asaneed.net: one beige surface, Amiri for the text, Readex Pro for the menus, and pink only for what is chosen. Light mode only.

## Listening

- Two reciters (al-Husari and al-Minshawi) in three styles each: murattal, mujawwad and teaching.
- The verse being recited is marked, and the page turns by itself. If the reader turns to another page, the recitation goes on and the page stays.
- Repetition: from verse, to verse, times for each verse and for the whole passage (10 at most), and the wait between recitations.
- The audio comes from `/audio/` on the same site: `worker.js`, over a Cloudflare storage bucket (R2). A file that is not in the bucket comes from everyayah.com.

## Publish

```
export CLOUDFLARE_ACCOUNT_ID=...
npx wrangler@4 deploy
```

## Add a tafsir

Add its source to `tools/fetch.py`, a function for it to `books` in `tools/build.py`, and its name to `books` in `site/index.html`.

## Add a reciter

`tools/audio/copy-worker.js` copies the files from everyayah.com inside Cloudflare, so no computer has to stay on. `manifest.txt` in the bucket lists the files and their MD5 sums. Add the folder to `worker.js`, to the copy worker, to the manifest and to `voices` in `site/index.html`. Then:

```
npx wrangler@4 r2 object put mushaf-audio/manifest.txt --file audio/manifest.txt --remote
npx wrangler@4 deploy -c tools/audio/wrangler.copy.jsonc
```

Open `/start` on the address of the copy worker, `/status` to see how far it is, and `/list` to see what is in the bucket. Delete the copy worker when it is done, and publish the site.
