/* Gawi design proposal config. Read by common.js. */
window.PX_CONFIG = {
  title: 'Gawi · Design proposal',
  storeKey: 'gawi2',
  groups: { d: 'Direction', s: 'Screens' },
  // Accent presets (more unlock as rewards). Bright and flat, no purple.
  accents: [
    { name: 'Ember', hex: '#C8452B' },
    { name: 'Moss', hex: '#3E8948' },
    { name: 'Sea', hex: '#1B6FA8' },
    { name: 'Berry', hex: '#A22633' },
    { name: 'Amber', hex: '#E8952A' },
  ],
  pages: [
    { id: 'index', file: 'index.html', title: 'Start here', group: 'start' },
    { id: 'directions', file: 'directions.html', title: 'Directions (A chosen)', group: 'd' },
    { id: 'foundations', file: 'foundations.html', title: 'Foundations & components', group: 'd' },
    { id: 'brand', file: 'brand.html', title: 'Icon & sign-in (choose)', group: 'd' },
    { id: 'pixel', file: 'pixel-today.html', title: 'Cozy pixel (archived)', group: 'd' },
    { id: 'today', file: 'today.html', title: 'Today', group: 's' },
    { id: 'progress', file: 'progress.html', title: 'Progress', group: 's' },
    { id: 'review', file: 'review.html', title: 'Review & year in review', group: 's' },
    { id: 'trackers', file: 'trackers.html', title: 'Trackers & skills', group: 's' },
    { id: 'food', file: 'food.html', title: 'Food', group: 's' },
    { id: 'goals', file: 'goals.html', title: 'Year goals', group: 's' },
    { id: 'tasks', file: 'tasks.html', title: 'Tasks', group: 's' },
    { id: 'calendar', file: 'calendar.html', title: 'Calendar', group: 's' },
    { id: 'money', file: 'money.html', title: 'Money', group: 's' },
    { id: 'notes', file: 'notes.html', title: 'Notes', group: 's' },
    { id: 'locked', file: 'locked-notes.html', title: 'Locked notes (new)', group: 's' },
    { id: 'diary', file: 'diary.html', title: 'Diary', group: 's' },
    { id: 'fingerprint-lock', file: 'fingerprint-lock.html', title: 'Fingerprint & Diary lock (new)', group: 's' },
    { id: 'tasks-review', file: 'tasks-review.html', title: 'Tasks spacing & Review empty (new)', group: 's' },
  { id: 'writing', file: 'writing.html', title: 'Notes & Diary full width (new)', group: 's' },
    { id: 'settings', file: 'settings.html', title: 'Settings', group: 's' },
  ],

};
