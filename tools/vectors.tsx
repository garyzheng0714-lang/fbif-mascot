import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { Bang, Dot, type Mood } from '../src/fbifMascot.js';

export const moods = {
  smile: '微笑', happy: '开心', wow: '惊讶', sad: '难过', sleepy: '困了', shy: '害羞',
} satisfies Record<Mood, string>;
export const forms = { pair: '搭档', standing: '站姿', bang: '长条', dot: '圆点' };
type Form = keyof typeof forms;

// 导出的固定表情没有跟随鼠标或过渡。把 Motion 的 CSS 变换写成设计软件能读的 SVG 属性。
function svgStyle(_: string, style: string): string {
  if (style === 'overflow:visible' || style.startsWith('transform:translate(calc(var(--fbif-')) return '';
  if (style.startsWith('opacity:')) return ` opacity="${Number(style.slice(8))}"`;
  const transform = style.match(/(?:^|;)transform:([^;]+)/)?.[1];
  if (transform === 'none') return '';
  const pivot = style.match(/transform-origin:([\d.-]+)px ([\d.-]+)px/);
  if (!pivot || !transform) throw Error(`无法导出样式 ${style}`);
  const [, x, y] = pivot;
  const delta = transform.match(/^translateY\(([-.\d]+)px\)$/);
  const angle = transform.match(/^rotate\(([-.\d]+)deg\)$/);
  const scale = transform.match(/^scale\(([-.\d]+)\)$/);
  if (delta) return ` transform="translate(0 ${Number(delta[1]).toFixed(2)})"`;
  if (angle) return ` transform="rotate(${angle[1]} ${x} ${y})"`;
  if (scale) return ` transform="translate(${x} ${y}) scale(${scale[1]}) translate(${-Number(x)} ${-Number(y)})"`;
  throw Error(`无法导出变换 ${transform}`);
}

function layer(part: 'bang' | 'dot', mood: Mood, legs: boolean, prefix: string) {
  const id = `${prefix}-${part}`;
  const markup = renderToStaticMarkup(part === 'bang' ? <Bang mood={mood} legs={legs} /> : <Dot mood={mood} />,
    { identifierPrefix: id });
  const box = markup.match(/viewBox="([^"]+)"/)![1];
  const content = markup.slice(markup.indexOf('>') + 1, -6)
    .replace(/ style="([^"]*)"/g, svgStyle)
    .replaceAll('data-part="', `id="${id}-`);
  return { box, content: `<g id="${id}">${content}</g>` };
}

export function vector(form: Form, mood: Mood) {
  const key = `${form}-${mood}`;
  const { box, content } = layer(form === 'dot' ? 'dot' : 'bang', mood, form === 'standing', key);
  const viewBox = form === 'pair' ? '-10 -4 120 512' : box;
  const [, , width, height] = viewBox.split(' ');
  const partner = form === 'pair' ? `<g transform="translate(50 448)">${layer('dot', mood, false, key).content}</g>` : '';
  const title = `FBIF i 人 · ${forms[form]} · ${moods[mood]}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}"><title>${title}</title>${content}${partner}</svg>\n`;
}

export function* variants() {
  for (const mood of Object.keys(moods) as Mood[]) {
    for (const form of Object.keys(forms) as Form[]) {
      const svg = vector(form, mood);
      const png = new Resvg(svg, { fitTo: { mode: 'height', value: 1200 } }).render().asPng();
      yield { form, mood, name: `${moods[mood]}-${forms[form]}`, svg, png };
    }
  }
}
