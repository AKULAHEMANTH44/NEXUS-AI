/**
 * Conversation Manager Module — Phase 2: Local AI Brain
 * Coordinates:
 * - Multi-turn conversational sessions in IndexedDB
 * - Streaming message pipeline
 * - Long-term memory retrieval and prompt augmentation
 * - Voice playback synthesis integration
 * - Stop generation controls
 */

import { ConversationMessage, ConversationSession, MemoryItem, RetrievalMatch, RoutingTaskType } from '../../types';
import { indexedDBManager } from '../indexedDB';
import { localAIManager } from '../localAIManager';
import { voiceEngine } from '../voiceEngine';
import { activityLogger } from '../activityLogger';
import { taskPlanner } from '../taskPlanner';
import { safetyManager } from '../safetyManager';
import { localMemory } from '../localMemory';

class ConversationManager {
  private activeSession: ConversationSession | null = null;
  private currentMessages: ConversationMessage[] = [];
  private isStreaming: boolean = false;
  private streamingText: string = '';

  private listeners: Array<() => void> = [];

  constructor() {
    this.init();

    // Hook interruption: abort in-flight LLM generation immediately if user interrupts speech
    voiceEngine.subscribeInterrupted(() => {
      if (this.isStreaming) {
        this.stopGeneration();
      }
    });
  }

  public async init(): Promise<void> {
    try {
      const sessions = await indexedDBManager.getSessions();
      if (sessions.length > 0) {
        this.activeSession = sessions[0];
        this.currentMessages = await indexedDBManager.getMessages(sessions[0].id);
      } else {
        // Create initial session
        const status = localAIManager.getStatus();
        const newSession = await indexedDBManager.createSession(
          'General Intelligence Session',
          status.modelName
        );
        this.activeSession = newSession;
        this.currentMessages = [];
      }
      this.notify();
    } catch (err) {
      console.warn('Conversation manager init failed:', err);
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l());
  }

  public getActiveSession(): ConversationSession | null {
    return this.activeSession;
  }

  public getMessages(): ConversationMessage[] {
    return [...this.currentMessages];
  }

  public getIsStreaming(): boolean {
    return this.isStreaming;
  }

  public getStreamingText(): string {
    return this.streamingText;
  }

  /**
   * Switches to an existing session
   */
  public async selectSession(sessionId: string): Promise<void> {
    if (this.isStreaming) {
      this.stopGeneration();
    }
    const session = await indexedDBManager.getSession(sessionId);
    if (session) {
      this.activeSession = session;
      this.currentMessages = await indexedDBManager.getMessages(sessionId);
      this.notify();
    }
  }

  /**
   * Creates a new session and sets it as active
   */
  public async createNewSession(title?: string): Promise<ConversationSession> {
    if (this.isStreaming) {
      this.stopGeneration();
    }
    const status = localAIManager.getStatus();
    const session = await indexedDBManager.createSession(
      title || 'New Conversation',
      status.modelName
    );
    this.activeSession = session;
    this.currentMessages = [];
    this.notify();
    return session;
  }

  /**
   * Deletes a session and switches to the next available or creates one
   */
  public async deleteSession(sessionId: string): Promise<void> {
    if (this.isStreaming && this.activeSession?.id === sessionId) {
      this.stopGeneration();
    }
    await indexedDBManager.deleteSession(sessionId);
    const sessions = await indexedDBManager.getSessions();
    if (sessions.length > 0) {
      await this.selectSession(sessions[0].id);
    } else {
      await this.createNewSession('New Conversation');
    }
  }

  /**
   * Renames the active session
   */
  public async renameSession(sessionId: string, newTitle: string): Promise<void> {
    await indexedDBManager.updateSession(sessionId, { title: newTitle.trim() });
    if (this.activeSession?.id === sessionId) {
      this.activeSession.title = newTitle.trim();
      this.notify();
    }
  }

  /**
   * Clears messages in the active session
   */
  public async clearActiveSessionMessages(): Promise<void> {
    if (!this.activeSession) return;
    if (this.isStreaming) {
      this.stopGeneration();
    }
    const msgs = [...this.currentMessages];
    for (const m of msgs) {
      await indexedDBManager.deleteMessage(m.id);
    }
    await indexedDBManager.updateSession(this.activeSession.id, { messageCount: 0 });
    this.currentMessages = [];
    this.notify();
  }

  /**
   * Aborts active token streaming
   */
  public stopGeneration(): void {
    if (this.isStreaming) {
      localAIManager.abortGeneration();
      this.isStreaming = false;
      this.streamingText = '';
      this.notify();
    }
  }

  private inferTaskType(prompt: string): RoutingTaskType {
    const lower = prompt.toLowerCase();
    if (/\b(code|typescript|javascript|python|function|debug|refactor|compile|sql|regex)\b/.test(lower)) {
      return 'coding';
    }
    if (/\b(plan|steps|decompose|workflow|roadmap|schedule|architecture)\b/.test(lower)) {
      return 'structured_planning';
    }
    if (/\b(summarize|summary|tl;dr|condense|key points)\b/.test(lower)) {
      return 'summarization';
    }
    if (/\b(why|analyze|compare|reason|tradeoff|evaluate|solve|proof)\b/.test(lower)) {
      return 'reasoning';
    }
    return 'general';
  }

  /**
   * Sends a user message, retrieves attributed local context, routes to compatible local model,
   * streams multi-turn response, stores to IndexedDB, and optionally synthesizes speech.
   */
  public async sendMessage(
    userText: string,
    options?: {
      speakResponse?: boolean;
      taskType?: RoutingTaskType;
      preferredModel?: string;
      onToken?: (delta: string, full: string) => void;
    }
  ): Promise<ConversationMessage | null> {
    const cleanPrompt = userText.trim();
    if (!cleanPrompt || this.isStreaming) return null;

    if (safetyManager.getEmergencyState().isTriggered) {
      throw new Error('SYSTEM LOCKED: Emergency stop is active.');
    }

    if (!this.activeSession) {
      await this.init();
    }
    const sessionId = this.activeSession!.id;
    const taskType = options?.taskType || this.inferTaskType(cleanPrompt);

    // 1. Create and persist user message
    const userMessage: ConversationMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sessionId,
      role: 'user',
      content: cleanPrompt,
      timestamp: Date.now(),
      taskType,
    };

    this.currentMessages.push(userMessage);
    await indexedDBManager.addMessage(userMessage);
    activityLogger.log('query', 'Local AI Conversation Query', cleanPrompt);
    this.notify();

    // 2. Hybrid retrieval from user facts, user-selected documents, and past conversation
    const retrievedMatches: RetrievalMatch[] = await indexedDBManager.searchKnowledge(cleanPrompt, 5, {
      excludeSessionId: sessionId,
    });

    // 3. Build multi-turn context with clear attribution separation
    const historyPayload = this.currentMessages.map(m => ({
      role: m.role,
      content: m.content,
    }));

    if (retrievedMatches.length > 0) {
      const userProvided = retrievedMatches.filter(r => r.provenance === 'user_provided');
      const aiGenerated = retrievedMatches.filter(r => r.provenance === 'ai_generated');

      const sections: string[] = [];
      if (userProvided.length > 0) {
        sections.push(
          'USER-PROVIDED FACTS & INDEXED DOCUMENTS (Primary Trusted Local Grounding):\n' +
            userProvided
              .map(r => `- [Source: ${r.sourceLabel}]: ${r.content}`)
              .join('\n')
        );
      }
      if (aiGenerated.length > 0) {
        sections.push(
          'PRIOR AI-GENERATED NOTES (Secondary Unverified Context):\n' +
            aiGenerated
              .map(r => `- [Source: ${r.sourceLabel}]: ${r.content}`)
              .join('\n')
        );
      }

      historyPayload.splice(historyPayload.length - 1, 0, {
        role: 'system',
        content: `Retrieved Local Knowledge:\n${sections.join('\n\n')}`,
      });
    }

    // 4. Create pending assistant message placeholder
    const route = localAIManager.routeTask(taskType, options?.preferredModel);
    const assistantMessageId = `msg-${Date.now() + 1}-${Math.random().toString(36).substring(2, 6)}`;
    const assistantMessage: ConversationMessage = {
      id: assistantMessageId,
      sessionId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      model: route.selectedModel || localAIManager.getStatus().modelName,
      isStreaming: true,
      sources: retrievedMatches.length > 0 ? retrievedMatches : undefined,
      routingReason: route.reason,
      taskType,
    };

    this.isStreaming = true;
    this.streamingText = '';
    this.currentMessages.push(assistantMessage);
    this.notify();

    const prefs = localMemory.getPreferences();
    const useSentenceStreaming = !!(options?.speakResponse && prefs.sentenceStreaming);

    if (useSentenceStreaming) {
      voiceEngine.clearSentenceQueue();
    }

    try {
      const result = await localAIManager.streamChat(historyPayload, {
        model: options?.preferredModel,
        taskType,
        retrievedSourcesCount: retrievedMatches.length,
        onToken: (token, accumulated) => {
          this.streamingText = accumulated;
          assistantMessage.content = accumulated;
          options?.onToken?.(token, accumulated);

          if (useSentenceStreaming && !voiceEngine.isInterrupted()) {
            voiceEngine.feedStreamToken(token, false);
          }
          this.notify();
        },
      });

      assistantMessage.content = result.text;
      assistantMessage.latencyMs = result.latencyMs;
      assistantMessage.tokenCount = result.text.split(/\s+/).length;
      assistantMessage.model = result.model;
      assistantMessage.routingReason = result.routingDecision?.reason || route.reason;
      assistantMessage.isStreaming = false;

      // Save assistant message to IndexedDB
      await indexedDBManager.addMessage(assistantMessage);
      activityLogger.log(
        'model_inference',
        `Inference Completed: ${result.model} (${taskType})`,
        `${assistantMessage.tokenCount} tokens (${result.tokensPerSecond} tok/s) in ${result.latencyMs}ms. Sources attached: ${retrievedMatches.length}.`,
        'success'
      );

      // Check if user requested an autonomous task or workflow
      this.checkAndPlanTask(cleanPrompt, result.text);

      // Finalize voice speech
      if (useSentenceStreaming) {
        voiceEngine.feedStreamToken('', true);
      } else if (options?.speakResponse && result.text && !voiceEngine.isInterrupted()) {
        voiceEngine.speak(result.text);
      }

      return assistantMessage;
    } catch (err: unknown) {
      if (voiceEngine.isInterrupted()) {
        assistantMessage.content = (assistantMessage.content ? assistantMessage.content + ' ' : '') + '[Generation interrupted by user]';
        assistantMessage.isStreaming = false;
        await indexedDBManager.addMessage(assistantMessage);
        return assistantMessage;
      }

      const errorText = err instanceof Error ? err.message : 'Inference error';
      assistantMessage.content = `[ERROR]: ${errorText}`;
      assistantMessage.error = errorText;
      assistantMessage.isStreaming = false;
      await indexedDBManager.addMessage(assistantMessage);
      throw err;
    } finally {
      this.isStreaming = false;
      this.streamingText = '';
      this.notify();
    }
  }

  /**
   * Helper to detect and load tasks if the conversation resulted in a multi-step routine
   */
  private checkAndPlanTask(userPrompt: string, responseText: string) {
    const lower = userPrompt.toLowerCase();
    if (lower.includes('plan task') || lower.includes('create workflow') || lower.includes('organize') || lower.includes('diagnostic')) {
      taskPlanner.planTask(
        `Task: ${userPrompt.slice(0, 36)}`,
        `Planned by local AI model (${this.activeSession?.modelUsed})`,
        'productivity',
        [
          {
            id: `step-${Date.now()}-1`,
            label: `Verify system preconditions for "${userPrompt.slice(0, 30)}"`,
            command: 'sys.verifyPreconditions()',
            actionType: 'read_memory',
            status: 'pending',
            riskLevel: 'low',
            dryRunPreview: 'Audit sandbox constraints and local dependencies.',
            requiresUserConfirmation: false,
          },
          {
            id: `step-${Date.now()}-2`,
            label: 'Execute dry-run preview',
            command: 'sys.executeDryRun()',
            actionType: 'system_command',
            status: 'pending',
            riskLevel: 'medium',
            dryRunPreview: 'Simulate workflow logic in local sandbox.',
            requiresUserConfirmation: true,
          },
        ],
        'medium'
      );
    }
  }

  /**
   * Deletes a single message
   */
  public async deleteMessage(messageId: string): Promise<void> {
    await indexedDBManager.deleteMessage(messageId);
    this.currentMessages = this.currentMessages.filter(m => m.id !== messageId);
    if (this.activeSession) {
      this.activeSession.messageCount = Math.max(0, this.currentMessages.length);
      await indexedDBManager.updateSession(this.activeSession.id, {
        messageCount: this.activeSession.messageCount,
      });
    }
    this.notify();
  }

  /**
   * Saves a long-term memory fact to IndexedDB
   */
  public async saveFact(key: string, content: string, category: MemoryItem['category'] = 'fact'): Promise<MemoryItem> {
    const memory = await indexedDBManager.saveMemory(key, content, category);
    activityLogger.log('task_planned', `Memory Fact Stored: "${key}"`, content, 'info');
    return memory;
  }
}

export const conversationManager = new ConversationManager();
