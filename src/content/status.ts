// Development status of a game (owner request 2026-12-20: many fine-grained states, colours organised by phase).
// Each status belongs to one phase; a phase has one colour family, and the badge shade inside it gets darker as the
// work advances. Labels live in i18n (`status.<id>`, `status.group.<group>`, `status.desc.<id>`).

export const STATUS_GROUPS = ['idea', 'development', 'testing', 'release', 'live', 'halted'] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

export const GAME_STATUSES = [
  // idea / planning — violet
  'concept', 'planned', 'pre_production',
  // development — blue
  'prototype', 'in_development', 'alpha', 'content_complete',
  // testing — teal
  'beta', 'closed_test', 'open_test',
  // release preparation — amber
  'upcoming', 'release_candidate', 'early_access',
  // live — green
  'released', 'live_updating', 'maintenance',
  // halted / ended — red to grey
  'on_hold', 'paused', 'delayed', 'rework', 'halted', 'cancelled', 'service_ended', 'archived',
] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export const STATUS_GROUP: Record<GameStatus, StatusGroup> = {
  concept: 'idea', planned: 'idea', pre_production: 'idea',
  prototype: 'development', in_development: 'development', alpha: 'development', content_complete: 'development',
  beta: 'testing', closed_test: 'testing', open_test: 'testing',
  upcoming: 'release', release_candidate: 'release', early_access: 'release',
  released: 'live', live_updating: 'live', maintenance: 'live',
  on_hold: 'halted', paused: 'halted', delayed: 'halted', rework: 'halted', halted: 'halted', cancelled: 'halted', service_ended: 'halted', archived: 'halted',
};

/** statuses in which a public play URL may be shown (players can actually play something) */
export const PLAYABLE: ReadonlySet<GameStatus> = new Set(['open_test', 'early_access', 'released', 'live_updating', 'maintenance']);

/**
 * Badge colours (light background + dark text, WCAG AA ≥ 4.5:1 checked in tests/unit/contrast.test.ts).
 * Within a group the background deepens a little with progress so neighbouring states stay distinguishable.
 */
export const STATUS_COLORS: Record<GameStatus, { bg: string; fg: string; border: string }> = {
  concept:          { bg: '#f3efff', fg: '#3b2a7a', border: '#c9bdf5' },
  planned:          { bg: '#e9e1ff', fg: '#3b2a7a', border: '#b7a6f0' },
  pre_production:   { bg: '#ddd1ff', fg: '#33236e', border: '#a08ce8' },
  prototype:        { bg: '#e6f1ff', fg: '#0b3f7a', border: '#a9cbf2' },
  in_development:   { bg: '#d6e8ff', fg: '#0b3f7a', border: '#8db8ec' },
  alpha:            { bg: '#c6deff', fg: '#0a376b', border: '#74a6e4' },
  content_complete: { bg: '#b6d4ff', fg: '#08305e', border: '#5c95dc' },
  beta:             { bg: '#d8f5f3', fg: '#0a4f4a', border: '#8fd8d0' },
  closed_test:      { bg: '#c5efeb', fg: '#0a4a45', border: '#6dcbc1' },
  open_test:        { bg: '#b0e8e2', fg: '#084540', border: '#4dbdb1' },
  upcoming:         { bg: '#ffeed2', fg: '#6a3b00', border: '#f0c27a' },
  release_candidate:{ bg: '#ffe3b5', fg: '#633600', border: '#eaad52' },
  early_access:     { bg: '#ffd79a', fg: '#5a3100', border: '#e39a30' },
  released:         { bg: '#d7f5df', fg: '#0c5a25', border: '#8ed9a3' },
  live_updating:    { bg: '#c4efd0', fg: '#0b5321', border: '#6dcc89' },
  maintenance:      { bg: '#fff6c2', fg: '#5a4300', border: '#e6cf5c' },
  on_hold:          { bg: '#ffe4dc', fg: '#7a2a12', border: '#f0a891' },
  paused:           { bg: '#ffdcd6', fg: '#7a1d12', border: '#ee9a8c' },
  delayed:          { bg: '#ffe0e9', fg: '#7a1236', border: '#f09ab5' },
  rework:           { bg: '#fbe2f5', fg: '#6e1660', border: '#e39fd4' },
  halted:           { bg: '#e3e5e9', fg: '#2f3640', border: '#a9b0bb' },
  cancelled:        { bg: '#f6d4d4', fg: '#6b0f0f', border: '#d98080' },
  service_ended:    { bg: '#e7e7e7', fg: '#333333', border: '#b5b5b5' },
  archived:         { bg: '#efeae2', fg: '#4a3f30', border: '#c5b9a6' },
};

export const isGameStatus = (s: unknown): s is GameStatus => typeof s === 'string' && (GAME_STATUSES as readonly string[]).includes(s);
