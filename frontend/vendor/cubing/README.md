# cubing.js twisty (self-hosted fallback)

Unmodified [cubing.js](https://github.com/cubing/cubing.js) **v0.66.1** (`cubing/twisty`),
bundled with esbuild into browser-ready ES modules:

    echo 'export * from "cubing/twisty";' > entry.js
    npm install cubing@0.66.1 esbuild@0.25.0
    npx esbuild entry.js --bundle --format=esm --splitting --minify --target=es2020 \
      --outdir=out --entry-names=twisty '--chunk-names=chunks/[name]-[hash]'

The page loads Twisty from cdn.cubing.net first; this copy is only used when that
fails (blocked network, ad blocker, CDN outage). See `../../twisty-loader.js`.

cubing.js is licensed under MPL-2.0 (see LICENSE-MPL.md); source:
https://github.com/cubing/cubing.js/tree/v0.66.1 and https://www.npmjs.com/package/cubing/v/0.66.1
