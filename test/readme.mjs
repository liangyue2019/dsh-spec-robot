import test from 'node:test'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ReadmeError, readProjectReadme } from '../readme.js'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'spec-readme-'))
  t.after(() => {
    assert.equal(dirname(root), tmpdir())
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  })
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(root, 'config') }
  const localPath = join(root, 'git repo')
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args],
    { cwd: args[0] === 'init' ? root : localPath, env, encoding: 'utf8', timeout: 10_000 }).trim()
  git('init', '-q', '-b', 'main', localPath)
  const commit = (file, content) => {
    writeFileSync(join(localPath, file), content)
    git('add', '--', file)
    git('commit', '-qm', 'fixture')
  }
  const read = (baseBranch = '') => readProjectReadme({ localPath, baseBranch, repoUrl: 'https://invalid.invalid/app.git' }, env, root)
  return { root, env, git, commit, read, localPath }
}

test('014 从基线或 HEAD 读根 README，不改原仓库，不读未提交内容', async t => {
  const { git, commit, read, localPath } = fixture(t)
  commit('ReadMe.zh-CN.md', '中文说明')
  git('switch', '-qc', 'develop')
  commit('readme.MD', '当前分支说明')
  writeFileSync(join(localPath, 'readme.MD'), '未提交')
  assert.equal(await read('main'), '中文说明')
  assert.equal(await read(), '当前分支说明')
  assert.equal(git('status', '--porcelain'), 'M readme.MD')
  await assert.rejects(read('no-such-branch'), ReadmeError)
})

test('014 缺失、空白、二进制和符号链接 README 不可用于模型输入', async t => {
  const { git, commit, read } = fixture(t)
  commit('other.txt', 'ordinary')
  await assert.rejects(read(), /README/)
  commit('README', '   ')
  await assert.rejects(read(), ReadmeError)
  commit('README', Buffer.from([0, 12, 42]))
  await assert.rejects(read(), ReadmeError)
  const oid = git('rev-parse', 'HEAD:other.txt')
  git('update-index', '--add', '--cacheinfo', `120000,${oid},README`)
  git('commit', '-qm', 'symlink')
  await assert.rejects(read(), ReadmeError)
})

test('014 限制输出长度且不会切断代理对，超大文件拒绝', async t => {
  const { commit, read } = fixture(t)
  commit('README.rst', 'x'.repeat(11999) + '😄描述')
  assert.equal(await read(), 'x'.repeat(11999))
  commit('README.rst', 'y'.repeat(2 ** 20 + 1))
  await assert.rejects(read(), ReadmeError)
})

test('014 远程协议限制阻止 file 重写且清理临时目录，错误不含地址', async t => {
  const { env, root, commit, localPath } = fixture(t)
  commit('README.md', 'example')
  const repoUrl = 'https://example.invalid/fixture.git'
  writeFileSync(env.GIT_CONFIG_GLOBAL, `[url "${localPath.replaceAll('\\', '/')}"]\n  insteadOf = ${repoUrl}\n`)
  const before = readdirSync(root)
  await assert.rejects(readProjectReadme({ repoUrl }, env, root), error => {
    assert.ok(error instanceof ReadmeError)
    assert.ok(!error.message.includes('fixture') && !error.message.includes(localPath))
    return true
  })
  assert.deepEqual(readdirSync(root), before)
})

function locked(t) {
  const { root, env } = fixture(t)
  const remove = fs.rm
  const paths = []
  t.mock.method(fs, 'rm', async (path, options) => {
    paths.push(path)
    if (paths.length === 1) throw Object.assign(new Error('private path'), { code: 'EBUSY' })
    return remove(path, options)
  })
  syncBuiltinESMExports()
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports() })
  const warnings = t.mock.method(console, 'warn', () => {})
  const read = run => readProjectReadme({ repoUrl: 'git@example.invalid:private/app.git' }, env, root, run)
  return { read, paths, warnings }
}

test('014 清理冲突不覆盖读取结果，稍后仅重试本次目录', async t => {
  const { read, paths, warnings } = locked(t)
  const calls = []
  const run = async (_, args) => {
    calls.push(args)
    const text = args[0] === 'ls-tree' ? `100644 blob ${'a'.repeat(40)}\tREADME.md\0`
      : args[0] === 'cat-file' ? args[1] === '-s' ? '4' : 'demo' : ''
    return { stdout: Buffer.from(text) }
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  assert.equal(await read(run), 'demo')
  const fetch = calls.find(args => args[0] === 'fetch')
  assert.equal(fetch.at(-1), 'HEAD')
  assert.ok(fetch.includes('--filter=blob:none'))
  assert.equal(paths.length, 1)
  assert.match(warnings.mock.calls[0].arguments.join(' '), /EBUSY/)
  assert.doesNotMatch(warnings.mock.calls[0].arguments.join(' '), /private/)
  t.mock.timers.tick(10000)
  assert.deepEqual(paths, [paths[0], paths[0]])
  await fs.rm.mock.calls[1].result
})

test('014 清理失败不掩盖 SSH 错误，不泄露 Git 原文', async t => {
  const { read } = locked(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await assert.rejects(read(async () => { throw { stderr: Buffer.from('private: Permission denied (publickey).') } }),
    error => error instanceof ReadmeError && /SSH/.test(error.message) && !error.message.includes('private'))
})

test('014 离线远端支持过滤时能补取 README，不下载无关 blob', async t => {
  const { root, localPath, commit, git, env } = fixture(t)
  commit('README.md', 'remote example')
  commit('other', 'unused')
  git('config', 'uploadpack.allowFilter', 'true')
  git('config', 'uploadpack.allowAnySHA1InWant', 'true')
  const other = git('rev-parse', 'HEAD:other')
  const run = async (file, args, options) => {
    assert.equal(options.env.GIT_ALLOW_PROTOCOL, 'https:ssh')
    // 仅测试夹具允许 file，避免联网。
    const local = { ...options, env: { ...options.env, GIT_ALLOW_PROTOCOL: 'file' } }
    const result = await promisify(execFile)(file, args, local)
    if (args[0] === 'cat-file' && args[1] === 'blob') {
      const objects = execFileSync('git', ['cat-file', '--batch-all-objects', '--batch-check'], local)
      assert.ok(!objects.toString().includes(other))
    }
    return result
  }
  assert.equal(await readProjectReadme({ repoUrl: pathToFileURL(localPath).href }, env, root, run), 'remote example')
})
