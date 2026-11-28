export type AppRoute =
  | '/'
  | '/ai-monitoring'
  | '/species'
  | '/conservation'
  | '/dashboard';

const VALID_ROUTES = new Set<AppRoute>([
  '/',
  '/ai-monitoring',
  '/species',
  '/conservation',
  '/dashboard',
]);

export function normalizePathname(pathname: string): string {
  if (!pathname) return '/';
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function resolveRoute(pathname: string, search = ''): AppRoute {
  const params = new URLSearchParams(search);
  const normalized = normalizePathname(pathname);

  if (normalized === '/' && params.get('autostart') === '1') {
    return '/dashboard';
  }

  if (VALID_ROUTES.has(normalized as AppRoute)) {
    return normalized as AppRoute;
  }

  return '/';
}

export function getPageTitle(route: AppRoute): string {
  switch (route) {
    case '/ai-monitoring':
      return 'AI Wildlife Intelligence — WildGuard AI';
    case '/species':
      return 'Species Field Stories — WildGuard AI';
    case '/conservation':
      return 'Conservation Mission — WildGuard AI';
    case '/dashboard':
      return 'Live Camera Observatory — WildGuard AI';
    case '/':
    default:
      return 'WildGuard AI — Where Technology Protects the Wild';
  }
}
