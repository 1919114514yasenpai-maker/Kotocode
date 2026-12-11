// Lightweight MQTT 3.1.1 over WebSocket signaling & WebCrypto AES-256-GCM room encryption
// Enables zero-config serverless WebRTC P2P collaboration on static/serverless hosts (e.g., Vercel)

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PUBLIC_MQTT_WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function sendWsBytes(ws: WebSocket, bytes: Uint8Array): void {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  ws.send(buf);
}

function encodeRemainingLength(len: number): Uint8Array {
  const bytes: number[] = [];
  let x = len;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 128;
    bytes.push(encodedByte);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function encodeUtf8Field(str: string): Uint8Array {
  const utf8 = textEncoder.encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

export function encodeMqttConnect(
  clientId: string,
  willTopic?: string,
  willPayload?: string,
): Uint8Array {
  const hasWill = Boolean(willTopic && willPayload !== undefined);
  const flags = 0x02 | (hasWill ? 0x04 : 0x00); // CleanSession=1 + optional Will
  const varHeader = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol level 4 (3.1.1)
    flags,
    0x00, 0x28, // KeepAlive 40s
  ]);

  const payloadParts: Uint8Array[] = [encodeUtf8Field(clientId)];
  if (hasWill && willTopic && willPayload !== undefined) {
    payloadParts.push(encodeUtf8Field(willTopic));
    payloadParts.push(encodeUtf8Field(willPayload));
  }
  const body = concatBytes(varHeader, ...payloadParts);
  return concatBytes(new Uint8Array([0x10]), encodeRemainingLength(body.length), body);
}

export function encodeMqttSubscribe(packetId: number, topic: string): Uint8Array {
  const varHeader = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const payload = concatBytes(encodeUtf8Field(topic), new Uint8Array([0x00])); // QoS 0
  const body = concatBytes(varHeader, payload);
  return concatBytes(new Uint8Array([0x82]), encodeRemainingLength(body.length), body);
}

export function encodeMqttPublish(topic: string, payloadText: string): Uint8Array {
  const topicField = encodeUtf8Field(topic);
  const payloadBytes = textEncoder.encode(payloadText);
  const body = concatBytes(topicField, payloadBytes);
  return concatBytes(new Uint8Array([0x30]), encodeRemainingLength(body.length), body);
}

export function encodeMqttPingreq(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeMqttDisconnect(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface DecodedMqttPacket {
  packetType: number;
  topic?: string;
  payload?: string;
  returnCode?: number;
}

export function decodeMqttPackets(buffer: Uint8Array): {
  packets: DecodedMqttPacket[];
  rest: Uint8Array;
} {
  const packets: DecodedMqttPacket[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const packetType = (firstByte >> 4) & 0x0f;

    let multiplier = 1;
    let remainingLength = 0;
    let headerLenBytes = 0;
    let incompleteHeader = false;

    for (let i = 1; i <= 4; i++) {
      if (offset + i >= buffer.length) {
        incompleteHeader = true;
        break;
      }
      const b = buffer[offset + i];
      remainingLength += (b & 0x7f) * multiplier;
      multiplier *= 128;
      headerLenBytes = i;
      if ((b & 0x80) === 0) break;
    }

    if (incompleteHeader) break;
    const totalLen = 1 + headerLenBytes + remainingLength;
    if (offset + totalLen > buffer.length) break;

    const bodyStart = offset + 1 + headerLenBytes;
    const body = buffer.subarray(bodyStart, bodyStart + remainingLength);

    if (packetType === 2 && body.length >= 2) {
      // CONNACK
      packets.push({ packetType, returnCode: body[1] });
    } else if (packetType === 3 && body.length >= 2) {
      // PUBLISH
      const qos = (firstByte >> 1) & 0x03;
      const topicLen = (body[0] << 8) | body[1];
      let pos = 2;
      const topic = textDecoder.decode(body.subarray(pos, pos + topicLen));
      pos += topicLen;
      if (qos > 0) pos += 2;
      const payload = textDecoder.decode(body.subarray(pos));
      packets.push({ packetType, topic, payload });
    } else {
      packets.push({ packetType });
    }

    offset += totalLen;
  }

  return {
    packets,
    rest: offset === 0 ? buffer : buffer.slice(offset),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function deriveOpaqueRoomTopic(roomId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(`kotocode-topic-v1:${roomId}`),
  );
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `kotocode/v1/room/${hex.slice(0, 24)}`;
}

export async function deriveRoomAesKey(roomId: string, password: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(`${roomId}\0${password}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: textEncoder.encode('kotocode-e2ee-v1'),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptRoomPayload(
  key: CryptoKey,
  payload: unknown,
): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = textEncoder.encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return {
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptRoomPayload<T>(
  key: CryptoKey,
  ivB64: string,
  ctB64: string,
): Promise<T> {
  const iv = base64ToBytes(ivB64);
  const ct = base64ToBytes(ctB64);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const ctCopy = new Uint8Array(ct.byteLength);
  ctCopy.set(ct);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    ctCopy,
  );
  return JSON.parse(textDecoder.decode(decrypted)) as T;
}

export interface MqttEnvelope {
  from: string;
  to?: string;
  type: 'presence' | 'signal' | 'yjs-relay' | 'leave';
  hasPassword: boolean;
  iv?: string;
  ct?: string;
}

export interface MqttSignalingCallbacks {
  onConnected: () => void;
  onJoinError: (code: 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD', message: string) => void;
  onPeerPresence: (peer: { peerId: string; name: string; color: string }) => void;
  onPeerLeft: (peerId: string) => void;
  onSignal: (from: string, name: string, color: string, payload: unknown) => void;
  onYjsRelay: (from: string, payload: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export class MqttEncryptedSignalingClient {
  private ws: WebSocket | null = null;
  private topic = '';
  private aesKey: CryptoKey | null = null;
  private rxBuffer: Uint8Array = new Uint8Array(0);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private knownPeers = new Map<string, number>();

  constructor(
    private readonly roomId: string,
    private readonly peerId: string,
    private readonly name: string,
    private readonly color: string,
    private readonly password: string,
    private readonly callbacks: MqttSignalingCallbacks,
  ) {}

  public async connect(): Promise<void> {
    this.topic = await deriveOpaqueRoomTopic(this.roomId);
    this.aesKey = await deriveRoomAesKey(this.roomId, this.password);
    await this.tryBroker(0);
  }

  private async tryBroker(index: number): Promise<void> {
    if (this.closed || index >= PUBLIC_MQTT_WSS_BROKERS.length) {
      if (!this.closed) {
        this.callbacks.onError('シグナリングブローカーへの接続に失敗しました（ローカル編集は継続できます）');
        this.callbacks.onClose();
      }
      return;
    }

    const url = PUBLIC_MQTT_WSS_BROKERS[index];
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch {
      void this.tryBroker(index + 1);
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.rxBuffer = new Uint8Array(0);

    let subscribed = false;
    const connectTimeout = setTimeout(() => {
      if (!subscribed && this.ws === ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        void this.tryBroker(index + 1);
      }
    }, 4500);

    ws.onopen = () => {
      if (this.ws !== ws || this.closed) return;
      const clientId = `kc-${this.peerId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}-${Math.random().toString(36).slice(2, 6)}`;
      const willPayload = JSON.stringify({
        from: this.peerId,
        type: 'leave',
        hasPassword: this.password.length > 0,
      } satisfies MqttEnvelope);
      sendWsBytes(ws, encodeMqttConnect(clientId, this.topic, willPayload));
    };

    ws.onmessage = async (event) => {
      if (this.ws !== ws || this.closed) return;
      let chunk: Uint8Array;
      if (event.data instanceof ArrayBuffer) {
        chunk = new Uint8Array(event.data);
      } else if (ArrayBuffer.isView(event.data)) {
        chunk = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
      } else {
        return;
      }

      this.rxBuffer = concatBytes(this.rxBuffer, chunk);
      const { packets, rest } = decodeMqttPackets(this.rxBuffer);
      this.rxBuffer = rest;

      for (const pkt of packets) {
        if (pkt.packetType === 2) {
          // CONNACK
          if (pkt.returnCode === 0) {
            sendWsBytes(ws, encodeMqttSubscribe(1, this.topic));
          } else {
            clearTimeout(connectTimeout);
            ws.close();
          }
        } else if (pkt.packetType === 9) {
          // SUBACK
          subscribed = true;
          clearTimeout(connectTimeout);
          this.callbacks.onConnected();
          await this.sendPresence();

          if (this.pingTimer) clearInterval(this.pingTimer);
          this.pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              sendWsBytes(ws, encodeMqttPingreq());
            }
          }, 25000);
        } else if (pkt.packetType === 3 && pkt.payload) {
          await this.handleIncomingEnvelope(pkt.payload);
        }
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws || this.closed) return;
      if (!subscribed) {
        clearTimeout(connectTimeout);
        void this.tryBroker(index + 1);
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      clearTimeout(connectTimeout);
      if (this.ws !== ws) return;
      this.ws = null;
      if (subscribed && !this.closed) {
        this.callbacks.onClose();
      }
    };
  }

  private async handleIncomingEnvelope(rawPayload: string): Promise<void> {
    if (!this.aesKey || this.closed) return;
    let env: MqttEnvelope;
    try {
      env = JSON.parse(rawPayload) as MqttEnvelope;
    } catch {
      return;
    }

    if (!env.from || env.from === this.peerId) return;
    if (env.to && env.to !== this.peerId) return;

    if (env.type === 'leave') {
      this.knownPeers.delete(env.from);
      this.callbacks.onPeerLeft(env.from);
      return;
    }

    const localHasPassword = this.password.length > 0;
    if (env.hasPassword && !localHasPassword) {
      this.close(false);
      this.callbacks.onJoinError(
        'PASSWORD_REQUIRED',
        'このルームに参加するにはパスワードが必要です。',
      );
      return;
    }
    if (!env.hasPassword && localHasPassword) {
      this.close(false);
      this.callbacks.onJoinError('INVALID_PASSWORD', 'パスワードが正しくありません。');
      return;
    }

    if (!env.iv || !env.ct) return;

    try {
      if (env.type === 'presence') {
        const plain = await decryptRoomPayload<{ name: string; color: string; reply?: boolean }>(
          this.aesKey,
          env.iv,
          env.ct,
        );
        const lastSeen = this.knownPeers.get(env.from) || 0;
        const now = Date.now();
        this.knownPeers.set(env.from, now);
        this.callbacks.onPeerPresence({
          peerId: env.from,
          name: plain.name || 'Peer',
          color: plain.color || '#3b82f6',
        });
        // Reply once when encountering a newly joined peer (prevent reply loops)
        if (!plain.reply && now - lastSeen > 2000) {
          await this.sendPresence(env.from, true);
        }
      } else if (env.type === 'signal') {
        const plain = await decryptRoomPayload<{ name: string; color: string; payload: unknown }>(
          this.aesKey,
          env.iv,
          env.ct,
        );
        this.callbacks.onSignal(
          env.from,
          plain.name || 'Peer',
          plain.color || '#3b82f6',
          plain.payload,
        );
      } else if (env.type === 'yjs-relay') {
        const plain = await decryptRoomPayload<{ payload: string }>(this.aesKey, env.iv, env.ct);
        if (typeof plain.payload === 'string') {
          this.callbacks.onYjsRelay(env.from, plain.payload);
        }
      }
    } catch {
      if (localHasPassword) {
        this.close(false);
        this.callbacks.onJoinError('INVALID_PASSWORD', 'パスワードが正しくありません。');
      }
    }
  }

  private async publishEncrypted(
    type: MqttEnvelope['type'],
    plainData: unknown,
    to?: string,
  ): Promise<void> {
    if (!this.aesKey || !this.ws || this.ws.readyState !== WebSocket.OPEN || this.closed) return;
    const { iv, ct } = await encryptRoomPayload(this.aesKey, plainData);
    const envelope: MqttEnvelope = {
      from: this.peerId,
      ...(to ? { to } : {}),
      type,
      hasPassword: this.password.length > 0,
      iv,
      ct,
    };
    sendWsBytes(this.ws, encodeMqttPublish(this.topic, JSON.stringify(envelope)));
  }

  public async sendPresence(to?: string, reply = false): Promise<void> {
    await this.publishEncrypted(
      'presence',
      { name: this.name, color: this.color, reply },
      to,
    );
  }

  public async sendSignal(to: string, payload: unknown): Promise<void> {
    await this.publishEncrypted(
      'signal',
      { name: this.name, color: this.color, payload },
      to,
    );
  }

  public async sendYjsRelay(to: string | undefined, payloadBase64: string): Promise<void> {
    await this.publishEncrypted('yjs-relay', { payload: payloadBase64 }, to);
  }

  public close(sendLeave = true): void {
    this.closed = true;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        if (sendLeave && this.ws.readyState === WebSocket.OPEN && this.topic) {
          const leavePayload = JSON.stringify({
            from: this.peerId,
            type: 'leave',
            hasPassword: this.password.length > 0,
          } satisfies MqttEnvelope);
          sendWsBytes(this.ws, encodeMqttPublish(this.topic, leavePayload));
          sendWsBytes(this.ws, encodeMqttDisconnect());
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
