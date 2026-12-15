// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 hayesmaker
// See LICENSE in the project root for full license information.
/**
 * Shared look for the c64-ready command-line tools: package version, terminal
 * colours (honouring NO_COLOR / FORCE_COLOR) and the C64 boot-screen banner.
 */

import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

/** The installed c64-ready version, read from the package's own package.json */
export const VERSION = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    return String(pkg.version || 'unknown');
  } catch {
    return 'unknown';
  }
})();

/**
 * How much colour a stream supports: 0 = none, 1 = basic ANSI, 2 = 256 colours, 3 = truecolor.
 * @param {{ isTTY?: boolean, getColorDepth?: () => number }} stream
 * @param {Record<string, string | undefined>} env
 */
export function colorLevel(stream = process.stdout, env = process.env) {
  if ('NO_COLOR' in env && env.NO_COLOR !== '') return 0;
  if (env.FORCE_COLOR !== undefined) {
    if (env.FORCE_COLOR === '0' || env.FORCE_COLOR === 'false') return 0;
    const forced = Number(env.FORCE_COLOR);
    return forced >= 1 && forced <= 3 ? forced : 1;
  }
  if (!stream?.isTTY || env.TERM === 'dumb') return 0;
  if (env.COLORTERM === 'truecolor' || env.COLORTERM === '24bit') return 3;
  const depth = typeof stream.getColorDepth === 'function' ? stream.getColorDepth() : 4;
  if (depth >= 24) return 3;
  if (depth >= 8) return 2;
  return 1;
}

/**
 * Text styling helpers for one output stream. Every helper returns the text
 * unchanged when the stream has no colour.
 */
export function createStyle(stream = process.stdout, env = process.env) {
  const level = colorLevel(stream, env);
  const wrap = (open, close) => (text) =>
    level ? `\x1b[${open}m${text}\x1b[${close}m` : String(text);
  return {
    level,
    bold: wrap('1', '22'),
    dim: wrap('2', '22'),
    cyan: wrap('36', '39'),
    green: wrap('32', '39'),
    yellow: wrap('33', '39'),
    red: wrap('31', '39'),
    magenta: wrap('35', '39'),
  };
}

// C64 palette (Pepto): light blue border/text on a blue screen
const C64_LIGHT_BLUE = { rgb: [120, 105, 196], x256: 104, basic: 104 };
const C64_BLUE = { rgb: [64, 49, 141], x256: 61, basic: 44 };

function bg(color, level) {
  if (level >= 3) return `\x1b[48;2;${color.rgb.join(';')}m`;
  if (level === 2) return `\x1b[48;5;${color.x256}m`;
  return `\x1b[${color.basic}m`;
}

function fg(color, level) {
  if (level >= 3) return `\x1b[38;2;${color.rgb.join(';')}m`;
  if (level === 2) return `\x1b[38;5;${color.x256}m`;
  return '\x1b[97m'; // basic ANSI has no light blue text that reads on blue: use white
}

const SCREEN_WIDTH = 40;

/**
 * The startup banner: a small C64 boot screen when the terminal has colour,
 * otherwise a single plain line.
 * @param {{ tool?: string, name?: string, subtitle?: string, stream?: NodeJS.WriteStream, env?: Record<string, string | undefined> }} [opts]
 *   tool: command name for the plain line; name: title on the boot screen (default: tool in capitals)
 */
export function banner({
  tool = 'c64-ready',
  name = tool.replace(/-/g, ' '),
  subtitle = '',
  stream = process.stdout,
  env = process.env,
} = {}) {
  const level = colorLevel(stream, env);
  if (!level) {
    return `${tool} v${VERSION}${subtitle ? ` - ${subtitle}` : ''}`;
  }

  const title = `**** ${name.toUpperCase()} V${VERSION.toUpperCase()} ****`;
  const centre = (text) => {
    const left = Math.max(0, Math.floor((SCREEN_WIDTH - text.length) / 2));
    return ' '.repeat(left) + text;
  };
  const screenLines = [
    '',
    centre(title),
    '',
    ' 64K RAM SYSTEM  38911 BASIC BYTES FREE',
    '',
    'READY.',
    subtitle ? subtitle.toUpperCase().slice(0, SCREEN_WIDTH) : '',
    '█',
    '',
    '',
  ];

  const reset = '\x1b[0m';
  const border = `${bg(C64_LIGHT_BLUE, level)}${' '.repeat(SCREEN_WIDTH + 4)}${reset}`;
  const side = `${bg(C64_LIGHT_BLUE, level)}  `;
  const screen = (text) =>
    `${side}${bg(C64_BLUE, level)}${fg(C64_LIGHT_BLUE, level)}${text.padEnd(SCREEN_WIDTH).slice(0, SCREEN_WIDTH)}${bg(C64_LIGHT_BLUE, level)}  ${reset}`;

  return ['  ' + border, ...screenLines.map((line) => '  ' + screen(line)), '  ' + border].join(
    '\n',
  );
}

/** IPv4 addresses of this machine's non-internal network interfaces */
export function lanAddresses(interfaces = networkInterfaces()) {
  const out = [];
  for (const list of Object.values(interfaces)) {
    for (const info of list ?? []) {
      const family = typeof info.family === 'string' ? info.family : `IPv${info.family}`;
      if (family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

/** True when argv asks for the version (--version or -v) */
export function wantsVersion(argv) {
  return argv.includes('--version') || argv.includes('-v');
}
