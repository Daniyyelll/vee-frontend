#!/usr/bin/env bash
# Publish a directory's contents as the next commit on a deploy branch.
#
#   scripts/publish-branch.sh <dir> <branch> <message>
#
# Hostinger's Git deploy copies a branch as-is and runs no build (ARCHITECTURE.md
# D9), so CI builds first and publishes only the result. Each deploy is a new commit
# on top of the previous one, so the branch keeps a history to roll back to. Nothing
# is committed when the files are unchanged, which spares a needless redeploy.
#
# Runs inside the repository CI checked out, so it pushes with the same credentials
# and never needs a second clone. Plumbing commands (write-tree, commit-tree) build
# the commit from <dir> without touching the checked-out branch or its working tree.
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "usage: $0 <dir> <branch> <message>" >&2
  exit 2
fi
# `pwd -W` gives a path native Windows git understands (Git Bash); Linux has none.
src=$(cd "$1" && { pwd -W 2>/dev/null || pwd; })
branch=$2
message=$3
remote=${PUBLISH_REMOTE:-origin}

parent=""
if git ls-remote --exit-code --heads "$remote" "$branch" >/dev/null 2>&1; then
  git fetch --quiet --depth=1 "$remote" "refs/heads/$branch"
  parent=$(git rev-parse FETCH_HEAD)
fi

# A throwaway index inside .git, so the real index and working tree stay untouched.
index="$(git rev-parse --absolute-git-dir)/publish-index.$$"
trap 'rm -f "$index"' EXIT
# --force: build output (dist/) is git-ignored in the source tree but must ship.
GIT_INDEX_FILE=$index git --work-tree="$src" add --all --force .
tree=$(GIT_INDEX_FILE=$index git write-tree)

if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
  echo "$branch: unchanged, nothing to publish"
  exit 0
fi

commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "$message")
git push --quiet "$remote" "$commit:refs/heads/$branch"
echo "$branch: published $(git rev-parse --short "$commit")"
