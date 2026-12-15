#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 hayesmaker
// See LICENSE in the project root for full license information.
/**
 * c64-ready — browser player CLI
 *
 * Serves the pre-built C64 browser player from the package's dist/ directory. Pass a
 * game file to boot the player straight into it.
 *
 * Usage:
 *   c64-ready [game-file] [--port <n>] [--host] [--open] [--version] [--help]
 *
 * Examples:
 *   npx c64-ready
 *   npx c64-ready build/main.prg --open
 *   npx c64-ready --port 8080 --host
 */

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HELP,
  parseServeArgs,
  createPlayerServer,
  playerPath,
  openInBrowser,
} from '../src/headless/player-server.mjs';
import { VERSION, banner, createStyle, lanAddresses } from '../src/headless/cli-style.mjs';

const PKG_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
// Vite builds the app to dist/ with base '/c64-ready/'; dist/index.html is the entry point.
const DIST_DIR = join(PKG_ROOT, 'dist');

let opts;
try {
  opts = parseServeArgs(process.argv.slice(2));
} catch (e) {
  console.error(`c64-ready: ${e.message} (see --help)`);
  process.exit(1);
}
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}
if (opts.version) {
  console.log(VERSION);
  process.exit(0);
}

const out = createStyle(process.stdout);
const err = createStyle(process.stderr);

if (!existsSync(join(DIST_DIR, 'index.html'))) {
  console.error(
    `${err.red('Error:')} built player not found at ${join(DIST_DIR, 'index.html')}\n` +
      'Run `npm run build` inside the c64-ready package first, or install a published release.',
  );
  process.exit(1);
}

const server = createPlayerServer({ distDir: DIST_DIR, gameFile: opts.file });

server.listen(opts.port, opts.host ? '0.0.0.0' : '127.0.0.1', () => {
  const { port } = server.address();
  const path = playerPath(opts.file);
  const url = `http://localhost:${port}${path}`;
  const link = (u) => out.cyan(u.replace(`:${port}/`, `:${out.bold(port)}/`));
  const arrow = out.green('➜');

  const lines = ['', banner({ tool: 'c64-ready', subtitle: 'browser player running' }), ''];
  lines.push(`  ${arrow}  ${out.bold('Local:')}    ${link(url)}`);
  if (opts.host) {
    const addresses = lanAddresses();
    if (addresses.length) {
      for (const ip of addresses)
        lines.push(`  ${arrow}  ${out.bold('Network:')}  ${link(`http://${ip}:${port}${path}`)}`);
    } else {
      lines.push(`  ${arrow}  ${out.bold('Network:')}  ${out.dim('no LAN address found')}`);
    }
  } else {
    lines.push(`  ${arrow}  ${out.bold('Network:')}  ${out.dim('use --host to expose')}`);
  }
  if (opts.file) {
    lines.push(
      `  ${arrow}  ${out.bold('Game:')}     ${opts.file} ${out.dim('(reload the page after rebuilding)')}`,
    );
  }
  lines.push('');
  lines.push(
    `  ${out.dim('Controls')}  arrow keys = joystick ${out.dim('·')} Z / left Ctrl = fire ${out.dim('·')} gamepads work too`,
  );
  lines.push(`  ${out.dim('Press')} ${out.bold('Ctrl+C')} ${out.dim('to stop')}`, '');
  console.log(lines.join('\n'));
  if (opts.open) openInBrowser(url);
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(
      `${err.red('Error:')} port ${opts.port} is already in use. Try --port <other> (or --port 0).`,
    );
  } else {
    console.error(`${err.red('Server error:')} ${e.message}`);
  }
  process.exit(1);
});
