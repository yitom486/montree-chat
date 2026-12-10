# Generative UI v2 优化与演进方案（SDK 侧 · 单一真相源）

> **状态**：Phases 1–3 已在 `0.4.0` 落地（承接 [`gen-ui-evolution-plan.md`](./gen-ui-evolution-plan.md) 于 `0.3.0` 落地的四阶段底座及 `0.3.1–0.3.5` 稳定性修复）。  
> **适用对象**：`montree-chat` 仓库 Phases 1–3 单一真相源；宿主侧（Montree 桌面端 Phase 4）请同步参阅 `montree/docs/internal/gen-ui-v2-host-plan.md`。

---

## 1. 核心思路与设计哲学（动代码前必读）

`0.3.0–0.3.5` 已经把 Generative UI 的工程地基打牢（流式内联 ```` ```gen-ui ```` JSONL、32 种零 `eval` 声明式组件、0ms 表达式求值、`applyGenUiPatch` 增量补丁、统一 `ChatCardHostBridge`、`ui-context` 反向注入、`ReactArtifactCard` 双向桥）。

但对照顶尖对话产品的内联视觉体验，当前体感差距**不在于“组件数量不够多”**，而在于三个结构性摩擦：

1. **视觉基因偏“后台表单/管理面板”，且存在自由矢量图断层**：部分自带边框组件（`Stepper`、`Accordion`）与 `minimal` 壳叠加产生双层套娃边框；现有 `Card` / `Stepper` 偏管理台风；当模型只想画一张简单自定义矢量示意图（如原理图、几何坐标、架构示意）时，32 组件表达不了、改写 `react-artifact` 又太重。
2. **自由代码画布仪式感太重**：`ReactArtifactCard` 固定带厚标题栏、常驻 `"交互界面已就绪"` 文本行、底部常驻操作条，且 `ArtifactFrame` 下限 `120px` / 默认初始高 `320px`，导致小微件无法像插图一样无痕嵌在正文之间。
3. **模型的“编写心理税”偏高**：流式解析器存在匿名顶层容器吞后续元素的隐蔽 Bug；单行内联 `children` 对象拍平已在 parser 支持却未对模型说明；控件 `state` 值类型缺乏单源速查，导致外部模型容易退回保守的静态 `Table` / `Compare`。

因此，v2 首期严格围绕以下 **五条核心原则** 推进（避免把目录和状态模型越做越重）：

1. **北极星 — 从“后台表单卡”升级为“文章级编辑排版 + 零摩擦内联交互（Editorial Inline GenUI）”**  
   让模型像写 Markdown 段落一样自然地在一篇长回复中穿插 1–2 个**无双层套娃框、主题融合、高信息密度、可 0ms 交互**的微视图。
2. **坚守 2+1 正交内核，不新造第 3 套围栏，也不堆叠重叠组件**  
   - **克制目录膨胀（32 → 33 内置组件）**：优先打磨既有 `Stepper` / `Card` 的编辑风排版与轻量属性，**只新增 1 个真正正交的顶层原语 `SvgVisual`**（收编进 ```` ```gen-ui ```` 通道，天然复用流式解析、`patch_ui`、一键修复、宽画布、Markdown 降级导出，并能直接经 `{{expr}}` 联动滑块/开关实现 0ms 零 iframe 图解）；
   - 需要自由 JS 逻辑、Canvas、连续动画或拖拽沙盘时，统一走 `PresentReactArtifact`，通过 `chrome: 'bare' | 'minimal'` 与矮高度自适应卸掉厚壳，不另起不兼容的新围栏语法。
3. **从协议层压低“模型编写税”，而不是靠冗长 Prompt 喊口号**  
   修掉流式解析器匿名容器 Bug、放开单行内联 `children` 对象拍平说明、让 `Checklist` 内建进度头、由 Catalog 单源输出 1 行 `state` 值类型速查，并用最小改动守住宿主 Prompt 字数预算。
4. **视觉极度克制，主题原生融合**  
   杜绝双边框套娃、删掉无信息量的 `"交互界面已就绪"` 行、将非核心操作收为 hover 浮现微图标；`SvgVisual` 与既有组件严格消费宿主语义 CSS 变量（`--foreground` / `--muted-foreground` / `--border` / `--primary` / `--chart-1..5`，且包内提供色值兜底，符合 `AGENTS.md`「形态归包、配色归宿主、不配也有兜底值」原则），浅色/深色/护眼三主题零割裂。
5. **安全边界与单一状态模型代码化**  
   - `SvgVisual` 必须先求值转义再经过纯函数 DOM 白名单清洗，并配齐 XSS 攻击单测，绝不依赖 Prompt 约束；
   - `ReactArtifact` 维持 `sandbox="allow-scripts"`（无 `allow-same-origin`）与宿主前置 CSP，`data-chrome` 复用 `assembleSandboxDocument` 的 `htmlAttrs` 首帧注入，不破坏消费方编译回调签名；
   - 继续保持单卡状态闭环（经 `ChatCardHostBridge` / `ui-context` 同步），不在首期引入第二套跨卡状态通道。

---

## 2. 总体优化方向与跨仓交付顺序

```text
Phase 1（底座修 Bug + 去双框 + 降编写税）         ──► montree-chat
Phase 2（既有组件编辑风打磨 + 安全内联 SvgVisual） ──► montree-chat
Phase 3（ReactArtifact 轻壳化 + 矮高度首帧注入）   ──► montree-chat  ──► 五包锁步发版（建议 0.4.0）
Phase 4（宿主 Markdown 导出 / MCP / CSS / Skill / E2E）             ──► montree 主仓
```

> **重要纪律**：遵循本仓 `AGENTS.md` 五包锁步规范（`contracts` → `chat-core` → `chat-ui` → `chat-session` → `chat`）；所有新增公开字段与组件属于 **minor 变更**，保持 `0.3.x` 已有协议 100% 向后兼容，并在 `packages/chat-ui/README.md` 同步接口表。组件不读宿主 store、不碰 Electron/IPC。

---

## 3. 分阶段实施清单（精确到文件与契约）

### Phase 1：零摩擦底座修复与去套娃（优先落地）

| 目标文件 | 改动内容与动机 |
|---|---|
| `packages/contracts/src/agent/gen-ui-stream.ts` | **修复匿名容器吞元素 Bug**：当前 `L282–290` 在首个元素未写 `id` 时自动赋名 `'root'`；若第 1 行是带内联 `children` 的嵌套容器、第 2 行也是匿名顶层元素，`L371` 的 `elements.root && (topLevelIds.length <= 1 \|\| Boolean(elements.root.children?.length))` 会把 `'root'` 当唯一根而**静默丢弃第 2 行**。<br>**改法**：新增 `hasExplicitRootId` 标记，仅在 JSON 显式传入 `"id": "root"` 时为 `true`；匿名元素统一命名 `el_${idx + 1}`；只要存在多个未被其他元素引用的顶层节点且未指定 `meta.root` 或显式 `"id": "root"`，一律走 `wrapTopLevelInStack(topLevelIds)`。同步补充回归单测。 |
| `packages/contracts/src/agent/gen-ui.ts` | **单源输出 `state` 类型速查、单行嵌套说明与黄金范例**：<br>1. 在 `buildGenUiToolDescription` 与 `buildGenUiInlinePrompt` 中补充 1 行控件 `state` 值类型速查（`Slider/Stepper→number，Switch→boolean，Segmented/Tabs/Select/Tree→string，Select(multi)/Checklist→string[]`）；<br>2. 在 `buildGenUiInlinePrompt` 明确说明 `Grid` / `Tabs` / `Stepper` 支持单行内联 `children: [{ type, props }]` 自动拍平（已由 `flattenGenUiElementIntoMap` 支持），并内置 2 个 3–4 行黄金范例（`Segmented + visibleWhen` 与单引号 `SvgVisual`）；<br>3. 顺手修正 `GenUiElement.type` 注释中过时的“内置 31 种”字样。 |
| `packages/chat-ui/src/gen-ui/gen-ui-card.tsx` | **消除双层边框套娃**：将 `'Stepper'`、`'Accordion'` 加入 `SELF_FRAMED_GEN_UI_TYPES`（二者自身已带容器边框与底色），避免 `minimal` 轻壳再包第二层外框。 |
| `packages/chat-ui/src/gen-ui/gen-ui-input-components.tsx` | **`ChecklistComp` 内建进度头**：新增 `showProgress?: boolean`（当 `items.length >= 3` 且未显式置 `false` 时默认开启），即使未传 `label` 也展示精简 `已勾 / 总数` 计数与 `h-1` 主题微进度条，无需模型手写 `computed + Progress`。 |

---

### Phase 2：既有组件编辑风打磨 + 安全内联矢量图 `SvgVisual`（32 → 33 内置组件）

#### 2.1 既有组件轻量化打磨（用增强既有组件替代新增重叠组件）

| 目标文件 | 改动内容 |
|---|---|
| `packages/chat-ui/src/gen-ui/gen-ui-layout-components.tsx` | 1. **`CardComp` 支持轻量编辑风头部与零样板详情展开**：向后兼容新增可选 `eyebrow?: string`（如 `"01 · 范式"` 极细眉标）、`tags?: string[]`（轻量胶囊标签）、`detail?: string`（默认折叠、点击展开补充说明，`defaultOpen?: boolean`）与 `tone?: 'neutral' \| 'primary' \| 'success' \| 'warning' \| 'danger'`，让 `Grid + Card` 自然覆盖概念宫格场景，无需新造 `ConceptGrid`；<br>2. **`StepperComp` 去后台向导厚重感**：收轻内层内容区边框与间距层级（与 `minimal` 壳去双边框配合），提升横向步骤条可读性，覆盖可交互流程链场景，无需新造 `Flow`。 |
| `packages/contracts/src/agent/gen-ui.ts` | 同步在 `GEN_UI_BUILTIN_CATALOG_META` 中更新 `Card` 的可选属性签名（`eyebrow?`, `tags?`, `tone?`）。 |

#### 2.2 新增正交原语 `SvgVisual`（`@yitom/contracts` + `@yitom/chat-ui`）

1. **`packages/contracts/src/agent/gen-ui.ts`**：
   - 在 `GEN_UI_BUILTIN_TYPES` 末尾追加 `'SvgVisual'`（内置组件 32 → 33）；
   - 导出强类型 Props 接口并补齐 `GEN_UI_BUILTIN_CATALOG_META`（在描述中提醒：**SVG 属性推荐单引号**如 `fill='var(--primary)'` 以免 JSONL 双引号转义失败，且支持语义变量 `var(--foreground)` / `var(--muted-foreground)` / `var(--border)` / `var(--primary)` / `var(--chart-1..5)`）：
   ```ts
   export interface GenUiSvgVisualProps {
     /** 仅允许安全 SVG 矢量标签，支持 {{expr}} 0ms 插值与宿主语义 CSS 变量 */
     svg: string
     title?: string
     caption?: string
     /** 最大显示高度 px，默认 360，钳制 64..640 */
     maxHeight?: number
   }
   ```

2. **`@yitom/chat-ui` 落地文件**：

| 目标文件 | 改动内容 |
|---|---|
| `packages/chat-ui/src/gen-ui/gen-ui-svg-sanitize.ts`（新建） | 纯函数 `sanitizeInlineSvg(rawSvg: string): { ok: true; svg: string } \| { ok: false; reason: string }`：<br>1. 使用 `DOMParser('image/svg+xml')` 校验并递归按严格白名单重建节点（仅允许 `svg, g, path, rect, circle, ellipse, line, polyline, polygon, text, tspan, defs, linearGradient, radialGradient, stop, marker, clipPath, title, desc`）；<br>2. 硬剔除 `script, foreignObject, image, use, iframe, style, animate*`、一切 `on*` 事件属性、任何含 `javascript:` / `data:` / 远程 `url(http` / 外部 `href` 或 `xlink:href` 的属性（仅允许文档内 `#id` 渐变/marker/clipPath 引用）；<br>3. 校验或从 `width`/`height` 推算补齐 `viewBox`，统一规范 `width="100%"` 响应式缩放，保留安全颜色值与语义 CSS 变量；<br>4. 配套 `gen-ui-svg-sanitize.test.ts`：覆盖正常矢量图、语义 CSS 变量、以及 `<script>` / `<foreignObject>` / `onload` / `onclick` / `href="javascript:..."` / `<use href="https://...">` / `url(https://...)` / 畸形 XML 等安全夹具。 |
| `packages/chat-ui/src/gen-ui/gen-ui-svg-visual.tsx`（新建） | 实现 `SvgVisualComp`：<br>1. **插值与清洗顺序**：先对 `props.svg` 中的 `{{expr}}` 做安全求值插值（对替换出的字符串转义 XML 特殊字符 `< > " ' &`，防止表达式结果逃逸属性值或注入标签），再过 `sanitizeInlineSvg`；<br>2. **配色兜底**：在容器上为 `--chart-1..5` 挂接 CSS 变量 fallback（与 `gen-ui-chart.tsx` 默认色板一致），确保消费方尚未配置 `--chart-*` 时图形不失色；<br>3. **可读降级**：清洗或 XML 解析失败时展示轻量诊断提示（含 `title`/`caption`），绝不白屏或把原始标签直接注入 DOM；<br>4. 配套单测覆盖 `Slider` + `{{expr}}` 实时驱动 SVG、非法标签拦截与 `maxHeight` 钳制。 |
| `packages/chat-ui/src/gen-ui/gen-ui-catalog.tsx` | 注册 `SvgVisual: SvgVisualComp` 至 `DEFAULT_GEN_UI_CATALOG`。 |
| `packages/chat-ui/src/gen-ui/gen-ui-card.tsx` | 将 `'SvgVisual'` 加入 `SELF_FRAMED_GEN_UI_TYPES`，消除 `minimal` 壳双边框。 |

---

### Phase 3：`ReactArtifact` 轻壳化与紧凑自适应高度

| 目标文件 | 改动内容 |
|---|---|
| `packages/contracts/src/agent/present-result.ts` | 为 `PresentReactArtifact`（及 `PresentHtmlArtifact` 内联模式可选）增加可选字段：<br>- `chrome?: GenUiChrome`（复用既有 `GEN_UI_CHROME_MODES`，缺省 `'card'` 100% 向后兼容）；<br>- `initialHeight?: number`（有限正数钳制 `64..640`）。<br>同步在 `parsePresentResult` 校验并保留这两个字段（补单测）。 |
| `packages/chat-ui/src/artifacts/artifact-frame.tsx` | 1. 将 `ARTIFACT_HEIGHT_MIN` 从 `120` 降至 `64`，允许矮条交互微件紧贴内容高度渲染；<br>2. `ArtifactFrameProps` 新增可选 `chrome?: GenUiChrome`；<br>3. `buildArtifactDocument` 新增可选 `chrome` 参数，通过既有 `assembleSandboxDocument` 的 `htmlAttrs` 在首帧 `<html>` 注入 `data-chrome="${chrome}"`（仅在白名单值内拼接）——**完全零改动消费方 `onCompile(source, css)` 签名与 Electron IPC**。<br>同步补 `artifact-frame.test.ts` 与 `sandbox-html.test.ts` 断言。 |
| `packages/chat-ui/src/artifacts/react-artifact-card.tsx` | 1. 新增 `chrome?: GenUiChrome` prop（缺省读 `result.chrome ?? 'card'`）；<br>2. **删除 `status === 'ready'` 时常驻占高的 `"交互界面已就绪"` 文本行**（报错态、加载态与待确认请求态仍完整展示不静默）；<br>3. 透传 `chrome={effectiveChrome}` 与 `initialHeight`（`minimal`/`bare` 默认 `result.initialHeight ?? 180`，`card` 保持兼容默认或 `result.initialHeight`）至 `ArtifactFrame`；<br>4. `chrome === 'minimal'`：单行轻量标题 + hover/focus-within 浮现微型图标操作组（源码/导出/重跑），收起底部厚操作栏；<br>5. `chrome === 'bare'`：零外框、零标题栏、仅右上角 hover/focus-within 极简操作组，直接无缝融入正文段落之间；<br>6. 同步更新 `react-artifact-card.test.ts` 与 `packages/chat-ui/README.md` 接口说明。 |

---

## 4. 明确延后至二期按需评估的候选项（本轮不做）

以下两项在本轮刻意暂缓，避免目录膨胀与状态模型碎片化；待 v2 上线观察真实模型行为与用户反馈后再决定是否立项：

1. **独立顶层组件 `Flow` / `ConceptGrid` / `DivergingBar`**：与既有 `Stepper`/`Timeline`/`Diagram`、`Grid + Card`/`FlipCard`、`Chart` 高度重叠，且会挤占宿主紧绷的静态 Prompt 预算。先通过 Phase 2 打磨既有组件 + 引入 `SvgVisual` 观察真实覆盖率。
2. **同消息跨微卡共享状态（`sharedScope` / `MessageGenUiScopeProvider`）**：现有 `ui-context`、单卡 `montree_patch_ui(targetId)`、宽画布展开、知识卡片保存与线程持久化均以单卡为边界；跨卡共享态需要重新定义多卡快照合并与宽画布反向同步契约，投入产出比偏低，当前单卡内 `Segmented`/`Slider + visibleWhen` 已覆盖绝大多数交互场景。

---

## 5. SDK 侧验收门禁与锁步发版

每阶段合并及发版前必须全量跑通（严禁跳过用例或放宽断言）：

```bash
bun run typecheck                  # 全包 tsc --noEmit
bun run lint:ext                   # 原生 ESM 相对导入 .js 后缀门禁
bun run test -- --maxWorkers=2     # 全量单测（含匿名容器 Bug、Card/Stepper、SvgVisual XSS/插值、ReactArtifact chrome/矮高度）
bun run build                      # 五包按拓扑序 tsc -b 构建
bun scripts/publish.ts --check     # 核对五包版本号锁步与拓扑序
```

发版纪律：先提交并推送 `master` 等待 GitHub Actions CI 全绿，再按 `AGENTS.md` 锁步升级五包至目标版本（建议 `0.4.0`）、打 `pkg-v0.4.0` 标签由 `publish.yml` 发布；全部 5 包在 npm 可见后，再切换至 `montree` 主仓按 `montree/docs/internal/gen-ui-v2-host-plan.md` 执行 Phase 4。
