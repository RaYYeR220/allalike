// Bundles relay/keep.js into api/keep.js. The Gno client pulls in CommonJS
// packages that require ES modules, which the serverless runtime refuses, so
// the function ships as one ES module with everything inside.
import { build } from 'esbuild'

await build({
  entryPoints: ['relay/keep.js'],
  outfile: 'api/keep.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  legalComments: 'none',
  logLevel: 'warning',
  banner: {
    js: [
      '// Built from relay/keep.js by npm run build:relay. Edit that file, not this one.',
      "import { createRequire as __createRequire } from 'node:module'",
      'const require = __createRequire(import.meta.url)',
    ].join('\n'),
  },
})
