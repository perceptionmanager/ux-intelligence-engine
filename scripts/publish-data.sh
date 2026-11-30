#!/usr/bin/env bash
# Publish the weekly briefing to the live site (main), but only when preview differs from main in data/ alone.
# Runs in GitHub Actions right after the briefing commit lands on preview. Same script as job-finder's, with data/ as the only data folder.
#
# How: open (or reuse) a pull request from preview to main, then fast-forward main to preview. Fast-forward instead
# of a merge button because Vercel's Hobby plan only deploys commits authored by the account owner, and a merge
# made by the Actions bot would be authored by the bot. GitHub marks the pull request as merged when main reaches it.
# If preview carries any code change (anything outside data/), nothing is published: code still goes live
# only through a pull request someone merges by hand.
set -euo pipefail

git config user.name "${GITHUB_REPOSITORY_OWNER}"
git config user.email "${OWNER_ID}+${GITHUB_REPOSITORY_OWNER}@users.noreply.github.com"

git fetch origin main preview
git checkout -q -B preview origin/preview

# main gains a commit of its own whenever a pull request is merged with the merge button. Bring that into preview first
# (the trees match, so this merge changes no files) so main can be fast-forwarded.
if ! git merge-base --is-ancestor origin/main HEAD; then
  git merge --no-edit -m "Sync main into preview" origin/main
  git push origin HEAD:preview
fi

changed=$(git diff --name-only origin/main HEAD)
if [ -z "$changed" ]; then
  echo "Live site already matches preview." | tee -a "$GITHUB_STEP_SUMMARY"
  exit 0
fi
code=$(printf '%s\n' "$changed" | grep -Ev '^data/' || true)
if [ -n "$code" ]; then
  {
    echo "### Not published to the live site"
    echo "preview has code changes that need a manual pull request:"
    printf '%s\n' "$code" | sed 's/^/- /'
  } | tee -a "$GITHUB_STEP_SUMMARY"
  exit 0
fi

title="Data: $(date -u +%F)"
num=$(gh pr list --base main --head preview --state open --json number --jq '.[0].number // empty' || true)
if [ -z "$num" ]; then
  gh pr create --base main --head preview --title "$title" \
    --body "Automatic: data only, published by the ${GITHUB_WORKFLOW} workflow (run ${GITHUB_RUN_ID})." \
    || echo "Couldn't open a pull request (Settings > Actions may not allow it); publishing without one." | tee -a "$GITHUB_STEP_SUMMARY"
fi
git push origin HEAD:main
echo "Published $(printf '%s\n' "$changed" | wc -l | tr -d ' ') data files to the live site." | tee -a "$GITHUB_STEP_SUMMARY"
