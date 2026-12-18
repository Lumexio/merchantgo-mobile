import type { Strings } from './locales/en';

// Names stored in English until someone renames them (the express table, the first location), shown in the app's
// language. Stored values stay as they are, so the server, older registers and reports still match them.
export const shownName = (name: string | undefined, t: Strings) =>
  (name && ({ 'Express Counter': t.names.counter, Main: t.names.main } as Record<string, string>)[name]) || name || '';
