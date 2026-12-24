export function basePayload(agent, event, cwd) {
  return {
    session_id: agent?.session.header.id ?? '',
    transcript_path: '',
    cwd,
    hook_event_name: event,
  }
}

export function sessionStartPayload(agent, source, cwd) {
  return { ...basePayload(agent, 'SessionStart', cwd), source }
}

export function userPromptSubmitPayload(agent, prompt, cwd) {
  return { ...basePayload(agent, 'UserPromptSubmit', cwd), prompt }
}

export function preToolUsePayload(agent, exec, cwd) {
  return {
    ...basePayload(agent, 'PreToolUse', cwd),
    tool_name: exec.name,
    tool_input: exec.arguments,
    tool_use_id: exec.callId,
  }
}

export function postToolUsePayload(agent, exec, result, cwd, toolResponse) {
  return {
    ...basePayload(agent, 'PostToolUse', cwd),
    tool_name: exec.name,
    tool_input: exec.arguments,
    tool_use_id: exec.callId,
    tool_response: toolResponse,
  }
}

export function stopPayload(agent, cwd) {
  return { ...basePayload(agent, 'Stop', cwd), stop_hook_active: false }
}

export function subagentPayload(agent, event, info, cwd) {
  return {
    ...basePayload(agent, event, cwd),
    agent_id: info.id,
    agent_type: 'general-purpose',
    ...event === 'SubagentStop' ? { stop_hook_active: false } : {},
  }
}
