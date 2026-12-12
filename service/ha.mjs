// Shared between the phone picker and TV settings.
export function normalizeDashboards(raw) {
  const list = [{ url_path: null, title: 'Overview' }];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item.url_path !== 'string' || !item.url_path.trim()) continue;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      list.push({ url_path: item.url_path, title: title || item.url_path });
    }
  }
  return list;
}

export function toWebSocketUrl(base) {
  const url = new URL(base);
  if (url.protocol === 'http:') url.protocol = 'ws:';
  else if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (!['ws:', 'wss:'].includes(url.protocol))
    throw new Error('Unsupported Home Assistant protocol.');
  url.pathname = url.pathname.replace(/\/+$/, '') + '/api/websocket';
  url.search = '';
  url.hash = '';
  return url.toString();
}
