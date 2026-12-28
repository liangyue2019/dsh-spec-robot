const WINDOW = 2048
const nonempty = value => typeof value === 'string' && value.trim() !== ''

// 只解析正文的独立 #KEY，不解析引用、URL 锚点和 #123 问题号。
// 群规则只缩小候选范围，不能扩大绑定或替代适配器的白名单。
export function routeIssue(projects, route, message) {
  const group = message.kind === 'group' && route.groups.find(g => g.groupId === message.target)
  const candidates = group ? group.projectIds.filter(id => route.projectIds.includes(id)) : route.projectIds
  const active = new Map(projects.filter(p => !p.archived).map(p => [p.id, p]))
  const allowed = candidates.map(id => active.get(id)).filter(Boolean)
  const routingOptions = allowed.map(({ id, name }) => ({ id, name }))
  const pending = routingReason => ({ projectId: null, routingReason, routingOptions })
  if (!candidates.length) return pending('unbound')
  const tags = String(message.text ?? '').matchAll(/(?:^|[\s，。；：、（(])#([A-Za-z][^\s，。；：、！？（）(),:;!?]*)/g)
  const keys = new Set(Array.from(tags, match => match[1].toUpperCase()))
  if (keys.size > 1) return pending('conflict')
  if (keys.size) {
    const target = projects.find(p => !p.archived && keys.has(p.key))
    if (!target) return pending('unknown-key')
    return candidates.includes(target.id) ? { projectId: target.id, routingRule: 'explicit', routingOptions } : pending('out-of-scope')
  }
  if (candidates.length === 1) return { projectId: candidates[0], routingRule: 'unique', routingOptions }
  // 多候选先智能分配，项目默认值只在无可靠匹配时回退。入队时冻结允许发送的资料。
  const result = candidates.includes(route.defaultProjectId) ? { projectId: route.defaultProjectId, routingOptions } : pending('ambiguous')
  result.routingRule = 'multiple'
  if (nonempty(message.text)) {
    const snapshot = allowed.map(({ id, name, key, description }) => ({
      id, name: name ?? '', key: key ?? '', description: description?.trim() ?? '',
    }))
    if (snapshot.some(p => p.description)) result.candidates = snapshot
  }
  return result
}

// Host 传入已启用、凭据齐全的适配器。每次启动独占一组回调，停用后旧回调永久失效。
export function createChannelRouter({ adapters, processMessage, resolveProject, onError, report = () => {} }) {
  let running

  function start() {
    if (running) return running.ready
    const queues = new Map()
    const seen = new Set()
    const accounts = new Set()
    const run = { started: [] }
    running = run

    run.ready = Promise.all(adapters.map(async adapter => {
      const { platform, accountId } = adapter
      const account = JSON.stringify([platform, accountId])
      let active = true

      async function receive(input) {
        if (!active || running !== run) return
        const { kind, target, eventId } = input
        if (!['group', 'c2c'].includes(kind) || !nonempty(target)) return
        const route = [platform, accountId, kind, target]
        const routeKey = JSON.stringify(route)
        const message = { ...input, platform, accountId, routeKey }
        // 归属由本机配置决定，且不能被等待中的前一条消息或之后的改绑改变。
        if (resolveProject) {
          try {
            const decision = resolveProject(message)
            message.projectId = typeof decision === 'string' ? decision : decision.projectId
            message.routingReason = decision.routingReason
            message.routingRule = decision.routingRule
            message.routingOptions = decision.routingOptions
            message.candidates = decision.candidates
          }
          catch (error) { return onError(adapter, 'project', error) }
        }

        // 策略也在队列内执行，异步检查不会改变同一会话的处理顺序。
        const previous = queues.get(routeKey) ?? Promise.resolve()
        const current = previous.then(async () => {
          if (!active || running !== run) return
          let phase = 'allows'
          try {
            const allowed = await adapter.allows(message)
            if (!active || running !== run) return
            if (!allowed) return report(platform, 'filtered', kind)
            phase = 'process'
            if (nonempty(eventId)) {
              const key = JSON.stringify([...route, eventId])
              if (seen.has(key)) return report(platform, 'filtered', 'duplicate')
              seen.add(key)
              if (seen.size > WINDOW) seen.delete(seen.values().next().value)
            }
            await processMessage(message, adapter)
          } catch (error) {
            onError(adapter, phase, error)
          }
        })
        queues.set(routeKey, current)
        try {
          await current
        } finally {
          if (queues.get(routeKey) === current) queues.delete(routeKey)
        }
      }

      try {
        if (!nonempty(platform) || !nonempty(accountId) || accounts.has(account)) {
          throw new Error('渠道平台或账号为空或重复')
        }
        accounts.add(account)
        run.started.push(adapter)
        await adapter.start(receive)
      } catch (error) {
        active = false
        onError(adapter, 'start', error)
      }
    }))
    return run.ready
  }

  async function stop() {
    const run = running
    if (!run) return
    running = undefined
    await Promise.all(run.started.map(async adapter => {
      try {
        await adapter.stop()
      } catch (error) {
        onError(adapter, 'stop', error)
      }
    }))
  }

  return { start, stop }
}
