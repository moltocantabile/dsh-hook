import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseHookConfig } from './config.js'
import { apply, executeHooks } from './index.js'
import {
  postToolUsePayload,
  preToolUsePayload,
  sessionStartPayload,
  subagentPayload,
} from './payload.js'

test('parses generic command hooks and skips unsupported types', () => {
  const result = parseHookConfig({
    hooks: {
      SessionStart: [
        { matcher: 'startup|resume', hooks: [{ type: 'command', command: 'echo ok', timeout: 2, env: { A: 'b' } }] },
      ],
      PreToolUse: [
        { hooks: [{ type: 'http', url: 'https://example.invalid' }, { command: 'echo pre' }] },
      ],
      UnknownEvent: [],
    },
  })
  assert.equal(result.config.SessionStart[0].hooks[0].timeoutSec, 2)
  assert.deepEqual(result.config.SessionStart[0].hooks[0].env, { A: 'b' })
  assert.equal(result.config.PreToolUse[0].hooks[0].command, 'echo pre')
  assert.equal(result.skipped.length, 2)
})

test('rejects invalid matchers and timeouts', () => {
  assert.throws(() => parseHookConfig({ hooks: { PreToolUse: [{ matcher: '[', hooks: [{ command: 'x' }] }] } }), /invalid/)
  assert.throws(() => parseHookConfig({ hooks: { PreToolUse: [{ hooks: [{ command: 'x', timeout: 0 }] }] } }), /timeout/)
})

test('builds lifecycle and tool payloads without product-specific fields', () => {
  const agent = { session: { header: { id: 'session-1' } } }
  const cwd = '/work/project'
  assert.deepEqual(sessionStartPayload(agent, 'resume', cwd), {
    session_id: 'session-1',
    transcript_path: '',
    cwd,
    hook_event_name: 'SessionStart',
    source: 'resume',
  })
  const exec = { name: 'bash', arguments: { command: 'pwd' }, callId: 'call-1' }
  assert.equal(preToolUsePayload(agent, exec, cwd).tool_input.command, 'pwd')
  assert.equal(postToolUsePayload(agent, exec, {}, cwd, '/work/project').tool_response, '/work/project')
  assert.equal(subagentPayload(agent, 'SubagentStart', { id: 'child-1' }, cwd).agent_id, 'child-1')
})

function fakeContext(stdout, exitCode = 0, stderr = '') {
  const requests = []
  return {
    requests,
    shell: {
      resolve: request => request,
      execute: async request => {
        requests.push(request)
        return {
          result: async () => ({
            exitCode,
            stdout: { text: stdout },
            stderr: { text: stderr },
          }),
        }
      },
    },
    workingDirectory: { ensure: async () => '/work/project' },
    logger: { warn: () => {} },
  }
}

test('executes generic hooks and merges additional context', async () => {
  const stdout = JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: 'generic context',
    },
  })
  const ctx = fakeContext(stdout)
  const { config } = parseHookConfig({
    hooks: {
      PreToolUse: [{ matcher: 'bash', hooks: [{ command: 'hook', env: { MODE: 'test' } }] }],
    },
  })
  const merged = await executeHooks(
    ctx,
    { matcherMode: 'claude-code', defaultTimeoutMs: 1000 },
    config,
    'PreToolUse',
    'bash',
    { hook_event_name: 'PreToolUse' },
    { agent: { session: { header: { id: 'session-1' } } }, signal: new AbortController().signal },
  )
  assert.deepEqual(merged.additionalContext, ['generic context'])
  assert.equal(ctx.requests[0].env.MODE, 'test')
  assert.equal(ctx.requests[0].workdir, '/work/project')
})

test('maps exit 2 to a blocking decision and stays fail-open otherwise', async () => {
  const { config } = parseHookConfig({ hooks: { PostToolUse: [{ hooks: [{ command: 'hook' }] }] } })
  const blocked = await executeHooks(
    fakeContext('', 2, 'blocked reason'),
    { matcherMode: 'claude-code', defaultTimeoutMs: 1000 },
    config,
    'PostToolUse',
    'bash',
    { hook_event_name: 'PostToolUse' },
    { signal: new AbortController().signal },
  )
  assert.equal(blocked.decision, 'deny')
  assert.equal(blocked.reason, 'blocked reason')

  const failed = await executeHooks(
    fakeContext('', 1, 'non-blocking failure'),
    { matcherMode: 'claude-code', defaultTimeoutMs: 1000 },
    config,
    'PostToolUse',
    'bash',
    { hook_event_name: 'PostToolUse' },
    { signal: new AbortController().signal },
  )
  assert.equal(failed.decision, 'none')
})

test('pre-tool hooks inject context into the calling agent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-hook-test-'))
  const configPath = join(dir, 'hooks.json')
  writeFileSync(configPath, JSON.stringify({
    hooks: {
      PreToolUse: [{ matcher: 'bash', hooks: [{ command: 'hook' }] }],
    },
  }))

  try {
    const handlers = new Map()
    const injected = []
    const ctx = {
      ...fakeContext(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          additionalContext: 'pre-tool context',
        },
      })),
      agents: { get: () => undefined },
      effect: () => () => {},
      on: (event, handler) => handlers.set(event, handler),
      inject: () => {},
    }
    apply(ctx, { configPath, defaultTimeoutMs: 1000, matcherMode: 'claude-code' })
    const agent = {
      session: { header: { id: 'session-1' } },
      inject: message => injected.push(message),
    }
    const decision = await handlers.get('tools/pre-execute')(
      { name: 'bash', arguments: { command: 'pwd' }, callId: 'call-1', agent, signal: new AbortController().signal },
      async () => ({ kind: 'allow' }),
    )
    assert.deepEqual(decision, { kind: 'allow' })
    assert.equal(injected.length, 1)
    assert.equal(injected[0].content[0].text, 'pre-tool context')
    assert.equal(injected[0].source.kind, 'dsh-hook')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('maps DSH tool names generically before matching and payload construction', async () => {
  const ctx = fakeContext(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: 'mapped context',
    },
  }))
  const { config } = parseHookConfig({
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ command: 'hook' }] }],
    },
  })
  const merged = await executeHooks(
    ctx,
    { matcherMode: 'claude-code', defaultTimeoutMs: 1000, toolNameMap: { bash: 'Bash' } },
    config,
    'PreToolUse',
    'bash',
    { hook_event_name: 'PreToolUse', tool_name: 'bash', tool_input: { workdir: '/work/other' } },
    { signal: new AbortController().signal },
  )
  assert.deepEqual(merged.additionalContext, ['mapped context'])
  const request = ctx.requests[0]
  const payload = JSON.parse(request.stdin)
  assert.equal(payload.tool_name, 'Bash')
  assert.equal(payload.dsh_tool_name, 'bash')
  assert.equal(request.workdir, '/work/other')
})

test('subagent start context is injected during awaited agent creation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-hook-test-'))
  const configPath = join(dir, 'hooks.json')
  writeFileSync(configPath, JSON.stringify({
    hooks: {
      SubagentStart: [{ hooks: [{ command: 'hook' }] }],
    },
  }))

  try {
    const handlers = new Map()
    const injected = []
    const ctx = {
      ...fakeContext(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'SubagentStart',
          additionalContext: 'subagent context',
        },
      })),
      agents: { get: () => undefined },
      effect: () => () => {},
      on: (event, handler) => handlers.set(event, handler),
      inject: () => {},
    }
    apply(ctx, { configPath, defaultTimeoutMs: 1000, matcherMode: 'claude-code' })
    const agent = {
      session: { header: { id: 'child-1', origin: 'subagent' } },
      inject: message => injected.push(message),
    }
    await handlers.get('agent/created')({ agent, source: 'startup', signal: new AbortController().signal })
    assert.equal(injected.length, 1)
    assert.equal(injected[0].content[0].text, 'subagent context')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
