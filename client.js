window.__ModuleLoader__.load({
  id: '@local/dsh-hook',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { useCallback, useEffect, useState } = React
    const h = React.createElement

    const API = '/dsh-hook/api'
    const CSS_TAG_ID = '@local/dsh-hook/settings.css'
    const HOOK_POINTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', 'SubagentStart', 'SubagentStop']

    const CSS = `
.dshh_section{display:flex;flex-direction:column;gap:14px;max-width:860px;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);font-size:13px;line-height:20px}
.dshh_heading{margin:0;font-size:18px;font-weight:600;line-height:26px}
.dshh_intro{margin:0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px}
.dshh_card{display:flex;flex-direction:column;gap:10px;min-width:0;padding:14px;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill)}
.dshh_cardTitle{font-size:14px;font-weight:600;line-height:20px;margin:0}
.dshh_grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.dshh_field{display:flex;flex-direction:column;gap:5px;min-width:0}
.dshh_fieldFull{grid-column:1 / -1}
.dshh_label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);line-height:18px}
.dshh_hint{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.dshh_input,.dshh_select,.dshh_textarea{width:100%;box-sizing:border-box;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:18px;padding:6px 9px;outline:none}
.dshh_select{appearance:auto;cursor:pointer}
.dshh_textarea{min-height:50px;resize:vertical;font-family:var(--ds-font-family-code,var(--dsw-font-family));line-height:17px}
.dshh_input:focus,.dshh_select:focus,.dshh_textarea:focus{border-color:var(--dsw-alias-interactive-stroke-brand)}
.dshh_actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshh_btn{cursor:pointer;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;padding:5px 10px}
.dshh_btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3)}
.dshh_btn:disabled{opacity:.5;cursor:default}
.dshh_btnDanger{color:var(--dsw-alias-state-error-primary)}
.dshh_btnDanger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}
.dshh_empty{margin:0;padding:8px 0;color:var(--dsw-alias-label-tertiary);font-size:13px}
.dshh_note{margin:0;padding:8px 10px;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;white-space:pre-wrap;word-break:break-word}
.dshh_noteError{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.dshh_noteOk{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 8%,transparent)}
.dshh_path{font-family:var(--ds-font-family-code,var(--dsw-font-family));font-size:11px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.dshh_event{display:flex;flex-direction:column;gap:9px;padding:12px;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform)}
.dshh_eventHead{display:flex;align-items:center;gap:8px;min-width:0}
.dshh_eventTitle{font-size:13px;font-weight:600;line-height:20px;margin:0;flex:1;min-width:0}
.dshh_group{display:flex;flex-direction:column;gap:8px;padding:10px;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-settings-card-fill)}
.dshh_groupHead{display:flex;align-items:center;gap:8px;min-width:0}
.dshh_hook{display:flex;flex-direction:column;gap:8px;padding:9px 10px;border:.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md)}
.dshh_hookHead{display:flex;align-items:center;gap:8px}
.dshh_hookTitle{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);flex:1;min-width:0}
`

    function ensureStyles() {
      if (typeof document === 'undefined') return
      const selector = `style[data-plugin-css=${JSON.stringify(CSS_TAG_ID)}]`
      const existing = document.querySelector(selector)
      if (existing !== null) {
        if (existing.textContent !== CSS) existing.textContent = CSS
        return
      }
      const tag = document.createElement('style')
      tag.dataset.plugin = '@local/dsh-hook'
      tag.dataset.pluginCss = CSS_TAG_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    function mapToLines(value) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return ''
      return Object.entries(value).map(([key, item]) => `${key}=${String(item ?? '')}`).join('\n')
    }

    function linesToMap(text, separator) {
      const out = {}
      for (const rawLine of String(text ?? '').split(/\r?\n/)) {
        const line = rawLine.trim()
        if (line === '') continue
        const at = line.indexOf(separator)
        if (at <= 0) throw new Error(`“${line}” 缺少分隔符 ${separator}`)
        out[line.slice(0, at).trim()] = line.slice(at + separator.length).trim()
      }
      return out
    }

    function clone(value) {
      return JSON.parse(JSON.stringify(value))
    }

    function rawToEditable(hooks) {
      const source = hooks !== null && typeof hooks === 'object' && !Array.isArray(hooks) ? hooks : {}
      const out = {}
      for (const [event, groups] of Object.entries(source)) {
        if (!Array.isArray(groups)) continue
        out[event] = groups.map((group) => ({
          ...group,
          hooks: (Array.isArray(group.hooks) ? group.hooks : []).map((hook) => ({
            ...hook,
            _timeoutText: hook.timeout === undefined ? '' : String(hook.timeout),
            _envText: mapToLines(hook.env),
          })),
        }))
      }
      return out
    }

    function editableToRaw(hooks) {
      const out = {}
      for (const [event, groups] of Object.entries(hooks)) {
        out[event] = groups.map((group) => {
          const { hooks: groupHooks = [], ...groupRest } = group
          return {
            ...groupRest,
            hooks: groupHooks.map((hook) => {
              const { _timeoutText, _envText, ...hookRest } = hook
              if (typeof hookRest.command !== 'string' || hookRest.command.trim() === '') {
                throw new Error(`${event} 里有未填写的 command`)
              }
              if (String(_timeoutText).trim() === '') delete hookRest.timeout
              else {
                const timeout = Number(_timeoutText)
                if (!Number.isFinite(timeout) || timeout <= 0) throw new Error(`${event} 里有无效的 timeout`)
                hookRest.timeout = timeout
              }
              const env = linesToMap(_envText, '=')
              if (Object.keys(env).length > 0) hookRest.env = env
              else delete hookRest.env
              return hookRest
            }),
          }
        })
      }
      return out
    }

    async function request(path, init) {
      const response = await fetch(API + path, { headers: { 'content-type': 'application/json' }, ...init })
      let body
      try { body = await response.json() } catch { body = {} }
      if (!response.ok || body.ok !== true) throw new Error(body.error || `HTTP ${response.status}`)
      return body
    }

    function HookEditor({ hook, event, gi, hi, busy, updateHook, removeHook }) {
      return h('div', { className: 'dshh_hook' },
        h('div', { className: 'dshh_hookHead' },
          h('span', { className: 'dshh_hookTitle' }, `命令 #${hi + 1}`),
          h('button', {
            type: 'button', className: 'dshh_btn dshh_btnDanger', disabled: busy,
            onClick: () => removeHook(event, gi, hi),
          }, '删除命令')),
        h('label', { className: 'dshh_field' },
          h('span', { className: 'dshh_label' }, '命令（command）'),
          h('textarea', {
            className: 'dshh_textarea', rows: 2, value: hook.command ?? '',
            placeholder: '/path/to/hook-command --flag',
            onChange: (eventObject) => updateHook(event, gi, hi, { command: eventObject.target.value }),
          })),
        h('div', { className: 'dshh_grid' },
          h('label', { className: 'dshh_field' },
            h('span', { className: 'dshh_label' }, '超时（秒，可选）'),
            h('input', {
              className: 'dshh_input', type: 'number', min: 1, value: hook._timeoutText ?? '',
              placeholder: '默认 5',
              onChange: (eventObject) => updateHook(event, gi, hi, { _timeoutText: eventObject.target.value }),
            })),
          h('label', { className: 'dshh_field' },
            h('span', { className: 'dshh_label' }, '环境变量（可选）'),
            h('textarea', {
              className: 'dshh_textarea', rows: 2, value: hook._envText ?? '',
              placeholder: 'KEY=VALUE（每行一个）',
              onChange: (eventObject) => updateHook(event, gi, hi, { _envText: eventObject.target.value }),
            }))))
    }

    function GroupEditor({ event, group, gi, busy, addHook, updateGroup, removeGroup, updateHook, removeHook }) {
      return h('div', { className: 'dshh_group' },
        h('div', { className: 'dshh_groupHead' },
          h('label', { className: 'dshh_field', style: { flex: 1 } },
            h('span', { className: 'dshh_label' }, '匹配器（matcher）'),
            h('input', {
              className: 'dshh_input', value: group.matcher ?? '', placeholder: '留空或 * 匹配全部',
              onChange: (eventObject) => updateGroup(event, gi, { matcher: eventObject.target.value }),
            })),
          h('button', {
            type: 'button', className: 'dshh_btn dshh_btnDanger', disabled: busy,
            onClick: () => removeGroup(event, gi),
          }, '删除匹配组')),
        (group.hooks ?? []).map((hook, hi) => h(HookEditor, {
          key: hi, hook, event, gi, hi, busy, updateHook, removeHook,
        })),
        h('div', { className: 'dshh_actions' },
          h('button', {
            type: 'button', className: 'dshh_btn', disabled: busy,
            onClick: () => addHook(event, gi),
          }, '＋ 添加命令')))
    }

    function EventEditor({ event, groups, busy, addGroup, removeEvent, updateGroup, removeGroup, addHook, updateHook, removeHook }) {
      return h('div', { className: 'dshh_event' },
        h('div', { className: 'dshh_eventHead' },
          h('h4', { className: 'dshh_eventTitle' }, event),
          h('button', {
            type: 'button', className: 'dshh_btn dshh_btnDanger', disabled: busy,
            onClick: () => removeEvent(event),
          }, '删除事件')),
        groups.map((group, gi) => h(GroupEditor, {
          key: gi, event, group, gi, busy, addHook, updateGroup, removeGroup, updateHook, removeHook,
        })),
        h('div', { className: 'dshh_actions' },
          h('button', {
            type: 'button', className: 'dshh_btn', disabled: busy,
            onClick: () => addGroup(event),
          }, '＋ 添加匹配组')))
    }

    function SettingsPanel() {
      const [loaded, setLoaded] = useState(false)
      const [busy, setBusy] = useState(false)
      const [config, setConfig] = useState({ defaultTimeoutMs: '5000', matcherMode: 'claude-code', toolNameMapText: '' })
      const [hooks, setHooks] = useState({})
      const [configPath, setConfigPath] = useState('')
      const [loadError, setLoadError] = useState(null)
      const [skipped, setSkipped] = useState([])
      const [note, setNote] = useState(null)
      const [newEvent, setNewEvent] = useState('')

      const say = useCallback((text, isErr = false) => setNote(text ? { text, isErr } : null), [])

      const adopt = useCallback((body) => {
        const nextConfig = body.config ?? {}
        setConfig({
          defaultTimeoutMs: String(nextConfig.defaultTimeoutMs ?? 5000),
          matcherMode: nextConfig.matcherMode === 'codex' ? 'codex' : 'claude-code',
          toolNameMapText: mapToLines(nextConfig.toolNameMap ?? {}),
        })
        setHooks(rawToEditable(body.hooks ?? {}))
        setConfigPath(String(body.configPath ?? ''))
        setLoadError(body.loadError ?? null)
        setSkipped(Array.isArray(body.skipped) ? body.skipped : [])
        setLoaded(true)
      }, [])

      const load = useCallback(() => {
        say('')
        request('/state').then((body) => { adopt(body); say('') }).catch((error) => {
          setLoaded(true)
          say(`加载失败：${String(error.message || error)}`, true)
        })
      }, [adopt, say])

      useEffect(() => { ensureStyles(); load() }, [load])

      const changeHooks = useCallback((change) => {
        setHooks((current) => {
          const next = clone(current)
          change(next)
          return next
        })
        setNote(null)
      }, [])

      const updateGroup = useCallback((event, gi, patch) => {
        changeHooks((next) => { Object.assign(next[event][gi], patch) })
      }, [changeHooks])

      const removeGroup = useCallback((event, gi) => {
        changeHooks((next) => { next[event].splice(gi, 1) })
      }, [changeHooks])

      const addGroup = useCallback((event) => {
        changeHooks((next) => {
          next[event].push({ matcher: '', hooks: [{ type: 'command', command: '', _timeoutText: '5', _envText: '' }] })
        })
      }, [changeHooks])

      const addHook = useCallback((event, gi) => {
        changeHooks((next) => {
          next[event][gi].hooks.push({ type: 'command', command: '', _timeoutText: '5', _envText: '' })
        })
      }, [changeHooks])

      const updateHook = useCallback((event, gi, hi, patch) => {
        changeHooks((next) => { Object.assign(next[event][gi].hooks[hi], patch) })
      }, [changeHooks])

      const removeHook = useCallback((event, gi, hi) => {
        changeHooks((next) => { next[event][gi].hooks.splice(hi, 1) })
      }, [changeHooks])

      const removeEvent = useCallback((event) => {
        changeHooks((next) => { delete next[event] })
      }, [changeHooks])

      const addEvent = useCallback((event) => {
        changeHooks((next) => {
          next[event] = [{ matcher: '', hooks: [{ type: 'command', command: '', _timeoutText: '5', _envText: '' }] }]
        })
        setNewEvent('')
      }, [changeHooks])

      const save = useCallback(() => {
        let rawHooks
        try {
          rawHooks = editableToRaw(hooks)
        } catch (error) {
          say(`配置有误：${String(error.message || error)}`, true)
          return
        }
        const defaultTimeoutMs = Number(config.defaultTimeoutMs)
        if (!Number.isFinite(defaultTimeoutMs) || defaultTimeoutMs < 1) {
          say('默认超时必须 ≥ 1（毫秒）', true)
          return
        }
        let toolNameMap
        try { toolNameMap = linesToMap(config.toolNameMapText, '=') } catch (error) {
          say(`工具名映射有误：${String(error.message || error)}`, true)
          return
        }
        setBusy(true)
        say('')
        request('/save', {
          method: 'POST',
          body: JSON.stringify({
            config: { defaultTimeoutMs, matcherMode: config.matcherMode, toolNameMap },
            hooks: rawHooks,
          }),
        }).then((body) => {
          adopt(body)
          say('已保存并热重载 hooks 配置；新的规则会从下一次事件开始生效。', false)
        }).catch((error) => say(`保存失败：${String(error.message || error)}`, true))
          .finally(() => setBusy(false))
      }, [hooks, config, adopt, say])

      if (!loaded) {
        return h('div', { className: 'dshh_section' },
          h('h2', { className: 'dshh_heading' }, 'Hook 规则'),
          h('p', { className: 'dshh_hint' }, note ? note.text : '正在加载配置…'))
      }

      const orderedEvents = Object.keys(hooks).sort((a, b) => {
        const ai = HOOK_POINTS.indexOf(a)
        const bi = HOOK_POINTS.indexOf(b)
        if (ai === -1 && bi === -1) return a.localeCompare(b)
        if (ai === -1) return 1
        if (bi === -1) return -1
        return ai - bi
      })
      const remainingEvents = HOOK_POINTS.filter((event) => !Object.hasOwn(hooks, event))

      return h('div', { className: 'dshh_section' },
        h('h2', { className: 'dshh_heading' }, 'Hook 规则'),
        h('p', { className: 'dshh_intro' }, '配置 @local/dsh-hook 的原生命令 hook：按生命周期事件和匹配器调用外部命令。保存后写入 hooks.json 并立即重载规则；需要改插件级设置时，同时保存下方配置。'),
        h('p', { className: 'dshh_hint' }, '配置文件：'),
        h('code', { className: 'dshh_path' }, configPath || '（未知）'),
        loadError ? h('pre', { className: 'dshh_note dshh_noteError', role: 'alert' }, `当前 hooks.json 无法解析：${loadError}`) : null,
        skipped.length > 0 ? h('pre', { className: 'dshh_note dshh_noteError' }, `未识别：${skipped.join('；')}`) : null,
        h('section', { className: 'dshh_card' },
          h('h3', { className: 'dshh_cardTitle' }, '插件设置'),
          h('div', { className: 'dshh_grid' },
            h('label', { className: 'dshh_field' },
              h('span', { className: 'dshh_label' }, '默认超时（毫秒）'),
              h('input', {
                className: 'dshh_input', type: 'number', min: 1, value: config.defaultTimeoutMs,
                onChange: (event) => { setConfig({ ...config, defaultTimeoutMs: event.target.value }); setNote(null) },
              })),
            h('label', { className: 'dshh_field' },
              h('span', { className: 'dshh_label' }, 'Matcher 方言'),
              h('select', {
                className: 'dshh_select', value: config.matcherMode,
                onChange: (event) => { setConfig({ ...config, matcherMode: event.target.value }); setNote(null) },
              },
                h('option', { value: 'claude-code' }, 'claude-code'),
                h('option', { value: 'codex' }, 'codex'))),
            h('label', { className: 'dshh_field dshh_fieldFull' },
              h('span', { className: 'dshh_label' }, '工具名映射（toolNameMap）——每行 原工具名=映射名'),
              h('textarea', {
                className: 'dshh_textarea', rows: 4, value: config.toolNameMapText, placeholder: 'bash=Bash\ngrep=Grep\nread=Read',
                onChange: (event) => { setConfig({ ...config, toolNameMapText: event.target.value }); setNote(null) },
              }),
              h('span', { className: 'dshh_hint' }, '在传递给 hook 的 payload 中，把 DSH 的小写工具名映射成 Claude 风格的名称；原名称仍会以 dsh_tool_name 提供。')))),
        h('section', { className: 'dshh_card' },
          h('div', { className: 'dshh_eventHead' },
            h('h3', { className: 'dshh_cardTitle' }, '事件与命令'),
            h('span', { className: 'dshh_hint' }, `已配置 ${orderedEvents.length} 个事件`)),
          orderedEvents.length === 0
            ? h('p', { className: 'dshh_empty' }, '还没有 hook 事件。先在下方添加一个事件。')
            : orderedEvents.map((event) => h(EventEditor, {
                key: event, event, groups: hooks[event] ?? [], busy, addGroup, removeEvent,
                updateGroup, removeGroup, addHook, updateHook, removeHook,
              })),
          remainingEvents.length > 0
            ? h('div', { className: 'dshh_actions' },
                h('select', {
                  className: 'dshh_select', value: newEvent,
                  onChange: (event) => setNewEvent(event.target.value),
                  style: { maxWidth: 260 },
                },
                  h('option', { value: '' }, '选择要添加的事件…'),
                  remainingEvents.map((event) => h('option', { key: event, value: event }, event))),
                h('button', {
                  type: 'button', className: 'dshh_btn', disabled: busy || newEvent === '',
                  onClick: () => addEvent(newEvent),
                }, '＋ 添加事件'))
            : null),
        h('div', { className: 'dshh_actions' },
          h('button', { type: 'button', className: 'dshh_btn', onClick: save, disabled: busy }, busy ? '保存中…' : '保存并热应用'),
          h('button', { type: 'button', className: 'dshh_btn', onClick: load, disabled: busy }, '重新载入 / 还原'),
          h('span', { className: 'dshh_hint' }, '保存只更新 hook 规则和本插件设置，不会安装或卸载任何插件。')),
        note ? h('pre', {
          className: 'dshh_note ' + (note.isErr ? 'dshh_noteError' : 'dshh_noteOk'),
          role: note.isErr ? 'alert' : 'status',
        }, note.text) : null
      )
    }

    exports.inject = ['slots']
    exports.apply = function apply(ctx) {
      ensureStyles()
      ctx.effect(
        () => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-hook-settings',
          order: 57,
          label: () => 'Hook 规则',
        }, SettingsPanel)),
        '@local/dsh-hook: settings page'
      )
    }
    return module.exports
  },
})
