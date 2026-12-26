import * as Lark from '@larksuiteoapi/node-sdk'
import { downloadFeishuImage, parseFeishuMessage } from './feishuMessage.js'

const quiet = { error() {}, warn() {}, info() {}, debug() {}, trace() {} }
const replyContext = Symbol('feishu.reply')

// SDK 可能直接返回业务错误，或由 HTTP 层抛出。不要转发异常正文、请求头或响应对象。
function platformCode(error) {
  for (const code of [error?.platformCode, error?.response?.data?.code, error?.code, error?.response?.status, error?.status]) {
    if (Number.isSafeInteger(code) && code !== 0) return code
  }
}

function platformError(message, source) {
  return Object.assign(new Error(message), { platformCode: platformCode(source) })
}

// 留出外层 JSON 和转义的空间；仅发送一条对原消息的回复。
function replyContent(text) {
  const body = text?.trim() || '（未生成文本回复）'
  let bytes = 0
  let end = 0
  for (const char of body) {
    bytes += Buffer.byteLength(JSON.stringify(char)) - 2
    if (bytes > 28 * 1024) return JSON.stringify({ text: body.slice(0, end) + '…（已截断）' })
    end += char.length
  }
  return JSON.stringify({ text: body })
}

export function createFeishuAdapter({ appId, appSecret, allowedGroups = [], respondToC2C = false,
  sdk = Lark, onStatus = () => {}, report = () => {} }) {
  const groups = new Set(allowedGroups)
  let active
  return {
    platform: 'feishu', accountId: appId,
    allows(message) {
      if (message.kind === 'c2c') return respondToC2C === true
      return message.kind === 'group' && (!groups.size || groups.has(message.target))
    },
    async start(receive) {
      if (active) return
      const run = { id: Symbol('feishu.connection') }
      active = run
      const status = state => { if (active === run) onStatus(state) }
      status('connecting')
      try {
        const options = { appId, appSecret, logger: quiet }
        run.client = new sdk.Client(options)
        const info = await run.client.request({ method: 'GET', url: '/open-apis/bot/v3/info', timeout: 15000 })
        if (active !== run) return
        const openId = info?.bot?.open_id
        if (info?.code || typeof openId !== 'string' || !openId.trim()) throw platformError('飞书身份无效', info)
        const eventDispatcher = new sdk.EventDispatcher({ logger: quiet })
        eventDispatcher.register({
          'im.message.receive_v1': event => {
            if (active !== run) return
            report('received', event?.message?.message_type)
            if (event?.app_id && event.app_id !== appId) {
              report('filtered', 'wrong_app')
              return
            }
            // SDK 等待事件回调再确认收件；分类、排队和媒体下载必须在确认之后执行。
            setImmediate(async () => {
              if (active !== run) return
              try {
                const message = parseFeishuMessage(event, openId, report)
                if (!message) return
                report('parsed')
                message[replyContext] = { id: run.id, messageId: message.eventId }
                await receive(message)
              } catch { status('error') }
            })
          },
        })
        run.ws = new sdk.WSClient({ ...options, autoReconnect: true,
          onReady: () => status('ready'), onReconnecting: () => status('reconnecting'),
          onReconnected: () => status('ready'),
          onError(error) {
            if (active !== run) return
            report('connectionError', platformCode(error))
            status('error')
          },
        })
        await run.ws.start({ eventDispatcher })
      } catch (error) {
        if (active !== run) return
        active = undefined
        onStatus('error')
        run.ws?.close({ force: true })
        throw platformError('飞书身份查询或长连接启动失败', error)
      }
    },
    stop() {
      const run = active
      active = undefined
      try { run?.ws?.close({ force: true }) } finally { onStatus('stopped') }
    },
    async download(attachment) {
      if (!active) throw new Error('飞书连接已停止')
      return downloadFeishuImage(active.client, attachment)
    },
    async reply(message, text) {
      const context = message[replyContext]
      if (!active || context?.id !== active.id) throw new Error('飞书原会话已失效')
      try {
        const result = await active.client.im.v1.message.reply({
          path: { message_id: context.messageId },
          data: { msg_type: 'text', content: replyContent(text) },
        })
        if (result?.code || !result?.data?.message_id) throw platformError('飞书回复响应异常', result)
      } catch (error) { throw platformError('飞书原消息回复失败', error) }
    },
  }
}
