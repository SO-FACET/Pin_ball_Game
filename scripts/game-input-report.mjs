import {createInterface} from 'node:readline';
import {cleanTouchGrid, GRID_SIZE} from '../shared/touch-grid.js';

const gameId = process.argv[2];
if (!/^[0-9a-f-]{36}$/i.test(gameId || '')) {
  console.error('Pass the game ID and pipe Railway JSON logs to standard input.');
  process.exit(1);
}
const escape = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const duration = n => Number.isFinite(n) ? n + ' ms' : '—';
function map(orientation, counts) {
  if (!counts) return '';
  const tiles = counts.map((count, i) => {
    const level = Math.min(1, Math.log2(1 + count) / 6);
    const color = count ? `hsl(${52 - 50 * level} 85% ${78 - 42 * level}%)` : '#f2f1ed';
    return `<rect x="${i % GRID_SIZE}" y="${Math.floor(i / GRID_SIZE)}" width="1" height="1" fill="${color}" stroke="white" stroke-width=".04"><title>Column ${i % GRID_SIZE + 1}, row ${Math.floor(i / GRID_SIZE) + 1}: ${count === 255 ? '255+' : count} touches</title></rect>`;
  });
  return `<figure><figcaption>${orientation}</figcaption><svg class="${orientation}" role="img" aria-label="${orientation} touch counts" viewBox="0 0 ${GRID_SIZE} ${GRID_SIZE}" preserveAspectRatio="none">${tiles.join('')}</svg></figure>`;
}

let found = false;
for await (const line of createInterface({input: process.stdin})) {
  let row;
  try {
    row = JSON.parse(line);
    if (!row.event && typeof row.message === 'string') row = JSON.parse(row.message);
  } catch { continue }
  if (row?.event !== 'game-input-review' || row.gameId !== gameId || row.version !== 1) continue;
  const grid = cleanTouchGrid(row.touchGrid) || {};
  const table = ['left','right'].map(side => {
    const f = row.flippers[side];
    return `<tr><th>${side}</th><td>${escape(f.presses)}</td><td>${duration(f.intervals.medianMs)}</td><td>${duration(f.intervals.p90Ms)}</td><td>${duration(f.holds.medianMs)}</td></tr>`;
  }).join('');
  const maps = map('portrait', grid.portrait) + map('landscape', grid.landscape);
  console.log(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Game input review</title>
<style>body{font:16px/1.5 system-ui;margin:3vw auto;padding:1rem;max-width:55rem;color:#221e24}table{border-collapse:collapse}th,td{text-align:left;padding:.35em .8em;border-bottom:1px solid #ccc}section{display:flex;flex-wrap:wrap;gap:2em}figure{margin:0}figcaption,th:first-child{text-transform:capitalize}svg{width:100%;border:1px solid #777}.portrait{width:10rem;height:17rem}.landscape{width:17rem;height:10rem}code{overflow-wrap:anywhere}</style>
<h1>Game input review</h1><p>Game <code>${escape(gameId)}</code> · Score ${escape(row.score)}</p>
<p>Review flags: <strong>${row.flags.map(escape).join(', ') || 'None'}</strong></p>
<table><tr><th>Flipper</th><th>Presses</th><th>Median interval</th><th>90th percentile interval</th><th>Median hold</th></tr>${table}</table>
<h2>Post-hit timing</h2><p>${escape(row.postHit.fastResponses)} of ${escape(row.postHit.eligibleCues)} eligible scoring hits had a press within four ticks. ${escape(row.postHit.count)} had a press within 500 ms. Median observed delay: ${duration(row.postHit.medianMs)}.</p>
<h2>Touch heatmap</h2>${maps ? '<p>Top of the game screen is up. Darker cells indicate more touches. Hover over a cell for its count. Counts stop at 255 per cell.</p><section>' + maps + '</section>' : '<p>No touch grid was submitted for this game.</p>'}</html>`);
  found = true;
  break;
}
if (!found) { console.error('No input review for this game in the supplied logs.'); process.exitCode = 1 }
