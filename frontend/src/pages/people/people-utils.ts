import type { KeyboardEvent } from 'react';
import type { Employee } from './people.api';

export type SortKey = 'name' | 'role' | 'groups' | 'status' | 'signIn';
export type Sort = { key: SortKey; direction: 'asc' | 'desc' };

export const SORT_COLUMNS: Array<[SortKey, string]> = [
  ['name', 'Employee'],
  ['role', 'Role'],
  ['groups', 'Groups'],
  ['status', 'Status'],
  ['signIn', 'Sign-in'],
];
const SORT_KEYS = SORT_COLUMNS.map(([key]) => key);

export function parseSort(raw: string): Sort | null {
  const [key, direction] = raw.split('-');
  return SORT_KEYS.includes(key as SortKey) && (direction === 'asc' || direction === 'desc')
    ? { key: key as SortKey, direction }
    : null;
}

export const SIGN_IN_BADGES: Record<Employee['signIn'], string> = {
  'Signed in': 'badge-success',
  Invited: 'badge-primary',
  'Invitation failed': 'badge-danger',
  'Not invited': 'badge-neutral',
};

export type Page<T> = {
  items: T[];
  page: number;
  pages: number;
  from: number;
  to: number;
};

export function paginate<T>(items: T[], requestedPage: number, size: number): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(Math.max(requestedPage, 1), pages);
  const start = (page - 1) * size;
  const visible = items.slice(start, start + size);
  return { items: visible, page, pages, from: items.length ? start + 1 : 0, to: start + visible.length };
}

export function isEmptyDescription(description: string) {
  return description.trim() === '' || description === 'No description provided.';
}

export function onRowKey(event: KeyboardEvent<HTMLTableRowElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (event.target instanceof HTMLElement && event.target.closest('button, a, input, select, textarea')) return;
  event.preventDefault();
  action();
}
