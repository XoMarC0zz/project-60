// Cloud sync settings. Empty = the app stays on-device only.
// These two values are safe to publish: the database only ever hands a
// signed-in person their own row and their own photos (see supabase/setup.sql).
export const SYNC = {
  url: '', // e.g. https://abcdefgh.supabase.co
  key: '', // the project's anon / publishable key
};
