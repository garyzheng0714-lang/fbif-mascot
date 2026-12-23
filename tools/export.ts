import { mkdirSync, writeFileSync } from 'node:fs';
import { gallery } from './gallery.js';
import { variants } from './vectors.js';

mkdirSync('assets/vectors', { recursive: true });
for (const { name, svg, png } of variants()) {
  writeFileSync(`assets/vectors/${name}.svg`, svg);
  writeFileSync(`assets/vectors/${name}.png`, png);
}

mkdirSync('gallery/thumbs', { recursive: true });
for (const { path, data } of gallery()) writeFileSync(path, data);
