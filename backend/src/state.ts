// Live state, in memory only. Every source writes through upsert/remove so changes batch into diffs.
export type Kind = 'aircraft' | 'vehicles' | 'freewaySegments' | 'streetSegments' | 'cameras';
type Item = Record<string, unknown> & { t: number };

const KINDS: Kind[] = ['aircraft', 'vehicles', 'freewaySegments', 'streetSegments', 'cameras'];
const maps = Object.fromEntries(KINDS.map((k) => [k, new Map<string, Item>()])) as Record<Kind, Map<string, Item>>;
let changes = new Map<Kind, Record<string, Item | null>>();

// Last successful update per source, for /health.
export const health: Record<string, string> = {};

export function upsert(kind: Kind, id: string, obj: Record<string, unknown>) {
  const item = { ...obj, t: Date.now() };
  maps[kind].set(id, item);
  changed(kind)[id] = item;
}

export function remove(kind: Kind, id: string) {
  if (maps[kind].delete(id)) changed(kind)[id] = null;
}

function changed(kind: Kind) {
  if (!changes.has(kind)) changes.set(kind, {});
  return changes.get(kind)!;
}

export function get(kind: Kind, id: string) {
  return maps[kind].get(id);
}

export function all(kind: Kind) {
  return maps[kind].values();
}

export function snapshot() {
  return { type: 'snapshot', data: Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(maps[k])])) };
}

// Changes since the last call (null value = removed), or null when nothing changed.
export function takeDiff() {
  if (!changes.size) return null;
  const data = Object.fromEntries(changes);
  changes = new Map();
  return { type: 'diff', data };
}

export function prune(kind: Kind, maxAgeMs: number) {
  const cutoff = Date.now() - maxAgeMs;
  for (const [id, item] of maps[kind]) if (item.t < cutoff) remove(kind, id);
}

// Run fn now and every intervalMs; a failure is logged and never crashes the process.
export function poll(source: string, intervalMs: number, fn: () => Promise<void>) {
  const run = () =>
    fn().then(
      () => void (health[source] = new Date().toISOString()),
      (err) => console.error(`${source} poll failed:`, err.message ?? err),
    );
  run();
  return setInterval(run, intervalMs);
}
