/** Аккаунт пользователя (режим http). */
export type PlanName = 'free' | 'own_key';

export interface User {
  id: string;
  name: string;
  email: string;
  plan: PlanName;
  createdAt: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  name: string;
}

/** server — запуски на ключе TRINITY, own — свой OpenAI-совместимый ключ. */
export type LlmMode = 'server' | 'own';

export interface LlmSettings {
  mode: LlmMode;
  baseUrl: string | null;
  model: string;
  /** Ключ сохранён (сам ключ никогда не возвращается). */
  hasKey: boolean;
  /** TRINITY запущен на компьютере пользователя — модели из LM Studio / Ollama доступны. */
  localModels?: boolean;
  /** «Ключ TRINITY» работает на модели этого компьютера: «LM Studio» или «Ollama». */
  serverLocal?: string | null;
  /** TRINITY у пользователя, а модель не найдена: что сделать. */
  localProblem?: string | null;
}

export interface GithubSettings {
  connected: boolean;
  login: string | null;
  repo: string | null;
  /** Ветка, куда агенты пишут код; null — своя ветка agent/TRI-… на задачу. */
  branch?: string | null;
}

export interface PlanInfo {
  name: PlanName;
  runsUsedToday: number;
  /** null — без лимита. */
  runsLimit: number | null;
}

export interface Settings {
  llm: LlmSettings;
  github: GithubSettings;
  plan: PlanInfo;
}

export interface LlmSettingsInput {
  mode: LlmMode;
  baseUrl?: string;
  model?: string;
  /** Пустой — оставить сохранённый ключ. */
  apiKey?: string;
}

export interface LlmTestResult {
  ok: boolean;
  model: string;
  message: string;
}

export interface GithubRepo {
  fullName: string;
  private: boolean;
  defaultBranch: string;
}

export interface GithubIssue {
  number: number;
  title: string;
  labels: string[];
  url: string;
  state: 'open' | 'closed' | string;
}

export const PLAN_LABEL: Record<PlanName, string> = {
  free: 'Free — ключ TRINITY',
  own_key: 'Свой ключ',
};
