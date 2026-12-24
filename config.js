import { matcherDiagnostic } from '@deepseek-ai/dsh-hook-protocol'

export const HOOK_POINTS = Object.freeze([
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Stop',
  'SubagentStart',
  'SubagentStop',
])

function object(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringRecord(value, label) {
  if (!object(value)) throw new Error(`${label} must be an object of strings`)
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') throw new Error(`${label}.${key} must be a string`)
  }
  return value
}

export function parseHookConfig(raw, matcherMode = 'claude-code') {
  if (!object(raw)) throw new Error('hook config must be a JSON object')
  const source = raw.hooks === undefined ? raw : raw.hooks
  if (!object(source)) throw new Error('hooks must be an object')
  const config = {}
  const skipped = []

  for (const [point, groups] of Object.entries(source)) {
    if (!HOOK_POINTS.includes(point)) {
      skipped.push(`unsupported event ${point}`)
      continue
    }
    if (!Array.isArray(groups)) throw new Error(`${point} must be an array`)

    const parsedGroups = []
    for (const [groupIndex, group] of groups.entries()) {
      if (!object(group)) throw new Error(`${point}[${groupIndex}] must be an object`)
      if (group.matcher !== undefined && typeof group.matcher !== 'string') {
        throw new Error(`${point}[${groupIndex}].matcher must be a string`)
      }
      const diagnostic = matcherDiagnostic(group.matcher, matcherMode)
      if (diagnostic) throw new Error(`${point}[${groupIndex}]: ${diagnostic}`)
      if (!Array.isArray(group.hooks)) throw new Error(`${point}[${groupIndex}].hooks must be an array`)

      const hooks = []
      for (const [hookIndex, hook] of group.hooks.entries()) {
        const label = `${point}[${groupIndex}].hooks[${hookIndex}]`
        if (!object(hook)) throw new Error(`${label} must be an object`)
        if (hook.type !== undefined && hook.type !== 'command') {
          skipped.push(`${label}: unsupported type ${String(hook.type)}`)
          continue
        }
        if (typeof hook.command !== 'string' || hook.command.trim() === '') {
          throw new Error(`${label}.command must be a non-empty string`)
        }
        if (hook.timeout !== undefined && (typeof hook.timeout !== 'number' || hook.timeout <= 0)) {
          throw new Error(`${label}.timeout must be a positive number of seconds`)
        }
        const env = hook.env === undefined ? undefined : stringRecord(hook.env, `${label}.env`)
        hooks.push({
          command: hook.command,
          ...hook.timeout !== undefined ? { timeoutSec: hook.timeout } : {},
          ...env !== undefined ? { env } : {},
        })
      }

      if (hooks.length > 0) parsedGroups.push({ ...group.matcher !== undefined ? { matcher: group.matcher } : {}, hooks })
    }
    config[point] = parsedGroups
  }

  return { config, skipped }
}
