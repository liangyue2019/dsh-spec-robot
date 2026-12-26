import { randomUUID } from 'node:crypto'
import { WSClient } from '@wecom/aibot-node-sdk'

const MAX_IMAGES = 5
const MAX_BYTES = 20480
const REPLY_WINDOW = 24 * 60 * 60 * 1000
// 006 会浅拷贝消息；Symbol 可透传，但不会写入 JSON。
const replyContext = Symbol('wecom.reply')
const quiet = { debug() {}, info() {}, warn() {}, error() {} }
const string = value => typeof value === 'string' ? value.trim() : ''

const messageTypes = new Set(['text', 'image', 'mixed', 'file', 'voice', 'video', 'event'])

function platformCode(error) {
  // SDK 1.0.7 拒绝回执时抛出帧，认证错误则仅在固定消息后缀中给出代码。
  for (const value of [error?.errcode, error?.code, error?.response?.status, error?.status]) {
    if ((typeof value === 'string' || typeof value === 'number') && /^-?\d{1,9}$/.test(value) && Number(value)) return Number(value)
  }
  const message = string(error?.message)
  const auth = /^Authentication failed: .* \(code: (-?\d{1,9})\)$/.exec(message)
  const http = /^Unexpected server response: ([45]\d\d)$/.exec(message)
  return Number(auth?.[1] ?? http?.[1]) || undefined
}

function safeError(message, cause) {
  const error = new Error(message)
  const code = platformCode(cause)
  if (code !== undefined) error.platformCode = code
  return error
}

function parseMessage(frame, botId, connection, report) {
  const body = frame?.body
  if (!body || typeof body !== 'object') return report('parseFailed', 'invalid_event')
  const reqId = string(frame?.headers?.req_id)
  const sender = string(body?.from?.userid)
  const eventId = string(body?.msgid)
  if (!reqId || !eventId) return report('parseFailed', 'invalid_id')
  if (!sender) return report('parseFailed', 'sender')
  if (body.aibotid !== botId) return report('filtered', 'wrong_app')
  const kind = body.chattype === 'group' ? 'group' : body.chattype === 'single' ? 'c2c' : null
  const target = kind === 'group' ? string(body.chatid) : sender
  if (!kind) return report('parseFailed', 'invalid_event')
  if (!target) return report('parseFailed', 'invalid_id')
  if (!['text', 'image', 'mixed'].includes(body.msgtype)) return report('filtered', 'unsupported')

  const parts = body.msgtype === 'mixed' ? body.mixed?.msg_item : [body]
  if (!Array.isArray(parts)) return report('parseFailed', 'invalid_content')
  const lines = [], attachments = []
  let attachmentsTruncated = false
  for (const part of parts) {
    if (part?.msgtype === 'text') lines.push(string(part.text?.content))
    if (part?.msgtype !== 'image' || !part.image) continue
    if (attachments.length >= MAX_IMAGES) {
      attachmentsTruncated = true
      continue
    }
    // 缺密钥等下载错误交由媒体层处理，仍保留已登记的问题。
    attachments.push({ url: string(part.image.url), aeskey: string(part.image.aeskey) })
  }
  const text = lines.filter(Boolean).join('\n')
  if (!text && !attachments.length) return report('filtered', 'empty')
  const quoted = body.quote?.msgtype === 'text' ? string(body.quote.text?.content) : ''
  return {
    kind, target, conversation: `${kind}:${target}`, eventId, sender, text, attachments, attachmentsTruncated,
    quote: quoted ? { text: quoted } : null,
    [replyContext]: { reqId, connection, received: Date.now() },
  }
}

function replyText(text) {
  const content = string(text) || '（未生成文本回复）'
  if (Buffer.byteLength(content) <= MAX_BYTES) return content
  const suffix = '…（已截断）'
  const bytes = new Uint8Array(MAX_BYTES - Buffer.byteLength(suffix))
  const { read } = new TextEncoder().encodeInto(content, bytes)
  return content.slice(0, read) + suffix
}

export function createWecomAdapter({ botId, secret, allowedGroups = [], respondToC2C = false,
  Client = WSClient, download, onStatus = () => {}, report: notify = () => {} }) {
  // 诊断必须旁路运行：回调返回值和异常都不影响收发。
  function report(...args) {
    try { notify(...args) } catch { /* 不向 SDK 传播诊断异常 */ }
  }
  const groups = new Set(allowedGroups)
  let client, connection
  return {
    platform: 'wecom', accountId: botId, download,
    allows(message) {
      if (message.kind === 'c2c') return respondToC2C === true
      return message.kind === 'group' && (!groups.size || groups.has(message.target))
    },
    start(receive) {
      if (client) return
      onStatus('connecting')
      try {
        // SDK 自管心跳与重连；异地登录时只上报断开，不抢占新连接。
        const current = new Client({ botId, secret, logger: quiet, maxReconnectAttempts: -1 })
        client = current
        current.on('authenticated', () => {
          if (current !== client) return
          connection = Symbol('authenticated')
          onStatus('ready')
        })
        for (const state of ['error', 'disconnected', 'reconnecting']) {
          current.on(state, error => {
            if (current !== client) return
            if (state === 'error') report('connectionError', platformCode(error))
            if (state !== 'error') connection = undefined
            onStatus(state)
          })
        }
        current.on('message', async frame => {
          if (current !== client) return
          const type = frame?.body?.msgtype
          report('received', messageTypes.has(type) ? type : 'unknown')
          if (!connection) return report('filtered', 'unauthenticated')
          const message = parseMessage(frame, botId, connection, report)
          if (!message) return
          report('parsed')
          try { await receive(message) } catch {
            if (current === client) onStatus('error')
          }
        })
        current.connect()
      } catch (error) {
        onStatus('error')
        throw safeError('企业微信连接启动失败', error)
      }
    },
    stop() {
      const current = client
      client = connection = undefined
      try { current?.disconnect() } finally { onStatus('stopped') }
    },
    async reply(message, text) {
      const context = message[replyContext]
      if (!connection || context?.connection !== connection) throw new Error('企业微信原连接已失效')
      if (Date.now() - context.received >= REPLY_WINDOW) throw new Error('企业微信回复已过期')
      let ack
      try {
        const header = { headers: { req_id: context.reqId } }
        ack = await client.replyStream(header, randomUUID(), replyText(text), true)
      } catch (error) {
        throw safeError('企业微信回复失败', error)
      }
      if (ack?.errcode) throw safeError('企业微信回复失败', ack)
    },
  }
}
