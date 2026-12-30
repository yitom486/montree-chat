import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACKAGE_ORDER, GENUI_PACKAGES, releasePlan } from './packages.js'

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

const ref = process.env.GITHUB_REF_NAME ?? ''
const versions = Object.fromEntries(metas.map((m) => [m.dirName, m.version]))
const plan = releasePlan(ref, versions)
const names: readonly string[] = plan.packages
const selected = metas.filter((m) => names.includes(m.dirName))
if (process.argv.includes('--check')) {
  console.log(`publish check ok: ${plan.genuiTag}, ${plan.chatTag}. Selected: ${names.join(' -> ')}`)
  process.exit(0)
}
if (ref !== plan.chatTag && ref !== plan.genuiTag) throw new Error('A matching release tag is required')

if (ref === plan.chatTag) {
  // Fail before publishing any chat package if the new dependency is missing.
  for (const name of GENUI_PACKAGES) {
    const id = `@yitom/${name}@${versions[name]}`
    const check = spawnSync('npm', ['view', id, 'version'], { stdio: 'ignore', shell: process.platform === 'win32' })
    if (check.status !== 0) throw new Error(`Cannot resolve ${id}. Check the registry and ${plan.genuiTag} first.`)
  }
}

for (const meta of selected) {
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
