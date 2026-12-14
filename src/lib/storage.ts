/** localStorage can throw (private mode, disabled storage); never let that break the app. */
export function load<T extends object>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
	} catch {
		return fallback;
	}
}

export function save(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// ignore
	}
}

// Scores live in IndexedDB so they can be reopened without uploading again.
const DB = 'clefmark';
const LEGACY = 'files'; // v1: just the last opened file, under the key 'last'
const SCORES = 'scores';
const LAST_KEY = 'clefmark-last-score';

export interface Score {
	id: string;
	name: string;
	blob: Blob;
	/** Page last viewed (0-based). */
	page: number;
	/** Key signature chosen by hand (+n sharps / -n flats); absent = use the detected one. */
	key?: number | null;
	added: number;
	opened: number;
}

/** A score without its file, for listing. */
export type ScoreInfo = Omit<Score, 'blob'> & { size: number; type: string };

function db(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 2);
		req.onupgradeneeded = (e) => {
			const d = req.result;
			const scores = d.createObjectStore(SCORES, { keyPath: 'id' });
			// Carry over the file remembered by the first version of the app.
			if (e.oldVersion === 1) {
				const old = req.transaction!.objectStore(LEGACY).get('last');
				old.onsuccess = () => {
					const f = old.result as { name: string; blob: Blob; page: number } | undefined;
					if (f) {
						const now = Date.now();
						scores.put({ id: newId(), name: f.name, blob: f.blob, page: f.page, added: now, opened: now });
					}
					d.deleteObjectStore(LEGACY);
				};
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function newId(): string {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
	const d = await db();
	return new Promise((resolve, reject) => {
		const tx = d.transaction(SCORES, mode);
		const req = fn(tx.objectStore(SCORES));
		tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
		tx.onerror = () => reject(tx.error);
	});
}

/** Saves a newly opened file and returns its id. Asks the browser to keep storage around. */
export async function addScore(name: string, blob: Blob): Promise<string | null> {
	try {
		navigator.storage?.persist?.().catch(() => {});
		const now = Date.now();
		const score: Score = { id: newId(), name, blob, page: 0, added: now, opened: now };
		await run('readwrite', (s) => s.put(score));
		return score.id;
	} catch {
		// Storage unavailable or full: the app still works, it just won't remember the file.
		return null;
	}
}

export async function listScores(): Promise<ScoreInfo[]> {
	try {
		const all = await run<Score[]>('readonly', (s) => s.getAll());
		return all
			.map(({ blob, ...info }) => ({ ...info, size: blob.size, type: blob.type }))
			.sort((a, b) => b.opened - a.opened);
	} catch {
		return [];
	}
}

export async function getScore(id: string): Promise<Score | null> {
	try {
		return (await run<Score | undefined>('readonly', (s) => s.get(id))) ?? null;
	} catch {
		return null;
	}
}

/** Changes a stored score's details (name, page, key). */
export async function updateScore(id: string, patch: Partial<Pick<Score, 'name' | 'page' | 'key'>>): Promise<void> {
	try {
		const score = await getScore(id);
		if (score) await run('readwrite', (s) => s.put({ ...score, ...patch }));
	} catch {
		// ignore
	}
}

/** Records that a score was opened, so it sorts first and reopens next time. */
export async function touchScore(id: string): Promise<void> {
	save(LAST_KEY, { id });
	try {
		const score = await getScore(id);
		if (score) await run('readwrite', (s) => s.put({ ...score, opened: Date.now() }));
	} catch {
		// ignore
	}
}

export async function deleteScore(id: string): Promise<void> {
	await run('readwrite', (s) => s.delete(id));
}

/** The score open when the app was last used. */
export function lastScoreId(): string | null {
	return load<{ id: string | null }>(LAST_KEY, { id: null }).id;
}
