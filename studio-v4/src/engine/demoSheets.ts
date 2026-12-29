import type { PresetGroupId } from '../types/studio';
import { FULL_SHEET_GROUPS, GROUP_TOKENS, NUMSYM_GROUPS } from './presets';

export type DemoSheetType = 'fullSpecimen' | 'numsym' | 'ligatures' | 'nz' | 'am' | 'AM';

export interface GeneratedDemoSheet {
  canvas: HTMLCanvasElement;
  name: string;
  groups: PresetGroupId[];
  seq: string;
}

export function createDemoSheet(type: DemoSheetType): GeneratedDemoSheet {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;

  if (type === 'fullSpecimen') {
    // Full Specimen with oversized title header ("STUDIO DEMO") + A-M + N-Z + a-m + n-z + 0-9 + compact symbols!
    c.width = 1800;
    c.height = 1480;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Row 1: Oversized Title Banner (auto-ignored by RowRole classifier!)
    ctx.font = '900 215px Impact, "Arial Black", sans-serif';
    ctx.fillText('GRANITE DEMO', c.width / 2, 235);

    // Row 2-3: Uppercase A-M & N-Z
    const upper1 = 'ABCDEFGHIJKLM'.split('');
    const upper2 = 'NOPQRSTUVWXYZ'.split('');
    ctx.font = '900 132px "Arial Black", Arial, sans-serif';
    upper1.forEach((ch, i) => ctx.fillText(ch, 120 + i * 130, 445));
    upper2.forEach((ch, i) => ctx.fillText(ch, 120 + i * 130, 625));

    // Row 4-5: Lowercase a-m & n-z
    const lower1 = 'abcdefghijklm'.split('');
    const lower2 = 'nopqrstuvwxyz'.split('');
    ctx.font = '900 124px "Arial Black", Arial, sans-serif';
    lower1.forEach((ch, i) => ctx.fillText(ch, 120 + i * 130, 815));
    lower2.forEach((ch, i) => ctx.fillText(ch, 120 + i * 130, 995));

    // Row 6: Numbers 0-9
    const nums = '0123456789'.split('');
    ctx.font = '900 132px "Arial Black", Arial, sans-serif';
    nums.forEach((ch, i) => ctx.fillText(ch, 210 + i * 152, 1185));

    // Row 7: Compact smaller punctuation row (26 symbols)
    const syms = ['!', '?', '.', ',', ':', ';', "'", '"', '(', ')', '[', ']', '{', '}', '/', '\\', '|', '-', '_', '+', '=', '*', '%', '&', '@', '#'];
    ctx.font = 'bold 78px Arial, sans-serif';
    syms.forEach((ch, i) => ctx.fillText(ch, 90 + i * 65, 1365));

    return {
      canvas: c,
      name: 'Demo Full Specimen (GRANITE DEMO).png',
      groups: FULL_SHEET_GROUPS,
      seq: [...GROUP_TOKENS.upper, ...GROUP_TOKENS.lower, ...GROUP_TOKENS.numbers, ...GROUP_TOKENS.punct].join(' ')
    };
  }

  if (type === 'numsym') {
    c.width = 1760;
    c.height = 980;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000000';
    const rows = [
      ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
      ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'],
      ['?', '/', '+', '-', '=', ':', ';', ',', '.', "'", '"'],
      ['<', '>', '[', ']', '{', '}', '\\', '|', '_', '~', '—']
    ];
    ctx.font = 'bold 148px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const ys = [210, 445, 680, 905];
    rows.forEach((row, rIdx) => {
      row.forEach((ch, cIdx) => {
        ctx.fillText(ch, 100 + cIdx * 155, ys[rIdx]);
      });
    });
    return {
      canvas: c,
      name: 'Demo 0-9 + Simbol (42).png',
      groups: NUMSYM_GROUPS,
      seq: [...GROUP_TOKENS.numbers, ...GROUP_TOKENS.punct].join(' ')
    };
  }

  if (type === 'ligatures') {
    c.width = 1400;
    c.height = 760;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000000';
    const rows = [['fi', 'fl', 'ff', 'ffi'], ['AE', 'OE', 'OO', 'ST']];
    ctx.font = '900 185px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const ys = [300, 620];
    rows.forEach((row, rIdx) => {
      row.forEach((seq, cIdx) => {
        const x = 190 + cIdx * 340;
        const chars = seq.split('');
        const step = 74;
        const startX = x - ((chars.length - 1) * step) * 0.5;
        chars.forEach((ch, k) => ctx.fillText(ch, startX + k * step, ys[rIdx]));
        ctx.fillRect(startX - 20, ys[rIdx] - 110, (chars.length - 1) * step + 40, 22);
      });
    });
    return {
      canvas: c,
      name: 'Demo Ligatures.png',
      groups: ['ligatures'],
      seq: 'fi fl ff ffi AE OE OO ST'
    };
  }

  // A-M / a-m / n-z
  c.width = 1500;
  c.height = 780;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000000';
  const rows =
    type === 'nz'
      ? [['n', 'o', 'p', 'q', 'r', 's', 't'], ['u', 'v', 'w', 'x', 'y', 'z']]
      : type === 'am'
        ? [['a', 'b', 'c', 'd', 'e', 'f', 'g'], ['h', 'i', 'j', 'k', 'l', 'm']]
        : [['A', 'B', 'C', 'D', 'E', 'F', 'G'], ['H', 'I', 'J', 'K', 'L', 'M']];
  ctx.font = '900 220px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const ys = [300, 650];
  rows.forEach((row, rIdx) => {
    row.forEach((ch, cIdx) => {
      ctx.save();
      ctx.translate(150 + cIdx * 195, ys[rIdx]);
      ctx.scale(0.68, 1);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  });

  const groups: PresetGroupId[] = type === 'AM' ? ['upper'] : ['lower'];
  return {
    canvas: c,
    name: `Demo ${type}.png`,
    groups,
    seq: rows.flat().join(' ')
  };
}
