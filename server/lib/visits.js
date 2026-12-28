// Visitor statistics — counts real people only.
//
// A visit is recorded only when the page itself reports it from the browser
// (site.js), after the person scrolled, clicked, touched, typed or kept the
// page open for a few seconds. Crawlers and scanners that just download the
// HTML never run that code, and the server also rejects self-declared bots.
//
// Privacy: no cookies, and no IP address is stored. A visitor is told apart
// only by a hash of (secret + date + IP + browser), which changes every day,
// so nobody can be followed from one day to the next. The list of hashes is
// kept for today only; older days keep just the numbers.
const crypto = require('crypto');

const TZ = 'Asia/Jerusalem';
const PAGES = ['/', '/about', '/news', '/gallery', '/contact', '/register', '/privacy', '/accessibility'];

const BOT_UA = /bot|crawl|spider|slurp|curl|wget|python|java\/|okhttp|scrapy|headless|phantom|selenium|puppeteer|playwright|censys|shodan|masscan|nmap|zgrab|go-http-client|libwww|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|telegram|discord|slack|semrush|ahrefs|preview|validator/i;

function dayKey(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
}

function isBot(ua) {
  return !ua || ua.length < 20 || BOT_UA.test(ua);
}

function visitorId(secret, day, ip, ua) {
  return crypto.createHash('sha256').update(`${secret}|${day}|${ip}|${ua}`).digest('hex').slice(0, 16);
}

// Where the visitor came from, as a short label (null = a link inside the site)
function sourceOf(referrer, siteHost) {
  let host;
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { return 'ישיר'; }
  if (!host) return 'ישיר';
  host = host.replace(/^www\./, '');
  if (siteHost && host === siteHost.replace(/^www\./, '')) return null;
  if (/(^|\.)google\./.test(host)) return 'Google';
  if (/whatsapp|^wa\.me$|^l\.wl\.co$/.test(host)) return 'WhatsApp';
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)) return 'Facebook';
  if (/instagram\.com$/.test(host)) return 'Instagram';
  if (/(^|\.)bing\.com$/.test(host)) return 'Bing';
  if (/(^|\.)t\.co$|twitter\.com$|x\.com$/.test(host)) return 'X';
  return host.slice(0, 60);
}

// Adds one qualified page view to the data (mutates and returns it)
function record(data, { day, id, page, source }) {
  data = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  data.days = data.days || {};
  const d = data.days[day] = data.days[day] || { u: 0, pv: 0, pages: {}, src: {} };
  // Today's hashes only: drop the lists of earlier days
  if (!data.today || data.today.day !== day) data.today = { day, ids: [] };
  d.pv++;
  d.pages[page] = (d.pages[page] || 0) + 1;
  if (!data.today.ids.includes(id)) {
    data.today.ids.push(id);
    d.u++;
    // A visitor's source is where they entered the site from
    const s = source === null ? 'ישיר' : source;
    d.src[s] = (d.src[s] || 0) + 1;
  }
  return data;
}

function addDays(day, n) {
  const t = new Date(day + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

// Numbers for the dashboard
function summarize(data, today = dayKey()) {
  const days = (data && data.days) || {};
  const keys = Object.keys(days).sort();
  const sumRange = (from, to, f) => keys.filter(k => k >= from && k <= to).reduce((s, k) => s + f(days[k]), 0);
  const series = [];
  for (let i = 29; i >= 0; i--) {
    const k = addDays(today, -i);
    series.push({ day: k, visitors: days[k]?.u || 0, views: days[k]?.pv || 0 });
  }
  const from30 = addDays(today, -29);
  const merge = field => {
    const out = {};
    keys.filter(k => k >= from30 && k <= today).forEach(k => {
      for (const [name, n] of Object.entries(days[k][field] || {})) out[name] = (out[name] || 0) + n;
    });
    return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }));
  };
  return {
    since: keys[0] || null,
    today: days[today]?.u || 0,
    week: sumRange(addDays(today, -6), today, d => d.u),
    month: sumRange(from30, today, d => d.u),
    total: keys.reduce((s, k) => s + days[k].u, 0),
    views30: sumRange(from30, today, d => d.pv),
    series,
    pages: merge('pages'),
    sources: merge('src'),
  };
}

module.exports = { PAGES, dayKey, isBot, visitorId, sourceOf, record, summarize, addDays };
