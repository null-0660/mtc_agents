import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, shareReplay, tap } from 'rxjs';
import { AuthApi } from '../api/auth.api';
import { APP_CONFIG } from '../config/app-config';
import { Author, LoginInput, RegisterInput, User } from '../models';
import { initialsOf } from '../utils/id';
import { SessionService } from './session.service';

/**
 * Кто вошёл — в обоих режимах.
 * local: пользователь = имя из сессии в localStorage.
 * http: пользователь из GET /auth/me (запрашивается один раз, дальше — из сигнала).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly session = inject(SessionService);
  readonly isHttp = inject(APP_CONFIG).api === 'http';

  private readonly remote = signal<User | null>(null);
  private checked = false;
  private pending$: Observable<User | null> | null = null;

  readonly user = computed<User | null>(() => {
    if (this.isHttp) return this.remote();
    const a = this.session.user();
    return a ? { id: a.id, name: a.name, email: '', plan: 'free', createdAt: this.session.session()?.createdAt ?? '' } : null;
  });

  /** Подпись задач и решений. */
  readonly author = computed<Author | null>(() => {
    if (!this.isHttp) return this.session.user();
    const u = this.remote();
    return u ? { id: u.id, name: u.name, initials: initialsOf(u.name) } : null;
  });

  readonly signedIn = computed(() => this.author() !== null);

  /** Вошёл ли пользователь (в http-режиме — один запрос /auth/me за жизнь вкладки). */
  ensure(): Observable<boolean> {
    if (!this.isHttp) return of(this.session.hasSession());
    if (this.checked) return of(this.remote() !== null);
    this.pending$ ??= this.api.me().pipe(
      catchError(() => of(null)),
      tap((u) => {
        this.remote.set(u);
        this.checked = true;
      }),
      finalize(() => (this.pending$ = null)),
      shareReplay(1),
    );
    return this.pending$.pipe(map((u) => u !== null));
  }

  login(input: LoginInput): Observable<User> {
    return this.api.login(input).pipe(tap((u) => this.signIn(u)));
  }

  register(input: RegisterInput): Observable<User> {
    return this.api.register(input).pipe(tap((u) => this.signIn(u)));
  }

  logout(): Observable<void> {
    return this.api.logout().pipe(finalize(() => this.clear()));
  }

  /** Сессия на сервере закончилась (401). */
  clear(): void {
    this.remote.set(null);
    this.checked = true;
  }

  private signIn(u: User): void {
    this.remote.set(u);
    this.checked = true;
  }
}
