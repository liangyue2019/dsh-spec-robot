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

// source 已经过 validateSource。只读 Git 对象，不检出工作区，不解析符号链接或文档中的外链。
export async function readProjectReadme(source, env = process.env, root = join(env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-spec-robot')) {
  const { localPath, repoUrl, baseBranch } = source
  let cwd = localPath
  let temporary
  const gitEnv = { ...env, GIT_ALLOW_PROTOCOL: 'https:ssh', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' }
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete gitEnv[key]
  const git = async (...args) => (await execute('git', args, {
    cwd, env: gitEnv, encoding: 'buffer', timeout: 25_000, maxBuffer: maxBytes, windowsHide: true,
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
      await git('fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--depth=1', '--', repoUrl, ref)
      ref = 'FETCH_HEAD'
    }
    // 仅根树，按优先级选普通文件。后续用对象 ID 固定内容，避免切换分支的竞态。
    const files = new Map()
    for (const entry of (await git('ls-tree', '-z', ref)).toString().split('\0')) {
      const match = /^100(?:644|755) blob ([a-f0-9]{40,64})\t([^\r\n]+)$/.exec(entry)
      if (match) files.set(match[2].toLowerCase(), match[1])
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
    throw new ReadmeError(error.killed ? '读取 README 超时。' : '读取 README 失败，请检查 Git、仓库访问权限和基线分支。')
  } finally {
    if (temporary && dirname(temporary) === resolve(root)) {
      try { await rm(temporary, { recursive: true, force: true, maxRetries: 3 }) }
      catch { throw new ReadmeError('读取 README 后未能清理临时仓库。') }
    }
  }
}
