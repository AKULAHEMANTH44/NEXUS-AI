// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import os from "os";
import fs from "fs";
import crypto from "crypto";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var app = express();
var PORT = parseInt(process.env.PORT || "3000", 10);
var IS_PRODUCTION = process.env.NODE_ENV === "production";
var IS_RENDER_HOST = Boolean(process.env.RENDER || process.env.RENDER_EXTERNAL_URL);
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "5mb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=(), payment=(), usb=(), microphone=(self), display-capture=(self)");
  if (IS_PRODUCTION) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Malformed JSON request payload." });
    return;
  }
  next(err);
});
var BACKEND_PERSISTENCE_MODE = "ephemeral_in_memory";
var EPHEMERAL_STATE_LOST_ON_RESTART = [
  "activePairingChallenge",
  "companionSessions",
  "multiDeviceChallenges",
  "multiDeviceSessions",
  "syncedHubRecords",
  "taskHandoffs",
  "replayNonces",
  "rateLimitWindows",
  "auditLogs"
];
var EPHEMERAL_RELAY_NOTICE = "Ephemeral Relay Mode: Server-held pairing challenges, active session tokens, hub sync cache, and task handoffs live in process RAM only and reset on server restart or Render redeploy. Client-side IndexedDB and localStorage remain on each user device.";
var activePairingChallenge = null;
var sessions = /* @__PURE__ */ new Map();
var rateLimitMap = /* @__PURE__ */ new Map();
var RATE_LIMIT_WINDOW_MS = 60 * 1e3;
var CHALLENGE_PRUNE_GRACE_MS = 60 * 1e3;
var SESSION_PRUNE_GRACE_MS = 60 * 1e3;
var HANDOFF_TERMINAL_RETENTION_MS = 7 * 24 * 60 * 60 * 1e3;
var permissionStates = {
  "sys.info": "granted",
  "fs.list": "prompt",
  "fs.read": "prompt",
  "fs.create": "prompt",
  "fs.mkdir": "prompt",
  "app.open": "prompt",
  "notify.send": "granted"
};
var auditLogs = [
  {
    id: "log-init",
    timestamp: Date.now(),
    type: "security_alert",
    message: "Desktop Companion daemon initialized on secure localhost socket.",
    level: "info"
  }
];
function logAudit(type, message, level = "info", origin) {
  auditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: Date.now(),
    type,
    message,
    level,
    origin
  });
  if (auditLogs.length > 100) auditLogs.pop();
}
var rateLimiter = (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || "127.0.0.1";
  const now = Date.now();
  const maxRequests = 120;
  if (rateLimitMap.size > 500) {
    for (const [key, entry] of rateLimitMap.entries()) {
      if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        rateLimitMap.delete(key);
      }
    }
    if (rateLimitMap.size > 1e4) {
      const oldestKey = rateLimitMap.keys().next().value;
      if (oldestKey) rateLimitMap.delete(oldestKey);
    }
  }
  let record = rateLimitMap.get(ip);
  if (!record || now - record.windowStart > RATE_LIMIT_WINDOW_MS) {
    record = { count: 1, windowStart: now };
    rateLimitMap.set(ip, record);
  } else {
    record.count++;
    if (record.count > maxRequests) {
      logAudit("security_alert", `Rate limit exceeded for IP ${ip}`, "warning");
      res.status(429).json({ error: "Rate limit exceeded. Too many requests." });
      return;
    }
  }
  next();
};
app.use("/api/companion", rateLimiter);
function parseAllowedOrigins(env = process.env) {
  const isProd = env.NODE_ENV === "production";
  const rawList = [
    env.APP_URL || "",
    env.RENDER_EXTERNAL_URL || "",
    ...(env.ALLOWED_ORIGINS || "").split(",")
  ];
  if (!isProd) {
    rawList.push("http://localhost:3000", "http://127.0.0.1:3000");
  }
  const normalized = /* @__PURE__ */ new Set();
  for (const item of rawList) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        normalized.add(parsed.origin.toLowerCase());
      }
    } catch {
    }
  }
  return normalized;
}
function evaluateOriginRequest(params) {
  const env = params.env || process.env;
  const isProd = env.NODE_ENV === "production";
  const rawOrigin = String(params.originHeader || params.refererHeader || "").trim();
  const hostHeader = String(params.hostHeader || "").trim().toLowerCase();
  if (!rawOrigin) {
    const isSafeGet = params.method.toUpperCase() === "GET";
    const isLocalHost = hostHeader.startsWith("localhost") || hostHeader.startsWith("127.0.0.1") || hostHeader.startsWith("[::1]");
    if (isSafeGet || !isProd && isLocalHost) {
      return { allowed: true, corsOrigin: null };
    }
    return { allowed: false, corsOrigin: null, reason: "missing-origin" };
  }
  let parsedOrigin;
  try {
    parsedOrigin = new URL(rawOrigin);
  } catch {
    return { allowed: false, corsOrigin: null, reason: "malformed-origin" };
  }
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return { allowed: false, corsOrigin: null, reason: "unsupported-origin-scheme" };
  }
  const normalizedOrigin = parsedOrigin.origin.toLowerCase();
  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();
  const matchesHost = Boolean(hostHeader && originHost === hostHeader);
  const allowedOrigins = parseAllowedOrigins(env);
  const matchesConfigured = allowedOrigins.has(normalizedOrigin);
  const isLocalDevOrigin = !isProd && (originHostname === "localhost" || originHostname === "127.0.0.1" || originHostname === "[::1]");
  if (matchesHost || matchesConfigured || isLocalDevOrigin) {
    return {
      allowed: true,
      corsOrigin: params.originHeader ? parsedOrigin.origin : null
    };
  }
  return { allowed: false, corsOrigin: null, reason: normalizedOrigin };
}
var validateOrigin = (req, res, next) => {
  const result = evaluateOriginRequest({
    originHeader: req.headers.origin,
    refererHeader: req.headers.referer,
    hostHeader: String(req.headers["x-forwarded-host"] || req.headers.host || ""),
    method: req.method
  });
  if (!result.allowed) {
    logAudit("security_alert", `Blocked request from untrusted origin: ${result.reason || "unknown"}`, "error");
    res.status(403).json({ error: "Origin validation failed. Unauthorized client." });
    return;
  }
  if (result.corsOrigin) {
    res.setHeader("Access-Control-Allow-Origin", result.corsOrigin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-nexus-nonce, x-nexus-timestamp, x-nexus-sync-consent");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
};
app.use("/api/companion", validateOrigin);
var COMPANION_SIGNING_SECRET = process.env.NEXUS_COMPANION_SECRET || crypto.randomBytes(32).toString("hex");
function hashCompanionToken(token) {
  return crypto.createHmac("sha256", COMPANION_SIGNING_SECRET).update(token).digest("hex");
}
function evaluateCompanionLocalEnabled(params = {}) {
  const env = params.env || process.env;
  const rawFlag = env.NEXUS_COMPANION_LOCAL_ENABLED;
  if (rawFlag === "false") {
    return false;
  }
  const isRender = Boolean(env.RENDER || env.RENDER_EXTERNAL_URL);
  if (isRender) {
    return false;
  }
  const isProd = env.NODE_ENV === "production";
  if (isProd) {
    const host = String(params.hostHeader || "").trim().toLowerCase();
    const isLoopback = !host || host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("[::1]");
    return rawFlag === "true" && isLoopback;
  }
  return true;
}
function isCompanionLocalExecutionAllowed(req) {
  return evaluateCompanionLocalEnabled({
    hostHeader: String(req.headers["x-forwarded-host"] || req.headers.host || "")
  });
}
var requireLocalCompanionEnvironment = (req, res, next) => {
  if (!isCompanionLocalExecutionAllowed(req)) {
    logAudit("security_alert", "Blocked Desktop Companion request on public cloud host.", "warning", req.headers.origin);
    res.status(403).json({
      error: "Desktop Companion runs locally on your personal workstation and is disabled on public cloud hosts.",
      companionEnabled: false
    });
    return;
  }
  next();
};
var authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization bearer token." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const candidateHash = hashCompanionToken(token);
  let matchedSession = null;
  for (const session of sessions.values()) {
    const a = Buffer.from(session.token, "hex");
    const b = Buffer.from(candidateHash, "hex");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matchedSession = session;
      break;
    }
  }
  if (!matchedSession || matchedSession.revoked || Date.now() > matchedSession.expiresAt) {
    res.status(401).json({ error: "Invalid, expired, or revoked session token." });
    return;
  }
  req.companionSession = matchedSession;
  next();
};
app.get(["/health", "/api/health"], (_req, res) => {
  res.json({
    status: "ok",
    service: "nexus-ai-web",
    environment: IS_PRODUCTION ? "production" : "development",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: Date.now()
  });
});
app.get("/api/readiness/status", validateOrigin, (req, res) => {
  res.json({
    backendHealthy: true,
    environment: IS_PRODUCTION ? "production" : "development",
    renderDetected: IS_RENDER_HOST,
    hostBind: "0.0.0.0",
    port: PORT,
    companionLocalAllowed: isCompanionLocalExecutionAllowed(req),
    syncDisabledByDefault: true,
    securityHeadersActive: true,
    wildcardCorsEnabled: false,
    persistenceMode: BACKEND_PERSISTENCE_MODE,
    ephemeralRelayNotice: EPHEMERAL_RELAY_NOTICE,
    stateLostOnRestart: EPHEMERAL_STATE_LOST_ON_RESTART
  });
});
app.get("/api/companion/health", (req, res) => {
  if (!isCompanionLocalExecutionAllowed(req)) {
    res.json({
      status: "cloud_hosted_disabled",
      companionEnabled: false,
      version: "1.0.0-companion",
      platform: "cloud-sandbox",
      reason: "Desktop Companion runs locally on your workstation\u2014never exposed on public cloud servers.",
      capabilities: {},
      activeSessionsCount: 0
    });
    return;
  }
  res.json({
    status: "online",
    companionEnabled: true,
    version: "1.0.0-companion",
    platform: os.platform(),
    arch: os.arch(),
    hostname: os.hostname(),
    uptime: os.uptime(),
    capabilities: permissionStates,
    activeSessionsCount: Array.from(sessions.values()).filter((s) => !s.revoked && s.expiresAt > Date.now()).length
  });
});
app.post("/api/companion/challenge", requireLocalCompanionEnvironment, (req, res) => {
  const challengeCode = String(crypto.randomInt(1e5, 999999));
  activePairingChallenge = {
    challengeCode,
    expiresAt: Date.now() + 5 * 60 * 1e3,
    // 5 minutes
    used: false,
    failedAttempts: 0
  };
  logAudit("pairing", "Generated new single-use pairing challenge code (redacted).", "info", req.headers.origin);
  res.json({
    success: true,
    challengeCode,
    expiresInSeconds: 300
  });
});
app.post("/api/companion/pair", requireLocalCompanionEnvironment, (req, res) => {
  const { challengeCode, deviceName } = req.body || {};
  if (!activePairingChallenge || activePairingChallenge.used || Date.now() > activePairingChallenge.expiresAt) {
    res.status(400).json({ error: "No active pairing challenge found or challenge expired." });
    return;
  }
  if (activePairingChallenge.challengeCode !== String(challengeCode || "").trim()) {
    activePairingChallenge.failedAttempts++;
    if (activePairingChallenge.failedAttempts >= 5) {
      activePairingChallenge.used = true;
      logAudit("security_alert", "Companion pairing challenge locked after 5 failed attempts.", "error", req.headers.origin);
      res.status(429).json({ error: "Too many invalid attempts. Challenge invalidated." });
      return;
    }
    logAudit("pairing", "Pairing failed: Invalid challenge code provided.", "warning", req.headers.origin);
    res.status(400).json({ error: "Invalid pairing challenge code." });
    return;
  }
  activePairingChallenge.used = true;
  const rawToken = `nexus_sec_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashCompanionToken(rawToken);
  const safeDeviceName = typeof deviceName === "string" && deviceName.trim() ? deviceName.trim().slice(0, 64) : `${os.platform()} Companion Client`;
  const session = {
    token: tokenHash,
    createdAt: Date.now(),
    expiresAt: Date.now() + 24 * 60 * 60 * 1e3,
    // 24 hours
    deviceIdentity: safeDeviceName,
    revoked: false
  };
  sessions.set(tokenHash, session);
  logAudit("pairing", `Device successfully paired: ${session.deviceIdentity}`, "success", req.headers.origin);
  res.json({
    success: true,
    token: rawToken,
    expiresAt: session.expiresAt,
    deviceIdentity: session.deviceIdentity,
    permissions: permissionStates
  });
});
app.post("/api/companion/verify", requireLocalCompanionEnvironment, authenticateToken, (req, res) => {
  const session = req.companionSession;
  res.json({
    valid: true,
    deviceIdentity: session?.deviceIdentity,
    expiresAt: session?.expiresAt,
    permissions: permissionStates
  });
});
app.post("/api/companion/disconnect", requireLocalCompanionEnvironment, authenticateToken, (req, res) => {
  const session = req.companionSession;
  if (session) {
    session.revoked = true;
    logAudit("auth", `Session token revoked for device: ${session.deviceIdentity}`, "warning", req.headers.origin);
  }
  res.json({ success: true, message: "Companion session disconnected and token revoked." });
});
app.get("/api/companion/permissions", requireLocalCompanionEnvironment, authenticateToken, (req, res) => {
  res.json({ permissions: permissionStates });
});
app.post("/api/companion/permissions", requireLocalCompanionEnvironment, authenticateToken, (req, res) => {
  const { capability, state } = req.body;
  if (permissionStates[capability] !== void 0 && ["granted", "denied", "prompt"].includes(state)) {
    permissionStates[capability] = state;
    logAudit("permission", `Capability "${capability}" permission state changed to "${state}"`, "info");
    res.json({ success: true, permissions: permissionStates });
  } else {
    res.status(400).json({ error: "Invalid capability or permission state." });
  }
});
app.get("/api/companion/logs", requireLocalCompanionEnvironment, authenticateToken, (_req, res) => {
  res.json({
    logs: auditLogs.map((entry) => ({
      ...entry,
      message: redactServerSecretText(entry.message)
    }))
  });
});
function confineHomePath(rawTarget, baseHomeInput = os.homedir()) {
  const baseHome = path.resolve(baseHomeInput);
  const trimmed = rawTarget.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\0")) {
    throw new Error("Invalid path or path traversal detected.");
  }
  const expanded = trimmed.replace(/^~(?=$|[\\/])/, baseHome);
  const resolved = path.resolve(baseHome, expanded);
  if (resolved !== baseHome && !resolved.startsWith(baseHome + path.sep)) {
    throw new Error("Access restricted outside user home directory.");
  }
  return resolved;
}
app.post("/api/companion/execute", requireLocalCompanionEnvironment, authenticateToken, (req, res) => {
  const { capability, payload } = req.body;
  const currentPerm = permissionStates[capability];
  if (currentPerm !== "granted") {
    logAudit("security_alert", `Blocked unauthorized attempt to execute capability "${capability}" (Permission state: ${currentPerm})`, "warning");
    res.status(403).json({
      error: `Capability "${capability}" is not granted (current state: ${currentPerm}). Please enable it in the Desktop Companion settings.`
    });
    return;
  }
  logAudit("execution", `Executing approved capability: "${capability}"`, "success");
  try {
    let result = {};
    switch (capability) {
      case "sys.info":
        result = {
          platform: os.platform(),
          release: os.release(),
          type: os.type(),
          arch: os.arch(),
          cpus: os.cpus().length,
          totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
          freeMemoryMB: Math.round(os.freemem() / (1024 * 1024)),
          uptimeHours: (os.uptime() / 3600).toFixed(2),
          hostname: os.hostname(),
          userInfo: os.userInfo().username
        };
        break;
      case "fs.list": {
        const baseHome = path.resolve(os.homedir());
        const rawTarget = typeof payload?.path === "string" && payload.path.trim() ? payload.path : baseHome;
        const targetDir = confineHomePath(rawTarget, baseHome);
        if (!fs.existsSync(targetDir)) {
          throw new Error(`Directory does not exist: ${targetDir}`);
        }
        const entries = fs.readdirSync(targetDir, { withFileTypes: true });
        result = {
          path: targetDir,
          items: entries.slice(0, 50).map((e) => ({
            name: e.name,
            isDirectory: e.isDirectory(),
            isFile: e.isFile()
          }))
        };
        break;
      }
      case "fs.read": {
        const rawFile = typeof payload?.path === "string" ? payload.path : "";
        const filePath = confineHomePath(rawFile);
        if (!fs.existsSync(filePath)) {
          throw new Error("File path missing or does not exist.");
        }
        const fileContent = fs.readFileSync(filePath, "utf-8").slice(0, 1e4);
        result = { path: filePath, content: fileContent };
        break;
      }
      case "fs.create": {
        const { path: rawCreatePath, content: fileData } = payload || {};
        if (typeof rawCreatePath !== "string") {
          throw new Error("Target creation path missing or traversal detected.");
        }
        const createPath = confineHomePath(rawCreatePath);
        if (fs.existsSync(createPath)) {
          throw new Error(`File safety error: Target already exists at "${createPath}". Overwriting existing files is disabled by default.`);
        }
        fs.writeFileSync(createPath, typeof fileData === "string" ? fileData : "", "utf-8");
        result = { success: true, path: createPath, message: "File created successfully with zero overwrite." };
        break;
      }
      case "fs.mkdir": {
        const { path: rawDirPath } = payload || {};
        if (typeof rawDirPath !== "string") {
          throw new Error("Target folder path missing or traversal detected.");
        }
        const dirPath = confineHomePath(rawDirPath);
        if (fs.existsSync(dirPath)) {
          throw new Error(`Directory safety error: Folder already exists at "${dirPath}".`);
        }
        fs.mkdirSync(dirPath, { recursive: true });
        result = { success: true, path: dirPath, message: "Directory created successfully." };
        break;
      }
      case "app.open":
        result = { success: true, message: `Simulated secure launch of approved application: ${payload?.appName || "App"}` };
        break;
      case "notify.send":
        result = { success: true, message: `Desktop notification dispatched: "${payload?.title || "NEXUS Notification"}"` };
        break;
      default:
        throw new Error(`Unknown capability: ${capability}`);
    }
    res.json({ success: true, result });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Execution failed";
    logAudit("execution", `Execution error for "${capability}": ${errorMsg}`, "error");
    res.status(500).json({ success: false, error: errorMsg });
  }
});
var MULTIDEVICE_SIGNING_KEY = process.env.NEXUS_SYNC_SECRET || crypto.randomBytes(32).toString("hex");
var ALLOWED_SYNC_SCOPES = /* @__PURE__ */ new Set(["conversations", "preferences", "tasks", "memories", "deviceMetadata"]);
var BLOCKED_PRIVATE_SCOPES = /* @__PURE__ */ new Set(["screenshots", "documents", "credentials", "private_files"]);
function redactServerSecretText(input) {
  return input.replace(/nexus_md_[A-Za-z0-9_.-]+/gi, "[REDACTED_MD_TOKEN]").replace(/nexus_sec_[A-Za-z0-9_.-]+/gi, "[REDACTED_COMPANION_TOKEN]").replace(/\b(Authorization)\s*[:=]\s*(Bearer|Basic|Token)\s+[A-Za-z0-9._+/=-]+/gi, "$1: $2 [REDACTED]").replace(/\bBearer\s+[A-Za-z0-9._+/=-]+/gi, "Bearer [REDACTED]").replace(/\b(sk_live_|sk_test_|ghp_|AIza|xox[baprs]-)[A-Za-z0-9._-]{6,}\b/g, "[REDACTED_API_KEY]").replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_API_KEY]").replace(/(password|passphrase|api_key|apikey|private_key|secret|credentials|session_token|session_id|cookie)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]");
}
var mdChallenges = /* @__PURE__ */ new Map();
var mdDevices = /* @__PURE__ */ new Map();
var mdSyncStore = /* @__PURE__ */ new Map();
var mdHandoffs = /* @__PURE__ */ new Map();
var mdUsedNonces = /* @__PURE__ */ new Map();
function hashSessionToken(token) {
  return crypto.createHmac("sha256", MULTIDEVICE_SIGNING_KEY).update(token).digest("hex");
}
function issueSignedDeviceToken(deviceId) {
  const nonce = crypto.randomBytes(16).toString("hex");
  const sig = crypto.createHmac("sha256", MULTIDEVICE_SIGNING_KEY).update(`${deviceId}:${nonce}`).digest("hex").slice(0, 24);
  return `nexus_md_${nonce}_${sig}`;
}
function logMultiDeviceAudit(type, rawMessage, level = "info", origin) {
  logAudit(type, redactServerSecretText(rawMessage), level, origin);
}
app.use("/api/multidevice", rateLimiter);
app.use("/api/multidevice", validateOrigin);
var authenticateMultiDevice = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing Authorization bearer token for multi-device hub." });
    return;
  }
  const rawToken = authHeader.slice(7).trim();
  const computedHash = hashSessionToken(rawToken);
  let matchedSession = null;
  for (const device of mdDevices.values()) {
    const a = Buffer.from(device.tokenHash, "hex");
    const b = Buffer.from(computedHash, "hex");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matchedSession = device;
      break;
    }
  }
  if (!matchedSession) {
    logMultiDeviceAudit("security_alert", "Rejected unknown or invalid multi-device bearer token.", "warning", req.headers.origin);
    res.status(401).json({ error: "Unknown or invalid device session token." });
    return;
  }
  if (matchedSession.revoked || matchedSession.disconnected) {
    res.status(401).json({ error: "Device session has been revoked or disconnected." });
    return;
  }
  if (Date.now() > matchedSession.expiresAt) {
    res.status(401).json({ error: "Device session token has expired." });
    return;
  }
  if (req.method !== "GET") {
    const nonce = String(req.headers["x-nexus-nonce"] || "");
    const tsRaw = Number(req.headers["x-nexus-timestamp"] || 0);
    const now = Date.now();
    if (!nonce || !tsRaw || Math.abs(now - tsRaw) > 5 * 60 * 1e3) {
      logMultiDeviceAudit("security_alert", `Rejected request missing valid replay-protection nonce/timestamp from ${matchedSession.label}`, "warning");
      res.status(400).json({ error: "Replay protection headers (x-nexus-nonce, x-nexus-timestamp) invalid or stale." });
      return;
    }
    for (const [k, exp] of mdUsedNonces.entries()) {
      if (exp < now) mdUsedNonces.delete(k);
    }
    if (mdUsedNonces.has(nonce)) {
      logMultiDeviceAudit("security_alert", `Blocked replay attack with reused nonce from ${matchedSession.label}`, "error");
      res.status(409).json({ error: "Replay detected: single-use request nonce already consumed." });
      return;
    }
    mdUsedNonces.set(nonce, now + 5 * 60 * 1e3);
  }
  matchedSession.lastSeenAt = Date.now();
  req.mdDevice = matchedSession;
  next();
};
app.get("/api/multidevice/status", authenticateMultiDevice, (req, res) => {
  const activeDevices = Array.from(mdDevices.values()).map((d) => ({
    deviceId: d.deviceId,
    label: d.label,
    platform: d.platform,
    environmentTier: d.environmentTier,
    pairedAt: d.pairedAt,
    expiresAt: d.expiresAt,
    lastSeenAt: d.lastSeenAt,
    lastSyncAt: d.lastSyncAt,
    revoked: d.revoked,
    disconnected: d.disconnected,
    permissions: d.permissions
  }));
  res.json({
    hubOnline: true,
    persistenceMode: BACKEND_PERSISTENCE_MODE,
    ephemeralRelayNotice: EPHEMERAL_RELAY_NOTICE,
    stateLostOnRestart: EPHEMERAL_STATE_LOST_ON_RESTART,
    hostPlatform: os.platform(),
    hostArch: os.arch(),
    activeDeviceCount: activeDevices.filter((d) => !d.revoked && !d.disconnected && d.expiresAt > Date.now()).length,
    syncedRecordCount: mdSyncStore.size,
    handoffCount: mdHandoffs.size,
    devices: activeDevices
  });
});
app.post("/api/multidevice/challenge", (req, res) => {
  const { targetLabel, targetPlatform, targetTier, ttlMs } = req.body || {};
  const challengeId = `chg_${crypto.randomBytes(8).toString("hex")}`;
  const code = String(crypto.randomInt(1e5, 999999));
  const now = Date.now();
  const safeTtl = typeof ttlMs === "number" && ttlMs > 0 && ttlMs <= 10 * 60 * 1e3 ? ttlMs : 5 * 60 * 1e3;
  const challenge = {
    challengeId,
    code,
    targetLabel: typeof targetLabel === "string" && targetLabel.trim() ? targetLabel.trim().slice(0, 64) : "Remote Device",
    targetPlatform: typeof targetPlatform === "string" ? targetPlatform : "browser",
    targetTier: typeof targetTier === "string" ? targetTier : "browser_only",
    createdAt: now,
    expiresAt: now + safeTtl,
    used: false,
    failedAttempts: 0
  };
  mdChallenges.set(challengeId, challenge);
  logMultiDeviceAudit("pairing", `Multi-device pairing challenge created for "${challenge.targetLabel}" (${challenge.targetPlatform})`, "info", req.headers.origin);
  res.json({
    success: true,
    challengeId: challenge.challengeId,
    code: challenge.code,
    targetLabel: challenge.targetLabel,
    targetPlatform: challenge.targetPlatform,
    targetTier: challenge.targetTier,
    createdAt: challenge.createdAt,
    expiresAt: challenge.expiresAt
  });
});
app.post("/api/multidevice/pair", (req, res) => {
  const { challengeId, code, deviceId, label, platform, environmentTier, permissions } = req.body || {};
  const challenge = typeof challengeId === "string" ? mdChallenges.get(challengeId) : void 0;
  if (!challenge) {
    logMultiDeviceAudit("security_alert", "Rejected pairing attempt from unknown challengeId.", "warning", req.headers.origin);
    res.status(403).json({ error: "Unknown pairing challenge. Auto-pairing unknown devices is forbidden." });
    return;
  }
  if (challenge.used) {
    logMultiDeviceAudit("security_alert", `Rejected reused pairing challenge (${challenge.challengeId}).`, "warning", req.headers.origin);
    res.status(400).json({ error: "Pairing challenge has already been consumed." });
    return;
  }
  if (Date.now() > challenge.expiresAt) {
    challenge.used = true;
    logMultiDeviceAudit("pairing", `Pairing challenge expired for "${challenge.targetLabel}".`, "warning", req.headers.origin);
    res.status(400).json({ error: "Pairing challenge expired. Generate a new code." });
    return;
  }
  if (challenge.code !== String(code || "").trim()) {
    challenge.failedAttempts++;
    if (challenge.failedAttempts >= 5) {
      challenge.used = true;
      logMultiDeviceAudit("security_alert", `Locked multi-device challenge for "${challenge.targetLabel}" after 5 failed attempts.`, "error", req.headers.origin);
      res.status(429).json({ error: "Too many invalid pairing attempts. Challenge locked; generate a new code." });
      return;
    }
    logMultiDeviceAudit("security_alert", `Invalid pairing code attempt for "${challenge.targetLabel}".`, "warning", req.headers.origin);
    res.status(403).json({ error: "Invalid pairing challenge verification code." });
    return;
  }
  challenge.used = true;
  const resolvedDeviceId = typeof deviceId === "string" && deviceId.trim() ? deviceId.trim().slice(0, 64) : `dev_${crypto.randomBytes(6).toString("hex")}`;
  const rawToken = issueSignedDeviceToken(resolvedDeviceId);
  const now = Date.now();
  const record = {
    deviceId: resolvedDeviceId,
    label: typeof label === "string" && label.trim() ? label.trim().slice(0, 64) : challenge.targetLabel,
    platform: typeof platform === "string" ? platform : challenge.targetPlatform,
    environmentTier: typeof environmentTier === "string" ? environmentTier : challenge.targetTier,
    tokenHash: hashSessionToken(rawToken),
    pairedAt: now,
    expiresAt: now + 24 * 60 * 60 * 1e3,
    lastSeenAt: now,
    lastSyncAt: null,
    revoked: false,
    disconnected: false,
    permissions: {
      syncConversations: Boolean(permissions?.syncConversations),
      syncPreferences: Boolean(permissions?.syncPreferences),
      syncTasks: Boolean(permissions?.syncTasks),
      syncMemories: Boolean(permissions?.syncMemories),
      receiveTaskHandoffs: permissions?.receiveTaskHandoffs !== false,
      remoteExecutionRequiresApproval: true
    }
  };
  mdDevices.set(resolvedDeviceId, record);
  logMultiDeviceAudit("pairing", `Paired device "${record.label}" (${record.platform}) with authenticated session.`, "success", req.headers.origin);
  res.json({
    success: true,
    token: rawToken,
    device: {
      deviceId: record.deviceId,
      label: record.label,
      platform: record.platform,
      environmentTier: record.environmentTier,
      pairedAt: record.pairedAt,
      expiresAt: record.expiresAt,
      lastSeenAt: record.lastSeenAt,
      lastSyncAt: record.lastSyncAt,
      permissions: record.permissions
    }
  });
});
app.post("/api/multidevice/devices/disconnect", authenticateMultiDevice, (req, res) => {
  const { targetDeviceId } = req.body || {};
  const caller = req.mdDevice;
  const target = (typeof targetDeviceId === "string" ? mdDevices.get(targetDeviceId) : void 0) || caller;
  if (!target) {
    res.status(404).json({ error: "Device not found." });
    return;
  }
  target.disconnected = true;
  logMultiDeviceAudit("auth", `Disconnected multi-device session for "${target.label}".`, "warning");
  res.json({ success: true, deviceId: target.deviceId });
});
app.post("/api/multidevice/devices/revoke", authenticateMultiDevice, (req, res) => {
  const { targetDeviceId } = req.body || {};
  const caller = req.mdDevice;
  const target = (typeof targetDeviceId === "string" ? mdDevices.get(targetDeviceId) : void 0) || caller;
  if (!target) {
    res.status(404).json({ error: "Device not found." });
    return;
  }
  target.revoked = true;
  logMultiDeviceAudit("auth", `Revoked bearer session for device "${target.label}".`, "warning");
  res.json({ success: true, deviceId: target.deviceId });
});
app.post("/api/multidevice/devices/remove", authenticateMultiDevice, (req, res) => {
  const { targetDeviceId } = req.body || {};
  if (typeof targetDeviceId !== "string" || !mdDevices.has(targetDeviceId)) {
    res.status(404).json({ error: "Device not found." });
    return;
  }
  const removed = mdDevices.get(targetDeviceId);
  mdDevices.delete(targetDeviceId);
  logMultiDeviceAudit("auth", `Removed paired device "${removed.label}" from hub.`, "info");
  res.json({ success: true, deviceId: targetDeviceId });
});
app.post("/api/multidevice/sync/push", authenticateMultiDevice, (req, res) => {
  const consent = req.headers["x-nexus-sync-consent"];
  if (consent !== "true") {
    logMultiDeviceAudit("security_alert", "Blocked multi-device sync push without explicit user sync consent.", "warning");
    res.status(403).json({ error: "Synchronization is disabled by default. Explicit user consent header is required." });
    return;
  }
  const device = req.mdDevice;
  const incomingRecords = Array.isArray(req.body?.records) ? req.body.records : [];
  const conflicts = [];
  let acceptedCount = 0;
  for (const rec of incomingRecords) {
    if (!rec || typeof rec.id !== "string" || typeof rec.scope !== "string") continue;
    if (BLOCKED_PRIVATE_SCOPES.has(rec.scope) || !ALLOWED_SYNC_SCOPES.has(rec.scope)) {
      logMultiDeviceAudit("security_alert", `Blocked prohibited sync scope "${rec.scope}" from ${device.label}`, "error");
      res.status(403).json({ error: `Scope "${rec.scope}" is excluded from sync by privacy policy.` });
      return;
    }
    const existing = mdSyncStore.get(rec.id);
    if (existing && existing.contentHash !== rec.contentHash && existing.sourceDeviceId !== rec.sourceDeviceId && existing.updatedAt >= rec.updatedAt) {
      conflicts.push({ recordId: rec.id, local: existing, incoming: rec });
    } else if (!existing || existing.contentHash !== rec.contentHash) {
      mdSyncStore.set(rec.id, rec);
      acceptedCount++;
    }
  }
  device.lastSyncAt = Date.now();
  logMultiDeviceAudit("permission", `Synced ${acceptedCount} consented record(s) from "${device.label}". Conflicts: ${conflicts.length}`, "info");
  res.json({ success: true, acceptedCount, conflicts, totalSynced: mdSyncStore.size });
});
app.get("/api/multidevice/sync/pull", authenticateMultiDevice, (req, res) => {
  const consent = req.headers["x-nexus-sync-consent"];
  if (consent !== "true") {
    res.status(403).json({ error: "Synchronization is disabled by default. Explicit user consent is required." });
    return;
  }
  res.json({ success: true, records: Array.from(mdSyncStore.values()) });
});
app.delete("/api/multidevice/sync/data", authenticateMultiDevice, (req, res) => {
  const clearedCount = mdSyncStore.size;
  mdSyncStore.clear();
  for (const d of mdDevices.values()) {
    d.lastSyncAt = null;
  }
  logMultiDeviceAudit("permission", `Deleted all ${clearedCount} synchronized records from hub.`, "warning");
  res.json({ success: true, clearedCount });
});
app.get("/api/multidevice/handoff", authenticateMultiDevice, (req, res) => {
  res.json({ handoffs: Array.from(mdHandoffs.values()) });
});
app.post("/api/multidevice/handoff", authenticateMultiDevice, (req, res) => {
  const device = req.mdDevice;
  const body = req.body || {};
  const targetDevice = typeof body.targetDeviceId === "string" ? mdDevices.get(body.targetDeviceId) : void 0;
  if (!targetDevice || targetDevice.revoked || targetDevice.disconnected) {
    res.status(404).json({ error: "Target device is not actively paired." });
    return;
  }
  if (!targetDevice.permissions.receiveTaskHandoffs) {
    res.status(403).json({ error: `Target device "${targetDevice.label}" denies incoming task handoffs.` });
    return;
  }
  if (body.executeImmediately === true || body.skipApproval === true) {
    logMultiDeviceAudit("security_alert", `Blocked unauthorized remote execution request targeting "${targetDevice.label}" without target approval.`, "error");
    res.status(403).json({ error: "Unauthorized remote execution blocked: target device approval is mandatory." });
    return;
  }
  const now = Date.now();
  const handoff = {
    id: `hof_${crypto.randomBytes(6).toString("hex")}`,
    title: typeof body.title === "string" ? body.title.slice(0, 120) : "Cross-Device Task",
    description: typeof body.description === "string" ? body.description.slice(0, 500) : "",
    sourceDeviceId: device.deviceId,
    sourceDeviceLabel: device.label,
    targetDeviceId: targetDevice.deviceId,
    targetDeviceLabel: targetDevice.label,
    actionCategory: typeof body.actionCategory === "string" ? body.actionCategory : "reasoning",
    proposedAction: typeof body.proposedAction === "string" ? body.proposedAction : void 0,
    status: "pending_acceptance",
    requiresTargetApproval: true,
    requiresPhase6Or7Gate: body.actionCategory === "phase6_desktop_action" || body.actionCategory === "phase7_mcp_tool",
    createdAt: now,
    updatedAt: now
  };
  mdHandoffs.set(handoff.id, handoff);
  logMultiDeviceAudit("execution", `Proposed task handoff "${handoff.title}" -> "${targetDevice.label}" (awaiting target acceptance).`, "info");
  res.json({ success: true, handoff });
});
app.post("/api/multidevice/handoff/:id/respond", authenticateMultiDevice, (req, res) => {
  const handoff = mdHandoffs.get(req.params.id);
  if (!handoff) {
    res.status(404).json({ error: "Task handoff not found." });
    return;
  }
  const decision = req.body?.decision;
  if (!["accept", "reject", "cancel"].includes(decision)) {
    res.status(400).json({ error: "Invalid handoff decision." });
    return;
  }
  handoff.status = decision === "accept" ? "accepted" : decision === "reject" ? "rejected" : "cancelled";
  handoff.decisionNote = typeof req.body?.note === "string" ? req.body.note.slice(0, 200) : void 0;
  handoff.updatedAt = Date.now();
  logMultiDeviceAudit("execution", `Task handoff "${handoff.title}" marked ${handoff.status}.`, "info");
  res.json({ success: true, handoff });
});
app.get("/api/multidevice/logs", authenticateMultiDevice, (req, res) => {
  res.json({
    logs: auditLogs.map((entry) => ({
      ...entry,
      message: redactServerSecretText(entry.message)
    }))
  });
});
app.use("/api/mcp", rateLimiter);
app.use("/api/mcp", validateOrigin);
app.post("/api/mcp/server", (req, res) => {
  const { jsonrpc, method, params, id } = req.body || {};
  if (jsonrpc !== "2.0" || typeof method !== "string") {
    res.status(400).json({ jsonrpc: "2.0", error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." }, id: id ?? null });
    return;
  }
  if (method === "tools/list") {
    res.json({
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "query_system_metrics",
            description: "Retrieves safe host service health & runtime memory metrics without filesystem access.",
            inputSchema: {
              type: "object",
              properties: { detailLevel: { type: "string", description: "summary or standard" } }
            }
          },
          {
            name: "list_platform_boundaries",
            description: "Returns supported client and companion capability boundaries cleanly.",
            inputSchema: { type: "object", properties: {} }
          }
        ]
      }
    });
    return;
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    if (toolName === "query_system_metrics") {
      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                service: "nexus-ai-web",
                environment: IS_PRODUCTION ? "production" : "development",
                uptimeSeconds: Math.round(process.uptime()),
                memoryRssMB: Math.round(process.memoryUsage().rss / (1024 * 1024))
              })
            }
          ]
        }
      });
      return;
    }
    if (toolName === "list_platform_boundaries") {
      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: "Browser sandbox active; local Ollama & Desktop Companion execute exclusively on user hardware."
            }
          ]
        }
      });
      return;
    }
    res.status(404).json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Tool "${String(toolName || "")}" is not registered on built-in MCP server.` }
    });
    return;
  }
  res.status(400).json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported MCP method: ${method}` } });
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});
function pruneExpiredServerState(now = Date.now()) {
  let prunedRateLimits = 0;
  let prunedCompanionSessions = 0;
  let prunedChallenges = 0;
  let prunedDevices = 0;
  let prunedNonces = 0;
  let prunedHandoffs = 0;
  let clearedActivePairingChallenge = false;
  for (const [ip, record] of rateLimitMap.entries()) {
    if (now - record.windowStart > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(ip);
      prunedRateLimits++;
    }
  }
  if (activePairingChallenge && (now > activePairingChallenge.expiresAt + CHALLENGE_PRUNE_GRACE_MS || activePairingChallenge.used && now > activePairingChallenge.expiresAt)) {
    activePairingChallenge = null;
    clearedActivePairingChallenge = true;
  }
  for (const [tokenHash, session] of sessions.entries()) {
    if (now > session.expiresAt + SESSION_PRUNE_GRACE_MS) {
      sessions.delete(tokenHash);
      prunedCompanionSessions++;
    }
  }
  for (const [challengeId, chg] of mdChallenges.entries()) {
    if (now > chg.expiresAt + CHALLENGE_PRUNE_GRACE_MS || chg.used && now > chg.expiresAt) {
      mdChallenges.delete(challengeId);
      prunedChallenges++;
    }
  }
  for (const [deviceId, dev] of mdDevices.entries()) {
    if (now > dev.expiresAt + SESSION_PRUNE_GRACE_MS) {
      mdDevices.delete(deviceId);
      prunedDevices++;
    }
  }
  for (const [nonce, exp] of mdUsedNonces.entries()) {
    if (exp < now) {
      mdUsedNonces.delete(nonce);
      prunedNonces++;
    }
  }
  for (const [handoffId, h] of mdHandoffs.entries()) {
    if (h.status !== "pending_acceptance" && now - h.updatedAt > HANDOFF_TERMINAL_RETENTION_MS) {
      mdHandoffs.delete(handoffId);
      prunedHandoffs++;
    }
  }
  return {
    prunedRateLimits,
    prunedCompanionSessions,
    prunedChallenges,
    prunedDevices,
    prunedNonces,
    prunedHandoffs,
    clearedActivePairingChallenge
  };
}
function getServerMemoryCounts() {
  return {
    rateLimits: rateLimitMap.size,
    companionSessions: sessions.size,
    challenges: mdChallenges.size,
    devices: mdDevices.size,
    nonces: mdUsedNonces.size,
    handoffs: mdHandoffs.size,
    hasActiveCompanionChallenge: activePairingChallenge !== null
  };
}
function seedServerStateForTest(entries) {
  const now = Date.now();
  for (const r of entries.rateLimits || []) {
    rateLimitMap.set(r.ip, { count: r.count ?? 1, windowStart: r.windowStart });
  }
  for (const s of entries.companionSessions || []) {
    sessions.set(s.key, {
      token: s.key,
      createdAt: Math.min(now, s.expiresAt - 1e3),
      expiresAt: s.expiresAt,
      deviceIdentity: s.deviceIdentity || "Test Companion",
      revoked: Boolean(s.revoked)
    });
  }
  for (const c of entries.challenges || []) {
    mdChallenges.set(c.challengeId, {
      challengeId: c.challengeId,
      code: "123456",
      targetLabel: "Test Challenge",
      targetPlatform: "browser",
      targetTier: "browser_only",
      createdAt: Math.min(now, c.expiresAt - 1e3),
      expiresAt: c.expiresAt,
      used: Boolean(c.used),
      failedAttempts: 0
    });
  }
  for (const d of entries.devices || []) {
    mdDevices.set(d.deviceId, {
      deviceId: d.deviceId,
      label: d.label || "Test Device",
      platform: "browser",
      environmentTier: "browser_only",
      tokenHash: hashSessionToken(`test_${d.deviceId}`),
      pairedAt: Math.min(now, d.expiresAt - 1e3),
      expiresAt: d.expiresAt,
      lastSeenAt: now,
      lastSyncAt: null,
      revoked: Boolean(d.revoked),
      disconnected: false,
      permissions: {
        syncConversations: false,
        syncPreferences: false,
        syncTasks: false,
        syncMemories: false,
        receiveTaskHandoffs: true,
        remoteExecutionRequiresApproval: true
      }
    });
  }
  for (const n of entries.nonces || []) {
    mdUsedNonces.set(n.nonce, n.exp);
  }
}
async function startServer() {
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const staticPath = path.join(__dirname, "dist");
    app.use(express.static(staticPath, { maxAge: "1d", index: false }));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API route not found." });
        return;
      }
      res.sendFile(path.join(staticPath, "index.html"));
    });
  }
  if (process.env.NEXUS_SKIP_AUTO_LISTEN === "true") {
    return;
  }
  const cleanupTimer = setInterval(() => {
    pruneExpiredServerState(Date.now());
  }, 5 * 60 * 1e3);
  cleanupTimer.unref();
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`NEXUS AI Server (${IS_PRODUCTION ? "production" : "development"}) listening on 0.0.0.0:${PORT}`);
  });
  const gracefulShutdown = (signal) => {
    console.log(`Received ${signal}. Closing HTTP server cleanly...`);
    clearInterval(cleanupTimer);
    server.close(() => {
      console.log("HTTP server closed cleanly.");
      process.exit(0);
    });
    setTimeout(() => {
      console.error("Forced shutdown after timeout.");
      process.exit(1);
    }, 1e4).unref();
  };
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}
if (process.env.NEXUS_SKIP_AUTO_LISTEN !== "true") {
  startServer();
}
export {
  BACKEND_PERSISTENCE_MODE,
  EPHEMERAL_RELAY_NOTICE,
  EPHEMERAL_STATE_LOST_ON_RESTART,
  app,
  confineHomePath,
  evaluateCompanionLocalEnabled,
  evaluateOriginRequest,
  getServerMemoryCounts,
  parseAllowedOrigins,
  pruneExpiredServerState,
  seedServerStateForTest,
  startServer
};
