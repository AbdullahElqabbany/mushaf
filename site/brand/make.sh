#!/bin/sh
# Draw share.png and the home screen icons. Needs the site on http://localhost:8790 and Microsoft Edge (or set BROWSER).
cd "$(dirname "$0")" || exit 1
b="${BROWSER:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
shot() {
  p=$(mktemp -d)
  "$b" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 --user-data-dir="$(cygpath -w "$p")" --virtual-time-budget=4000 --window-size="$2" --screenshot="$(cygpath -w "$PWD/$3")" "http://localhost:8790/site/brand/$1" >/dev/null 2>&1
  rm -rf "$p"
}
shot share.html 1200,630 share.png &
shot app.html 512,512 icon-512.png &
shot small.html 512,512 icon-32.png &
wait
python - <<'P'
from PIL import Image
i = Image.open("icon-512.png").convert("RGB")
for n in (192, 180): i.resize((n, n), Image.LANCZOS).save(f"icon-{n}.png", optimize=True)
i.save("icon-512.png", optimize=True)
Image.open("icon-32.png").resize((32, 32), Image.LANCZOS).save("icon-32.png", optimize=True)
Image.open("share.png").convert("RGB").save("share.png", optimize=True)
P
