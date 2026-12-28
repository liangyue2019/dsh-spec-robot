import assert from 'node:assert/strict'
import test from 'node:test'
import { createChannelRouter, routeIssue } from '../channels.js'

function channel(platform, accountId = 'a') {
  return {
    platform, accountId, replies: [], stops: 0,
    start(receive) { this.receive = receive },
    stop() { this.stops++ },
    allows() { return true },
    reply(message, text) { this.replies.push({ message, text }) },
  }
}

const inbound = {
  kind: 'group', target: '1', conversation: 'group:1', eventId: '42', text: '反馈', attachments: [],
  platform: 'spoof', accountId: 'spoof', routeKey: 'spoof',
}

function fixture(adapters, processMessage = (message, adapter) => adapter.reply(message, message.text)) {
  const errors = []
  const router = createChannelRouter({
    adapters, processMessage,
    onError(adapter, phase, error) { errors.push([adapter.platform, phase, error.message]) },
  })
  return { router, errors }
}

test('同号消息按平台、账号、类型和目标隔离，覆盖伪造来源并原路回复', async () => {
  const adapters = [channel('qq'), channel('other'), channel('qq', 'b')]
  const { router, errors } = fixture(adapters)
  await router.start()
  await Promise.all(adapters.flatMap(a => [a.receive(inbound), a.receive(inbound)]))
  for (const a of adapters) {
    assert.deepEqual(a.replies, [{ message: {
      ...inbound, platform: a.platform, accountId: a.accountId,
      routeKey: JSON.stringify([a.platform, a.accountId, 'group', '1']),
    }, text: '反馈' }])
  }
  const [a] = adapters
  await a.receive({ ...inbound, kind: 'c2c', conversation: 'c2c:1' })
  await a.receive({ ...inbound, target: '2', conversation: 'group:2' })
  assert.equal(new Set(a.replies.map(r => r.message.routeKey)).size, 3)
  assert.deepEqual(errors, [])
  await router.stop()
})

test('013 候选范围先于标识、唯一项目和默认项；不匹配不回落', () => {
  const projects = [{ id: 'a', key: 'A' }, { id: 'b', key: 'WEB_2' }, { id: 'c', key: 'C' }]
  const route = { projectIds: ['a', 'b', 'c'], defaultProjectId: 'c', groups: [
    { groupId: 'g', projectIds: ['a', 'b'] }, { groupId: 'one', projectIds: ['a'] },
  ] }
  const pick = (text, target = 'g', kind = 'group') => routeIssue(projects, route, {
    text, target, kind, quote: { text: '#A' }, projectId: 'wrong',
  })
  assert.equal(pick('反馈 #web_2：登录失败').projectId, 'b')
  assert.equal(pick('#A #a 重复').projectId, 'a')
  assert.equal(pick('#A #WEB_2').routingReason, 'conflict')
  assert.equal(pick('#C 登录').routingReason, 'out-of-scope')
  assert.equal(pick('#BAD 登录', 'one').routingReason, 'unknown-key')
  assert.equal(pick('登录', 'one').projectId, 'a')
  assert.equal(pick('#123 https://example.org/#A').routingReason, 'ambiguous')
  assert.equal(pick('私聊', 'g', 'c2c').projectId, 'c')
  assert.equal(pick('#WEB_2 反馈', 'g', 'c2c').projectId, 'b')
  assert.equal(pick('#A', 'other').projectId, 'a')
  assert.equal(pick('#A.bad 登录', 'other').projectId, null)
  assert.equal(routeIssue(projects, { ...route, projectIds: [], groups: [] }, inbound).projectId, null)
})

test('017 群规则限定智能候选，默认仅作回退，快照不附带仓库资料', () => {
  const projects = [{ id: 'a', name: '商城', key: 'A', description: '订单', autoFix: {} }, { id: 'b', name: '图表', description: '报表' }, { id: 'c', description: '其他' }]
  const route = { projectIds: ['b', 'a'], defaultProjectId: null, groups: [{ groupId: 'g', projectIds: ['a', 'b'] }] }
  const pick = (text, target = 'other') => routeIssue(projects, route, { kind: 'group', text, target })
  const snapshot = pick('订单异常')
  assert.deepEqual(pick('订单异常', 'g').candidates.map(p => p.id), ['a', 'b'])
  assert.equal(pick('#BAD 登录失败').candidates, undefined)
  assert.equal(pick('#A 登录失败').candidates, undefined)
  assert.equal(pick('').candidates, undefined)
  route.defaultProjectId = 'a'
  assert.deepEqual(pick('报表异常').candidates, snapshot.candidates)
  assert.equal(pick('报表异常').projectId, 'a')
  projects[0].description = '新说明'
  assert.deepEqual(snapshot.candidates, [{ id: 'b', name: '图表', key: '', description: '报表' }, { id: 'a', name: '商城', key: 'A', description: '订单' }])
})

test('项目在入队时确定，改绑不影响已收到的消息', async () => {
  const bot = channel('qq')
  let project = 'first'
  const seen = []
  const router = createChannelRouter({ adapters: [bot], resolveProject: () => project,
    processMessage(message) { seen.push(message.projectId) }, onError(_, __, error) { throw error } })
  await router.start()
  const first = bot.receive({ ...inbound, projectId: 'spoof' })
  project = 'second'
  const second = bot.receive({ ...inbound, eventId: '43' })
  await Promise.all([first, second])
  assert.deepEqual(seen, ['first', 'second'])
  await router.stop()
})

test('单会话严格串行，其他会话独立推进，失败后可继续', async () => {
  const a = channel('qq')
  const blocked = Promise.withResolvers()
  const started = Promise.withResolvers()
  const order = []
  const { router, errors } = fixture([a], async message => {
    order.push(message.text)
    if (message.text === 'first') {
      started.resolve()
      await blocked.promise
      throw new Error('failed')
    }
  })
  await router.start()
  const first = a.receive({ ...inbound, text: 'first' })
  await started.promise
  const second = a.receive({ ...inbound, text: 'second', eventId: '43' })
  await a.receive({ ...inbound, target: '2', conversation: 'group:2', text: 'other' })
  assert.deepEqual(order, ['first', 'other'])
  blocked.resolve()
  await Promise.all([first, second])
  assert.deepEqual(order, ['first', 'other', 'second'])
  assert.deepEqual(errors, [['qq', 'process', 'failed']])
  await router.stop()
})

test('策略拒绝和故障不占用消息号，不影响其他账号', async () => {
  const a = channel('qq'), b = channel('other')
  const { router, errors } = fixture([a, b])
  await router.start()
  a.allows = async () => false
  await Promise.all([a.receive(inbound), b.receive(inbound)])
  assert.equal(a.replies.length, 0)
  assert.equal(b.replies.length, 1)
  a.allows = () => { throw new Error('policy') }
  await a.receive(inbound)
  a.allows = message => message.platform === 'qq'
  await a.receive(inbound)
  assert.equal(a.replies.length, 1)
  assert.deepEqual(errors, [['qq', 'allows', 'policy']])
  await router.stop()
})

test('启动失败隔离，卸载拒收迟到消息，停止故障不阻断其他渠道', async () => {
  const a = channel('broken'), b = channel('qq')
  a.start = async function (receive) { this.receive = receive; throw new Error('init') }
  a.stop = () => { throw new Error('close') }
  const { router, errors } = fixture([a, b])
  await router.start()
  await Promise.all([a.receive(inbound), b.receive(inbound)])
  await router.stop()
  await router.stop()
  await b.receive({ ...inbound, eventId: 'late' })
  assert.equal(a.replies.length, 0)
  assert.equal(b.replies.length, 1)
  assert.equal(b.stops, 1)
  assert.deepEqual(errors, [['broken', 'start', 'init'], ['broken', 'stop', 'close']])
})

test('2048 条有号消息窗口，无号同文不去重或挤占窗口', async () => {
  const a = channel('qq')
  const { router } = fixture([a])
  await router.start()
  const send = eventId => a.receive({ ...inbound, eventId })
  for (let i = 0; i < 2048; i++) await send(String(i))
  await send('')
  await send(undefined)
  await send('0')
  assert.equal(a.replies.length, 2050)
  await send('2048')
  await send('0')
  assert.equal(a.replies.length, 2052)
  await router.stop()
})
