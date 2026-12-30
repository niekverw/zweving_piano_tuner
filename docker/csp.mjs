// Writes the Content-Security-Policy of docker/nginx.conf.  index.html holds one small inline script (the theme before
// the first paint); its hash is taken from the built file, so that a change of the script needs no change here.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [index, out] = process.argv.slice(2);
const inline = [...readFileSync(index, 'utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const hashes = inline.map((m) => ` 'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join('');
const policy = [
  "default-src 'none'",
  `script-src 'self'${hashes}`,
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
writeFileSync(out, `map $uri $csp {\n    default "${policy}";\n}\n`);
