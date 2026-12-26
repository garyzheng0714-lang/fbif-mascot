import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { PNG } from 'pngjs';
import { MOODS } from '../src/fbifMascot.js';
import { gallery } from './gallery.js';
import { moods, variants } from './vectors.js';

function files(dir: string) {
  return readdirSync('assets/' + dir).filter(f => !f.startsWith('.')).sort();
}

test('下载包的六类素材、使用许可和说明与源文件逐项一致', () => {
  const folders = new Map([
    ['01 无字近景/', 'characters'], ['02 飞书表情/', 'stickers'],
    ['03 经典插画/', 'poses'], ['04 分层角色/', 'vectors'],
    ['05 知识库封面/', 'covers'], ['06 动图/', 'motion'],
  ]);
  const assets = new Map<string, string>();
  for (const [prefix, dir] of folders) {
    for (const name of files(dir)) {
      if (['.png', '.jpg', '.svg', '.webp'].some(ext => name.endsWith(ext))) {
        assets.set(prefix + name, join('assets', dir, name));
      }
    }
  }
  const expected = new Set(['使用许可.txt', '使用说明.txt', ...assets.keys()]);
  const seen = new Set<string>();
  const zip = unzipSync(readFileSync('dist/fbif-mascot.zip'), {
    filter({ name, originalSize }) {
      // 解压结果按名称取值，等到遍历结果时同名条目可能已被覆盖。
      assert.ok(!seen.has(name), '下载包存在重名条目');
      seen.add(name);
      if (folders.has(name) && originalSize === 0) return false;
      assert.ok(expected.delete(name), '下载包包含意外条目');
      return true;
    },
  });
  assert.equal(expected.size, 0, '下载包缺少文件');
  assert.ok(readFileSync('LICENSE').equals(zip['使用许可.txt']), '使用许可缺失或过期');
  assert.ok(readFileSync('使用说明.md').equals(zip['使用说明.txt']), '使用说明缺失或过期');
  for (const [name, path] of assets) {
    assert.ok(readFileSync(path).equals(zip[name]), '下载包素材内容与源文件不一致');
  }
});

test('无字图和飞书版同名，近景保留大图，飞书版符合这套表情的上传规格', () => {
  const names = files('characters');
  assert.equal(names.length, 24);
  assert.deepEqual(names, files('stickers'));
  for (const [i, name] of names.entries()) {
    assert.equal(parseInt(name), i + 1);
    const face = PNG.sync.read(readFileSync('assets/characters/' + name));
    assert.ok(face.height >= 1000, name);
    const reply = readFileSync('assets/stickers/' + name);
    const { width, height } = PNG.sync.read(reply);
    assert.ok(height === 96 && width >= 96 && width <= 464 && reply.length <= 102400, name);
  }
});

test('所有 PNG 都有可见像素和真实的透明区域', () => {
  for (const dir of ['characters', 'stickers', 'poses', 'vectors']) {
    for (const file of files(dir).filter(f => f.endsWith('.png'))) {
      const { data, width, height } = PNG.sync.read(readFileSync(`assets/${dir}/${file}`));
      let transparent = 0, solid = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] === 0) transparent++;
        if (data[i] === 255) solid++;
      }
      assert.ok(Math.min(transparent, solid) > width * height * 0.05, file);
    }
  }
});

test('每种表情的分层 SVG 和 PNG 可从组件重建，裁切引用均有效', () => {
  assert.deepEqual(Object.keys(moods).sort(), Object.keys(MOODS).sort());
  const generated: string[] = [];
  for (const { name, form, svg, png } of variants()) {
    generated.push(name + '.svg', name + '.png');
    const base = 'assets/vectors/' + name;
    assert.equal(readFileSync(base + '.svg', 'utf8'), svg);
    assert.ok(readFileSync(base + '.png').equals(png), name);
    assert.equal(PNG.sync.read(png).height, 1200);
    assert.doesNotMatch(svg, /NaN|undefined|style=|<script|<image|href=/);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
    assert.equal(ids.length, new Set(ids).size);
    for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id));
    for (const tag of ['body','mouth','blush','left-eye','right-eye']) {
      assert.equal(ids.filter(id => id.endsWith('-' + tag) && !id.startsWith('_')).length, form === 'pair' ? 2 : 1, name + tag);
    }
  }
  assert.deepEqual(generated.sort(), files('vectors'));
});

test('图册与原文件一致，所有素材都能从文档点到', () => {
  const links = new Set<string>();
  const docs = ['README.md','开发.md','使用说明.md'];
  for (const { path, data } of gallery()) {
    assert.ok(readFileSync(path).equals(Buffer.from(data)), path);
    if (path.endsWith('.md')) docs.push(path);
  }
  for (const doc of docs) {
    for (const [, ref] of readFileSync(doc, 'utf8').matchAll(/(?:\]\(|(?:href|src)=")([^")]+)/g)) {
      if (ref.startsWith('https:')) continue;
      const target = join(dirname(doc), ref);
      assert.ok(existsSync(target), target);
      links.add(target);
    }
  }
  for (const dir of ['characters','stickers','poses','vectors','covers','motion']) {
    for (const name of files(dir)) {
      const path = join('assets', dir, name);
      assert.ok(links.has(path), path);
      assert.doesNotMatch(readFileSync(path).toString('latin1'), /\/Users\/|\/var\/folders\/|xmpmeta|file:\/\/|Exif\x00/);
    }
  }
  assert.equal(files('poses').length, 27);
  assert.equal(files('covers').length, 12);
  assert.equal(files('motion').length, 1);
});
