import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3200,
    // Fail rather than drift to another port: the server only accepts 3200.
    strictPort: true,
    // The client imports ../shared (protocol, decks, avatars).
    fs: { allow: ['..'] },
  },
  publicDir: 'public',
  // Three.js alone is ~700 KB minified; that's expected.
  build: { chunkSizeWarningLimit: 1000 },
});
