import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// mermaid is not imported here: it is loaded, and initialised, by the workflow
// diagram the first time a route is drawn (see workflow-diagram.component.ts).
// Importing it at startup put several hundred kilobytes in every user's first load.

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
