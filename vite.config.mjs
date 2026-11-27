import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';

const DATA_REL_PATH = 'data/mindmap.json';

function sanitizeFileName(name) {
  return String(name || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\.+$/, '')
    .trim();
}

function resolveMindmapBaseName(data) {
  if (!data || typeof data !== 'object') return 'mindmap';
  const md = typeof data.markdown === 'string' ? data.markdown : '';
  const firstH1Match = md.match(/^#\s+(.+)$/m);
  const raw =
    data.headerTitle ||
    data.pageTitle ||
    (firstH1Match ? firstH1Match[1] : '') ||
    'mindmap';
  return sanitizeFileName(raw) || 'mindmap';
}

function formatLocalTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function buildObsidianMarkdown(data) {
  const title = (data.headerTitle || data.pageTitle || '未命名心智圖').trim();
  const pageTitle = (data.pageTitle || '').trim();
  const subtitle = (data.headerSubtitle || '').trim();
  const rawBadge = (data.headerBadge || '').trim();
  const tags = rawBadge
    ? rawBadge
        .split(/[,，、]+/)
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter(Boolean)
    : [];

  const fmLines = ['---', `title: ${JSON.stringify(title)}`];
  if (pageTitle && pageTitle !== title) {
    fmLines.push(`page_title: ${JSON.stringify(pageTitle)}`);
  }
  if (subtitle) {
    fmLines.push(`subtitle: ${JSON.stringify(subtitle)}`);
  }
  if (tags.length > 0) {
    fmLines.push('tags:');
    for (const tag of tags) {
      fmLines.push(`  - ${JSON.stringify(tag)}`);
    }
  }
  fmLines.push(`updated: ${formatLocalTimestamp()}`);
  fmLines.push('---', '');

  const body = typeof data.markdown === 'string' ? data.markdown.trimEnd() : '';
  return `${fmLines.join('\n')}\n${body}\n`;
}

function syncObsidianMarkdown(syncDir, prevData, nextData) {
  if (!syncDir) return null;
  const resolvedDir = path.resolve(syncDir);
  fs.mkdirSync(resolvedDir, { recursive: true });

  const nextBaseName = resolveMindmapBaseName(nextData);
  const nextPath = path.join(resolvedDir, `${nextBaseName}.md`);
  const prevBaseName = prevData ? resolveMindmapBaseName(prevData) : null;
  const prevPath = prevBaseName ? path.join(resolvedDir, `${prevBaseName}.md`) : null;

  const mdContent = buildObsidianMarkdown(nextData);
  fs.writeFileSync(nextPath, mdContent, 'utf8');

  if (prevPath && prevPath !== nextPath && fs.existsSync(prevPath)) {
    try {
      fs.unlinkSync(prevPath);
    } catch {
      // Ignore unlink failure if file is locked
    }
  }

  return nextPath;
}

function localJsonPersistencePlugin(obsidianSyncDir) {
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

          let prevData = null;
          if (fs.existsSync(target)) {
            try {
              prevData = JSON.parse(fs.readFileSync(target, 'utf8'));
            } catch {
              prevData = null;
            }
          }

          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');

          let mdPath = null;
          let mdError = null;
          const skipObsidianSync = req.headers['x-skip-obsidian-sync'] === '1';
          if (obsidianSyncDir && !skipObsidianSync) {
            try {
              mdPath = syncObsidianMarkdown(obsidianSyncDir, prevData, parsed);
            } catch (err) {
              mdError = String(err);
            }
          }

          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, path: DATA_REL_PATH, mdPath, mdError, skippedObsidianSync: skipObsidianSync }));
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const obsidianSyncDir = (env.OBSIDIAN_SYNC_DIR || '').trim();

  return {
    plugins: [localJsonPersistencePlugin(obsidianSyncDir)],
    server: {
      port: 5179,
      strictPort: false,
    },
  };
});
