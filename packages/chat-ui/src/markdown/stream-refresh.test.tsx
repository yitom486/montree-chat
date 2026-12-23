// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Block, type BlockProps } from 'streamdown'
import { expect, it, vi } from 'vitest'
import { PaceMarkdown } from '../chat/stream-motion.js'
import { ChatMarkdown } from './chat-markdown.js'

vi.mock('streamdown', async (importOriginal) => {
  const actual = await importOriginal<typeof import('streamdown')>()
  return { ...actual, Block: vi.fn((props: BlockProps) => <actual.Block {...props} />) }
})

it('高刷追加时一段正文与多个显影范围共享一个回调，结束后休眠', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const frames = new Map<number, FrameRequestCallback>()
  const highlights = new Map<string, Set<StaticRange>>()
  let id = 0
  let now = 0
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    frames.set(++id, callback)
    return id
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(key => { frames.delete(key) })
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('CSS', { ...CSS, highlights })
  vi.stubGlobal('Highlight', Set)
  vi.stubGlobal('StaticRange', class { constructor(range: StaticRangeInit) { Object.assign(this, range) } })
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const draw = (text: string, streaming: boolean) => act(async () => {
    root.render(<PaceMarkdown.Provider value><ChatMarkdown text={text} streaming={streaming} /></PaceMarkdown.Provider>)
  })
  const advance = async (ms: number) => {
    now += ms
    const pending = [...frames.values()]
    frames.clear()
    await act(async () => { for (const callback of pending) callback(now) })
  }
  try {
    vi.mocked(Block).mockClear()
    await draw('起点', true)
    const paragraph = container.querySelector('p')
    expect(frames.size).toBe(0)
    const text = '起点' + '流'.repeat(80)
    await draw(text, true)
    let peak = 0
    const shades = new Set<string>()
    for (let i = 0; i < 32; i++) {
      await advance(1000 / 165)
      peak = Math.max(peak, frames.size)
      for (const shade of highlights.keys()) shades.add(shade)
    }
    expect(container.textContent?.length).toBeGreaterThan(2)
    expect(peak).toBe(1)
    expect(shades.size).toBeGreaterThan(3)
    await draw(text, false)
    expect(container.textContent).toBe(text)
    expect(container.querySelector('p')).toBe(paragraph)
    expect(vi.mocked(Block).mock.calls.length).toBe(0)
    expect(highlights.size).toBe(0)
    expect(frames.size).toBe(0)
  } finally {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('长文尾段变成富文本时保留前文节点，并按需解析跨块锚点', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
  const container = document.createElement('div')
  const root = createRoot(container)
  const prefix = '# 目标\n\n' + '保留前文。'.repeat(16).concat('\n\n').repeat(120)
  const draw = (tail: string) => act(async () => {
    root.render(<PaceMarkdown.Provider value><ChatMarkdown text={prefix + tail} streaming /></PaceMarkdown.Provider>)
  })
  try {
    await draw('尾段')
    const first = container.querySelector('p')
    const queries = vi.spyOn(container.querySelector('[data-status]')!, 'querySelectorAll')
    await draw('尾段继续')
    expect(queries).not.toHaveBeenCalledWith('[data-agent-heading]')
    await draw('尾段继续**强调**，[返回](#目标)')
    expect(container.querySelectorAll('p')).toHaveLength(121)
    expect(container.querySelector('p')).toBe(first)
    expect(container.querySelector('strong')?.textContent).toBe('强调')
    expect(container.querySelector('a')?.getAttribute('href')).toBe('#' + container.querySelector('h1')!.id)
  } finally {
    act(() => root.unmount())
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('默认气泡的正文与完整解析一致，保留宿主扩展和富文本语义', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    const cases = [
      '你好，世界！ 👩‍💻', '中文 English 123   \n\n下一段。', '带空格  ', '   开头缩进',
      '    缩进代码', '段落\n换行', '列表\n---', '1. 列表', '1) 列表', '> 引用', '**中文**和 *强调*',
      '价格 $100', '公式 \\(x+1\\)', '![示意图](data:image/svg+xml;utf8,<svg></svg>)',
      'www.example.com', 'user@example.com', 'A &amp; B', '行内 `code`',
      '前缀 <kbd>Ctrl</kbd>', '<script>危险</script>', '~~删除~~', '==高亮==', 'x^2^',
      '见[^a]\n\n[^a]: 注释', '| 名称 |\n| --- |\n| 内容 |',
    ]
    for (const text of cases) {
      await act(async () => root.render(<>
        <article><ChatMarkdown text={text} streaming={false} /></article>
        <article><PaceMarkdown.Provider value><ChatMarkdown text={text} streaming={false} /></PaceMarkdown.Provider></article>
      </>))
      const [reference, paced] = container.querySelectorAll('article')
      // 各个 Markdown 实例的标题和脚注 ID 使用独立的 useId 前缀。
      const markup = (node: Element) => node.innerHTML.replace(/agent-_r_\w+_-/g, 'agent-')
      expect(markup(paced!), text).toBe(markup(reference!))
    }
    await act(async () => root.render(<PaceMarkdown.Provider value>
      <ChatMarkdown text="自定义段落" streaming components={{ p: ({ children, node }) =>
        <p data-has-node={Boolean(node)}>{children}</p> }} />
      <ChatMarkdown text="正文" streaming transformChildren={value => <mark>{value}</mark>} />
    </PaceMarkdown.Provider>))
    expect(container.querySelector('[data-has-node="true"]')?.textContent).toBe('自定义段落')
    expect(container.querySelector('mark')?.textContent).toBe('正文')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
