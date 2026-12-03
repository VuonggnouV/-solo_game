import { Injectable, signal } from '@angular/core';
import viJson from '../../../assets/i18n/vi.json';

export type AppLocale = 'vi';

const DICTIONARIES: Record<AppLocale, typeof viJson> = {
  vi: viJson,
};

@Injectable({
  providedIn: 'root',
})
export class I18nService {
  readonly locale = signal<AppLocale>('vi');

  get dict() {
    return DICTIONARIES[this.locale()];
  }

  t(path: string): string {
    const parts = path.split('.');
    let cur: unknown = this.dict;
    for (const p of parts) {
      if (cur && typeof cur === 'object' && p in cur) {
        cur = (cur as Record<string, unknown>)[p];
      } else {
        return path;
      }
    }
    return typeof cur === 'string' ? cur : path;
  }
}
