export declare const VERSION: string;

interface ColorStream {
  isTTY?: boolean;
  getColorDepth?: () => number;
}
type Env = Record<string, string | undefined>;

export declare function colorLevel(stream?: ColorStream, env?: Env): 0 | 1 | 2 | 3 | number;

type Styler = (text: string | number) => string;
export declare function createStyle(
  stream?: ColorStream,
  env?: Env,
): {
  level: number;
  bold: Styler;
  dim: Styler;
  cyan: Styler;
  green: Styler;
  yellow: Styler;
  red: Styler;
  magenta: Styler;
};

export declare function banner(opts?: {
  tool?: string;
  name?: string;
  subtitle?: string;
  stream?: ColorStream;
  env?: Env;
}): string;

export declare function lanAddresses(
  interfaces?: Record<
    string,
    Array<{ address: string; family: string | number; internal: boolean }> | undefined
  >,
): string[];

export declare function wantsVersion(argv: readonly string[]): boolean;
