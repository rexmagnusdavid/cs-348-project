import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import ErrorBoundary from '@/components/ErrorBoundary';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <TooltipProvider>
        {/* Last-resort boundary; each page also has its own (see App.tsx). */}
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <Toaster theme="dark" position="bottom-right" richColors />
      </TooltipProvider>
    </BrowserRouter>
  </StrictMode>,
);
