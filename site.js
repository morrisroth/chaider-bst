/* Dynamic content loader for public pages */
(function() {
  const API = '/api';

  async function get(path) {
    try { const r = await fetch(API + path); return r.ok ? r.json() : null; } catch { return null; }
  }

  function fmtDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('he-IL', { day:'2-digit', month:'2-digit', year:'numeric' });
  }

  // Small preview of an uploaded photo/video: /uploads/x.jpg -> /thumbs/x.jpg.jpg
  function thumbOf(url) {
    return /^\/uploads\/[\w-]+\.\w+$/.test(url || '') ? '/thumbs/' + url.slice(9) + '.jpg' : url;
  }

  function esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  // URLs that end up in CSS url(...) or element properties: only plain site
  // paths or http(s) addresses, never anything that could close the url(...)
  // or the style attribute (quotes, parentheses, backslashes, whitespace).
  function safeUrl(u) {
    u = String(u || '');
    return /^(\/(?!\/)|https?:\/\/)[^"'()\\\s<>]*$/.test(u) ? u : '';
  }

  // Inject an image into a blob shape div (keeps overflow:hidden clip)
  function injectBlobImg(blob, url) {
    if (!blob || !url) return;
    // Remove placeholder caption
    blob.querySelector('.ph-cap')?.remove();
    blob.querySelector('.blob-cap')?.remove();
    // Remove any previously injected img
    blob.querySelector('img.blob-injected')?.remove();
    // Insert absolutely-positioned img — clipped by the blob's overflow:hidden
    const img = document.createElement('img');
    img.src = safeUrl(url);
    img.className = 'blob-injected';
    img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;border-radius:inherit;';
    blob.style.position = 'relative';
    blob.style.background = 'transparent';
    blob.prepend(img);
  }

  // ── Apply settings to DOM ──
  function applySettings(s) {
    if (!s) return;

    // Logo
    if (safeUrl(s.logo_url)) {
      document.querySelectorAll('.logo-mark').forEach(mark => {
        mark.innerHTML = `<img src="${esc(safeUrl(s.logo_url))}" alt="לוגו" style="width:100%;height:100%;object-fit:contain;border-radius:inherit;padding:4px" />`;
        mark.style.background = '#fff';
        mark.style.boxShadow = '0 4px 14px rgba(14,58,70,.15)';
      });
    }

    // Hero title
    const h1 = document.querySelector('.hero h1');
    if (h1 && s.hero_title) h1.innerHTML = s.hero_title;

    // Hero subtitle
    const lead = document.querySelector('.hero-lead');
    // pre-line: keep the line breaks and blank lines typed in the admin panel
    if (lead && s.hero_subtitle) { lead.textContent = s.hero_subtitle.trim(); lead.style.whiteSpace = 'pre-line'; }

    // Hero background — the promo video, with the hero image as poster/fallback
    const heroMedia = document.querySelector('.hero-media');
    if (heroMedia) {
      if (safeUrl(s.hero_image)) heroMedia.style.backgroundImage = `url("${safeUrl(s.hero_image)}")`;
      const v = heroMedia.querySelector('video');
      if (v && s.hero_video && v.dataset.src !== s.hero_video) {
        v.dataset.src = s.hero_video;
        if (safeUrl(s.hero_image)) v.poster = safeUrl(s.hero_image);
        v.src = safeUrl(s.hero_video);
        // Respect reduced-motion: show the poster frame, don't loop the video
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          v.autoplay = true;
          v.play().catch(() => {});
        }
      } else if (v && !s.hero_video && v.dataset.src) {
        v.removeAttribute('src'); delete v.dataset.src; v.load();
      }
    }

    // About text — homepage "מי אנחנו" section only (about.html has its own copy)
    if (s.about_text && document.querySelector('.hero')) {
      const prosePs = document.querySelectorAll('.prose p');
      if (prosePs.length) { prosePs[0].textContent = s.about_text.trim(); prosePs[0].style.whiteSpace = 'pre-line'; }
    }

    // About image — about section on homepage AND about.html page
    if (s.about_image) injectBlobImg(document.querySelector('.blob-soft'), s.about_image);

    // Contact page image (blob-soft.cool) — setting kept its old approach_image name
    if (s.approach_image) injectBlobImg(document.querySelector('.blob-soft.cool'), s.approach_image);

    // Phone links
    if (s.phone) {
      // data-fixed marks numbers that aren't the main phone (e.g. the office landline)
      document.querySelectorAll('a[href^="tel:"]:not([data-fixed])').forEach(a => {
        a.href = `tel:${s.phone}`;
        if (a.textContent.match(/^0[5-9]/)) a.textContent = s.phone;
      });
      // WhatsApp link
      const phone = s.phone.replace(/\D/g, '').replace(/^0/, '972');
      document.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => {
        a.href = `https://wa.me/${phone}`;
      });
    }

    // Address
    if (s.address) {
      document.querySelectorAll('a[href*="המנונא"]').forEach(a => a.textContent = s.address);
    }

    // Page title
    if (s.site_name) document.title = `${document.title.split('—')[0].trim()} — ${s.site_name}`;
  }

  // ── Settings loader — uses server-injected data first, then refreshes from API ──
  async function loadSettings() {
    // window.__BST__ is injected by the server into every HTML page — instant, no API call
    if (window.__BST__) {
      applySettings(window.__BST__);
      // Refresh silently in background so updated settings appear on next interaction
      get('/settings').then(fresh => { if (fresh) applySettings(fresh); });
      return;
    }
    // Fallback for any case server didn't inject (shouldn't happen in production)
    const s = await get('/settings');
    applySettings(s);
  }

  // ── Home page: featured news grid ──
  async function loadFeaturedPosts() {
    const grid = document.getElementById('newsGrid');
    if (!grid) return;
    const posts = window.__BST_POSTS__ || await get('/posts');
    // Background refresh
    if (window.__BST_POSTS__) get('/posts').then(fresh => { if (fresh) renderFeatured(grid, fresh); });
    renderFeatured(grid, posts || []);
  }

  function renderFeatured(grid, posts) {
    // No posts yet: keep the whole "מהנעשה והנשמע" section hidden
    const section = document.getElementById('newsSection');
    if (section) section.hidden = !posts.length;
    if (!posts.length) { grid.innerHTML = ''; return; }
    const featured = posts.filter(p => p.featured).slice(0, 3);
    const toShow = featured.length ? featured : posts.slice(0, 3);

    grid.innerHTML = toShow.map(p => `
      <article class="post">
        <div class="post-img${p.image ? '' : ''}" style="${safeUrl(p.image) ? `background-image:url('${safeUrl(p.image)}');background-size:cover;background-position:center;min-height:180px` : ''}">
        </div>
        <div class="post-body">
          <div class="post-meta"><span class="post-tag">${esc(p.category)}</span><span>${fmtDate(p.date)}</span></div>
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.excerpt)}</p>
          <a class="post-link" href="news">קרא עוד <span aria-hidden="true">←</span></a>
        </div>
      </article>`).join('');
  }

  // ── News page: full list + category filter + article modal ──
  async function loadAllPosts() {
    const grid = document.getElementById('allNewsGrid');
    const filterBar = document.getElementById('newsFilter');
    if (!grid) return;

    const posts = window.__BST_POSTS__ || await get('/posts');
    if (!posts) return;
    if (window.__BST_POSTS__) get('/posts').then(fresh => { if (fresh) { window.__BST_POSTS__ = fresh; } });
    if (!posts.length) {
      grid.innerHTML = '<p style="text-align:center;color:var(--muted);padding:40px;grid-column:1/-1">אין פרסומים עדיין</p>';
      return;
    }

    // Unique categories
    const cats = ['הכל', ...new Set(posts.map(p => p.category).filter(Boolean))];
    let active = 'הכל';

    function renderGrid(list) {
      if (!list.length) {
        grid.innerHTML = '<p style="text-align:center;color:var(--muted);padding:40px;grid-column:1/-1">אין פרסומים בקטגוריה זו</p>';
        return;
      }
      grid.innerHTML = list.map(p => `
        <article class="post" style="cursor:pointer" tabindex="0" role="button" aria-label="קרא את הכתבה: ${esc(p.title)}" data-post-id="${esc(p.id)}">
          <div class="post-img" style="${safeUrl(p.image) ? `background-image:url('${safeUrl(p.image)}');background-size:cover;background-position:center;min-height:180px` : ''}">
          </div>
          <div class="post-body">
            <div class="post-meta"><span class="post-tag">${esc(p.category)}</span><span>${fmtDate(p.date)}</span></div>
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.excerpt)}</p>
            <span class="post-link">קרא עוד <span aria-hidden="true">←</span></span>
          </div>
        </article>`).join('');
    }

    function renderFilter() {
      if (!filterBar) return;
      filterBar.innerHTML = cats.map(c =>
        `<button class="nf-pill${c === active ? ' nf-active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`
      ).join('');
    }

    // Filter pill clicks
    if (filterBar) {
      filterBar.addEventListener('click', e => {
        const btn = e.target.closest('.nf-pill');
        if (!btn) return;
        active = btn.dataset.cat;
        filterBar.querySelectorAll('.nf-pill').forEach(b =>
          b.classList.toggle('nf-active', b.dataset.cat === active)
        );
        renderGrid(active === 'הכל' ? posts : posts.filter(p => p.category === active));
      });
    }

    // Card click / Enter → open modal
    grid.addEventListener('click', e => {
      const card = e.target.closest('[data-post-id]');
      if (card) openPost(card.dataset.postId);
    });
    grid.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('[data-post-id]');
        if (card) { e.preventDefault(); openPost(card.dataset.postId); }
      }
    });

    renderFilter();
    renderGrid(posts);
  }

  // ── Article modal ──
  let _lastFocused = null;
  window.openPost = async function(id) {
    const modal = document.getElementById('postModal');
    const content = document.getElementById('postModalContent');
    if (!modal || !content) return;
    _lastFocused = document.activeElement;
    content.innerHTML = '<div style="padding:64px;text-align:center;color:var(--muted)">טוען…</div>';
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    const closeBtn = document.getElementById('pmClose');
    if (closeBtn) setTimeout(() => closeBtn.focus(), 50);
    const post = await get('/posts/' + id);
    if (!post) {
      content.innerHTML = '<div style="padding:64px;text-align:center;color:var(--muted)">שגיאה בטעינה</div>';
      return;
    }
    content.innerHTML =
      (post.image ? `<img class="pm-img" src="${esc(post.image)}" alt="${esc(post.title)}" />` : '') +
      `<div class="pm-body">
        <div class="pm-meta">
          <span class="post-tag">${esc(post.category)}</span>
          <span style="font-size:13px;color:var(--muted)">${fmtDate(post.date)}</span>
        </div>
        <div class="pm-title">${esc(post.title)}</div>
        <div class="pm-content">${esc(post.content || post.excerpt)}</div>
      </div>`;
  };

  window.closePost = function() {
    const modal = document.getElementById('postModal');
    if (modal) modal.style.display = 'none';
    document.body.style.overflow = '';
    if (_lastFocused) { _lastFocused.focus(); _lastFocused = null; }
  };

  // ── Gallery page: dynamic grid + lightbox ──
  async function loadGallery() {
    const grid = document.getElementById('galleryDynamic');
    if (!grid) return;
    const items = window.__BST_GALLERY__ || await get('/gallery');
    if (!items || !items.length) return;
    // Background refresh of gallery
    if (window.__BST_GALLERY__) get('/gallery').then(fresh => { if (fresh?.length) renderGalleryGrid(grid, fresh); });

    renderGalleryGrid(grid, items);
    initGalleryLightbox();
  }

  // ── About page: photo collage beside the curriculum, taken from the gallery ──
  async function loadCurriculumPhotos() {
    const box = document.getElementById('currPhotos');
    if (!box) return;
    const items = (window.__BST_GALLERY__ || await get('/gallery') || []).filter(i => i.type !== 'video' && i.image);
    // Photos chosen in admin → הגדרות האתר → תמונות תוכנית הלימודים fill their
    // slots; any empty slot falls back to learning/activity photos, then the rest of the gallery
    const settings = window.__BST__ || await get('/settings') || {};
    const chosen = Array.isArray(settings.curriculum_images) ? settings.curriculum_images : [];
    const picks = [0, 1, 2].map(n => (chosen[n] ? { image: chosen[n] } : null));
    const used = new Set(picks.filter(Boolean).map(p => p.image));
    const fill = item => {
      const n = picks.indexOf(null);
      if (n !== -1 && !used.has(item.image)) { picks[n] = item; used.add(item.image); }
    };
    const preferred = ['לימוד בחברותות', 'פעילות להחדרת אהבת התורה', 'פעילות חברתית'];
    for (const cap of preferred) { const hit = items.find(i => i.caption === cap && !used.has(i.image)); if (hit) fill(hit); }
    for (const i of items) { if (!picks.includes(null)) break; fill(i); }
    const tiles = box.querySelectorAll('.cp');
    if (picks.includes(null)) { box.style.display = 'none'; return; }
    tiles.forEach((t, n) => { const u = safeUrl(thumbOf(picks[n].image)); if (u) t.style.backgroundImage = `url("${u}")`; });
  }

  // Shared gallery items — updated when grid refreshes
  let _galleryItems = [];

  function renderGalleryGrid(grid, items) {
    _galleryItems = items;
    grid.innerHTML = items.map((item, i) => {
      const cls = ['gtile', item.layout === 'wide' ? 'wide' : '', item.layout === 'tall' ? 'tall' : '']
        .filter(Boolean).join(' ');
      const isVideo = item.type === 'video';
      // Tiles show a small preview (see server/lib/thumbs.js); the full photo
      // or video only loads when the tile is opened in the lightbox.
      const thumb = isVideo
        ? `<img src="${esc(thumbOf(item.video))}" alt="${esc(item.caption)}" loading="lazy" decoding="async"
             style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" />
           <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none">
             <svg width="56" height="56" viewBox="0 0 60 60" fill="none">
               <circle cx="30" cy="30" r="30" fill="rgba(255,255,255,.22)"/>
               <polygon points="23,18 47,30 23,42" fill="#fff"/>
             </svg>
           </div>`
        : `<img src="${esc(thumbOf(item.image))}" alt="${esc(item.caption)}"
              style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" loading="lazy" decoding="async" />`;
      return `<div class="${cls}" style="position:relative;cursor:pointer" onclick="glbOpen(${i})">
        ${thumb}
        ${item.caption ? `<span class="glabel">${esc(item.caption)}</span>` : ''}
      </div>`;
    }).join('');
  }

  // ── Gallery lightbox (initialized once) ──
  let _lbCur = 0, _lbReady = false;
  function initGalleryLightbox() {
    if (_lbReady) return;
    const lb    = document.getElementById('glb');
    const media = document.getElementById('glbMedia');
    const cap   = document.getElementById('glbCaption');
    const ctr   = document.getElementById('glbCounter');
    if (!lb) return;
    _lbReady = true;

    function lbRender() {
      const item = _galleryItems[_lbCur];
      if (!item) return;
      const oldV = media.querySelector('video'); if (oldV) { oldV.pause(); oldV.src = ''; }
      if (item.type === 'video') {
        media.innerHTML = `<video src="${esc(item.video)}" controls autoplay playsinline
          style="max-width:100%;max-height:80vh;border-radius:14px;outline:none;display:block"></video>`;
      } else {
        media.innerHTML = `<img src="${esc(item.image)}" alt="${esc(item.caption)}"
          style="max-width:100%;max-height:80vh;object-fit:contain;border-radius:14px;display:block" />`;
      }
      cap.textContent = item.caption || '';
      ctr.textContent = _galleryItems.length > 1 ? `${_lbCur + 1} / ${_galleryItems.length}` : '';
      const showNav = _galleryItems.length > 1;
      document.getElementById('glbPrev').style.display = showNav ? 'flex' : 'none';
      document.getElementById('glbNext').style.display = showNav ? 'flex' : 'none';
    }

    window.glbOpen = function(idx) { _lbCur = idx; lbRender(); lb.style.display = 'flex'; document.body.style.overflow = 'hidden'; };
    function lbClose() { lb.style.display = 'none'; document.body.style.overflow = ''; const v = media.querySelector('video'); if (v) { v.pause(); v.src = ''; } }
    function lbNav(dir) { const v = media.querySelector('video'); if (v) { v.pause(); v.src = ''; } _lbCur = (_lbCur + dir + _galleryItems.length) % _galleryItems.length; lbRender(); }

    document.getElementById('glbClose').onclick = lbClose;
    document.getElementById('glbPrev').onclick  = () => lbNav(-1);
    document.getElementById('glbNext').onclick  = () => lbNav(1);
    lb.addEventListener('click', e => { if (e.target === lb) lbClose(); });
    document.addEventListener('keydown', e => {
      if (lb.style.display !== 'flex') return;
      if (e.key === 'Escape')     lbClose();
      if (e.key === 'ArrowRight') lbNav(-1);
      if (e.key === 'ArrowLeft')  lbNav(1);
    });
    let tx = 0;
    lb.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend',   e => { const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) lbNav(dx > 0 ? -1 : 1); });
  }

  // ── Contact form → POST to API (override inline handler) ──
  window.submitContact = async function(e) {
    e.preventDefault();
    const form = document.getElementById('cform');
    if (!form) return false;
    const data = {
      name:    form.querySelector('[name=name]')?.value || '',
      phone:   form.querySelector('[name=phone]')?.value || '',
      email:   form.querySelector('[name=email]')?.value || '',
      subject: form.querySelector('[name=subject]')?.value || '',
      message: form.querySelector('[name=message]')?.value || '',
    };
    try {
      const r = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (r.ok) {
        form.style.display = 'none';
        const s = document.getElementById('csuccess');
        if (s) s.style.display = 'block';
        const m = document.getElementById('csuccessMail');
        if (m && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) m.style.display = 'block';
      }
    } catch {}
    return false;
  };

  // ── Mobile hamburger (JS toggle — reliable across all browsers) ──
  function initMobileNav() {
    const toggle = document.getElementById('navtoggle');
    const nav    = document.querySelector('.site-nav');
    const burger = document.querySelector('.nav-burger');
    if (!toggle || !nav) return;

    function setOpen(open) {
      nav.style.display = open ? 'block' : '';
      toggle.checked = open;
      if (burger) burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    toggle.addEventListener('change', () => setOpen(toggle.checked));

    // Close when any nav link is tapped
    nav.querySelectorAll('a').forEach(a =>
      a.addEventListener('click', () => setOpen(false))
    );

    // Close on outside tap
    document.addEventListener('click', e => {
      if (!nav.contains(e.target) && !burger?.contains(e.target) && e.target !== toggle)
        setOpen(false);
    }, { passive: true });
  }

  // ── Floating הרשמה button — mobile only, above WhatsApp ──
  function injectMobileRegBtn() {
    if (window.innerWidth > 768) return;
    if (location.pathname.includes('register')) return;
    const existing = document.querySelector('.mobile-reg');
    if (existing) return; // already injected
    const a = document.createElement('a');
    a.href      = 'register';
    a.className = 'mobile-reg';
    a.setAttribute('aria-label', 'הרשמה לחיידר');
    a.innerHTML = '<span aria-hidden="true">←</span> הרשמה';
    a.style.display = 'flex';
    document.body.appendChild(a);
  }

  // ── Visitor count (anonymous, no cookies) ──
  // Reported only once a real person is on the page: they scrolled, clicked,
  // touched or typed, or kept the page in view for 6 seconds. Automated
  // browsers and the site's own admins (logged in on this browser) are skipped.
  function trackVisit() {
    try {
      if (navigator.webdriver) return;
      if (/bot|crawl|spider|headless|lighthouse|preview/i.test(navigator.userAgent)) return;
      if (localStorage.getItem('bst_token')) return;
    } catch { return; }
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove'];
    let sent = false, timer = null;
    function send() {
      if (sent) return;
      sent = true;
      clearTimeout(timer);
      events.forEach(e => removeEventListener(e, send, true));
      document.removeEventListener('visibilitychange', onVisibility);
      fetch(API + '/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p: location.pathname, r: document.referrer || '' }),
        keepalive: true
      }).catch(() => {});
    }
    function onVisibility() {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') timer = setTimeout(send, 6000);
    }
    events.forEach(e => addEventListener(e, send, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
  }

  // ── Run ──
  document.addEventListener('DOMContentLoaded', () => {
    trackVisit();
    loadSettings();
    loadFeaturedPosts();
    loadAllPosts();
    loadGallery();
    loadCurriculumPhotos();
    initMobileNav();
    injectMobileRegBtn();

    // "Skip to content": move focus to the main content without adding
    // #main-content to the address bar
    document.querySelectorAll('a.skip-link[href^="#"]').forEach(a => a.addEventListener('click', e => {
      const target = document.getElementById(a.getAttribute('href').slice(1));
      if (!target) return;
      e.preventDefault();
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus();
      target.scrollIntoView();
    }));

    // Modal close: button + backdrop + Escape
    const pmClose = document.getElementById('pmClose');
    const postModal = document.getElementById('postModal');
    if (pmClose) pmClose.addEventListener('click', closePost);
    if (postModal) postModal.addEventListener('click', e => { if (e.target === postModal) closePost(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && postModal?.style.display === 'flex') closePost(); });
  });
})();
