// Kartu di bawah kamar: About + statistik, Projects, dan Activity.
import { SIZE, clean, fontFaces, text, textWidth, wrap } from './draw.mjs';

const C = { card: '#131a24', line: '#253041', title: '#f2f5fa', body: '#b4bfce', dim: '#8592a5', green: '#7ee787' };
const GREENS = ['#1d2735', '#0e4429', '#006d32', '#26a641', '#39d353'];

const svg = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">
<style>
${fontFaces}
text{font-family:Poppins,sans-serif}
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${C.card}" stroke="${C.line}"/>
${body}
</svg>
`;
const heading = (str, x, y) => text(`> ${str}`, x, y, C.green, { size: 17, weight: 600 });
const lines = (str, x, y, { size, width, max, gap }) =>
  wrap(clean(str), width * SIZE / size, max).map((l, i) => text(l, x, y + i * gap, C.body, { size })).join('');
const number = (n) => n.toLocaleString('id-ID');

export function aboutCard({ user, avatar, about, status, stats }) {
  let s = heading('About', 28, 42);
  s += text(user.name, 28, 82, C.title, { size: 28, weight: 600 });
  s += lines(about, 28, 112, { size: 16, width: 620, max: 2, gap: 24 });
  if (status) s += text(status, 28, 166, C.green, { size: 14, weight: 600 });
  const metaX = status ? 28 + Math.ceil(textWidth(status, 14)) + 16 : 28;
  s += text(`${user.followers} followers · ${user.public_repos} repo · di GitHub sejak ${user.created_at.slice(0, 4)}`, metaX, 166, C.dim, { size: 14 });
  s += `<rect x="724" y="38" width="108" height="108" fill="#ffffff"/><image x="728" y="42" width="100" height="100" href="${avatar}"/>`;
  s += `<path stroke="${C.line}" d="M0 190.5h860"/>`;
  stats.forEach(([value, label], i) => {
    s += text(number(value), 28 + i * 210, 234, C.title, { size: 32, weight: 600 }) + text(label, 28 + i * 210, 258, C.dim, { size: 14 });
  });
  return svg(860, 278, `Tentang ${user.name}`, s);
}

// Ikon piksel simetris yang dibentuk dari nama proyek.
function icon(name, color, x, y, px) {
  let hash = 2166136261, d = '';
  const next = () => { hash ^= hash << 13; hash ^= hash >>> 17; hash ^= hash << 5; return hash >>> 0; };
  for (const c of name) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    if (next() % 100 < 58) for (const k of [i, 7 - i]) d += `M${x + (k + 1) * px} ${y + (j + 1) * px}h${px}v${px}h-${px}z`;
  }
  return `<rect x="${x}" y="${y}" width="${px * 10}" height="${px * 10}" fill="${color}" opacity=".28"/><path fill="${color}" shape-rendering="crispEdges" d="${d}"/>`;
}

export function projectCard({ title, desc, color, lang, langColor, stars }) {
  let s = icon(title, color, 20, 24, 9);
  s += text(title, 128, 42, C.title, { size: 19, weight: 600 });
  s += lines(desc, 128, 68, { size: 14.5, width: 278, max: 4, gap: 21 });
  s += `<rect x="20" y="140" width="12" height="12" fill="${langColor}"/>` + text(lang, 39, 151, C.body, { size: 14 });
  if (stars) s += text(`${stars} stars`, 404 - textWidth(`${stars} stars`, 14), 151, C.green, { size: 14 });
  return svg(424, 170, title, s);
}

export function activityCard({ days, current, best, total }) {
  let s = heading('Activity', 28, 42);
  const offset = new Date(days[0].date).getUTCDay();
  days.forEach(({ level }, i) => {
    const at = i + offset;
    s += `<rect x="${28 + Math.floor(at / 7) * 12}" y="${66 + (at % 7) * 12}" width="10" height="10" fill="${GREENS[level]}"/>`;
  });
  [['Streak sekarang', `${current} hari`], ['Streak terbaik', `${best} hari`], ['Setahun terakhir', `${number(total)} kontribusi`]].forEach(([label, value], i) => {
    s += text(label, 692, 42 + i * 46, C.dim, { size: 13 }) + text(value, 692, 62 + i * 46, C.title, { size: 17, weight: 600 });
  });
  return svg(860, 176, 'Grafik kontribusi GitHub setahun terakhir', s);
}
