import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { RequestError } from './bots.js'

const marker = '.dsh-spec-robot.json'
const digest = values => createHash('sha256').update(JSON.stringify(values)).digest('hex')
const inspect = path => lstatSync(path, { throwIfNoEntry: false })

function contains(parent, child) {
  const rel = relative(parent, child)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)
}

function checkDirectory(path) {
  const stat = inspect(path)
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) {
    throw new RequestError('项目管理目录不能是文件或目录链接。')
  }
  return stat
}

function checkRoot(root, source) {
  if (dirname(root) === root) throw new RequestError('不能使用磁盘根目录保存项目。')
  if (source) {
    const actual = inspect(source) ? realpathSync(source) : source
    if ([source, actual].some(path => contains(path, root) || contains(root, path))) {
      throw new RequestError('项目根目录与本地源仓库重叠，请另选空目录。')
    }
  }
  const ancestors = []
  for (let dir = dirname(root); ; dir = dirname(dir)) {
    ancestors.push(dir)
    if (dirname(dir) === dir) break
  }
  for (const dir of ancestors.reverse()) {
    if (checkDirectory(dir) && inspect(join(dir, marker))) throw new RequestError('项目根目录不能嵌套在已有项目内。')
  }
  checkDirectory(root)
}

function checkOwner(root, expected, initialize, requireOwner) {
  const file = join(root, marker)
  const stat = inspect(file)
  if (!stat) {
    if (requireOwner) throw new RequestError('项目目录归属标识缺失，已停止操作。')
    if (inspect(root) && readdirSync(root).length) throw new RequestError('代码保存路径非空且无归属标识，请选择空目录。')
    if (!initialize) return
    mkdirSync(root, { recursive: true })
    // 独占创建。其他进程抢先声明、写入中断或标识损坏时一律拒绝，不覆盖、不自动修复。
    writeFileSync(file, JSON.stringify(expected, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    return
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096 || stat.nlink !== 1) {
    throw new RequestError('项目目录归属标识不是有效的普通文件。')
  }
  let owner
  try { owner = JSON.parse(readFileSync(file, 'utf8')) }
  catch { throw new RequestError('无法读取项目目录归属标识，请检查文件完整性。') }
  if (Object.keys(expected).some(key => owner?.[key] !== expected[key])) {
    throw new RequestError('项目目录归属、问题库或仓库来源不匹配，请另选空目录。')
  }
}

// 保存时只读；首次启动允许初始化；后续阶段必须找到原归属，不能补建标识。
export function layoutPaths(policy, storePath, defaultRoot, initialize = false, requireOwner = false) {
  const { projectId, repoUrl, localPath, codePath } = policy
  const store = resolve(storePath)
  const id = digest([store, projectId, repoUrl, localPath]).slice(0, 32)
  if (policy.layoutVersion !== 2) {
    const root = codePath ? join(codePath, 'dsh-spec-robot') : defaultRoot
    return { root, legacy: true, cache: join(root, 'repos', id), trees: join(root, 'worktrees', id),
      project: join(root, 'projects', id), environment: join(root, 'environments', id) }
  }
  if (!projectId || (codePath && !isAbsolute(codePath))) throw new RequestError('项目标识或保存路径无效。')
  const root = codePath ? resolve(codePath) : join(defaultRoot, id)
  if (codePath && (contains(defaultRoot, root) || contains(root, defaultRoot))) {
    throw new RequestError('自定义保存路径不能与插件默认缓存目录重叠。')
  }
  const paths = { root, legacy: false, cache: join(root, 'repos'), trees: join(root, 'worktrees'),
    project: join(root, 'project'), environment: join(root, 'environment') }
  const owner = { schemaVersion: 1, layoutVersion: 2, projectId, repositoryFingerprint: digest([repoUrl, localPath]),
    issueStoreFingerprint: digest(store), rootFingerprint: digest(process.platform === 'win32' ? root.toLowerCase() : root) }
  try {
    checkRoot(root, localPath || (repoUrl && isAbsolute(repoUrl) ? repoUrl : ''))
    checkOwner(root, owner, initialize, requireOwner)
    for (const dir of [paths.cache, paths.trees, paths.project, paths.environment, join(paths.cache, '.git')]) checkDirectory(dir)
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError('无法校验或初始化项目根目录，请检查访问权限及目录归属。')
  }
  return paths
}
