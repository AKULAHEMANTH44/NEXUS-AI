/**
 * Shared Secret Scrubbing Utilities (Client-Side)
 * Ensures Bearer tokens, API keys, passwords, session credentials, and auth headers
 * are never written in plain text to browser localStorage, UI activity logs, or exports.
 */

const SENSITIVE_KEY_PATTERN =
  /^(token|secret|password|passwd|passphrase|apikey|api_key|privatekey|private_key|authorization|credentials|credential|authtoken|auth_token|sessiontoken|session_token|sessionid|session_id|accesstoken|access_token|refreshtoken|refresh_token|cookie|set_cookie)$/i;

export function redactSensitiveText(input: string): string {
  if (!input) return input;
  return input
    // Proprietary NEXUS tokens
    .replace(/nexus_md_[A-Za-z0-9_.-]+/gi, '[REDACTED_MD_TOKEN]')
    .replace(/nexus_sec_[A-Za-z0-9_.-]+/gi, '[REDACTED_COMPANION_TOKEN]')
    // Authorization headers & Bearer/Basic tokens (preserve scheme prefix when present, mask credential)
    .replace(/\b(Authorization)\s*[:=]\s*(Bearer|Basic|Token)\s+[A-Za-z0-9._+/=-]+/gi, '$1: $2 [REDACTED]')
    .replace(/\b(Authorization)\s*[:=]\s*(?!(?:Bearer|Basic|Token)\b)("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1: [REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._+/=-]+/gi, 'Bearer [REDACTED]')
    // Common third-party/cloud API key formats
    .replace(/\b(sk_live_|sk_test_|pk_live_|pk_test_|rk_live_|ghp_|gho_|ghu_|ghs_|xox[baprs]-|AIza)[A-Za-z0-9._-]{6,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_API_KEY]')
    // Header-style key values like x-api-key: ...
    .replace(/\b(x-api-key|x-auth-token|x-session-token)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1: [REDACTED]')
    // Key-value secret assignments in logs/commands
    .replace(
      /\b(password|passwd|passphrase|api_key|apikey|private_key|secret|client_secret|credentials|credential|auth_token|session_token|session_id|access_token|refresh_token|cookie)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1=[REDACTED]'
    );
}

export function redactSensitiveObject<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return redactSensitiveText(value) as unknown as T;
  }
  try {
    const serialized = JSON.stringify(value, (key, val) => {
      if (key && SENSITIVE_KEY_PATTERN.test(key)) {
        return '[REDACTED]';
      }
      if (typeof val === 'string') {
        return redactSensitiveText(val);
      }
      return val;
    });
    return JSON.parse(serialized) as T;
  } catch {
    return value;
  }
}
