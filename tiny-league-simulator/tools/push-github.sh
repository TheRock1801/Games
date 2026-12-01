#!/usr/bin/env bash
# Saves this project to GitHub: github.com/TheRock1801/Games, folder tiny-league-simulator/.
#   bash tools/push-github.sh        (commit your work first)
# 1. Pushes this repo's current branch to the `league-pc` branch of the Games repo (this PC's own history).
# 2. Makes the Games repo's main branch hold exactly this commit's files in tiny-league-simulator/ (the other game's
#    folder and the README are left alone) and pushes main.
# (Rewritten 2026-12-02: the first version used a subtree merge, which put a brand-new folder's files at the
# top of the repo instead of in the folder.)
# Uses the TheRock1801 login git already has saved. Never the Harrows identity.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=https://github.com/TheRock1801/Games.git
PREFIX=tiny-league-simulator
BRANCH=league-pc
WORK="${TMPDIR:-${TEMP:-/tmp}}/tls-games-sync2"

if [ -n "$(git status --porcelain)" ]; then echo "Commit your changes first."; exit 1; fi
git push -q "$REPO" "HEAD:refs/heads/$BRANCH" --force

if [ -d "$WORK/.git" ]; then git -C "$WORK" fetch -q origin; git -C "$WORK" checkout -q main; git -C "$WORK" reset -q --hard origin/main
else rm -rf "$WORK"; git clone -q "$REPO" "$WORK"; fi
cd "$WORK"
git config user.name "Rocky Judd"; git config user.email "TheRock1801@users.noreply.github.com"
git fetch -q origin "$BRANCH"
git rm -r -q --cached --ignore-unmatch "$PREFIX"
git read-tree --prefix="$PREFIX/" FETCH_HEAD
if git diff --cached --quiet; then echo "GitHub already has this version."; exit 0; fi
git commit -q -m "Update $PREFIX from the PC ($(git rev-parse --short FETCH_HEAD))"
git push -q origin HEAD:main
git reset -q --hard HEAD
echo "Saved to GitHub: $REPO (main, $PREFIX/)"
