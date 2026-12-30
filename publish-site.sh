#!/usr/bin/env bash
# Publishes Roam to markhammond.me: copies the files it runs from into play/roam/ of the site's repository, commits
# that folder and pushes it to master, whose GitHub Action deploys the site to Cloudflare. Any other commits there that
# have not been pushed go out with it.
#
#   ./publish-site.sh          copy, commit and push
#   ./publish-site.sh --copy   copy only
set -euo pipefail
cd "$(dirname "$0")"
SITE="${SITE_DIR:-$HOME/code/markhammond.me}"; DEST="$SITE/play/roam"
for f in js/*.js js/rail/*.js photo/*.js; do node --check "$f"; done
mkdir -p "$DEST"
rsync -a --delete --delete-excluded --exclude .DS_Store index.html js photo assets vendor licenses "$DEST/"
# only the sounds that are listed
python3 - "$DEST" <<'PY'
import json, os, shutil, sys
d = os.path.join(sys.argv[1], 'sounds'); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
man = json.load(open('sounds/sounds.json')) | json.load(open('sounds/railway.json'))
for f in {x['f'] for e in man.values() for x in e['files']} | {'camera-shutter'}: shutil.copy2('sounds/' + f + '.mp3', d)
for f in ('sounds.json', 'railway.json'): shutil.copy2('sounds/' + f, d)
PY
echo "publish-site: copied ($(du -sh "$DEST" | cut -f1))"
[ "${1:-}" = --copy ] && exit 0
BR="$(git -C "$SITE" branch --show-current)"; [ -n "$BR" ] || { echo "publish-site: $SITE is not on a branch" >&2; exit 1; }
git -C "$SITE" fetch -q origin
git -C "$SITE" merge-base --is-ancestor origin/master "$BR" || { echo "publish-site: $BR in $SITE does not contain origin/master" >&2; exit 1; }
git -C "$SITE" add -A -- play/roam
git -C "$SITE" diff --cached --quiet -- play/roam && { echo "publish-site: play/roam is already current"; exit 0; }
git -C "$SITE" commit -q -m "${MSG:-Update Roam}" -- play/roam
if [ "$BR" = master ]; then git -C "$SITE" push -q origin master; else git -C "$SITE" push -q origin "$BR" "$BR:master"; fi
echo "publish-site: published to markhammond.me/play/roam/"
