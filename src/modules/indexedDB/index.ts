/**
 * IndexedDB Local Memory Module
 * Provides private, persistent, offline local storage for:
 * - Conversation sessions
 * - Multi-turn conversation messages
 * - Structured long-term semantic memory items
 * Zero cloud transmission. User-controlled deletion.
 */

import {
  ConversationMessage,
  ConversationSession,
  DocumentChunk,
  IndexedDocument,
  MemoryItem,
  RetrievalMatch,
} from '../../types';

const DB_NAME = 'nexus_local_brain_db';
const DB_VERSION = 2;

const ALLOWED_TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'ts',
  'tsx',
  'js',
  'jsx',
  'py',
  'html',
  'css',
  'log',
  'yaml',
  'yml',
  'xml',
  'sql',
]);

class IndexedDBManager {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private async getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !('indexedDB' in window)) {
        reject(new Error('IndexedDB is not supported in this environment.'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = event => {
        const db = (event.target as IDBOpenDBRequest).result;

        // 1. Sessions store
        if (!db.objectStoreNames.contains('sessions')) {
          const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
          sessionStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        // 2. Messages store
        if (!db.objectStoreNames.contains('messages')) {
          const messageStore = db.createObjectStore('messages', { keyPath: 'id' });
          messageStore.createIndex('sessionId', 'sessionId', { unique: false });
          messageStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        // 3. Long-term Memories store
        if (!db.objectStoreNames.contains('memories')) {
          const memoryStore = db.createObjectStore('memories', { keyPath: 'id' });
          memoryStore.createIndex('key', 'key', { unique: false });
          memoryStore.createIndex('category', 'category', { unique: false });
          memoryStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // 4. Phase 8: User-Selected Documents store
        if (!db.objectStoreNames.contains('documents')) {
          const docStore = db.createObjectStore('documents', { keyPath: 'id' });
          docStore.createIndex('createdAt', 'createdAt', { unique: false });
          docStore.createIndex('fileName', 'fileName', { unique: false });
        }

        // 5. Phase 8: Document Chunks store
        if (!db.objectStoreNames.contains('documentChunks')) {
          const chunkStore = db.createObjectStore('documentChunks', { keyPath: 'id' });
          chunkStore.createIndex('documentId', 'documentId', { unique: false });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error);
      };
    });

    return this.dbPromise;
  }

  // ==========================================
  // SESSION MANAGEMENT
  // ==========================================

  public async getSessions(): Promise<ConversationSession[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('sessions', 'readonly');
        const store = tx.objectStore('sessions');
        const index = store.index('updatedAt');
        const request = index.getAll();

        request.onsuccess = () => {
          // Sort descending (most recently updated first)
          const results = (request.result || []) as ConversationSession[];
          results.sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(results);
        };
        request.onerror = () => reject(request.error);
      });
    } catch {
      return [];
    }
  }

  public async getSession(id: string): Promise<ConversationSession | null> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('sessions', 'readonly');
        const store = tx.objectStore('sessions');
        const request = store.get(id);

        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return null;
    }
  }

  public async createSession(
    title: string = 'New Conversation',
    modelUsed: string = 'llama3',
    systemPrompt?: string
  ): Promise<ConversationSession> {
    const session: ConversationSession = {
      id: `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      modelUsed,
      messageCount: 0,
      systemPrompt,
    };

    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('sessions', 'readwrite');
        const store = tx.objectStore('sessions');
        const req = store.add(session);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Failed to save session to IndexedDB:', err);
    }

    return session;
  }

  public async updateSession(id: string, updates: Partial<ConversationSession>): Promise<void> {
    try {
      const db = await this.getDB();
      const session = await this.getSession(id);
      if (!session) return;

      const updated = {
        ...session,
        ...updates,
        updatedAt: Date.now(),
      };

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('sessions', 'readwrite');
        const store = tx.objectStore('sessions');
        const req = store.put(updated);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Failed to update session:', err);
    }
  }

  public async deleteSession(id: string): Promise<void> {
    try {
      const db = await this.getDB();
      // 1. Delete all messages for this session
      const messages = await this.getMessages(id);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['sessions', 'messages'], 'readwrite');
        const sessionStore = tx.objectStore('sessions');
        const messageStore = tx.objectStore('messages');

        sessionStore.delete(id);
        messages.forEach(m => messageStore.delete(m.id));

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to delete session:', err);
    }
  }

  public async clearAllSessions(): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['sessions', 'messages'], 'readwrite');
        tx.objectStore('sessions').clear();
        tx.objectStore('messages').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to clear all sessions:', err);
    }
  }

  // ==========================================
  // MESSAGE MANAGEMENT
  // ==========================================

  public async addMessage(message: ConversationMessage): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['messages', 'sessions'], 'readwrite');
        const messageStore = tx.objectStore('messages');
        const sessionStore = tx.objectStore('sessions');

        messageStore.add(message);

        // Update session's updatedAt and increment messageCount
        const sessionReq = sessionStore.get(message.sessionId);
        sessionReq.onsuccess = () => {
          const session = sessionReq.result as ConversationSession | undefined;
          if (session) {
            session.updatedAt = message.timestamp;
            session.messageCount = (session.messageCount || 0) + 1;
            // Auto-title session from first user message if default title
            if (session.messageCount === 1 && message.role === 'user' && session.title === 'New Conversation') {
              session.title = message.content.slice(0, 36) + (message.content.length > 36 ? '...' : '');
            }
            sessionStore.put(session);
          }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to add message to IndexedDB:', err);
    }
  }

  public async updateMessage(id: string, updates: Partial<ConversationMessage>): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('messages', 'readwrite');
        const store = tx.objectStore('messages');
        const getReq = store.get(id);

        getReq.onsuccess = () => {
          const existing = getReq.result as ConversationMessage | undefined;
          if (existing) {
            const updated = { ...existing, ...updates };
            store.put(updated);
          }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to update message:', err);
    }
  }

  public async getMessages(sessionId: string): Promise<ConversationMessage[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('messages', 'readonly');
        const store = tx.objectStore('messages');
        const index = store.index('sessionId');
        const request = index.getAll(sessionId);

        request.onsuccess = () => {
          const messages = (request.result || []) as ConversationMessage[];
          messages.sort((a, b) => a.timestamp - b.timestamp);
          resolve(messages);
        };
        request.onerror = () => reject(request.error);
      });
    } catch {
      return [];
    }
  }

  public async deleteMessage(id: string): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('messages', 'readwrite');
        const req = tx.objectStore('messages').delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Failed to delete message:', err);
    }
  }

  // ==========================================
  // LONG-TERM MEMORY & CONTEXT RETRIEVAL
  // ==========================================

  public async saveMemory(
    key: string,
    content: string,
    category: MemoryItem['category'] = 'general'
  ): Promise<MemoryItem> {
    const memory: MemoryItem = {
      id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      key: key.trim().toLowerCase(),
      content: content.trim(),
      category,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('memories', 'readwrite');
        const store = tx.objectStore('memories');
        const req = store.put(memory);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Failed to save memory to IndexedDB:', err);
    }

    return memory;
  }

  public async getMemories(): Promise<MemoryItem[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('memories', 'readonly');
        const store = tx.objectStore('memories');
        const req = store.getAll();

        req.onsuccess = () => {
          const list = (req.result || []) as MemoryItem[];
          list.sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(list);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  public async deleteMemory(id: string): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('memories', 'readwrite');
        const req = tx.objectStore('memories').delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Failed to delete memory:', err);
    }
  }

  public async searchMemories(query: string): Promise<MemoryItem[]> {
    const memories = await this.getMemories();
    const q = query.toLowerCase().trim();
    if (!q) return memories;
    return memories.filter(
      m => m.key.includes(q) || m.content.toLowerCase().includes(q)
    );
  }

  /**
   * Retrieves memories that may be relevant to an incoming prompt
   */
  public async getRelevantMemories(prompt: string): Promise<MemoryItem[]> {
    const memories = await this.getMemories();
    if (memories.length === 0) return [];

    const promptWords = prompt.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const scored = memories.map(m => {
      let score = 0;
      const memText = (m.key + ' ' + m.content).toLowerCase();
      promptWords.forEach(w => {
        if (memText.includes(w)) score += 1;
      });
      return { memory: m, score };
    });

    return scored
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(item => item.memory);
  }

  // ==========================================
  // PHASE 8: USER-SELECTED DOCUMENT INDEXING & HYBRID KNOWLEDGE RETRIEVAL
  // ==========================================

  private extractKeywords(text: string): string[] {
    const stopWords = new Set([
      'this', 'that', 'with', 'from', 'have', 'they', 'will', 'would', 'there',
      'their', 'what', 'about', 'which', 'when', 'make', 'like', 'time', 'just',
      'know', 'take', 'into', 'year', 'your', 'some', 'could', 'them', 'than',
      'then', 'look', 'only', 'come', 'over', 'also', 'after', 'use', 'how',
    ]);
    const tokens = text
      .toLowerCase()
      .split(/[^a-z0-9_.-]+/)
      .map(t => t.trim())
      .filter(t => t.length >= 2 && !stopWords.has(t));
    return Array.from(new Set(tokens)).slice(0, 60);
  }

  private chunkDocumentText(text: string, chunkSize: number = 650, overlap: number = 100): string[] {
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];
    if (normalized.length <= chunkSize) return [normalized];

    const chunks: string[] = [];
    let cursor = 0;
    while (cursor < normalized.length) {
      let end = Math.min(normalized.length, cursor + chunkSize);
      if (end < normalized.length) {
        const lastNewline = normalized.lastIndexOf('\n', end);
        const lastSpace = normalized.lastIndexOf(' ', end);
        if (lastNewline > cursor + chunkSize * 0.5) {
          end = lastNewline;
        } else if (lastSpace > cursor + chunkSize * 0.5) {
          end = lastSpace;
        }
      }
      const slice = normalized.slice(cursor, end).trim();
      if (slice) chunks.push(slice);
      if (end >= normalized.length) break;
      cursor = Math.max(cursor + 1, end - overlap);
    }
    return chunks;
  }

  /**
   * Indexes an explicitly user-selected text/code/markdown file into IndexedDB.
   * Never scans user folders or drives automatically.
   */
  public async indexUserDocument(
    input: File | { name: string; type?: string; size?: number; content: string }
  ): Promise<IndexedDocument> {
    let fileName: string;
    let mimeType: string;
    let sizeBytes: number;
    let rawContent: string;

    if ('content' in input) {
      fileName = input.name;
      mimeType = input.type || 'text/plain';
      rawContent = input.content;
      sizeBytes = input.size ?? new Blob([rawContent]).size;
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      if (!ALLOWED_TEXT_EXTENSIONS.has(ext) && !mimeType.startsWith('text/')) {
        throw new Error(
          `Unsupported document format "${fileName}". Supported formats: ${Array.from(ALLOWED_TEXT_EXTENSIONS).join(', ')}.`
        );
      }
    } else {
      fileName = input.name;
      mimeType = input.type || 'text/plain';
      sizeBytes = input.size;
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      if (!ALLOWED_TEXT_EXTENSIONS.has(ext) && !mimeType.startsWith('text/')) {
        throw new Error(
          `Unsupported document format "${fileName}". Supported formats: ${Array.from(ALLOWED_TEXT_EXTENSIONS).join(', ')}.`
        );
      }
      if (sizeBytes > 5 * 1024 * 1024) {
        throw new Error(`Document "${fileName}" exceeds the 5 MB browser indexing limit.`);
      }
      rawContent = await input.text();
    }

    const cleanContent = rawContent.trim();
    if (!cleanContent) {
      throw new Error(`Document "${fileName}" is empty and cannot be indexed.`);
    }

    const textChunks = this.chunkDocumentText(cleanContent);
    const now = Date.now();
    const docId = `doc-${now}-${Math.random().toString(36).substring(2, 7)}`;

    const docRecord: IndexedDocument = {
      id: docId,
      title: fileName.replace(/\.[^/.]+$/, '') || fileName,
      fileName,
      mimeType,
      sizeBytes,
      charCount: cleanContent.length,
      chunkCount: textChunks.length,
      sourceType: 'user_document',
      createdAt: now,
      updatedAt: now,
    };

    const chunkRecords: DocumentChunk[] = textChunks.map((chunkText, idx) => ({
      id: `${docId}-chunk-${idx}`,
      documentId: docId,
      documentTitle: fileName,
      chunkIndex: idx,
      content: chunkText,
      keywords: this.extractKeywords(chunkText),
      createdAt: now,
    }));

    const db = await this.getDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['documents', 'documentChunks'], 'readwrite');
      const docStore = tx.objectStore('documents');
      const chunkStore = tx.objectStore('documentChunks');

      docStore.put(docRecord);
      chunkRecords.forEach(c => chunkStore.put(c));

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return docRecord;
  }

  public async getDocuments(): Promise<IndexedDocument[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('documents', 'readonly');
        const store = tx.objectStore('documents');
        const req = store.getAll();
        req.onsuccess = () => {
          const docs = (req.result || []) as IndexedDocument[];
          docs.sort((a, b) => b.createdAt - a.createdAt);
          resolve(docs);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  public async getAllDocumentChunks(): Promise<DocumentChunk[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('documentChunks', 'readonly');
        const req = tx.objectStore('documentChunks').getAll();
        req.onsuccess = () => resolve((req.result || []) as DocumentChunk[]);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  public async deleteDocument(documentId: string): Promise<void> {
    try {
      const db = await this.getDB();
      const chunks = await this.getAllDocumentChunks();
      const matchingChunks = chunks.filter(c => c.documentId === documentId);

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['documents', 'documentChunks'], 'readwrite');
        tx.objectStore('documents').delete(documentId);
        const chunkStore = tx.objectStore('documentChunks');
        matchingChunks.forEach(c => chunkStore.delete(c.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to delete indexed document:', err);
    }
  }

  public async clearAllDocuments(): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['documents', 'documentChunks'], 'readwrite');
        tx.objectStore('documents').clear();
        tx.objectStore('documentChunks').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to clear indexed documents:', err);
    }
  }

  private async getAllMessages(): Promise<ConversationMessage[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('messages', 'readonly');
        const req = tx.objectStore('messages').getAll();
        req.onsuccess = () => resolve((req.result || []) as ConversationMessage[]);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  /**
   * Local hybrid retrieval across:
   * 1. User facts/memories (user_provided)
   * 2. User-selected indexed documents (user_provided)
   * 3. Past conversation turns (distinguishing user_provided vs ai_generated)
   */
  public async searchKnowledge(
    query: string,
    limit: number = 6,
    options?: { excludeSessionId?: string }
  ): Promise<RetrievalMatch[]> {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return [];

    const queryTokens = this.extractKeywords(cleanQuery);
    if (queryTokens.length === 0) {
      queryTokens.push(...cleanQuery.split(/\s+/).filter(w => w.length >= 2));
    }

    const scoreText = (text: string, label: string = ''): number => {
      const lower = text.toLowerCase();
      const labelLower = label.toLowerCase();
      let score = 0;

      if (lower.includes(cleanQuery)) score += 3.5;
      if (labelLower.includes(cleanQuery)) score += 2.0;

      let tokenHits = 0;
      for (const tok of queryTokens) {
        if (lower.includes(tok)) {
          tokenHits += 1;
          score += 1.0;
        }
        if (labelLower.includes(tok)) {
          score += 0.6;
        }
      }

      if (queryTokens.length > 0 && tokenHits > 0) {
        score += (tokenHits / queryTokens.length) * 1.5;
      }

      return Math.round(score * 100) / 100;
    };

    const [memories, chunks, messages] = await Promise.all([
      this.getMemories(),
      this.getAllDocumentChunks(),
      this.getAllMessages(),
    ]);

    const matches: RetrievalMatch[] = [];

    // 1. User-provided long-term facts
    for (const mem of memories) {
      const s = scoreText(`${mem.key} ${mem.content}`, mem.key);
      if (s > 0.5) {
        matches.push({
          id: mem.id,
          sourceType: 'user_fact',
          sourceLabel: `User Fact: ${mem.key}`,
          provenance: 'user_provided',
          content: mem.content,
          score: s + 0.4, // slight trust priority for explicit user facts
          timestamp: mem.updatedAt,
        });
      }
    }

    // 2. User-selected indexed documents
    for (const chunk of chunks) {
      const s = scoreText(chunk.content, chunk.documentTitle);
      if (s > 0.5) {
        matches.push({
          id: chunk.id,
          sourceType: 'user_document',
          sourceLabel: `${chunk.documentTitle} (Chunk #${chunk.chunkIndex + 1})`,
          provenance: 'user_provided',
          content: chunk.content,
          score: s + 0.3,
          timestamp: chunk.createdAt,
        });
      }
    }

    // 3. Indexed past conversation turns (clearly marked ai_generated vs user_provided)
    for (const msg of messages) {
      if (options?.excludeSessionId && msg.sessionId === options.excludeSessionId) continue;
      if (!msg.content || msg.content.startsWith('[ERROR]:')) continue;
      const s = scoreText(msg.content);
      if (s > 1.2) {
        matches.push({
          id: msg.id,
          sourceType: 'conversation',
          sourceLabel:
            msg.role === 'assistant'
              ? `Prior AI Response (${msg.model || 'local'})`
              : 'Prior User Message',
          provenance: msg.role === 'assistant' ? 'ai_generated' : 'user_provided',
          content: msg.content.slice(0, 420),
          score: s,
          timestamp: msg.timestamp,
        });
      }
    }

    return matches
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  // ==========================================
  // STATS & USER CONTROLLED DATA EXPORT/PURGE
  // ==========================================

  public async getDatabaseStats(): Promise<{
    sessionCount: number;
    messageCount: number;
    memoryCount: number;
    documentCount: number;
    formattedStorage: string;
  }> {
    try {
      const db = await this.getDB();
      const sessions = await this.getSessions();
      let messageCount = 0;

      await new Promise<void>(resolve => {
        const tx = db.transaction('messages', 'readonly');
        const countReq = tx.objectStore('messages').count();
        countReq.onsuccess = () => {
          messageCount = countReq.result || 0;
          resolve();
        };
        countReq.onerror = () => resolve();
      });

      const memories = await this.getMemories();
      const documents = await this.getDocuments();
      const docBytes = documents.reduce((acc, d) => acc + d.charCount, 0);

      // Estimate bytes
      const approxBytes = (sessions.length * 200) + (messageCount * 800) + (memories.length * 300) + docBytes;
      const formatted = approxBytes < 1024
        ? `${approxBytes} B`
        : approxBytes < 1024 * 1024
        ? `${(approxBytes / 1024).toFixed(1)} KB`
        : `${(approxBytes / (1024 * 1024)).toFixed(2)} MB`;

      return {
        sessionCount: sessions.length,
        messageCount,
        memoryCount: memories.length,
        documentCount: documents.length,
        formattedStorage: formatted,
      };
    } catch {
      return {
        sessionCount: 0,
        messageCount: 0,
        memoryCount: 0,
        documentCount: 0,
        formattedStorage: '0 KB',
      };
    }
  }

  public async purgeAllData(): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['sessions', 'messages', 'memories', 'documents', 'documentChunks'], 'readwrite');
        tx.objectStore('sessions').clear();
        tx.objectStore('messages').clear();
        tx.objectStore('memories').clear();
        tx.objectStore('documents').clear();
        tx.objectStore('documentChunks').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Failed to purge IndexedDB:', err);
    }
  }

  public async exportAllData(): Promise<string> {
    const sessions = await this.getSessions();
    const allMessages: Record<string, ConversationMessage[]> = {};
    for (const s of sessions) {
      allMessages[s.id] = await this.getMessages(s.id);
    }
    const memories = await this.getMemories();
    const documents = await this.getDocuments();

    const dump = {
      exportedAt: new Date().toISOString(),
      platform: 'NEXUS AI Local Brain',
      storageEngine: 'IndexedDB',
      sessions,
      messages: allMessages,
      memories,
      documents,
    };

    return JSON.stringify(dump, null, 2);
  }
}

export const indexedDBManager = new IndexedDBManager();
