import {foodSourceRules} from './food-source-rules.js';

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

const hostname = url => url.hostname.replace(/\.+$/, '');
const sourceKey = url => JSON.stringify([
  hostname(url).replace(/^www\./, ''),
  url.pathname.replace(/\/+$/, ''),
  [...url.searchParams].sort()
]);
const retiredUrls = new Set(foodSourceRules.urls.map(value => sourceKey(new URL(value))));

function sourceUrl(source) {
  if (!source.url || source.access_status === 'unavailable') return '';
  try {
    const url = new URL(source.url);
    const host = hostname(url);
    if (foodSourceRules.domains.some(domain=>host===domain || host.endsWith('.'+domain)) || retiredUrls.has(sourceKey(url))) return '';
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

export function citySource(sources, summary = '信息说明') {
  const seen = new Set();
  const entries = (sources || []).filter(Boolean).flatMap(source => {
    const href = sourceUrl(source);
    const title = source.title || '公开资料';
    const key = href || title;
    if (seen.has(key)) return [];
    seen.add(key);
    const sourceDate = source.published_at || source.retrieved_at;
    const date = sourceDate ? ` · ${escapeHtml(sourceDate.slice(0,10))}` : '';
    const linkLabel = /携程|ctrip|trip\.com/i.test(title) ? '网络公开资料原文' : title;
    return [href
      ? `<div><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)}${date} ↗</a></div>`
      : `<div>历史公开资料：${escapeHtml(title)}${date}（原外链不可访问，请以高德地图和门店当前信息为准）</div>`];
  });
  return entries.length
    ? `<details class="source-detail"><summary>${escapeHtml(summary)}</summary>${entries.join('')}</details>`
    : '';
}
