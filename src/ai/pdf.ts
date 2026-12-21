export class PdfError extends Error {
  constructor(public problem: 'unreadable' | 'no-text') { super(problem) }
}

/** Reads the text of a PDF on the device. The file itself is never sent anywhere. */
export async function readPdf(file: File): Promise<string> {
  let text = ''
  try {
    // The "legacy" build also runs on older iPhones and iPads.
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    try {
      const pdf = await task.promise
      for (let n = 1; n <= pdf.numPages; n++) {
        const { items } = await (await pdf.getPage(n)).getTextContent()
        text += items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('') + '\n\n'
      }
    } finally { await task.destroy() }
  } catch { throw new PdfError('unreadable') }
  if (!text.trim()) throw new PdfError('no-text') // a scan: pictures of pages, no text
  return text.trim()
}
