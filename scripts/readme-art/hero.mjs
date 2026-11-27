import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILLS, THEMES, blend } from './tokens.mjs';

// The README hero: a faithful, simplified BKB window (layout from DESIGN.md sections 7 and 8)
// that plays once, in under five seconds, and rests on a complete frame. Every colour comes from
// the Graphite tokens; the text is sample data. One template renders the light and dark files.

const here = dirname(fileURLToPath(import.meta.url));
const W = 880;
const H = 540;
const SIDEBAR = 150;
const DEVICE_X = 630;
const ROW_H = 36;

// When each part of the story happens, in seconds. The window starts on one app with its Console
// and Network showing, takes in a little live traffic, then the project list opens and a second
// app, on another device, replaces everything the first showed.
const T = {
  liveLog: 0.5,
  liveRequest: 0.9,
  listOpens: 1.6,
  highlightMoves: 2.1,
  swap: 2.5,
  logsStart: 2.65,
  requestsStart: 2.95,
  step: 0.13,
};

/**
 * @typedef {object} Project
 * @property {string} name
 * @property {string} device
 * @property {Array<[string, string, string, string]>} logs  level, time, source, message
 * @property {Array<[string, string, string, string]>} requests  method, url, status, duration
 * @property {string} screenTitle
 * @property {Array<[string, string]>} cards
 */

/** Sample data only: the app names, requests and numbers are made up for the picture. @type {Project[]} */
const PROJECTS = [
  {
    name: 'orders-app',
    device: 'Pixel 9 Pro',
    logs: [
      ['INFO', '12:04:31.220', 'Metro', 'Bundle ready'],
      ['INFO', '12:04:31.904', 'App', 'Loaded orders (3)'],
      ['WARNING', '12:04:32.118', 'App', 'Image retry, attempt 1'],
      ['ERROR', '12:04:32.470', 'App', 'Order 18 not found'],
      ['INFO', '12:04:32.912', 'SDK', 'Refetching orders'],
    ],
    requests: [
      ['GET', '/orders?status=open', '200', '84 ms'],
      ['GET', '/orders/18', '404', '61 ms'],
      ['GET', '/images/orders/18.jpg', '200', '212 ms'],
      ['GET', '/orders?status=open', '200', '79 ms'],
    ],
    screenTitle: 'Orders',
    cards: [
      ['Order 17', 'Shipped'],
      ['Order 18', 'Not found'],
      ['Order 19', 'Packing'],
    ],
  },
  {
    name: 'driver-app',
    device: 'iPhone 16',
    logs: [
      ['INFO', '09:41:02.118', 'Metro', 'Bundle ready'],
      ['INFO', '09:41:02.730', 'App', 'Loaded 5 deliveries'],
      ['WARNING', '09:41:03.351', 'App', 'Location accuracy low'],
      ['ERROR', '09:41:03.812', 'App', 'Route request failed'],
      ['INFO', '09:41:04.120', 'SDK', 'Retrying in 2s'],
    ],
    requests: [
      ['GET', '/couriers/7/deliveries', '200', '96 ms'],
      ['GET', '/geocode?q=sudirman', '200', '58 ms'],
      ['POST', '/routes', '500', '412 ms'],
      ['POST', '/routes', '200', '188 ms'],
    ],
    screenTitle: 'Deliveries',
    cards: [
      ['Stop 1', 'Delivered'],
      ['Stop 2', 'On the way'],
      ['Stop 3', 'Waiting'],
    ],
  },
];
const FIRST = /** @type {Project} */ (PROJECTS[0]);
const SECOND = /** @type {Project} */ (PROJECTS[1]);
const OTHER_PROJECT = 'admin-portal';
const SIDEBAR_ROWS = [
  ['Runtime', 'group'],
  ['Console', 'selected'],
  ['Native Logs', ''],
  ['Network', ''],
  ['Images', ''],
  ['Storage', ''],
  ['Build', 'group'],
  ['Assets', ''],
  ['Plugins', 'group'],
  ['Re-renders', ''],
  ['Zustand', ''],
  ['React Query', ''],
];
const ROW_Y = 98;
const DRAWER_Y = 282;

/** @param {string} value */
const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** @param {Record<string, string | number>} attributes */
const attrs = (attributes) =>
  Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${value}"`)
    .join('');
/** @param {number} x @param {number} y @param {number} w @param {number} h @param {Record<string, string | number>} [more] */
const rect = (x, y, w, h, more = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}"${attrs(more)}/>`;
/** @param {number} x @param {number} y @param {string} value @param {string} className @param {string} fill @param {Record<string, string | number>} [more] */
const text = (x, y, value, className, fill, more = {}) =>
  `<text x="${x}" y="${y}" class="${className}" fill="${fill}"${attrs(more)}>${escape(value)}</text>`;
/** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {string} color */
const line = (x1, y1, x2, y2, color) =>
  `<path d="M${x1} ${y1}H${x2}${y2 === y1 ? '' : `V${y2}`}" fill="none" stroke="${color}"/>`;

/**
 * Plays an animation once. `backwards` holds the first keyframe through the delay, so what is
 * not there yet stays hidden and what is leaving stays visible until its turn.
 * @param {string} name
 * @param {number} delay
 * @param {number} duration
 */
const play = (name, delay, duration) =>
  ` style="animation:${name} ${duration}s ${delay.toFixed(2)}s backwards"`;

function styles() {
  const font = (/** @type {string} */ file) =>
    readFileSync(join(here, 'fonts', file)).toString('base64');
  const face = (
    /** @type {string} */ family,
    /** @type {number} */ weight,
    /** @type {string} */ file,
  ) =>
    `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${font(file)}) format('woff2')}`;
  return `<style>
${face('BKB Sans', 400, 'Geist-400.woff2')}
${face('BKB Sans', 600, 'Geist-600.woff2')}
${face('BKB Mono', 400, 'GeistMono-400.woff2')}
text{font-size:14px;font-synthesis:none}
.s{font-family:'BKB Sans',ui-sans-serif,system-ui,sans-serif;font-weight:400}
.b{font-family:'BKB Sans',ui-sans-serif,system-ui,sans-serif;font-weight:600}
.m{font-family:'BKB Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:400}
@keyframes in{from{opacity:0}to{opacity:1}}
@keyframes out{from{opacity:1}to{opacity:0}}
@keyframes pop{0%{opacity:0}8%{opacity:1}92%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>`;
}

/** @param {import('./tokens.mjs').Theme} t */
function header(t) {
  const logo = readFileSync(join(here, '../../assets/brand/logo-dark.svg'), 'utf8')
    .replace(/^[\s\S]*?<\/title>\s*/, '')
    .replace(/<\/svg>\s*$/, '');
  const select = (/** @type {number} */ x) =>
    rect(x, 12, 170, 32, { rx: 6, fill: t.surface, stroke: t.strong }) +
    `<path d="M${x + 146} 26L${x + 152} 32L${x + 158} 26" fill="none" stroke="${t.secondary}" stroke-width="1.5"/>`;
  return `
${rect(0, 0, W, 56, { fill: t.canvas })}
<g transform="translate(16 16) scale(0.2)" color="${t.text}">${logo}</g>
${select(124)}
${select(304)}
${rect(494, 12, 96, 32, { rx: 6, fill: FILLS.success })}
${text(542, 33, 'Connect', 'b', FILLS.text, { 'text-anchor': 'middle' })}
${line(0, 56, W, 56, t.border)}`;
}

/** @param {import('./tokens.mjs').Theme} t */
function sidebar(t) {
  const rows = SIDEBAR_ROWS.map(([label, kind], index) => {
    const y = 64 + index * 28;
    if (kind === 'group') return text(12, y + 19, label ?? '', 's', t.secondary);
    const selected = kind === 'selected';
    return (
      (selected
        ? rect(8, y, SIDEBAR - 16, 28, { rx: 4, fill: t.surface }) +
          rect(8, y, 2, 28, { fill: t.accent })
        : '') + text(20, y + 19, label ?? '', selected ? 'b' : 's', t.text)
    );
  }).join('');
  return `
${rect(0, 57, SIDEBAR, H - 57 - 24, { fill: t.subtle })}
${rows}
${text(20, 459, 'Shortcut', 's', t.text)}
${text(20, 487, 'Preferences', 's', t.text)}
${line(SIDEBAR, 57, SIDEBAR, H - 24, t.border)}`;
}

/** @param {import('./tokens.mjs').Theme} t */
function toolbar(t) {
  return `
${rect(SIDEBAR + 1, 57, DEVICE_X - SIDEBAR - 1, 40, { fill: t.surface })}
${rect(SIDEBAR + 12, 61, 232, 32, { rx: 6, fill: t.surface, stroke: t.strong })}
${text(SIDEBAR + 24, 82, 'Search logs', 's', t.muted)}
${rect(DEVICE_X - 124, 61, 112, 32, { rx: 6, fill: FILLS.danger })}
${text(DEVICE_X - 68, 82, 'Clear logs', 'b', FILLS.text, { 'text-anchor': 'middle' })}
${line(SIDEBAR, 97, DEVICE_X, 97, t.border)}`;
}

/** The empty panes that the project content sits on. @param {import('./tokens.mjs').Theme} t */
function panes(t) {
  return `${rect(SIDEBAR + 1, 98, DEVICE_X - SIDEBAR - 1, DRAWER_Y - 98, { fill: t.surface })}
${rect(SIDEBAR + 1, DRAWER_Y, DEVICE_X - SIDEBAR - 1, H - 24 - DRAWER_Y, { fill: t.surface })}
${line(SIDEBAR, DRAWER_Y, DEVICE_X, DRAWER_Y, t.border)}
${rect(SIDEBAR + 8, DRAWER_Y + 4, 84, 28, { rx: 4, fill: t.subtle })}
${rect(SIDEBAR + 8, DRAWER_Y + 30, 84, 2, { fill: t.accent })}
${text(SIDEBAR + 20, DRAWER_Y + 23, 'Network', 'b', t.text)}
${text(SIDEBAR + 112, DRAWER_Y + 23, 'Re-renders', 's', t.secondary)}
${text(SIDEBAR + 12, DRAWER_Y + 59, 'Method', 's', t.secondary)}
${text(SIDEBAR + 72, DRAWER_Y + 59, 'URL', 's', t.secondary)}
${text(SIDEBAR + 354, DRAWER_Y + 59, 'Status', 's', t.secondary)}
${text(DEVICE_X - 12, DRAWER_Y + 59, 'Duration', 's', t.secondary, { 'text-anchor': 'end' })}
${line(SIDEBAR, DRAWER_Y + 66, DEVICE_X, DRAWER_Y + 66, t.border)}`;
}

/**
 * @param {import('./tokens.mjs').Theme} t
 * @param {string} level
 */
const levelTone = (t, level) =>
  level === 'ERROR' ? t.danger : level === 'WARNING' ? t.warning : t.secondary;

/**
 * Console rows. `live` is the delay of the row that arrives while the picture plays; the others are
 * there from the start (or, for the second app, arrive one after another from `start`).
 * @param {import('./tokens.mjs').Theme} t
 * @param {Project} project
 * @param {(index: number) => string} animation
 */
function consoleRows(t, project, animation) {
  return project.logs
    .map(([level, time, source, message], index) => {
      const y = ROW_Y + index * ROW_H;
      const tint = level === 'ERROR' ? t.danger : level === 'WARNING' ? t.warning : '';
      return `<g${animation(index)}>
${tint ? rect(SIDEBAR + 1, y, DEVICE_X - SIDEBAR - 1, ROW_H, { fill: blend(tint, t.surface, 0.07) }) : ''}
${text(SIDEBAR + 12, y + 23, level, 'm', levelTone(t, level))}
${text(SIDEBAR + 84, y + 23, time, 'm', t.secondary)}
${text(SIDEBAR + 196, y + 23, source, 'm', t.secondary)}
${text(SIDEBAR + 256, y + 23, message, 'm', t.text)}
</g>`;
    })
    .join('\n');
}

/**
 * @param {import('./tokens.mjs').Theme} t
 * @param {string} method
 */
function methodTone(t, method) {
  return method === 'GET' ? t.success : method === 'DELETE' ? t.danger : t.warning;
}

/**
 * @param {import('./tokens.mjs').Theme} t
 * @param {Project} project
 * @param {(index: number) => string} animation
 */
function requestRows(t, project, animation) {
  return project.requests
    .map(([method, url, status, duration], index) => {
      const y = DRAWER_Y + 66 + index * ROW_H;
      const failed = Number(status) >= 400;
      return `<g${animation(index)}>
${failed ? rect(SIDEBAR + 1, y, DEVICE_X - SIDEBAR - 1, ROW_H, { fill: blend(t.danger, t.surface, 0.07) }) : ''}
${text(SIDEBAR + 12, y + 23, method, 'm', methodTone(t, method))}
${text(SIDEBAR + 72, y + 23, url, 'm', t.text)}
${text(SIDEBAR + 354, y + 23, status, 'm', failed ? t.danger : t.text)}
${text(DEVICE_X - 12, y + 23, duration, 'm', t.secondary, { 'text-anchor': 'end' })}
</g>`;
    })
    .join('\n');
}

/**
 * The phone's screen: what the app shows. Captured device pixels, so not themed.
 * @param {import('./tokens.mjs').Theme} t
 * @param {Project} project
 */
function phoneScreen(t, project) {
  const x = 660;
  const cards = project.cards
    .map(([name, status], index) => {
      const y = 196 + index * 84;
      return (
        rect(x + 16, y, 160, 52, { rx: 6, fill: '#FFFFFF', stroke: '#E4E4E1' }) +
        text(x + 28, y + 22, name, 'b', t.screenText) +
        text(x + 28, y + 42, status, 's', '#525252')
      );
    })
    .join('');
  return text(x + 22, 168, project.screenTitle, 'b', t.screenText) + cards;
}

/** @param {import('./tokens.mjs').Theme} t */
function devicePanel(t) {
  const x = 660;
  const segment = (
    /** @type {number} */ left,
    /** @type {string} */ label,
    /** @type {string} */ fill,
    /** @type {string} */ ink,
  ) =>
    rect(left, 68, 70, 32, { fill }) +
    text(left + 35, 89, label, 'b', ink, { 'text-anchor': 'middle' });
  return `
${rect(DEVICE_X, 57, W - DEVICE_X, H - 57 - 24, { fill: t.surface })}
${line(DEVICE_X, 57, DEVICE_X, H - 24, t.border)}
${segment(638, 'Interact', t.primary, t.primaryText)}${segment(708, 'Inspect', t.surface, t.text)}
${rect(638, 68, 140, 32, { rx: 6, fill: 'none', stroke: t.strong })}
${rect(792, 68, 72, 32, { rx: 6, fill: FILLS.info })}
${text(828, 89, 'Reload', 'b', FILLS.text, { 'text-anchor': 'middle' })}
${rect(x, 120, 192, 388, { rx: 22, fill: t.bezel })}
${rect(x + 6, 126, 180, 376, { rx: 17, fill: t.screen })}`;
}

/** @param {import('./tokens.mjs').Theme} t */
function statusBar(t) {
  return `${rect(0, H - 24, W, 24, { fill: t.canvas })}
${line(0, H - 24, W, H - 24, t.border)}`;
}

/**
 * Everything that belongs to one app: its names in the header, its Console and Network rows, its
 * screen and the status line. `animation(kind, index)` gives the style of each part.
 * @param {import('./tokens.mjs').Theme} t
 * @param {Project} project
 * @param {(kind: 'log' | 'request', index: number) => string} animation
 */
function projectContent(t, project, animation) {
  return `
${text(136, 33, project.name, 's', t.text)}
${text(316, 33, project.device, 's', t.text)}
${consoleRows(t, project, (index) => animation('log', index))}
${requestRows(t, project, (index) => animation('request', index))}
${phoneScreen(t, project)}
${text(12, H - 6, `${project.name} on ${project.device}: connected`, 's', t.secondary)}`;
}

/**
 * The project list, open while the second app is chosen: the point of the picture is that
 * switching apps is one click.
 * @param {import('./tokens.mjs').Theme} t
 */
function projectList(t) {
  const names = [FIRST.name, SECOND.name, OTHER_PROJECT];
  const rows = names
    .map((name, index) => {
      const y = 48 + index * 32;
      const label = (/** @type {string} */ weight) => text(136, y + 21, name, weight, t.text);
      if (index === 0)
        return `<g opacity="0"${play('out', T.highlightMoves, 0.01)}>${rect(125, y, 168, 32, { fill: t.subtle })}${label('b')}</g>${label('s').replace('class="s"', 'class="s"')}`;
      if (index === 1)
        return `<g${play('in', T.highlightMoves, 0.01)}>${rect(125, y, 168, 32, { fill: t.subtle })}${label('b')}</g>`;
      return label('s');
    })
    .join('\n');
  return `<g opacity="0" style="animation:pop ${(T.swap - T.listOpens).toFixed(2)}s ${T.listOpens.toFixed(2)}s backwards">
${rect(124, 46, 170, 100, { rx: 8, fill: t.surface, stroke: t.strong })}
${rows}
</g>`;
}

/**
 * The hero as a standalone SVG file for one theme.
 * @param {'light' | 'dark'} theme
 */
export function renderHero(theme) {
  const t = THEMES[theme];
  const description =
    'A BKB window with sample data. It shows the Console and the Network of one app beside its device. The project list opens, a second app on another device is chosen, and its logs, requests and screen replace the first.';
  // The first app is there until the swap; the second takes over with its rows arriving in turn.
  const firstApp = projectContent(t, FIRST, (kind, index) =>
    kind === 'log' && index === FIRST.logs.length - 1
      ? play('in', T.liveLog, 0.15)
      : kind === 'request' && index === FIRST.requests.length - 1
        ? play('in', T.liveRequest, 0.15)
        : '',
  );
  const secondApp = projectContent(t, SECOND, (kind, index) =>
    kind === 'log'
      ? play('in', T.logsStart + index * T.step, 0.15)
      : play('in', T.requestsStart + index * T.step, 0.15),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="title desc">
<title id="title">BKB Console and Network for two apps</title>
<desc id="desc">${description}</desc>
${styles()}
<defs><clipPath id="window"><rect width="${W}" height="${H}" rx="10"/></clipPath></defs>
<g clip-path="url(#window)">
${rect(0, 0, W, H, { fill: t.canvas })}
${sidebar(t)}${panes(t)}${toolbar(t)}${devicePanel(t)}${statusBar(t)}${header(t)}
<g opacity="0"${play('out', T.swap, 0.1)}>${firstApp}</g>
<g${play('in', T.swap, 0.1)}>${secondApp}</g>
${projectList(t)}
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="9.5" fill="none" stroke="${t.strong}"/>
</svg>
`;
}
