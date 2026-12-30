import { buildGenUiToolDescription as describeTool, type GenUiCatalogComponentMeta } from '@yitom/genui-core'

/** The reference fence is specific to the chat message transport. */
export function buildGenUiToolDescription(extraComponents?: readonly GenUiCatalogComponentMeta[]) {
  return describeTool(extraComponents) + '\n调用成功后可用 ```montree-present 围栏（正文只写返回的 id）在正文段落间引用卡片。'
}

export const GEN_UI_TOOL_DESCRIPTION = buildGenUiToolDescription()
