// Alat gambar bersama untuk kamar dan kartu.
import { readFile } from 'node:fs/promises';

// GitHub memblokir font eksternal di dalam gambar, jadi Poppins ditanam sebagai base64.
const asset = (path) => new URL(`../assets/${path}`, import.meta.url);
const WIDTHS = JSON.parse(await readFile(asset('fonts/widths.json'), 'utf8')); // lebar huruf per 1000 em
export const fontFaces = (await Promise.all([500, 600].map(async (weight) =>
  `@font-face{font-family:Poppins;font-weight:${weight};src:url(data:font/woff2;base64,${await readFile(asset(`fonts/poppins-latin-${weight}-normal.woff2`), 'base64')}) format("woff2")}`))).join('\n');
export const SIZE = 6.4;

export const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra && ' ' + extra}/>`;

export const textWidth = (str, size = SIZE) => [...str].reduce((sum, c) => sum + (WIDTHS[c] ?? 0), 0) * size / 1000;
export const clean = (s) => s.normalize('NFC').replace(/./gsu, (c) => (WIDTHS[c] ? c : '')).replace(/\s+/g, ' ').trim();
const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// x, y = awal garis dasar teks
export const text = (str, x, y, fill, { size = SIZE, weight = 500, extra = '' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"${extra && ' ' + extra}>${escapeXml(str)}</text>`;

export function sprite(rows, palette, x, y) {
  const paths = {};
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      let n = 1;
      while (row[i + n] === row[i]) n++;
      if (palette[row[i]]) paths[row[i]] = (paths[row[i]] ?? '') + `M${x + i} ${y + j}h${n}v1h-${n}z`;
      i += n;
    }
  });
  return Object.entries(paths).map(([k, d]) => `<path fill="${palette[k]}" d="${d}"/>`).join('');
}

// Potong teks supaya muat dalam `width` piksel.
export function fit(str, width, force = false) {
  if (!force && textWidth(str) <= width) return str;
  while (str && textWidth(str + '..') > width) str = str.slice(0, -1);
  return str.trimEnd() + '..';
}

export function wrap(str, width, maxLines) {
  const lines = [];
  for (const word of str.split(' ')) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && textWidth(joined) <= width) lines[lines.length - 1] = joined;
    else lines.push(fit(word, width));
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = fit(lines[maxLines - 1], width, true);
  }
  return lines;
}
