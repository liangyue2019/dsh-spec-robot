import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runJointTest } from '../jointTest.js'

// Exercise the actual shell adapter with an isolated fixture, never a real checkout.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'joint fixture '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const projects = ['ui', 'api'].map(id => ({ projectId: id, analysisId: `analysis-${id}`, commit: `rev-${id}`,
    worktree: join(root, id), environment: join(root, id + ' environment') }))
  const cwd = projects[0].worktree
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'run.cjs'), `
    const fs = require('node:fs')
    const { DSH_JOINT_MANIFEST: input, DSH_JOINT_RESULT: output } = process.env
    const manifest = JSON.parse(fs.readFileSync(input))
    fs.appendFileSync('calls', JSON.stringify({input, output, manifest}) + '\\n')
    console.log('hidden-output')
    console.error('hidden-error')
    const r = { ...manifest, passed: true, evidence: '联调通过 private-value', projects: manifest.projects.reverse().map(
      p => ({ ...p, passed: true, evidence: p.projectId + ' private-value' })) }
    const mode = process.argv[2]
    if (mode === 'missing') process.exit(0)
    if (mode === 'stale') r.nonce = 'old'
    if (mode === 'round') r.runId = 'other'
    if (mode === 'partial') r.projects.pop()
    if (mode === 'duplicate') r.projects[1] = r.projects[0]
    if (mode === 'commit') r.projects[0].commit = 'old'
    if (mode === 'analysis') r.projects[0].analysisId = 'old'
    if (mode === 'empty') r.projects[0].evidence = ' '
    if (mode === 'refused') r.projects[1].passed = false
    if (mode === 'large') r.evidence = 'x'.repeat(100000)
    fs.writeFileSync(output, mode === 'broken' ? '!' : JSON.stringify(r))
    if (mode === 'failed') process.exitCode = 7
  `)
  return { projects, calls: () => readFileSync(join(cwd, 'calls'), 'utf8').trim().split('\n').map(line => JSON.parse(line)),
    run: mode => runJointTest({ runId: 'round', projects, command: `"${process.execPath}" run.cjs ${mode}`,
      cwd, timeoutMs: 10000, safe: s => s.replaceAll('private-value', '***') }) }
}

test('联调一次传入两份修复清单，仅保留本轮逐项目脱敏证据，清理临时文件', async t => {
  const { projects, run, calls } = fixture(t)
  const result = await run('pass')
  assert.equal(result.status, 'passed', result.evidence)
  assert.equal(result.runId, 'round')
  assert.equal(result.evidence, '联调通过 ***')
  assert.ok(result.durationMs >= 0)
  assert.deepEqual(result.projects, projects.map(({ projectId, analysisId, commit }) => ({ projectId, analysisId, commit, evidence: `${projectId} ***` })))
  const [call, ...extra] = calls()
  assert.equal(extra.length, 0)
  assert.deepEqual(call.manifest.projects, projects)
  assert.ok(call.manifest.nonce)
  assert.equal(existsSync(call.input) || existsSync(call.output), false)
})

test('联调缺失回执、错误代次、遗漏或重复成员、错误证据、无效文件及退出失败均不得放行', async t => {
  const { run, calls } = fixture(t)
  for (const mode of ['missing', 'stale', 'round', 'partial', 'duplicate', 'commit', 'analysis', 'empty', 'refused', 'large', 'broken', 'failed']) {
    const result = await run(mode)
    assert.equal(result.status, 'failed', mode)
    assert.equal(result.runId, 'round')
    assert.ok(result.evidence)
    assert.doesNotMatch(JSON.stringify(result), /hidden-|private-value/)
  }
  const records = calls()
  assert.equal(new Set(records.map(r => r.manifest.nonce)).size, records.length)
  assert.ok(records.every(r => !existsSync(r.input) && !existsSync(r.output)))
})
