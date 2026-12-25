/*
 * ZGEO public tour — client behaviour.
 *
 * Deliberately dependency-free and network-free: navigation, the bilingual
 * switch, the screenshot lightbox, the product-tour filter and the client-side
 * search all run from local files so the site works from any GitHub Pages
 * sub-path (and from file:// during review).
 *
 * Bilingual model: every marketing/chrome string is authored twice in the HTML
 * (`data-en` / `data-zh`). The default copy is the Chinese one so the page is
 * readable before JavaScript runs; the switch only swaps text, never layout.
 */
(function () {
  'use strict';

  var LANG_KEY = 'zgeo.tour.lang';
  var DEFAULT_LANG = 'zh';

  /** @returns {string} Persisted language code. */
  function storedLang() {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : DEFAULT_LANG;
    } catch (e) {
      return DEFAULT_LANG;
    }
  }

  /** Apply one language to every bilingual node. @param {string} lang */
  function applyLang(lang) {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.documentElement.setAttribute('data-lang', lang);
    document.querySelectorAll('[data-en]').forEach(function (node) {
      var next = node.getAttribute('data-' + lang);
      if (next !== null && node.textContent !== next) node.textContent = next;
    });
    document.querySelectorAll('.lang-toggle button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-lang') === lang));
    });
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (e) {
      /* storage can be blocked; the switch still works for this page */
    }
  }

  /* ------------------------------------------------------------- language */
  document.querySelectorAll('.lang-toggle button').forEach(function (button) {
    button.addEventListener('click', function () {
      applyLang(button.getAttribute('data-lang'));
    });
  });
  applyLang(storedLang());

  /* ------------------------------------------------------------ mobile nav */
  var menuButton = document.querySelector('.menu-btn');
  var nav = document.querySelector('.nav');
  if (menuButton && nav) {
    menuButton.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      menuButton.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', function (event) {
      if (event.target.tagName === 'A') nav.classList.remove('open');
    });
  }

  /* ------------------------------------------------------- active nav item */
  var path = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav a[href]').forEach(function (link) {
    var href = link.getAttribute('href');
    if (href === path || (path === 'index.html' && href === './')) link.setAttribute('aria-current', 'page');
  });

  /* ------------------------------------------------------------- lightbox */
  var lightbox = document.querySelector('.lightbox');
  if (lightbox) {
    var lightboxImage = lightbox.querySelector('img');
    document.addEventListener('click', function (event) {
      var link = event.target.closest('.shot a');
      if (link && link.getAttribute('href') && /\.(png|jpe?g|webp|gif)$/i.test(link.getAttribute('href'))) {
        event.preventDefault();
        lightboxImage.src = link.getAttribute('href');
        lightboxImage.alt = link.querySelector('img') ? link.querySelector('img').alt : '';
        lightbox.classList.add('show');
      }
      if (event.target === lightbox || event.target.closest('.lightbox button')) {
        lightbox.classList.remove('show');
        lightboxImage.removeAttribute('src');
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') lightbox.classList.remove('show');
    });
  }

  /* -------------------------------------------------------- tour filtering */
  var chips = document.querySelectorAll('.filters .chip');
  if (chips.length) {
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var filter = chip.getAttribute('data-filter');
        chips.forEach(function (other) { other.setAttribute('aria-pressed', String(other === chip)); });
        document.querySelectorAll('.shot').forEach(function (shot) {
          var views = (shot.getAttribute('data-view') || '').split(' ');
          shot.style.display = filter === 'all' || views.indexOf(filter) !== -1 ? '' : 'none';
        });
      });
    });
  }

  /* ------------------------------------------------------- code copy buttons */
  document.querySelectorAll('.prose pre').forEach(function (block) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-btn';
    button.style.cssText = 'position:absolute;top:8px;right:8px;font-size:.72rem;padding:3px 8px;opacity:.7';
    button.textContent = 'copy';
    button.addEventListener('click', function () {
      var code = block.querySelector('code');
      if (!code) return;
      navigator.clipboard.writeText(code.textContent).then(function () {
        button.textContent = 'copied';
        setTimeout(function () { button.textContent = 'copy'; }, 1400);
      });
    });
    block.appendChild(button);
  });

  /* --------------------------------------------------------------- search */
  var overlay = document.querySelector('.search-overlay');
  var searchButton = document.querySelector('[data-action="search"]');
  var input = overlay ? overlay.querySelector('input') : null;
  var resultsBox = overlay ? overlay.querySelector('.search-results') : null;
  var index = null;
  var active = -1;

  /** Fetch and cache the generated search index. @returns {Promise<Array>} */
  function loadIndex() {
    if (index) return Promise.resolve(index);
    return fetch('search-index.json')
      .then(function (response) { return response.ok ? response.json() : []; })
      .catch(function () { return []; })
      .then(function (rows) { index = rows; return rows; });
  }

  /** Render matches for one query. @param {string} query */
  function renderResults(query) {
    var needle = query.trim().toLowerCase();
    if (!needle) { resultsBox.innerHTML = ''; return; }
    var rows = (index || []).filter(function (row) {
      return (row.title + ' ' + row.titleZh + ' ' + row.text).toLowerCase().indexOf(needle) !== -1;
    }).slice(0, 12);
    if (!rows.length) {
      resultsBox.innerHTML = '<p class="search-empty" data-en="No document matches this query." data-zh="没有匹配的文档。">没有匹配的文档。</p>';
      applyLang(document.documentElement.getAttribute('data-lang') || DEFAULT_LANG);
      return;
    }
    resultsBox.innerHTML = rows.map(function (row) {
      var hit = row.text.toLowerCase().indexOf(needle);
      var snippet = hit >= 0 ? row.text.slice(Math.max(0, hit - 46), hit + 90) : row.text.slice(0, 120);
      return '<a href="' + row.url + '"><strong>' + escapeHtml(row.title) +
        '</strong><span>' + escapeHtml(row.group) + ' · …' + escapeHtml(snippet.trim()) + '…</span></a>';
    }).join('');
    active = -1;
  }

  /** Escape user-visible text before it is inserted into innerHTML. @param {string} value @returns {string} */
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
    });
  }

  /** Open the search overlay and focus the input. @returns {void} */
  function openSearch() {
    if (!overlay) return;
    overlay.classList.add('show');
    loadIndex().then(function () { if (input.value) renderResults(input.value); });
    setTimeout(function () { input.focus(); }, 20);
  }

  if (overlay && input && resultsBox) {
    if (searchButton) searchButton.addEventListener('click', openSearch);
    input.addEventListener('input', function () { renderResults(input.value); });
    input.addEventListener('keydown', function (event) {
      var links = resultsBox.querySelectorAll('a');
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!links.length) return;
        active = (active + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
        links.forEach(function (link, i) { link.classList.toggle('active', i === active); });
      } else if (event.key === 'Enter' && links.length) {
        location.href = links[Math.max(0, active)].getAttribute('href');
      } else if (event.key === 'Escape') {
        overlay.classList.remove('show');
      }
    });
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) overlay.classList.remove('show');
    });
    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      }
      if (event.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) {
        event.preventDefault();
        openSearch();
      }
    });
  }
})();
