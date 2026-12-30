export const CONTRACTS_SCAFFOLD = "contracts" as const;

export * from "./core/result.js";
export * from "./core/errors.js";
export * from "./types/acp.js";
export * from "./constants/acp-agents.js";
export * from "./agent/present-result.js";
export * from "@yitom/genui-core/protocol";
export { buildGenUiToolDescription, GEN_UI_TOOL_DESCRIPTION } from "./agent/gen-ui-tools.js";
export * from "./agent/mcp-app.js";
export * from "./agent/react-artifact-actions.js";
export * from "./agent/component-ui.js";
export * from "./agent/diagram-design.js";
