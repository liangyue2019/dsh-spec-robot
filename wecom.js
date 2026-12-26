import { randomUUID } from 'node:crypto'
import { WSClient } from '@wecom/aibot-node-sdk'

const MAX_IMAGES = 5
const MAX_BYTES = 20480
const REPLY_WINDOW = 24 * 60 * 60 * 1000
// 006 会浅拷贝消息；Symbol 可透传，但不会写入 JSON。
const replyContext = Symbol('wecom.reply')
const quiet = { debug() {}, info() {}, warn() {}, error() {} }
const string = value => typeof value === 'string' ? value.trim() : ''

function parseMessage(frame, botId, connection) {
  const body = frame?.body
  const reqId = string(frame?.headers?.req_id)
  const sender = string(body?.from?.userid)
  const eventId = string(body?.msgid)
  if (!reqId || !sender || !eventId || body.aibotid !== botId) return
  const kind = body.chattype === 'group' ? 'group' : body.chattype === 'single' ? 'c2c' : null
  const target = kind === 'group' ? string(body.chatid) : sender
  if (!kind || !target) return

  const parts = body.msgtype === 'mixed' ? body.mixed?.msg_item : [body]
  if (!Array.isArray(parts)) return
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
  if (!text && !attachments.length) return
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
  Client = WSClient, download, onStatus = () => {} }) {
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
          current.on(state, () => {
            if (current !== client) return
            if (state !== 'error') connection = undefined
            onStatus(state)
          })
        }
        current.on('message', async frame => {
          if (current !== client || !connection) return
          const message = parseMessage(frame, botId, connection)
          if (!message) return
          try { await receive(message) } catch {
            if (current === client) onStatus('error')
          }
        })
        current.connect()
      } catch {
        onStatus('error')
        throw new Error('企业微信连接启动失败')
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
      try {
        const header = { headers: { req_id: context.reqId } }
        const ack = await client.replyStream(header, randomUUID(), replyText(text), true)
        if (ack?.errcode) throw new Error()
      } catch {
        throw new Error('企业微信回复失败')
      }
    },
  }
}
