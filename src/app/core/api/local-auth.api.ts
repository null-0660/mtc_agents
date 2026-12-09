import { inject, Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { Author, LoginInput, RegisterInput, User } from '../models';
import { SessionService } from '../services/session.service';
import { AuthApi } from './auth.api';

/** Локальный режим: аккаунтов нет, «регистрация» — новая сессия с именем в localStorage. */
@Injectable()
export class LocalAuthApi extends AuthApi {
  private readonly session = inject(SessionService);

  me(): Observable<User | null> {
    const u = this.session.user();
    return of(u ? toUser(u, this.session.session()?.createdAt) : null);
  }

  login(_input: LoginInput): Observable<User> {
    return throwError(() => new Error('В локальном режиме вход только по имени.'));
  }

  register(input: RegisterInput): Observable<User> {
    const s = this.session.start(input.name);
    return of(toUser(s.user, s.createdAt));
  }

  logout(): Observable<void> {
    this.session.end();
    return of(undefined);
  }
}

function toUser(a: Author, createdAt = new Date().toISOString()): User {
  return { id: a.id, name: a.name, email: '', plan: 'free', createdAt };
}
