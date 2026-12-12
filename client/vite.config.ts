import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { APP_NAME, LOGO_SRC } from './src/config.ts';

/** Fills %APP_NAME% / %LOGO_SRC% in index.html from src/config.ts, so the name lives in one place. */
function brandingHtml(): Plugin {
  return {
    name: 'branding-html',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%LOGO_SRC%', LOGO_SRC),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), brandingHtml()],
  resolve: {
    // `@/components/ui/button` -> client/src/components/ui/button (the shadcn/ui convention)
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rollupOptions: {
      output: {
        // Put big third-party libraries in their own files: they change rarely, so browsers
        // keep them cached across app updates.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router'],
          radix: ['radix-ui'],
          calendar: ['react-day-picker', 'date-fns'],
        },
      },
    },
  },
  server: {
    // During development, forward /api requests to the Express server.
    proxy: { '/api': 'http://localhost:3001' },
  },
});
