// Cloud sync settings. Empty = the app stays on-device only.
// These two values are safe to publish: the database only ever hands a
// signed-in person their own row and their own photos (see supabase/setup.sql).
export const SYNC = {
  url: 'https://ipexbblsforkjwjoarmw.supabase.co',
  key: 'sb_publishable_MjM1bvIXRvYXVhZYVYkvWw_P5Ygh00l', // publishable key: safe in public code
};
