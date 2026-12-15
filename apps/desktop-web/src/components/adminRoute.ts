export type AdminPageSection =
  | 'overview'
  | 'machines'
  | 'settings'
  | 'operations'
  | 'users'
  | 'apps'
  | 'bots'
  | 'skills';

const ALL_SECTIONS: readonly AdminPageSection[] = [
  'overview',
  'machines',
  'settings',
  'operations',
  'users',
  'apps',
  'bots',
  'skills',
];

export function isAdminRoutePath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '/admin' || clean.startsWith('/admin/');
}

export function adminSectionFromPath(pathname: string): AdminPageSection {
  const seg = pathname.replace(/^\/admin\/?/, '').split('/')[0]?.trim().toLowerCase() ?? '';
  if ((ALL_SECTIONS as readonly string[]).includes(seg)) {
    return seg as AdminPageSection;
  }
  return 'overview';
}

export function adminPathForSection(section: AdminPageSection): string {
  return section === 'overview' ? '/admin' : `/admin/${section}`;
}
