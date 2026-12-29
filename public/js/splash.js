/* Opening splash: a ring closes onto the logo mark, the mark settles, the name slides out beside it,
   then the whole thing blurs away to reveal the app. Plays when a signed-in user opens the portal
   (the login screen keeps its own intro) and once per visit on the public lottery page. Tap to skip. */
(function () {
  var pub = /lottery\.html/.test(location.pathname);
  var key = 'md_splash_seen';
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!pub && !localStorage.getItem('md_session_token')) return;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch (e) { return; }
  var dark = false;
  try { var u = JSON.parse(localStorage.getItem('md_ui') || '{}'); var t = String(u.theme || 'liquid'); dark = /dark|liquid|glass/.test(t); } catch (e) { dark = true; }
  var css = '#appSplash{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:' + (dark ? 'radial-gradient(120% 90% at 50% 40%,#12305a,#071225)' : '#fff') + ';overflow:hidden;animation:spOut .55s cubic-bezier(.5,0,.8,.3) 2.55s forwards;font-family:"Hind Siliguri","Noto Sans Bengali",system-ui,sans-serif}'
    + '#appSplash .sp-row{display:flex;align-items:center;gap:0;transform:translateX(0);animation:spRow .9s cubic-bezier(.2,.8,.2,1) .75s both}'
    + '#appSplash .sp-mark{position:relative;width:84px;height:63px;flex:none;animation:spMark 1.1s cubic-bezier(.2,.9,.25,1.05) .1s both}'
    + '#appSplash .sp-mark img{width:100%;height:100%;object-fit:contain;display:block}'
    + '#appSplash .sp-shine{position:absolute;inset:0;-webkit-mask:url(/logo-mark.png) center/contain no-repeat;mask:url(/logo-mark.png) center/contain no-repeat;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.95) 50%,transparent 65%) -160% 0/200% 100% no-repeat;animation:spShine .9s ease-out 1.15s both}'
    + '#appSplash .sp-ring{position:absolute;left:50%;top:50%;width:230px;height:230px;margin:-115px 0 0 -115px;border-radius:50%;border:3px solid ' + (dark ? 'rgba(125,190,255,.85)' : '#1E6FD9') + ';box-shadow:0 0 40px ' + (dark ? 'rgba(80,160,255,.45)' : 'rgba(30,111,217,.25)') + ';animation:spRing 1s cubic-bezier(.6,0,.2,1) both}'
    + '#appSplash .sp-name{overflow:hidden;white-space:nowrap;max-width:0;opacity:0;margin-left:0;animation:spName .85s cubic-bezier(.2,.8,.2,1) 1s both}'
    + '#appSplash .sp-name b{display:block;font-size:27px;line-height:1.05;font-weight:800;letter-spacing:-.2px;color:' + (dark ? '#fff' : '#0E2A47') + '}'
    + '#appSplash .sp-name b i{font-style:normal;color:#2D9BF0}'
    + '#appSplash .sp-name s{display:block;text-decoration:none;font-size:11px;letter-spacing:.34em;text-transform:uppercase;margin-top:5px;color:' + (dark ? 'rgba(255,255,255,.62)' : '#64748b') + '}'
    + '@keyframes spRing{0%{transform:scale(2.6);opacity:0;border-width:1px}30%{opacity:1}75%{transform:scale(.66);opacity:1;border-width:4px}100%{transform:scale(.4);opacity:0;border-width:10px}}'
    + '@keyframes spMark{0%{transform:scale(.2) rotate(-90deg);opacity:0;filter:blur(8px)}55%{opacity:1;filter:blur(0)}100%{transform:scale(1) rotate(0);opacity:1}}'
    + '@keyframes spRow{from{transform:translateX(' + 0 + 'px)}to{transform:translateX(0)}}'
    + '@keyframes spName{0%{max-width:0;opacity:0;margin-left:0;filter:blur(6px)}100%{max-width:340px;opacity:1;margin-left:14px;filter:blur(0)}}'
    + '@keyframes spShine{to{background-position:160% 0}}'
    + '@keyframes spOut{to{opacity:0;transform:scale(1.12);filter:blur(14px);visibility:hidden}}'
    + '@media (max-width:480px){#appSplash .sp-mark{width:60px;height:45px}#appSplash .sp-name b{font-size:20px}#appSplash .sp-name s{font-size:9px}@keyframes spName{0%{max-width:0;opacity:0;margin-left:0;filter:blur(6px)}100%{max-width:240px;opacity:1;margin-left:11px;filter:blur(0)}}}';
  var st = document.createElement('style'); st.textContent = css;
  var el = document.createElement('div'); el.id = 'appSplash';
  el.innerHTML = '<span class="sp-ring"></span><div class="sp-row"><div class="sp-mark"><img src="/logo-mark.png" alt=""><span class="sp-shine"></span></div>'
    + '<div class="sp-name"><b>Mohammadia <i>Digital</i></b><s>Symphony Distributor</s></div></div>';
  el.setAttribute('data-i18n-skip', '1');
  var done = false;
  function end() { if (done) return; done = true; el.remove(); st.remove(); }
  el.addEventListener('click', function () { el.style.transition = 'opacity .25s'; el.style.opacity = '0'; setTimeout(end, 260); });
  (document.head || document.documentElement).appendChild(st);
  document.documentElement.appendChild(el);
  setTimeout(end, 3300);
})();
