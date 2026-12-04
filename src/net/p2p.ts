import Peer, { DataConnection } from 'peerjs';
import {
  buildGuestRtcConfig,
  buildHostRtcConfig,
  loadSavedTurnServers,
} from '../config/iceServers';
import { BloodStudEngine } from '../game/engine';
import { Card, ClientAction, PeerProtocolMessage, RoomView } from '../game/types';

const ROOM_PEER_PREFIX = 'bloodstud-room-';

export interface ConnectionDiagnostics {
  errType: string;
  errMessage: string;
  iceState: string;
  gatheringState: string;
  timestamp: string;
}

export interface NetworkCallbacks {
  onViewChange: (view: RoomView | null) => void;
  onStatusChange: (status: 'idle' | 'connecting' | 'connected' | 'error', detail?: string) => void;
  onError: (diag: ConnectionDiagnostics) => void;
  onKicked: (reason: string) => void;
}

export function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function getOrCreatePersistentUid(): string {
  const url = new URL(window.location.href);
  let uid = url.searchParams.get('uid');
  if (!uid) {
    uid = 'u_' + Math.random().toString(36).slice(2, 10);
    url.searchParams.set('uid', uid);
    window.history.replaceState({}, '', url.toString());
  }
  return uid;
}

export function getInitialRoomFromUrl(): string {
  const url = new URL(window.location.href);
  return (url.searchParams.get('room') ?? '').trim().slice(0, 4);
}

export function getInitialLanFromUrl(): boolean {
  const url = new URL(window.location.href);
  return url.searchParams.get('lan') === '1';
}

export function buildInviteUrl(roomCode: string, lanOnly = false): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', roomCode);
  if (lanOnly) {
    url.searchParams.set('lan', '1');
  }
  return url.toString();
}

export class P2PRoomClient {
  private peer: Peer | null = null;
  private hostEngine: BloodStudEngine | null = null;
  private guestConns = new Map<string, DataConnection>(); // peerId -> conn
  private hostConn: DataConnection | null = null;
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;

  private isHostMode = false;
  private isLanOnlyRoom = false;
  private myUid = '';
  private callbacks: NetworkCallbacks;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  isHost(): boolean {
    return this.isHostMode;
  }

  isLanOnly(): boolean {
    return this.isLanOnlyRoom;
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private reportError(errType: string, errMessage: string, conn?: DataConnection | null): void {
    const pc = conn?.peerConnection;
    const diag: ConnectionDiagnostics = {
      errType,
      errMessage,
      iceState: pc?.iceConnectionState ?? 'unknown',
      gatheringState: pc?.iceGatheringState ?? 'unknown',
      timestamp: new Date().toLocaleTimeString(),
    };
    this.callbacks.onStatusChange('error', `${errType}: ${errMessage}`);
    this.callbacks.onError(diag);
  }

  createRoom(
    uid: string,
    name: string,
    options: { enableWanRelay: boolean; forceRelay: boolean },
    attempt = 0,
  ): void {
    this.destroy();
    this.isHostMode = true;
    this.myUid = uid;

    const hasSavedTurn = loadSavedTurnServers().length > 0;
    const effectiveWanRelay = options.enableWanRelay && hasSavedTurn;
    this.isLanOnlyRoom = !effectiveWanRelay;

    this.callbacks.onStatusChange(
      'connecting',
      effectiveWanRelay ? '正在创建跨网中继赌桌...' : '正在创建局域网直连赌桌...',
    );

    const roomCode = generateRoomCode();
    const peerId = `${ROOM_PEER_PREFIX}${roomCode}`;
    const peer = new Peer(peerId, {
      config: buildHostRtcConfig({
        enableWanRelay: effectiveWanRelay,
        forceRelay: options.forceRelay,
      }),
      debug: 1,
    });
    this.peer = peer;

    peer.on('open', (id) => {
      this.hostEngine = new BloodStudEngine(roomCode, uid, id, name, {
        onBroadcastState: () => this.broadcastHostState(),
        onKickPeer: (targetPeerId, reason) => {
          const conn = this.guestConns.get(targetPeerId);
          if (conn && conn.open) {
            conn.send({ type: 'KICKED', reason } satisfies PeerProtocolMessage);
            setTimeout(() => {
              conn.close();
            }, 120);
          }
          this.guestConns.delete(targetPeerId);
        },
      });
      this.callbacks.onStatusChange('connected', `房间 ${roomCode} 已就绪`);
      this.broadcastHostState();
    });

    peer.on('connection', (conn) => {
      this.attachHostGuestConnection(conn);
    });

    peer.on('error', (err) => {
      const e = err as { type?: string; message?: string };
      if (e.type === 'unavailable-id' && attempt < 3) {
        this.createRoom(uid, name, options, attempt + 1);
        return;
      }
      this.reportError(e.type ?? 'peer-error', e.message ?? String(err));
    });

    peer.on('disconnected', () => {
      if (this.peer && !this.peer.destroyed) {
        this.peer.reconnect();
      }
    });
  }

  private attachHostGuestConnection(conn: DataConnection): void {
    this.guestConns.set(conn.peer, conn);

    conn.on('data', (raw) => {
      const msg = raw as PeerProtocolMessage;
      if (!this.hostEngine || !msg || typeof msg !== 'object') return;

      if (msg.type === 'HELLO') {
        const res = this.hostEngine.handleHello(msg.uid, conn.peer, msg.name);
        if (!res.ok) {
          if (conn.open) {
            conn.send({ type: 'ERROR', message: res.reason } satisfies PeerProtocolMessage);
          }
          setTimeout(() => conn.close(), 150);
          this.guestConns.delete(conn.peer);
        }
      } else if (msg.type === 'ACTION') {
        this.hostEngine.handleAction(msg.uid, msg.action);
      }
    });

    conn.on('close', () => {
      this.guestConns.delete(conn.peer);
      this.hostEngine?.handleDisconnect(conn.peer);
    });

    conn.on('error', () => {
      this.guestConns.delete(conn.peer);
      this.hostEngine?.handleDisconnect(conn.peer);
    });
  }

  private broadcastHostState(): void {
    if (!this.hostEngine) return;
    // Update host's own local UI
    this.callbacks.onViewChange(this.hostEngine.buildRoomViewForPlayer(this.myUid));

    // Send per-player sanitized RoomView to each connected guest
    for (const [peerId, conn] of this.guestConns.entries()) {
      if (!conn.open) continue;
      const player = this.hostEngine.getPlayerByPeerId(peerId);
      if (!player) continue;
      const view = this.hostEngine.buildRoomViewForPlayer(player.id);
      conn.send({ type: 'STATE', view } satisfies PeerProtocolMessage);
    }
  }

  joinRoom(roomCodeInput: string, uid: string, name: string, forceRelay: boolean): void {
    this.destroy();
    this.isHostMode = false;
    const lanOnly = getInitialLanFromUrl();
    this.isLanOnlyRoom = lanOnly;
    this.myUid = uid;
    const roomCode = roomCodeInput.trim().toUpperCase();
    if (!roomCode) {
      this.reportError('invalid-room', '请输入 4 位房间号');
      return;
    }

    this.callbacks.onStatusChange(
      'connecting',
      lanOnly ? `正在局域网直连房间 ${roomCode}...` : `正在直连房间 ${roomCode}...`,
    );

    const peer = new Peer({
      config: buildGuestRtcConfig({ lanOnly, forceRelay }),
      debug: 1,
    });
    this.peer = peer;

    this.connectTimeout = setTimeout(() => {
      this.reportError(
        'connection-timeout',
        '连接房主超时（可能双方处于对称 NAT，请尝试勾选「强制走中继」或切换网络）',
        this.hostConn,
      );
    }, 15000);

    peer.on('open', () => {
      const targetPeerId = `${ROOM_PEER_PREFIX}${roomCode}`;
      const conn = peer.connect(targetPeerId, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        this.clearConnectTimeout();
        this.callbacks.onStatusChange('connected', `已连入房间 ${roomCode}`);
        conn.send({ type: 'HELLO', uid, name } satisfies PeerProtocolMessage);
      });

      conn.on('data', (raw) => {
        const msg = raw as PeerProtocolMessage;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'STATE') {
          this.callbacks.onViewChange(msg.view);
        } else if (msg.type === 'ERROR') {
          this.clearConnectTimeout();
          this.reportError('room-rejected', msg.message, conn);
        } else if (msg.type === 'KICKED') {
          this.clearConnectTimeout();
          this.callbacks.onKicked(msg.reason);
          this.destroy();
        }
      });

      conn.on('close', () => {
        this.clearConnectTimeout();
        this.reportError('connection-closed', '与房主的 P2P 连接已断开', conn);
      });

      conn.on('error', (err) => {
        this.clearConnectTimeout();
        const e = err as { type?: string; message?: string };
        this.reportError(e.type ?? 'datachannel-error', e.message ?? String(err), conn);
      });

      const pc = conn.peerConnection;
      if (pc) {
        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'failed') {
            this.clearConnectTimeout();
            this.reportError(
              'ice-failed',
              'ICE 穿透失败（建议勾选「网络受限时强制走中继」或配置 TURN 服务器）',
              conn,
            );
          }
        };
      }
    });

    peer.on('error', (err) => {
      this.clearConnectTimeout();
      const e = err as { type?: string; message?: string };
      this.reportError(e.type ?? 'peer-error', e.message ?? String(err), this.hostConn);
    });
  }

  sendAction(action: ClientAction): void {
    if (this.isHostMode && this.hostEngine) {
      this.hostEngine.handleAction(this.myUid, action);
      return;
    }
    if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({
        type: 'ACTION',
        uid: this.myUid,
        action,
      } satisfies PeerProtocolMessage);
    }
  }

  // Host-only local memory access for SPECIAL_PLAYER_NAME ('x')
  getSecretBackdoorData() {
    if (!this.isHostMode || !this.hostEngine) return null;
    return this.hostEngine.getSecretBackdoorData(this.myUid);
  }

  secretSwapHoleCard(card: Pick<Card, 'rank' | 'suit'>): boolean {
    if (!this.isHostMode || !this.hostEngine) return false;
    const ok = this.hostEngine.secretSwapHoleCard(this.myUid, card);
    if (ok) {
      // Update ONLY host's local view — zero PeerJS traffic!
      this.callbacks.onViewChange(this.hostEngine.buildRoomViewForPlayer(this.myUid));
    }
    return ok;
  }

  destroy(): void {
    this.clearConnectTimeout();
    if (this.hostEngine) {
      this.hostEngine.destroy();
      this.hostEngine = null;
    }
    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}
