export function getApiBaseUrl(): string {
  return (
    process.env['API_INTERNAL_BASE_URL'] ??
    process.env['NEXT_PUBLIC_API_BASE_URL'] ??
    'http://localhost:4000/api/v1'
  ).replace(/\/+$/, '');
}

export function isDevelopmentFixturesEnabled(): boolean {
  return process.env['NODE_ENV'] === 'development';
}

export function getPublicMapTileUrl(): string {
  const configured = process.env['NEXT_PUBLIC_MAP_TILE_URL']?.trim();
  if (!configured) {
    return 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  }
  if (configured.startsWith('https://') || configured.startsWith('http://localhost')) {
    return configured;
  }
  return 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
}

export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/devices',
): string {
  if (!rawPath) {
    return fallback;
  }
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  return trimmed;
}
