import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const DATA_REL_PATH = 'data/mindmap.json';

function localJsonPersistencePlugin() {
  const resolveDataPath = () => path.resolve(process.cwd(), DATA_REL_PATH);

  const registerJsonEndpoints = (middlewares) => {
    middlewares.use('/__load-mindmap-data', (req, res) => {
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }
      try {
        const target = resolveDataPath();
        const raw = fs.readFileSync(target, 'utf8');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.end(raw);
      } catch (err) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      }
    });

    middlewares.use('/__save-mindmap-data', (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          const target = resolveDataPath();
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, path: DATA_REL_PATH }));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      });
    });
  };

  return {
    name: 'local-json-persistence',
    configureServer(server) {
      registerJsonEndpoints(server.middlewares);
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (!fs.existsSync(distDir)) return;

      const srcScript = path.resolve(process.cwd(), 'script.js');
      if (fs.existsSync(srcScript)) {
        fs.copyFileSync(srcScript, path.join(distDir, 'script.js'));
      }

      const srcData = resolveDataPath();
      if (fs.existsSync(srcData)) {
        const destData = path.join(distDir, DATA_REL_PATH);
        fs.mkdirSync(path.dirname(destData), { recursive: true });
        fs.copyFileSync(srcData, destData);
      }
    },
  };
}

export default defineConfig({
  plugins: [localJsonPersistencePlugin()],
  server: {
    port: 5179,
    strictPort: false,
  },
});
