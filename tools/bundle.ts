import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';

const folders = {
  characters: '01 无字近景', stickers: '02 飞书表情', poses: '03 经典插画',
  vectors: '04 分层角色', covers: '05 知识库封面', motion: '06 动图',
};
const files: Record<string, Uint8Array> = {};
for (const [dir, title] of Object.entries(folders)) {
  for (const name of readdirSync('assets/' + dir).sort()) {
    if (name.startsWith('.') || !/\.(svg|png|jpg|webp)$/.test(name)) continue;
    files[`${title}/${name}`] = readFileSync(`assets/${dir}/${name}`);
  }
}
files['使用说明.txt'] = readFileSync('使用说明.md');
files['使用许可.txt'] = readFileSync('LICENSE');
writeFileSync('dist/fbif-mascot.zip', zipSync(files, { level: 0, mtime: new Date(2026, 0, 1) }));
