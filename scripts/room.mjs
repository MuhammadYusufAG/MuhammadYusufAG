// Menggambar kamar pixel art dan kartu profil (assets/*.svg) dari data GitHub dan cuaca.
// Jalankan: node scripts/room.mjs
// Pratinjau tanpa internet: node scripts/room.mjs --demo <kode cuaca WMO> <1 siang | 0 malam> <file keluaran>
import { writeFile } from 'node:fs/promises';
import { aboutCard, activityCard, projectCard } from './cards.mjs';
import { clean, fit, fontFaces, rect, sprite, text, textWidth, wrap } from './draw.mjs';

const USER = 'MuhammadYusufAG';
const CITY = { name: 'Bekasi', lat: -6.245, lon: 106.996, tz: 'Asia/Jakarta', adm4: '32.75.04.1002' }; // adm4: Kelurahan Margajaya, Bekasi Selatan
const MAX_COMMITS = 8;
const SIGN = 'Muhammad Yusuf'; // papan nama di dinding
const ABOUT = 'Mahasiswa Sistem Informasi di Universitas Ipwija. Membuat aplikasi web dengan React, Express, dan Supabase, juga Java dengan Spring Boot.';
const STATUS = 'Mencari magang junior developer'; // kosongkan ('') kalau sudah tidak mencari
const PROJECTS = [
  { repo: 'e-commerce-erp', title: 'E-commerce + ERP', color: '#f0c14b', desc: 'Toko online fashion yang terhubung ke sistem stok, pengiriman, dan keuangan.' },
  { repo: 'pixelforce', title: 'PixelForge', color: '#4f9fe8', desc: 'Konversi banyak gambar ke WebP, GIF, atau SVG langsung di browser, tanpa mengunggah file.' },
];
const WIDTH = 304; // lebar kamar
const TOP = -22; // batas atas dinding
const SHELF_MIN = 6, SHELF_MAX = 9; // buku di rak dinding; baru ditambah kalau lemari penuh
const CASE_MAX = 15; // buku di lemari, 5 per tingkat
const PILE_MAX = 8; // sisanya ditumpuk di bawah meja

// Satu baris = satu buku: [nama, warna buku, warna teks, ekstensi file, nama paket].
// Buku muncul kalau repo publik punya file berekstensi itu atau memakai paketnya.
// Mau menambah teknologi lain? Tambahkan satu baris di sini.
const TECH = [
  ['JavaScript', '#f0db4f', '#3a3413', /\.(js|jsx|mjs|cjs)$/],
  ['TypeScript', '#3178c6', '#ffffff', /\.tsx?$/],
  ['HTML', '#e5532d', '#ffffff', /\.html$/],
  ['CSS', '#8a5cc9', '#ffffff', /\.css$/],
  ['Java', '#b5722c', '#ffffff', /\.java$/],
  ['Python', '#3f7cac', '#ffe27a', /\.(py|ipynb)$/],
  ['PHP', '#7a7fc0', '#ffffff', /\.php$/],
  ['C#', '#3f9142', '#ffffff', /\.cs$/],
  ['C++', '#e2557f', '#ffffff', /\.(cpp|cc|hpp)$/],
  ['Go', '#35a7c4', '#ffffff', /\.go$/],
  ['Kotlin', '#9b5de0', '#ffffff', /\.kt$/],
  ['Dart', '#1d7fb8', '#ffffff', /\.dart$/],
  ['Docker', '#2b7fd4', '#ffffff', /(^|\/)Dockerfile$/],
  ['React', '#20303c', '#61dafb', null, /^react$/],
  ['Next.js', '#16181d', '#ffffff', null, /^next$/],
  ['Vue', '#35495e', '#5fd49a', null, /^vue$/],
  ['Tailwind', '#0e8ba8', '#ffffff', null, /^tailwindcss$/],
  ['Vite', '#6b4fd8', '#ffd84f', null, /^vite$/],
  ['Node.js', '#2f6b35', '#ffffff', null, /^(express|nodemon|fastify|@hapi\/hapi|@nestjs\/core)$/],
  ['Express', '#e6e6e0', '#2b2b2b', null, /^express$/],
  ['Supabase', '#1f3a30', '#4fe0a0', null, /^@supabase\//],
  ['Firebase', '#f5a623', '#3a2a10', null, /^firebase(-admin)?$/],
  ['three.js', '#f4f4f4', '#1b1d2a', null, /^three$/],
  ['Spring', '#6db33f', '#ffffff', null, /^spring-boot/],
  ['Laravel', '#e8392c', '#ffffff', null, /^laravel\/framework$/],
  ['Django', '#14503b', '#ffffff', null, /^django$/i],
  ['Flask', '#3d4a55', '#ffffff', null, /^flask$/i],
  ['MySQL', '#155e80', '#ffffff', null, /^(mysql2?|mysql-connector.*|pymysql)$/i],
  ['PostgreSQL', '#33628f', '#ffffff', null, /^(pg|postgresql|psycopg2.*)$/],
  ['MongoDB', '#1f7a45', '#ffffff', null, /^(mongodb|mongoose|pymongo)$/],
];
const MANIFEST = /(^|\/)(package\.json|composer\.json|pom\.xml|build\.gradle(\.kts)?|requirements\.txt)$/;
const VENDORED = /(^|\/)(node_modules|vendor|dist|build|target|\.next|venv|\.venv)\//;

// ---------- data ----------
async function getJson(url, headers = {}) {
  let error;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
      error = new Error(`${res.status} ${url}`);
      if (res.status === 409) return []; // repo kosong
    } catch (e) { error = e; }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw error;
}

const github = (path) => getJson(`https://api.github.com${path}`, {
  'User-Agent': 'readme-room',
  Accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
});

// Keterangan cuaca BMKG -> kode WMO yang dipakai untuk menggambar jendela.
function bmkgCode(desc) {
  if (/petir/i.test(desc)) return 95;
  if (/hujan ringan|gerimis/i.test(desc)) return 51;
  if (/hujan/i.test(desc)) return 63;
  if (/kabut|kabur|asap/i.test(desc)) return 45;
  if (/cerah berawan/i.test(desc)) return 2;
  if (/berawan|mendung/i.test(desc)) return 3;
  if (/cerah/i.test(desc)) return 0;
  throw new Error(`Cuaca BMKG tidak dikenal: ${desc}`);
}

// Prakiraan BMKG per 3 jam: ambil slot yang sedang berjalan.
export function pickBmkg(json, now = Date.now()) {
  const SLOT = 3 * 3600e3;
  const slots = json.data[0].cuaca.flat()
    .map((c) => ({ ...c, at: Date.parse(c.local_datetime.replace(' ', 'T') + '+07:00') }))
    .filter((c) => Math.abs(c.at - now) < SLOT)
    .sort((a, b) => a.at - b.at);
  const slot = slots.findLast((c) => c.at <= now) ?? slots[0];
  if (!slot) throw new Error('Prakiraan BMKG untuk jam ini tidak ada');
  const hour = new Date(now + 7 * 3600e3).getUTCHours();
  return { source: 'BMKG', code: bmkgCode(slot.weather_desc), label: slot.weather_desc.toLowerCase(), temp: Math.round(slot.t), day: hour >= 6 && hour < 18 };
}

async function loadWeather() {
  try {
    return pickBmkg(await getJson(`https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${CITY.adm4}`));
  } catch (e) {
    console.warn(`BMKG gagal (${e.message}), pakai Open-Meteo`);
    const { current } = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${CITY.lat}&longitude=${CITY.lon}&current=temperature_2m,weather_code,is_day&timezone=${CITY.tz}`);
    return { source: 'Open-Meteo', code: current.weather_code, temp: Math.round(current.temperature_2m), day: current.is_day === 1 };
  }
}

function packages(path, body) {
  if (path.endsWith('.json')) {
    try {
      const m = JSON.parse(body.replace(/^\uFEFF/, ''));
      return Object.keys({ ...m.dependencies, ...m.devDependencies, ...m.require, ...m['require-dev'] });
    } catch { return []; }
  }
  if (path.endsWith('.xml')) return [...body.matchAll(/<artifactId>\s*([^<\s]+)/g)].map((m) => m[1]);
  if (path.endsWith('.txt')) return body.split('\n').map((l) => l.trim().match(/^[\w.-]+/)?.[0]).filter(Boolean);
  return [...body.matchAll(/['"][\w.-]+:([\w.-]+)/g)].map((m) => m[1]); // gradle
}

// Teknologi dalam satu repo, dari ekstensi file dan daftar paketnya.
async function repoTech(repo) {
  const tree = (await github(`/repos/${USER}/${repo.name}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`)).tree ?? [];
  const files = tree.map((f) => f.path).filter((f) => !VENDORED.test(f));
  const deps = (await Promise.all(files.filter((f) => MANIFEST.test(f)).slice(0, 8).map(async (f) => {
    const url = [USER, repo.name, repo.default_branch, ...f.split('/')].map(encodeURIComponent).join('/');
    const res = await fetch(`https://raw.githubusercontent.com/${url}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${res.status} ${repo.name}/${f}`);
    return packages(f, await res.text());
  }))).flat();
  return TECH.filter(([, , , ext, dep]) => (ext && files.some((f) => ext.test(f))) || (dep && deps.some((d) => dep.test(d)))).map(([name]) => name);
}

// Urutan buku: yang dipakai di repo setahun terakhir didahulukan.
async function loadBooks(repos) {
  const score = {};
  const yearAgo = Date.now() - 365 * 86400e3;
  await Promise.all(repos.map(async (r) => {
    for (const name of await repoTech(r)) score[name] = (score[name] ?? 0) + (Date.parse(r.pushed_at) > yearAgo ? 10 : 1);
  }));
  return TECH.map(([name]) => name).filter((n) => score[n]).sort((a, b) => score[b] - score[a]);
}

async function loadData() {
  const weather = await loadWeather();
  const repos = (await github(`/users/${USER}/repos?per_page=100&sort=pushed`))
    .filter((r) => !r.fork && !r.private && r.name !== USER);

  const books = await loadBooks(repos);
  const commits = (await Promise.all(repos.slice(0, 5).map(async (r) =>
    (await github(`/repos/${USER}/${r.name}/commits?author=${USER}&per_page=20`)).map((c) => ({
      repo: r.name, date: c.commit.author.date, message: c.commit.message.split('\n')[0],
    }))))).flat()
    .filter((c) => !c.message.startsWith('Merge '))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_COMMITS);

  return { ...weather, books, commits, cards: await loadCards(repos) };
}

// Kalender kontribusi publik: satu tahun terakhir, urut tanggal.
export function parseCalendar(html) {
  const counts = Object.fromEntries([...html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>\s*([\d,]+|No) contribution/g)]
    .map((m) => [m[1], m[2] === 'No' ? 0 : Number(m[2].replace(/,/g, ''))]));
  const days = [...html.matchAll(/<td[^>]*\bdata-date="([^"]+)"[^>]*>/g)].map(([tag, date]) => ({
    date, level: Number(tag.match(/data-level="(\d)"/)[1]), count: counts[tag.match(/\bid="([^"]+)"/)[1]] ?? 0,
  })).sort((a, b) => a.date.localeCompare(b.date));
  if (days.length < 300) throw new Error('Kalender kontribusi tidak terbaca');
  let run = 0, best = 0;
  for (const d of days) { run = d.count ? run + 1 : 0; best = Math.max(best, run); }
  // Hari ini belum selesai, jadi streak dihitung sampai kemarin kalau hari ini masih kosong.
  const until = days.at(-1).count ? days : days.slice(0, -1);
  const gap = until.findLastIndex((d) => !d.count);
  return { days, best, current: until.length - 1 - gap, total: days.reduce((sum, d) => sum + d.count, 0) };
}

async function getRaw(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'readme-room' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

async function loadCards(repos) {
  const [user, commits, pulls, html, avatar] = await Promise.all([
    github(`/users/${USER}`),
    github(`/search/commits?q=author:${USER}&per_page=1`),
    github(`/search/issues?q=author:${USER}+type:pr&per_page=1`),
    getRaw(`https://github.com/users/${USER}/contributions`).then((r) => r.text()),
    getRaw(`https://github.com/${USER}.png?size=200`),
  ]);
  const activity = parseCalendar(html);
  return {
    about: aboutCard({
      user, about: ABOUT, status: STATUS,
      avatar: `data:${avatar.headers.get('content-type')};base64,${Buffer.from(await avatar.arrayBuffer()).toString('base64')}`,
      stats: [[commits.total_count, 'Commit'], [pulls.total_count, 'Pull request'], [user.public_repos, 'Repo publik'], [activity.best, 'Hari streak terbaik']],
    }),
    ...Object.fromEntries(PROJECTS.map((p, i) => {
      const repo = repos.find((r) => r.name === p.repo);
      if (!repo) throw new Error(`Repo ${p.repo} tidak ditemukan`);
      const lang = repo.language ?? 'Kode';
      return [`project-${i + 1}`, projectCard({ ...p, lang, langColor: TECH.find((t) => t[0] === lang)?.[1] ?? '#8a93a6', stars: repo.stargazers_count })];
    })),
    activity: activityCard(activity),
  };
}

const demoData = (code, day) => ({
  code, day, temp: 26,
  books: TECH.slice().map(([name]) => name),
  commits: [
    { repo: 'e-commerce-erp', message: 'Perbaiki unggah bukti bayar' },
    { repo: 'pixelforce', message: 'Serve background-removal model from the site <&>' },
    { repo: 'e-commerce-erp', message: 'Tambah pemeriksaan bukti bayar dengan OCR' },
  ],
});

// ---------- cuaca ----------
function weatherKind(code) {
  if (code >= 95) return ['storm', 'badai petir'];
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return ['snow', 'salju'];
  if (code >= 51 && code <= 57) return ['drizzle', 'gerimis'];
  if (code >= 61) return ['rain', 'hujan'];
  if (code >= 45) return ['fog', 'kabut'];
  if (code === 3) return ['overcast', 'mendung'];
  if (code === 2) return ['cloudy', 'berawan'];
  return ['clear', 'cerah'];
}

function cloud(x, y, c, cls) {
  return `<g class="${cls}">${rect(x + 4, y, 9, 3, c)}${rect(x + 1, y + 2, 17, 3, c)}${rect(x, y + 4, 21, 3, c)}</g>`;
}

const WIN = { x: 16, y: 14, w: 74, h: 50 };

function windowView({ code, day }) {
  const [kind] = weatherKind(code);
  const { x, y, w, h } = WIN;
  const wet = ['drizzle', 'rain', 'storm'].includes(kind);
  const grey = wet || ['overcast', 'fog', 'snow'].includes(kind);
  const sky = day
    ? grey ? ['#7f95a8', '#93a7b6', '#a8b8c2', '#bac6cb'] : ['#58a9e0', '#74bce9', '#96d0ef', '#bce3f2']
    : grey ? ['#171c30', '#1d2439', '#262e44', '#30394e'] : ['#10143a', '#171d4c', '#21295e', '#2f3670'];
  let s = sky.map((c, i) => rect(x, y + i * 13, w, 13, c)).join('');

  if (!grey) {
    if (day) s += rect(x + 54, y + 6, 10, 10, '#ffe27a') + rect(x + 53, y + 8, 12, 6, '#ffe27a') + rect(x + 56, y + 5, 6, 12, '#ffe27a') + rect(x + 56, y + 8, 5, 5, '#fff3b8');
    else {
      s += rect(x + 55, y + 6, 8, 10, '#f5efcf') + rect(x + 54, y + 8, 10, 6, '#f5efcf') + rect(x + 57, y + 9, 2, 2, '#d8cfa6') + rect(x + 60, y + 12, 2, 1, '#d8cfa6');
      [[6, 5], [17, 11], [27, 4], [38, 9], [46, 3], [10, 19], [33, 18], [68, 20], [48, 21]].forEach(([a, b], i) => {
        s += rect(x + a, y + b, 1, 1, '#ffffff', `class="star" style="animation-delay:-${i * 0.7}s"`);
      });
    }
  }
  const cc = day ? (grey ? '#dbe2e6' : '#ffffff') : (grey ? '#454e66' : '#4a5488');
  if (kind !== 'clear') s += cloud(x + 6, y + 6, cc, 'cloud a') + cloud(x + 40, y + 13, cc, 'cloud b');
  if (grey) s += cloud(x + 24, y + 2, day ? '#c3ced6' : '#39415a', 'cloud b') + cloud(x + 52, y + 3, cc, 'cloud a');

  // gedung-gedung kota: [x, lebar, tinggi]
  const far = day ? (grey ? '#7f929a' : '#6f9fb0') : '#1f2a46';
  const near = day ? (grey ? '#567564' : '#4c8a5c') : '#17263a';
  const farLit = day ? (grey ? '#9fb0b7' : '#a5cbd6') : '#e8b95c';
  const towers = [[1, 8, 19], [10, 7, 27], [18, 10, 16], [29, 6, 31], [39, 9, 22], [49, 7, 29], [57, 9, 18], [67, 7, 25]];
  towers.forEach(([tx, tw, th], k) => {
    const top = y + h - th;
    s += rect(x + tx, top, tw, th, far);
    if (k % 3 === 0) s += rect(x + tx + Math.floor(tw / 2), top - 3, 1, 3, far);
    for (let wy = 2; wy < th - 9; wy += 3) for (let wx = 1; wx < tw - 1; wx += 2) {
      if (day || (k * 5 + wy * 3 + wx * 7) % 4 === 0) s += rect(x + tx + wx, top + wy, 1, 1, farLit);
    }
  });
  let dNear = '';
  for (let i = 0; i < w; i++) {
    const t = Math.round(8 + 2.5 * Math.sin(i / 7) + (i % 5 === 0 ? 1 : 0));
    dNear += `M${x + i} ${y + h - t}h1v${t}h-1z`;
  }
  s += `<path fill="${near}" d="${dNear}"/>`;
  for (const [a, b] of [[9, 7], [30, 5], [44, 6], [61, 7]]) {
    s += rect(x + a, y + h - b, 7, b, day ? '#d9d0bd' : '#2a3048') + rect(x + a - 1, y + h - b - 2, 9, 2, day ? '#b4553d' : '#3b2f45') + rect(x + a + 2, y + h - b + 2, 2, 2, day ? '#6d8794' : '#ffcf6b');
  }

  if (kind === 'fog') s += [14, 24, 34, 42].map((o, i) => rect(x - 10, y + o, w + 20, 5, day ? '#e6ecee' : '#6a738a', `opacity=".45" class="cloud ${i % 2 ? 'a' : 'b'}"`)).join('');
  if (wet || kind === 'snow') {
    const n = { drizzle: 20, rain: 44, storm: 54, snow: 30 }[kind];
    const snow = kind === 'snow';
    let d = '';
    for (let i = 0; i < n; i++) {
      const dx = (i * 29 + (i % 4) * 7) % w, dy = (i * 17) % h, len = snow ? 1 : kind === 'drizzle' ? 2 : 4;
      for (const o of [0, -h]) d += `M${x + dx} ${y + dy + o}h1v${len}h-1z`;
    }
    s += `<path class="fall" style="animation-duration:${{ drizzle: 1.3, rain: 0.7, storm: 0.5, snow: 6 }[kind]}s" fill="${snow ? '#ffffff' : day ? '#e4f1fa' : '#8fb2d9'}" opacity=".85" d="${d}"/>`;
  }
  if (kind === 'storm') s += `<g class="flash">${rect(x, y, w, h, '#ffffff', 'opacity=".35"')}<path fill="#fff3a0" d="M${x + 30} ${y + 8}h4v6h3v2h-2v3h-2v3h-2v3h-1v-7h-3v-4h3z"/></g>`;
  return s;
}

// ---------- kamar ----------
const CAT = [
  '......................oo....oo..',
  '......................opo..opo..',
  '.........oooooooo.....ooooooooo.',
  '......ooooooooooooooo.oooodoooo.',
  '....oooddooooddooooooooooodooooo',
  '...ooooddooooddoooooooooooooooow',
  '..oooooddooooddooooooookkoookkow',
  '..oooooooooooooooooooooooowpwwww',
  '.oooooooooooooooooooooooowwwwww.',
  '.ooooooooooooooooooooooowwwwww..',
  '.oodooooooooooooooooooddooooo...',
  '..oodooddooddooddooddooddowww...',
  '...oooooooooooooooooooooooww....',
];

function commitFeed(commits, inner) {
  const width = inner.w - 6;
  const items = commits.length ? commits : [{ repo: USER, message: 'Belum ada commit' }];
  const one = [[0, '#d5dcef', '$ git log --oneline', 500]];
  let y = 11;
  for (const c of items) {
    one.push([y, '#7ee787', fit('> ' + clean(c.repo), width), 600]);
    y += 8.5;
    for (const line of wrap(clean(c.message), width, 2)) { one.push([y, '#d5dcef', line]); y += 8.5; }
    y += 4.5;
  }
  const copies = Math.ceil(inner.h / y) + 1;
  let out = '';
  for (let k = 0; k < copies; k++) out += one.map(([ly, color, str, weight]) => text(str, inner.x + 3, inner.y + 8 + ly + k * y, color, { weight })).join('');
  return { svg: `<g class="feed">${out}</g>`, height: y };
}

export function render(data) {
  const { day, books, commits, temp, code } = data;
  const label = data.label ?? weatherKind(code)[1];
  const wall = day ? '#5b5f8c' : '#33345a', wallDark = day ? '#525682' : '#2d2e50';
  const floor = day ? '#a06a45' : '#694636', floorLine = day ? '#8a5838' : '#58392d';
  const wood = '#8b5a3a', woodLight = '#a9714a', woodDark = '#68412b';
  let s = '';

  // dinding dan lantai
  s += rect(0, TOP, WIDTH, 106 - TOP, wall);
  for (let i = 0; i < WIDTH; i += 20) s += rect(i, TOP, 10, 106 - TOP, wallDark);
  s += rect(0, 102, WIDTH, 4, day ? '#e9dfd0' : '#8d8799') + rect(0, 106, WIDTH, 34, floor);
  for (const [j, ly] of [113, 121, 130].entries()) {
    s += rect(0, ly, WIDTH, 1, floorLine);
    for (let i = j * 17 + 12; i < WIDTH; i += 46) s += rect(i, ly - 7, 1, 7, floorLine);
  }

  // jendela
  const { x, y, w, h } = WIN;
  s += rect(x - 4, y - 4, w + 8, h + 8, '#e9dfd0') + rect(x - 1, y - 1, w + 2, h + 2, '#b9aa95');
  s += `<g clip-path="url(#win)">${windowView(data)}</g>`;
  s += rect(x + w / 2 - 1, y, 2, h, '#e9dfd0') + rect(x, y + 24, w, 2, '#e9dfd0');
  s += rect(x - 7, y + h + 3, w + 14, 4, '#f6eee1') + rect(x - 7, y + h + 7, w + 14, 1, '#b9aa95');
  // tirai
  for (const cx of [x - 9, x + w - 3]) {
    s += rect(cx, y - 6, 12, h + 6, '#c8553d') + rect(cx + 3, y - 6, 1, h + 6, '#a8432f') + rect(cx + 8, y - 6, 1, h + 6, '#a8432f');
  }
  s += rect(x - 13, y - 8, w + 26, 2, woodDark);
  // papan cuaca
  const plate = `${CITY.name} ${temp}°C ${label}`;
  const pw = Math.ceil(textWidth(plate)) + 8, px = Math.round(x + w / 2 - pw / 2);
  s += rect(px, 76, pw, 11, woodDark) + rect(px + 1, 77, pw - 2, 9, '#2b2236') + text(plate, x + w / 2, 83.8, '#ffd98a', { weight: 600, extra: 'text-anchor="middle"' });

  // papan nama
  const sw = Math.ceil(textWidth(SIGN, 9)) + 14, sx = Math.round(171 - sw / 2);
  s += rect(sx + 1, -16, sw, 15, '#000000', 'opacity=".25"') + rect(sx, -17, sw, 15, '#f4ead6') + rect(sx, -3, sw, 1, '#cdbfa5');
  s += rect(sx + 2, -15, 1, 1, '#8b7a5e') + rect(sx + sw - 3, -15, 1, 1, '#8b7a5e');
  s += text(SIGN, 171, -6.2, '#3a2a22', { size: 9, weight: 600, extra: 'text-anchor="middle"' });
  // jam dinding: waktu Bekasi (WIB) saat gambar dibuat
  const wib = new Date(Date.now() + 7 * 3600e3), minutes = wib.getUTCHours() * 60 + wib.getUTCMinutes();
  const hand = (deg, len, color) => `<path shape-rendering="auto" stroke="${color}" stroke-linecap="round" d="M53 -8v-${len}" transform="rotate(${deg} 53 -8)"/>`;
  s += rect(48, -17, 10, 18, woodDark) + rect(44, -13, 18, 10, woodDark) + rect(46, -15, 14, 14, woodDark) + rect(48, -15, 10, 14, '#f4ead6') + rect(46, -13, 14, 10, '#f4ead6');
  s += hand(minutes / 2, 3.2, '#3a2a22') + hand((minutes % 60) * 6, 5, '#3a2a22') + rect(52.5, -8.5, 1, 1, '#c8553d');

  // rak buku
  s += rect(122, 39, 106, 4, woodLight) + rect(122, 43, 106, 1, woodDark) + rect(130, 44, 3, 5, woodDark) + rect(217, 44, 3, 5, woodDark);
  const onShelf = Math.min(SHELF_MAX, Math.max(SHELF_MIN, books.length - CASE_MAX));
  const shelf = books.slice(0, onShelf);
  const cased = books.slice(onShelf, onShelf + CASE_MAX);
  const pile = books.slice(onShelf + CASE_MAX, onShelf + CASE_MAX + PILE_MAX);
  const standingBook = (name, bx, base, i) => {
    const [, bg, fg] = TECH.find((t) => t[0] === name);
    const bw = 9, bh = Math.max(Math.ceil(textWidth(name, 5.2)) + 6, 20 + (i * 5) % 4), top = base - bh;
    return rect(bx, top, bw, bh, bg) + rect(bx + bw - 1, top, 1, bh, '#000000', 'opacity=".22"') + rect(bx, top + 1, bw, 1, '#ffffff', 'opacity=".45"')
      + text(name, 0, 0, fg, { size: 5.2, weight: 600, extra: `transform="translate(${bx + 2.4} ${top + 4}) rotate(90)"` });
  };
  shelf.forEach((name, i) => { s += standingBook(name, 125 + i * 9.5, 39, i); });

  // lemari buku: tiap tingkat diisi merata
  const cx = 241, cy = 16, cw = 56, level = 36;
  s += rect(cx + 2, 130, 5, 3, woodDark) + rect(cx + cw - 7, 130, 5, 3, woodDark);
  s += rect(cx, cy, cw, 114, wood) + rect(cx - 1, cy - 2, cw + 2, 3, woodLight) + rect(cx, cy + 1, cw, 1, woodDark);
  const perLevel = [0, 1, 2].map((l) => Math.floor((cased.length + 2 - l) / 3));
  let n = 0;
  perLevel.forEach((count, l) => {
    const top = cy + 2 + l * (level + 1), base = top + level;
    s += rect(cx + 3, top, cw - 6, level, '#4a2e22') + rect(cx + 3, top, cw - 6, 2, '#38221a') + rect(cx, base, cw, 2, woodLight);
    for (let i = 0; i < count; i++) s += standingBook(cased[n++], cx + 4 + i * 9.7, base, n);
  });
  // tanaman di rak
  s += rect(211, 31, 10, 8, '#d9805a') + rect(210, 30, 12, 2, '#eb9870');
  s += sprite(['...g...g..', '.g.gg.gg.g', '.gg.gGg.gg', '..ggGGgg..', 'gg.gGGg.gg', '.gggGGggg.', '...gGGg...'], { g: '#5fae63', G: '#3f8748' }, 211, 23);

  // meja
  s += rect(108, 99, 126, 4, woodLight) + rect(108, 103, 126, 2, woodDark) + rect(112, 105, 5, 25, wood) + rect(225, 105, 5, 25, wood) + rect(196, 105, 29, 16, wood) + rect(198, 107, 25, 5, woodLight) + rect(198, 114, 25, 5, woodLight) + rect(209, 109, 3, 1, woodDark) + rect(209, 116, 3, 1, woodDark);
  // tumpukan buku di bawah meja, diisi dari bawah
  pile.forEach((name, i) => {
    const [, bg, fg] = TECH.find((t) => t[0] === name);
    const row = Math.floor(i / 2), bx = 120 + (i % 2) * 38 + [0, 2, 1, 2][row], by = 124 - row * 6;
    s += rect(bx, by, 35, 6, bg) + rect(bx, by + 5, 35, 1, '#000000', 'opacity=".22"') + rect(bx + 1, by, 1, 6, '#ffffff', 'opacity=".45"');
    s += text(name, bx + 4, by + 4.7, fg, { size: 5, weight: 600 });
  });
  // mug
  s += rect(114, 92, 7, 7, '#f2efe6') + rect(112, 93, 2, 1, '#f2efe6') + rect(111, 94, 1, 3, '#f2efe6') + rect(112, 97, 2, 1, '#f2efe6') + rect(115, 92, 5, 1, '#5b3a29');
  s += `<g class="steam">${rect(115, 88, 1, 2, '#ffffff')}${rect(116, 86, 1, 2, '#ffffff')}${rect(118, 87, 1, 2, '#ffffff')}</g>`;

  // karpet, bantal, kucing
  s += rect(12, 126, 88, 7, '#3f7f86') + rect(9, 128, 94, 3, '#3f7f86') + rect(16, 128, 80, 1, '#8fc7c2') + rect(16, 130, 80, 1, '#8fc7c2');
  s += rect(30, 118, 50, 9, '#d8a5b5') + rect(28, 120, 54, 5, '#d8a5b5') + rect(30, 125, 50, 2, '#b57f92');
  s += `<g class="cat">${sprite(CAT, { o: '#eb9a4c', d: '#c27230', w: '#fdf1de', k: '#4a2c1a', p: '#e8788a' }, 38, 108)}</g>`;
  [[72, 102, 0], [77, 97, 1], [82, 92, 2]].forEach(([zx, zy, i]) => {
    s += `<g class="z" style="animation-delay:${i * 0.8}s">${text('z', zx, zy + 5, '#ffffff', { size: 6 + i, weight: 600 })}</g>`;
  });

  // lampu meja
  s += rect(221, 97, 11, 2, '#2b2f3f') + rect(226, 82, 1, 15, '#2b2f3f') + rect(222, 77, 9, 2, '#f2c14e') + rect(221, 79, 11, 3, '#f2c14e') + rect(220, 82, 13, 2, '#d9a32b');
  // kursi, disingkirkan kalau ada tumpukan buku
  if (!pile.length) {
    s += rect(156, 108, 30, 15, '#3b4160') + rect(154, 110, 34, 11, '#3b4160') + rect(156, 110, 30, 2, '#4d5579') + rect(169, 121, 4, 3, '#23273a');
    s += rect(152, 123, 38, 4, '#2f3450') + rect(170, 127, 2, 5, '#23273a') + rect(160, 131, 22, 2, '#23273a') + rect(159, 133, 3, 2, '#14161f') + rect(180, 133, 3, 2, '#14161f');
  }

  // suasana malam: cahaya monitor
  if (!day) s += rect(0, TOP, WIDTH, 140 - TOP, '#0b0d2a', 'opacity=".16"') + `<ellipse cx="171" cy="72" rx="82" ry="56" fill="url(#glow)"/>`;

  if (!day) s += '<path fill="#ffd98a" opacity=".2" d="M220 84h13l7 15h-27z"/>' + rect(221, 84, 11, 1, '#fff3b8');
  // monitor
  const inner = { x: 124, y: 52, w: 94, h: 38 };
  s += rect(inner.x - 3, inner.y - 3, inner.w + 6, inner.h + 6, '#1b1d2a') + rect(inner.x, inner.y, inner.w, inner.h, '#0d1117');
  const feed = commitFeed(commits, inner);
  s += `<g clip-path="url(#screen)">${feed.svg}</g>`;
  s += rect(inner.x + inner.w - 3, inner.y + inner.h + 1, 2, 1, '#7ee787', 'class="led"');
  s += rect(166, 93, 10, 4, '#14161f') + rect(159, 97, 24, 2, '#14161f');

  const title = `Kamar pixel art: cuaca ${CITY.name} ${label} ${temp} derajat, commit terbaru di monitor, kucing tidur`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${TOP} ${WIDTH} ${140 - TOP}" width="${WIDTH * 4}" height="${(140 - TOP) * 4}" shape-rendering="crispEdges" role="img" aria-label="${title}">
<style>
${fontFaces}
text{font-family:Poppins,sans-serif}
.feed{animation:feed ${(feed.height * 0.2).toFixed(1)}s linear infinite}
.fall{animation:fall 1s linear infinite}
.cloud{animation:drift 24s steps(12) infinite alternate}.cloud.b{animation-direction:alternate-reverse}
.star{animation:blink 4s steps(2,jump-none) infinite}
.flash{opacity:0;animation:flash 7s infinite}
.cat{transform-origin:54px 121px;animation:breathe 3.6s steps(1) infinite}
.z{opacity:0;animation:z 3.2s steps(8) infinite}
.steam{animation:steam 2.4s steps(4) infinite}
.led{animation:blink 2s steps(2,jump-none) infinite}
@keyframes feed{to{transform:translateY(-${feed.height}px)}}
@keyframes fall{to{transform:translateY(${h}px)}}
@keyframes drift{from{transform:translateX(-6px)}to{transform:translateX(6px)}}
@keyframes blink{50%{opacity:.25}}
@keyframes flash{0%,90%,93%,96%{opacity:0}91%,92%,94%,95%{opacity:1}}
@keyframes breathe{50%{transform:scaleY(1.077)}}
@keyframes z{0%{opacity:0;transform:translateY(3px)}30%,60%{opacity:1}100%{opacity:0;transform:translateY(-4px)}}
@keyframes steam{from{opacity:.7;transform:translateY(1px)}to{opacity:0;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.z{opacity:1}}
</style>
<defs><clipPath id="win">${rect(x, y, w, h, '#000')}</clipPath><clipPath id="screen">${rect(inner.x, inner.y, inner.w, inner.h, '#000')}</clipPath><clipPath id="room"><rect y="${TOP}" width="${WIDTH}" height="${140 - TOP}" rx="4"/></clipPath><radialGradient id="glow"><stop offset="0" stop-color="#7fb0ff" stop-opacity=".2"/><stop offset="1" stop-color="#7fb0ff" stop-opacity="0"/></radialGradient></defs>
<g clip-path="url(#room)">${s}</g>
</svg>
`;
}

const [flag, code, day, out] = process.argv.slice(2);
if (flag === '--demo') {
  await writeFile(out, render(demoData(Number(code), day === '1')));
} else {
  const data = await loadData();
  const files = { room: render(data), ...data.cards };
  await Promise.all(Object.entries(files).map(([name, svg]) => writeFile(new URL(`../assets/${name}.svg`, import.meta.url), svg)));
  console.log(`${data.label ?? weatherKind(data.code)[1]}, ${data.temp}C (${data.source}), ${data.commits.length} commit, ${data.books.length} buku: ${data.books.join(', ')}`);
}
