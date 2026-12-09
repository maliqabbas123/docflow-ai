import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, LoaderCircle, Minus, Plus, ScanLine, TriangleAlert } from 'lucide-react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import { Button } from '../../components/ui/controls'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

export function PdfViewer({ filename }: { filename: string }) {
  const viewport = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(480)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState(false)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.max(160, Math.floor(entry.contentRect.width - 36)))
    })
    if (viewport.current) observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])

  const source = `${import.meta.env.BASE_URL}samples/${filename}`

  return <section className="pdf-panel" aria-labelledby="pdf-title">
    <div className="pdf-heading"><h2 id="pdf-title"><FileText size={16} aria-hidden /> Source invoice</h2><span>PDF</span></div>
    <div className="pdf-toolbar" role="group" aria-label="PDF controls">
      <div className="pdf-navigation">
        <Button variant="ghost" className="icon-button" aria-label="Previous page" disabled={page <= 1 || error} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></Button>
        <span role="status" aria-live="polite">{pages && !error ? `Page ${page} of ${pages}` : 'Page —'}</span>
        <Button variant="ghost" className="icon-button" aria-label="Next page" disabled={page >= pages || error} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></Button>
      </div>
      <div className="pdf-navigation">
        <Button variant="ghost" className="icon-button" aria-label="Zoom out" disabled={!pages || error || zoom <= 60} onClick={() => setZoom(zoom - 20)}><Minus size={16} /></Button>
        <span aria-live="polite" className="zoom">{zoom}%</span>
        <Button variant="ghost" className="icon-button" aria-label="Zoom in" disabled={!pages || error || zoom >= 180} onClick={() => setZoom(zoom + 20)}><Plus size={16} /></Button>
        <Button variant="ghost" className="icon-button fit" aria-label="Fit to width" title="Fit to width" disabled={!pages || error} onClick={() => setZoom(100)}><ScanLine size={16} /></Button>
      </div>
    </div>
    <div ref={viewport} className="pdf-viewport" tabIndex={0} aria-label="Scrollable PDF preview">
      {error ? <div className="pdf-feedback" role="alert">
        <TriangleAlert size={24} aria-hidden /><strong>Source invoice could not be displayed</strong>
        <Button onClick={() => { setError(false); setPages(0); setPage(1); setAttempt((value) => value + 1) }}>Retry preview</Button>
      </div> : <Document key={attempt} file={source}
        onLoadSuccess={({ numPages }) => setPages(numPages)} onLoadError={() => setError(true)}
        loading={<div className="pdf-feedback" role="status"><LoaderCircle size={20} className="spinner" aria-hidden /> Loading source invoice…</div>}>
        <Page pageNumber={page} width={Math.floor(width * zoom / 100)} renderAnnotationLayer={false}
          onRenderError={() => setError(true)} onLoadError={() => setError(true)}
          loading={<div className="pdf-feedback" role="status">Rendering page…</div>} />
      </Document>}
    </div>
  </section>
}
