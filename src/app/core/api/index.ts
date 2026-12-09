import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, Provider } from '@angular/core';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { TaskApi } from './task.api';
import { AgentApi } from './agent.api';
import { KnowledgeApi } from './knowledge.api';
import { LocalTaskApi } from './local-task.api';
import { LocalAgentApi } from './local-agent.api';
import { LocalKnowledgeApi } from './local-knowledge.api';
import { HttpTaskApi } from './http/http-task.api';
import { HttpAgentApi } from './http/http-agent.api';
import { HttpKnowledgeApi } from './http/http-knowledge.api';
import { AuthApi } from './auth.api';
import { SettingsApi } from './settings.api';
import { GithubApi } from './github.api';
import { LocalAuthApi } from './local-auth.api';
import { LocalSettingsApi } from './local-settings.api';
import { LocalGithubApi } from './local-github.api';
import { HttpAuthApi } from './http/http-auth.api';
import { HttpSettingsApi } from './http/http-settings.api';
import { HttpGithubApi } from './http/http-github.api';
import { apiErrorInterceptor, authorInterceptor, credentialsInterceptor } from './http/interceptors';

export { TaskApi } from './task.api';
export { AgentApi } from './agent.api';
export { KnowledgeApi } from './knowledge.api';
export { AuthApi } from './auth.api';
export { SettingsApi } from './settings.api';
export { GithubApi } from './github.api';
export type { GithubIssueRef } from './task.api';
export { SUCCESS_TARGET } from './local-agent.api';

/** Реализации API по режиму из config.json: local — в браузере, http — бэкенд. */
export function provideApis(config: AppConfig): (Provider | EnvironmentProviders)[] {
  return [
    { provide: APP_CONFIG, useValue: config },
    provideHttpClient(withFetch(), withInterceptors([credentialsInterceptor, authorInterceptor, apiErrorInterceptor])),
    ...(config.api === 'http' ? httpApis() : localApis()),
  ];
}

function localApis(): Provider[] {
  return [
    { provide: TaskApi, useClass: LocalTaskApi },
    { provide: AgentApi, useClass: LocalAgentApi },
    { provide: KnowledgeApi, useClass: LocalKnowledgeApi },
    { provide: AuthApi, useClass: LocalAuthApi },
    { provide: SettingsApi, useClass: LocalSettingsApi },
    { provide: GithubApi, useClass: LocalGithubApi },
  ];
}

function httpApis(): Provider[] {
  return [
    { provide: TaskApi, useClass: HttpTaskApi },
    { provide: AgentApi, useClass: HttpAgentApi },
    { provide: KnowledgeApi, useClass: HttpKnowledgeApi },
    { provide: AuthApi, useClass: HttpAuthApi },
    { provide: SettingsApi, useClass: HttpSettingsApi },
    { provide: GithubApi, useClass: HttpGithubApi },
  ];
}
