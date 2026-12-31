import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
    root: 'app',
    // Relative paths work in any folder.
    base: './',
    plugins: [react()],
    build: { outDir: '../dist', emptyOutDir: true },
    server: { port: 4390, strictPort: true },
    preview: { port: 4391, strictPort: true },
});
