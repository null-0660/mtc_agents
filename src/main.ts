import { bootstrapApplication } from '@angular/platform-browser';
import { createAppConfig } from './app/app.config';
import { loadAppConfig } from './app/core/config/app-config';
import { App } from './app/app';
import { reloadOnStaleChunk } from './app/core/utils/stale-chunk';

window.addEventListener('unhandledrejection', (e) => reloadOnStaleChunk(e.reason));

loadAppConfig()
  .then((config) => bootstrapApplication(App, createAppConfig(config)))
  .catch((err) => console.error(err));
