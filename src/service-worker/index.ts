import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self as sw } from '$app/service-worker';

// Offline support: precache the app shell and static files; runtime-cache fonts.
const CACHE = `clefmark-${version}`;
const FONTS = 'clefmark-fonts';
// Paths are relative to the base path, which is also where this worker lives.
const STATIC = [...immutable.map((f) => f.path), ...assets.map((f) => f.path)];
const PRECACHE = ['./', ...STATIC];
// Only hashed/static files are served cache-first. The root document is network-first so an
// installed app picks up new builds as soon as it's online.
const CACHE_FIRST = new Set(STATIC.map((p) => new URL(p, sw.location.href).pathname));

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((c) => c.addAll(PRECACHE))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);

	if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
		event.respondWith(
			caches.open(FONTS).then(async (cache) => {
				const hit = await cache.match(req);
				const fresh = fetch(req)
					.then((res) => {
						if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
						return res;
					})
					.catch(() => hit ?? Response.error());
				return hit ?? fresh;
			})
		);
		return;
	}

	if (url.origin !== sw.location.origin) return;

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			if (CACHE_FIRST.has(url.pathname)) {
				const hit = await cache.match(url.pathname);
				if (hit) return hit;
			}
			try {
				const res = await fetch(req);
				if (res.ok) cache.put(req, res.clone());
				return res;
			} catch {
				// Hash routing means every navigation is the root document.
				return (await cache.match(req)) ?? (await cache.match('./')) ?? Response.error();
			}
		})()
	);
});
