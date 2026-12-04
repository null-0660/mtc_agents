import { Provider } from '@angular/core';
import { TaskApi } from './task.api';
import { AgentApi } from './agent.api';
import { KnowledgeApi } from './knowledge.api';
import { LocalTaskApi } from './local-task.api';
import { LocalAgentApi } from './local-agent.api';
import { LocalKnowledgeApi } from './local-knowledge.api';

export { TaskApi } from './task.api';
export { AgentApi } from './agent.api';
export { KnowledgeApi } from './knowledge.api';
export { SUCCESS_TARGET } from './local-agent.api';

/**
 * Подмена реализаций в одном месте: для бэкенда заменить Local* на Http*.
 */
export function provideLocalApis(): Provider[] {
  return [
    { provide: TaskApi, useClass: LocalTaskApi },
    { provide: AgentApi, useClass: LocalAgentApi },
    { provide: KnowledgeApi, useClass: LocalKnowledgeApi },
  ];
}
