/**
 * Writes the Vercel app's static pages from the bot's own page templates, so the design lives in one place.
 * The only change: window.__API points the page at the serverless proxy instead of the bot's own origin.
 *
 *   npm run build:web
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGE } from '../src/qr-page.ts';
import { INBOX_PAGE } from '../src/inbox-page.ts';

const out = join(process.cwd(), 'web', 'public');
mkdirSync(out, { recursive: true });

/** Replaces the <!--API--> marker with the prefix each page must call. */
function build(html, prefix) {
  if (!html.includes('<!--API-->')) throw new Error('page template lost its <!--API--> marker');
  return html.replace('<!--API-->', `<script>window.__API='${prefix}';</script>`);
}

writeFileSync(join(out, 'index.html'), build(PAGE, '/api/link'));
writeFileSync(join(out, 'inbox.html'), build(INBOX_PAGE, '/api/inbox'));
console.log('web/public/index.html and web/public/inbox.html written');
