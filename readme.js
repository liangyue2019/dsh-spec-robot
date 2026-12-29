import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const maxBytes = 1024 * 1024
const names = ['readme.md', 'readme.zh-cn.md', 'readme.zh_cn.md', 'readme.zh.md', 'readme.rst', 'readme.txt', 'readme', 'readme.markdown', 'readme.en.md']
export class ReadmeError extends Error {}

async function cleanup(path, retry = true) {
  try { await rm(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }) }
  catch (error) {
    const code = ['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(error.code) ? error.code : 'IO'
    console.warn(`[spec-robot] README 临时仓库清理失败 (${code})，${retry ? '稍后重试' : '重试已用尽'}。`)
    if (retry) setTimeout(() => cleanup(path, false), 5000).unref()
  }
}

async function runGit(file, args, options) {
  const pending = execute(file, args, options)
  const child = pending.child
  let timedOut = false
  const timer = setTimeout(async () => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
    timedOut = true
    if (process.platform === 'win32') {
      try {
        await execute(join(process.env.SystemRoot, 'System32', 'taskkill.exe'),
          ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 3000 })
      } catch { console.warn('[spec-robot] README 超时，无法确认 Git 子进程树已退出。') }
    }
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }, 25_000)
  try { return await pending }
  finally {
    clearTimeout(timer)
    if (timedOut) throw new ReadmeError('读取 README 超时，请检查网络后重试。')
  }
}

// source 已经过 validateSource。只读 Git 对象，不检出工作区，不解析符号链接或文档中的外链。
export async function readProjectReadme(source, env, root, run = runGit) {
  return readBaseline(source, env, root, run, false)
}

export async function readEnvironmentContext(source, env, root) {
  return readBaseline(source, env, root, runGit, true)
}

async function readBaseline(source, env = process.env, root = join(env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-spec-robot'), run, planning) {
  const { localPath, repoUrl, baseBranch } = source
  let cwd = localPath
  let temporary
  const gitEnv = { ...env, GIT_ALLOW_PROTOCOL: 'https:ssh', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' }
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete gitEnv[key]
  const git = async (...args) => (await run('git', args, {
    cwd, env: gitEnv, encoding: 'buffer', maxBuffer: maxBytes, windowsHide: true,
  })).stdout
  let ref = baseBranch ? `refs/heads/${baseBranch}` : 'HEAD'
  try {
    if (localPath) {
      if (!existsSync(join(localPath, '.git')) && !existsSync(join(localPath, 'HEAD'))) throw new ReadmeError('请指定本地 Git 仓库根目录。')
      gitEnv.GIT_CEILING_DIRECTORIES = dirname(resolve(localPath))
    } else {
      await mkdir(root, { recursive: true })
      temporary = await mkdtemp(join(resolve(root), 'readme-'))
      cwd = temporary
      await git('init', '--bare', '--quiet', '--template=')
      // 命名远端让 cat-file 能按对象 ID 补取文档；不支持过滤的服务端仍可浅拉取。
      await git('remote', 'add', '--', 'origin', repoUrl)
      await git('fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--depth=1', '--filter=blob:none', '--', 'origin', ref)
      ref = 'FETCH_HEAD'
    }
    // 仅根树，按优先级选普通文件。后续用对象 ID 固定内容，避免切换分支的竞态。
    const files = new Map()
    for (const entry of (await git('ls-tree', '-z', ref)).toString().split('\0')) {
      const match = /^100(?:644|755) blob ([a-f0-9]{40,64})\t([^\r\n]+)$/.exec(entry)
      if (match) files.set(match[2].toLowerCase(), match[1])
    }
    if (planning) {
      const evidence = {}
      const doc = [...names, 'readme.me'].find(name => files.has(name))
      const manifests = ['package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'pom.xml', 'cargo.toml', 'global.json', 'build.gradle', 'composer.json']
      const markers = ['dockerfile', 'compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']
      for (const name of [doc, ...manifests.filter(key => files.has(key)).slice(0, 3)].filter(Boolean)) {
        const id = files.get(name)
        if (Number(await git('cat-file', '-s', id)) > maxBytes) continue
        const blob = await git('cat-file', 'blob', id)
        if (!blob.includes(0)) evidence[name] = blob.toString('utf8').trim().slice(0, name === doc ? 12000 : 2500)
      }
      return { readme: evidence[doc] ? doc : '未找到可读的 README', markers: markers.filter(key => files.has(key)), evidence }
    }
    const oid = files.get(names.find(name => files.has(name)))
    if (!oid) throw new ReadmeError('基线根目录没有可用的 README 文档。')
    const size = Number(await git('cat-file', '-s', oid))
    if (size > maxBytes) throw new ReadmeError('README 大于 1 MiB，请手动填写项目说明。')
    const data = await git('cat-file', 'blob', oid)
    if (data.includes(0) || !data.length) throw new ReadmeError('README 需要是非空 UTF-8 文本。')
    let text
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data).trim() }
    catch { throw new ReadmeError('README 不是 UTF-8 文本。') }
    if (!text) throw new ReadmeError('README 为空，请手动填写项目说明。')
    return text.slice(0, 12000).replace(/[\uD800-\uDBFF]$/, '')
  } catch (error) {
    if (error instanceof ReadmeError) throw error
    const detail = error.stderr?.toString() || ''
    if (/permission denied \(publickey/i.test(detail)) throw new ReadmeError('读取 README 失败：SSH 公钥认证失败，请检查插件运行环境的密钥和仓库权限。')
    if (/repository .*not found/i.test(detail)) throw new ReadmeError('读取 README 失败：仓库不存在或无访问权限。')
    if (/couldn.t find remote ref/i.test(detail)) throw new ReadmeError('读取 README 失败：远程基线分支不存在。')
    if (/timed out/i.test(detail)) throw new ReadmeError('读取 README 超时，请检查网络后重试。')
    throw new ReadmeError('读取 README 失败，请检查 Git、仓库访问权限和基线分支。')
  } finally {
    if (temporary && dirname(temporary) === resolve(root)) await cleanup(temporary)
  }
}
