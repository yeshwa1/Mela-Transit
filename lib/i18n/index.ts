import type { Lang } from '../types';
import { am } from './am';
import { en, type TranslationKey } from './en';

export const dictionaries = { en, am } as const;

export function t(lang: Lang, key: TranslationKey): string {
  return lang === 'am' ? am[key] : en[key];
}

export function localized(
  lang: Lang,
  englishText: string,
  amharicText: string,
): string {
  return lang === 'am' ? amharicText : englishText;
}

export type { TranslationKey };
