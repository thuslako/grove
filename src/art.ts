// Tree art. Everything goes to stderr; stdout stays clean for the path.
import { readSync } from 'node:fs';

const LEAF = '\x1b[32m';
const WOOD = '\x1b[33m';
const OFF = '\x1b[0m';
const FRAME_MS = 60;
const HEIGHT = 6;

// Four growth frames, 6 lines each. The last one is the spec frame.
const FRAMES: string[][] = [
  ['', '', '', '', '         .', '     ~~~~~~~~~'],
  ['', '', '', '        \\|/', '         |', '     ~~~~|~~~~'],
  ['', '', '      @@\\|/@@', "       '@|@'", '         |', '     ~~~~|~~~~'],
  [
    '        ,@@@,',
    '     ,@@\\@@/@@,',
    '    @@@@\\|/@@@@',
    "     '@@@|@@@'",
    '         |',
    '     ~~~~|~~~~  grove',
  ],
];

/** Art is off in CI, with GROVE_NO_ART, and (callers check) outside person mode. */
function artOff(): boolean {
  const ci = process.env.CI;
  return Boolean(process.env.GROVE_NO_ART) || Boolean(ci && ci !== '0' && ci !== 'false');
}

const useColour = () => !process.env.NO_COLOR;

function paint(line: string): string {
  if (!useColour()) return line;
  // Leaves green, trunk and ground brown, title plain.
  const [art, title = ''] = line.split('  grove');
  const out = art.replace(/[@,\\/']+|[|.~]+/g, (m) => (/[|.~]/.test(m[0]) ? WOOD : LEAF) + m + OFF);
  return out + (line.includes('  grove') ? '  grove' : '') + title;
}

function draw(frame: string[]): string {
  return frame.map((l) => paint(l) + '\x1b[K\n').join('');
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** True when a key waits on a TTY stdin. Never blocks; other stdin kinds never skip. */
function keyPressed(): boolean {
  if (!process.stdin.isTTY) return false;
  try {
    return readSync(0, Buffer.alloc(16), 0, 16, null) > 0;
  } catch {
    return false;
  }
}

/**
 * Run `work`, then grow the tree on stderr in ~4 frames. Any key jumps to the last frame.
 * Raw mode starts before `work`, so a key pressed while it runs is not echoed on screen.
 * (A key typed before grove starts is echoed by the terminal; no program can stop that.)
 * With art off, or if `work` throws, no tree is drawn.
 */
export function growTree<T>(work: () => T): T {
  if (artOff()) return work();
  const raw = Boolean(process.stdin.isTTY) && typeof process.stdin.setRawMode === 'function';
  if (raw) process.stdin.setRawMode(true);
  try {
    const result = work();
    let skipped = false;
    FRAMES.forEach((frame, i) => {
      if (skipped && i < FRAMES.length - 1) return;
      if (i > 0) process.stderr.write(`\x1b[${HEIGHT}A`);
      process.stderr.write(draw(frame));
      if (i < FRAMES.length - 1) {
        sleep(FRAME_MS);
        if (keyPressed()) skipped = true;
      }
    });
    return result;
  } finally {
    if (raw) process.stdin.setRawMode(false);
  }
}

/** Static leaf and title for the pick list. Empty when art is off. */
export function leafHeader(): string {
  if (artOff()) return '';
  const leaf = ',@@@,';
  return `${useColour() ? LEAF + leaf + OFF : leaf}  grove`;
}
