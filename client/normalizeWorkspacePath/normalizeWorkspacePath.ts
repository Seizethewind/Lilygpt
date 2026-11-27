export function normalizeWorkspacePath(rawPath: string): string {
  const cleaned = rawPath.replace(/\0/g, '').trim().replace(/^\/+/, '');
  const withoutPrefix = cleaned.startsWith('workspace/')
    ? cleaned.slice('workspace/'.length)
    : cleaned;

  const segments = withoutPrefix.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('Virtual file path cannot be empty.');
  }

  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.includes('\\')) {
      throw new Error(`Invalid path segment "${segment}" outside /workspace.`);
    }
  }

  return `/workspace/${segments.join('/')}`;
}
