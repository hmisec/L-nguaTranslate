import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const target = process.argv[2] === 'firefox' ? 'firefox' : 'chrome';
const outDir = path.join(extRoot, 'dist', target);

fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [
    path.join(extRoot, 'src/background.ts'),
    path.join(extRoot, 'src/content.ts'),
  ],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  outdir: outDir,
});

// En az yetki ilkesiyle (least-privilege) Manifest V3 üret — API anahtarı veya gereksiz izin içermez
const baseManifest = {
  manifest_version: 3,
  name: 'LINGUA AI — Çeviri Asistanı',
  short_name: 'LINGUA AI',
  version: '2.0.0',
  description: 'Metin ve seçili içerikleri merkezi LINGUA AI backend ve yerel LibreTranslate üzerinden çeviren eklenti.',
  permissions: ['activeTab', 'contextMenus', 'storage', 'clipboardWrite'],
  host_permissions: ['http://127.0.0.1:3000/*', 'http://127.0.0.1:5000/*'],
  content_scripts: [
    {
      matches: ['https://*/*', 'http://*/*'],
      js: ['content.js'],
      run_at: 'document_idle',
    },
  ],
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self';",
  },
};

const manifest =
  target === 'firefox'
    ? {
        ...baseManifest,
        browser_specific_settings: {
          gecko: {
            id: 'lingua-ai@monorepo.local',
            strict_min_version: '109.0',
          },
        },
        background: {
          scripts: ['background.js'],
          type: 'module',
        },
      }
    : {
        ...baseManifest,
        background: {
          service_worker: 'background.js',
          type: 'module',
        },
      };

fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`Built @lingua/extension (${target}) -> ${outDir}`);
