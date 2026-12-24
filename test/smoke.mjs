/**
 * 离线冒烟测试：不联网、不安装，直接调用 apply() 验证插件装配。
 * 运行：node test/smoke.mjs
 */

const results = []
const checks = []
function check(name, fn) { checks.push([name, fn]) }
function assert(condition, message) {
  if (!condition) throw new Error(message)
}
// 新增测试用 node:assert/strict 的 equal/deepEqual/match/ok 等断言方法，同时保留旧有的 assert(cond, msg)。
{
  const strictAssert = (await import('node:assert/strict')).default
  Object.assign(assert, strictAssert)
}

/** Windows 上刚结束的 git 进程可能短暂占用 worktree 目录；清理失败不覆盖测试结论。 */
function removeTempDir(path) {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  } catch {
    // 临时目录清理失败仅留下垃圾，不让它掩盖测试断言结果。
  }
}

/** 读文本时把 Windows 的 CRLF 归一成 LF，避免 git autocrlf 影响断言。 */
function readTextNormalized(path) {
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
}

/** 构造一个最小可用的假 ctx。 */
function makeContext() {
  const ctx = {
    registered: [],
    logs: [],
    disposers: [],
    logger: {
      info: (message) => ctx.logs.push(['info', message]),
      warn: (message) => ctx.logs.push(['warn', message]),
      error: (message) => ctx.logs.push(['error', message]),
    },
    tools: {
      register(definition) {
        ctx.registered.push(definition)
        return () => {}
      },
    },
    agents: {
      get: () => undefined,
      create: async () => { throw new Error('测试环境不创建真实 Agent') },
    },
    effect(fn) {
      ctx.disposers.push(fn())
      return () => {}
    },
    disposeAll() {
      for (const dispose of ctx.disposers) {
        if (typeof dispose === 'function') dispose()
      }
    },
  }
  return ctx
}

const originalFetch = globalThis.fetch
globalThis.fetch = async () => { throw new Error('offline test') }
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, renameSync } = await import('node:fs')
const { tmpdir } = await import('node:os')
const { join } = await import('node:path')
const { execFileSync } = await import('node:child_process')
// 隔离：默认指向一个不存在的 .env，避免测试读到开发者工作区里的真实凭据。
const MISSING_DOTENV = join(tmpdir(), 'qqbot-no-env', '.env')
process.env.QQBOT_DOTENV = MISSING_DOTENV

const { apply, __setPipelineTestTimeoutsForTests } = await import('../index.js')

check('运行数据统一放在 DSH_HOME/pm-bot 下', async () => {
  const { DATA_DIR_NAME, resolveDataPaths } = await import('../index.js')
  const dshHome = join(tmpdir(), 'qqbot-dsh-home')
  const userHome = join(tmpdir(), 'qqbot-user-home')
  const root = join(dshHome, 'pm-bot')
  const paths = resolveDataPaths({ DSH_HOME: dshHome }, userHome)
  assert(DATA_DIR_NAME === 'pm-bot', `目录名应为 pm-bot，实际 ${DATA_DIR_NAME}`)
  assert(paths.root === root, `根目录异常：${paths.root}`)
  assert(paths.issues === join(root, 'issues.json'), `问题库路径异常：${paths.issues}`)
  assert(paths.media === join(root, 'media'), `媒体路径异常：${paths.media}`)
  assert(paths.autofix === join(root, 'autofix'), `自动修复路径异常：${paths.autofix}`)
  const fallback = resolveDataPaths({}, userHome)
  assert(fallback.root === join(userHome, '.dsh', 'pm-bot'), `DSH_HOME 缺省时回退异常：${fallback.root}`)
})

check('未配置凭证时只告警、不注册工具', () => {
  const ctx = makeContext()
  apply(ctx, {})
  assert(ctx.registered.length === 0, `不应注册工具，实际 ${ctx.registered.length} 个`)
  assert(ctx.logs.some(([level]) => level === 'warn'), '应有一条告警')
  ctx.disposeAll()
})

check('配置凭证后注册两个工具', () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  const names = ctx.registered.map((tool) => tool.name)
  assert(names.includes('qq_send'), `缺少 qq_send，实际：${names.join(',')}`)
  assert(names.includes('qq_bot_status'), `缺少 qq_bot_status，实际：${names.join(',')}`)
  assert(names.includes('qq_issues'), `缺少 qq_issues，实际：${names.join(',')}`)
  ctx.disposeAll()
})

check('qq_issues 空面板时返回计数 0', async () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret', issueStorePath: join(tmpdir(), `qqbot-issues-${Date.now()}`, 'issues.json') })
  const tool = ctx.registered.find((entry) => entry.name === 'qq_issues')
  const value = await tool.execute({ action: 'list' }, {})
  assert(value.ok === true, 'ok 应为 true')
  assert(value.count === 0, `空面板 count 应为 0，实际 ${value.count}`)
  assert(typeof value.summary === 'string' && value.summary.length > 0, '应给出说明')
  ctx.disposeAll()
})

check('工具定义符合注册表的必需形状', () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  const tool = ctx.registered.find((entry) => entry.name === 'qq_send')
  assert(tool, 'qq_send 未注册')
  assert(typeof tool.description === 'string' && tool.description.length > 0, 'description 不能为空')
  assert(tool.parameters.type === 'object', 'parameters 必须是对象根')
  assert(tool.parameters.properties?.text?.type === 'string', 'text 参数缺少类型')
  assert(Array.isArray(tool.parameters.required) && tool.parameters.required.includes('text'), 'text 必须必填')
  assert(tool.output?.schema?.type === 'object', 'output.schema 必须是对象根')
  assert(tool.output.schema.additionalProperties === false, 'output.schema 必须显式封闭')
  assert(typeof tool.output.render === 'function', 'output.render 缺失')
  assert(typeof tool.execute === 'function', 'execute 缺失')
  ctx.disposeAll()
})

check('qq_bot_status 返回已绑定会话数', async () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  const tool = ctx.registered.find((entry) => entry.name === 'qq_bot_status')
  const value = await tool.execute({}, {})
  assert(value.configured === true, 'configured 应为 true')
  assert(value.sessions === 0, '初始会话数应为 0')
  assert(value.maxSessions > 0, 'maxSessions 应大于 0')
  assert(value.appIdSource === 'config', `appId 应来自 config，实际 ${value.appIdSource}`)
  assert(value.appIdHint === 'test…', `appIdHint 应脱敏，实际 ${value.appIdHint}`)
  ctx.disposeAll()
})

check('环境变量可提供凭据（config 为空时回退）', async () => {
  process.env.QQBOT_APP_ID = 'env-app-id'
  process.env.QQBOT_CLIENT_SECRET = 'env-secret'
  try {
    const ctx = makeContext()
    apply(ctx, {})
    const tool = ctx.registered.find((entry) => entry.name === 'qq_bot_status')
    assert(tool, 'env 提供凭据时应注册工具')
    const value = await tool.execute({}, {})
    assert(value.configured === true, 'configured 应为 true')
    assert(value.appIdSource === 'env', `appId 来源应为 env，实际 ${value.appIdSource}`)
    assert(value.secretSource === 'env', `secret 来源应为 env，实际 ${value.secretSource}`)
    ctx.disposeAll()
  } finally {
    delete process.env.QQBOT_APP_ID
    delete process.env.QQBOT_CLIENT_SECRET
  }
})

check('.env 文件可提供凭据（config 与 env 都为空时）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qqbot-'))
  const file = join(dir, '.env')
  writeFileSync(file, '# test\nQQBOT_APP_ID=dotenv-app-id\nexport QQBOT_CLIENT_SECRET="dotenv-secret"\n', 'utf8')
  process.env.QQBOT_DOTENV = file
  try {
    const ctx = makeContext()
    apply(ctx, {})
    const tool = ctx.registered.find((entry) => entry.name === 'qq_bot_status')
    assert(tool, '.env 提供凭据时应注册工具')
    const value = await tool.execute({}, {})
    assert(value.configured === true, 'configured 应为 true')
    assert(value.appIdSource === 'dotenv', `appId 来源应为 dotenv，实际 ${value.appIdSource}`)
    assert(value.secretSource === 'dotenv', `secret 来源应为 dotenv，实际 ${value.secretSource}`)
    assert(value.dotenvFound === true, 'dotenvFound 应为 true')
    ctx.disposeAll()
  } finally {
    process.env.QQBOT_DOTENV = MISSING_DOTENV
    rmSync(dir, { recursive: true, force: true })
  }
})

check('.env 缺失时给出未找到状态', async () => {
  try {
    const ctx = makeContext()
    apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
    const tool = ctx.registered.find((entry) => entry.name === 'qq_bot_status')
    const value = await tool.execute({}, {})
    assert(value.dotenvFound === false, 'dotenvFound 应为 false')
    assert(value.appIdSource === 'config', 'appId 仍应来自 config')
    ctx.disposeAll()
  } finally {
    process.env.QQBOT_DOTENV = MISSING_DOTENV
  }
})

check('解析真实的群消息事件（引用图片 + 无顶层 attachments）', async () => {
  const { parseInbound } = await import('../index.js')
  // 2026-12-05 01:53 真实抓取的事件结构，字段名不要“美化”。
  const payload = {
    author: { bot: false, id: 'FE966980C4B14C8985CD851F52B33E81', member_openid: 'FE966980C4B14C8985CD851F52B33E81', member_nickname: '旋律', member_role: 'owner', union_openid: '', username: '旋律' },
    content: '  你看一下截图，问题很大',
    group_id: 'A3BD4FEB64BAC67F234A64EBCFEB6120',
    group_openid: 'A3BD4FEB64BAC67F234A64EBCFEB6120',
    id: 'ROBOT1.0_F8R1h6DMrivDftOBCHq2AXviz3wC0UC7MBpj99H5T0lPgebgFnnMUnc59EaRoua1Gkbibsea34ip1PjMIlL.I7r5cPFThS6xM7amdAAn-ifPlNcCu0N7N5SmoOzGYJpn',
    message_scene: {
      ext: [
        'ref_msg_idx=REFIDX_zH3/ZedB8SdqdQsNZrZXTpaORGiU9QESbK7KarJiwzPUMldqWZVic9OcceswA+PcEbDlRzxjAdMCnv5yv1qBz01swXIx8ayWOmQC/J0uZxK7oE/uw06578nkIvX+Yxe9',
        'msg_idx=REFIDX_zYg7IFMHAwMJhaXy1Tfa85aORGiU9QESbK7KarJiwzPUMldqWZVic9OcceswA+PcEbDlRzxjAdMCnv5yv1qBz01swXIx8ayWOmQC/J0uZxK7oE/uw06578nkIvX+Yxe9',
        'auth_token=dQi5i-s3e3K3ir6GpfOsjY3N83hwkSNeOD4GM4j7sQTu1GJV9Cmdp6NiiiYuMNRiDpnNuhP_FvWSQ8EheXw17xN4tD8HwjasuC_wdBON4O-2xz3dO4NVC-Lbbg',
      ],
      source: 'default',
    },
    message_type: 103,
    msg_elements: [{
      attachments: [{
        content: '',
        content_type: 'image/jpeg',
        filename: '4862FDD17C0A74DB10A6802F87D1B4F4.jpg',
        height: 1920,
        size: 137124,
        url: 'https://multimedia.nt.qq.com.cn/download?appid=1407&fileid=abc&rkey=def&spec=0',
        width: 863,
      }],
      content: '',
      message_type: 103,
      msg_idx: 'REFIDX_zH3/ZedB8SdqdQsNZrZXTpaORGiU9QESbK7KarJiwzPUMldqWZVic9OcceswA+PcEbDlRzxjAdMCnv5yv1qBz01swXIx8ayWOmQC/J0uZxK7oE/uw06578nkIvX+Yxe9',
    }],
    parallel_message: { msg_nodes: [{ content: '[图片]', message_type: 7 }] },
    timestamp: '2026-12-05T01:53:49+08:00',
  }

  const message = parseInbound('GROUP_AT_MESSAGE_CREATE', payload)
  assert(message, '应解析出消息')
  assert(message.text === '你看一下截图，问题很大', `正文异常：${message.text}`)
  assert(message.conversation === 'group:A3BD4FEB64BAC67F234A64EBCFEB6120', `会话键异常：${message.conversation}`)
  assert(message.attachments.length === 1, `应提取 1 个附件，实际 ${message.attachments.length}`)
  assert(message.attachments[0].contentType === 'image/jpeg', '附件类型应为 image/jpeg')
  assert(message.attachments[0].width === 863, `宽度异常：${message.attachments[0].width}`)
  assert(message.quote, '应识别出引用')
  assert(message.quote.text === '[图片]', `引用正文异常：${message.quote.text}`)
  assert(message.quote.id.startsWith('REFIDX_'), `引用 id 异常：${message.quote.id}`)
})

check('BUG 判定纠正规则', async () => {
  const { refineVerdict } = await import('../index.js')
  const optimization = { isIssue: true, kind: 'optimization', title: 't', severity: 'low' }

  const strong = refineVerdict(optimization, '图片上传失败', true)
  assert(strong.kind === 'bug', `强信号应判 BUG，实际 ${strong.kind}`)
  assert(strong.severity === 'medium', `低优先级应抬到中，实际 ${strong.severity}`)

  const weakWithImage = refineVerdict(optimization, '你看一下截图，问题很大', true)
  assert(weakWithImage.kind === 'bug', `弱信号+截图应判 BUG，实际 ${weakWithImage.kind}`)

  const weakNoVisual = refineVerdict(optimization, '有个问题想问', false)
  assert(weakNoVisual.kind === 'optimization', `弱信号无截图应保持优化建议，实际 ${weakNoVisual.kind}`)

  const pureSuggestion = refineVerdict(optimization, '字体太小，建议放大', true)
  assert(pureSuggestion.kind === 'optimization', `纯建议应保持优化建议，实际 ${pureSuggestion.kind}`)

  const alreadyBugHigh = { isIssue: true, kind: 'bug', title: 't', severity: 'high' }
  const kept = refineVerdict(alreadyBugHigh, '失败', true)
  assert(kept.severity === 'high', '已判 BUG 的高优先级不应被降级')

  const notIssue = refineVerdict({ isIssue: false }, '报错', true)
  assert(notIssue.isIssue === false, '非问题不应被改写')
})

check('显式配置优先于环境变量', async () => {
  process.env.QQBOT_APP_ID = 'env-app-id'
  process.env.QQBOT_CLIENT_SECRET = 'env-secret'
  try {
    const ctx = makeContext()
    apply(ctx, { appId: 'config-app', clientSecret: 'config-secret' })
    const tool = ctx.registered.find((entry) => entry.name === 'qq_bot_status')
    const value = await tool.execute({}, {})
    assert(value.appIdSource === 'config', `应优先 config，实际 ${value.appIdSource}`)
    assert(value.appIdHint === 'conf…', `appIdHint 异常：${value.appIdHint}`)
    ctx.disposeAll()
  } finally {
    delete process.env.QQBOT_APP_ID
    delete process.env.QQBOT_CLIENT_SECRET
  }
})

check('qq_send 拒绝空文本', async () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  const tool = ctx.registered.find((entry) => entry.name === 'qq_send')
  let threw = false
  try { await tool.execute({ text: '   ' }, {}) } catch { threw = true }
  assert(threw, '空文本应被拒绝')
  ctx.disposeAll()
})

check('qq_send 在无会话映射时返回 ok:false 而不是抛错', async () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  const tool = ctx.registered.find((entry) => entry.name === 'qq_send')
  const value = await tool.execute({ text: 'hello' }, { agent: { id: 'unknown-session' } })
  assert(value.ok === false, '应返回 ok:false')
  assert(typeof value.note === 'string' && value.note.length > 0, '应给出原因')
  ctx.disposeAll()
})

check('enableTools=false 时不注册工具', () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret', enableTools: false })
  assert(ctx.registered.length === 0, `不应注册工具，实际 ${ctx.registered.length} 个`)
  ctx.disposeAll()
})

check('卸载时清理不抛错', () => {
  const ctx = makeContext()
  apply(ctx, { appId: 'test-app', clientSecret: 'test-secret' })
  ctx.disposeAll()
})

// ── 修复流水线离线集成 harness（假 sessionController + 临时本地 git 仓库） ──
// 不访问真实 QQ / LLM / GitHub / 公网：会话控制器、whenIdle、route handler 都是测试替身。

function gitSync(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim()
}

function writeIssueStore(path, issues) {
  writeFileSync(path, JSON.stringify({
    nextId: Math.max(0, ...issues.map((issue) => issue.id)) + 1,
    issues,
  }, null, 2), 'utf8')
}

function readIssueStore(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** 建一个最小本地仓库 + bare 远端（完全离线；clone/fetch/worktree/push 都走本地路径或 insteadOf）。 */
function createRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'qqbot-git-'))
  const work = join(root, 'work')
  mkdirSync(join(work, 'src'), { recursive: true })
  gitSync(['init'], work)
  gitSync(['symbolic-ref', 'HEAD', 'refs/heads/main'], work)
  writeFileSync(join(work, 'README.md'), '# test repo\n', 'utf8')
  writeFileSync(join(work, 'src', 'app.js'), 'export const value = 1\n', 'utf8')
  gitSync(['add', '-A'], work)
  gitSync(['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'initial'], work)
  const bare = join(root, 'remote.git')
  gitSync(['clone', '--bare', work, bare], root)
  return { root, work, bare }
}

function remoteHasBranch(bare, branch) {
  try {
    execFileSync('git', ['--git-dir', bare, 'show-ref', '--verify', '--quiet', `refs/heads/${branch}`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** 假的 sessionController：create 计数、resolveAgent 返回带 id 的假 agent、whenIdle 由测试控制。 */
function createFakeSessionController() {
  let sequence = 0
  const sessions = []
  const prompts = []
  const controller = {
    sessions,
    prompts,
    async create(options = {}) {
      sequence += 1
      const sessionId = `session-${sequence}`
      let resolveIdle
      let rejectIdle
      const idle = new Promise((resolve, reject) => {
        resolveIdle = resolve
        rejectIdle = reject
      })
      // 测试可能先 reject 再让 watch 挂上 handler；先标记已处理避免 Node 的 unhandledRejection 退出。
      idle.catch(() => {})
      const agent = {
        id: `agent-${sequence}`,
        session: { deriveMessages: () => [] },
        whenIdle: () => idle,
      }
      sessions.push({ sessionId, cwd: options.cwd, agent, resolveIdle, rejectIdle, idle })
      return { sessionId }
    },
    async resolveAgent(sessionId) {
      const found = sessions.find((entry) => entry.sessionId === sessionId)
      return { agent: found?.agent }
    },
    async prompt(request) {
      prompts.push({ sessionId: request?.sessionId, text: request?.content?.[0]?.text ?? '' })
    },
  }
  return controller
}

/** 假的 webServer：按 path 记录路由，供测试调用 handler（不监听端口）。 */
function createFakeWebServer() {
  const routes = new Map()
  return {
    routes,
    register(route) {
      routes.set(route.path, route)
      return () => {}
    },
  }
}

/** 只测工具语义（不需要 git / sessionController）的轻量上下文。 */
function createToolHarness(issues, extraConfig = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'qqbot-tool-'))
  const issueStorePath = join(dir, 'issues.json')
  writeIssueStore(issueStorePath, issues)
  const ctx = makeContext()
  apply(ctx, {
    appId: 'test-app',
    clientSecret: 'test-secret',
    issueStorePath,
    ...extraConfig,
  })
  const tools = Object.fromEntries(ctx.registered.map((tool) => [tool.name, tool]))
  return {
    ctx,
    tools,
    dir,
    issueStorePath,
    readBoard: () => readIssueStore(issueStorePath),
    readIssue: (id = 1) => readIssueStore(issueStorePath).issues.find((issue) => issue.id === id),
    writeBoard: (nextIssues) => writeIssueStore(issueStorePath, nextIssues),
    cleanup() {
      ctx.disposeAll()
      removeTempDir(dir)
    },
  }
}

async function waitFor(check, label = 'condition', timeoutMs = 12000) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`等待超时（${label}）${lastError ? `：${lastError.message}` : ''}`)
}

/** 完整流水线 harness：临时仓库 + DSH_HOME + issues.json + 假 controller + 假 web routes。 */
function createPipelineHarness(options = {}) {
  const repo = createRepoFixture()
  const issueStorePath = join(repo.root, 'issues.json')
  const dshHome = join(repo.root, 'dsh-home')
  const previous = {
    DSH_HOME: process.env.DSH_HOME,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GH_TOKEN: process.env.GH_TOKEN,
    GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  }
  let repoUrl = repo.bare
  if (options.githubRepo === true) {
    // 离线模拟 github.com 仓库：git 的 insteadOf 把 https://github.com/o/r.git 重定向到本地 bare 仓库。
    repoUrl = 'https://github.com/o/r.git'
    const gitConfigPath = join(repo.root, 'gitconfig')
    writeFileSync(gitConfigPath, `[url "${repo.bare.replace(/\\/g, '/')}"]\n\tinsteadOf = ${repoUrl}\n`, 'utf8')
    process.env.GIT_CONFIG_GLOBAL = gitConfigPath
  }
  process.env.DSH_HOME = dshHome
  if (options.githubToken) process.env.GITHUB_TOKEN = options.githubToken
  const issues = options.issues ?? [{
    id: 1,
    kind: 'bug',
    severity: 'high',
    status: 'open',
    title: '修复 value',
    summary: '初始摘要',
    createdAt: 1,
  }]
  writeIssueStore(issueStorePath, issues)

  const controller = createFakeSessionController()
  const webServer = createFakeWebServer()
  let controllerAvailable = true
  const ctx = {
    registered: [],
    logs: [],
    disposers: [],
    logger: {
      info: (message) => ctx.logs.push(['info', message]),
      warn: (message) => ctx.logs.push(['warn', message]),
      error: (message) => ctx.logs.push(['error', message]),
    },
    tools: {
      register(definition) {
        ctx.registered.push(definition)
        return () => {}
      },
    },
    agents: {
      get: () => undefined,
      create: async () => { throw new Error('测试环境不创建真实 Agent') },
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') ctx.disposers.push(dispose)
      return () => {}
    },
    get(name) {
      if (name === 'sessionController') return controllerAvailable ? controller : undefined
      return undefined
    },
    inject(_deps, callback) {
      callback({
        webServer,
        get: (name) => (name === 'webServer' ? webServer : undefined),
        effect: (fn) => ctx.effect(fn),
      })
      return () => {}
    },
    disposeAll() {
      for (const dispose of ctx.disposers.splice(0)) {
        try { dispose() } catch { /* ignore */ }
      }
    },
    __qqbotTestHooks: options.testHooks && typeof options.testHooks === 'object' ? options.testHooks : {},
  }
  apply(ctx, {
    appId: 'test-app',
    clientSecret: options.clientSecret ?? 'test-secret-value',
    issueStorePath,
    autoFix: {
      enabled: true,
      repoUrl,
      baseBranch: 'main',
      deployRef: 'latest-commit',
      prMode: options.prMode ?? 'compare-link',
      testCommand: options.testCommand ?? '',
    },
  })
  const tools = Object.fromEntries(ctx.registered.map((tool) => [tool.name, tool]))

  return {
    repo,
    ctx,
    tools,
    controller,
    webServer,
    issueStorePath,
    readBoard: () => readIssueStore(issueStorePath),
    readIssue: (id = 1) => readIssueStore(issueStorePath).issues.find((issue) => issue.id === id),
    writeBoard: (nextIssues) => writeIssueStore(issueStorePath, nextIssues),
    writeIssue: (issue) => {
      const board = readIssueStore(issueStorePath)
      const index = board.issues.findIndex((item) => item.id === issue.id)
      if (index >= 0) board.issues[index] = issue
      else board.issues.push(issue)
      writeIssueStore(issueStorePath, board.issues)
    },
    idle(sessionId) {
      const session = controller.sessions.find((entry) => entry.sessionId === sessionId)
      session?.resolveIdle()
    },
    rejectIdle(sessionId, error) {
      const session = controller.sessions.find((entry) => entry.sessionId === sessionId)
      session?.rejectIdle(error)
    },
    setControllerAvailable(value) {
      controllerAvailable = value === true
    },
    async callRoute(path, body) {
      const route = webServer.routes.get(path)
      if (!route || typeof route.handler !== 'function') throw new Error(`没有找到 POST 路由 ${path}`)
      const req = {
        method: 'POST',
        async *[Symbol.asyncIterator]() {
          yield Buffer.from(JSON.stringify(body ?? {}))
        },
      }
      let statusCode = 0
      let text = ''
      const res = {
        writeHead(status) { statusCode = status },
        end(chunk) { text += chunk ? String(chunk) : '' },
      }
      await route.handler(req, res)
      let payload
      try { payload = JSON.parse(text) } catch { payload = text }
      return { status: statusCode, body: payload }
    },
    cleanup() {
      ctx.disposeAll()
      for (const key of ['DSH_HOME', 'GITHUB_TOKEN', 'GH_TOKEN', 'GIT_CONFIG_GLOBAL']) {
        if (previous[key] === undefined) delete process.env[key]
        else process.env[key] = previous[key]
      }
      removeTempDir(repo.root)
    },
  }
}

function defaultSpec() {
  return {
    desiredBehavior: '修复 src/app.js 中的 value，使其为 2。',
    acceptanceCriteria: [{ id: 'AC-1', text: 'value 应为 2', verifyBy: 'automated' }],
    nonGoals: ['不改变其它文件'],
    assumptions: ['可以直接修改 src/app.js'],
    openQuestions: ['是否需要保持旧 API 兼容？'],
  }
}

function defaultPlan() {
  return {
    rootCause: 'src/app.js 里的 value 初始为 1。',
    codeEvidence: [{ file: 'src/app.js', line: 1, note: '初始值写死为 1' }],
    changeScope: ['src/**'],
    verificationPlan: [{ acId: 'AC-1', how: '检查 value 并运行管理员测试命令' }],
    risks: ['风险很低'],
  }
}

/** 走完分析：analyze → 用绑定的分析 agent 提交合法 spec+plan → analyzed。 */
async function runAnalysis(h, options = {}) {
  const spec = options.spec ?? defaultSpec()
  const plan = options.plan ?? defaultPlan()
  const started = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
  assert(started.ok === true, `analyze 应启动：${started.summary}`)
  const analyzing = await waitFor(async () => {
    const issue = h.readIssue()
    return issue?.pipeline?.status === 'analyzing' ? issue : null
  }, 'analyzing')
  assert(analyzing.pipeline.analysisId, 'analysisId 应已写入')
  assert(analyzing.pipeline.analysisAgentId, 'analysisAgentId 应已绑定')
  const report = await h.tools.qq_issue_pipeline.execute({
    id: 1,
    action: 'report',
    summary: '分析摘要：value 初始为 1',
    files: ['src/app.js:1'],
    steps: ['运行管理员测试命令'],
    spec,
    plan,
  }, { agent: { id: analyzing.pipeline.analysisAgentId } })
  assert(report.ok === true, `report 应成功：${report.summary}`)
  const analyzed = await waitFor(async () => {
    const issue = h.readIssue()
    return issue?.pipeline?.status === 'analyzed' ? issue : null
  }, 'analyzed')
  assert(analyzed.pipeline.spec?.analysisId, 'spec.analysisId 应写入')
  assert(analyzed.pipeline.plan?.analysisId, 'plan.analysisId 应写入')
  assert(analyzed.pipeline.spec.acceptanceCriteria.length >= 1, '至少 1 条 AC')
  return { issue: analyzed, spec, plan }
}

/**
 * 走完修复并等到独立验证会话已创建（尚未提交 verify_report / 尚未空闲）。
 * 返回 fixing/verifying 的关键状态与验证会话。
 */
async function driveToVerifying(h, options = {}) {
  const spec = options.spec ?? defaultSpec()
  const plan = options.plan ?? defaultPlan()
  await runAnalysis(h, { spec, plan })
  const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
  assert(fixStarted.ok === true, `fix 应启动：${fixStarted.summary}`)
  const fixing = await waitFor(async () => {
    const issue = h.readIssue()
    return issue?.pipeline?.status === 'fixing' && issue.pipeline.fixAgentId ? issue : null
  }, 'fixing')
  assert(h.controller.sessions.length === 2, `此时应有分析+修复两个会话，实际 ${h.controller.sessions.length}`)
  const fixSession = h.controller.sessions[1]
  const fixPrompt = h.controller.prompts.find((entry) => entry.sessionId === fixSession.sessionId)?.text ?? ''
  for (const text of [spec.acceptanceCriteria[0].text, plan.changeScope[0], plan.verificationPlan[0].how, 'fix_report']) {
    assert(fixPrompt.includes(text), `修复 brief 应包含：${text}`)
  }
  // 修复会话实际改代码。
  const mutated = options.mutate ?? ((worktree) => {
    writeFileSync(join(worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
  })
  mutated(fixing.pipeline.worktree)
  const implementations = options.implementations ?? [{ acId: 'AC-1', implementation: '把 src/app.js 的 value 改为 2', evidence: 'src/app.js:1' }]
  const report = await h.tools.qq_issue_pipeline.execute({
    id: 1,
    action: 'fix_report',
    fixReport: { implementations },
  }, { agent: { id: fixing.pipeline.fixAgentId } })
  assert(report.ok === true, `fix_report 应成功：${report.summary}`)
  if (typeof options.fixSummaryText === 'string') {
    fixSession.agent.session.deriveMessages = () => [{
      role: 'assistant',
      content: [{ type: 'text', text: options.fixSummaryText }],
    }]
  }
  if (typeof options.beforeFixIdle === 'function') await options.beforeFixIdle({ h, fixing, fixSession })
  h.idle(fixSession.sessionId)
  const verifying = await waitFor(async () => {
    const issue = h.readIssue()
    return issue?.pipeline?.status === 'verifying' && issue.pipeline.verifyAgentId && h.controller.sessions.length >= 3
      ? issue
      : null
  }, 'verifying + 验证会话创建', 15000)
  await waitFor(() => {
    const session = h.controller.sessions[h.controller.sessions.length - 1]
    return h.controller.prompts.some((entry) => entry.sessionId === session?.sessionId) ? true : null
  }, '验证 prompt 已投递')
  assert(verifying.pipeline.fixReport, '成功收尾应写 fixReport')
  assert(verifying.pipeline.fixCommit, '成功收尾应写 fixCommit')
  assert(verifying.pipeline.verification === undefined, 'startFix 后旧 verification 应已清空')
  const verifySession = h.controller.sessions[h.controller.sessions.length - 1]
  const verifyPrompt = h.controller.prompts.find((entry) => entry.sessionId === verifySession.sessionId)?.text ?? ''
  return { verifying, spec, plan, fixSession, verifySession, verifyPrompt, fixStarted }
}

/** 提交绑定验证 agent 的合法逐条报告，并让验证会话空闲。 */
async function submitVerificationReport(h, issue, criteria = null) {
  const list = criteria ?? [{ id: 'AC-1', status: 'pass', evidence: 'src/app.js 中 value 已改为 2；测试命令见插件记录' }]
  const result = await h.tools.qq_issue_pipeline.execute({
    id: 1,
    action: 'verify_report',
    verification: { criteria: list },
  }, { agent: { id: issue.pipeline.verifyAgentId } })
  return result
}

// ── 工具契约：schema / report / fail / fix_report / verify_report ──

check('qq_issue_pipeline schema 含 report/fail/fix_report/verify_report 与对象根', () => {
  const harness = createToolHarness([])
  try {
    const tool = harness.tools.qq_issue_pipeline
    assert(tool, 'qq_issue_pipeline 未注册')
    assert.deepEqual(tool.parameters.properties.action.enum, ['report', 'fail', 'fix_report', 'verify_report'])
    for (const key of ['spec', 'plan', 'fixReport', 'verification']) {
      assert.equal(tool.parameters.properties[key].type, 'object', `${key} 应是 object 根`)
    }
    assert.equal(tool.parameters.properties.spec.properties.acceptanceCriteria.items.properties.verifyBy.enum.join(','), 'automated,manual')
    assert.equal(tool.parameters.properties.verification.properties.criteria.items.properties.status.enum.join(','), 'pass,fail,unverified')
    assert.equal(tool.parameters.required.includes('spec'), false, 'spec 不应是顶层 required（由 action 决定）')
  } finally {
    harness.cleanup()
  }
})

check('qq_issue_pipeline report：缺 spec/plan、非法内容、调用者不匹配都拒绝且不改状态', async () => {
  const valid = (await import('../pipelineModel.js')).validateSpec
  const harness = createToolHarness([
    {
      id: 1, kind: 'bug', status: 'open', title: 't', createdAt: 1,
      pipeline: { status: 'analyzing', analysisId: 'analysis-x', analysisAgentId: 'agent-analysis', summary: '原有摘要' },
    },
    {
      id: 2, kind: 'bug', status: 'open', title: 't2', createdAt: 1,
      pipeline: { status: 'analyzing', analysisId: 'analysis-y' },
    },
  ])
  try {
    const tool = harness.tools.qq_issue_pipeline
    const exec = { agent: { id: 'agent-analysis' } }
    assert.equal(typeof valid, 'function')

    const missing = await tool.execute({ id: 1, action: 'report', summary: '只有自由文本，没有结构化规格' }, exec)
    assert.equal(missing.ok, false)
    assert.match(missing.summary, /规格|计划/)
    let record = harness.readIssue(1)
    assert.equal(record.pipeline.status, 'analyzing')
    assert.equal(record.pipeline.summary, '原有摘要')
    assert.equal(record.pipeline.spec, undefined)

    const wrongAgent = await tool.execute({ id: 1, action: 'report', spec: defaultSpec(), plan: defaultPlan() }, { agent: { id: 'agent-other' } })
    assert.equal(wrongAgent.ok, false)
    assert.match(wrongAgent.summary, /无权/)
    assert.equal(harness.readIssue(1).pipeline.status, 'analyzing')

    const noAgentId = await tool.execute({ id: 1, action: 'report', spec: defaultSpec(), plan: defaultPlan() }, {})
    assert.equal(noAgentId.ok, false, '缺少调用者 agent id 必须 fail closed')

    const unbound = await tool.execute({ id: 2, action: 'report', spec: defaultSpec(), plan: defaultPlan() }, { agent: { id: 'agent-y' } })
    assert.equal(unbound.ok, false, 'analysisAgentId 缺失时不得回退兼容')

    const invalidSpec = await tool.execute({ id: 1, action: 'report', spec: { ...defaultSpec(), acceptanceCriteria: [] }, plan: defaultPlan() }, exec)
    assert.equal(invalidSpec.ok, false)
    assert.match(invalidSpec.summary, /规格不合法/)
    assert.equal(harness.readIssue(1).pipeline.status, 'analyzing')

    const invalidPlan = await tool.execute({ id: 1, action: 'report', spec: defaultSpec(), plan: { ...defaultPlan(), verificationPlan: [] } }, exec)
    assert.equal(invalidPlan.ok, false)
    assert.match(invalidPlan.summary, /计划不合法/)
    assert.equal(harness.readIssue(1).pipeline.status, 'analyzing')

    const wrongState = await tool.execute({ id: 1, action: 'report', spec: defaultSpec(), plan: defaultPlan() }, exec)
    assert.equal(wrongState.ok, true, '合法 report 应成功')

    const unknownAction = await tool.execute({ id: 1, action: 'nope' }, exec)
    assert.equal(unknownAction.ok, false)
    assert.match(unknownAction.summary, /action/)
  } finally {
    harness.cleanup()
  }
})

check('qq_issue_pipeline report 合法写回 spec/plan/summary/files/steps 且 open→doing；fail 写 failed', async () => {
  const harness = createToolHarness([
    {
      id: 1, kind: 'bug', status: 'open', title: 't', createdAt: 1,
      pipeline: { status: 'analyzing', analysisId: 'analysis-1', analysisAgentId: 'agent-a', ref: 'v1', baseSha: 'sha-1' },
    },
    {
      id: 2, kind: 'bug', status: 'open', title: 't2', createdAt: 1,
      pipeline: { status: 'analyzing', analysisId: 'analysis-2', analysisAgentId: 'agent-b', ref: 'v1', baseSha: 'sha-2' },
    },
  ], { autoFix: { enabled: true, repoUrl: 'git@example.com:o/r.git' } })
  try {
    const tool = harness.tools.qq_issue_pipeline
    const report = await tool.execute({
      id: 1,
      action: 'report',
      summary: ' 根因在 src/app.js ',
      files: ['src/app.js:1'],
      steps: ['运行测试'],
      spec: defaultSpec(),
      plan: defaultPlan(),
    }, { agent: { id: 'agent-a' } })
    assert.equal(report.ok, true, report.summary)
    const after = harness.readIssue(1)
    assert.equal(after.pipeline.status, 'analyzed')
    assert.equal(after.status, 'doing')
    assert.equal(after.pipeline.spec.analysisId, 'analysis-1')
    assert.equal(after.pipeline.spec.repo, 'git@example.com:o/r.git')
    assert.equal(after.pipeline.spec.baseRef, 'v1')
    assert.equal(after.pipeline.spec.baseSha, 'sha-1')
    assert.equal(typeof after.pipeline.spec.createdAt, 'number')
    assert.equal(after.pipeline.spec.schemaVersion, 1)
    assert.equal(after.pipeline.plan.analysisId, 'analysis-1')
    assert.equal(after.pipeline.plan.rootCause, defaultPlan().rootCause)
    assert.equal(after.pipeline.summary, '根因在 src/app.js')
    assert.deepEqual(after.pipeline.files, ['src/app.js:1'])
    assert.deepEqual(after.pipeline.steps, ['运行测试'])
    assert.equal(after.pipeline.error, undefined)

    // 迟到/重复 report 被状态门拒绝。
    const again = await tool.execute({ id: 1, action: 'report', spec: defaultSpec(), plan: defaultPlan() }, { agent: { id: 'agent-a' } })
    assert.equal(again.ok, false)
    assert.equal(harness.readIssue(1).pipeline.status, 'analyzed')

    const failed = await tool.execute({ id: 2, action: 'fail', note: '  代码里找不到相关实现  ' }, { agent: { id: 'agent-b' } })
    assert.equal(failed.ok, true, failed.summary)
    const afterFail = harness.readIssue(2)
    assert.equal(afterFail.pipeline.status, 'failed')
    assert.match(afterFail.pipeline.error, /找不到相关实现/)
    assert.equal(afterFail.status, 'open', 'fail 不改 issue 状态')

    const noAuthFail = await tool.execute({ id: 2, action: 'fail', note: 'x' }, { agent: { id: 'agent-b' } })
    assert.equal(noAuthFail.ok, false, '失败后迟到 fail 被拒')
  } finally {
    harness.cleanup()
  }
})

check('qq_issue_pipeline fix_report：只写 draft，绑定 fixAgentId，非法报告不改草稿', async () => {
  const harness = createToolHarness([{
    id: 1, kind: 'bug', status: 'doing', title: 't', createdAt: 1,
    pipeline: {
      status: 'fixing',
      analysisId: 'analysis-1',
      fixStartedAt: 123,
      fixAgentId: 'agent-fix',
      spec: { ...defaultSpec(), analysisId: 'analysis-1', schemaVersion: 1, repo: 'r', baseRef: 'v1', baseSha: 'sha', createdAt: 1, acceptanceCriteria: defaultSpec().acceptanceCriteria },
    },
  }])
  try {
    const tool = harness.tools.qq_issue_pipeline
    const valid = { implementations: [{ acId: 'AC-1', implementation: '把 value 改为 2', evidence: 'src/app.js:1' }] }
    const wrong = await tool.execute({ id: 1, action: 'fix_report', fixReport: valid }, { agent: { id: 'agent-other' } })
    assert.equal(wrong.ok, false)
    assert.match(wrong.summary, /无权/)
    assert.equal(harness.readIssue(1).pipeline.fixReportDraft, undefined)

    const missing = await tool.execute({ id: 1, action: 'fix_report', fixReport: { implementations: [] } }, { agent: { id: 'agent-fix' } })
    assert.equal(missing.ok, false)
    assert.match(missing.summary, /修复报告不合法/)
    assert.equal(harness.readIssue(1).pipeline.fixReportDraft, undefined)

    const okResult = await tool.execute({ id: 1, action: 'fix_report', fixReport: valid }, { agent: { id: 'agent-fix' } })
    assert.equal(okResult.ok, true, okResult.summary)
    const after = harness.readIssue(1)
    assert.equal(after.pipeline.status, 'fixing', 'fix_report 不改 status')
    assert.deepEqual(after.pipeline.fixReportDraft.implementations, valid.implementations)
    assert.equal(typeof after.pipeline.fixReportDraft.recordedAt, 'number')
    assert.equal(after.pipeline.fixReport, undefined)
    assert.equal(after.pipeline.fixCommit, undefined)
    assert.equal(after.pipeline.verification, undefined)

    // 同一 fixing 期间可覆盖草稿，但换成缺 AC 的非法内容时拒绝且不改。
    const silent = await tool.execute({ id: 1, action: 'fix_report', fixReport: { implementations: [{ acId: 'AC-1', implementation: 'x'.repeat(4001) }] } }, { agent: { id: 'agent-fix' } })
    assert.equal(silent.ok, false)
    assert.deepEqual(harness.readIssue(1).pipeline.fixReportDraft.implementations, valid.implementations)
  } finally {
    harness.cleanup()
  }
})

check('qq_issue_pipeline verify_report：严格绑定 verifyAgentId 且只写 draft（不写 verdict/status）', async () => {
  const spec = {
    ...defaultSpec(),
    schemaVersion: 1,
    analysisId: 'analysis-1',
    repo: 'r',
    baseRef: 'v1',
    baseSha: 'sha',
    createdAt: 1,
  }
  const makePipeline = (overrides = {}) => ({
    status: 'verifying',
    analysisId: 'analysis-1',
    fixCommit: 'commit-1',
    fixBranch: 'fix/issue-1',
    verifyAgentId: 'agent-verify',
    verifyStartedAt: 10,
    spec,
    ...overrides,
  })
  // 先以非 verifying 状态启动（避免 apply 的启动恢复把种子记录恢复成 verify_failed），再写入 verifying 记录。
  const harness = createToolHarness([
    { id: 1, kind: 'bug', status: 'doing', title: 't', createdAt: 1, pipeline: { status: 'analyzed' } },
    { id: 2, kind: 'bug', status: 'doing', title: 't2', createdAt: 1, pipeline: { status: 'analyzed' } },
  ])
  const seeded = harness.readBoard()
  seeded.issues[0].pipeline = makePipeline()
  seeded.issues[1].pipeline = makePipeline({ verifyAgentId: undefined })
  writeIssueStore(harness.issueStorePath, seeded.issues)
  try {
    const tool = harness.tools.qq_issue_pipeline
    const validCriteria = [{ id: 'AC-1', status: 'pass', evidence: 'src/app.js 已改为 2' }]
    const before = JSON.stringify(harness.readIssue(1).pipeline)

    for (const exec of [{}, { agent: {} }, { agent: { id: 'agent-analysis' } }, { agent: { id: 'agent-fix' } }]) {
      const denied = await tool.execute({ id: 1, action: 'verify_report', verification: { criteria: validCriteria } }, exec)
      assert.equal(denied.ok, false, '非验证 agent 必须被拒')
      assert.equal(denied.summary, '当前会话无权写入验证结论')
      assert.equal(JSON.stringify(harness.readIssue(1).pipeline), before, '被拒时记录不得变化')
    }

    const missingBinding = await tool.execute({ id: 2, action: 'verify_report', verification: { criteria: validCriteria } }, { agent: { id: 'agent-verify' } })
    assert.equal(missingBinding.ok, false, 'verifyAgentId 缺失也必须拒绝（fail closed）')
    assert.equal(missingBinding.summary, '当前会话无权写入验证结论')

    const boundExec = { agent: { id: 'agent-verify' } }
    const invalidCases = [
      { criteria: [] },
      { criteria: [{ id: 'AC-1', status: 'pass', evidence: '' }] },
      { criteria: [{ id: 'AC-9', status: 'pass', evidence: 'x' }] },
      { criteria: [{ id: 'AC-1', status: 'passed', evidence: 'x' }] },
    ]
    for (const verification of invalidCases) {
      const result = await tool.execute({ id: 1, action: 'verify_report', verification }, boundExec)
      assert.equal(result.ok, false, `非法验证报告应被拒：${JSON.stringify(verification)}`)
      assert.equal(harness.readIssue(1).pipeline.verificationDraft, undefined)
    }

    const okResult = await tool.execute({
      id: 1,
      action: 'verify_report',
      verification: { criteria: validCriteria, notes: '无偏差', verdict: 'verified' },
    }, boundExec)
    assert.equal(okResult.ok, true, okResult.summary)
    const after = harness.readIssue(1)
    assert.equal(after.pipeline.status, 'verifying', 'verify_report 不改 status')
    assert.equal(after.pipeline.verification, undefined, 'verify_report 不写终态 verification')
    assert.equal(after.pipeline.verificationDraft.verdict, undefined)
    assert.deepEqual(after.pipeline.verificationDraft.criteria, validCriteria)
    assert.equal(after.pipeline.verificationDraft.notes, '无偏差')
    assert.equal(typeof after.pipeline.verificationDraft.recordedAt, 'number')

    // 迟到代次：新一轮修复/验证已换 fixCommit 并绑定新的验证 agent → 旧验证 agent 被拒。
    const board = harness.readBoard()
    board.issues[0].pipeline.fixCommit = 'commit-2'
    board.issues[0].pipeline.verifyAgentId = 'agent-verify-new'
    harness.writeBoard(board.issues)
    const stale = await tool.execute({ id: 1, action: 'verify_report', verification: { criteria: validCriteria } }, boundExec)
    assert.equal(stale.ok, false, '旧 fixCommit 代次的 verify_report 应被拒')
    assert.equal(stale.summary, '当前会话无权写入验证结论')
    // 验证结束（status 不再是 verifying）后的迟到调用同样被拒。
    board.issues[0].pipeline.status = 'verified'
    board.issues[0].pipeline.verifyAgentId = 'agent-verify'
    harness.writeBoard(board.issues)
    const late = await tool.execute({ id: 1, action: 'verify_report', verification: { criteria: validCriteria } }, boundExec)
    assert.equal(late.ok, false)
  } finally {
    harness.cleanup()
  }
})

// ── 工具上下文没有自动恢复 / 旧数据兼容的小检查 ─────────────────────

check('旧记录（analyzed 无 spec/plan、fixed 无 verification、pr_ready 有链接）启动不报错且不被迁移', () => {
  const legacyIssues = [
    { id: 1, kind: 'bug', status: 'doing', title: '旧 analyzed', createdAt: 1, pipeline: { status: 'analyzed', summary: '旧摘要', files: ['a.ts'], steps: ['s'] } },
    { id: 2, kind: 'bug', status: 'doing', title: '旧 fixed', createdAt: 1, pipeline: { status: 'fixed', fixBranch: 'fix/issue-2', fixCommit: 'abc12345', fixCommitShort: 'abc12345', fixFiles: ['a.ts'] } },
    { id: 3, kind: 'bug', status: 'review', title: '旧 pr_ready', createdAt: 1, pipeline: { status: 'pr_ready', prUrl: 'https://github.com/o/r/pull/3', prNumber: 3, fixBranch: 'fix/issue-3', fixCommit: 'def67890' } },
  ]
  const harness = createToolHarness(legacyIssues)
  try {
    const board = harness.readBoard()
    assert.equal(board.issues.length, 3)
    assert.equal(board.issues[0].pipeline.status, 'analyzed')
    assert.equal(board.issues[0].pipeline.summary, '旧摘要')
    assert.equal(board.issues[1].pipeline.status, 'fixed')
    assert.equal(board.issues[2].pipeline.prUrl, 'https://github.com/o/r/pull/3')
    assert.equal(board.issues[2].status, 'review')
  } finally {
    harness.cleanup()
  }
})

check('启动恢复：遗留 verifying → verify_failed + failed verification（不覆盖既有终态）', async () => {
  const spec = {
    schemaVersion: 1,
    analysisId: 'analysis-old',
    repo: 'git@example.com:o/r.git',
    baseRef: 'v1',
    baseSha: 'base',
    createdAt: 1,
    desiredBehavior: 'x',
    acceptanceCriteria: [{ id: 'AC-1', text: 't', verifyBy: 'automated' }],
    nonGoals: [],
    assumptions: [],
    openQuestions: [],
  }
  const terminalVerification = {
    schemaVersion: 1,
    analysisId: 'analysis-old',
    fixCommit: 'commit-old',
    sessionId: 's',
    verdict: 'verified',
    criteria: [{ id: 'AC-1', status: 'pass', evidence: 'old evidence' }],
    testRun: { configured: true, ran: true, command: 'x', status: 'passed', exitCode: 0, signal: null, timedOut: false, durationMs: 1, outputSummary: '', outputTruncated: false, commit: 'commit-old' },
    startedAt: 1,
    finishedAt: 2,
  }
  const harness = createToolHarness([
    {
      id: 1, kind: 'bug', status: 'doing', title: '中断的验证', createdAt: 1,
      pipeline: {
        status: 'verifying', analysisId: 'analysis-old', fixCommit: 'commit-old',
        verifyStartedAt: 100, verifySessionId: 'verify-session',
        spec, verification: undefined,
      },
    },
    {
      id: 2, kind: 'bug', status: 'doing', title: '已有终态', createdAt: 1,
      pipeline: {
        status: 'verifying', analysisId: 'analysis-old', fixCommit: 'commit-old',
        fixBranch: 'fix/issue-2',
        verifyStartedAt: 100, verifySessionId: 'verify-session-2',
        spec, verification: terminalVerification,
      },
    },
  ])
  try {
    const first = harness.readIssue(1).pipeline
    assert.equal(first.status, 'verify_failed')
    assert.equal(first.verification.verdict, 'failed')
    assert.match(first.verification.reason, /中断/)
    assert.deepEqual(first.verification.criteria.map((item) => item.status), ['unverified'])
    assert.equal(first.verification.testRun.status, 'not_run')
    assert.equal(first.verification.testRun.ran, false)
    assert.equal(first.verification.sessionId, 'verify-session')
    assert.equal(first.verification.startedAt, 100)
    assert.equal(first.verificationDraft, undefined)

    const second = harness.readIssue(2).pipeline
    assert.equal(second.status, 'verify_failed')
    assert.equal(second.verification.verdict, 'verified', '已存在的终态 verification 不应被覆盖')
    assert.deepEqual(second.verification.criteria, terminalVerification.criteria)
    // 恢复后的 verify_failed 即使带着旧的 verified 记录，也不得通过新的发布门。
    const stalePublish = await harness.tools.qq_autofix.execute({ action: 'publish', id: 2 }, {})
    assert.equal(stalePublish.ok, false)
    assert.match(stalePublish.summary, /状态|验证/)
  } finally {
    harness.cleanup()
  }
})

// ── 完整流水线集成（离线 git + 假会话） ─────────────────────────────

check('分析：自由文本不能变成 analyzed（不再从最后一段助手文本兜底）', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const started = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
    assert.equal(started.ok, true, started.summary)
    const analyzing = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'analyzing' ? issue : null
    }, 'analyzing')
    // 假 agent 只返回一段助手文本，不调用 qq_issue_pipeline。
    const session = h.controller.sessions[0]
    session.agent.session.deriveMessages = () => [{
      role: 'assistant',
      content: [{ type: 'text', text: '这是纯文本分析结论，没有结构化 spec 和 plan。' }],
    }]
    h.idle(session.sessionId)
    const failed = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'failed' ? issue : null
    }, 'failed')
    assert.match(failed.pipeline.error, /未返回有效|规格|计划/)
    assert.equal(failed.status, 'open', '分析失败不得把 issue 改为 doing')
    assert.equal(failed.pipeline.spec, undefined)
    assert.match(failed.pipeline.summary, /纯文本/)
    assert.ok(failed.pipeline.analysisId, '分析代次仍应保留用于诊断')
    // 没有自动启动修复。
    assert.equal(h.controller.sessions.length, 1)
    // 旧 analyzed 无 spec/plan 不能修复。
    const board = h.readBoard()
    board.issues[0].pipeline = { status: 'analyzed', worktree: '/tmp/x', analysisId: 'legacy-a', summary: '旧摘要' }
    board.issues[0].status = 'doing'
    h.writeBoard(board.issues)
    const fixResult = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(fixResult.ok, false)
    assert.match(fixResult.summary, /缺少结构化规格与计划/)
  } finally {
    h.cleanup()
  }
})

check('完整流程（compare-link + 管理员测试命令通过）：verified 自动发布且只新增一个验证会话', async () => {
  const secretToken = 's3cr3t-github-token-xyz'
  const command = `node -e "console.log(process.env.GITHUB_TOKEN); require('fs').writeFileSync('test-artifact.txt','x')"`
  const h = createPipelineHarness({ testCommand: command, githubRepo: true, githubToken: secretToken })
  try {
    const { verifying, spec, plan, verifySession, verifyPrompt } = await driveToVerifying(h)

    assert.equal(h.controller.sessions.length, 3, '分析 + 修复 + 一个验证会话，不多不少')
    assert.notEqual(verifySession.sessionId, h.controller.sessions[1].sessionId, '验证会话必须独立于修复会话')

    for (const text of [spec.acceptanceCriteria[0].text, plan.rootCause, 'src/app.js', '管理员测试命令', '不得修改', '不可信数据', 'verify_report', '人工检查']) {
      assert(verifyPrompt.includes(text), `验证 brief 应包含：${text}`)
    }
    // brief 不应包含明文 secret（testRun.outputSummary 的脱敏在记录里；brief 里输出摘要应已擦除）。
    assert.equal(verifyPrompt.includes(secretToken), false, '验证 brief 不应包含已知 secret 明文')
    assert(verifyPrompt.includes('***'), '验证 brief 的输出摘要应显示擦除后的 ***')

    // 同一 fixCommit 重复触发验证：返回进行中，不新建验证会话。
    const duplicateVerify = await h.ctx.__qqbotTestHooks.runVerification(1, {
      analysisId: verifying.pipeline.analysisId,
      fixCommit: verifying.pipeline.fixCommit,
    })
    assert.equal(duplicateVerify.ok, false)
    assert.match(duplicateVerify.message, /进行中/)
    assert.equal(h.controller.sessions.length, 3, '重复触发验证不得新建会话')

    // 验证进行中：修复/重新分析/发布全部被拒，不新建会话。
    const fixAgain = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(fixAgain.ok, false, 'verifying 中不得再次修复')
    const analyzeAgain = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
    assert.equal(analyzeAgain.ok, false, 'verifying 中不得重新分析')
    const publishNow = await h.tools.qq_autofix.execute({ action: 'publish', id: 1 }, {})
    assert.equal(publishNow.ok, false, '验证尚未完成不得发布')
    assert.equal(h.controller.sessions.length, 3)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false, '验证完成前不得推送')

    const verifyResult = await submitVerificationReport(h, verifying)
    assert.equal(verifyResult.ok, true, verifyResult.summary)
    h.idle(verifySession.sessionId)

    const done = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'pr_ready' ? issue : null
    }, 'verified → 自动发布 pr_ready', 15000)
    const pipeline = done.pipeline
    assert.equal(pipeline.verification.verdict, 'verified')
    assert.deepEqual(pipeline.verification.criteria.map((item) => item.status), ['pass'])
    assert.equal(pipeline.verification.testRun.configured, true)
    assert.equal(pipeline.verification.testRun.ran, true)
    assert.equal(pipeline.verification.testRun.command, command)
    assert.equal(pipeline.verification.testRun.status, 'passed')
    assert.equal(pipeline.verification.testRun.exitCode, 0)
    assert.equal(pipeline.verification.testRun.commit, pipeline.fixCommit)
    assert.equal(pipeline.verification.analysisId, pipeline.analysisId)
    assert.equal(pipeline.verification.sessionId, verifySession.sessionId)
    assert.equal(pipeline.verification.workspaceUnchanged, true)
    assert.equal(pipeline.verification.testRun.outputSummary.includes(secretToken), false, 'outputSummary 应擦除已知 secret')
    assert.match(pipeline.verification.testRun.outputSummary, /\*\*\*/)
    assert.equal(pipeline.fixReport.deviations.length, 0)
    assert.ok(pipeline.fixReport.files.includes('src/app.js'))
    assert.equal(done.status, 'review', '发布成功后 issue → review')
    assert.ok(pipeline.publishedAt)
    assert.match(pipeline.prUrl, /\/compare\/main\.\.\.fix\/issue-1/)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), true)
    // 测试命令新增的未跟踪产物被清理；worktree 干净且停在 fixCommit。
    assert.equal(readTextNormalized(join(pipeline.worktree, 'src', 'app.js')), 'export const value = 2\n')
    let statusOut = ''
    try { statusOut = gitSync(['status', '--porcelain'], pipeline.worktree) } catch { statusOut = 'err' }
    assert.equal(statusOut, '', '验证后 worktree 应干净（测试产物已删除）')
    assert.equal(gitSync(['rev-parse', 'HEAD'], pipeline.worktree), pipeline.fixCommit)
    assert.equal(h.readIssue().pipeline.verificationDraft, undefined)
    // 已发布后不允许重新分析。
    const reanalyze = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
    assert.equal(reanalyze.ok, false)
    assert.match(reanalyze.summary, /已发布/)
    // 已有 compare 链接的发布幂等（/qq-bot/publish 仍返回原链接）。
    const routeResult = await h.callRoute('/qq-bot/publish', { id: 1 })
    assert.equal(routeResult.status, 200)
    assert.equal(routeResult.body.ok, true)
    assert.equal(routeResult.body.prUrl, pipeline.prUrl)
    assert.equal(h.controller.sessions.length, 3, '整个流程最终仍只有 3 个会话')
  } finally {
    h.cleanup()
  }
})

check('部分验证：不自动发布，qq_autofix 不能代确认，/qq-bot/publish confirm:true 才写批准并发布', async () => {
  const h = createPipelineHarness({ testCommand: '', githubRepo: true })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const verifyResult = await submitVerificationReport(h, verifying)
    assert.equal(verifyResult.ok, true, verifyResult.summary)
    h.idle(verifySession.sessionId)
    const partial = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_partial' ? issue : null
    }, 'verify_partial')
    const pipeline = partial.pipeline
    assert.equal(pipeline.verification.verdict, 'partial')
    assert.equal(pipeline.verification.testRun.configured, false)
    assert.equal(pipeline.verification.testRun.status, 'not_configured')
    assert.equal(pipeline.verification.testRun.note, '未运行测试命令')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false, '部分验证不得自动发布')
    assert.equal(partial.status, 'doing', '未发布不进入 review')
    assert.equal(pipeline.prUrl, undefined)
    assert.equal(h.controller.sessions.length, 3)

    // 工具调用不能代替用户确认。
    const toolPublish = await h.tools.qq_autofix.execute({ action: 'publish', id: 1 }, {})
    assert.equal(toolPublish.ok, false)
    assert.match(toolPublish.summary, /部分验证|显式确认/)
    assert.equal(h.readIssue().pipeline.status, 'verify_partial')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)

    const noConfirm = await h.callRoute('/qq-bot/publish', { id: 1 })
    assert.equal(noConfirm.status, 400)
    assert.equal(noConfirm.body.ok, false)
    assert.equal(noConfirm.body.needsConfirm, true)
    assert.match(noConfirm.body.message, /部分验证/)
    assert.equal(h.readIssue().pipeline.publishApproval, undefined)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)

    const confirmed = await h.callRoute('/qq-bot/publish', { id: 1, confirm: true })
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body))
    assert.equal(confirmed.body.ok, true)
    assert.match(confirmed.body.prUrl, /\/compare\/main\.\.\.fix\/issue-1/)
    const after = h.readIssue()
    assert.equal(after.pipeline.status, 'pr_ready')
    assert.equal(after.status, 'review')
    assert.ok(after.pipeline.publishApproval)
    assert.equal(after.pipeline.publishApproval.analysisId, pipeline.analysisId)
    assert.equal(after.pipeline.publishApproval.fixCommit, pipeline.fixCommit)
    assert.equal(typeof after.pipeline.publishApproval.confirmedAt, 'number')
    assert.ok(after.pipeline.publishedAt)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), true)

    // 发布成功后幂等返回既有链接。
    const again = await h.callRoute('/qq-bot/publish', { id: 1 })
    assert.equal(again.status, 200)
    assert.equal(again.body.prUrl, after.pipeline.prUrl)
    assert.equal(h.controller.sessions.length, 3)
  } finally {
    h.cleanup()
  }
})

check('测试命令失败 → verify_failed 且不发布；verify_failed 重试未产生新提交 → fix_failed 且不新建验证会话', async () => {
  const h = createPipelineHarness({ testCommand: 'node -e "process.exit(7)"' })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const verifyResult = await submitVerificationReport(h, verifying)
    assert.equal(verifyResult.ok, true, verifyResult.summary)
    h.idle(verifySession.sessionId)
    const failed = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'verify_failed')
    const pipeline = failed.pipeline
    assert.equal(pipeline.verification.verdict, 'failed')
    assert.equal(pipeline.verification.testRun.status, 'failed')
    assert.equal(pipeline.verification.testRun.exitCode, 7)
    assert.equal(pipeline.verification.testRun.commit, pipeline.fixCommit)
    assert.match(pipeline.verification.reason, /测试命令|退出码/)
    assert.equal(failed.status, 'doing', '验证失败不进入 review')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false, '验证失败不得推送')
    assert.equal(pipeline.prUrl, undefined)
    assert.equal(h.controller.sessions.length, 3)

    // 重试修复：未修改任何代码 → head 与旧 fixCommit 相同 → fix_failed '没有产生新的修复提交'。
    const oldFixCommit = pipeline.fixCommit
    const retry = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(retry.ok, true, retry.summary)
    await waitFor(() => (h.readIssue().pipeline?.status === 'fixing' && h.readIssue().pipeline.fixAgentId ? true : null), 'retry fixing')
    assert.equal(h.controller.sessions.length, 4, '重试修复新建修复会话但不是验证会话')
    const retryIssue = h.readIssue()
    assert.equal(retryIssue.pipeline.verification, undefined, 'startFix 清空旧 verification')
    assert.equal(retryIssue.pipeline.publishApproval, undefined)
    h.idle(h.controller.sessions[3].sessionId)
    const retryFailed = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'fix_failed' ? issue : null
    }, 'retry fix_failed')
    assert.match(retryFailed.pipeline.error, /新的修复提交/)
    assert.equal(retryFailed.pipeline.fixCommit, oldFixCommit)
    assert.equal(h.controller.sessions.length, 4, '没产生新提交不得进入验证（仍只有 4 个会话）')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    h.cleanup()
  }
})

check('验证报告缺失/非法 → verify_failed + 可读 reason；重试修复产生新提交后可重新验证', async () => {
  const h = createPipelineHarness({ testCommand: 'node -e "process.exit(0)"' })
  try {
    const first = await driveToVerifying(h)
    const firstSession = h.controller.sessions[2]
    // 不调用 verify_report，直接空闲 → 报告缺失。
    h.idle(firstSession.sessionId)
    const missing = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'missing report verify_failed')
    assert.match(missing.pipeline.verification.reason, /未返回验证报告/)
    assert.equal(missing.pipeline.verification.verdict, 'failed')
    assert.deepEqual(missing.pipeline.verification.criteria.map((item) => item.status), ['unverified'])
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    const oldFixCommit = missing.pipeline.fixCommit

    // 重试修复：产生新提交（value=3）并提交报告。
    const retry = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(retry.ok, true, retry.summary)
    const fixing = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'fixing' && issue.pipeline.fixAgentId ? issue : null
    }, 'retry fixing')
    assert.equal(fixing.pipeline.verification, undefined)
    writeFileSync(join(fixing.pipeline.worktree, 'src', 'app.js'), 'export const value = 3\n', 'utf8')
    const fixReport = await h.tools.qq_issue_pipeline.execute({
      id: 1,
      action: 'fix_report',
      fixReport: { implementations: [{ acId: 'AC-1', implementation: '把 value 改为 3' }] },
    }, { agent: { id: fixing.pipeline.fixAgentId } })
    assert.equal(fixReport.ok, true, fixReport.summary)
    h.idle(h.controller.sessions[3].sessionId)
    const verifyingAgain = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verifying' && issue.pipeline.verifyAgentId && h.controller.sessions.length >= 5 ? issue : null
    }, 'second verifying', 15000)
    assert.notEqual(verifyingAgain.pipeline.fixCommit, oldFixCommit, '重试必须产生新的 fixCommit')
    assert.equal(verifyingAgain.pipeline.verification, undefined)

    // 直接塞入非法的 verificationDraft（模拟报告被破坏/不可解析），空闲后应判 failed 且 reason 可读。
    const board = h.readBoard()
    board.issues[0].pipeline.verificationDraft = {
      criteria: [{ id: 'AC-1', status: 'pass', evidence: '' }],
      recordedAt: Date.now(),
    }
    h.writeBoard(board.issues)
    const secondSession = h.controller.sessions[4]
    h.idle(secondSession.sessionId)
    const invalid = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'invalid report verify_failed')
    assert.match(invalid.pipeline.verification.reason, /验证报告不合法/)
    assert.match(invalid.pipeline.verification.reason, /AC-1|evidence/)
    assert.equal(invalid.pipeline.verification.verdict, 'failed')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    h.cleanup()
  }
})

check('验证会话修改文件 → verify_failed + workspaceViolations，不提交不推送且 worktree 恢复', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const result = await submitVerificationReport(h, verifying)
    assert.equal(result.ok, true, result.summary)
    // 验证会话「改了文件」并新增了未跟踪文件。
    const worktree = verifying.pipeline.worktree
    writeFileSync(join(worktree, 'src', 'app.js'), 'export const value = 999\n', 'utf8')
    writeFileSync(join(worktree, 'verification-junk.txt'), 'junk\n', 'utf8')
    h.idle(verifySession.sessionId)
    const failed = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'workspace violation verify_failed')
    const pipeline = failed.pipeline
    assert.equal(pipeline.verification.verdict, 'failed')
    assert.match(pipeline.verification.reason, /修改了工作区/)
    assert.ok(Array.isArray(pipeline.verification.workspaceViolations))
    assert.ok(pipeline.verification.workspaceViolations.length > 0)
    assert.equal(pipeline.verification.workspaceUnchanged, false)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    assert.equal(pipeline.prUrl, undefined)
    // 状态先落库、随后才重置 worktree；等恢复完成再断言。
    await waitFor(() => (gitSync(['status', '--porcelain'], worktree) === '' ? true : null), 'worktree restored')
    // worktree 被恢复：HEAD=fixCommit、status 干净、junk 被删。
    assert.equal(gitSync(['rev-parse', 'HEAD'], worktree), pipeline.fixCommit)
    assert.equal(gitSync(['status', '--porcelain'], worktree), '')
    assert.equal(readTextNormalized(join(worktree, 'src', 'app.js')), 'export const value = 2\n')
    assert.equal(existsSyncSafe(join(worktree, 'verification-junk.txt')), false)
    // 恢复后可以再次修复。
    const fixAgain = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(fixAgain.ok, true, fixAgain.summary)
  } finally {
    h.cleanup()
  }
})

function existsSyncSafe(path) {
  try { return Boolean(readFileSync(path)) } catch { return false }
}

check('验证会话超时 → verify_failed + timedOut + 可读原因（不卡在 verifying）', async () => {
  __setPipelineTestTimeoutsForTests({ verifySessionTimeoutMs: 80 })
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { verifying } = await driveToVerifying(h)
    assert.equal(verifying.pipeline.status, 'verifying')
    const timedOut = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'timeout verify_failed', 5000)
    assert.equal(timedOut.pipeline.verification.timedOut, true)
    assert.equal(timedOut.pipeline.verification.verdict, 'failed')
    assert.match(timedOut.pipeline.verification.reason, /超时/)
    assert.equal(timedOut.pipeline.verification.workspaceUnchanged, true)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    assert.equal(h.controller.sessions.length, 3, '超时后不新建第二个验证会话')
  } finally {
    __setPipelineTestTimeoutsForTests({})
    h.cleanup()
  }
})

check('验证 whenIdle reject → verify_failed；sessionController 不可用 → verify_failed', async () => {
  // whenIdle reject
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      const { verifySession } = await driveToVerifying(h)
      h.rejectIdle(verifySession.sessionId, new Error('fake verify rejection'))
      const failed = await waitFor(() => {
        const issue = h.readIssue()
        return issue?.pipeline?.status === 'verify_failed' ? issue : null
      }, 'reject verify_failed')
      assert.match(failed.pipeline.verification.reason, /等待验证会话结束失败|fake verify rejection/)
      assert.equal(failed.pipeline.verification.verdict, 'failed')
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    } finally {
      h.cleanup()
    }
  }
  // sessionController 不可用：修复会话结束后 runVerification 拿不到 controller。
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      await runAnalysis(h)
      const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
      assert.equal(fixStarted.ok, true, fixStarted.summary)
      const fixing = await waitFor(() => {
        const issue = h.readIssue()
        return issue?.pipeline?.status === 'fixing' && issue.pipeline.fixAgentId ? issue : null
      }, 'fixing')
      writeFileSync(join(fixing.pipeline.worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
      const report = await h.tools.qq_issue_pipeline.execute({
        id: 1,
        action: 'fix_report',
        fixReport: { implementations: [{ acId: 'AC-1', implementation: 'value=2' }] },
      }, { agent: { id: fixing.pipeline.fixAgentId } })
      assert.equal(report.ok, true, report.summary)
      h.setControllerAvailable(false)
      h.idle(h.controller.sessions[1].sessionId)
      const failed = await waitFor(() => {
        const issue = h.readIssue()
        return issue?.pipeline?.status === 'verify_failed' ? issue : null
      }, 'controller unavailable verify_failed', 15000)
      assert.match(failed.pipeline.verification.reason, /sessionController/)
      assert.equal(failed.pipeline.verification.verdict, 'failed')
      assert.equal(h.controller.sessions.length, 2, '没有 controller 时不会创建验证会话')
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    } finally {
      h.cleanup()
    }
  }
})

check('重新分析（未发布 verify_partial）：新 analysisId 清空旧 spec/plan/修复/验证，重置 worktree 并删除未推送本地分支', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    const partial = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_partial' ? issue : null
    }, 'verify_partial before reanalysis')
    const oldAnalysisId = partial.pipeline.analysisId
    const oldFixCommit = partial.pipeline.fixCommit
    const worktree = partial.pipeline.worktree
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    assert.equal(gitSync(['branch', '--list', 'fix/issue-1'], worktree).includes('fix/issue-1'), true)

    const reanalyze = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
    assert.equal(reanalyze.ok, true, reanalyze.summary)
    const analyzing = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'analyzing' && issue.pipeline.analysisId !== oldAnalysisId ? issue : null
    }, 'reanalyze analyzing')
    const pipeline = analyzing.pipeline
    assert.notEqual(pipeline.analysisId, oldAnalysisId)
    assert.equal(pipeline.spec, undefined)
    assert.equal(pipeline.plan, undefined)
    assert.equal(pipeline.fixReport, undefined)
    assert.equal(pipeline.verification, undefined)
    assert.equal(pipeline.publishApproval, undefined)
    assert.equal(pipeline.verificationDraft, undefined)
    assert.equal(pipeline.fixCommit, undefined)
    assert.equal(pipeline.fixFiles, undefined)
    assert.equal(pipeline.summary, undefined)
    assert.equal(gitSync(['rev-parse', 'HEAD'], worktree), pipeline.baseSha)
    assert.equal(gitSync(['branch', '--list', 'fix/issue-1'], worktree).trim(), '', '未推送的本地修复分支应被删除')
    assert.notEqual(pipeline.baseSha, undefined)
    // 新分析待定会话在 controller：
    assert.equal(h.controller.sessions.length, 4, '重新分析新建一个分析会话，不启动修复')
    assert.ok(h.controller.sessions[3].sessionId)
    // 旧分析代次/旧 fixCommit 的 verify_report 被拒（status 已不是 verifying）。
    const stale = await h.tools.qq_issue_pipeline.execute({
      id: 1,
      action: 'verify_report',
      verification: { criteria: [{ id: 'AC-1', status: 'pass', evidence: 'stale' }] },
    }, { agent: { id: verifying.pipeline.verifyAgentId } })
    assert.equal(stale.ok, false)
    assert.equal(oldFixCommit === pipeline.fixCommit, false)
  } finally {
    h.cleanup()
  }
})

check('修复偏差：计划外文件进入 deviations，验证 brief 可见；不因偏差直接失败', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { verifying, verifyPrompt } = await driveToVerifying(h, {
      mutate: (worktree) => {
        writeFileSync(join(worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
        writeFileSync(join(worktree, 'extra-file.txt'), 'outside changeScope\n', 'utf8')
      },
    })
    const fixReport = verifying.pipeline.fixReport
    assert.deepEqual(fixReport.deviations, ['extra-file.txt'])
    assert.ok(fixReport.files.includes('extra-file.txt'))
    assert.ok(fixReport.files.includes('src/app.js'))
    assert.ok(verifyPrompt.includes('extra-file.txt'), '验证 brief 应列出偏差文件')
    assert.match(verifyPrompt, /偏差/)
    assert.equal(verifying.pipeline.status, 'verifying', '偏差只标记、不直接失败')
    // 清理：直接 dispose，验证会话不返回报告也无妨（临时目录随后清理）。
  } finally {
    h.cleanup()
  }
})

check('发布失败保留 verify_partial 并写 error；已保存的批准可被后续 qq_autofix publish 复用', async () => {
  const h = createPipelineHarness({ testCommand: '', githubRepo: true })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    await waitFor(() => (h.readIssue().pipeline?.status === 'verify_partial' ? true : null), 'verify_partial')
    const partial = h.readIssue().pipeline

    // 暂时移走 bare 远端，强制 push 失败。
    const bareBackup = `${h.repo.bare}-moved`
    renameSync(h.repo.bare, bareBackup)
    let failed
    try {
      failed = await h.callRoute('/qq-bot/publish', { id: 1, confirm: true })
    } finally {
      renameSync(bareBackup, h.repo.bare)
    }
    assert.equal(failed.status, 400, JSON.stringify(failed.body))
    assert.equal(failed.body.ok, false)
    assert.match(failed.body.message, /推送失败/)
    const afterFailure = h.readIssue()
    assert.equal(afterFailure.pipeline.status, 'verify_partial', '发布失败不得降回 fixed 或进入 pr_ready')
    assert.match(afterFailure.pipeline.error, /推送失败/)
    assert.ok(afterFailure.pipeline.publishApproval, '确认后的发布尝试应已保存批准')
    assert.equal(afterFailure.pipeline.publishApproval.analysisId, partial.analysisId)
    assert.equal(afterFailure.pipeline.publishApproval.fixCommit, partial.fixCommit)
    assert.equal(afterFailure.pipeline.prUrl, undefined)
    assert.equal(afterFailure.pipeline.publishedAt, undefined)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)

    // 已保存的匹配批准可以被 qq_autofix publish 复用（不需要再次确认）。
    const toolPublish = await h.tools.qq_autofix.execute({ action: 'publish', id: 1 }, {})
    assert.equal(toolPublish.ok, true, toolPublish.summary)
    const published = h.readIssue()
    assert.equal(published.pipeline.status, 'pr_ready')
    assert.equal(published.status, 'review')
    assert.equal(published.pipeline.publishApproval.analysisId, partial.analysisId)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), true)
  } finally {
    h.cleanup()
  }
})

// ── API 模式发布：假 fetch 验证 draft PR 正文（仍完全不联网） ────────

check('API 模式 verified 自动发布：draft:true、正文走 buildPullRequestBody、issue/spec/evidence/testRun/fixSummary 的 secret 脱敏', async () => {
  const clientSecret = 'client-secret-for-pr-xyz'
  const githubToken = 'fake-github-token'
  const command = `node -e "console.log('${clientSecret}'); process.exit(0)"`
  const h = createPipelineHarness({
    testCommand: command,
    prMode: 'api',
    githubRepo: true,
    githubToken,
    clientSecret,
    issues: [{
      id: 1,
      kind: 'bug',
      severity: 'high',
      status: 'open',
      title: `修复 value ${clientSecret}`,
      summary: `初始摘要 ${clientSecret}`,
      sourceText: `原始消息 ${clientSecret}`,
      createdAt: 1,
    }],
  })
  const fetchCalls = []
  globalThis.fetch = async (url, options = {}) => {
    fetchCalls.push({ url: String(url), options })
    if (String(url).includes('/pulls') && (!options.method || options.method === 'POST')) {
      return {
        ok: true,
        status: 201,
        async text() { return JSON.stringify({ html_url: 'https://github.com/o/r/pull/77', number: 77 }) },
        async json() { return { html_url: 'https://github.com/o/r/pull/77', number: 77 } },
      }
    }
    return { ok: false, status: 404, async text() { return '{}' }, async json() { return {} } }
  }
  try {
    const { verifying, verifySession } = await driveToVerifying(h, {
      spec: { ...defaultSpec(), desiredBehavior: `期望行为含 ${clientSecret}` },
      plan: { ...defaultPlan(), rootCause: `根因含 ${clientSecret}` },
      fixSummaryText: `修复总结含 ${clientSecret}`,
    })
    const report = await submitVerificationReport(h, verifying, [
      { id: 'AC-1', status: 'pass', evidence: `证据含 ${clientSecret}` },
    ])
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    const done = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'pr_ready' ? issue : null
    }, 'api pr_ready', 20000)
    const pipeline = done.pipeline
    assert.equal(pipeline.prNumber, 77)
    assert.equal(pipeline.prUrl, 'https://github.com/o/r/pull/77')
    assert.equal(done.status, 'review')
    const post = fetchCalls.find((call) => call.url.includes('/pulls') && (call.options.method === 'POST' || !call.options.method))
    assert.ok(post, '应调用 GitHub pulls API')
    assert.match(post.url, /api\.github\.com\/repos\/o\/r\/pulls/)
    const sent = JSON.parse(post.options.body)
    assert.equal(sent.draft, true, '必须仍是 draft PR')
    assert.equal(sent.head, 'fix/issue-1')
    assert.equal(sent.base, 'main')
    assert.match(sent.title, /^fix\(#1\):/)
    assert.equal(sent.title.includes(clientSecret), false, 'PR 标题不得含 clientSecret')
    assert.ok(sent.title.includes('***'), 'PR 标题应显示脱敏标记')
    assert.match(sent.body, /由自动修复流水线生成/)
    assert.match(sent.body, /## 规格/)
    assert.match(sent.body, /AC-1/)
    assert.match(sent.body, /总体结论：已验证/)
    assert.match(sent.body, /测试命令/)
    assert.match(sent.body, /process\.exit\(0\)/)
    assert.match(sent.body, /改动文件：.*src\/app\.js/s)
    assert.match(sent.body, /偏差文件：无/)
    assert.match(sent.body, /提交：/)
    assert.equal(sent.body.includes(clientSecret), false, '正文不得含 clientSecret（issue/spec/evidence/testRun/fixSummary 各处）')
    assert.ok(sent.body.includes('***'), '正文应有脱敏标记')
    assert.equal(sent.body.includes(githubToken), false, '正文不得含 token')
    assert.equal(JSON.stringify(done).includes(githubToken), false, '问题记录不得含 token')
    assert.equal(post.options.headers.authorization, `Bearer ${githubToken}`)
  } finally {
    globalThis.fetch = async () => { throw new Error('offline test') }
    h.cleanup()
  }
})

// ── 评审回归：fail-closed 快照 / 重新分析远端分支 / 并发守卫 / 补齐集成覆盖 ──

check('验证收尾快照失败（git index 损坏）→ verify_failed + workspaceUnchanged=false，不自动发布', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    const worktree = verifying.pipeline.worktree
    const rawIndexPath = gitSync(['rev-parse', '--git-path', 'index'], worktree)
    const indexPath = /^[A-Za-z]:[\\/]|^\//.test(rawIndexPath) ? rawIndexPath : join(worktree, rawIndexPath)
    writeFileSync(indexPath, 'this is not a valid git index\n', 'utf8')
    h.idle(verifySession.sessionId)
    const failed = await waitFor(() => {
      const issue = h.readIssue()
      return issue?.pipeline?.status === 'verify_failed' ? issue : null
    }, 'snapshot failure verify_failed', 15000)
    const pipeline = failed.pipeline
    assert.equal(pipeline.verification.verdict, 'failed')
    assert.equal(pipeline.verification.workspaceUnchanged, false, '无法证明工作区未变化时必须 workspaceUnchanged=false')
    assert.ok(Array.isArray(pipeline.verification.workspaceViolations))
    assert.ok(pipeline.verification.workspaceViolations.some((item) => /快照|工作区/.test(item)))
    assert.match(pipeline.verification.reason, /快照|工作区未变化|读取工作区/)
    assert.equal(pipeline.prUrl, undefined)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false, '快照失败不得自动发布')
    assert.equal(failed.status, 'doing', '快照失败不得进入 review')
    assert.equal(h.controller.sessions.length, 3)
  } finally {
    h.cleanup()
  }
})

check('重新分析：本地 fix 分支仍在基准提交（未推送）不得误判为已推送；推送过的远端分支才拒绝', async () => {
  // 1) 未推送、且仍在 baseSha 的本地 fix 分支 → 允许重新分析并删除本地分支。
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      const { issue } = await runAnalysis(h)
      const worktree = issue.pipeline.worktree
      const oldAnalysisId = issue.pipeline.analysisId
      gitSync(['branch', 'fix/issue-1', issue.pipeline.baseSha], worktree)
      assert.ok(gitSync(['branch', '--list', 'fix/issue-1'], worktree).includes('fix/issue-1'))
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
      const result = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
      assert.equal(result.ok, true, `未推送的本地分支在 baseSha 时不应阻止重新分析：${result.summary}`)
      const next = await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'analyzing' && current.pipeline.analysisId !== oldAnalysisId
          ? current
          : null
      }, 'reanalyze after unpushed local branch')
      assert.notEqual(next.pipeline.analysisId, oldAnalysisId)
      assert.equal(gitSync(['branch', '--list', 'fix/issue-1'], worktree).trim(), '')
      assert.equal(h.controller.sessions.length, 2)
    } finally {
      h.cleanup()
    }
  }
  // 2) 已推送的远端 fix 分支 → 拒绝重新分析，不覆盖远端分支/旧记录。
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      const { issue } = await runAnalysis(h)
      const worktree = issue.pipeline.worktree
      gitSync(['branch', 'fix/issue-1'], worktree)
      gitSync(['push', h.repo.bare, 'refs/heads/fix/issue-1:refs/heads/fix/issue-1'], worktree)
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), true)
      const result = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
      assert.equal(result.ok, false)
      assert.match(result.summary, /已推送|远端/)
      const after = h.readIssue()
      assert.equal(after.pipeline.status, 'analyzed')
      assert.equal(after.pipeline.analysisId, issue.pipeline.analysisId)
      assert.equal(h.controller.sessions.length, 1)
    } finally {
      h.cleanup()
    }
  }
})

check('并发重复 analyze：Promise.all 两个请求只允许一个启动，只新建一个分析会话', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    const { issue } = await runAnalysis(h)
    const oldAnalysisId = issue.pipeline.analysisId
    const results = await Promise.all([
      h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {}),
      h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {}),
    ])
    const succeeded = results.filter((item) => item.ok === true)
    assert.equal(succeeded.length, 1, `应恰有一个 analyze 成功：${JSON.stringify(results)}`)
    const rejected = results.find((item) => item.ok !== true)
    assert.match(rejected.summary, /处理中|正在进行|不能/)
    await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'analyzing' && current.pipeline.analysisId !== oldAnalysisId
        ? current
        : null
    }, 'concurrent analyze')
    assert.equal(h.controller.sessions.length, 2, '首次分析 + 重新分析各 1 个会话，不得重复创建')
  } finally {
    h.cleanup()
  }
})

check('修复无代码改动 → fix_failed（没有产生代码改动），不验证不发布', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    await runAnalysis(h)
    const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(fixStarted.ok, true, fixStarted.summary)
    await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'fixing' && current.pipeline.fixAgentId ? current : null
    }, 'fixing')
    assert.equal(h.controller.sessions.length, 2)
    h.idle(h.controller.sessions[1].sessionId)
    const failed = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'fix_failed' ? current : null
    }, 'no-change fix_failed')
    assert.match(failed.pipeline.error, /没有产生代码改动/)
    assert.equal(failed.pipeline.fixReport, undefined)
    assert.equal(h.controller.sessions.length, 2, '无代码改动不得创建验证会话')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    h.cleanup()
  }
})

check('修复报告缺失或草稿非法 → fix_failed，不进入验证不发布', async () => {
  // 缺失 fix_report：修复会话有代码改动但没有写回逐条实现说明。
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      await runAnalysis(h)
      const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
      assert.equal(fixStarted.ok, true, fixStarted.summary)
      const fixing = await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'fixing' && current.pipeline.fixAgentId ? current : null
      }, 'fixing for missing fix_report')
      writeFileSync(join(fixing.pipeline.worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
      h.idle(h.controller.sessions[1].sessionId)
      const failed = await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'fix_failed' ? current : null
      }, 'missing fix_report fix_failed')
      assert.match(failed.pipeline.error, /修复报告不合法/)
      assert.equal(failed.pipeline.fixReport, undefined)
      assert.equal(h.controller.sessions.length, 2, '缺报告不得创建验证会话')
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    } finally {
      h.cleanup()
    }
  }
  // 非法 fix_report 草稿（空 implementation）：直接改 issue store 模拟坏草稿后空闲收尾。
  {
    const h = createPipelineHarness({ testCommand: '' })
    try {
      await runAnalysis(h)
      const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
      assert.equal(fixStarted.ok, true, fixStarted.summary)
      const fixing = await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'fixing' && current.pipeline.fixAgentId ? current : null
      }, 'fixing for invalid fix_report')
      writeFileSync(join(fixing.pipeline.worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
      const board = h.readBoard()
      const target = board.issues.find((item) => item.id === 1)
      target.pipeline.fixReportDraft = {
        implementations: [{ acId: 'AC-1', implementation: '   ' }],
        recordedAt: Date.now(),
      }
      h.writeBoard(board.issues)
      h.idle(h.controller.sessions[1].sessionId)
      const failed = await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'fix_failed' ? current : null
      }, 'invalid fix_report fix_failed')
      assert.match(failed.pipeline.error, /修复报告不合法/)
      assert.match(failed.pipeline.error, /implementation|不能为空/)
      assert.equal(failed.pipeline.fixReport, undefined)
      assert.equal(h.controller.sessions.length, 2)
      assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    } finally {
      h.cleanup()
    }
  }
})

check('修复命中禁止文件 → fix_failed、reset 回 baseSha、不验证不发布', async () => {
  const h = createPipelineHarness({ testCommand: '' })
  try {
    await runAnalysis(h)
    const fixStarted = await h.tools.qq_autofix.execute({ action: 'fix', id: 1 }, {})
    assert.equal(fixStarted.ok, true, fixStarted.summary)
    const fixing = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'fixing' && current.pipeline.fixAgentId ? current : null
    }, 'fixing for forbidden file')
    const worktree = fixing.pipeline.worktree
    mkdirSync(join(worktree, '.github', 'workflows'), { recursive: true })
    writeFileSync(join(worktree, '.github', 'workflows', 'ci.yml'), 'name: ci\n', 'utf8')
    writeFileSync(join(worktree, 'src', 'app.js'), 'export const value = 2\n', 'utf8')
    const report = await h.tools.qq_issue_pipeline.execute({
      id: 1,
      action: 'fix_report',
      fixReport: { implementations: [{ acId: 'AC-1', implementation: 'value=2' }] },
    }, { agent: { id: fixing.pipeline.fixAgentId } })
    assert.equal(report.ok, true, report.summary)
    h.idle(h.controller.sessions[1].sessionId)
    const failed = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'fix_failed' ? current : null
    }, 'forbidden file fix_failed')
    assert.match(failed.pipeline.error, /禁止修改的文件/)
    assert.match(failed.pipeline.error, /\.github\/workflows\/ci\.yml/)
    assert.equal(failed.pipeline.fixCommit, undefined)
    assert.equal(gitSync(['rev-parse', 'HEAD'], worktree), failed.pipeline.baseSha)
    assert.equal(gitSync(['status', '--porcelain'], worktree), '')
    assert.equal(h.controller.sessions.length, 2, '禁止文件不得创建验证会话')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    h.cleanup()
  }
})

check('测试命令超时（插件实际执行）→ verify_failed + testRun.timed_out，不发布', async () => {
  __setPipelineTestTimeoutsForTests({ testCommandTimeoutMs: 250 })
  const h = createPipelineHarness({ testCommand: 'node -e "setTimeout(()=>{}, 10000)"' })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    const failed = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'verify_failed' ? current : null
    }, 'testCommand timeout verify_failed', 20000)
    const testRun = failed.pipeline.verification.testRun
    assert.equal(testRun.status, 'timed_out')
    assert.equal(testRun.timedOut, true)
    assert.equal(failed.pipeline.verification.verdict, 'failed')
    assert.match(failed.pipeline.verification.reason, /超时/)
    assert.equal(failed.pipeline.prUrl, undefined)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    __setPipelineTestTimeoutsForTests({})
    h.cleanup()
  }
})

check('测试命令被信号终止（注入 runner 模拟）→ verify_failed + signal 记录，不发布', async () => {
  const calls = []
  const signalRunner = async (options) => {
    calls.push(options)
    return {
      configured: true,
      ran: true,
      command: options.command,
      status: 'failed',
      exitCode: null,
      signal: 'SIGTERM',
      timedOut: false,
      durationMs: 5,
      outputSummary: '',
      outputTruncated: false,
    }
  }
  const h = createPipelineHarness({
    testCommand: 'fake-signal-command',
    testHooks: { runTestCommand: signalRunner },
  })
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].command, 'fake-signal-command')
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    const failed = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'verify_failed' ? current : null
    }, 'testCommand signal verify_failed')
    assert.equal(failed.pipeline.verification.testRun.status, 'failed')
    assert.equal(failed.pipeline.verification.testRun.signal, 'SIGTERM')
    assert.equal(failed.pipeline.verification.verdict, 'failed')
    assert.match(failed.pipeline.verification.reason, /信号 SIGTERM|SIGTERM/)
    assert.equal(failed.pipeline.prUrl, undefined)
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
  } finally {
    h.cleanup()
  }
})

check('API 422 复用已有 PR + .env token 脱敏 + 发布中 analyze 被拒（TOCTOU）', async () => {
  const dotenvDir = mkdtempSync(join(tmpdir(), 'qqbot-dotenv-'))
  const dotenvPath = join(dotenvDir, '.env')
  const dotenvToken = 'dotenv-github-token-xyz'
  writeFileSync(dotenvPath, `GITHUB_TOKEN=${dotenvToken}\n`, 'utf8')
  const savedEnv = {
    QQBOT_DOTENV: process.env.QQBOT_DOTENV,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GH_TOKEN: process.env.GH_TOKEN,
  }
  delete process.env.GITHUB_TOKEN
  delete process.env.GH_TOKEN
  process.env.QQBOT_DOTENV = dotenvPath

  let postCalls = 0
  let listCalls = 0
  let sentPost = null
  let releaseFetch
  let markFetchStarted
  const fetchStarted = new Promise((resolve) => { markFetchStarted = resolve })
  const fetchGate = new Promise((resolve) => { releaseFetch = resolve })
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url)
    if (target.endsWith('/pulls') && (options.method === 'POST' || !options.method)) {
      postCalls += 1
      sentPost = options.body
      markFetchStarted()
      await fetchGate
      return {
        ok: false,
        status: 422,
        async text() { return JSON.stringify({ message: 'A pull request already exists for o:fix/issue-1.' }) },
        async json() { return {} },
      }
    }
    if (target.includes('/pulls?head=')) {
      listCalls += 1
      const list = [{ html_url: 'https://github.com/o/r/pull/88', number: 88 }]
      return {
        ok: true,
        status: 200,
        async text() { return JSON.stringify(list) },
        async json() { return list },
      }
    }
    return { ok: false, status: 404, async text() { return '{}' }, async json() { return {} } }
  }
  const h = createPipelineHarness({
    testCommand: `node -e "console.log('${dotenvToken}'); process.exit(0)"`,
    prMode: 'api',
    githubRepo: true,
    issues: [{
      id: 1,
      kind: 'bug',
      severity: 'high',
      status: 'open',
      title: `修复 ${dotenvToken}`,
      summary: `摘要 ${dotenvToken}`,
      sourceText: `原文 ${dotenvToken}`,
      createdAt: 1,
    }],
  })
  try {
    const { verifying, verifySession } = await driveToVerifying(h, {
      spec: { ...defaultSpec(), desiredBehavior: `期望 ${dotenvToken}` },
      fixSummaryText: `总结 ${dotenvToken}`,
    })
    const report = await submitVerificationReport(h, verifying, [
      { id: 'AC-1', status: 'pass', evidence: `证据 ${dotenvToken}` },
    ])
    assert.equal(report.ok, true, report.summary)
    h.idle(verifySession.sessionId)
    // 等待 API 请求真正挂在 fetch 上（此时 publishing 锁被持有）。
    await fetchStarted
    const duringPublish = await h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {})
    assert.equal(duringPublish.ok, false, '发布进行中不得重新分析')
    assert.match(duringPublish.summary, /发布|正在进行|处理中/)
    assert.equal(h.controller.sessions.length, 3, '发布中 analyze 被拒，不得新建会话')
    releaseFetch()
    const done = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'pr_ready' ? current : null
    }, '422 reuse pr_ready', 20000)
    assert.equal(postCalls, 1)
    assert.equal(listCalls, 1, '422 already exists 后应查询既有 PR')
    assert.equal(done.pipeline.prNumber, 88)
    assert.equal(done.pipeline.prUrl, 'https://github.com/o/r/pull/88')
    assert.equal(done.status, 'review')
    assert.ok(sentPost, '应有创建请求')
    const sent = JSON.parse(sentPost)
    assert.equal(sent.draft, true)
    assert.equal(sent.body.includes(dotenvToken), false, '.env 的 GitHub token 不得进入 PR 正文')
    assert.ok(sent.body.includes('***'))
    assert.equal(sent.title.includes(dotenvToken), false, '.env 的 GitHub token 不得进入 PR 标题')
    // 已有 prNumber+prUrl 的 API PR：再次发布幂等返回旧链接，不重复建 PR。
    const again = await h.callRoute('/qq-bot/publish', { id: 1 })
    assert.equal(again.status, 200)
    assert.equal(again.body.prUrl, done.pipeline.prUrl)
    assert.equal(postCalls, 1)
    assert.equal(listCalls, 1)
  } finally {
    globalThis.fetch = async () => { throw new Error('offline test') }
    h.cleanup()
    process.env.QQBOT_DOTENV = savedEnv.QQBOT_DOTENV
    if (savedEnv.GITHUB_TOKEN === undefined) delete process.env.GITHUB_TOKEN
    else process.env.GITHUB_TOKEN = savedEnv.GITHUB_TOKEN
    if (savedEnv.GH_TOKEN === undefined) delete process.env.GH_TOKEN
    else process.env.GH_TOKEN = savedEnv.GH_TOKEN
    removeTempDir(dotenvDir)
  }
})

check('回归：verified 自动发布失败后先 analyze 再手动 publish → publish 被拒且 pipeline 保持未发布一致状态', async () => {
  const h = createPipelineHarness({
    testCommand: 'node -e "process.exit(0)"',
    prMode: 'api',
    githubRepo: true,
    githubToken: 'manual-race-token',
  })
  let pullCalls = 0
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/pulls') && (options.method === 'POST' || !options.method)) {
      pullCalls += 1
      return {
        ok: true,
        status: 201,
        async text() { return JSON.stringify({ html_url: 'https://github.com/o/r/pull/99', number: 99 }) },
        async json() { return { html_url: 'https://github.com/o/r/pull/99', number: 99 } },
      }
    }
    return { ok: false, status: 404, async text() { return '{}' }, async json() { return {} } }
  }
  try {
    const { verifying, verifySession } = await driveToVerifying(h)
    const report = await submitVerificationReport(h, verifying)
    assert.equal(report.ok, true, report.summary)
    const oldAnalysisId = verifying.pipeline.analysisId
    assert.equal(verifying.pipeline.fixBranch, 'fix/issue-1')
    // 移走 bare 远端，让 verified 的自动发布在 push 阶段失败 → 保持 verified + error（未发布）。
    const bareMoved = `${h.repo.bare}-moved`
    renameSync(h.repo.bare, bareMoved)
    try {
      h.idle(verifySession.sessionId)
      await waitFor(() => {
        const current = h.readIssue()
        return current?.pipeline?.status === 'verified' && /推送失败/.test(current.pipeline.error ?? '')
          ? current
          : null
      }, 'verified with failed auto publish', 20000)
    } finally {
      renameSync(bareMoved, h.repo.bare)
    }
    // 等 finishVerification 的 publishing 锁释放（错误落库后还有日志/finally 微任务）。
    await new Promise((resolve) => setTimeout(resolve, 50))
    const afterFail = h.readIssue()
    assert.equal(afterFail.pipeline.status, 'verified')
    assert.equal(afterFail.pipeline.prUrl, undefined)
    assert.equal(afterFail.pipeline.publishedAt, undefined)
    assert.equal(afterFail.status, 'doing')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false)
    assert.equal(pullCalls, 0, 'push 失败应在 API 调用前终止')

    // analyze 先进入并同步占位 issueOperations；随后手动 publish 必须被拒。
    const [analyzeResult, publishResult] = await Promise.all([
      h.tools.qq_autofix.execute({ action: 'analyze', id: 1 }, {}),
      h.tools.qq_autofix.execute({ action: 'publish', id: 1 }, {}),
    ])
    assert.equal(publishResult.ok, false, `analyze 进行中时 publish 必须被拒：${publishResult.summary}`)
    assert.match(publishResult.summary, /处理中|不能同时发布/)
    assert.equal(analyzeResult.ok, true, `analyze 应成功：${analyzeResult.summary}`)
    const analyzing = await waitFor(() => {
      const current = h.readIssue()
      return current?.pipeline?.status === 'analyzing' && current.pipeline.analysisId !== oldAnalysisId
        ? current
        : null
    }, 'analyze after failed auto publish', 15000)
    assert.equal(pullCalls, 0, '被拒的 publish 不得调用 GitHub API')
    assert.equal(remoteHasBranch(h.repo.bare, 'fix/issue-1'), false, '被拒的 publish 不得推送分支')
    assert.equal(analyzing.status, 'doing', 'issue 不得进入 review')
    assert.equal(analyzing.pipeline.analysisId !== oldAnalysisId, true)
    assert.equal(analyzing.pipeline.spec, undefined)
    assert.equal(analyzing.pipeline.plan, undefined)
    assert.equal(analyzing.pipeline.fixBranch, undefined)
    assert.equal(analyzing.pipeline.fixCommit, undefined)
    assert.equal(analyzing.pipeline.verification, undefined)
    assert.equal(analyzing.pipeline.publishApproval, undefined)
    assert.equal(analyzing.pipeline.publishedAt, undefined)
    assert.equal(analyzing.pipeline.prNumber, undefined)
    assert.equal(analyzing.pipeline.prUrl, undefined)
    assert.equal(h.controller.sessions.length, 4, '分析+修复+验证+新分析各一个会话')
  } finally {
    globalThis.fetch = async () => { throw new Error('offline test') }
    h.cleanup()
  }
})

for (const [name, fn] of checks) {
  try {
    await fn()
    results.push({ name, ok: true })
  } catch (error) {
    results.push({
      name,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack ?? '' : '',
    })
  }
}

globalThis.fetch = originalFetch

let failed = 0
for (const result of results) {
  if (result.ok) {
    console.log(`PASS  ${result.name}`)
  } else {
    failed += 1
    console.log(`FAIL  ${result.name}\n${result.stack || `      ${result.error}`}`)
  }
}
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed === 0 ? 0 : 1)
