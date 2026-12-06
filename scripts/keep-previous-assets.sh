#!/usr/bin/env bash
# Copy the previous deploy's built files into the next deploy.
#
#   scripts/keep-previous-assets.sh <theme-dir> <branch>
#
# Vite names built files by content hash, and a Hostinger Git deploy replaces the
# theme folder, which deletes the previous build's files. Pages LiteSpeed cached
# before the deploy still point at those names, so without them a visitor gets a page
# with no script and no styles until the cache is purged. The theme purges it on the
# first request after a new build (wordpress/themes/vee/inc/cache.php); this covers
# the minutes in between.
#
# Only the files the previous manifest names are kept. Files that deploy itself kept
# from an even older build are not in that manifest, so old builds never pile up.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <theme-dir> <branch>" >&2
  exit 2
fi
dir=$1
branch=$2
remote=${PUBLISH_REMOTE:-origin}
manifest=dist/.vite/manifest.json

if ! git ls-remote --exit-code --heads "$remote" "$branch" >/dev/null 2>&1; then
  echo "$branch: no previous deploy, nothing to keep"
  exit 0
fi
git fetch --quiet --depth=1 "$remote" "refs/heads/$branch"
previous=$(git rev-parse FETCH_HEAD)

if ! git cat-file -e "$previous:$manifest" 2>/dev/null; then
  echo "$branch: previous deploy has no manifest, nothing to keep"
  exit 0
fi

if git cat-file blob "$previous:$manifest" | cmp -s - "$dir/$manifest"; then
  # Same build as last time (a docs-only commit, say): keep everything that deploy
  # had, including what it kept, so the tree is unchanged and nothing redeploys.
  files=$(git ls-tree -r --name-only "$previous" dist/ | sed 's#^dist/##')
else
  # Every file the previous manifest names: entry and chunk files, CSS and assets.
  files=$(git cat-file blob "$previous:$manifest" | node -e '
    let json = "";
    process.stdin.on("data", (chunk) => (json += chunk));
    process.stdin.on("end", () => {
      const names = new Set();
      for (const entry of Object.values(JSON.parse(json))) {
        if (entry.file) names.add(entry.file);
        for (const name of [...(entry.css ?? []), ...(entry.assets ?? [])]) {
          names.add(name);
        }
      }
      console.log([...names].join("\n"));
    });
  ')
fi

kept=0
while IFS= read -r file; do
  [ -n "$file" ] || continue
  case "$file" in
    /* | *..*)
      echo "refusing suspicious path in the previous manifest: $file" >&2
      exit 1
      ;;
  esac
  target="$dir/dist/$file"
  [ -e "$target" ] && continue # unchanged file, already in the new build
  if ! git cat-file -e "$previous:dist/$file" 2>/dev/null; then
    echo "warning: previous manifest names dist/$file, which that deploy lacks" >&2
    continue
  fi
  mkdir -p "$(dirname "$target")"
  git cat-file blob "$previous:dist/$file" >"$target"
  kept=$((kept + 1))
done <<<"$files"

echo "$branch: kept $kept file(s) from the previous build ($(git rev-parse --short "$previous"))"
