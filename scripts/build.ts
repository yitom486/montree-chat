import { spawnSync } from 'node:child_process'
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { PACKAGE_ORDER } from './packages.js'

// 按依赖拓扑逐包 tsc emit（dist 结构与 src 逐字对应，exports 映射成立）。
// Older Tailwind consumers scan only chat-ui/dist. Preserve utility discovery
// without shipping a second renderer or requiring any downstream config edits.
function emitClassHints() {
  // Resolve from the declaring workspace so isolated installs work too.
  const requireUi = createRequire(join(process.cwd(), 'packages/chat-ui/package.json'))
  const source = join(dirname(requireUi.resolve('@yitom/genui-react/package.json')), 'dist')
  const tokens = new Set<string>()
  for (const file of readdirSync(source, { recursive: true, encoding: 'utf8' }).sort()) {
    if (!file.endsWith('.js')) continue
    const code = readFileSync(join(source, file), 'utf8')
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
        for (const word of node.text.split(/\s+/)) {
          if (word && /^[\x21-\x7e]+$/.test(word)) tokens.add(word)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS))
  }
  writeFileSync(join(process.cwd(), 'packages/chat-ui/dist/genui-classes.txt'), [...tokens].sort().join('\n'))
}

for (const name of PACKAGE_ORDER) {
  console.log(`building ${name}…`)
  const r = spawnSync('bunx', ['tsc', '-b', join(process.cwd(), 'packages', name, 'tsconfig.build.json')], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (r.status !== 0) {
    console.error(`build failed: ${name}`)
    process.exit(r.status ?? 1)
  }
  // chat-ui 自带的皮肤与动效是纯 CSS，tsc 不处理，单独拷进 dist（exports 用 ./styles.css 暴露）
  if (name === 'chat-ui') {
    emitClassHints()
    copyFileSync(
      join(process.cwd(), 'packages', 'chat-ui', 'src', 'styles.css'),
      join(process.cwd(), 'packages', 'chat-ui', 'dist', 'styles.css'),
    )
    console.log('copied chat-ui styles.css → dist/styles.css')
  }
  if (name === 'chat') {
    copyFileSync(
      join(process.cwd(), 'packages', 'chat-ui', 'src', 'styles.css'),
      join(process.cwd(), 'packages', 'chat', 'dist', 'styles.css'),
    )
    console.log('copied chat-ui styles.css → chat/dist/styles.css')
  }
}
console.log('build ok')
