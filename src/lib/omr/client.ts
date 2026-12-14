import type { Analysis } from './analyze.ts';
import type { Request, Response } from './worker.ts';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();

/** Runs the detector in a worker so the page stays responsive on big scans. */
export function analyzeInWorker(img: ImageData): Promise<Analysis> {
	if (!worker) {
		worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
		worker.onmessage = (e: MessageEvent<Response>) => {
			const p = pending.get(e.data.id);
			if (!p) return;
			pending.delete(e.data.id);
			if (e.data.ok) p.resolve(e.data.result);
			else p.reject(new Error(e.data.error));
		};
	}
	const id = nextId++;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		const rgba = new Uint8ClampedArray(img.data);
		worker!.postMessage({ id, width: img.width, height: img.height, rgba } satisfies Request, [rgba.buffer]);
	});
}
