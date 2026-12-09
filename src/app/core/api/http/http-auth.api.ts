import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, throwError } from 'rxjs';
import { LoginInput, RegisterInput, User } from '../../models';
import { AuthApi } from '../auth.api';
import { silent } from './api-error';
import { ApiUrl } from './api-url';

/** Аккаунты бэкенда: cookie trinity_session ставит и стирает сервер. */
@Injectable()
export class HttpAuthApi extends AuthApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  me(): Observable<User | null> {
    return this.http.get<User>(this.url.to('/auth/me'), silent()).pipe(
      catchError((e: HttpErrorResponse) => (e.status === 401 ? of(null) : throwError(() => e))),
    );
  }

  login(input: LoginInput): Observable<User> {
    return this.http.post<User>(this.url.to('/auth/login'), input, silent());
  }

  register(input: RegisterInput): Observable<User> {
    return this.http.post<User>(this.url.to('/auth/register'), input, silent());
  }

  logout(): Observable<void> {
    return this.http.post(this.url.to('/auth/logout'), {}, silent()).pipe(map(() => undefined));
  }
}
