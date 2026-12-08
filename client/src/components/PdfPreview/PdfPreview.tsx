import { useEffect, useRef, useState } from 'react';
type PdfPage = {
	getViewport: (options: { scale: number }) => { width: number; height: number };
	render: (options: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
		promise: Promise<void>;
		cancel: () => void;
	};
};
type PdfDocument = { numPages: number; getPage: (number: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfLoading = { promise: Promise<PdfDocument>; destroy: () => Promise<void> };
type PdfLibrary = { GlobalWorkerOptions: { workerSrc: string }; getDocument: (options: Record<string, unknown>) => PdfLoading };
export default function PdfPreview({ url }: { url: string }) {
	const canvasRef = useRef<HTMLCanvasElement>(null),
		task = useRef<PdfLoading | null>(null),
		render = useRef<{ cancel: () => void } | null>(null),
		[doc, setDoc] = useState<PdfDocument | null>(null),
		[page, setPage] = useState(1),
		[zoom, setZoom] = useState(1),
		[error, setError] = useState(''),
		[loading, setLoading] = useState(true);
	useEffect(() => {
		let alive = true;
		void (async () => {
			try {
				const moduleUrl = '/assets/pdfjs/6.4.299/build/pdf.mjs';
				const lib = (await import(/* @vite-ignore */ moduleUrl)) as PdfLibrary;
				// Closed while the library loaded: never start a loading task (and its worker) nobody will destroy.
				if (!alive) return;
				lib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/6.4.299/build/pdf.worker.mjs';
				const current = lib.getDocument({
					url,
					cMapUrl: '/assets/pdfjs/6.4.299/cmaps/',
					cMapPacked: true,
					standardFontDataUrl: '/assets/pdfjs/6.4.299/standard_fonts/',
					wasmUrl: '/assets/pdfjs/6.4.299/wasm/',
					isEvalSupported: false,
					enableXfa: false,
				});
				task.current = current;
				const loaded = await current.promise;
				if (!alive) {
					await loaded.destroy();
					return;
				}
				setDoc(loaded);
			} catch (e) {
				if (alive) setError(e instanceof Error ? e.message : 'PDF preview could not be loaded.');
			} finally {
				if (alive) setLoading(false);
			}
		})();
		return () => {
			alive = false;
			render.current?.cancel();
			void task.current?.destroy();
			task.current = null;
		};
	}, [url]);
	useEffect(() => {
		let alive = true;
		void (async () => {
			if (!doc || !canvasRef.current) return;
			try {
				const pdfPage = await doc.getPage(page),
					viewport = pdfPage.getViewport({ scale: zoom }),
					canvas = canvasRef.current,
					context = canvas.getContext('2d');
				if (!context) throw new Error('PDF canvas is unavailable.');
				const ratio = Math.min(window.devicePixelRatio || 1, 2);
				canvas.width = viewport.width * ratio;
				canvas.height = viewport.height * ratio;
				canvas.style.width = `${viewport.width}px`;
				canvas.style.height = `${viewport.height}px`;
				context.setTransform(ratio, 0, 0, ratio, 0, 0);
				const job = pdfPage.render({ canvasContext: context, viewport });
				render.current = job;
				await job.promise;
				if (!alive) return;
			} catch (e) {
				if (alive) setError(e instanceof Error ? e.message : 'PDF page could not be rendered.');
			}
		})();
		return () => {
			alive = false;
			render.current?.cancel();
			render.current = null;
		};
	}, [doc, page, zoom]);
	return (
		<div className='pdf-view'>
			<div className='toolbar-row'>
				<button className='button' disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
					Previous
				</button>
				<span>
					Page {page} of {doc?.numPages || '…'}
				</span>
				<button className='button' disabled={!doc || page >= doc.numPages} onClick={() => setPage((n) => n + 1)}>
					Next
				</button>
				<button className='button' type='button' aria-label='Zoom out' onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}>
					−
				</button>
				<button className='button' type='button' aria-label='Zoom in' onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))}>
					+
				</button>
			</div>
			{loading && <p role='status'>Loading PDF…</p>}
			{error && <p role='alert'>{error}</p>}
			<div className='pdf-canvas-scroll'>
				<canvas ref={canvasRef} aria-label={`PDF page ${page}`} />
			</div>
		</div>
	);
}
