import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { resetPlanned } from '../scripts/reset-planned.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-reset-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'issues.json')
  const projectIds = ['ui', 'api']
  const runId = 'round-1', workspaceId = 'workspace'
  const issue = { id: 13, title: '表格布局', status: 'doing', updatedAt: 1, projectId: projectIds[0],
    sourceText: '换设备后保留', routingDiagnostic: { outcome: 'matched' }, media: [{ file: 'a.png' }],
    tasks: projectIds.map(projectId => ({ projectId, assignment: `负责${projectId}`, status: 'doing', updatedAt: 1,
      pipeline: { status: 'analyzed', sessionId: `child-${projectId}`, analysisId: `a-${projectId}`,
        projectConfig: { projectId }, worktree: `dir-${projectId}`, jointRunId: runId } })),
    joint: { runId, status: 'planned', phase: 'analysis', workspaceId, workspacePaths: ['dir-ui', 'dir-api'],
      previousSessions: ['earlier'], sessions: { analysis: 'main' }, round: 1, summary: '旧方案' } }
  const board = { issues: [{ id: 12, status: 'doing' }, issue], nextId: 14, projects: [{ id: 'api' }, { id: 'ui' }] }
  const write = () => writeFileSync(file, JSON.stringify(board))
  write()
  const seen = []
  const args = { file, id: 13, runId, workspaceId, projectIds, checkIdle: async sid => { seen.push(sid); return true } }
  return { dir, file, args, seen, board, issue, write, read: () => JSON.parse(readFileSync(file, 'utf8')) }
}

test('022 仅重置指定方案，备份含完整旧轮，保留原分工和历史工作区且重复不产生新备份', async t => {
  const f = fixture(t)
  const result = await resetPlanned(f.args)
  assert.deepEqual(JSON.parse(readFileSync(result.backup, 'utf8')), f.issue)
  for (const sid of ['main', 'child-ui', 'child-api']) assert.equal(f.seen.filter(id => id === sid).length, 2)
  const { joint, updatedAt, ...rest } = f.issue
  const expected = { ...rest, status: 'open', tasks: f.issue.tasks.map(({ projectId, assignment }) => ({ projectId, assignment, status: 'open' })),
    jointHistory: { workspaceId: joint.workspaceId, workspacePaths: joint.workspacePaths, round: 1, previousSessions: ['earlier', 'main'] } }
  assert.deepEqual(f.read(), { ...f.board, issues: [f.board.issues[0], expected] })
  await assert.rejects(resetPlanned(f.args))
  assert.equal(readdirSync(f.dir).length, 2)
})

test('022 拒绝活动会话、错误目标、任务交换和进入修复的轮次', async t => {
  const f = fixture(t)
  for (const change of [{ runId: 'stale' }, { workspaceId: 'other' }, { projectIds: ['api','ui'] },
    { checkIdle: async id => id !== 'child-api' }, { checkIdle: async () => undefined }]) {
    await assert.rejects(resetPlanned({ ...f.args, ...change }))
  }
  f.issue.tasks[1].pipeline.fixCommit = 'commit'
  f.write()
  await assert.rejects(resetPlanned(f.args))
  assert.deepEqual(f.read(), f.board)
  assert.deepEqual(readdirSync(f.dir), ['issues.json'])
})

test('022 备份失败、二次活动复检或并发更新时不覆盖数据', async t => {
  for (const mode of ['backup', 'active', 'conflict']) {
    const f = fixture(t)
    if (mode === 'backup') writeFileSync(`${f.file}.before-022-13-round-1.bak`, 'unrelated')
    let checks = 0
    await assert.rejects(resetPlanned({ ...f.args, checkIdle: async () => {
      if (++checks === 4) {
        if (mode === 'active') return false
        if (mode === 'conflict') { f.board.issues[0].status = 'review'; f.write() }
      }
      return true
    } }))
    assert.deepEqual(f.read(), f.board)
  }
})
