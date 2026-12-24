# DSH Hook

`@local/dsh-hook` is a generic native command-hook plugin for DeepSeek Harness. It is not tied to any MCP server or external product.

## Settings UI

Open **Settings → Hook 规则**, or the bundle page in **Plugins → @local/dsh-hook**. The page edits the event/matcher/hook-command tree, per-hook timeouts and environment entries, `defaultTimeoutMs`, `matcherMode`, and `toolNameMap`. Saving validates the rules, writes the configured `hooks.json`, and reloads them in place. Plugin-level changes go through ConfigEditor and the normal Loader path.

## Configuration

The bundle reads one JSON file at plugin load. The default installed file is `hooks.json`; edit it and reload the plugin to apply changes.

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume|clear|compact",
        "hooks": [
          { "type": "command", "command": "node /path/to/hook.mjs", "timeout": 5 }
        ]
      }
    ],
    "PreToolUse": [
      {
        "matcher": "bash|grep|glob",
        "hooks": [
          { "type": "command", "command": "node /path/to/hook.mjs", "timeout": 5, "env": { "HOOK_MODE": "pre" } }
        ]
      }
    ]
  }
}
```

Supported events: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart`, and `SubagentStop`.

Matchers use Claude Code semantics by default: missing, empty, or `*` matches all; word-and-pipe patterns are literal alternatives; other patterns are regular expressions. Set `matcherMode` to `codex` in the bundle row to treat every matcher as a regular expression.

The bundle row can define a generic `toolNameMap`. The installed map adapts DSH's lowercase tool names to the capitalized names used by existing Claude-style hooks:

```yaml
toolNameMap:
  bash: Bash
  grep: Grep
  glob: Glob
  read: Read
```

Tool hooks receive the mapped name in `tool_name` and the original DSH name in `dsh_tool_name`. When a tool call supplies `workdir` or `cwd`, the hook process and payload use that directory; otherwise they use the Session directory.

## Hook contract

Each command receives one JSON object on stdin with `session_id`, `transcript_path`, `cwd`, and `hook_event_name`, plus event-specific fields. Tool events use the real DSH tool name in `tool_name` and the parsed arguments in `tool_input`.

Exit code `2` blocks the action and uses stderr as the model-visible reason. Other nonzero exits are logged and do not block. On exit `0`, stdout may be a Claude-compatible JSON object:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "additionalContext": "Context for the next model step.",
    "permissionDecision": "allow"
  }
}
```

`permissionDecision` accepts `allow`, `deny`, or `ask`. `PreToolUse` context is injected into the calling Agent; `PostToolUse` context is attached to the tool batch result. Hook failures are fail-open.
