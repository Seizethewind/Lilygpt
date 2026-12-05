export interface McpToolDescriptor {
  serverId: string;
  serverLabel: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  requiresApproval: boolean;
}

export interface McpToolCallOutput {
  serverId: string;
  serverLabel: string;
  toolName: string;
  isError: boolean;
  text: string;
  structuredContent?: unknown;
  raw: Record<string, unknown>;
}

export interface InboundMcpStatusView {
  configured: boolean;
  maskedToken: string;
  source: 'stored' | 'environment' | 'none';
  hasOwnerUid: boolean;
  persistent: boolean;
  updatedAt: string | null;
}

export interface DiscoveredMcpToolBinding {
  qualifiedName: string;
  serverId: string;
  serverLabel: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  requiresApproval: boolean;
}
