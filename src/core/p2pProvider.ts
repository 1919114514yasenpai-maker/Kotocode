import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

export type ConnectionState = 'offline' | 'signaling' | 'connected' | 'error';

export interface PeerInfo {
  peerId: string;
  name: string;
  color: string;
  transport: 'webrtc' | 'relay';
  activeFile?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

const PEER_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#ef4444',
];

export function generatePeerColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PEER_COLORS[hash % PEER_COLORS.length];
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

interface RemotePeerSession {
  peerId: string;
  name: string;
  color: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
}

export interface P2PStatusSnapshot {
  roomId: string | null;
  connectionState: ConnectionState;
  peers: PeerInfo[];
  localPeerId: string;
  lastError: string | null;
  hasPassword: boolean;
  passwordRequired: boolean;
  passwordError: string | null;
}

export class YjsWebRTCProvider {
  public readonly doc: Y.Doc;
  public readonly awareness: awarenessProtocol.Awareness;
  public readonly localPeerId: string;
  private idb: IndexeddbPersistence | null = null;
  private ws: WebSocket | null = null;
  private roomId: string | null = null;
  private roomPassword = '';
  private hasPassword = false;
  private passwordRequired = false;
  private passwordError: string | null = null;
  private passwordRejected = false;
  private localName: string;
  private localColor: string;
  private peers = new Map<string, RemotePeerSession>();
  private connectionState: ConnectionState = 'offline';
  private lastError: string | null = null;
  private listeners = new Set<(status: P2PStatusSnapshot) => void>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manualDisconnected = false;

  constructor(doc: Y.Doc, workspaceKey: string, userName: string, userColor?: string) {
    this.doc = doc;
    this.localPeerId = generateId();
    this.localName = userName || 'User';
    this.localColor = userColor || generatePeerColor(this.localPeerId);
    this.awareness = new awarenessProtocol.Awareness(this.doc);

    this.awareness.setLocalStateField('user', {
      name: this.localName,
      color: this.localColor,
      peerId: this.localPeerId,
    });

    if (typeof indexedDB !== 'undefined') {
      this.idb = new IndexeddbPersistence(workspaceKey, this.doc);
    }

    this.doc.on('update', this.handleDocUpdate);
    this.awareness.on('update', this.handleAwarenessUpdate);
  }

  public async waitForIndexedDB(): Promise<void> {
    if (!this.idb) return;
    await this.idb.whenSynced;
  }

  public subscribe(cb: (status: P2PStatusSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getStatus());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getStatus(): P2PStatusSnapshot {
    const awarenessStates = this.awareness.getStates();
    const peerList: PeerInfo[] = [];

    for (const session of this.peers.values()) {
      let activeFile: string | undefined;
      for (const state of awarenessStates.values()) {
        const u = state?.user as { peerId?: string; activeFile?: string } | undefined;
        if (u?.peerId === session.peerId) {
          activeFile = u.activeFile;
          break;
        }
      }
      peerList.push({
        peerId: session.peerId,
        name: session.name,
        color: session.color,
        transport: session.dc?.readyState === 'open' ? 'webrtc' : 'relay',
        activeFile,
      });
    }

    return {
      roomId: this.roomId,
      connectionState: this.connectionState,
      peers: peerList,
      localPeerId: this.localPeerId,
      lastError: this.lastError,
      hasPassword: this.hasPassword,
      passwordRequired: this.passwordRequired,
      passwordError: this.passwordError,
    };
  }

  private emitStatus(): void {
    const snap = this.getStatus();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  public updateUserProfile(name: string, color?: string): void {
    this.localName = name.trim() || 'User';
    if (color) this.localColor = color;
    const prev = (this.awareness.getLocalState()?.user as Record<string, unknown>) || {};
    this.awareness.setLocalStateField('user', {
      ...prev,
      name: this.localName,
      color: this.localColor,
      peerId: this.localPeerId,
    });
    this.emitStatus();
  }

  public setActiveFile(filePath: string | null): void {
    const prev = (this.awareness.getLocalState()?.user as Record<string, unknown>) || {};
    this.awareness.setLocalStateField('user', {
      ...prev,
      name: this.localName,
      color: this.localColor,
      peerId: this.localPeerId,
      activeFile: filePath || undefined,
    });
  }

  public connectRoom(roomId: string, password = ''): void {
    const cleanRoom = roomId.trim();
    if (!cleanRoom) return;
    if (
      this.roomId === cleanRoom &&
      this.roomPassword === password &&
      !this.passwordRequired &&
      this.ws &&
      this.ws.readyState <= WebSocket.OPEN
    ) {
      return;
    }

    this.disconnectRoom();
    this.manualDisconnected = false;
    this.roomId = cleanRoom;
    this.roomPassword = password;
    this.hasPassword = password.length > 0;
    this.passwordRequired = false;
    this.passwordError = null;
    this.passwordRejected = false;
    this.lastError = null;
    this.connectionState = 'signaling';
    this.emitStatus();
    this.openSignalingSocket();
  }

  private openSignalingSocket(): void {
    if (!this.roomId || typeof window === 'undefined') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws-signal`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws || !this.roomId) return;
        this.connectionState = 'signaling';
        this.lastError = null;
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: this.roomId,
            peerId: this.localPeerId,
            name: this.localName,
            color: this.localColor,
            password: this.roomPassword,
          }),
        );
        this.emitStatus();

        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = async (event) => {
        let data: {
          type: string;
          hasPassword?: boolean;
          code?: string;
          message?: string;
          peers?: Array<{ peerId: string; name: string; color: string }>;
          peer?: { peerId: string; name: string; color: string };
          peerId?: string;
          from?: string;
          name?: string;
          color?: string;
          payload?: {
            kind: 'offer' | 'answer' | 'ice';
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
          };
        };
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (data.type === 'join-error') {
          this.passwordRequired = true;
          this.passwordRejected = true;
          this.hasPassword = true;
          this.passwordError =
            typeof data.message === 'string'
              ? data.message
              : 'ルームパスワードが必要です。';
          this.lastError = this.passwordError;
          this.connectionState = 'error';
          this.emitStatus();
          return;
        }

        if (data.type === 'peers' && Array.isArray(data.peers)) {
          this.connectionState = 'connected';
          this.hasPassword = Boolean(data.hasPassword);
          this.passwordRequired = false;
          this.passwordError = null;
          this.passwordRejected = false;
          this.lastError = null;
          this.emitStatus();
          for (const p of data.peers) {
            if (p.peerId !== this.localPeerId) {
              const shouldInitiate = this.localPeerId < p.peerId;
              await this.ensurePeerSession(p.peerId, p.name, p.color, shouldInitiate);
              this.sendInitialSyncViaRelay(p.peerId);
            }
          }
        } else if (data.type === 'peer-joined' && data.peer) {
          const p = data.peer;
          if (p.peerId !== this.localPeerId) {
            const shouldInitiate = this.localPeerId < p.peerId;
            await this.ensurePeerSession(p.peerId, p.name, p.color, shouldInitiate);
            this.sendInitialSyncViaRelay(p.peerId);
          }
        } else if (data.type === 'peer-left' && data.peerId) {
          this.removePeer(data.peerId);
        } else if (data.type === 'signal' && data.from && data.payload) {
          await this.handleSignal(
            data.from,
            data.name || 'Peer',
            data.color || generatePeerColor(data.from),
            data.payload,
          );
        } else if (data.type === 'yjs-relay' && data.from && typeof data.payload === 'string') {
          const bytes = base64ToUint8(data.payload);
          const session = this.peers.get(data.from);
          this.handleIncomingYjsBytes(bytes, session, (reply) => {
            this.sendRelayBytes(data.from!, reply);
          });
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.lastError = 'シグナリングサーバーへの接続に失敗しました（ローカル編集は継続できます）';
        this.connectionState = 'error';
        this.emitStatus();
      };

      ws.onclose = () => {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.ws !== ws) return;
        this.ws = null;
        if (!this.manualDisconnected && this.roomId && !this.passwordRejected) {
          this.connectionState = navigator.onLine ? 'signaling' : 'offline';
          this.emitStatus();
          if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => {
            if (!this.manualDisconnected && this.roomId && !this.passwordRejected) {
              this.openSignalingSocket();
            }
          }, 3000);
        }
      };
    } catch {
      this.connectionState = 'error';
      this.lastError = 'WebSocketの初期化に失敗しました';
      this.emitStatus();
    }
  }

  private async ensurePeerSession(
    peerId: string,
    name: string,
    color: string,
    createOffer: boolean,
  ): Promise<RemotePeerSession> {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(ICE_SERVERS);
    const session: RemotePeerSession = {
      peerId,
      name,
      color,
      pc,
      dc: null,
      pendingIce: [],
      remoteDescSet: false,
    };
    this.peers.set(peerId, session);
    this.emitStatus();

    pc.onicecandidate = (event) => {
      if (event.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'signal',
            to: peerId,
            payload: { kind: 'ice', candidate: event.candidate.toJSON() },
          }),
        );
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId);
      } else {
        this.emitStatus();
      }
    };

    pc.ondatachannel = (event) => {
      this.bindDataChannel(session, event.channel);
    };

    if (createOffer) {
      const dc = pc.createDataChannel('kotocode-yjs', { ordered: true });
      this.bindDataChannel(session, dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'signal',
            to: peerId,
            payload: { kind: 'offer', sdp: pc.localDescription },
          }),
        );
      }
    }

    return session;
  }

  private async handleSignal(
    from: string,
    name: string,
    color: string,
    payload: {
      kind: 'offer' | 'answer' | 'ice';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    },
  ): Promise<void> {
    const session = await this.ensurePeerSession(from, name, color, false);
    const pc = session.pc;

    if (payload.kind === 'offer' && payload.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      session.remoteDescSet = true;
      for (const c of session.pendingIce) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      session.pendingIce = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'signal',
            to: from,
            payload: { kind: 'answer', sdp: pc.localDescription },
          }),
        );
      }
    } else if (payload.kind === 'answer' && payload.sdp) {
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        session.remoteDescSet = true;
        for (const c of session.pendingIce) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        session.pendingIce = [];
      }
    } else if (payload.kind === 'ice' && payload.candidate) {
      if (session.remoteDescSet) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      } else {
        session.pendingIce.push(payload.candidate);
      }
    }
  }

  private bindDataChannel(session: RemotePeerSession, dc: RTCDataChannel): void {
    // Explicit arraybuffer for Firefox/Safari/Chrome interoperability
    dc.binaryType = 'arraybuffer';
    session.dc = dc;

    dc.onopen = () => {
      this.emitStatus();
      // Send initial Sync Step 1
      const syncEncoder = encoding.createEncoder();
      encoding.writeVarUint(syncEncoder, MSG_SYNC);
      syncProtocol.writeSyncStep1(syncEncoder, this.doc);
      this.sendRaw(dc, encoding.toUint8Array(syncEncoder));

      // Send local awareness state
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
      );
      this.sendRaw(dc, encoding.toUint8Array(awarenessEncoder));
    };

    dc.onmessage = (event) => {
      let bytes: Uint8Array;
      if (event.data instanceof ArrayBuffer) {
        bytes = new Uint8Array(event.data);
      } else if (ArrayBuffer.isView(event.data)) {
        bytes = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
      } else {
        return;
      }

      const decoder = decoding.createDecoder(bytes);
      this.handleIncomingYjsBytes(bytes, session, (reply) => {
        this.sendRaw(dc, reply);
      });
      void decoder;
    };

    dc.onclose = () => {
      this.emitStatus();
    };
  }

  private handleIncomingYjsBytes(
    bytes: Uint8Array,
    session: RemotePeerSession | undefined,
    replyFn: (replyBytes: Uint8Array) => void,
  ): void {
    const decoder = decoding.createDecoder(bytes);
    const msgType = decoding.readVarUint(decoder);

    if (msgType === MSG_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
      if (encoding.length(encoder) > 1) {
        replyFn(encoding.toUint8Array(encoder));
      }
    } else if (msgType === MSG_AWARENESS) {
      const update = decoding.readVarUint8Array(decoder);
      awarenessProtocol.applyAwarenessUpdate(this.awareness, update, session ?? 'relay');
      this.emitStatus();
    }
  }

  private sendInitialSyncViaRelay(targetPeerId: string): void {
    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MSG_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, this.doc);
    this.sendRelayBytes(targetPeerId, encoding.toUint8Array(syncEncoder));

    const awarenessEncoder = encoding.createEncoder();
    encoding.writeVarUint(awarenessEncoder, MSG_AWARENESS);
    encoding.writeVarUint8Array(
      awarenessEncoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
    );
    this.sendRelayBytes(targetPeerId, encoding.toUint8Array(awarenessEncoder));
  }

  private sendRelayBytes(targetPeerId: string, data: Uint8Array): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'yjs-relay',
        to: targetPeerId,
        payload: uint8ToBase64(data),
      }),
    );
  }

  private sendRaw(dc: RTCDataChannel | null, data: Uint8Array): void {
    if (!dc || dc.readyState !== 'open') return;
    try {
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      dc.send(copy.buffer);
    } catch {
      // Channel might have closed mid-send
    }
  }

  private broadcastBytes(data: Uint8Array): void {
    for (const session of this.peers.values()) {
      if (session.dc && session.dc.readyState === 'open') {
        this.sendRaw(session.dc, data);
      } else {
        this.sendRelayBytes(session.peerId, data);
      }
    }
  }

  private handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === this) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.broadcastBytes(encoding.toUint8Array(encoder));
  };

  private handleAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    const changedClients = added.concat(updated, removed);
    if (origin === 'local' || origin === null || typeof origin !== 'object') {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedClients),
      );
      this.broadcastBytes(encoding.toUint8Array(encoder));
    }
    this.emitStatus();
  };

  private removePeer(peerId: string): void {
    const session = this.peers.get(peerId);
    if (!session) return;
    try {
      session.dc?.close();
      session.pc.close();
    } catch {
      // Ignore close errors
    }
    this.peers.delete(peerId);

    // Clean up awareness states belonging to this peer
    const toRemove: number[] = [];
    for (const [clientId, state] of this.awareness.getStates()) {
      const u = state?.user as { peerId?: string } | undefined;
      if (u?.peerId === peerId) {
        toRemove.push(clientId);
      }
    }
    if (toRemove.length > 0) {
      awarenessProtocol.removeAwarenessStates(this.awareness, toRemove, 'peer-disconnect');
    }
    this.emitStatus();
  }

  public disconnectRoom(): void {
    this.manualDisconnected = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave' }));
        }
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.roomId = null;
    this.connectionState = 'offline';
    this.lastError = null;
    this.emitStatus();
  }

  public destroy(): void {
    this.disconnectRoom();
    this.doc.off('update', this.handleDocUpdate);
    this.awareness.off('update', this.handleAwarenessUpdate);
    this.awareness.destroy();
    this.idb?.destroy();
    this.listeners.clear();
  }
}
