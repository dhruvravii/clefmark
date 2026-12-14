/** Pages are rendered/scaled to about this width: enough detail for the detector, small enough for phones. */
const TARGET_WIDTH = 2200;
const MAX_WIDTH = 2600;

export interface PageSource {
	count: number;
	/** RGBA pixels of page `i` (0-based). */
	render(i: number): Promise<ImageData>;
}

export function isPdf(file: Blob, name: string): boolean {
	return file.type === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
}

export async function openFile(file: Blob, name: string): Promise<PageSource> {
	return isPdf(file, name) ? openPdf(file) : openImage(file);
}

async function openImage(file: Blob): Promise<PageSource> {
	// createImageBitmap applies the photo's EXIF orientation.
	const bitmap = await createImageBitmap(file);
	const scale = bitmap.width > MAX_WIDTH ? TARGET_WIDTH / bitmap.width : 1;
	const width = Math.round(bitmap.width * scale);
	const height = Math.round(bitmap.height * scale);
	const canvas = new OffscreenCanvas(width, height);
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, width, height);
	ctx.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();
	const data = ctx.getImageData(0, 0, width, height);
	return { count: 1, render: async () => data };
}

async function openPdf(file: Blob): Promise<PageSource> {
	const pdfjs = await import('pdfjs-dist');
	const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
	pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
	const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
	return {
		count: doc.numPages,
		async render(i) {
			const page = await doc.getPage(i + 1);
			const base = page.getViewport({ scale: 1 });
			const viewport = page.getViewport({ scale: TARGET_WIDTH / base.width });
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(viewport.width);
			canvas.height = Math.round(viewport.height);
			await page.render({ canvas, viewport, background: '#ffffff' }).promise;
			const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
			page.cleanup();
			return data;
		}
	};
}
