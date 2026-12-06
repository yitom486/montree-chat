# @yitom/chat-session

聊天会话绑定层：让外部 App **对接 ACP 客户端直接工作**，业务代码只调聊天组件与 ports。

## 归属

- `session/`：线程/审批/模型配置状态（纯 TS + React 绑定；Electron/宿主 store/API 零依赖，经 ports 注入）。
  - `session/types.ts`：`ChatThread`（id/hostThreadId/runtimeId/title/feed；可选 `hostThreadId` 随快照持久化关联）、`ChatPendingPermission`（`requestId: string | number`，兼容字符串与数字型审批 ID）、`ChatModelConfig`、`ChatStoragePort` + `ChatTransportPort`。
  - `session/store.ts`：`createChatSessionStore({ createId/now/storage/transport/initialRuntimeId })`，全部 feed 变更经 core `applyChatEvent`；`requestPermission` 单槽覆盖 + toolCall 落时间线，`clearPermission(requestId?)` 对齐 requestId 守卫，`setConnectionStatus` 对齐 `disconnected`/`error` 清 pending。
    - `dispatchFeedEvent(threadId, event)`：显式线程目标的完整 `ChatFeedEvent` 通用写入；未知/空目标不建线程不回退 active，顶层畸形载荷及未知事件类型丢弃，no-op 不落盘不通知。
    - `transformThreadMessages(updater, threadId?)`：宿主业务消息变换通用入口，在目标线程 `feed.messages` 上执行纯变换并落盘通知，供宿主维护领域扩展状态而无需污染通用接口。
    - `ensureHostThread(hostThreadId, runtimeId?, activate?)` 复用持久关联，后台补建不改变 active；`reconcileHostThreads(threads, activeHostThreadId)` 在启动/宿主恢复时迁入权威历史；`clearActiveThread()` 清空当前线程消息并重置标题。
  - `session/turn-controller.ts`：`createChatTurnController` 负责 prepare/execute/result 异步编排；发送与取消独立单 flight，支持身份检查与旧锁防串解。
  - `session/use-chat-session.ts`：`useChatSessionStore`（`useSyncExternalStore`）/ `useActiveThread` / `useChatActions`（`sendText` 先本地 `appendUser + beginReply` 再调用 `transport.sendText`；transport 缺省仅本地落子不抛错）。
- `ingest/`：ACP 事件 → core `ChatFeedEvent` 归一化 + 审批 ingest + 意图分类。
  - `ingest/acp-events.ts`：`mapSessionUpdate`（基于 `@agentclientprotocol/sdk` 的 `SessionUpdate` 穷尽分支 + `AssertSdkCovered` 编译期守卫）、`mapPermissionRequest`（兼容 `string | number` `requestId`，以及 `toolCallId/tool_call_id/id`、`optionId/id`、`name/title`）、`mapConnectionStatus`。
  - `ingest/acp-update-intent.ts`：`classifyAcpUpdate`、`normalizeUsageUpdate` 与对应类型，统一标准事件、usage 和显式厂商扩展的分类。
- `config/`：`acp-config-preferences`、`acp-config-menu` 与 `acp-model-thinking`（配置项偏好与思考档纯逻辑）。
- `panel/`：`<ChatPanel>` 与 `<ChatComposer>`（由 `@yitom/chat-ui` 件组装的最小可跑面板；布局壳由应用自备）。
  - `panel/ChatPanel.tsx`：支持 `store`、`theme`、`runtimes`、`thoughtOptions`、`className`、`headerTitle`、`statusBadge`、`headerActions`、`commands`、`onSteer`、`placeholder`、`onRuntimeChange`、`onGenerativeSubmit`、`onEditMessage`、`promotePlan`、`onPlanStepAction`、`onPlanSelectTool`、`onPlanSelectArtifact` 与全部通用渲染槽（`renderBusinessResult`、`renderPlanCard`、`renderToolOverride`、`renderToolFailureGuide`、`renderMessageExtras`、`renderAssistantBody`、`getCopyText`、`isPromotedMessage`）。
  - `panel/ChatComposer.tsx`：复用 `@yitom/chat-ui` 的 `ChatComposer` 受控守卫与草稿清空语义，支持 `commands` 与运行中 `onSteer` 中途引导。

## 用法

```tsx
import { createChatSessionStore, ChatPanel } from '@yitom/chat-session'

const store = createChatSessionStore({ transport }) // 宿主注入 ACP 传输端口
<ChatPanel store={store} runtimes={[{ id: 'codex-acp', name: 'Codex' }]} />
```

## 门禁与协议对齐

- 本包与 `chat-ui` 是工作区内仅有的两个允许依赖 `react` 的包，peer 要求 `react`/`react-dom` `^19.2.0`。
- 禁 `electron` / `node:` / `@/`；`@agentclientprotocol/sdk` 仅用于协议类型与解析，不直连子进程。
- 所有 `session/update` 识别以 `@agentclientprotocol/sdk` 的 `SessionUpdate` 联合类型为唯一真源；新增协议成员未覆盖时由 `AssertSdkCovered` 在编译期报错。
