import { inject, Injectable } from '@angular/core';
import { APP_CONFIG } from '../../config/app-config';

/** Сборка адресов API из config.json. */
@Injectable({ providedIn: 'root' })
export class ApiUrl {
  private readonly base = inject(APP_CONFIG).apiUrl;

  to(path: string): string {
    return `${this.base}${path.startsWith('/') ? path : `/${path}`}`;
  }

  isApi(url: string): boolean {
    return url.startsWith(this.base);
  }
}
