import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { GENUI_PACKAGES } from './packages.js'

// Workspace aliases can make imports work even when consumers cannot install them.
it.each(GENUI_PACKAGES)('%s is self-contained without a chat host', (name) => {
  const root = resolve(import.meta.dirname, '../packages', name)
  const src = join(root, 'src')
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const declared = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies })
  if (name === 'genui-core') expect(declared).toEqual([])
  else expect(declared.filter((key) => key.startsWith('@yitom/'))).toEqual(['@yitom/genui-core'])

  for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(file) || file.includes('.test.')) continue
    const path = join(src, file)
    const { importedFiles } = ts.preProcessFile(readFileSync(path, 'utf8'), true, true)
    for (const { fileName: spec } of importedFiles) {
      const valid = spec.startsWith('.')
        ? resolve(dirname(path), spec).startsWith(src + sep)
        : declared.some((dep) => spec === dep || spec.startsWith(dep + '/'))
      expect(valid, `${file} imports ${spec} outside the package boundary`).toBe(true)
    }
  }
})
