import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createWecomAdapter } from '../wecom.js'
import { createChannelRouter } from '../channels.js'

const frame = (body = {}, req_id = 'request') => ({
  cmd: 'aibot_msg_callback', headers: { req_id, extra: 'private' },
  body: { aibotid: 'bot', msgid: 'm', chattype: 'group', chatid: 'g', from: { userid: 'u' },
    msgtype: 'text', text: { content: '登录失败' }, response_url: 'private', ...body },
})

function fixture(options = {}) {
  const statuses = [], clients = [], messages = [], replies = []
  class Client extends EventEmitter {
    constructor(config) { super(); this.config = config; clients.push(this) }
    connect() { this.emit('connected') }
    disconnect() { this.closed = true; this.emit('disconnected') }
    async replyStream(...args) { replies.push(args); return { errcode: 0 } }
  }
  const adapter = createWecomAdapter({ botId: 'bot', secret: 'fixture', Client,
    onStatus: status => statuses.push(status), ...options })
  const start = () => adapter.start(message => messages.push(message))
  start()
  return { adapter, start, clients, client: clients[0], messages, replies, statuses }
}

test('企微仅认证后接收；断线重连、重复登录、卸载与迟到回调隔离', async () => {
  const { adapter, start, clients, client, messages, statuses } = fixture()
  assert.equal(adapter.accountId, 'bot')
  assert.equal(adapter.platform, 'wecom')
  assert.equal(client.config.botId, 'bot')
  assert.equal(client.config.secret, 'fixture')
  assert.equal(typeof client.config.logger.debug, 'function')
  start()
  assert.equal(clients.length, 1)
  client.emit('message', frame())
  assert.deepEqual(statuses, ['connecting'])
  client.emit('authenticated')
  client.emit('message', frame())
  client.emit('error', new Error('private'))
  client.emit('disconnected', 'private')
  client.emit('message', frame())
  client.emit('reconnecting', 1)
  client.emit('authenticated')
  client.emit('disconnected', 'New connection established')
  adapter.stop()
  client.emit('authenticated')
  client.emit('message', frame())
  assert.equal(client.closed, true)
  assert.deepEqual(statuses, ['connecting', 'ready', 'error', 'disconnected', 'reconnecting', 'ready', 'disconnected', 'stopped'])
  assert.equal(messages.length, 1)
  start()
  clients[1].emit('authenticated')
  await assert.rejects(adapter.reply(messages[0], 'late'))
  adapter.stop()
})

test('企微拒绝标识缺失、账号错误、事件、空内容、未开放的消息类型', () => {
  const { client, messages, adapter } = fixture()
  client.emit('authenticated')
  for (const body of [{ aibotid: 'other' }, { msgid: '' }, { from: {} }, { chattype: 'bad' },
    { chatid: '' }, { msgtype: 'voice' }, { msgtype: 'event' }, { text: { content: ' ' } },
    { msgtype: 'mixed', mixed: { msg_item: {} } }]) client.emit('message', frame(body))
  client.emit('message', frame({}, ''))
  client.emit('message', null)
  assert.equal(messages.length, 0)
  assert.equal(adapter.allows({ kind: 'c2c', target: 'u' }), false)
  assert.equal(adapter.allows({ kind: 'group', target: 'g' }), true)
})

test('企微与 006 路由：群、单聊同号各回原请求一次；白名单拦截其他群', async () => {
  const { adapter, clients, messages, replies } = fixture({ allowedGroups: ['g'], respondToC2C: true })
  adapter.stop()
  const errors = []
  const router = createChannelRouter({ adapters: [adapter], onError: (...args) => errors.push(args),
    processMessage: async (message, source) => {
      messages.push(message)
      await source.reply(message, message.text)
    },
  })
  await router.start()
  const client = clients.at(-1)
  client.emit('authenticated')
  for (let i = 0; i < 2; i++) {
    client.emit('message', frame({}, 'r1'))
    client.emit('message', frame({ chattype: 'single' }, 'r2'))
    client.emit('message', frame({ chatid: 'blocked' }, 'r3'))
  }
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(errors, [])
  assert.deepEqual(messages.map(m => [m.conversation, m.sender, m.eventId]), [['group:g', 'u', 'm'], ['c2c:u', 'u', 'm']])
  assert.equal(messages[0].raw, undefined)
  assert.ok(!JSON.stringify(messages).includes('private'))
  assert.deepEqual(replies.map(([header]) => header), [{ headers: { req_id: 'r1' } }, { headers: { req_id: 'r2' } }])
  assert.ok(replies.every(([, id, text, finish]) => id && text === '登录失败' && finish === true))
  await router.stop()
})

test('企微图片及图文只提取下载字段，引用只取文本，超五张标注截断', () => {
  const download = () => {}
  const { adapter, client, messages } = fixture({ download })
  assert.equal(adapter.download, download)
  client.emit('authenticated')
  const image = { msgtype: 'image', image: { url: 'https://example.invalid/a', extra: 'private', aeskey: 'fixture' } }
  client.emit('message', frame(image))
  const text = { msgtype: 'text', text: { content: '坏了' } }
  client.emit('message', frame({ msgtype: 'mixed', mixed: { msg_item: [text, ...Array(6).fill(image), text] }, quote: { ...text, ...image.image } }))
  assert.deepEqual(messages[0].attachments, [{ url: image.image.url, aeskey: 'fixture' }])
  assert.equal(messages[0].text, '')
  assert.equal(messages[1].text, '坏了\n坏了')
  assert.deepEqual(messages[1].quote, { text: '坏了' })
  assert.equal(messages[1].attachments.length, 5)
  assert.equal(messages[1].attachmentsTruncated, true)
})

test('企微按字节截断回复，不拆字符；回执失败脱敏，过期请求不发', async () => {
  const { adapter, client, messages, replies } = fixture()
  client.emit('authenticated')
  client.emit('message', frame())
  await adapter.reply(messages[0], '甲🍉'.repeat(5000))
  const text = replies[0][2]
  assert.ok(Buffer.byteLength(text) <= 20480 && text.length > 5000 && text.isWellFormed())
  client.replyStream = () => { throw new Error('private') }
  await assert.rejects(adapter.reply(messages[0], 'test'), error => !String(error).includes('private'))
  const now = Date.now
  try {
    Date.now = () => now() + 86400001
    await assert.rejects(adapter.reply(messages[0], 'late'), /过期/)
  } finally { Date.now = now }
})

test('009 企微接收先于解析，过滤与解析失败可区分，未知类型及卸载后事件不泄露', () => {
  const events = []
  const { adapter, client, messages } = fixture({ report: (...args) => events.push(args) })
  client.emit('message', frame())
  client.emit('authenticated')
  client.emit('message', frame())
  assert.deepEqual(events, [['received', 'text'], ['filtered', 'unauthenticated'], ['received', 'text'], ['parsed']])
  for (const [incoming, stage, reason] of [
    [null, 'parseFailed', 'invalid_event'],
    [frame({ msgid: '' }), 'parseFailed', 'invalid_id'],
    [frame({ from: {} }), 'parseFailed', 'sender'],
    [frame({ aibotid: 'private' }), 'filtered', 'wrong_app'],
    [frame({ msgtype: 'private' }), 'filtered', 'unsupported'],
    [frame({ msgtype: 'mixed', mixed: { msg_item: {} } }), 'parseFailed', 'invalid_content'],
    [frame({ text: { content: '  ' } }), 'filtered', 'empty'],
  ]) {
    events.length = 0
    client.emit('message', incoming)
    assert.equal(events.length, 2)
    assert.equal(events[0][0], 'received')
    assert.deepEqual(events[1], [stage, reason])
    assert.ok(!JSON.stringify(events).includes('private'))
  }
  assert.equal(messages.length, 1)
  adapter.stop()
  events.length = 0
  client.emit('message', frame())
  assert.deepEqual(events, [])
})

test('009 企微启动、认证与回执失败仅传数字平台码或 HTTP 码，不带错误原文', async () => {
  const events = []
  const { adapter, client, messages } = fixture({ report: (...args) => events.push(args) })
  const safe = code => error => error instanceof Error && error.platformCode === code &&
    !error.cause && !`${error}${JSON.stringify(error)}`.includes('private')
  class BrokenClient {
    constructor() { throw { response: { status: 403 }, message: 'private' } }
  }
  assert.throws(() => fixture({ Client: BrokenClient }), safe(403))
  client.emit('error', new Error('Authentication failed: private (code: 40014)'))
  client.emit('error', new Error('private request id 98765'))
  assert.deepEqual(events, [['connectionError', 40014], ['connectionError', undefined]])
  client.emit('authenticated')
  client.emit('message', frame())
  client.replyStream = async () => ({ errcode: 45009, errmsg: 'private' })
  await assert.rejects(adapter.reply(messages[0], 'test'), safe(45009))
  client.replyStream = async () => { throw { errcode: 40001, errmsg: 'private' } }
  await assert.rejects(adapter.reply(messages[0], 'test'), safe(40001))
  client.replyStream = async () => { throw { code: 'private', message: 'private 400' } }
  await assert.rejects(adapter.reply(messages[0], 'test'), safe(undefined))
})
