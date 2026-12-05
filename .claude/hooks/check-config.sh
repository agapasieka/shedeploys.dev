#!/usr/bin/env bash
# PostToolUse hook (Write | Edit | MultiEdit): after Claude edits a config file,
#  - *.json must parse (firebase.json, package.json, renovate.json, …)
#  - *.yml / *.yaml must parse (Psych.parse_stream: syntax only, no object loading)
#  - .github/workflows/*: every third-party `uses:` must be pinned to a full
#    40-char commit SHA (supply-chain hardening; Scorecard checks this too)
# Exit 2 = feed the error back to Claude so it fixes the file.
# Uses only python3 + the macOS system Ruby: nothing to install.

# Per-repo config: 1 = enforce SHA-pinned actions in workflows, 0 = skip.
REQUIRE_SHA_PINS=1

input=$(cat)
f=$(jq -r '.tool_input.file_path // empty' <<<"$input")
[[ -n "$f" && -f "$f" ]] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(git -C "$(dirname "$f")" rev-parse --show-toplevel 2>/dev/null)}"
rel="${f#$root/}"

case "$f" in
  *.json)
    if ! err=$(python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$f" 2>&1); then
      echo "JSON parse error in $rel: $(tail -1 <<<"$err")" >&2
      exit 2
    fi ;;
  *.yml|*.yaml)
    if command -v ruby >/dev/null && ! err=$(ruby -ryaml -e 'Psych.parse_stream(File.read(ARGV[0]))' "$f" 2>&1); then
      echo "YAML parse error in $rel:" >&2
      grep -v '^\s*from ' <<<"$err" | head -3 >&2
      exit 2
    fi
    if [[ "$REQUIRE_SHA_PINS" == 1 ]] && [[ "$rel" == .github/workflows/* || "$rel" == .github/actions/* ]]; then
      # uses: owner/repo@ref   (skip local ./ actions and docker:// images)
      bad=$(grep -nE '^[[:space:]-]*uses:[[:space:]]*["'"'"']?[^.[:space:]"'"'"'][^@[:space:]]*@' "$f" \
            | grep -vE 'uses:[[:space:]]*["'"'"']?docker://' \
            | grep -vE '@[0-9a-f]{40}([[:space:]"'"'"']|$)')
      if [[ -n "$bad" ]]; then
        echo "Unpinned action(s) in $rel: pin to a full commit SHA with a version comment," >&2
        echo "e.g. uses: actions/checkout@<40-char-sha> # v4.2.2" >&2
        echo "$bad" | head -5 >&2
        exit 2
      fi
    fi ;;
esac
exit 0
