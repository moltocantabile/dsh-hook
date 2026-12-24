import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { extractTextContent } from '@deepseek-ai/dsh-llm/message'
import {
  HOOK_BLOCKED,
  HOOK_DENIED,
  HOOK_ERROR_NAME,
  createDetachedRuns,
  mergeHookOutputs,
  runHook,
  selectHookGroups,
} from '@deepseek-ai/dsh-hook-protocol'
import { parseHookConfig } from './config.js'
import {
  postToolUsePayload,
  preToolUsePayload,
  sessionStartPayload,
  stopPayload,
  subagentPayload,
  userPromptSubmitPayload,
} from './payload.js'
import { registerHookConfigApi } from './api.js'

export const name = 'dsh-hook'
export const inject = ['shell', 'agents', 'workingDirectory']

const DEFAULT_CONFIG_PATH = fileURLToPath(new URL('./hooks.json', import.meta.url))

export const Config = z.object({
  configPath: z.string().min(1).default(DEFAULT_CONFIG_PATH),
  defaultTimeoutMs: z.number().min(1).default(5000),
  matcherMode: z.union(['claude-code', 'codex']).default('claude-code'),
  toolNameMap: z.dict(z.string()).default({}),
})

const CONTEXT_SOURCE = { kind: 'dsh-hook' }

function writeHooksFile(path, hooks) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(temporary, JSON.stringify({ hooks }, null, 2) + '\n', { mode: 0o600 })
  renameSync(temporary, path)
}

function hooksSourceOf(raw) {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) && raw.hooks !== undefined
    ? raw.hooks
    : raw
}

function normalizedSettings(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('config 必须是对象')
  const defaultTimeoutMs = input.defaultTimeoutMs
  if (typeof defaultTimeoutMs !== 'number' || !Number.isFinite(defaultTimeoutMs) || defaultTimeoutMs < 1) {
    throw new Error('defaultTimeoutMs 必须是 ≥ 1 的数字')
  }
  if (input.matcherMode !== 'claude-code' && input.matcherMode !== 'codex') {
    throw new Error('matcherMode 只能是 claude-code 或 codex')
  }
  if (input.toolNameMap === null || typeof input.toolNameMap !== 'object' || Array.isArray(input.toolNameMap)) {
    throw new Error('toolNameMap 必须是对象')
  }
  const toolNameMap = {}
  for (const [key, value] of Object.entries(input.toolNameMap)) {
    if (typeof value !== 'string') throw new Error(`toolNameMap.${key} 必须是字符串`)
    toolNameMap[key] = value
  }
  return { defaultTimeoutMs, matcherMode: input.matcherMode, toolNameMap }
}

function contextFrom(merged) {
  if (merged.additionalContext.length === 0) return undefined
  return createUserMessage({
    content: merged.additionalContext.map(text => ({ type: 'text', text })),
    source: CONTEXT_SOURCE,
  })
}

function prependContext(ours, theirs) {
  return [ours, ...(theirs ?? [])]
}

async function workdirFor(ctx, agent, signal, directory) {
  if (agent === undefined) return process.cwd()
  if (directory === 'committed') return ctx.workingDirectory.get(agent.session)
  return ctx.workingDirectory.ensure(agent, signal)
}

function toolWorkdir(payload, fallback) {
  const input = payload?.tool_input
  const requested = input?.workdir ?? input?.cwd
  if (typeof requested !== 'string' || requested === '') return fallback
  return isAbsolute(requested) ? requested : resolve(fallback, requested)
}

export async function executeHooks(ctx, pluginConfig, hookConfig, point, query, payload, options) {
  const isToolPoint = point === 'PreToolUse' || point === 'PostToolUse'
  const mappedQuery = isToolPoint ? pluginConfig.toolNameMap?.[query] ?? query : query
  const groups = selectHookGroups(hookConfig[point], mappedQuery, pluginConfig.matcherMode)
  if (groups.length === 0) return mergeHookOutputs([])

  try {
    const sessionWorkdir = await workdirFor(ctx, options.agent, options.signal, options.directory)
    const workdir = isToolPoint ? toolWorkdir(payload, sessionWorkdir) : sessionWorkdir
    const hookPayload = isToolPoint
      ? { ...payload, tool_name: mappedQuery, dsh_tool_name: query }
      : payload
    const outputs = []
    for (const group of groups) {
      for (const hook of group.hooks) {
        const { output } = await runHook(ctx.shell, hook, {
          payload: { ...hookPayload, cwd: workdir },
          ...hook.env !== undefined ? { env: hook.env } : {},
          cwd: workdir,
          signal: options.signal,
          trailingNewline: true,
          defaultTimeoutMs: pluginConfig.defaultTimeoutMs,
          expectedEventName: point,
        }, () => performance.now())
        if (output.exitCode === undefined || (output.exitCode !== 0 && output.exitCode !== 2)) {
          ctx.logger.warn(`dsh-hook: ${point} hook failed: ${output.stderr || `exit ${String(output.exitCode)}`}`)
        }
        outputs.push(output)
      }
    }
    return mergeHookOutputs(outputs)
  } catch (error) {
    ctx.logger.warn(`dsh-hook: ${point} hook execution failed: ${String(error)}`)
    return mergeHookOutputs([])
  }
}

export function apply(ctx, config) {
  let hookConfig = {}
  let hookSource = {}
  let hookError = null
  let hookSkipped = []

  function reloadHooks() {
    try {
      const raw = JSON.parse(readFileSync(config.configPath, 'utf8'))
      const parsed = parseHookConfig(raw, config.matcherMode)
      hookSource = hooksSourceOf(raw)
      hookConfig = parsed.config
      hookSkipped = parsed.skipped
      hookError = null
      for (const message of parsed.skipped) ctx.logger.warn(`dsh-hook: ${message}`)
      return true
    } catch (error) {
      hookConfig = {}
      hookSource = {}
      hookSkipped = []
      hookError = error instanceof Error ? error.message : String(error)
      ctx.logger.warn(`dsh-hook: could not load "${config.configPath}": ${hookError} — no hooks registered`)
      return false
    }
  }

  reloadHooks()

  const detached = createDetachedRuns()
  const subagentChildren = new Map()
  ctx.effect(() => () => detached.drain(), 'dsh-hook: drain detached hook runs')

  ctx.on('agent/created', async ({ agent, source, signal }) => {
    const ownerSignal = signal ?? new AbortController().signal
    const isSubagent = agent.session.header.origin === 'subagent'
    const merged = isSubagent
      ? await executeHooks(ctx, config, hookConfig, 'SubagentStart', 'general-purpose', subagentPayload(agent, 'SubagentStart', { id: agent.session.header.id }, ''), { agent, signal: ownerSignal })
      : await executeHooks(ctx, config, hookConfig, 'SessionStart', source, sessionStartPayload(agent, source, ''), { agent, signal: ownerSignal })
    const context = contextFrom(merged)
    if (context) agent.inject(context)
  })

  ctx.on('agent/pre-step', async ({ agent, messages, signal }, next) => {
    if (messages.length === 0) return next()
    const prompt = extractTextContent(messages.flatMap(message => message.content))
    const merged = await executeHooks(ctx, config, hookConfig, 'UserPromptSubmit', '', userPromptSubmitPayload(agent, prompt, ''), { agent, signal })
    if (merged.decision === 'deny') return { kind: 'reject' }
    const downstream = await next()
    const context = contextFrom(merged)
    if (!context || downstream.kind !== 'enter') return downstream
    return { ...downstream, messages: [...downstream.messages, context] }
  })

  ctx.on('tools/pre-execute', async (exec, next) => {
    const merged = await executeHooks(ctx, config, hookConfig, 'PreToolUse', exec.name, preToolUsePayload(exec.agent, exec, ''), { agent: exec.agent, signal: exec.signal })
    const context = contextFrom(merged)
    if (context && exec.agent) exec.agent.inject(context)
    if (merged.decision === 'deny') {
      return { kind: 'deny', reason: merged.reason ?? 'blocked by PreToolUse hook', info: { name: HOOK_ERROR_NAME, code: HOOK_DENIED } }
    }
    if (merged.decision === 'ask') return { kind: 'ask', ...merged.reason !== undefined ? { reason: merged.reason } : {} }
    return next()
  })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const toolResponse = extractTextContent(result.content)
    const merged = await executeHooks(ctx, config, hookConfig, 'PostToolUse', exec.name, postToolUsePayload(exec.agent, exec, result, '', toolResponse), { agent: exec.agent, signal: exec.signal })
    const context = contextFrom(merged)
    if (merged.decision === 'deny') {
      return {
        kind: 'block',
        feedback: [{ type: 'text', text: merged.reason ?? 'blocked by PostToolUse hook' }],
        info: { name: HOOK_ERROR_NAME, code: HOOK_BLOCKED },
        ...context ? { additionalContexts: [context] } : {},
      }
    }
    const downstream = await next()
    if (!context) return downstream
    if (downstream.kind === 'block') {
      return { ...downstream, additionalContexts: prependContext(context, downstream.additionalContexts) }
    }
    return { ...downstream, additionalContexts: prependContext(context, downstream.additionalContexts) }
  })

  ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
    const merged = await executeHooks(ctx, config, hookConfig, 'Stop', '', stopPayload(agent, ''), { agent, signal })
    if (!merged.stop && merged.decision !== 'deny') return
    const parts = [...merged.additionalContext, merged.stopReason, merged.reason].filter(Boolean)
    const text = parts.length > 0 ? parts.join('\n\n') : 'continue: blocked by Stop hook'
    agent.steer(createUserMessage({ content: [{ type: 'text', text }], source: CONTEXT_SOURCE }))
  })

  ctx.on('subagent/start', (info) => {
    const child = ctx.agents.get(info.id)
    if (child) subagentChildren.set(info.runId, child)
  })

  ctx.on('subagent/end', (info) => {
    const child = subagentChildren.get(info.runId) ?? ctx.agents.get(info.id)
    subagentChildren.delete(info.runId)
    const run = executeHooks(ctx, config, hookConfig, 'SubagentStop', 'general-purpose', subagentPayload(child, 'SubagentStop', info, ''), { agent: child, signal: detached.signal, directory: 'committed' })
      .catch(error => { ctx.logger.warn(`dsh-hook: SubagentStop hook failed: ${String(error)}`) })
    detached.track(run)
  })

  ctx.inject(['webServer', 'configEditor'], (scope) => {
    scope.effect(() => registerHookConfigApi(scope, {
      readState: () => ({
        config: {
          defaultTimeoutMs: config.defaultTimeoutMs,
          matcherMode: config.matcherMode,
          toolNameMap: config.toolNameMap ?? {},
        },
        hooks: hookSource,
        configPath: config.configPath,
        loadError: hookError,
        skipped: hookSkipped,
      }),
      saveState: async (payload) => {
        if (payload.hooks === null || typeof payload.hooks !== 'object' || Array.isArray(payload.hooks)) {
          throw new Error('hooks 必须是对象')
        }
        const next = normalizedSettings(payload.config)
        const parsed = parseHookConfig({ hooks: payload.hooks }, next.matcherMode)
        if (parsed.skipped.length > 0) throw new Error(parsed.skipped.join('；'))

        let before = null
        try { before = readFileSync(config.configPath, 'utf8') } catch {}

        const changed = next.defaultTimeoutMs !== config.defaultTimeoutMs
          || next.matcherMode !== config.matcherMode
          || JSON.stringify(next.toolNameMap) !== JSON.stringify(config.toolNameMap ?? {})

        try {
          writeHooksFile(config.configPath, payload.hooks)
          if (changed) {
            const entry = scope.configEditor.entries().find((item) => item.options.id === 'dsh-hook')
            if (entry === undefined) throw new Error('找不到 dsh-hook 配置条目；配置可能正在重载，请刷新页面后重试')
            await scope.configEditor.edit(entry, (current) => ({ ...current, ...next }))
          }
          reloadHooks()
        } catch (error) {
          if (before !== null) {
            try { writeFileSync(config.configPath, before, { mode: 0o600 }) } catch {}
          }
          throw error
        }

        return {
          config: next,
          hooks: payload.hooks,
          configPath: config.configPath,
          loadError: null,
          skipped: [],
        }
      },
    }), 'dsh-hook: settings API')
  })
}
