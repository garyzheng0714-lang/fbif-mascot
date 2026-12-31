import { readdirSync, readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { forms, moods } from './vectors.js';

const usage = '可在 GitHub 站内查看、展示和 Fork。项目使用仅限获 FBIF 授权的内部人员，禁止商用和转授权。详见[使用许可](../LICENSE)。';

function list(dir: string, ext = 'png') {
  return readdirSync(`assets/${dir}`).filter(f => !f.startsWith('.') && f.endsWith('.' + ext)).sort();
}

function grid(cells: string[], columns: number) {
  const row = (items: string[]) => '| ' + items.join(' | ') + ' |';
  const lines = [row(cells.slice(0, columns)), row(Array(columns).fill(':---:'))];
  for (let i = columns; i < cells.length; i += columns) lines.push(row(cells.slice(i, i + columns)));
  return lines.join('\n');
}

function image(path: string, alt: string, height: number, target = path) {
  return `<a href="${target}"><img src="${path}" alt="${alt}" height="${height}"></a>`;
}

// 用小预览做目录，点图取得原文件，手机不用一次加载所有大图。
function thumbnail(file: string) {
  const png = readFileSync('assets/characters/' + file).toString('base64');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256"><image width="256" height="256" xlink:href="data:image/png;base64,${png}"/></svg>`;
  return new Resvg(svg).render().asPng();
}

export function* gallery() {
  const faces = list('characters');
  for (const file of faces) {
    yield { path: 'gallery/thumbs/' + file, data: thumbnail(file) };
  }

  const names = faces.map(file => file.replace(/^\d+-|\.png$/g, ''));
  const panels = faces.map((file, i) => {
    const name = names[i];
    const face = '../assets/characters/' + file;
    const reply = '../assets/stickers/' + file;
    return `${image('thumbs/' + file, name, 84, face)}<br>[${name} · 无字](${face})<br>[${'![' + name + '](' + reply + ')'}](${reply})`;
  });
  const sections = [['日常回复', 0, 6], ['交流与鼓励', 6, 14], ['群聊趣图', 14, 24], ['羊年限定', 24, 34]] as const;
  const replies = sections.map(([heading, start, end]) =>
    `## ${heading}\n\n${grid(panels.slice(start, end), 2)}`).join('\n\n');
  yield { path: 'gallery/表情.md', data: `# 无字角色和飞书表情

${usage}

点上面的角色取无字透明 PNG，适合配自己的文案。点下面带字的图取飞书版，原图高 96 像素。两个文件夹的编号一一对应。

${replies}

[回到素材库](../README.md)
` };

  for (const [dir, title, ext, columns, height, hint] of [
    ['poses', '经典插画', 'png', 3, 80, '点图取透明 PNG。第 9 号另有一张小图，适合在聊天里用。'],
    ['covers', '知识库封面', 'jpg', 3, 105, '点图取 JPG。上半部分留给标题，人物靠下。'],
  ] as const) {
    const cells = list(dir, ext).map(file => {
      const label = file.split('-')[1].split('.')[0];
      return `${image('../assets/' + dir + '/' + file, label, height)}<br>${label}`;
    });
    yield { path: `gallery/${title}.md`, data: `# ${title}\n\n${usage}\n\n${hint}\n\n${grid(cells, columns)}\n\n[回到素材库](../README.md)\n` };
  }

  const vectors = Object.values(moods).map(mood => {
    const cells = Object.values(forms).map(form => {
      const base = '../assets/vectors/' + mood + '-' + form;
      return `${image(base + '.svg', mood + form, 88)}<br>${form}<br>[SVG](${base}.svg) · [PNG](${base}.png)`;
    });
    return `## ${mood}\n\n${grid(cells, 2)}`;
  });
  yield { path: 'gallery/分层角色.md', data: `# 分层角色

${usage}

设计软件里改图选 SVG，直接插进文档选 PNG。PNG 是 1200 像素高的透明图。SVG 按身体、左右眼、嘴、腮红分组，站姿另有双腿。搭档里的长条和圆点能分别移动。

${vectors.join('\n\n')}

[看开发用法](../开发.md) · [回到素材库](../README.md)
` };
}
