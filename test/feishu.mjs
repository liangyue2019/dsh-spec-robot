import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import test from 'node:test'
import { EventDispatcher } from '@larksuiteoapi/node-sdk'
import { createChannelRouter } from '../channels.js'
import { createFeishuAdapter } from '../feishu.js'

const event = (message = {}) => ({
  app_id: 'cli_app', sender: { sender_type: 'user', sender_id: { open_id: 'ou_user' } },
  message: { message_id: 'om_feedback', chat_id: 'oc_group', chat_type: 'group', message_type: 'text',
    content: JSON.stringify({ text: '@_user_1 登录失败' }),
    mentions: [{ key: '@_user_1', id: { open_id: 'ou_bot' } }], ...message },
})

function fixture({ identity, reply, ...options } = {}) {
  const statuses = [], sockets = [], replies = [], requests = []
  class Client {
    constructor(params) {
      assert.equal(params.appId, 'cli_app')
      assert.equal(typeof params.logger.error, 'function')
      this.im = { v1: { message: { reply: async payload => {
        replies.push(payload)
        return reply ? reply() : { code: 0, data: { message_id: 'om_reply' } }
      } } } }
    }
    async request(params) {
      requests.push(params)
      return identity ? identity() : { code: 0, bot: { open_id: 'ou_bot' } }
    }
  }
  class WSClient {
    constructor(params) { this.params = params; sockets.push(this) }
    start({ eventDispatcher }) {
      this.dispatch = data => eventDispatcher.invoke({
        schema: '2.0', header: { event_type: 'im.message.receive_v1', app_id: data.app_id },
        event: { sender: data.sender, message: data.message },
      }, { needCheck: false })
      this.params.onReady()
    }
    close(options) { this.closed = options }
  }
  const adapter = createFeishuAdapter({ appId: 'cli_app', appSecret: 'fixture', sdk: { Client, WSClient, EventDispatcher },
    onStatus: state => statuses.push(state), ...options })
  return { adapter, sockets, statuses, replies, requests }
}

test('008 SDK 原生事件分发：先确认后处理，重复消息仅回复一次，群白名单及私聊独立', async () => {
  const { adapter, sockets, replies, requests } = fixture({ allowedGroups: ['oc_group'], respondToC2C: true })
  const received = [], errors = []
  const gate = Promise.withResolvers()
  const router = createChannelRouter({ adapters: [adapter], onError: (...args) => errors.push(args),
    processMessage: async message => {
      received.push(message)
      await gate.promise
      await adapter.reply(message, '已登记')
    },
  })
  await router.start()
  assert.equal(adapter.accountId, 'cli_app')
  assert.equal(adapter.platform, 'feishu')
  assert.equal(requests[0].url, '/open-apis/bot/v3/info')
  const { dispatch } = sockets[0]
  await Promise.all([dispatch(event()), dispatch(event()), dispatch(event({ chat_id: 'oc_other' })),
    dispatch(event({ chat_type: 'p2p', message_id: 'om_dm', mentions: [] })),
    dispatch(event({ mentions: [], message_id: 'om_no_tag' })), dispatch({ ...event(), app_id: 'cli_wrong' })])
  assert.deepEqual(received, [])
  await tick()
  assert.equal(received.length, 2)
  assert.deepEqual(replies, [])
  gate.resolve()
  await tick()
  assert.deepEqual(errors, [])
  assert.deepEqual(replies.map(r => r.path.message_id).sort(), ['om_dm', 'om_feedback'])
  assert.ok(replies.every(r => r.data.msg_type === 'text' && JSON.parse(r.data.content).text === '已登记'))
  await router.stop()
})

test('008 重连和卸载：停止丢弃待处理事件，重启后拒绝旧代回复', async () => {
  const { adapter, sockets, statuses } = fixture()
  const messages = []
  const start = () => adapter.start(m => messages.push(m))
  await start()
  await start()
  assert.equal(sockets.length, 1)
  assert.equal(adapter.allows({ kind: 'c2c' }), false)
  const ws = sockets[0]
  ws.params.onReconnecting()
  ws.params.onReconnected()
  await ws.dispatch(event())
  await tick()
  await ws.dispatch(event())
  adapter.stop()
  ws.params.onError(new Error('private'))
  ws.params.onReady()
  await tick()
  assert.equal(messages.length, 1)
  assert.deepEqual(ws.closed, { force: true })
  assert.deepEqual(statuses, ['connecting', 'ready', 'reconnecting', 'ready', 'stopped'])
  await start()
  await assert.rejects(adapter.reply(messages[0], 'late'))
  adapter.stop()
})

test('008 查询机器人身份期间停用不创建连接；身份缺失与异常不泄露', async () => {
  const gate = Promise.withResolvers()
  const { adapter, sockets, statuses } = fixture({ identity: () => gate.promise })
  const started = adapter.start(() => {})
  adapter.stop()
  gate.resolve({ bot: { open_id: 'ou_bot' } })
  await started
  assert.deepEqual(sockets, [])
  assert.deepEqual(statuses, ['connecting', 'stopped'])
  for (const identity of [() => ({}), () => { throw new Error('private') }]) {
    const failed = fixture({ identity })
    await assert.rejects(failed.adapter.start(() => {}), error => !String(error).includes('private'))
    assert.deepEqual(failed.sockets, [])
    assert.deepEqual(failed.statuses, ['connecting', 'error'])
  }
})

test('008 回复限制 JSON 字节不拆 Unicode，拒绝失败响应且错误脱敏', async () => {
  const { adapter, sockets, replies } = fixture({ reply: () => ({ code: 999, msg: 'private' }) })
  let message
  await adapter.start(m => { message = m })
  await sockets[0].dispatch(event())
  await tick()
  await assert.rejects(adapter.reply(message, '🌐\n"'.repeat(10000)), error => !String(error).includes('private'))
  const content = replies[0].data.content
  assert.ok(Buffer.byteLength(content) < 30 * 1024)
  assert.ok(JSON.parse(content).text.isWellFormed())
  adapter.stop()
})
