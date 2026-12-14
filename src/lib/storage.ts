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

// The last opened score lives in IndexedDB so the app reopens where you left off.
const DB = 'clefmark';
const STORE = 'files';

function db(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

export interface StoredFile {
	name: string;
	blob: Blob;
	page: number;
}

export async function saveLastFile(file: StoredFile): Promise<void> {
	try {
		const d = await db();
		await new Promise<void>((resolve, reject) => {
			const tx = d.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).put(file, 'last');
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	} catch {
		// Storage unavailable: the app still works, it just won't remember the file.
	}
}

export async function loadLastFile(): Promise<StoredFile | null> {
	try {
		const d = await db();
		return await new Promise((resolve, reject) => {
			const req = d.transaction(STORE).objectStore(STORE).get('last');
			req.onsuccess = () => resolve((req.result as StoredFile) ?? null);
			req.onerror = () => reject(req.error);
		});
	} catch {
		return null;
	}
}
