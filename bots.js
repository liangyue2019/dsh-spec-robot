import { randomUUID } from 'node:crypto'

// 一个 grant 即一个完整快照；没有记录才投影旧配置，空列表不是“没有记录”。
const recordKey = 'dsh-spec-robot/instances'
const platforms = ['qq', 'wecom', 'feishu']
const configured = bot => Boolean(bot.accountId && bot.secret)

export class RequestError extends Error {
  constructor(message, code = 400) {
    super(message)
    this.code = code
  }
}

function fromRecord(record) {
  const { version, bots } = record?.payload ?? {}
  if (record?.kind !== 'grant' || version !== 1 || !Array.isArray(bots)) throw new Error('记录版本或格式无效')
  const ids = new Set()
  for (const bot of bots) {
    if (!bot?.id || typeof bot.id !== 'string' || ids.has(bot.id) || !validFields(bot) || typeof bot.secret !== 'string') {
      throw new Error('机器人记录格式无效')
    }
    ids.add(bot.id)
  }
  return bots
}

function validFields(bot) {
  return platforms.includes(bot?.platform) && typeof bot.name === 'string' && bot.name.trim() &&
    typeof bot.accountId === 'string' && typeof bot.enabled === 'boolean' && typeof bot.respondToC2C === 'boolean' &&
    Array.isArray(bot.allowedGroups) && bot.allowedGroups.every(group => typeof group === 'string')
}

function findBot(bots, id) {
  const bot = bots.find(b => b.id === id)
  if (!bot) throw new RequestError('机器人不存在，请刷新列表。')
  return bot
}

function save(bots, input) {
  if (!validFields(input) || (input.secret !== undefined && typeof input.secret !== 'string')) {
    throw new RequestError('请检查名称、平台、账号和消息选项。')
  }
  const { platform, enabled, respondToC2C } = input
  const old = input.id === undefined ? undefined : findBot(bots, input.id)
  const name = input.name.trim()
  const accountId = input.accountId.trim()
  const sameAccount = old?.platform === platform && old.accountId === accountId
  const secret = input.secret?.trim() || (sameAccount ? old.secret : '')
  if (!sameAccount && (!accountId || !secret)) throw new RequestError('新增或更换账号时必须填写账号和密钥。')
  for (const other of bots) {
    if (other === old) continue
    if (other.name === name) throw new RequestError('机器人名称已被使用。')
    if (other.platform === platform && other.accountId === accountId) throw new RequestError('该平台账号已登记。')
  }
  const allowedGroups = [...new Set(input.allowedGroups.map(s => s.trim()).filter(Boolean))]
  const bot = { id: old?.id ?? randomUUID(), name, platform, accountId, secret, enabled, respondToC2C, allowedGroups }
  return old ? bots.map(b => b === old ? bot : b) : [...bots, bot]
}

function change(bots, body) {
  if (body.action === 'save') return save(bots, body.bot)
  const bot = findBot(bots, body.id)
  if (body.action === 'delete') return bots.filter(b => b !== bot)
  if (body.action === 'toggle' && typeof body.enabled === 'boolean') {
    return bots.map(b => b === bot ? { ...b, enabled: body.enabled } : b)
  }
  throw new RequestError('机器人操作或参数无效。')
}

export async function readBody(req) {
  if (req.headers?.['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('请提交 JSON 数据。', 415)
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk)
    if (size > 128 * 1024) throw new RequestError('请求过大。', 413)
    chunks.push(Buffer.from(chunk))
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch {
    // JSON.parse 的错误消息可能含有请求正文，不能直接返回。
  }
  throw new RequestError('请求格式无效。')
}

/** 由宿主 webServer 以 auth: 'required' 注册。仅在写入成功后协调运行中的连接。 */
export function createBotStore({ credentials, legacy, apply, status, diagnostic, onLoadError }) {
  let bots
  let managed = false
  let queue

  async function load() {
    try {
      const record = credentials ? await credentials.readRecord(recordKey) : undefined
      managed = record !== undefined
      bots = managed ? fromRecord(record) : legacy
      apply(bots)
    } catch {
      // 服务故障或快照损坏时不能退回旧账号。管理接口报告不可用。
      bots = undefined
      onLoadError?.()
    }
  }

  function start() {
    return queue ??= load()
  }

  async function update(body) {
    if (body.action === 'reconnect') {
      const bot = findBot(bots, body.id)
      if (!bot.enabled || !configured(bot)) throw new RequestError('请先配置并启用机器人。')
      apply(bots, bot.id)
      return
    }
    if (!credentials?.modifyRecord) throw new RequestError('凭据服务不可写，无法保存机器人。', 503)
    const record = await credentials.modifyRecord(recordKey, async current => {
      if (managed && current === undefined) throw new RequestError('凭据记录已移除，请重新加载插件。', 409)
      const next = change(current === undefined ? legacy : fromRecord(current), body)
      return { kind: 'grant', payload: { version: 1, bots: next } }
    })
    bots = fromRecord(record)
    managed = true
    apply(bots)
  }

  async function handler(req, res) {
    const send = (code, value) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(value))
    }
    try {
      if (req.method !== 'POST' && req.method !== 'GET') throw new RequestError('不支持此请求方法。', 405)
      await start()
      if (!bots) throw new RequestError('机器人凭据读取失败，请检查凭据服务和记录后重载插件。', 503)
      if (req.method === 'POST') {
        const body = await readBody(req)
        // 串行范围含 apply，避免并发请求在凭据锁释放后逆序切换连接。
        const operation = queue.then(() => update(body))
        queue = operation.catch(() => {}) // 错误由下方 await 反馈给对应请求，后续操作仍可继续。
        await operation
      }
      const rows = bots.map(bot => ({
        id: bot.id, name: bot.name, platform: bot.platform, accountId: bot.accountId,
        enabled: bot.enabled, respondToC2C: bot.respondToC2C, allowedGroups: bot.allowedGroups,
        configured: configured(bot), status: status(bot.id), diagnostic: diagnostic?.(bot.id),
      }))
      send(200, { bots: rows, managed })
    } catch (error) {
      if (error instanceof RequestError) send(error.code, { error: error.message })
      else send(503, { error: '机器人操作失败，请检查凭据服务和连接状态。' })
    }
  }

  return { start, handler, available: () => bots !== undefined }
}
