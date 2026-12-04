import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PUBLIC_STUN_SERVERS,
  TURN_SERVERS_STORAGE_KEY,
  buildGuestRtcConfig,
  buildHostRtcConfig,
  clearSavedTurnServers,
  loadSavedTurnServers,
  parseAndValidateTurnServers,
  saveTurnServersToStorage,
} from '../iceServers';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  vi.stubGlobal('window', { localStorage: mockStorage });
  return store;
}

describe('iceServers localStorage & TURN snippet parser', () => {
  beforeEach(() => {
    installMockLocalStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses standard JSON array containing turn:/turns: entries', () => {
    const raw = JSON.stringify([
      { urls: 'turn:relay.example.com:80', username: 'u1', credential: 'p1' },
      { urls: 'turns:relay.example.com:443?transport=tcp', username: 'u1', credential: 'p1' },
    ]);
    const res = parseAndValidateTurnServers(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.servers).toHaveLength(2);
      expect(res.servers[0]).toEqual({
        urls: 'turn:relay.example.com:80',
        username: 'u1',
        credential: 'p1',
      });
    }
  });

  it('parses Metered iceServers: [...] JS snippet with unquoted keys, single quotes, and trailing commas', () => {
    const snippet = `
      // copied from Metered dashboard
      iceServers: [
        {
          urls: 'stun:stun.relay.metered.ca:80',
        },
        {
          urls: "turn:relay.example.net:80",
          username: 'demoUser',
          credential: "demoPass",
        },
        {
          urls: ["turns:relay.example.net:443?transport=tcp"],
          username: "demoUser",
          credential: "demoPass",
        },
      ],
    `;
    const res = parseAndValidateTurnServers(snippet);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.servers).toHaveLength(3);
      expect(res.servers[1]).toEqual({
        urls: 'turn:relay.example.net:80',
        username: 'demoUser',
        credential: 'demoPass',
      });
    }
  });

  it('rejects empty, invalid syntax, or STUN-only lists without turn:/turns:', () => {
    expect(parseAndValidateTurnServers('   ').ok).toBe(false);
    expect(parseAndValidateTurnServers('not an array').ok).toBe(false);
    expect(
      parseAndValidateTurnServers('[{"urls":"stun:stun.qq.com:3478"}]').ok,
    ).toBe(false);
    expect(
      parseAndValidateTurnServers('[{"urls":"http://invalid.example.com"}]').ok,
    ).toBe(false);
  });

  it('builds host and guest RTCConfiguration according to LAN/WAN and localStorage TURN', () => {
    // 1. No TURN saved -> host uses iceServers: [] even if enableWanRelay is requested
    expect(
      buildHostRtcConfig({ enableWanRelay: true, forceRelay: true }),
    ).toEqual({ iceServers: [], iceTransportPolicy: 'all' });

    // Guest without lan=1 uses PUBLIC_STUN_SERVERS
    expect(
      buildGuestRtcConfig({ lanOnly: false, forceRelay: true }),
    ).toEqual({ iceServers: PUBLIC_STUN_SERVERS, iceTransportPolicy: 'all' });

    // Guest with lan=1 uses iceServers: []
    expect(
      buildGuestRtcConfig({ lanOnly: true, forceRelay: false }),
    ).toEqual({ iceServers: [], iceTransportPolicy: 'all' });

    // 2. Save valid TURN to localStorage
    const saveRes = saveTurnServersToStorage(
      `iceServers: [{ urls: "turn:relay.example.com:80", username: "a", credential: "b" }]`,
    );
    expect(saveRes.ok).toBe(true);
    expect(loadSavedTurnServers()).toHaveLength(1);
    expect(window.localStorage.getItem(TURN_SERVERS_STORAGE_KEY)).toBeTruthy();

    // Host with WAN enabled merges PUBLIC_STUN_SERVERS + saved TURN
    const hostWan = buildHostRtcConfig({ enableWanRelay: true, forceRelay: true });
    expect(hostWan.iceServers).toHaveLength(PUBLIC_STUN_SERVERS.length + 1);
    expect(hostWan.iceTransportPolicy).toBe('relay');

    // Host with WAN disabled falls back to pure LAN iceServers: []
    const hostLan = buildHostRtcConfig({ enableWanRelay: false, forceRelay: true });
    expect(hostLan).toEqual({ iceServers: [], iceTransportPolicy: 'all' });

    // Guest without lan=1 merges PUBLIC_STUN_SERVERS + guest's saved TURN
    const guestWan = buildGuestRtcConfig({ lanOnly: false, forceRelay: true });
    expect(guestWan.iceServers).toHaveLength(PUBLIC_STUN_SERVERS.length + 1);
    expect(guestWan.iceTransportPolicy).toBe('relay');

    // Clear resets back to empty
    clearSavedTurnServers();
    expect(loadSavedTurnServers()).toEqual([]);
  });
});
