export const PUBLIC_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.qq.com:3478' },
  { urls: 'stun:stun.miwifi.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
];

export const TURN_SERVERS_STORAGE_KEY = 'blood_stud_turn_servers';

export type TurnParseResult =
  | { ok: true; servers: RTCIceServer[]; normalizedJson: string }
  | { ok: false; error: string };

/**
 * Extracts and normalizes a JS/JSON array literal (e.g. Metered's `iceServers: [...]`
 * snippet or a standard JSON array) into strict JSON without using eval.
 */
function normalizeArraySnippetToJson(rawInput: string): string {
  const start = rawInput.indexOf('[');
  const end = rawInput.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('未找到有效的数组结构 `[ ... ]`，请粘贴完整 JSON 数组或 Metered 的 iceServers 片段');
  }

  const slice = rawInput.slice(start, end + 1);
  let out = '';
  let inDouble = false;
  let inSingle = false;

  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i]!;
    const next = slice[i + 1];

    if (inDouble) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (inSingle) {
      if (ch === '\\' && next !== undefined) {
        if (next === "'") {
          out += "'";
        } else {
          out += ch + next;
        }
        i++;
      } else if (ch === "'") {
        out += '"';
        inSingle = false;
      } else if (ch === '"') {
        out += '\\"';
      } else {
        out += ch;
      }
      continue;
    }

    // Outside strings: skip // or /* */ comments
    if (ch === '/' && next === '/') {
      while (i < slice.length && slice[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < slice.length && !(slice[i] === '*' && slice[i + 1] === '/')) i++;
      i++;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      out += '"';
    } else if (ch === "'") {
      inSingle = true;
      out += '"';
    } else {
      out += ch;
    }
  }

  // Quote unquoted object keys outside of strings by running regex only on non-string tokens
  const tokens = out.match(/"(?:\\.|[^"\\])*"|[^"]+/g) ?? [];
  const quoted = tokens
    .map((tok) => {
      if (tok.startsWith('"')) return tok;
      return tok.replace(/([{,]\s*)([a-zA-Z_$][\w$]*)(\s*:)/g, '$1"$2"$3');
    })
    .join('');

  // Strip trailing commas before } or ] (only outside strings)
  const finalTokens = quoted.match(/"(?:\\.|[^"\\])*"|[^"]+/g) ?? [];
  return finalTokens
    .map((tok) => {
      if (tok.startsWith('"')) return tok;
      return tok.replace(/,(\s*[}\]])/g, '$1');
    })
    .join('');
}

function isTurnUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.startsWith('turn:') || lower.startsWith('turns:');
}

function isValidIceUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return (
    lower.startsWith('stun:') ||
    lower.startsWith('stuns:') ||
    lower.startsWith('turn:') ||
    lower.startsWith('turns:')
  );
}

/**
 * Parses and validates TURN server entries from either a JSON array or a
 * Metered `iceServers: [...]` JS snippet. Requires at least one valid turn:/turns: URL.
 */
export function parseAndValidateTurnServers(rawInput: string): TurnParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: '配置内容不能为空' };
  }

  let parsed: unknown;
  try {
    const jsonText = normalizeArraySnippetToJson(trimmed);
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `格式解析失败：${err.message}`
          : '无法解析配置，请检查 JSON 或 JS 数组格式',
    };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, error: '配置必须是非空数组（至少包含一条 TURN 服务器配置）' };
  }

  const normalizedServers: RTCIceServer[] = [];
  let hasTurnEntry = false;

  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `第 ${i + 1} 项必须是对象` };
    }

    const record = item as Record<string, unknown>;
    const rawUrls = record.urls;
    const urlList: string[] = [];

    if (typeof rawUrls === 'string') {
      urlList.push(rawUrls.trim());
    } else if (Array.isArray(rawUrls) && rawUrls.every((u) => typeof u === 'string')) {
      for (const u of rawUrls) urlList.push((u as string).trim());
    } else {
      return { ok: false, error: `第 ${i + 1} 项缺少有效的 urls 字段` };
    }

    if (urlList.length === 0 || urlList.some((u) => !isValidIceUrl(u))) {
      return {
        ok: false,
        error: `第 ${i + 1} 项包含无效的 ICE URL（须以 stun:、turn: 或 turns: 开头）`,
      };
    }

    const entryHasTurn = urlList.some(isTurnUrl);
    if (entryHasTurn) {
      hasTurnEntry = true;
    }

    const server: RTCIceServer = {
      urls: urlList.length === 1 ? urlList[0]! : urlList,
    };
    if (typeof record.username === 'string' && record.username.length > 0) {
      server.username = record.username;
    }
    if (typeof record.credential === 'string' && record.credential.length > 0) {
      server.credential = record.credential;
    }
    normalizedServers.push(server);
  }

  if (!hasTurnEntry) {
    return {
      ok: false,
      error: '配置中至少需要包含一条有效的 turn: 或 turns: 中继服务器条目',
    };
  }

  return {
    ok: true,
    servers: normalizedServers,
    normalizedJson: JSON.stringify(normalizedServers, null, 2),
  };
}

export function loadSavedTurnServers(): RTCIceServer[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const raw = window.localStorage.getItem(TURN_SERVERS_STORAGE_KEY);
  if (!raw) return [];
  const res = parseAndValidateTurnServers(raw);
  return res.ok ? res.servers : [];
}

export function loadSavedTurnRawJson(): string {
  const servers = loadSavedTurnServers();
  return servers.length > 0 ? JSON.stringify(servers, null, 2) : '';
}

export function saveTurnServersToStorage(rawInput: string): TurnParseResult {
  const res = parseAndValidateTurnServers(rawInput);
  if (res.ok && typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(TURN_SERVERS_STORAGE_KEY, res.normalizedJson);
  }
  return res;
}

export function clearSavedTurnServers(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(TURN_SERVERS_STORAGE_KEY);
  }
}

export function buildHostRtcConfig(options: {
  enableWanRelay: boolean;
  forceRelay: boolean;
}): RTCConfiguration {
  const savedTurn = loadSavedTurnServers();
  if (options.enableWanRelay && savedTurn.length > 0) {
    return {
      iceServers: [...PUBLIC_STUN_SERVERS, ...savedTurn],
      iceTransportPolicy: options.forceRelay ? 'relay' : 'all',
    };
  }
  // Pure LAN mode
  return {
    iceServers: [],
    iceTransportPolicy: 'all',
  };
}

export function buildGuestRtcConfig(options: {
  lanOnly: boolean;
  forceRelay: boolean;
}): RTCConfiguration {
  if (options.lanOnly) {
    return {
      iceServers: [],
      iceTransportPolicy: 'all',
    };
  }
  const savedTurn = loadSavedTurnServers();
  return {
    iceServers: [...PUBLIC_STUN_SERVERS, ...savedTurn],
    iceTransportPolicy: options.forceRelay && savedTurn.length > 0 ? 'relay' : 'all',
  };
}
