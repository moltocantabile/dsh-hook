/**
 * Host API behind the hook settings page.
 *
 * GET state returns the plugin-level configuration and the editable hooks
 * document. POST /save writes the hooks JSON file and persists plugin-level
 * changes through ConfigEditor, then reloads the in-memory hook table without
 * restarting the Harness.
 */
export const API_PREFIX = '/dsh-hook/api'

const MAX_BODY = 2 * 1024 * 1024

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.from(chunk)
    size += part.length
    if (size > MAX_BODY) throw new Error('请求体过大')
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function sendJson(res, code, value) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

/**
 * Register the settings API on the web server and return its disposer.
 * @param {object} scope child context carrying webServer
 * @param {{readState: () => object, saveState: (payload: any) => Promise<object>}} options
 * @returns {() => void}
 */
export function registerHookConfigApi(scope, options) {
  const { webServer } = scope
  return webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: (req, res) => {
      void (async () => {
        try {
          const pathname = new URL(req.url ?? '/', 'http://dsh.invalid').pathname
          const path = pathname.slice(API_PREFIX.length) || '/'

          if (req.method === 'GET' && (path === '/' || path === '/state' || path === '/config')) {
            sendJson(res, 200, { ok: true, ...options.readState() })
            return
          }

          if (req.method === 'POST' && (path === '/save' || path === '/config')) {
            let payload
            try {
              payload = JSON.parse((await readBody(req)) || '{}')
            } catch (error) {
              sendJson(res, 400, { ok: false, error: `请求 JSON 无效：${String(error)}` })
              return
            }
            if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
              sendJson(res, 400, { ok: false, error: '请求体必须是 JSON 对象' })
              return
            }
            const state = await options.saveState(payload)
            sendJson(res, 200, { ok: true, ...state })
            return
          }

          sendJson(res, 404, { ok: false, error: '未知的配置接口' })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
      })()
    },
  })
}
