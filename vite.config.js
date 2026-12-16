import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { lensV3Api } from './server/api.js';

export default defineConfig(({ mode }) => {
  // '' prefix: read every key in .env. These stay on the server; nothing here is exposed to the browser.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), lensV3Api(env)],
    server: {
      // Sketches run in sandboxed iframes (origin "null"). They load p5 from this server with
      // crossorigin="anonymous" so runtime errors inside p5 report a real message, not "Script error.".
      cors: true,
      // AI logs are written while the server runs; don't reload the page when they appear.
      watch: { ignored: ['**/ai-logs/**'] },
    },
  };
});
