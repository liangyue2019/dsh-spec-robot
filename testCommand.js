/**
 * 管理员配置的测试命令执行器。
 *
 * 只使用 Node 内置模块：管理员给的 shell 命令通过 `spawn(command, { shell: true })` 执行，
 * 不拼接任何 issue / 仓库 / 模型文本。输出只保留前 `maxOutputBytes` 字节并标记截断。
 *
 * `spawnImpl` 可注入，离线测试据此模拟退出码、信号、超时、输出截断与启动错误。
 */
import { spawn } from 'node:child_process'

/** 测试命令默认超时：10 分钟（不是用户配置项）。 */
export const DEFAULT_TEST_TIMEOUT_MS = 10 * 60_000
/** 输出摘要默认上限：16 KiB。 */
export const DEFAULT_TEST_OUTPUT_BYTES = 16 * 1024

/** 把可能不是 Buffer 的数据块转成 Buffer。 */
function toBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk
  if (chunk instanceof Uint8Array) return Buffer.from(chunk)
  return Buffer.from(String(chunk), 'utf8')
}

/**
 * 执行管理员配置的测试命令。
 *
 * 返回的 TestRun 不包含 `commit`（由调用方补上 fixCommit）。
 * @param {{
 *   command: string,
 *   cwd: string,
 *   timeoutMs?: number,
 *   maxOutputBytes?: number,
 *   jointFiles?: { manifest: string, result: string },
 *   spawnImpl?: Function,
 * }} options 参数。
 * @returns {Promise<object>} TestRun（configured/ran/command/status/exitCode/signal/timedOut/durationMs/outputSummary/outputTruncated）。
 */
export function runTestCommand(options = {}) {
  const command = typeof options.command === 'string' ? options.command : ''
  const cwd = options.cwd
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_TEST_TIMEOUT_MS
  const maxOutputBytes = Number.isFinite(options.maxOutputBytes) && options.maxOutputBytes >= 0
    ? Math.trunc(options.maxOutputBytes)
    : DEFAULT_TEST_OUTPUT_BYTES
  const spawnImpl = typeof options.spawnImpl === 'function' ? options.spawnImpl : spawn
  const startedAt = Date.now()

  return new Promise((resolve) => {
    let settled = false
    let timedOut = false
    let timer = null
    let child = null
    let collectedBytes = 0
    let outputTruncated = false
    const chunks = []

    const collect = (chunk) => {
      const buffer = toBuffer(chunk)
      if (buffer.length === 0) return
      const remaining = maxOutputBytes - collectedBytes
      if (remaining <= 0) {
        outputTruncated = true
        return
      }
      if (buffer.length > remaining) {
        chunks.push(buffer.subarray(0, remaining))
        collectedBytes += remaining
        outputTruncated = true
        return
      }
      chunks.push(buffer)
      collectedBytes += buffer.length
    }

    const settle = (status, exitCode, signal) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      resolve({
        configured: true,
        ran: true,
        command,
        status,
        exitCode: typeof exitCode === 'number' ? exitCode : null,
        signal: signal ?? null,
        timedOut,
        durationMs: Math.max(0, Date.now() - startedAt),
        outputSummary: Buffer.concat(chunks).toString('utf8'),
        outputTruncated,
      })
    }

    try {
      const files = options.jointFiles
      const spawnOptions = { cwd, shell: true, windowsHide: true }
      if (files) spawnOptions.env = { ...process.env, DSH_JOINT_MANIFEST: files.manifest, DSH_JOINT_RESULT: files.result }
      child = spawnImpl(command, spawnOptions)
    } catch (error) {
      settle('error', null, null)
      return
    }
    if (!child || typeof child.on !== 'function') {
      settle('error', null, null)
      return
    }

    // 合并 stdout 与 stderr 到同一摘要缓冲。
    if (child.stdout && typeof child.stdout.on === 'function') child.stdout.on('data', collect)
    if (child.stderr && typeof child.stderr.on === 'function') child.stderr.on('data', collect)

    const finishFromExit = (code, signal) => {
      if (settled) return
      if (timedOut) {
        settle('timed_out', null, signal ?? null)
        return
      }
      if (signal) {
        settle('failed', code ?? null, signal)
        return
      }
      if (code === 0) {
        settle('passed', 0, null)
        return
      }
      settle('failed', code ?? null, null)
    }

    child.on('error', () => {
      settle('error', null, null)
    })
    child.on('close', finishFromExit)
    // 真实 child 会先 exit 再 close；假 child 可能只发 exit。两路都监听，用 setImmediate 给 close 优先机会。
    child.on('exit', (code, signal) => {
      if (settled) return
      setImmediate(() => { finishFromExit(code, signal) })
    })

    timer = setTimeout(() => {
      if (settled) return
      timedOut = true
      try {
        child.kill()
      } catch {
        // 忽略 kill 失败；仍然落到 timed_out。
      }
      settle('timed_out', null, null)
    }, Math.min(timeoutMs, 2_147_483_647))
  })
}
