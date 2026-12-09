import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router'
import { SessionProvider } from './app/SessionProvider'
import { DocumentsPage } from './features/documents/DocumentsPage'
import { ReviewPage } from './features/review/ReviewPage'
import './app/styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <a className="skip-link" href="#main">Skip to main content</a>
      <SessionProvider>
        <Routes>
          <Route index element={<Navigate replace to="/documents" />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/:id" element={<ReviewPage />} />
          <Route path="documents/:id/live" element={<ReviewPage liveMode />} />
          <Route path="*" element={<main id="main" className="route-state"><h1 className="page-title">Page not found</h1><Link to="/documents">Back to documents</Link></main>} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
