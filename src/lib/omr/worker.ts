import { analyze, type Analysis } from './analyze.ts';
import { grayFromRGBA } from './image.ts';

export interface Request {
	id: number;
	width: number;
	height: number;
	rgba: Uint8ClampedArray;
}

export type Response = { id: number; ok: true; result: Analysis } | { id: number; ok: false; error: string };

self.onmessage = (e: MessageEvent<Request>) => {
	const { id, width, height, rgba } = e.data;
	try {
		const result = analyze(grayFromRGBA(rgba, width, height));
		self.postMessage({ id, ok: true, result } satisfies Response, { transfer: [result.image.data.buffer] });
	} catch (err) {
		self.postMessage({ id, ok: false, error: String(err) } satisfies Response);
	}
};
