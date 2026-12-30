import { randomUUID } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { runTestCommand } from './testCommand.js'

const nonempty = value => typeof value === 'string' && !!value.trim()
const ordinary = stat => stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= 65536

function readReceipt(path, manifest, safe) {
  if (!ordinary(lstatSync(path))) throw new Error('invalid file')
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)))
  if (data?.nonce !== manifest.nonce || data.runId !== manifest.runId || data.passed !== true ||
    !Array.isArray(data.projects) || data.projects.length !== manifest.projects.length) throw new Error('invalid receipt')
  function evidence(value) {
    if (!nonempty(value) || value.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new Error('invalid evidence')
    const text = safe(value).trim()
    if (!text || text === '***') throw new Error('missing evidence')
    return text
  }
  // Project order is immaterial. A unique complete input set and equal counts exclude duplicate rows.
  const projects = manifest.projects.map(({ projectId, analysisId, commit }) => {
    const row = data.projects.find(p => p?.projectId === projectId)
    if (row?.passed !== true || row.analysisId !== analysisId || row.commit !== commit) throw new Error('stale project')
    return { projectId, analysisId, commit, evidence: evidence(row.evidence) }
  })
  return { evidence: evidence(data.evidence), projects }
}

/** Execute only the frozen administrator command. Never interpret command output as acceptance evidence. */
export async function runJointTest({ runId, projects, command, cwd, timeoutMs, safe }) {
  const fail = evidence => ({ status: 'failed', runId, evidence })
  if (!nonempty(runId) || !nonempty(command) || typeof safe !== 'function' || !Array.isArray(projects) || projects.length < 2 ||
    !projects.every(p => nonempty(p?.projectId) && nonempty(p.analysisId) && nonempty(p.commit) && nonempty(p.worktree) && isAbsolute(p.worktree) &&
      nonempty(p.environment) && isAbsolute(p.environment)) || new Set(projects.map(p => p.projectId)).size !== projects.length ||
    !projects.some(p => p.worktree === cwd)) return fail('联调命令或项目清单无效。')
  let dir
  try {
    dir = mkdtempSync(join(tmpdir(), 'dsh-joint-'))
    const jointFiles = { manifest: join(dir, 'manifest.json'), result: join(dir, 'result.json') }
    const manifest = { runId, nonce: randomUUID(), projects: projects.map(({ projectId, analysisId, commit, worktree, environment }) =>
      ({ projectId, analysisId, commit, worktree, environment })) }
    writeFileSync(jointFiles.manifest, JSON.stringify(manifest), { flag: 'wx', mode: 0o600 })
    const run = await runTestCommand({ command, cwd, timeoutMs, jointFiles, maxOutputBytes: 0 })
    if (run.timedOut) return fail('联合测试超时。')
    if (run.status !== 'passed' || run.exitCode !== 0) return fail(`联合测试命令失败（退出码 ${run.exitCode ?? '无'}）。`)
    try {
      const receipt = readReceipt(jointFiles.result, manifest, safe)
      return { status: 'passed', runId, ...receipt, durationMs: run.durationMs }
    } catch {
      return fail('联合测试回执缺失、无效或未完整通过。请核对轮次、各项目修复提交和验收证据。')
    }
  } catch {
    return fail('无法准备联调清单或执行联合测试。')
  } finally {
    if (dir) {
      try { rmSync(dir, { recursive: true, force: true }) }
      catch { return fail('联合测试临时目录清理失败。') }
    }
  }
}
