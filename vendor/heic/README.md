# Local HEIC decoder

CSP build of heic-to 1.6.7 (LGPL-3.0), wrapping libheif 1.23.7 and libde265 1.0.16. Loaded as a separate replaceable JavaScript module. No unsafe-eval or external photo upload is required. Image decoding runs in its local blob worker.

- Package and matching build: https://www.npmjs.com/package/heic-to/v/1.6.7
- Source/build instructions: https://github.com/hoppergee/heic-to
- libheif source: https://github.com/strukturag/libheif/releases/tag/v1.23.7
- libde265 source: https://github.com/strukturag/libde265/releases/tag/v1.0.16
- Supplied file: https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/csp/heic-to.js
- License: accompanying LICENSE file.

The same unmodified module and license are bundled in the Android app assets for local decoder fallback.

SHA-256 of the unmodified module: E0A515585872C319C601C33551925C9D5FEE31746CAF0311291ED7E6364C592C.

Local change: appended `export {g as warmDecoder};` to expose the existing worker initializer for photo-picker warmup. Keep this export or update the optional warmup hook when replacing the module.
