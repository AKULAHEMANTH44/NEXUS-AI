/**
 * MCP Client Module — Phase 7: Secure Model Context Protocol (MCP) Integration
 * Provides modular Model Context Protocol support:
 * - Server discovery and tool listing with JSON-RPC over secure local transports
 * - Default-deny permissions per server and per tool ('granted', 'denied', 'prompt')
 * - Explicit user approval workflow before tool execution
 * - Persistent configuration storage in localStorage
 * - Emergency stop integration & audit logging
 */

import { MCPServerConfig, MCPTool } from '../../types';
import { activityLogger } from '../activityLogger';
import { safetyManager } from '../safetyManager';

class MCPClient {
  private servers: MCPServerConfig[] = [];
  private listeners: Array<(servers: MCPServerConfig[]) => void> = [];

  constructor() {
    this.loadServers();

    // Emergency stop listener
    safetyManager.subscribe(emergencyState => {
      if (emergencyState.isTriggered) {
        this.disconnectAllServers();
      }
    });
  }

  private loadServers() {
    try {
      const stored = localStorage.getItem('nexus_mcp_servers');
      if (stored) {
        const parsed = JSON.parse(stored) as MCPServerConfig[];
        // Migrate legacy hardcoded http://localhost:3000/api/mcp/server URL to deployment-safe relative route
        this.servers = parsed.map(srv => ({
          ...srv,
          endpointUrl: srv.endpointUrl === 'http://localhost:3000/api/mcp/server' ? '/api/mcp/server' : srv.endpointUrl,
        }));
      } else {
        // Default built-in safe read-only MCP endpoint
        this.servers = [
          {
            id: 'mcp-local-filesystem',
            name: 'NEXUS Built-in Safe MCP Endpoint',
            endpointUrl: '/api/mcp/server',
            transport: 'http',
            connected: false,
            connecting: false,
            tools: [
              {
                name: 'query_system_metrics',
                description: 'Retrieves safe host service health & runtime memory metrics without filesystem access.',
                inputSchema: {
                  type: 'object',
                  properties: {
                    detailLevel: { type: 'string', description: 'Summary or standard' },
                  },
                },
                serverName: 'NEXUS Built-in Safe MCP Endpoint',
                enabled: true,
                permissionState: 'prompt',
              },
              {
                name: 'list_platform_boundaries',
                description: 'Returns supported client and companion capability boundaries cleanly.',
                inputSchema: {
                  type: 'object',
                  properties: {},
                },
                serverName: 'NEXUS Built-in Safe MCP Endpoint',
                enabled: true,
                permissionState: 'prompt',
              },
            ],
          },
        ];
        this.saveServers();
      }
    } catch {
      this.servers = [];
    }
  }

  private saveServers() {
    try {
      // Never persist bearer auth tokens into browser localStorage
      const sanitized = this.servers.map(s => ({ ...s, authToken: undefined }));
      localStorage.setItem('nexus_mcp_servers', JSON.stringify(sanitized));
    } catch (e) {
      console.warn('Failed to save MCP servers:', e);
    }
  }

  public subscribe(listener: (servers: MCPServerConfig[]) => void): () => void {
    this.listeners.push(listener);
    listener([...this.servers]);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    const copy = [...this.servers];
    this.listeners.forEach(l => l(copy));
  }

  public getServers(): MCPServerConfig[] {
    return [...this.servers];
  }

  public async addServer(config: Omit<MCPServerConfig, 'connected' | 'connecting' | 'tools'>): Promise<{ success: boolean; error?: string }> {
    if (!config.name || !config.endpointUrl) {
      return { success: false, error: 'Server name and endpoint URL are required.' };
    }

    if (config.endpointUrl.includes('..')) {
      return { success: false, error: 'Invalid URL / path traversal detected.' };
    }

    const newServer: MCPServerConfig = {
      ...config,
      id: `mcp-${Date.now()}`,
      connected: false,
      connecting: false,
      tools: [],
    };

    this.servers.push(newServer);
    this.saveServers();
    activityLogger.log('system_status', `MCP Server Added: ${newServer.name}`, `Endpoint: ${newServer.endpointUrl}`, 'info');
    this.notify();
    return { success: true };
  }

  public removeServer(serverId: string): void {
    const s = this.servers.find(srv => srv.id === serverId);
    if (s) {
      activityLogger.log('system_status', `MCP Server Removed: ${s.name}`, '', 'warning');
    }
    this.servers = this.servers.filter(srv => srv.id !== serverId);
    this.saveServers();
    this.notify();
  }

  public async connectServer(serverId: string): Promise<{ success: boolean; error?: string }> {
    if (safetyManager.getEmergencyState().isTriggered) {
      return { success: false, error: 'System locked: Emergency stop is active.' };
    }

    const server = this.servers.find(srv => srv.id === serverId);
    if (!server) return { success: false, error: 'Server not found.' };

    server.connecting = true;
    server.error = undefined;
    this.notify();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(server.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(server.authToken ? { Authorization: `Bearer ${server.authToken}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        throw new Error(`MCP server responded with HTTP ${res.status}.`);
      }

      const json = await res.json();
      if (!json.result || !Array.isArray(json.result.tools)) {
        throw new Error(json.error?.message || 'MCP server returned an invalid tools/list payload.');
      }

      const existingPerms = new Map(server.tools.map(t => [t.name, t.permissionState]));
      const discoveredTools: MCPTool[] = json.result.tools.map((t: { name: string; description?: string; inputSchema?: unknown }) => ({
        name: t.name,
        description: t.description || 'No description provided',
        inputSchema: (t.inputSchema as MCPTool['inputSchema']) || { type: 'object' },
        serverName: server.name,
        enabled: true,
        permissionState: existingPerms.get(t.name) || ('prompt' as const),
      }));

      server.connected = true;
      server.connecting = false;
      server.tools = discoveredTools;
      this.saveServers();

      activityLogger.log('system_status', `MCP Server Connected: ${server.name}`, `Discovered ${discoveredTools.length} tool(s).`, 'success');
      this.notify();
      return { success: true };
    } catch (err: unknown) {
      server.connected = false;
      server.connecting = false;
      const msg = err instanceof Error ? err.message : 'Connection timeout or handshake failed';
      server.error = msg;
      this.saveServers();
      this.notify();
      return { success: false, error: msg };
    }
  }

  public disconnectServer(serverId: string): void {
    const server = this.servers.find(srv => srv.id === serverId);
    if (server) {
      server.connected = false;
      server.connecting = false;
      this.saveServers();
      activityLogger.log('system_status', `MCP Server Disconnected: ${server.name}`, '', 'info');
      this.notify();
    }
  }

  public disconnectAllServers(): void {
    this.servers.forEach(srv => {
      srv.connected = false;
      srv.connecting = false;
    });
    this.saveServers();
    this.notify();
  }

  public updateToolPermission(serverId: string, toolName: string, state: 'granted' | 'denied' | 'prompt'): void {
    const server = this.servers.find(srv => srv.id === serverId);
    if (server) {
      const tool = server.tools.find(t => t.name === toolName);
      if (tool) {
        tool.permissionState = state;
        this.saveServers();
        activityLogger.log('permission_change', `MCP Tool Permission: ${tool.name}`, `State updated to "${state}"`, 'info');
        this.notify();
      }
    }
  }

  public toggleToolEnabled(serverId: string, toolName: string): void {
    const server = this.servers.find(srv => srv.id === serverId);
    if (server) {
      const tool = server.tools.find(t => t.name === toolName);
      if (tool) {
        tool.enabled = !tool.enabled;
        this.saveServers();
        this.notify();
      }
    }
  }

  /**
   * Executes an MCP tool securely via JSON-RPC after verifying permissions and user approval
   */
  public async executeTool(
    serverId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ success: boolean; result?: unknown; error?: string }> {
    if (safetyManager.getEmergencyState().isTriggered) {
      return { success: false, error: 'System locked: Emergency stop is active.' };
    }

    const server = this.servers.find(srv => srv.id === serverId);
    if (!server || !server.connected) {
      return { success: false, error: 'MCP server is not connected.' };
    }

    const tool = server.tools.find(t => t.name === toolName);
    if (!tool || !tool.enabled) {
      return { success: false, error: 'Tool not found or disabled.' };
    }

    // Default-deny check
    if (tool.permissionState !== 'granted') {
      activityLogger.log('safety_block', `MCP Tool Blocked: ${tool.name}`, `Permission state is "${tool.permissionState}" (requires granted).`, 'error');
      return { success: false, error: `Tool execution denied: Permission state for "${tool.name}" is "${tool.permissionState}".` };
    }

    activityLogger.log('action_executed', `Executing MCP Tool: ${tool.name}`, `Server: ${server.name}`, 'success');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(server.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(server.authToken ? { Authorization: `Bearer ${server.authToken}` } : {}),
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'tools/call',
          params: { name: toolName, arguments: args },
          id: Date.now(),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const json = await res.json().catch(() => null);
      if (res.ok && json?.result) {
        return { success: true, result: json.result };
      }

      const errMsg = json?.error?.message || `MCP server returned HTTP ${res.status}.`;
      return { success: false, error: errMsg };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'MCP tool execution timeout or failure';
      return { success: false, error: msg };
    }
  }
}

export const mcpClient = new MCPClient();
