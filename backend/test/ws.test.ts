import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../src/server.ts';
import { upsert, remove } from '../src/state.ts';

test('client gets a snapshot, then batched diffs', async () => {
  upsert('aircraft', 'a1', { lat: 33.94, lon: -118.4 });
  const { server, wss } = start(0);
  await new Promise((r) => server.once('listening', r));
  const port = (server.address() as { port: number }).port;

  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const msgs: any[] = [];
  const next = () => new Promise<any>((r) => ws.addEventListener('message', (e) => r(JSON.parse(e.data)), { once: true }));

  msgs.push(await next());
  assert.equal(msgs[0].type, 'snapshot');
  assert.equal(msgs[0].data.aircraft.a1.lat, 33.94);
  assert.deepEqual(msgs[0].data.cameras, {});

  upsert('aircraft', 'a2', { lat: 33.95, lon: -118.41 });
  remove('aircraft', 'a1');
  msgs.push(await next());
  assert.equal(msgs[1].type, 'diff');
  assert.equal(msgs[1].data.aircraft.a2.lat, 33.95);
  assert.equal(msgs[1].data.aircraft.a1, null);
  assert.equal(msgs[1].data.vehicles, undefined);

  ws.send('ping');
  assert.equal((await next()).type, 'pong');

  ws.close();
  wss.close();
  server.close();
});
