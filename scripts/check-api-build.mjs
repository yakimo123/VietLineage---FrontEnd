import assert from 'node:assert/strict';
import { log } from 'node:console';
import { fileURLToPath, URL } from 'node:url';
import { build } from 'vite';

// Check the generated chunks, including lazy routes. Searching only the initial page
// or source import graph misses fixtures left in downloadable dynamic chunks.
const root = fileURLToPath(new URL('../', import.meta.url));
const mockOnlyModules = [
  /\/src\/mocks\//,
  /\/src\/features\/auth\/api\/offline-(?:accounts|seeds)\.ts$/,
  /\/src\/features\/members\/data\.ts$/,
  /\/src\/features\/(?:members|events|genealogy|heritage|public|notifications|administration|family-records|donations|requests|subscription|platform)\/(?:repository|public-repository|rsvp-repository|restoration-preview)\.ts$/,
  /\/src\/features\/[^/]+\/api\/mock-adapter\.ts$/,
];
let inspected = false;

await build({
  root,
  mode: 'production',
  logLevel: 'error',
  build: { write: false },
  plugins: [
    {
      name: 'verify-api-build-isolation',
      generateBundle(_options, bundle) {
        const modules = new Set(
          Object.values(bundle)
            .filter((item) => item.type === 'chunk')
            .flatMap((chunk) =>
              Object.entries(chunk.modules)
                .filter(([, metadata]) => metadata.renderedLength > 0)
                .map(([id]) => id.replaceAll('\\', '/')),
            ),
        );
        const leaked = [...modules].filter((id) =>
          mockOnlyModules.some((pattern) => pattern.test(id)),
        );
        assert.equal(leaked.length, 0, `API build contains mock-only code:\n${leaked.join('\n')}`);
        assert.ok(
          [...modules].some((id) => /\/src\/features\/backend-workspace\/repository\.ts$/.test(id)),
          'The check must inspect the real API application, not an empty or mock entry.',
        );
        inspected = true;
      },
    },
  ],
});

assert.ok(inspected, 'No generated API chunks were inspected.');
log('API build isolation passed: no rendered mock accounts, fixtures or local repositories.');
