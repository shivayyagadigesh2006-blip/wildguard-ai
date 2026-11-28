const configuredApiBaseUrl = import.meta.env?.VITE_API_BASE_URL ?? '';

export function apiUrl(path: string, baseUrl = configuredApiBaseUrl): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBaseUrl}${normalizedPath}`;
}
