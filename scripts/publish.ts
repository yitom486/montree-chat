import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { PACKAGE_ORDER, published, releaseTag } from './packages.js'

interface PackageMeta {
  dirName: string
  dir: string
  name: string
  version: string
}

// 发布已存在版本则跳过（幂等）：发版用 `git tag pkg-v<version> && git push origin pkg-v<version>` 触发。
const root = process.cwd()
const metas: PackageMeta[] = PACKAGE_ORDER.map((dirName) => {
  const dir = join(root, 'packages', dirName)
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name?: unknown
    version?: unknown
  }
  if (pkg.name !== '@yitom/' + dirName || typeof pkg.version !== 'string' || !pkg.version) {
    console.error(`invalid package.json in packages/${dirName}`)
    process.exit(1)
  }
  return { dirName, dir, name: pkg.name, version: pkg.version }
})

const ref = process.env.GITHUB_REF_NAME ?? ''
const versions = Object.fromEntries(metas.map((m) => [m.dirName, m.version]))
const tag = releaseTag(versions)
const requested = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch'
  ? 'pkg-v' + process.env.RELEASE_VERSION
  : ref
if (requested.startsWith('pkg-v') && requested !== tag) throw new Error('Expected ' + tag)
if (process.argv.includes('--check')) {
  console.log('publish check ok:', tag, PACKAGE_ORDER.join(' -> '))
  process.exit(0)
}
if (requested !== tag || process.env.GITHUB_REPOSITORY !== 'yitom486/montree-chat') {
  throw new Error('A matching Chat SDK release in yitom486/montree-chat is required')
}

// Check both installed versions against npm before publishing any of the five packages.
const requireUi = createRequire(join(root, 'packages/chat-ui/package.json'))
for (const name of ['@yitom/genui-core', '@yitom/genui-react']) {
  const { version } = requireUi(name + '/package.json')
  if (!(await published(name, version, 'genui'))) {
    throw new Error('GenUI dependency unavailable on npm: ' + name + '@' + version)
  }
}

for (const meta of metas) {
  const id = `${meta.name}@${meta.version}`
  if (await published(meta.name, meta.version, 'montree-chat')) {
    console.log(`skip ${id} (already published)`)
    continue
  }
  console.log(`publish ${id}`)
  const pub = spawnSync('npm', ['publish', '--access', 'public', '--provenance'], {
    cwd: meta.dir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env },
  })
  if (pub.status !== 0) process.exit(pub.status ?? 1)
  const deadline = Date.now() + 10 * 60_000
  while (!(await published(meta.name, meta.version, 'montree-chat'))) {
    if (Date.now() >= deadline) throw new Error('Package not yet visible on npm: ' + id)
    await new Promise(resolve => setTimeout(resolve, 10_000))
  }
}
console.log('publish ok')
