const reasons = new Map(Object.entries({
  not_mentioned: '未提及本机器人', empty: '没有文字或图片', wrong_app: '应用身份不匹配',
  unsupported: '不支持的消息类型', sender: '非用户或自身消息', unauthenticated: '尚未认证',
  invalid_id: '缺少或无效标识', invalid_content: '消息内容格式异常', invalid_event: '事件结构异常',
  group: '不在群白名单', c2c: '私聊已关闭', duplicate: '重复消息',
}))
const stages = new Map(Object.entries({
  connectionError: '连接异常', start: '启动失败', allows: '策略检查失败', session: '创建会话失败',
  triage: '分类或登记失败', run: '聊天处理失败', reply: '回复失败', media: '图片保存失败',
  classify: '分类失败，回退关键词',
}))
const types = new Set(['text', 'image', 'mixed', 'post', 'group', 'c2c', 'voice', 'file', 'video', 'audio'])

// 固定大小、独立于旧 QQ 调试缓存。绝不复制消息对象或 SDK 异常到快照。
export function createDiagnostics(platforms = ['qq', 'wecom', 'feishu']) {
  const startedAt = Date.now()
  const rows = new Map(platforms.map(platform => [platform, {
    platform, startedAt, received: 0, lastReceivedAt: 0, lastType: '', parsed: 0, parseFailed: 0,
    filtered: 0, lastFilter: '', lastFilterAt: 0, processed: 0, lastVerdict: '', replied: 0,
    replyFailed: 0, lastReplyAt: 0, lastError: '', lastErrorAt: 0, lastCode: '',
  }]))
  function report(platform, stage, detail) {
    const row = rows.get(platform)
    if (!row) return
    const now = Date.now()
    switch (stage) {
      case 'received':
        row.received++
        row.lastReceivedAt = now
        row.lastType = types.has(detail) ? detail : 'other'
        return
      case 'parsed': row.parsed++; return
      case 'filtered':
        row.filtered++
        row.lastFilterAt = now
        row.lastFilter = reasons.get(detail) ?? '其他策略'
        return
      case 'processed': row.processed++; return
      case 'verdict':
        row.lastVerdict = ({ bug: '已登记缺陷', optimization: '已登记优化', other: '已登记其他',
          none: '非问题', chat: '聊天模式' })[detail] ?? '已处理'
        return
      case 'replied': row.replied++; row.lastReplyAt = now; return
      case 'parseFailed':
        row.parseFailed++
        row.lastError = `解析失败：${reasons.get(detail) ?? '未知格式'}`
        break
      default:
        if (!stages.has(stage)) return
        if (stage === 'reply') row.replyFailed++
        row.lastError = stages.get(stage)
    }
    row.lastErrorAt = now
    row.lastCode = typeof detail === 'number' && Number.isInteger(detail) && detail !== 0 && Math.abs(detail) < 1e9 ? String(detail) : ''
  }
  return { report, snapshot: statuses => [...rows.values()].map(row => ({ ...row, status: statuses[row.platform] })) }
}

export function renderDiagnostics(rows) {
  const time = ms => ms ? new Date(ms).toISOString() : '无'
  return rows.map(r => `${r.botName || r.platform}（${r.platform}） ${r.status} 自 ${time(r.startedAt)}：收件 ${r.received}（${r.lastType || '无'} ${time(r.lastReceivedAt)}），解析成功 ${r.parsed} 失败 ${r.parseFailed}，过滤 ${r.filtered}（${r.lastFilter || '无'} ${time(r.lastFilterAt)}），处理 ${r.processed}（${r.lastVerdict || '无'}），回复成功 ${r.replied}（${time(r.lastReplyAt)}）失败 ${r.replyFailed}，最近异常 ${r.lastError || '无'} ${r.lastCode} ${time(r.lastErrorAt)}`).join('\n') || '暂无机器人'
}
