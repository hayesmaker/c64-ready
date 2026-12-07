// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VERSION,
  banner,
  colorLevel,
  createStyle,
  lanAddresses,
  wantsVersion,
} from '../../src/headless/cli-style.mjs';

const tty = (depth = 24) => ({ isTTY: true, getColorDepth: () => depth });
const pipe = { isTTY: false };

describe('cli-style', () => {
  it('reads the version from package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(VERSION).toBe(pkg.version);
  });

  it('detects colour support from the stream and environment', () => {
    expect(colorLevel(pipe, {})).toBe(0);
    expect(colorLevel(tty(4), {})).toBe(1);
    expect(colorLevel(tty(8), {})).toBe(2);
    expect(colorLevel(tty(24), {})).toBe(3);
    expect(colorLevel(tty(4), { COLORTERM: 'truecolor' })).toBe(3);
    expect(colorLevel(tty(24), { TERM: 'dumb' })).toBe(0);
    expect(colorLevel(tty(24), { NO_COLOR: '1' })).toBe(0);
    expect(colorLevel(pipe, { FORCE_COLOR: '1' })).toBe(1);
    expect(colorLevel(pipe, { FORCE_COLOR: '3' })).toBe(3);
    expect(colorLevel(tty(24), { FORCE_COLOR: '0' })).toBe(0);
  });

  it('only adds escape codes when colour is on', () => {
    expect(createStyle(pipe, {}).bold('hi')).toBe('hi');
    expect(createStyle(tty(), {}).bold('hi')).toBe('\x1b[1mhi\x1b[22m');
  });

  it('prints a single plain line without colour', () => {
    expect(
      banner({ tool: 'c64-ready', subtitle: 'browser player running', stream: pipe, env: {} }),
    ).toBe(`c64-ready v${VERSION} - browser player running`);
  });

  it('draws a C64 boot screen with the version when colour is on', () => {
    const out = banner({ tool: 'c64-ready', stream: tty(), env: {} });
    const plain = out.replace(/\x1b\[[0-9;]*m/g, '');
    expect(plain).toContain(`**** C64 READY V${VERSION.toUpperCase()} ****`);
    expect(plain).toContain('64K RAM SYSTEM  38911 BASIC BYTES FREE');
    expect(plain).toContain('READY.');
    // Every row is the same width
    const widths = new Set(plain.split('\n').map((l: string) => l.length));
    expect(widths.size).toBe(1);
  });

  it('lists external IPv4 addresses only', () => {
    expect(
      lanAddresses({
        lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
        eth0: [
          { address: '192.168.0.10', family: 'IPv4', internal: false },
          { address: 'fe80::1', family: 'IPv6', internal: false },
        ],
        wlan0: [{ address: '10.0.0.5', family: 4, internal: false }],
      } as any),
    ).toEqual(['192.168.0.10', '10.0.0.5']);
  });

  it('recognises --version and -v', () => {
    expect(wantsVersion(['--version'])).toBe(true);
    expect(wantsVersion(['-v'])).toBe(true);
    expect(wantsVersion(['--verbose'])).toBe(false);
  });
});
