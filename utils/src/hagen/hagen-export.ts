import type { AgentCheckpoint } from './hagen.graph';

const REDACTED = '[REDACTED]';

// Export only recorded tool exchanges and the final decision, not the raw
// checkpoint, model instructions, provider request, or environment.
export function recordedHagenDiagnostics(checkpoint?: AgentCheckpoint) {
  const exchanges = Array.isArray(checkpoint?.exchanges)
    ? checkpoint.exchanges
    : [];
  return {
    checkpointAvailable: Array.isArray(checkpoint?.exchanges),
    model: checkpoint?.model ?? null,
    tokenUsage: checkpoint?.tokenUsage ?? null,
    toolCalls: exchanges.map(({ call, result }, index) => ({
      step: index + 1,
      tool: call.name,
      arguments: call.args,
      result,
    })),
    finalDecision: checkpoint?.finish ?? null,
  };
}

function credentialField(key: string) {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    /(?:apikey|password|passwordhash|clientsecret|privatekey|accesstoken|refreshtoken|sessiontoken|authtoken|databaseurl|connectionstring)$/.test(
      normalized,
    ) ||
    ['authorization', 'cookie', 'setcookie', 'secret', 'token', 'dsn'].includes(
      normalized,
    )
  );
}

function redactText(value: string) {
  return (
    value
      .replace(/\bAIza[\w-]{25,}\b/g, REDACTED)
      .replace(/\bsk-[\w-]{20,}\b/g, REDACTED)
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, REDACTED)
      .replace(
        /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
        REDACTED,
      )
      .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/_.=-]{12,}/gi, `$1 ${REDACTED}`)
      .replace(
        /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s"'<>]+/gi,
        REDACTED,
      )
      // Also covers credential fields in truncated JSON previews or pasted
      // environment assignments, rather than only structured object keys.
      .replace(
        /(["']?(?:[\w-]*api[_-]?key|[\w-]*password(?:[_-]?hash)?|[\w-]*(?:access|refresh|session|auth)[_-]?token|client[_-]?secret|authorization|cookie|private[_-]?key)["']?\s*[:=]\s*)(?:\[REDACTED\]|"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}\]]+)/gi,
        `$1${REDACTED}`,
      )
  );
}

/** Best-effort secret redaction. Planning and personal data remain intact. */
export function redactHagenExport<T>(value: T): T {
  if (typeof value === 'string') return redactText(value) as T;
  if (Array.isArray(value)) return value.map(redactHagenExport) as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        credentialField(key) ? REDACTED : redactHagenExport(entry),
      ]),
    ) as T;
  }
  return value;
}
