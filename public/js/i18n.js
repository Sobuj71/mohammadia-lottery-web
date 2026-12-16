/* Bengali / English language switch.
   Default: Bengali (the app is written in Bengali). English mode translates the
   rendered page with a phrase dictionary (i18n-dict.js) + a DOM observer, so
   dynamically drawn tables and dialogs are translated too.  Choice is kept in
   localStorage 'md_lang' and the page reloads on change (clean re-render). */
(function () {
  var LANG = 'bn';
  try { LANG = localStorage.getItem('md_lang') === 'en' ? 'en' : 'bn'; } catch (e) {}
  window.MD_LANG = LANG;
  window.isEn = function () { return LANG === 'en'; };
  var BN = /[ঀ-৿]/;
  var DIG = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  var DICT = window.MD_EN || {}, EXACT = Object.create(null), re = null, cache = new Map();

  function nz(x) { return String(x).normalize('NFC').replace(/[০-৯]/g, function (c) { return DIG[c]; }); }
  function buildRe() {
    var keys = Object.keys(DICT), long = [], D2 = {};
    keys.forEach(function (k0) { var k = nz(k0); D2[k] = DICT[k0]; EXACT[k] = DICT[k0]; if (k.length >= 2) long.push(k); });
    DICT = D2;
    long.sort(function (a, b) { return b.length - a.length; });
    var SUF = '(?:ের|এর|র|ে|কে|তে|য়|ও|ই|টি|টা|গুলো|গুলি|রা|দের)';
    if (long.length) re = new RegExp('(?<![\\u0980-\\u09F2\\u09F4-\\u09FF])(?:' + long.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')(?:(?![\\u0980-\\u09F2\\u09F4-\\u09FF])|(?=' + SUF + '(?![\\u0980-\\u09F2\\u09F4-\\u09FF])))', 'g');
  }

  function tr(s) {
    if (LANG !== 'en' || s == null) return s;
    s = String(s);
    if (!BN.test(s)) return s;
    var hit = cache.get(s); if (hit !== undefined) return hit;
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = nz(s.trim()), out;
    if (EXACT[core] !== undefined) out = EXACT[core];
    else {
      out = core;
      out = out.replace(/(\d)\s*টি(?![\u0980-\u09FF])/g, '$1').replace(/(\d)\s*জন(?![\u0980-\u09FF])/g, '$1').replace(/(\d)\s*টা(?![\u0980-\u09FF])/g, '$1')
               .replace(/(\d)\s*দিন/g, '$1 days').replace(/(\d)\s*মি(?![\u0980-\u09FF])/g, '$1 min').replace(/(\d)\s*ম(?![\u0980-\u09FF])/g, '$1');
      if (re) out = out.replace(re, function (m) { return ' ' + DICT[m] + ' '; });
      /* leftover Bengali grammar suffixes stuck to English / numbers */
      out = out.replace(/([A-Za-z0-9৳%)])\s*(?:-এর|-র|ের|এর|কে|তে|য়|র|ে)(?=[\s,.:;)।!?]|$)/g, '$1').replace(/।/g, '.');
      out = out.replace(/ {2,}/g, ' ').replace(/\s+([,.:;)!?])/g, '$1').replace(/\(\s+/g, '(').trim();
    }
    out = lead + out + trail;
    if (cache.size > 5000) cache.clear();
    cache.set(s, out);
    return out;
  }
  window.tr = tr;

  function setLang(l) { try { localStorage.setItem('md_lang', l); } catch (e) {} location.reload(); }
  window.setLang = setLang;
  window.toggleLang = function () { setLang(LANG === 'en' ? 'bn' : 'en'); };

  /* the toggle button (header + login gate + public pages) */
  function mkBtn(cls) {
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-i18n-skip', '1'); b.className = cls;
    b.textContent = LANG === 'en' ? 'বাং' : 'EN';
    b.title = LANG === 'en' ? 'বাংলা' : 'English';
    b.setAttribute('aria-label', 'Language'); b.onclick = window.toggleLang; return b;
  }
  function addButtons() {
    var snd = document.getElementById('btnSound');
    if (snd && !document.getElementById('btnLang')) {
      var b = mkBtn('shrink-0 h-9 min-w-9 px-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0E2A47] text-xs font-extrabold flex items-center justify-center');
      b.id = 'btnLang'; snd.parentNode.insertBefore(b, snd);
    }
    var g = document.getElementById('loginGate');
    if (g && !document.getElementById('btnLangGate')) {
      var c = mkBtn('md-lang-gate'); c.id = 'btnLangGate'; g.appendChild(c);
    }
    if (!snd && !g && !document.getElementById('btnLangPub')) {
      var p = mkBtn('md-lang-gate'); p.id = 'btnLangPub'; p.style.cssText = 'position:fixed;top:10px;right:10px;z-index:9999;min-width:38px;height:32px;padding:0 10px;border-radius:10px;font:800 12px system-ui,sans-serif;color:#0E2A47;background:rgba(255,255,255,.92);border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer'; document.body.appendChild(p);
    }
  }

  if (LANG !== 'en') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButtons); else addButtons();
    return;
  }

  /* ---------- English mode ---------- */
  buildRe();
  document.documentElement.lang = 'en';
  var nodeRec = new WeakMap(), ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

  /* locale: bn-BD -> English (dates, months, numbers) */
  ['toLocaleDateString', 'toLocaleString', 'toLocaleTimeString'].forEach(function (m) {
    var o = Date.prototype[m];
    Date.prototype[m] = function (l, opt) { return o.call(this, (typeof l === 'string' && /^bn/.test(l)) ? 'en-GB' : l, opt); };
  });
  var on = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (l, opt) { return on.call(this, (typeof l === 'string' && /^bn/.test(l)) ? 'en-IN' : l, opt); };
  var NF = Intl.NumberFormat;
  Intl.NumberFormat = function (l, o) { return new NF((typeof l === 'string' && /^bn/.test(l)) ? 'en-IN' : l, o); };
  Intl.NumberFormat.prototype = NF.prototype; Intl.NumberFormat.supportedLocalesOf = NF.supportedLocalesOf;
  var DTF = Intl.DateTimeFormat;
  Intl.DateTimeFormat = function (l, o) { return new DTF((typeof l === 'string' && /^bn/.test(l)) ? 'en-GB' : l, o); };
  Intl.DateTimeFormat.prototype = DTF.prototype; Intl.DateTimeFormat.supportedLocalesOf = DTF.supportedLocalesOf;

  /* dialogs */
  ['alert', 'confirm', 'prompt'].forEach(function (n) {
    var o = window[n];
    window[n] = function (m, d) { return o.call(window, tr(m), d); };
  });

  function skip(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) {
      var t = el.tagName;
      if (t === 'SCRIPT' || t === 'STYLE' || t === 'TEXTAREA' || t === 'NOSCRIPT' || t === 'SVG' || t === 'svg') return true;
      if (el.hasAttribute && el.hasAttribute('data-i18n-skip')) return true;
    }
    return false;
  }
  function doText(n) {
    var v = n.nodeValue; if (!v || !BN.test(v)) return;
    var r = nodeRec.get(n);
    if (r && r.t === v) return;
    if (skip(n.parentNode)) return;
    var t = tr(v); nodeRec.set(n, { t: t }); if (t !== v) n.nodeValue = t;
  }
  function doAttrs(el) {
    if (el.nodeType !== 1 || skip(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], v = el.getAttribute(a);
      if (v && BN.test(v)) el.setAttribute(a, tr(v));
    }
    if (el.tagName === 'INPUT' && /^(button|submit)$/.test(el.type) && BN.test(el.value)) el.value = tr(el.value);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    if (skip(root)) return;
    doAttrs(root);
    var w = document.createTreeWalker(root, 5 /* text+element */, null), n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'TEXTAREA') { /* skipped via parent check */ }
      else doAttrs(n);
    }
  }
  var busy = false;
  var mo = new MutationObserver(function (list) {
    if (busy) return; busy = true;
    try {
      list.forEach(function (m) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
      });
    } finally { busy = false; }
    mo.takeRecords();
  });
  function start() {
    addButtons();
    busy = true; walk(document.body); busy = false;
    if (document.title && BN.test(document.title)) document.title = tr(document.title);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
