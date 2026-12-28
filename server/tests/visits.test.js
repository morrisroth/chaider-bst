import { describe, it, expect } from 'vitest';
const V = require('../lib/visits');

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

describe('isBot', () => {
  it('lets real browsers through', () => {
    expect(V.isBot(CHROME)).toBe(false);
    expect(V.isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')).toBe(false);
  });
  it('rejects crawlers, scripts, headless and empty agents', () => {
    for (const ua of ['', 'curl/8.0', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'python-requests/2.31',
      'Mozilla/5.0 HeadlessChrome/120.0 Safari/537.36', 'WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1']) {
      expect(V.isBot(ua)).toBe(true);
    }
  });
});

describe('sourceOf', () => {
  it('labels common sources', () => {
    expect(V.sourceOf('', 'chaiderbesht.org.il')).toBe('ישיר');
    expect(V.sourceOf('https://www.google.co.il/', 'chaiderbesht.org.il')).toBe('Google');
    expect(V.sourceOf('https://l.facebook.com/x', 'chaiderbesht.org.il')).toBe('Facebook');
    expect(V.sourceOf('https://chaiderbesht.org.il/about', 'chaiderbesht.org.il')).toBe(null);
    expect(V.sourceOf('https://www.chaiderbesht.org.il/', 'chaiderbesht.org.il')).toBe(null);
  });
});

describe('record', () => {
  it('counts each person once a day but every page view', () => {
    let data = [];
    data = V.record(data, { day: '2026-12-28', id: 'a', page: '/', source: 'Google' });
    data = V.record(data, { day: '2026-12-28', id: 'a', page: '/about', source: null });
    data = V.record(data, { day: '2026-12-28', id: 'b', page: '/', source: 'ישיר' });
    const d = data.days['2026-12-28'];
    expect(d.u).toBe(2);
    expect(d.pv).toBe(3);
    expect(d.pages).toEqual({ '/': 2, '/about': 1 });
    expect(d.src).toEqual({ Google: 1, 'ישיר': 1 });
  });
  it('keeps visitor ids for today only', () => {
    let data = V.record({}, { day: '2026-12-27', id: 'a', page: '/', source: 'ישיר' });
    data = V.record(data, { day: '2026-12-28', id: 'a', page: '/', source: 'ישיר' });
    expect(data.today).toEqual({ day: '2026-12-28', ids: ['a'] });
    expect(data.days['2026-12-27'].u).toBe(1);
    expect(data.days['2026-12-28'].u).toBe(1);
  });
});

describe('visitorId', () => {
  it('changes from day to day and never contains the IP', () => {
    const a = V.visitorId('s', '2026-12-27', '1.2.3.4', CHROME);
    const b = V.visitorId('s', '2026-12-28', '1.2.3.4', CHROME);
    expect(a).not.toBe(b);
    expect(a).not.toContain('1.2.3.4');
  });
});

describe('summarize', () => {
  it('adds up today, 7 days, 30 days and all time', () => {
    const data = { days: {
      '2026-10-01': { u: 5, pv: 9, pages: {}, src: {} },
      '2026-12-20': { u: 3, pv: 4, pages: { '/': 3 }, src: { Google: 3 } },
      '2026-12-28': { u: 2, pv: 6, pages: { '/': 1, '/register': 5 }, src: { 'ישיר': 2 } },
    } };
    const s = V.summarize(data, '2026-12-28');
    expect(s).toMatchObject({ since: '2026-10-01', today: 2, week: 2, month: 5, total: 10, views30: 10 });
    expect(s.series).toHaveLength(30);
    expect(s.series[29]).toEqual({ day: '2026-12-28', visitors: 2, views: 6 });
    expect(s.pages[0]).toEqual({ name: '/register', count: 5 });
    expect(s.sources.map(x => x.name)).toEqual(['Google', 'ישיר']);
  });
  it('handles no data yet', () => {
    const s = V.summarize([], '2026-12-28');
    expect(s).toMatchObject({ since: null, today: 0, total: 0, pages: [], sources: [] });
  });
});
