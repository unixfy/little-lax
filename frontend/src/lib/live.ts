// Live state from the backend WebSocket: full snapshot on connect, then batched diffs (null = removed).
export type Item = Record<string, any> & { t: number };
export type State = Record<string, Record<string, Item>>;

export function connect(url: string, onChange: (state: State, changed: State) => void, onStatus: (live: boolean) => void) {
	let state: State = {};
	let ws: WebSocket;
	let ping: ReturnType<typeof setInterval>;
	let closed = false;
	const open = () => {
		ws = new WebSocket(url);
		ws.onopen = () => onStatus(true);
		ws.onmessage = (e) => {
			const msg = JSON.parse(e.data);
			if (msg.type === 'snapshot') {
				state = msg.data;
				for (const items of Object.values(state)) for (const item of Object.values(items)) item.t = Date.now();
			}
			else if (msg.type === 'diff')
				for (const [kind, items] of Object.entries<Record<string, Item | null>>(msg.data))
					for (const [id, item] of Object.entries(items)) {
						state[kind] ??= {};
						if (item) state[kind][id] = { ...item, t: Date.now() }; // local receive time: immune to clock skew
						else delete state[kind][id];
					}
			else return;
			onChange(state, msg.data);
		};
		// Keeps proxies (Cloudflare closes idle sockets after ~100 s) from dropping us.
		ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 30_000);
		ws.onclose = () => {
			clearInterval(ping);
			onStatus(false);
			if (!closed) setTimeout(open, 3000);
		};
	};
	open();
	return () => {
		closed = true;
		ws.close();
	};
}
