// После сборки для GitHub Pages: SPA-fallback (404.html = index.html) и отключение Jekyll.
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join('dist', 'trinity', 'browser');
copyFileSync(join(dir, 'index.html'), join(dir, '404.html'));
writeFileSync(join(dir, '.nojekyll'), '');
console.log('pages: 404.html и .nojekyll готовы в', dir);
