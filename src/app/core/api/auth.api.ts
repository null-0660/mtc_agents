import { Observable } from 'rxjs';
import { LoginInput, RegisterInput, User } from '../models';

/**
 * Аккаунты. LocalAuthApi — «вход по имени» (сессия в браузере),
 * HttpAuthApi — настоящие аккаунты бэкенда (httpOnly-cookie).
 */
export abstract class AuthApi {
  /** Текущий пользователь или null, если не вошёл. */
  abstract me(): Observable<User | null>;
  abstract login(input: LoginInput): Observable<User>;
  abstract register(input: RegisterInput): Observable<User>;
  abstract logout(): Observable<void>;
}
