/**
 * MCP Hub View — Phase 7: Secure Model Context Protocol (MCP) Integration
 * Polished workspace supporting:
 * - Connected MCP servers & add server configuration
 * - Available tools & JSON-RPC input schema inspection
 * - Tool permission controls (default-deny per server & tool)
 * - Tool execution approval dialog with argument preview
 * - Execution history & output viewer
 * - Connection diagnostics modal trigger
 */

import React, { useState, useEffect } from 'react';
import { MCPServerConfig, MCPTool, EmergencyStopState } from '../types';
import { mcpClient } from '../modules/mcpClient';
import { McpDiagnosticsModal } from '../components/McpDiagnosticsModal';
import { 
  Server, 
  Plus, 
  Trash2, 
  Play, 
  Activity, 
  ShieldCheck, 
  Lock, 
  Unlock, 
  Terminal, 
  CheckCircle2, 
  XCircle, 
  Wrench,
  Send,
  Layers,
  Info
} from 'lucide-react';

interface MCPHubViewProps {
  emergencyState: EmergencyStopState;
}

export const MCPHubView: React.FC<MCPHubViewProps> = ({ emergencyState }) => {
  const [servers, setServers] = useState<MCPServerConfig[]>(mcpClient.getServers());
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);

  // Add Server Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('/api/mcp/server');
  const [newTransport, setNewTransport] = useState<'http' | 'sse' | 'stdio'>('http');
  const [newAuthToken, setNewAuthToken] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Tool Execution Modal State
  const [selectedTool, setSelectedTool] = useState<{ serverId: string; tool: MCPTool } | null>(null);
  const [toolArgsInput, setToolArgsInput] = useState('{}');
  const [executionResult, setExecutionResult] = useState<{ success: boolean; result?: unknown; error?: string } | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  useEffect(() => {
    const unsub = mcpClient.subscribe(updated => {
      setServers(updated);
    });
    return unsub;
  }, []);

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) return;

    setAddError(null);
    const res = await mcpClient.addServer({
      id: `mcp-${Date.now()}`,
      name: newName.trim(),
      endpointUrl: newUrl.trim(),
      transport: newTransport,
      authToken: newAuthToken.trim() || undefined,
    });

    if (res.success) {
      setNewName('');
      setNewUrl('/api/mcp/server');
      setNewAuthToken('');
      setShowAddModal(false);
    } else {
      setAddError(res.error || 'Failed to add server.');
    }
  };

  const handleConnect = async (serverId: string) => {
    if (emergencyState.isTriggered) return;
    await mcpClient.connectServer(serverId);
  };

  const handleDisconnect = (serverId: string) => {
    mcpClient.disconnectServer(serverId);
  };

  const handleRemove = (serverId: string) => {
    mcpClient.removeServer(serverId);
  };

  const handleToggleToolEnabled = (serverId: string, toolName: string) => {
    mcpClient.toggleToolEnabled(serverId, toolName);
  };

  const handlePermissionChange = (serverId: string, toolName: string, state: 'granted' | 'denied' | 'prompt') => {
    mcpClient.updateToolPermission(serverId, toolName, state);
  };

  const handleOpenExecutionModal = (serverId: string, tool: MCPTool) => {
    if (emergencyState.isTriggered || tool.permissionState !== 'granted') return;
    setSelectedTool({ serverId, tool });
    // Populate default args from schema properties
    const defaults: Record<string, unknown> = {};
    if (tool.inputSchema?.properties) {
      Object.keys(tool.inputSchema.properties).forEach(prop => {
        defaults[prop] = '';
      });
    }
    setToolArgsInput(JSON.stringify(defaults, null, 2));
    setExecutionResult(null);
  };

  const handleExecuteTool = async () => {
    if (!selectedTool || isExecuting) return;

    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(toolArgsInput);
    } catch {
      setExecutionResult({ success: false, error: 'Invalid JSON input for tool arguments.' });
      return;
    }

    setIsExecuting(true);
    setExecutionResult(null);

    const res = await mcpClient.executeTool(selectedTool.serverId, selectedTool.tool.name, parsedArgs);
    setExecutionResult(res);
    setIsExecuting(false);
  };

  return (
    <div className="space-y-8">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-white tracking-tight">Secure MCP Hub</h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              Phase 7 Protocol Client
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Standard Model Context Protocol client with default-deny permissions and explicit user approval workflow
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>MCP Diagnostics</span>
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            disabled={emergencyState.isTriggered}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add MCP Server</span>
          </button>
        </div>
      </div>

      {/* Add Server Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl holo-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Connect New MCP Server</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddServer} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Server Display Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="e.g. Local Analytics MCP"
                  required
                  className="w-full px-3 py-2 bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Transport Endpoint URL</label>
                <input
                  type="text"
                  value={newUrl}
                  onChange={e => setNewUrl(e.target.value)}
                  placeholder="/api/mcp/server or http://localhost:3001/mcp"
                  required
                  className="w-full px-3 py-2 bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500 font-mono text-[11px]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Transport Protocol</label>
                <select
                  value={newTransport}
                  onChange={e => setNewTransport(e.target.value as 'http' | 'sse' | 'stdio')}
                  className="w-full px-3 py-2 bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                >
                  <option value="http">JSON-RPC over HTTP (Recommended)</option>
                  <option value="sse">Server-Sent Events (SSE)</option>
                  <option value="stdio">Local Stdio Bridge</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium">Auth Token / Secret (Optional)</label>
                <input
                  type="password"
                  value={newAuthToken}
                  onChange={e => setNewAuthToken(e.target.value)}
                  placeholder="Bearer token if required..."
                  className="w-full px-3 py-2 bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500 font-mono text-[11px]"
                />
              </div>

              {addError && (
                <p className="text-red-400 text-[11px] font-mono">{addError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 text-slate-300 hover:text-white bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg"
                >
                  Add & Connect
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tool Execution Approval Dialog Modal */}
      {selectedTool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl holo-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">Execute MCP Tool: {selectedTool.tool.name}</h3>
              </div>
              <button
                onClick={() => setSelectedTool(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-300">{selectedTool.tool.description}</p>
              <p className="text-[11px] font-mono text-cyan-400">Server: {selectedTool.tool.serverName}</p>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">Input Arguments (JSON):</label>
                <textarea
                  value={toolArgsInput}
                  onChange={e => setToolArgsInput(e.target.value)}
                  rows={4}
                  className="w-full p-3 bg-slate-950 text-cyan-300 font-mono text-xs border border-slate-700 rounded-xl focus:outline-none focus:border-cyan-500"
                />
              </div>

              {executionResult && (
                <div className={`p-3 rounded-xl border text-[11px] font-mono ${
                  executionResult.success
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                    : 'bg-red-950/40 border-red-500/40 text-red-200'
                }`}>
                  <p className="font-semibold mb-1">{executionResult.success ? 'Execution Result:' : 'Execution Error:'}</p>
                  <pre className="whitespace-pre-wrap overflow-x-auto max-h-36">
                    {executionResult.success ? JSON.stringify(executionResult.result, null, 2) : executionResult.error}
                  </pre>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setSelectedTool(null)}
                className="px-3.5 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-800 rounded-lg"
              >
                Close
              </button>
              <button
                onClick={handleExecuteTool}
                disabled={isExecuting}
                className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isExecuting ? 'Executing...' : 'Approve & Execute'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connected Servers List & Tools Grid */}
      <div className="grid grid-cols-1 gap-6">
        {servers.map(server => (
          <div key={server.id} className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-4 holo-border">
            {/* Server Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  server.connected
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}>
                  <Server className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">{server.name}</h3>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {server.transport}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{server.endpointUrl}</p>
                </div>
              </div>

              {/* Server Actions */}
              <div className="flex items-center gap-2">
                {server.connected ? (
                  <button
                    onClick={() => handleDisconnect(server.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect(server.id)}
                    disabled={server.connecting || emergencyState.isTriggered}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{server.connecting ? 'Connecting...' : 'Connect Server'}</span>
                  </button>
                )}

                <button
                  onClick={() => handleRemove(server.id)}
                  className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors"
                  title="Remove server configuration"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {server.error && (
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-xs text-red-300">
                <span className="font-semibold">Connection Error: </span> {server.error}
              </div>
            )}

            {/* Discovered Tools Table */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Discovered MCP Tools ({server.tools.length})
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono">Default-deny permission policy</span>
              </div>

              {server.tools.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {server.tools.map(tool => (
                    <div
                      key={tool.name}
                      className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono font-bold text-white">{tool.name}</span>
                          <span
                            className={`text-[10px] font-mono uppercase px-1.5 py-0.2 rounded border ${
                              tool.permissionState === 'granted'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : tool.permissionState === 'denied'
                                ? 'bg-red-500/20 text-red-400 border-red-500/40'
                                : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                            }`}
                          >
                            {tool.permissionState}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">{tool.description}</p>
                      </div>

                      {/* Tool Permissions & Execution Action */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800 gap-2">
                        <div className="flex items-center gap-1">
                          {(['granted', 'prompt', 'denied'] as const).map(state => (
                            <button
                              key={state}
                              onClick={() => handlePermissionChange(server.id, tool.name, state)}
                              className={`px-2 py-1 text-[10px] font-mono uppercase rounded transition-colors border ${
                                tool.permissionState === state
                                  ? state === 'granted'
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 font-semibold'
                                    : state === 'prompt'
                                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 font-semibold'
                                    : 'bg-red-500/20 text-red-400 border-red-500/50 font-semibold'
                                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                              }`}
                            >
                              {state}
                            </button>
                          ))}
                        </div>

                        <button
                          onClick={() => handleOpenExecutionModal(server.id, tool)}
                          disabled={!server.connected || tool.permissionState !== 'granted' || emergencyState.isTriggered}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded-lg transition-colors flex items-center gap-1 shrink-0 shadow-sm"
                          title={tool.permissionState !== 'granted' ? 'Tool requires "granted" permission state to execute' : ''}
                        >
                          <Play className="w-3 h-3 fill-slate-950" />
                          <span>Execute</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center rounded-xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs">
                  {server.connected ? 'No tools discovered on this server.' : 'Connect server to discover available tools.'}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Phase 7 Automated MCP Diagnostics Modal */}
      <McpDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
