/* Vaultly — tiny UI toolkit: element builder, toasts, modals, menus, clipboard */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  const doc = g.document;

  const cx = (...a) => a.flat(Infinity).filter(Boolean).join(' ');

  function append(parent, kids) {
    for (const k of kids) {
      if (k == null || k === false || k === true) continue;
      if (Array.isArray(k)) append(parent, k);
      else if (k instanceof g.Node) parent.append(k);
      else parent.append(doc.createTextNode(String(k)));
    }
  }

  /** Null/array-safe append (native Element.append would stringify null and arrays). */
  function put(parent, ...kids) { append(parent, kids); return parent; }
  function fill(parent, ...kids) { parent.replaceChildren(); append(parent, kids); return parent; }

  const PROPS = new Set(['checked', 'disabled', 'selected', 'spellcheck', 'hidden', 'readOnly', 'required', 'autofocus', 'indeterminate']);
  function h(tag, attrs, ...kids) {
    const el = doc.createElement(tag);
    let deferredValue;
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v == null) continue;
        if (v === false && k !== 'spellcheck') continue;
        if (k === 'class') el.className = Array.isArray(v) ? cx(v) : v;
        else if (k === 'style' && typeof v === 'object') {
          for (const sk of Object.keys(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; }
        } else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'ref') v(el);
        else if (k.length > 2 && k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value') { if (tag === 'select') deferredValue = v; else el.value = v; }
        else if (PROPS.has(k)) el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    append(el, kids);
    if (deferredValue !== undefined) el.value = deferredValue;
    return el;
  }

  function icon(name, size) {
    size = size || 18;
    const s = doc.createElement('span');
    s.className = 'icon';
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (VL.icons[name] || '') + '</svg>';
    return s;
  }

  function brandMark(size) {
    const s = doc.createElement('span');
    s.className = 'brandmark';
    s.innerHTML = '<svg width="' + (size || 28) + '" height="' + (size || 28) + '" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.5 5 6.6v8.2c0 7.1 4.6 12.6 11 14.7 6.4-2.1 11-7.6 11-14.7V6.6L16 2.5Z" fill="currentColor"/><circle cx="16" cy="13.5" r="3.2" fill="#fff"/><path d="M14.6 15.8h2.8l.9 6.2h-4.6l.9-6.2Z" fill="#fff"/></svg>';
    return s;
  }

  /* ---------- toasts ---------- */
  function toast(message, opts) {
    opts = opts || {};
    const box = doc.getElementById('toasts');
    if (!box) return;
    while (box.children.length >= 3) box.firstChild.remove();
    const t = h('div', { class: cx('toast', opts.type && 'toast--' + opts.type), role: 'status' },
      opts.icon ? icon(opts.icon, 16) : null, h('span', null, message));
    box.append(t);
    requestAnimationFrame(() => t.classList.add('is-in'));
    setTimeout(() => { t.classList.remove('is-in'); setTimeout(() => t.remove(), 250); }, opts.duration || 2600);
  }

  /* ---------- clipboard ---------- */
  let copyTimer = null;
  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
      ta.value = text;
      doc.body.append(ta);
      ta.select();
      try { doc.execCommand('copy'); } catch (e2) { /* ignore */ }
      ta.remove();
    }
    const sec = VL.prefs.get('clipboardClearSec');
    toast((label || 'Copied') + (sec ? ' · clears in ' + sec + 's' : ''), { icon: 'check' });
    clearTimeout(copyTimer);
    if (sec) {
      copyTimer = setTimeout(async () => {
        try {
          const cur = await navigator.clipboard.readText();
          if (cur === text) await navigator.clipboard.writeText('');
        } catch (e) {
          try { await navigator.clipboard.writeText(''); } catch (e2) { /* ignore */ }
        }
      }, sec * 1000);
    }
  }

  function download(filename, text, mime) {
    const url = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    const a = h('a', { href: url, download: filename });
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Print a DOM node on its own (CSS hides everything else while body.is-printing). */
  function printNode(node) {
    const wrap = h('div', { class: 'print-root' }, node);
    doc.body.append(wrap);
    doc.body.classList.add('is-printing');
    const done = () => { doc.body.classList.remove('is-printing'); wrap.remove(); g.removeEventListener('afterprint', done); };
    g.addEventListener('afterprint', done);
    setTimeout(() => { g.print(); setTimeout(() => { if (doc.body.classList.contains('is-printing')) done(); }, 1500); }, 50);
  }

  /* ---------- modals ---------- */
  const stack = [];
  function focusables(root) {
    return Array.from(root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
      .filter((e) => e.offsetParent !== null);
  }
  function modal(opts) {
    const prev = doc.activeElement;
    const api = { el: null, body: null, closed: false };
    const closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onClick: () => api.close() }, icon('x'));
    const head = h('div', { class: 'modal__head' }, h('h2', { class: 'modal__title' }, opts.title || ''), closeBtn);
    api.body = h('div', { class: 'modal__body' }, opts.body);
    const dlg = h('div', { class: cx('modal', 'modal--' + (opts.size || 'md'), opts.className), role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || 'Dialog' }, head, api.body);
    if (opts.footer) dlg.append(h('div', { class: 'modal__foot' }, opts.footer));
    const backdrop = h('div', { class: 'modal-backdrop' }, dlg);
    api.el = backdrop;
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop && opts.dismissible !== false) api.close(); });
    api.close = (result) => {
      if (api.closed) return;
      api.closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      backdrop.classList.remove('is-open');
      setTimeout(() => backdrop.remove(), 160);
      if (prev && prev.focus && doc.contains(prev)) { try { prev.focus(); } catch (e) { /* ignore */ } }
      if (opts.onClose) opts.onClose(result);
    };
    api.onKey = (e) => {
      if (e.key === 'Escape' && opts.dismissible !== false) { e.stopPropagation(); e.preventDefault(); api.close(); return; }
      if (e.key === 'Tab') {
        const f = focusables(dlg);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    stack.push(api);
    doc.body.append(backdrop);
    requestAnimationFrame(() => {
      backdrop.classList.add('is-open');
      const target = dlg.querySelector('[autofocus]') || dlg.querySelector('input:not([type=hidden]),textarea,select') || closeBtn;
      target.focus();
    });
    return api;
  }
  doc.addEventListener('keydown', (e) => { const top = stack[stack.length - 1]; if (top) top.onKey(e); }, true);

  function confirmDialog(o) {
    return new Promise((resolve) => {
      let answered = false;
      const done = (v) => { if (!answered) { answered = true; resolve(v); } m.close(); };
      const m = modal({
        title: o.title, size: 'sm', onClose: () => { if (!answered) { answered = true; resolve(false); } },
        body: h('p', { class: 'modal__text' }, o.message),
        footer: [
          h('button', { class: 'btn', type: 'button', onClick: () => done(false) }, 'Cancel'),
          h('button', { class: cx('btn', o.danger ? 'btn--danger' : 'btn--primary'), type: 'button', autofocus: true, onClick: () => done(true) }, o.confirmText || 'Confirm'),
        ],
      });
    });
  }

  /** Ask for one line of text (or a password). Resolves to the string or null if cancelled. */
  function promptDialog(o) {
    return new Promise((resolve) => {
      let answered = false;
      const err = h('div', { class: 'field__error', role: 'alert' });
      const input = h('input', { class: 'input', type: o.type || 'text', value: o.value || '', placeholder: o.placeholder || '', autocomplete: o.type === 'password' ? 'current-password' : 'off', spellcheck: false, autofocus: true });
      const submit = async () => {
        const v = input.value;
        if (o.validate) {
          const msg = await o.validate(v);
          if (msg) { err.textContent = msg; return; }
        }
        answered = true; resolve(v); m.close();
      };
      const m = modal({
        title: o.title, size: 'sm', onClose: () => { if (!answered) { answered = true; resolve(null); } },
        body: h('form', { class: 'stack', onSubmit: (e) => { e.preventDefault(); submit(); } },
          o.message ? h('p', { class: 'modal__text' }, o.message) : null,
          h('label', { class: 'field' }, o.label ? h('span', { class: 'field__label' }, o.label) : null, input), err),
        footer: [
          h('button', { class: 'btn', type: 'button', onClick: () => m.close() }, 'Cancel'),
          h('button', { class: cx('btn', o.danger ? 'btn--danger' : 'btn--primary'), type: 'button', onClick: submit }, o.confirmText || 'OK'),
        ],
      });
    });
  }

  /* ---------- popover menu ---------- */
  let openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
  function menu(anchor, items, opts) {
    closeMenu();
    opts = opts || {};
    const el = h('div', { class: 'menu', role: 'menu' });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { el.append(h('div', { class: 'menu__sep', role: 'separator' })); continue; }
      if (it.heading) { el.append(h('div', { class: 'menu__heading' }, it.heading)); continue; }
      el.append(h('button', {
        class: cx('menu__item', it.danger && 'is-danger'), type: 'button', role: 'menuitem',
        onClick: () => { closeMenu(); if (it.onClick) it.onClick(); },
      }, it.icon ? icon(it.icon, 16) : h('span', { class: 'menu__noicon' }), h('span', { class: 'menu__label' }, it.label),
      it.checked ? icon('check', 16) : null, it.hint ? h('span', { class: 'menu__hint' }, it.hint) : null));
    }
    doc.body.append(el);
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0 };
    const mw = el.offsetWidth, mh = el.offsetHeight;
    let left = opts.align === 'left' ? r.left : r.right - mw;
    left = Math.max(8, Math.min(left, g.innerWidth - mw - 8));
    let top = r.bottom + 6;
    if (top + mh > g.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    openMenu = el;
    const off = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'pointerdown' && el.contains(e.target)) return;
      closeMenu();
      doc.removeEventListener('pointerdown', off, true);
      doc.removeEventListener('keydown', off, true);
    };
    setTimeout(() => { doc.addEventListener('pointerdown', off, true); doc.addEventListener('keydown', off, true); }, 0);
    const first = el.querySelector('.menu__item');
    if (first) first.focus();
    el.addEventListener('keydown', (e) => {
      const its = Array.from(el.querySelectorAll('.menu__item'));
      const i = its.indexOf(doc.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); its[(i + 1) % its.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); its[(i - 1 + its.length) % its.length].focus(); }
    });
    return el;
  }

  VL.ui = { h, put, fill, cx, icon, brandMark, toast, copy, download, printNode, modal, confirmDialog, promptDialog, menu, closeMenu };
})(globalThis);
