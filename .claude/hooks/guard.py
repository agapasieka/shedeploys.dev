#!/usr/bin/env python3
"""PreToolUse hook (Bash | Write | Edit | MultiEdit): repo guardrails.

Asks before commands that change live systems outside the PR -> CI path, and
blocks writing files that must never exist in the repo. In auto/bypass modes
an "ask" is never shown to a human, so it becomes a deny.

Shell parsing is quote-aware and unwraps bash -c / su -c / eval / ssh host '…'
/ $(…) / backticks / shell-fed heredocs / sudo, xargs, timeout, npx …, while
text that only mentions a command (commit messages, echo, heredoc bodies) is
not flagged. Self-contained on purpose: works without the user's global
~/.claude hooks. Guards against accidents, not a determined bypass.

Per-repo config: the two settings below. Everything else is shared.
"""
import json
import os
import re
import shlex
import sys

# ---- per-repo config -------------------------------------------------------
# Rule sets to enable: "kubectl", "helm", "kind", "firebase", "npm-publish"
ENABLED = {"firebase"}
# (directory, allowed-suffix): block Write/Edit of files in directory unless
# the name ends with allowed-suffix (e.g. only *.example templates).
PROTECTED_DIRS = []
# ---------------------------------------------------------------------------

NO_PROMPT_MODES = {"auto", "bypassPermissions", "dontAsk"}

RULES = {
    # tool: (risky subcommands (prefix match), flags that take a value, reason)
    "kubectl": ({"apply", "create", "patch", "edit", "replace", "scale", "annotate", "label",
                 "set", "rollout", "delete", "drain", "cordon", "uncordon", "taint"},
                {"-n", "--namespace", "--context", "--kubeconfig", "--cluster", "--user",
                 "-s", "--server", "--as", "--token"},
                "changes a live cluster outside Argo CD (drift). Prefer changing it in Git."),
    "helm": ({"install", "upgrade", "rollback", "uninstall", "delete", "del", "un"},
             {"-n", "--namespace", "--kube-context", "--kubeconfig"},
             "changes a Helm release that Argo CD manages (drift). Use `helm template`/`lint` "
             "locally and let Argo CD sync from Git."),
    "kind": ({"delete"}, set(),
             "deletes a kind cluster; the lab and its Argo CD registration need rebuilding."),
    "firebase": ({"deploy", "hosting:disable", "hosting:clone", "projects:delete",
                  "firestore:delete", "firestore:databases:delete", "database:remove",
                  "database:set", "functions:delete", "auth:import", "apps:delete",
                  "remoteconfig:rollback", "ext:uninstall"},
                 {"--project", "-P", "--config", "-c", "--token"},
                 "acts on the live Firebase project outside the PR -> GitHub Actions path "
                 "(or deletes data). Prefer a PR, a preview channel or the emulators."),
    "npm-publish": ({"publish", "unpublish", "deprecate"}, set(),
                    "publishes to the npm registry."),
}
RULE_BINARY = {"npm-publish": "npm"}

WRAPPERS = {"sudo", "command", "env", "time", "nohup", "exec", "xargs", "doas",
            "nice", "ionice", "timeout", "caffeinate", "stdbuf", "watch",
            "npx", "pnpx", "bunx", "yarn", "pnpm"}
VALUE_FLAGS = {"-u", "-g", "-I", "-n", "-d", "-P", "-L", "-s", "-k", "-C", "-E", "-p", "--package"}
SHELLS = {"bash", "sh", "zsh", "dash", "ksh", "fish"}
SHELL_KEYWORDS = {"if", "then", "else", "elif", "do", "while", "until", "!", "{", "}"}
SEPARATORS = {";", "&&", "||", "|", "&", "(", ")", ";;", "|&"}
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n(.*?)\n[ \t]*\2[ \t]*(?=\n|$)", re.S)

data = json.load(sys.stdin)
mode = data.get("permission_mode")
tool = data.get("tool_name", "")
ti = data.get("tool_input") or {}


def decide(decision, reason):
    if decision == "ask" and mode in NO_PROMPT_MODES:
        decision = "deny"
        reason += (f" [Blocked: in '{mode}' mode the user can't confirm this. Stop and ask "
                   "the user to run it with `! <command>`, or do it through a PR instead.]")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": decision,
        "permissionDecisionReason": reason}}))
    sys.exit(0)


# ---- shell parsing ----------------------------------------------------------

def split_commands(cmd):
    """Quote-aware split into simple commands (lists of tokens)."""
    lex = shlex.shlex(cmd.replace("\n", " ; "), posix=True, punctuation_chars=";&|()")
    lex.whitespace_split = True
    lex.commenters = "#"
    try:
        toks = list(lex)
    except ValueError:  # unbalanced quotes: crude split
        toks = re.split(r"\s+|(?=[;&|()])|(?<=[;&|()])", cmd)
    cur = []
    for t in toks:
        if not t:
            continue
        if t in SEPARATORS or set(t) <= set(";&|()"):
            if cur:
                yield cur
            cur = []
        else:
            cur.append(t)
    if cur:
        yield cur


def strip_wrappers(toks):
    """Drop VAR=val, shell keywords, wrapper commands and their flags."""
    while toks:
        head = os.path.basename(toks[0])
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", toks[0]) or toks[0] in SHELL_KEYWORDS:
            toks = toks[1:]
        elif head in WRAPPERS:
            toks = toks[1:]
            while toks and toks[0].startswith("-"):
                toks = toks[2:] if toks[0] in VALUE_FLAGS else toks[1:]
            if head == "timeout" and toks and re.match(r"^\d", toks[0]):
                toks = toks[1:]
            if head in {"yarn", "pnpm"} and toks and toks[0] in {"dlx", "exec"}:
                toks = toks[1:]
        else:
            return toks
    return toks


def inner_commands(toks):
    """Commands nested in a runner: bash -c '…', eval …, su -c '…', ssh host '…'."""
    head = os.path.basename(toks[0])
    if head in SHELLS or head == "su":
        for i, t in enumerate(toks[1:-1], 1):
            if t == "-c" or (t.startswith("-") and not t.startswith("--") and t.endswith("c")):
                return [toks[i + 1]]
    if head == "eval":
        return [" ".join(toks[1:])]
    if head == "ssh":
        i = 1
        while i < len(toks) and toks[i].startswith("-"):
            i += 2 if toks[i] in {"-i", "-p", "-l", "-o", "-F", "-J", "-L", "-R", "-D"} else 1
        if i + 1 < len(toks):
            return [" ".join(toks[i + 1:])]
    return []


def strip_heredocs(cmd):
    """Heredoc bodies are data, unless fed to a shell (`bash <<EOF`)."""
    nested = []

    def repl(m):
        line_start = cmd.rfind("\n", 0, m.start()) + 1
        before = strip_wrappers(cmd[line_start:m.start()].split())
        if before and os.path.basename(before[0]) in SHELLS:
            nested.append(m.group(3))
        return cmd[m.start():m.start(3)].rstrip("\n") + "\n"

    return HEREDOC.sub(repl, cmd), nested


def segments(cmd, depth=0):
    """Yield the token list of every simple command, including nested ones."""
    if depth > 3:
        return
    cmd, nested = strip_heredocs(cmd)
    for body in nested:
        yield from segments(body, depth + 1)
    for sub in re.findall(r"\$\(([^()]*)\)|`([^`]*)`", cmd):
        yield from segments(sub[0] or sub[1], depth + 1)
    for toks in split_commands(re.sub(r"`[^`]*`", " ", cmd)):
        toks = strip_wrappers(toks)
        if not toks:
            continue
        yield toks
        for inner in inner_commands(toks):
            yield from segments(inner, depth + 1)


def subcommand(toks, value_flags):
    i = 1
    while i < len(toks):
        t = toks[i]
        if t.startswith("-"):
            i += 2 if t in value_flags else 1
            continue
        return t
    return None


# ---- checks -----------------------------------------------------------------

if tool == "Bash":
    for toks in segments(ti.get("command") or ""):
        binary = re.sub(r"@[^/]*$", "", os.path.basename(toks[0]))  # npx pkg@version
        if binary == "firebase-tools":
            binary = "firebase"
        dry = any(t.startswith("--dry-run") and not t.endswith("=none") for t in toks)
        for rule in ENABLED:
            if binary != RULE_BINARY.get(rule, rule) or dry:
                continue
            risky, value_flags, why = RULES[rule]
            sub = subcommand(toks, value_flags) or ""
            if rule == "firebase" and sub.startswith("hosting:channel"):
                continue  # preview channels are fine
            if any(sub == r or sub.startswith(r + ":") for r in risky):
                decide("ask", f"`{' '.join(toks)[:200]}` {why} Run it anyway?")

elif tool in {"Write", "Edit", "MultiEdit"} and PROTECTED_DIRS:
    path = ti.get("file_path") or ""
    root = os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or ""
    full = os.path.realpath(os.path.join(root, os.path.expanduser(path)))
    f_l = full.lower()  # macOS filesystems are case-insensitive
    for d, allowed in PROTECTED_DIRS:
        d_l = os.path.realpath(os.path.join(root, d)).lower()
        if f_l != d_l and os.path.commonpath([f_l, d_l]) == d_l and not f_l.endswith(allowed.lower()):
            rel = os.path.relpath(full, root) if root else full
            decide("deny", f"Blocked: '{rel}' is in {d}/, where only *{allowed} files belong "
                           "(real secrets/credentials are filled in and applied by the user, "
                           "never written here).")
sys.exit(0)
