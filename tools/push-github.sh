#!/usr/bin/env bash
# Saves this project to GitHub: github.com/TheRock1801/games, folder tiny-rugby-simulator/.
#   bash tools/push-github.sh        (commit your work first)
# 1. Pushes this repo's current branch to the `league-pc` branch of the games repo (this PC's own history).
# 2. Merges that into the games repo's `main` under tiny-rugby-simulator/ (a subtree merge; where the
#    two disagree, this version wins) and pushes main.
# Uses the TheRock1801 login git already has saved. Never the Harrows identity.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=https://github.com/TheRock1801/Games.git
PREFIX=tiny-league-simulator
WORK="${TMPDIR:-${TEMP:-/tmp}}/tls-games-sync"

if [ -n "$(git status --porcelain)" ]; then echo "Commit your changes first."; exit 1; fi
git push "$REPO" HEAD:refs/heads/league-pc --force-with-lease=league-pc 2>/dev/null || git push "$REPO" HEAD:refs/heads/league-pc

if [ -d "$WORK/.git" ]; then git -C "$WORK" fetch -q origin; git -C "$WORK" checkout -q main; git -C "$WORK" reset -q --hard origin/main
else rm -rf "$WORK"; git clone -q "$REPO" "$WORK"; fi
cd "$WORK"
git config user.name "Rocky Judd"; git config user.email "TheRock1801@users.noreply.github.com"
git fetch -q origin league-pc
git merge -q -s recursive -X subtree="$PREFIX" -X theirs --allow-unrelated-histories --no-edit -m "Update $PREFIX from the PC" FETCH_HEAD
# the folder should hold exactly this version: drop files only the other side had
KEEP="$WORK/.trs-keep"; git ls-tree -r --name-only FETCH_HEAD | sed "s#^#$PREFIX/#" | sort > "$KEEP"
git ls-files "$PREFIX" | sort | comm -23 - "$KEEP" | while read -r f; do git rm -q "$f"; done
rm -f "$KEEP"
if ! git diff --cached --quiet; then git commit -q -m "Remove files no longer in $PREFIX"; fi
git push -q origin main
echo "Saved to GitHub: $REPO (main, $PREFIX/)"
