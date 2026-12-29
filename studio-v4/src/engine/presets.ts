import type { PresetGroupId, RowRole } from '../types/studio';
import { getAllLigatureSequences, isLigatureLabel } from './registry';

export const GROUP_TOKENS: Record<Exclude<PresetGroupId, 'ligatures'>, string[]> = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  lower: 'abcdefghijklmnopqrstuvwxyz'.split(''),
  numbers: '0123456789'.split(''),
  // Unified complete 32-symbol set (includes " and —, no more 40 vs 42 split!)
  punct: ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '?', '/', '+', '-', '=', ':', ';', ',', '.', "'", '"', '<', '>', '[', ']', '{', '}', '\\', '|', '_', '~', '—'],
  // Pro / Currency / Envato Extended symbol sheet (19 distinct characters matching friend's list + ¡ ¿)
  punctPro: ['€', '£', '¥', '¢', '©', '®', '™', '‰', '°', '±', '×', '÷', '≠', '≤', '≥', '`', '´', '¡', '¿']
};

export const GROUP_LABELS: Record<PresetGroupId, string> = {
  upper: 'A-Z',
  lower: 'a-z',
  numbers: '0-9',
  punct: 'Simbol (32)',
  punctPro: 'Simbol Pro (19)',
  ligatures: 'Ligatures'
};

export const FULL_SHEET_GROUPS: PresetGroupId[] = ['upper', 'lower', 'numbers', 'punct'];
export const NUMSYM_GROUPS: PresetGroupId[] = ['numbers', 'punct'];

export const QUICK_SPLIT_PRESETS: Record<string, { label: string; seq: string; groups: PresetGroupId[] }> = {
  AM: { label: 'A-M', seq: 'A B C D E F G H I J K L M', groups: ['upper'] },
  NZ: { label: 'N-Z', seq: 'N O P Q R S T U V W X Y Z', groups: ['upper'] },
  am: { label: 'a-m', seq: 'a b c d e f g h i j k l m', groups: ['lower'] },
  nz: { label: 'n-z', seq: 'n o p q r s t u v w x y z', groups: ['lower'] },
  numsym: {
    label: '0-9 + Simbol',
    seq: [...GROUP_TOKENS.numbers, ...GROUP_TOKENS.punct].join(' '),
    groups: ['numbers', 'punct']
  },
  punctPro: {
    label: 'Simbol Pro',
    seq: GROUP_TOKENS.punctPro.join(' '),
    groups: ['punctPro']
  },
  ligatures: {
    label: 'Ligatures',
    seq: 'fi fl ff ffi AE OE OO ST',
    groups: ['ligatures']
  },
  full: {
    label: 'Full Sheet',
    seq: [...GROUP_TOKENS.upper, ...GROUP_TOKENS.lower, ...GROUP_TOKENS.numbers, ...GROUP_TOKENS.punct].join(' '),
    groups: ['upper', 'lower', 'numbers', 'punct']
  }
};

export function getTokensForGroup(group: PresetGroupId): string[] {
  if (group === 'ligatures') return getAllLigatureSequences();
  return GROUP_TOKENS[group];
}

export function buildSequenceFromGroups(groups: PresetGroupId[]): string {
  const ordered: PresetGroupId[] = ['upper', 'lower', 'numbers', 'punct', 'punctPro', 'ligatures'];
  const tokens: string[] = [];
  const seen = new Set<string>();
  ordered.forEach(g => {
    if (!groups.includes(g)) return;
    getTokensForGroup(g).forEach(t => {
      if (!seen.has(t)) {
        seen.add(t);
        tokens.push(t);
      }
    });
  });
  return tokens.join(' ');
}

export function parseTargetSequence(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];
  return trimmed.includes(' ') ? trimmed.split(/\s+/).filter(Boolean) : trimmed.split('');
}

export function detectGroupsFromTokens(tokens: string[]): PresetGroupId[] {
  const set = new Set(tokens);
  const groups: PresetGroupId[] = [];
  if (GROUP_TOKENS.upper.some(t => set.has(t))) groups.push('upper');
  if (GROUP_TOKENS.lower.some(t => set.has(t))) groups.push('lower');
  if (GROUP_TOKENS.numbers.some(t => set.has(t))) groups.push('numbers');
  if (GROUP_TOKENS.punct.some(t => set.has(t))) groups.push('punct');
  if (GROUP_TOKENS.punctPro.some(t => set.has(t))) groups.push('punctPro');
  if (tokens.some(t => isLigatureLabel(t))) groups.push('ligatures');
  return groups;
}

export function tokensForRowRole(role: RowRole, fallbackSeqTokens: string[]): string[] {
  if (role === 'ignore') return [];
  if (role === 'mixed') return fallbackSeqTokens;
  const fullGroup = getTokensForGroup(role);
  // If the user explicitly narrowed target tokens within this role (e.g., A-M only), respect the subset!
  const fallbackSet = new Set(fallbackSeqTokens);
  const subset = fullGroup.filter(t => fallbackSet.has(t));
  return subset.length >= 2 ? subset : fullGroup;
}
