import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createBotStore } from '../bots.js'

const platforms = ['qq', 'wecom', 'feishu']
const legacy = platforms.map(platform => ({
  id: platform, platform, name: platform, accountId: 'first', secret: randomUUID(),
  enabled: true, respondToC2C: false, allowedGroups: [],
}))
const addition = { ...legacy[0], id: undefined, name: '客服', accountId: 'second', secret: randomUUID() }
const save = bot => ({ action: 'save', bot })

function fixture(overrides = {}) {
  const calls = []
  const credentials = {
    async readRecord(key) {
      assert.equal(key, 'dsh-spec-robot/instances')
      return this.record
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(await this.readRecord(key))
      if (next !== undefined) this.record = next
      return this.record
    },
  }
  const store = createBotStore({
    credentials, legacy, apply: (...args) => calls.push(args), status: id => id === 'qq' ? 'ready' : 'connecting',
    ...overrides,
  })
  async function request(body, code = 200, type = 'application/json; charset=utf-8') {
    const req = Readable.from([Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? {}))])
    req.method = body === undefined ? 'GET' : 'POST'
    req.headers = { 'content-type': type }
    let result
    await store.handler(req, {
      writeHead(actual, headers) {
        assert.equal(actual, code)
        assert.equal(headers['cache-control'], 'no-store')
      },
      end(text) {
        for (const b of [...legacy, addition]) assert.ok(!text.includes(b.secret))
        result = JSON.parse(text)
      },
    })
    if (code === 200) {
      for (const row of result.bots) assert.ok(!('secret' in row))
    } else assert.deepEqual(Object.keys(result), ['error'])
    return result
  }
  return { calls, credentials, request, start: store.start }
}

test('未管理时复用旧配置，首次写入迁移三端，六台可重启恢复', async () => {
  const f = fixture()
  await f.start()
  const initial = await f.request()
  assert.equal(initial.managed, false)
  assert.equal(initial.bots[0].status, 'ready')
  assert.equal(initial.bots[0].configured, true)
  assert.equal(f.credentials.record, undefined)
  await Promise.all(platforms.map(platform => f.request(save({ ...addition, platform, name: platform + '2' }))))
  assert.equal(f.credentials.record.kind, 'grant')
  const second = fixture({ credentials: f.credentials, legacy: [] })
  await second.start()
  assert.equal(second.calls[0][0].length, 6)
  assert.equal(new Set(second.calls[0][0].map(b => b.id)).size, 6)
  assert.deepEqual(await second.request(), await f.request())
  assert.equal((await second.request()).managed, true)
})

test('编辑保留同账号密钥和 ID，换账号或平台必须填写，旧空行可以保留', async () => {
  const f = fixture({ legacy: [legacy[0], { ...legacy[1], accountId: '', secret: '' }] })
  await f.start()
  const bot = { ...legacy[0], name: '改名', secret: '', allowedGroups: ['abc'], respondToC2C: true }
  const result = await f.request(save(bot))
  assert.equal(result.bots[1].configured, false)
  assert.deepEqual(f.calls.at(-1)[0][0], { ...bot, secret: legacy[0].secret })
  await f.request(save({ ...bot, accountId: 'other' }), 400)
  await f.request(save({ ...bot, platform: 'feishu' }), 400)
  await f.request(save({ ...bot, accountId: 'other', secret: addition.secret }))
  assert.equal(f.calls.at(-1)[0][0].secret, addition.secret)
})

test('重复、缺项、伪造 ID、格式错误均不写入', async () => {
  const f = fixture()
  await f.start()
  for (const patch of [{ name: ' qq ' }, { name: '' }, { secret: ' ' }, { accountId: ' first ' },
    { platform: 'other' }, { enabled: 1 }, { respondToC2C: 'false' }, { allowedGroups: [{}] }, { id: 'missing' }]) {
    await f.request(save({ ...addition, ...patch }), 400)
  }
  await f.request('{', 400)
  await f.request(save(addition), 415, 'text/plain')
  await f.request({ action: 'toggle', id: 'qq' }, 400)
  await f.request({ action: 'delete', id: 'unknown' }, 400)
  assert.equal(f.credentials.record, undefined)
  assert.equal(f.calls.length, 1)
})

test('定向重连、启停、删除，清空后不再回灌旧配置', async () => {
  const f = fixture()
  await f.start()
  await f.request({ action: 'reconnect', id: 'qq' })
  assert.equal(f.calls.at(-1)[1], 'qq')
  assert.equal(f.credentials.record, undefined)
  await f.request({ action: 'toggle', id: 'qq', enabled: false })
  assert.equal(f.calls.at(-1)[0][0].enabled, false)
  await f.request({ action: 'reconnect', id: 'qq' }, 400)
  await f.request({ action: 'toggle', id: 'qq', enabled: true })
  for (const id of platforms) await f.request({ action: 'delete', id })
  const second = fixture({ credentials: f.credentials })
  await second.start()
  assert.deepEqual(await second.request(), { bots: [], managed: true })
  assert.deepEqual(second.calls[0][0], [])
})

test('服务缺失同步兼容；写入失败不应用、不回显内部错误', async () => {
  const offline = fixture({ credentials: undefined })
  offline.start()
  assert.deepEqual(offline.calls[0][0], legacy)
  await offline.request(save(addition), 503)
  const f = fixture()
  await f.start()
  f.credentials.modifyRecord = async (_, mutate) => {
    await mutate(undefined)
    throw new Error(addition.secret)
  }
  await f.request(save(addition), 503)
  assert.equal(f.calls.length, 1)
  assert.equal((await f.request()).managed, false)
})

test('不支持的记录版本不能激活旧账号或覆盖记录', async () => {
  const f = fixture()
  f.credentials.record = { kind: 'grant', payload: { version: 999, bots: [] } }
  await f.start()
  await f.request(undefined, 503)
  await f.request(save(addition), 503)
  assert.equal(f.credentials.record.payload.version, 999)
  assert.equal(f.calls.length, 0)
})
