import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    root: 'app',
    // Relative asset paths, so the build works from any folder, including a GitHub Pages project site.
    base: './',
    plugins: [react()],
    build: { outDir: '../dist', emptyOutDir: true },
    server: { port: 4390, strictPort: true },
    preview: { port: 4391, strictPort: true },
});
