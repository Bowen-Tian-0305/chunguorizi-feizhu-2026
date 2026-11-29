import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {citySource} from '../public/food-source-links.js';
import {foodSourceRules} from '../public/food-source-rules.js';

const read = name => JSON.parse(readFileSync(new URL('../'+name,import.meta.url)));
const overrides = read('scripts/food-source-overrides.json');
const normalize = value => {
  const url = new URL(value);
  url.searchParams.sort();
  return url.hostname.replace(/\.+$/,'').replace(/^www\./,'') + url.pathname.replace(/\/$/,'') + url.search;
};
const retired = new Set([...overrides.unavailable,...Object.keys(overrides.replacements)].map(normalize));
const retiredDomain = value => {
  const host = new URL(value).hostname.replace(/\.+$/,'');
  return overrides.unavailable_domains.some(domain=>host===domain || host.endsWith('.'+domain));
};
function checkLinks(node) {
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if ((key === 'url' || key.endsWith('_url')) && typeof value === 'string' && /^https?:\/\//i.test(value.trim()))
      assert.ok(!retiredDomain(value) && !retired.has(normalize(value)), 'retired link remains clickable: ' + value);
    if (value && typeof value === 'object') checkLinks(value);
  }
}

test('reviewed dead links stay out of evidence, rankings and the browser dining snapshot', () => {
  for (const folder of ['data','public']) {
    const files = readdirSync(new URL('../'+folder+'/',import.meta.url)).filter(file=>file.endsWith('.json'));
    for (const file of files) checkLinks(read(folder+'/'+file));
  }
  const evidence = read('data/evidence.json');
  const source = id => evidence.sources.find(item=>item.source_id===id);
  assert.equal(source('CS004').url,'https://hznews.hangzhou.com.cn/chengshi/content/2022-09/28/content_8363524.htm');
  assert.match(source('CS004').title,/经典杭州名菜打擂台/);
  assert.equal(source('CS004').retrieved_at,'2026-11-29');
  assert.equal(evidence.hangzhou_food_guide.filter(item=>item.source_ids==='CS004').length,10);
  assert.match(source('CS005').url,/content_7184839_2\.htm$/);
  for (const id of ['CS001','CS002']) {
    assert.equal(source(id).access_status,'unavailable');
    assert.equal(source(id).url,'');
    assert.ok(source(id).title && source(id).retrieved_at);
  }
  for (const file of ['data/ranking.json','public/city-dining.json']) {
    const data = read(file);
    const disabled = (data.ranked||data.venues).flatMap(row=>row.sources).filter(s=>s.access_status==='unavailable');
    assert.ok(disabled.length >= 12,file);
    assert.ok(disabled.every(s=>!s.url && s.title && s.retrieved_at));
  }
});

test('citySource keeps the historical title and date but emits no empty or unsafe anchor', () => {
  for (const url of ['', '#', null, 'not a link', 'javascript:alert(1)', '/local', 'https://user:pass@example.test/']) {
    const html = citySource([{url,title:'旧出处 <示例>',retrieved_at:'2026-10-11'}]);
    assert.match(html,/历史公开资料.*旧出处 &lt;示例&gt;.*2026-10-11.*原外链不可访问/);
    assert.doesNotMatch(html,/<a\b|href=/);
  }
  const html = citySource([{url:'https://example.test/dead',title:'失效',access_status:'unavailable'},
    {url:'https://example.test/safe?a=1&b=2',title:'有效'}]);
  assert.doesNotMatch(html,/example\.test\/dead|href="#"/);
  assert.match(html,/href="https:\/\/example\.test\/safe\?a=1&amp;b=2"/);
  assert.equal(citySource([]),'');
});


test('the browser blocks retired domains and all registered dead URLs even in stale data', () => {
  assert.deepEqual(foodSourceRules.domains,overrides.unavailable_domains);
  assert.deepEqual(foodSourceRules.urls,[...overrides.unavailable,...Object.keys(overrides.replacements)]);
  const staleUrls = [
    ...foodSourceRules.urls,
    ...foodSourceRules.domains.flatMap(domain=>[
      'https://'+domain,
      'http://www.'+domain+'/nationalstoremap/info.aspx?itemid=9999',
      'https://store.'+domain+'./archive',
    ]),
    'https://map.360.cn/shenghuo/detail?src=pc_shenbian&pguid=7bb44b5dcae6eb47'
  ];
  for (const url of staleUrls) {
    const html = citySource([{url,title:'旧门店资料',retrieved_at:'2026-10-11'}]);
    assert.doesNotMatch(html,/<a\b|href=/,url);
    assert.match(html,/旧门店资料.*2026-10-11.*原外链不可访问/);
  }
  assert.match(citySource([{url:'https://waipojia.com.example.test/menu',title:'其他域名'}]),/<a\b/);
});
