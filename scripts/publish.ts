import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACKAGE_ORDER } from './packages.js'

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
  if (typeof pkg.name !== 'string' || !pkg.name || typeof pkg.version !== 'string' || !pkg.version) {
    console.error(`invalid package.json in packages/${dirName}`)
    process.exit(1)
  }
  return { dirName, dir, name: pkg.name, version: pkg.version }
})

const versions = new Set(metas.map((m) => m.version))
if (versions.size !== 1) {
  console.error('lockstep version mismatch across packages:')
  for (const m of metas) {
    console.error(`  ${m.dirName} (${m.name}): ${m.version}`)
  }
  process.exit(1)
}

const version = metas[0]!.version
const refName = process.env.GITHUB_REF_NAME
if (refName && refName.startsWith('pkg-v')) {
  const tagVersion = refName.slice('pkg-v'.length)
  if (tagVersion !== version) {
    console.error(`tag version mismatch: GITHUB_REF_NAME=${refName} (expected pkg-v${version})`)
    process.exit(1)
  }
}

if (process.argv.includes('--check')) {
  console.log(`publish check ok: v${version} (${PACKAGE_ORDER.join(' -> ')})`)
  process.exit(0)
}

for (const meta of metas) {
  const id = `${meta.name}@${meta.version}`
  const check = spawnSync('npm', ['view', id, 'version'], { stdio: 'ignore', shell: process.platform === 'win32' })
  if (check.status === 0) {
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
}
console.log('publish ok')
