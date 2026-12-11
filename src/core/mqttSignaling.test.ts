import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMqttPackets,
  decryptRoomPayload,
  deriveOpaqueRoomTopic,
  deriveRoomAesKey,
  encodeMqttConnect,
  encodeMqttDisconnect,
  encodeMqttPingreq,
  encodeMqttPublish,
  encodeMqttSubscribe,
  encryptRoomPayload,
} from './mqttSignaling.ts';

test('MQTT packet codecs encode and decode fragmented and coalesced packets accurately', () => {
  const conn = encodeMqttConnect('kc-peer-1', 'kotocode/v1/room/abc', '{"type":"leave"}');
  assert.equal((conn[0] >> 4) & 0x0f, 1); // CONNECT

  const sub = encodeMqttSubscribe(42, 'kotocode/v1/room/abc');
  assert.equal((sub[0] >> 4) & 0x0f, 8); // SUBSCRIBE

  const ping = encodeMqttPingreq();
  assert.deepEqual(Array.from(ping), [0xc0, 0x00]);

  const disc = encodeMqttDisconnect();
  assert.deepEqual(Array.from(disc), [0xe0, 0x00]);

  const pub1 = encodeMqttPublish('kotocode/v1/room/abc', JSON.stringify({ from: 'p1', type: 'presence' }));
  const pub2 = encodeMqttPublish('kotocode/v1/room/abc', JSON.stringify({ from: 'p2', type: 'signal' }));
  const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
  const suback = new Uint8Array([0x90, 0x03, 0x00, 0x01, 0x00]);

  const stream = new Uint8Array(connack.length + suback.length + pub1.length + pub2.length);
  stream.set(connack, 0);
  stream.set(suback, connack.length);
  stream.set(pub1, connack.length + suback.length);
  stream.set(pub2, connack.length + suback.length + pub1.length);

  // Feed stream in awkward split chunks (e.g. partial header / partial body)
  const splitPoint = connack.length + suback.length + 5;
  const firstDecode = decodeMqttPackets(stream.subarray(0, splitPoint));
  assert.equal(firstDecode.packets.length, 2);
  assert.equal(firstDecode.packets[0].packetType, 2);
  assert.equal(firstDecode.packets[0].returnCode, 0);
  assert.equal(firstDecode.packets[1].packetType, 9);

  const mergedRest = new Uint8Array(firstDecode.rest.length + (stream.length - splitPoint));
  mergedRest.set(firstDecode.rest, 0);
  mergedRest.set(stream.subarray(splitPoint), firstDecode.rest.length);

  const secondDecode = decodeMqttPackets(mergedRest);
  assert.equal(secondDecode.rest.length, 0);
  assert.equal(secondDecode.packets.length, 2);
  assert.equal(secondDecode.packets[0].packetType, 3);
  assert.equal(secondDecode.packets[0].topic, 'kotocode/v1/room/abc');
  assert.equal(secondDecode.packets[0].payload, JSON.stringify({ from: 'p1', type: 'presence' }));
  assert.equal(secondDecode.packets[1].packetType, 3);
  assert.equal(secondDecode.packets[1].payload, JSON.stringify({ from: 'p2', type: 'signal' }));
});

test('deriveOpaqueRoomTopic hides raw room IDs deterministically', async () => {
  const topicA1 = await deriveOpaqueRoomTopic('secret-room-name');
  const topicA2 = await deriveOpaqueRoomTopic('secret-room-name');
  const topicB = await deriveOpaqueRoomTopic('other-room');

  assert.equal(topicA1, topicA2);
  assert.notEqual(topicA1, topicB);
  assert.ok(topicA1.startsWith('kotocode/v1/room/'));
  assert.equal(topicA1.includes('secret-room-name'), false);
});

test('AES-256-GCM room encryption round-trips valid keys and rejects wrong passwords', async () => {
  const keyCorrect = await deriveRoomAesKey('room-123', 'my-strong-pass');
  const keyWrong = await deriveRoomAesKey('room-123', 'wrong-pass');

  const payload = { name: 'Taro', color: '#10b981', payload: { sdp: 'v=0...' } };
  const encrypted = await encryptRoomPayload(keyCorrect, payload);

  assert.equal(encrypted.ct.includes('Taro'), false);
  const decrypted = await decryptRoomPayload<typeof payload>(keyCorrect, encrypted.iv, encrypted.ct);
  assert.deepEqual(decrypted, payload);

  await assert.rejects(async () => {
    await decryptRoomPayload(keyWrong, encrypted.iv, encrypted.ct);
  });
});
