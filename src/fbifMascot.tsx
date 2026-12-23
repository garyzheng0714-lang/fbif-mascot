/**
 * FBIF i 人的长条（Bang）和圆点（Dot）。沿用 2024 版插画的比例，长条身宽 100，圆点以圆心为原点。
 * 脸全是连续的数（Expression）：上眼皮、笑眼、闭眼、眼珠大小、眉毛高低、发愁、腮红、嘴形；Bang 还有身子弯多少（bend）、腰跟着挪多少（waist）；Dot 有以底为轴歪多少（lean）。
 * 表情预设（mood）只是一组数。数一变，每样零件从当前样子过渡到新样子（Motion 补间，快慢由 timing 给）：
 * 嘴形之间逐点变形、眼皮滑上滑下、身子慢慢弯过去，表情是「变」过去的，不是换图。
 * look / turn 落在 CSS 变量 --fbif-look-x/y、--fbif-turn-x/y 上：传了就写在 svg 根上；不传就继承外层，
 * 所以要逐帧跟着指针时，外层直接改这几个变量就行，不用每帧重渲染。
 */
import { useId } from 'react';
import type { CSSProperties, SVGProps } from 'react';
import { motion } from 'motion/react';
import type { Transition } from 'motion/react';

export const PALETTE = {
  body: '#F9C515',
  ink: '#221E1F',
  white: '#FFFFFF',
  pink: '#E0BAD6',
  blue: '#055EA7',
};

export type Mouth = 'smile' | 'grin' | 'laugh' | 'open' | 'flat' | 'frown' | 'whistle';
export type Mood = 'smile' | 'happy' | 'wow' | 'sad' | 'sleepy' | 'shy';

/**
 * 一张脸的全部数，都能连续过渡：
 * lid 上眼皮垂下来（0 睁着 … 1 上半圈压平，半眯）；cheek 笑眼（下半圈翻上去，0 … 1 只剩一道 ◠）；closed 闭眼（一道 ◡）；
 * pupil 眼珠大小（1 平常，小于 1 是瞪大了眼）；brow 眉毛（−1 压低 … 1 抬高）；worry 发愁（眉毛里头抬起，0 … 1）；blush 腮红（0 … 1）；mouth 嘴形
 */
export type Expression = { lid: number; cheek: number; closed: boolean; pupil: number; brow: number; worry: number; blush: number; mouth: Mouth };

export const MOODS: Record<Mood, Expression> = {
  smile: { lid: 0, cheek: 0, closed: false, pupil: 1, brow: 0, worry: 0, blush: 0, mouth: 'smile' },
  happy: { lid: 0, cheek: 1, closed: false, pupil: 1, brow: 0.4, worry: 0, blush: 1, mouth: 'grin' },
  wow: { lid: 0, cheek: 0, closed: false, pupil: 0.62, brow: 1, worry: 0, blush: 0, mouth: 'open' },
  sad: { lid: 0.3, cheek: 0, closed: false, pupil: 1, brow: 0, worry: 1, blush: 0, mouth: 'frown' },
  sleepy: { lid: 0, cheek: 0, closed: true, pupil: 1, brow: 0, worry: 0, blush: 0, mouth: 'flat' },
  shy: { lid: 0.3, cheek: 0.5, closed: false, pupil: 1, brow: 0, worry: 0.4, blush: 1, mouth: 'flat' },
};

type Look = { x: number; y: number };
/** mood 给底子，单独写的数盖过它；look：眼珠往哪看；turn：整张脸往哪偏（像转头），都是 −1…1 的方向，超过 1 按 1 算；blink 眨眼 */
export type Face = Partial<Expression> & { mood?: Mood; look?: Look; turn?: Look; blink?: boolean };
/** 过渡快慢：face 表情零件，body 身子弯，blink 眨眼。不传用 DEFAULT_TIMING */
export type Timing = { face?: Transition; body?: Transition; blink?: Transition };
type Paint = { body?: string; ink?: string };
type SvgRest = Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'mouth'>;

const STROKE = 2.6;
const DEFAULT_TIMING = { face: { duration: 0.25 }, body: { duration: 0.4 }, blink: { duration: 0.08 } };
// 眨眼 = 整只眼以眼心为轴压扁到 8%，一下就睁开，所以不走眼眶变形
const CLOSED = 0.08;

function resolve({ mood = 'smile', ...over }: Face): Expression {
  const base = MOODS[mood];
  return {
    lid: over.lid ?? base.lid,
    cheek: over.cheek ?? base.cheek,
    closed: over.closed ?? base.closed,
    pupil: over.pupil ?? base.pupil,
    brow: over.brow ?? base.brow,
    worry: over.worry ?? base.worry,
    blush: over.blush ?? base.blush,
    mouth: over.mouth ?? base.mouth,
  };
}

/** 传了 look / turn 就写成 svg 根上的变量（截到单位圆里），没传留给外层；身子弯的时候头会伸出 viewBox，所以不裁边 */
function gazeVars(look: Look | undefined, turn: Look | undefined, style: CSSProperties | undefined): CSSProperties {
  const l = look && shift(look, 1);
  const t = turn && shift(turn, 1);
  return {
    overflow: 'visible',
    ...(l && { '--fbif-look-x': l.x, '--fbif-look-y': l.y }),
    ...(t && { '--fbif-turn-x': t.x, '--fbif-turn-y': t.y }),
    ...style,
  } as CSSProperties;
}

/** 跟着 look 或 turn 挪：rx、ry 是方向为 1 时挪多远 */
function follow(kind: 'look' | 'turn', rx: number, ry: number, ms: number): CSSProperties {
  return {
    transform: `translate(calc(var(--fbif-${kind}-x, 0) * ${rx}px), calc(var(--fbif-${kind}-y, 0) * ${ry}px))`,
    transition: `transform ${ms}ms ease-out`,
  };
}

/** 方向截到长度不超过 1，再乘上能挪的距离 */
function shift(look: Look, reach: number) {
  const len = Math.hypot(look.x, look.y);
  const k = len > 1 ? 1 / len : 1;
  return { x: look.x * k * reach, y: look.y * k * reach };
}

/** Motion 给 SVG 元素做变换时默认以自身外框中心为轴；要以 viewBox 里的某一点为轴，换成 view-box 再给坐标 */
const pivot = (x: number, y: number) => ({ transformBox: 'view-box', originX: `${x}px`, originY: `${y}px` }) as const;

/**
 * 扭（像人被挠痒痒）：squirm 每换一个不是 0 的数，就从此刻的样子起扭一阵，正负是先往哪边躲（正 = 往右），0 或不传不扭。
 * 只扭不挪：Bang 底不动，头往一边弯、腰往另一边，扭成 S（吉祥物图 15 号笑弯了腰）；Dot 以底为轴左右晃。一下比一下小，扭完回原样，从不离地。
 * 头一下最快（躲开），后面每下约 0.2 秒（扭来扭去）。
 * shape 换扭法：head、waist 是 Bang 头和腰在 bend、waist 上最多挪多少，dot 是圆点最多晃几度，amp 是一下下的大小（1 = 最多），transition 管快慢。
 */
export type SquirmShape = { head: number; waist: number; dot: number; amp: readonly number[]; transition: Transition };
export const SQUIRM: SquirmShape = {
  head: 20,
  waist: -14,
  dot: 12,
  amp: [1, -0.7, 0.45, -0.25, 0.1, 0],
  transition: { duration: 0.95, ease: 'easeInOut', times: [0, 0.14, 0.36, 0.56, 0.74, 0.88, 1] },
};
function squirmKeys<T>(squirm: number | undefined, shape: SquirmShape, at: (k: number) => T): T | (T | null)[] {
  if (!squirm) return at(0);
  const dir = Math.sign(squirm);
  // 头一帧 null = 从此刻的样子起扭，扭到一半再点也不跳
  return [null, ...shape.amp.map((a) => at(a * dir))];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fmt = (n: number) => n.toFixed(2);

// ---------- 嘴 ----------

type P = readonly [number, number];
/**
 * 嘴是一条闭合的透镜：左嘴角 → 上唇（两个控制点）→ 右嘴角 → 下唇（两个控制点）→ 回左嘴角；上下唇重合就是一条线（只见描边）。
 * 每个嘴形的点数、顺序都一样，所以任意两个嘴形之间能逐点变形。坐标以 Bang 的嘴为准：嘴心为原点、半宽 16。
 * 舌头是一颗粉椭圆，用同一条嘴形裁着，嘴合上就看不见。
 */
type MouthShape = { l: P; u1: P; u2: P; r: P; d1: P; d2: P; tongue: { cx: number; cy: number; rx: number; ry: number } };
const NO_TONGUE = { cx: 0, cy: 2, rx: 0, ry: 0 };
// 一条线：原来的二次曲线换成等价的三次曲线，控制点 = 端点 + (二次控制点 − 端点) × 2/3
const line = (l: P, c1: P, c2: P, r: P): MouthShape => ({ l, u1: c1, u2: c2, r, d1: c2, d2: c1, tongue: NO_TONGUE });
// 椭圆：上下各一段三次曲线，控制点在嘴角正上、正下 4/3 个半高
const oval = (cx: number, cy: number, rx: number, ry: number, tongue: MouthShape['tongue']): MouthShape => {
  const k = (4 / 3) * ry;
  return { l: [cx - rx, cy], u1: [cx - rx, cy - k], u2: [cx + rx, cy - k], r: [cx + rx, cy], d1: [cx + rx, cy + k], d2: [cx - rx, cy + k], tongue };
};
// 绕嘴心转 deg 度（舌头只挪位置）
const turned = (m: MouthShape, deg: number): MouthShape => {
  const a = (deg * Math.PI) / 180;
  const r = ([x, y]: P): P => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const [tx, ty] = r([m.tongue.cx, m.tongue.cy]);
  return { l: r(m.l), u1: r(m.u1), u2: r(m.u2), r: r(m.r), d1: r(m.d1), d2: r(m.d2), tongue: { ...m.tongue, cx: tx, cy: ty } };
};
const MOUTHS: Record<Mouth, MouthShape> = {
  smile: line([-16, -4.6], [-5.33, 6.8], [5.33, 6.8], [16, -4.6]),
  frown: line([-12.8, 5], [-4.27, -3], [4.27, -3], [12.8, 5]),
  flat: line([-11.2, 0], [-3.73, 0], [3.73, 0], [11.2, 0]),
  grin: { l: [-16, -5], u1: [-5.33, -1.5], u2: [5.33, -1.5], r: [16, -5], d1: [5.33, 10.33], d2: [-5.33, 10.33], tongue: { cx: 1, cy: 5, rx: 7.2, ry: 3.6 } },
  // 笑：照吉祥物图 2、9 号的张口笑，上平下圆、嘴里一整块粉（舌头铺满）。Bang 的嘴整体斜 −9.5° 顺着头顶，笑嘴先回正 7.5°，不然歪着像坏笑
  laugh: turned({ l: [-13, -4], u1: [-4.5, -2], u2: [4.5, -2], r: [13, -4], d1: [11, 15], d2: [-11, 15], tongue: { cx: 0, cy: 4, rx: 16, ry: 14 } }, 7.5),
  open: oval(0, 2, 8.8, 10, { cx: 0, cy: 7, rx: 6.1, ry: 4 }),
  // 吹口哨：嘬成一个圆口，偏向一边
  whistle: oval(5, 1, 6.5, 7.6, { cx: 5, cy: 3.5, rx: 3.4, ry: 3.6 }),
};

function mouthPath(m: MouthShape, cx: number, cy: number, sx: number, sy: number) {
  const p = ([x, y]: P) => `${fmt(cx + x * sx)} ${fmt(cy + y * sy)}`;
  return `M ${p(m.l)} C ${p(m.u1)} ${p(m.u2)} ${p(m.r)} C ${p(m.d1)} ${p(m.d2)} ${p(m.l)} Z`;
}

function MouthPart({ id, cx, cy, sx = 1, sy = 1, kind, ink, t }: { id: string; cx: number; cy: number; sx?: number; sy?: number; kind: Mouth; ink: string; t: Transition }) {
  const m = MOUTHS[kind];
  const d = mouthPath(m, cx, cy, sx, sy);
  const tongue = { cx: cx + m.tongue.cx * sx, cy: cy + m.tongue.cy * sy, rx: m.tongue.rx * sx, ry: m.tongue.ry * sy };
  return (
    <g data-part="mouth">
      <clipPath id={id}>
        <motion.path initial={false} animate={{ d }} transition={t} />
      </clipPath>
      <motion.path initial={false} animate={{ d }} transition={t} fill={ink} />
      <g clipPath={`url(#${id})`}>
        <motion.ellipse initial={false} animate={tongue} transition={t} fill={PALETTE.pink} />
      </g>
      {/* 墨线最后画，压在舌头上：舌头铺满整张嘴时（laugh）边线也完整 */}
      <motion.path initial={false} animate={{ d }} transition={t} fill="none" stroke={ink} strokeWidth={STROKE} strokeLinejoin="round" />
    </g>
  );
}

// ---------- 眼眶 ----------

/**
 * 眼眶是一条闭合曲线：左眼角 → 上半圈（两段四分之一椭圆）→ 右眼角 → 下半圈 → 回左眼角。
 * up、down 是上、下半圈从两眼角连线往外鼓多高（负的是往回凹），w 是半宽。
 * 睁眼两个都是半高；上眼皮垂下来就是 up 变小；笑眼是 down 翻上去和 up 重合，只剩一道 ◠；闭眼是 up 翻下去和 down 重合，剩一道 ◡。
 * 眼白、眼珠的裁切、描边都用这一条，所以眼睛开合是整圈一起变（吉祥物图里闭眼、笑眼本来就是一道线，不是盖一块皮）。
 */
const K = 0.5523; // 四分之一椭圆用一段三次曲线近似时，控制点离端点的比例
function eyePath(cx: number, cy: number, w: number, up: number, down: number) {
  const p = (x: number, y: number) => `${fmt(cx + x)} ${fmt(cy + y)}`;
  return [
    `M ${p(-w, 0)}`,
    `C ${p(-w, -K * up)} ${p(-K * w, -up)} ${p(0, -up)}`,
    `C ${p(K * w, -up)} ${p(w, -K * up)} ${p(w, 0)}`,
    `C ${p(w, K * down)} ${p(K * w, down)} ${p(0, down)}`,
    `C ${p(-K * w, down)} ${p(-w, K * down)} ${p(-w, 0)} Z`,
  ].join(' ');
}

/** 眼眶开多大；shut 是合成一道线的程度（描边跟着加粗）。笑眼、闭眼时眼角往里收三成，那道线和原图的笑眼、闭眼一样宽 */
function eyeOpening(e: Expression, rx: number, ry: number) {
  if (e.closed) return { w: rx * 0.7, up: -0.45 * ry, down: 0.45 * ry, shut: 1 };
  const shut = e.cheek;
  return { w: rx * (1 - 0.3 * shut), up: lerp(ry * (1 - e.lid), 0.55 * ry, shut), down: lerp(ry, -0.55 * ry, shut), shut };
}

// ---------- Bang（「!」） ----------

// 顶边、底边是从原图轮廓拟合的三次曲线（误差 < 1 px）；底边右端微微下勾，和原图一样。两条直边也写成三次曲线，好弯。
// 身子弯（bend，单位同身宽，正的往右）：底不动，头顶整块平移 bend，再顺着弯的方向转一点；
// 两边从竖直的底弯到头顶，像一根上端被推开的悬臂梁：端部转角 ≈ 1.5 × 偏移 ÷ 长度（长约 300），每单位约 0.3°
const HEAD = { x: 50, y: 40 };
const TILT = 0.3;

/** waist：腰往哪边扭（两侧中段的控制点横移），和 bend 反着就扭成 S */
function bangBody(bend: number, waist = 0) {
  const th = (bend * TILT * Math.PI) / 180;
  const [cos, sin] = [Math.cos(th), Math.sin(th)];
  const head = (x: number, y: number): P => [HEAD.x + bend + (x - HEAD.x) * cos - (y - HEAD.y) * sin, HEAD.y + (x - HEAD.x) * sin + (y - HEAD.y) * cos];
  // 从头顶的角顺着身子方向往下 d
  const down = ([x, y]: P, d: number): P => [x - d * sin, y + d * cos];
  const tl = head(0, 58);
  const tr = head(100, 0);
  const pts: (string | P)[] = [
    'M', tl, 'C', head(0, 22), head(60, 2), tr,
    'C', down(tr, 140), [100 + waist, 210], [100, 350],
    'C', [40, 344], [20, 362], [0, 374],
    'C', [waist, 248], down(tl, 126), tl, 'Z',
  ];
  return pts.map((p) => (typeof p === 'string' ? p : `${fmt(p[0])} ${fmt(p[1])}`)).join(' ');
}

// 原图量的：左眼 (25.5, 76)、右眼 (68, 71.5)，白眼球 37×44，眼珠 29×35；右眼高一点，顺着斜的头顶
const BANG_EYES = [
  // 眉毛是外侧那四分之一段拱：外头低、往里抬平（a 外头、c 控制点、b 里头）
  { cx: 26.7, cy: 86.3, brow: { a: [10.5, 49], c: [14.5, 40], b: [31, 40] } },
  { cx: 75, cy: 81.2, brow: { a: [87.9, 44.8], c: [80, 36], b: [64.5, 36.2] } },
] as const;
const EYE = { rx: 22.7, ry: 26.8, pupilX: 17.1, pupilY: 20.3 };
// 原图嘴角左低右高，整张嘴斜 9.5°
const BANG_MOUTH = { cx: 53.7, cy: 122, tilt: -9.5 };
const BANG_BLUSH = [
  { cx: 14, cy: 122 },
  { cx: 90, cy: 116 },
];

type Parts = { e: Expression; blink: boolean; ink: string; body: string; t: Required<Timing> };

function BangEye({ id, cx, cy, e, blink, ink, t }: Parts & { id: string; cx: number; cy: number }) {
  const o = eyeOpening(e, EYE.rx, EYE.ry);
  const d = eyePath(cx, cy, o.w, o.up, o.down);
  return (
    <motion.g initial={false} animate={{ scaleY: blink ? CLOSED : 1 }} transition={t.blink} style={pivot(cx, cy)}>
      <clipPath id={id}>
        <motion.path initial={false} animate={{ d }} transition={t.face} />
      </clipPath>
      <motion.path initial={false} animate={{ d }} transition={t.face} fill={PALETTE.white} />
      <g clipPath={`url(#${id})`}>
        <g style={follow('look', 5, 5, 100)}>
          <motion.ellipse initial={false} animate={{ rx: EYE.pupilX * e.pupil, ry: EYE.pupilY * e.pupil }} transition={t.face} cx={cx} cy={cy} fill={ink} />
        </g>
      </g>
      {/* 合成一道线时描边从 2.6 加粗到 4.2（原图笑眼、闭眼那道线的粗细） */}
      <motion.path initial={false} animate={{ d, strokeWidth: lerp(STROKE, 4.2, o.shut) }} transition={t.face} fill="none" stroke={ink} strokeLinejoin="round" />
    </motion.g>
  );
}

type Pt = readonly [number, number];

function Brow({ a, c, b, side, e, ink, t }: Omit<Parts, 'body'> & { a: Pt; c: Pt; b: Pt; side: 0 | 1 }) {
  // 抬高最多 7；发愁时里头抬高，绕眉毛中点转 16°
  return (
    <motion.path
      initial={false}
      style={pivot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)}
      animate={{ y: -7 * e.brow, rotate: e.worry * (side === 0 ? -16 : 16) }}
      transition={t.face}
      d={`M${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`}
      fill="none"
      stroke={ink}
      strokeWidth={STROKE}
      strokeLinecap="round"
    />
  );
}

// 腿和鞋是一笔连着的轮廓（脚踝处没有分界线），从站立原图（吉祥物12）量出：
// 左腿竖直、右腿略外撇，鞋尖朝外，鞋底是一道朝鞋尖压低的弧。
const LEGS = [
  { top: 31.5, bottom: 31.75, side: -1 },
  { top: 57.8, bottom: 60.5, side: 1 },
] as const;

function legPath(top: number, bottom: number, side: -1 | 1) {
  // 以鞋尖朝左为准写相对坐标，右脚镜像。
  const x = (dx: number) => (bottom - side * dx).toFixed(2);
  const t = (dx: number) => (top - side * dx).toFixed(2);
  return [
    `M${t(-10)} 340 L${x(-10.25)} 466 Q${x(-10.25)} 469 ${x(-13.5)} 469`,
    `C${x(-33)} 469 ${x(-63)} 482 ${x(-63)} 502`,
    `C${x(-63)} 507 ${x(-58.75)} 508.3 ${x(-51.75)} 508.3`,
    `C${x(-26.75)} 507.5 ${x(1)} 504.5 ${x(6)} 502.5`,
    `C${x(9.5)} 501 ${x(10.25)} 499 ${x(10.25)} 495`,
    `L${t(10)} 340 Z`,
  ].join(' ');
}

function Legs({ ink, body }: { ink: string; body: string }) {
  return (
    <g data-part="legs">
      {LEGS.map((l, i) => (
        <path key={i} d={legPath(l.top, l.bottom, l.side)} fill={body} stroke={ink} strokeWidth={STROKE} strokeLinejoin="round" />
      ))}
    </g>
  );
}

export function Bang({
  body = PALETTE.body,
  ink = PALETTE.ink,
  legs = false,
  bend = 0,
  waist = 0,
  squirm,
  shape = SQUIRM,
  timing,
  ...rest
}: Face & Paint & SvgRest & { legs?: boolean; bend?: number; waist?: number; squirm?: number; shape?: SquirmShape; timing?: Timing }) {
  const { mood, lid, cheek, closed, pupil, brow, worry, blush, mouth, look, turn, blink, style, ...svg } = rest;
  const e = resolve({ mood, lid, cheek, closed, pupil, brow, worry, blush, mouth });
  const t = { ...DEFAULT_TIMING, ...timing };
  const uid = useId().replace(/[^\w-]/g, '');
  const parts = { e, blink: Boolean(blink), ink, body, t };
  // 扭 = 头在 bend 上挪 shape.head、腰在 waist 上挪 shape.waist（默认头 20、腰往另一边 14，扭成 S）
  const sway = <T,>(at: (b: number, w: number) => T) => squirmKeys(squirm, shape, (k) => at(bend + shape.head * k, waist + shape.waist * k));
  const move = squirm ? shape.transition : t.body;
  return (
    <svg viewBox={legs ? '-34 -4 162 516' : '-4 -4 108 382'} style={gazeVars(look, turn, style)} {...svg}>
      {legs ? <Legs ink={ink} body={body} /> : null}
      <motion.path data-part="body" initial={false} animate={{ d: sway(bangBody) }} transition={move} fill={body} stroke={ink} strokeWidth={STROKE} strokeLinejoin="round" />
      {/* 脸跟着头顶走：平移 bend、绕头心转同样的角 */}
      <motion.g initial={false} animate={{ x: sway((b) => b), rotate: sway((b) => b * TILT) }} transition={move} style={pivot(HEAD.x, HEAD.y)}>
        <g style={follow('turn', 7, 5, 300)}>
          <motion.g data-part="blush" initial={false} animate={{ opacity: e.blush }} transition={t.face}>
            {BANG_BLUSH.map((b, i) => (
              <ellipse key={i} cx={b.cx} cy={b.cy} rx={8} ry={4.5} fill={PALETTE.pink} />
            ))}
          </motion.g>
          {BANG_EYES.map((eye, i) => (
            <g key={i} data-part={i === 0 ? 'left-eye' : 'right-eye'}>
              <Brow {...eye.brow} side={i as 0 | 1} {...parts} />
              <BangEye id={`${uid}-eye-${i}`} cx={eye.cx} cy={eye.cy} {...parts} />
            </g>
          ))}
          <g transform={`rotate(${BANG_MOUTH.tilt} ${BANG_MOUTH.cx} ${BANG_MOUTH.cy})`}>
            <MouthPart id={`${uid}-mouth`} cx={BANG_MOUTH.cx} cy={BANG_MOUTH.cy} kind={e.mouth} ink={ink} t={t.face} />
          </g>
        </g>
      </motion.g>
    </svg>
  );
}

// ---------- Dot（圆点） ----------

// 原图量的：圆心 (50, 394)、半径 49；眼 (35.9, 390.4) 与 (64.9, 388.8)，约 13 px；嘴 (51.3, 401)，宽 9
const DOT_R = 55.7;
const DOT_EYES = [
  { cx: -16, cy: -4.1 },
  { cx: 16.9, cy: -5.9 },
];
const DOT_EYE = { rx: 6.6, ry: 7.3 };
// 嘴心 (1.5, 8)，半宽 6：按 Bang 的嘴横向缩 0.375、竖向缩 0.55
const DOT_MOUTH = { cx: 1.5, cy: 8, sx: 0.375, sy: 0.55 };

function DotEye({ cx, cy, e, blink, ink, t }: Parts & { cx: number; cy: number }) {
  // 圆点的眼是实心墨点：同一条眼眶曲线填墨、再描 3 粗的墨边（所以曲线比点各边小 1.5），合上时只剩一道墨线。
  // 瞪大眼时点变大（眼珠缩到 0.62 时大到 1.23 倍）
  const o = eyeOpening(e, DOT_EYE.rx - 1.5, DOT_EYE.ry - 1.5);
  return (
    <g data-part={cx < 0 ? 'left-eye' : 'right-eye'} style={follow('look', 6, 6, 100)}>
      <motion.g initial={false} animate={{ scale: 1 + (1 - e.pupil) * 0.6 }} transition={t.face} style={pivot(cx, cy)}>
        <motion.g initial={false} animate={{ scaleY: blink ? CLOSED : 1 }} transition={t.blink} style={pivot(cx, cy)}>
          <motion.path initial={false} animate={{ d: eyePath(cx, cy, o.w, o.up, o.down) }} transition={t.face} fill={ink} stroke={ink} strokeWidth={3} strokeLinejoin="round" />
        </motion.g>
      </motion.g>
    </g>
  );
}

export function Dot({ body = PALETTE.body, ink = PALETTE.ink, lean = 0, squirm, shape = SQUIRM, timing, ...rest }: Face & Paint & SvgRest & { lean?: number; squirm?: number; shape?: SquirmShape; timing?: Timing }) {
  const { mood, lid, cheek, closed, pupil, brow, worry, blush, mouth, look, turn, blink, style, ...svg } = rest;
  const e = resolve({ mood, lid, cheek, closed, pupil, brow, worry, blush, mouth });
  const t = { ...DEFAULT_TIMING, ...timing };
  const uid = useId().replace(/[^\w-]/g, '');
  const parts = { e, blink: Boolean(blink), ink, body, t };
  // 圆点没有眼白，整张脸跟着 look 挪：眼 6、嘴 3.6、腮红 3
  return (
    <svg viewBox="-60 -60 120 120" style={gazeVars(look, turn, style)} {...svg}>
      {/* 以底为轴歪 lean 度；扭 = 在 lean 上左右晃 shape.dot 度（默认 12°） */}
      <motion.g initial={false} animate={{ rotate: squirmKeys(squirm, shape, (k) => lean + shape.dot * k) }} transition={squirm ? shape.transition : t.body} style={pivot(0, DOT_R)}>
        <circle data-part="body" r={DOT_R} fill={body} stroke={ink} strokeWidth={STROKE} />
        <g style={follow('turn', 12, 10, 300)}>
          <g style={follow('look', 3, 3, 100)}>
            <motion.g data-part="blush" initial={false} animate={{ opacity: e.blush }} transition={t.face}>
              <ellipse cx={-31} cy={9} rx={8} ry={4.5} fill={PALETTE.pink} />
              <ellipse cx={33} cy={7} rx={8} ry={4.5} fill={PALETTE.pink} />
            </motion.g>
          </g>
          {DOT_EYES.map((eye, i) => (
            <DotEye key={i} {...eye} {...parts} />
          ))}
          <g style={follow('look', 3.6, 3.6, 100)}>
            <MouthPart id={`${uid}-mouth`} {...DOT_MOUTH} kind={e.mouth} ink={ink} t={t.face} />
          </g>
        </g>
      </motion.g>
    </svg>
  );
}
