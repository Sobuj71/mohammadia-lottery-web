// Line icons for the page (shapes from the Lucide icon set, ISC licence). The shapes live once in index.html as an
// SVG sprite (<symbol id="i-NAME">); icon('NAME') draws one in the current text colour.
// The screens are drawn by many files with emoji in their labels. Instead of an emoji per label, this file swaps the
// emoji it knows for the matching line icon whenever something is drawn on the page. Text that leaves the page as it
// is (WhatsApp messages, alerts, memo pictures, text boxes) keeps its emoji, because it is never a text node here.
// Part of the portal page (index.html); the files load in order and share one set of names.

const ICON_OF = {"☰": "menu", "☰️": "menu", "⚙": "settings", "⚙️": "settings", "⚠": "alert", "⚠️": "alert", "✅": "check", "✅️": "check", "✉": "mail", "✉️": "mail", "✍": "pen", "✍️": "pen", "✏": "pen", "✏️": "pen", "✕": "x", "✕️": "x", "❌": "x", "❌️": "x", "➕": "plus", "➕️": "plus", "🌐": "globe", "🌐️": "globe", "🎁": "gift", "🎁️": "gift", "🎨": "palette", "🎨️": "palette", "🎯": "target", "🎯️": "target", "🎲": "shuffle", "🎲️": "shuffle", "👑": "crown", "👑️": "crown", "💸": "percent", "💸️": "percent", "💾": "save", "💾️": "save", "📋": "clipboard", "📋️": "clipboard", "📦": "package", "📦️": "package", "📲": "phone", "📲️": "phone", "📱": "phone", "📱️": "phone", "🔊": "volume", "🔊️": "volume", "🔇": "mute", "🔇️": "mute", "🔐": "lock", "🔐️": "lock", "🔒": "lock", "🔒️": "lock", "🔑": "key", "🔑️": "key", "🔗": "link", "🔗️": "link", "🔥": "flame", "🔥️": "flame", "🖨": "printer", "🖨️": "printer", "🖼": "image", "🖼️": "image", "🗑": "trash", "🗑️": "trash", "🚪": "logout", "🚪️": "logout", "🛢": "droplet", "🛢️": "droplet", "⏰": "clock", "⏰️": "clock", "⚡": "entry", "⚡️": "entry", "🎰": "ticket", "🎰️": "ticket", "🏠": "home", "🏠️": "home", "💰": "coins", "💰️": "coins", "💵": "wallet", "💵️": "wallet", "📈": "trend", "📈️": "trend", "📊": "chart", "📊️": "chart", "📒": "book", "📒️": "book", "📨": "message", "📨️": "message", "🤖": "bot", "🤖️": "bot", "🔁": "repeat", "🔁️": "repeat", "🏅": "award", "🏅️": "award", "🕵": "search", "🕵️": "search", "🚴": "users", "🚴️": "users", "🏦": "banknote", "🏦️": "banknote", "📅": "calendar", "📅️": "calendar", "🗓": "calendar", "🗓️": "calendar", "📆": "calendar", "📆️": "calendar", "⬇": "download", "⬇️": "download", "📥": "download", "📥️": "download", "🧾": "receipt", "🧾️": "receipt", "📞": "phone", "📞️": "phone", "🔍": "search", "🔍️": "search", "🔎": "search", "🔎️": "search", "💬": "message", "💬️": "message", "🧮": "chart", "🧮️": "chart", "📝": "pen", "📝️": "pen", "📌": "target", "📌️": "target", "🏪": "store", "🏪️": "store", "⛔": "ban", "⛔️": "ban", "▶": "play", "▶️": "play", "📸": "camera", "📸️": "camera", "🎉": "mail", "🎉️": "mail", "🚨": "alert", "🚨️": "alert", "📤": "download", "📤️": "download"};
const ICON_RE = new RegExp('(' + Object.keys(ICON_OF).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s?', 'g');
const ICON_SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'svg', 'CANVAS', 'TITLE']);

function icon(name, cls) { return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`; }

function iconizeText(node) {
  const txt = node.nodeValue;
  if (!txt || !ICON_RE.test(txt)) return;
  ICON_RE.lastIndex = 0;
  const parent = node.parentNode;
  if (!parent || ICON_SKIP.has(parent.nodeName) || parent.closest && parent.closest('[data-raw]')) return;
  if (parent.nodeName === 'OPTION') { node.nodeValue = txt.replace(ICON_RE, ''); return; }
  const frag = document.createDocumentFragment();
  let last = 0;
  txt.replace(ICON_RE, (m, emo, at) => {
    if (at > last) frag.appendChild(document.createTextNode(txt.slice(last, at)));
    const t = document.createElement('template');
    const textAfter = at + m.length < txt.length || !!node.nextSibling;
    t.innerHTML = icon(ICON_OF[emo], textAfter ? 'ic-t' : '');
    frag.appendChild(t.content.firstChild);
    last = at + m.length;
    return m;
  });
  if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
  parent.replaceChild(frag, node);
}
function iconize(root) {
  if (!root) return;
  if (root.nodeType === 3) return iconizeText(root);
  if (root.nodeType !== 1 || ICON_SKIP.has(root.nodeName)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = [];
  while (walker.nextNode()) list.push(walker.currentNode);
  list.forEach(iconizeText);
}

iconize(document.body);
new MutationObserver(muts => muts.forEach(m => {
  if (m.type === 'characterData') iconizeText(m.target);
  else m.addedNodes.forEach(iconize);
})).observe(document.body, { childList: true, characterData: true, subtree: true });
