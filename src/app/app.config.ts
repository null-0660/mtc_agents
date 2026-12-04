import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
} from '@angular/router';

import { routes } from './app.routes';
import { provideApis } from './core/api';
import { AppConfig } from './core/config/app-config';
import { reloadOnStaleChunk } from './core/utils/stale-chunk';

export function createAppConfig(config: AppConfig): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideRouter(
        routes,
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
        withNavigationErrorHandler((e) => void reloadOnStaleChunk(e.error)),
      ),
      // Режим данных (local / http) — из config.json.
      provideApis(config),
    ],
  };
}
