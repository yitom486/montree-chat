import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// 单测解析 @yitom/* 到源码（与 tsconfig paths 同表；发版 dist 不影响单测）。
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}`, import.meta.url))
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
  resolve: {
    alias: [
      { find: /^@yitom\/genui-core\/(.+)$/, replacement: src('genui-core/src/$1') },
      { find: /^@yitom\/genui-react\/(.+)$/, replacement: src('genui-react/src/$1') },
      { find: '@yitom/genui-core', replacement: src('genui-core/src/index.ts') },
      { find: '@yitom/genui-react', replacement: src('genui-react/src/index.ts') },
      { find: '@yitom/contracts/core', replacement: `${src('contracts/src/core')}` },
      { find: '@yitom/contracts/types', replacement: `${src('contracts/src/types')}` },
      { find: '@yitom/chat-ui/core', replacement: `${src('chat-ui/src/core.ts')}` },
      { find: '@yitom/chat-ui/markdown', replacement: `${src('chat-ui/src/markdown.ts')}` },
      { find: '@yitom/chat-ui/lazy', replacement: `${src('chat-ui/src/markdown/chat-markdown.lazy.tsx')}` },
      { find: '@yitom/chat-ui/gen-ui', replacement: `${src('chat-ui/src/gen-ui.ts')}` },
      { find: '@yitom/chat-ui/artifacts', replacement: `${src('chat-ui/src/artifacts.ts')}` },
      { find: '@yitom/chat-ui/mcp-app', replacement: `${src('chat-ui/src/mcp-app.ts')}` },
      { find: '@yitom/chat-ui/open-ui', replacement: `${src('chat-ui/src/open-ui.tsx')}` },
      { find: /^@yitom\/contracts$/, replacement: `${src('contracts/src/index.ts')}` },
      { find: /^@yitom\/chat-core$/, replacement: `${src('chat-core/src/index.ts')}` },
      { find: /^@yitom\/chat-ui$/, replacement: `${src('chat-ui/src/index.ts')}` },
      { find: /^@yitom\/chat-session$/, replacement: `${src('chat-session/src/index.ts')}` },
    ],
  },
})
