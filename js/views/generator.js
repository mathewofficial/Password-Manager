/* Vaultly — password generator panel (used in a dialog and on its own page) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon } = VL.ui;
  const C = VL.comp;

  const GS = { mode: 'password', length: 20, upper: true, lower: true, digits: true, symbols: true, ambiguous: false, words: 6, sep: '-', cap: false, num: false, pin: 6 };

  function check(label, key, onChange) {
    const input = h('input', { type: 'checkbox', checked: !!GS[key], onChange: () => onChange(key, input) });
    return h('label', { class: 'check' }, input, h('span', null, label));
  }
  function slider(label, key, min, max, onChange) {
    const val = h('output', { class: 'slider__val' }, String(GS[key]));
    const input = h('input', { type: 'range', class: 'range', min, max, value: GS[key], 'aria-label': label });
    input.addEventListener('input', () => { GS[key] = Number(input.value); val.textContent = input.value; onChange(); });
    return h('div', { class: 'slider' }, h('div', { class: 'slider__head' }, h('span', { class: 'field__label' }, label), val), input);
  }

  function panel(o) {
    o = o || {};
    let current = '';
    const out = h('div', { class: 'gen__out', 'aria-live': 'polite' });
    const meter = C.strengthMeter();
    const opts = h('div', { class: 'gen__opts' });

    function generate() {
      let r;
      if (GS.mode === 'password') r = VL.generator.password({ length: GS.length, upper: GS.upper, lower: GS.lower, digits: GS.digits, symbols: GS.symbols, avoidAmbiguous: GS.ambiguous });
      else if (GS.mode === 'passphrase') r = VL.generator.passphrase({ words: GS.words, separator: GS.sep, capitalize: GS.cap, number: GS.num });
      else r = VL.generator.pin({ length: GS.pin });
      current = r.value;
      out.replaceChildren(C.colorize(current));
      if (GS.mode === 'pin') meter.set('');
      else meter.set(current);
    }

    function renderOpts() {
      opts.replaceChildren();
      if (GS.mode === 'password') {
        const classToggle = (key, input) => {
          const on = ['upper', 'lower', 'digits', 'symbols'].filter((k) => GS[k] && k !== key).length;
          if (!input.checked && on === 0) { input.checked = true; return; }
          GS[key] = input.checked; generate();
        };
        opts.append(
          slider('Length', 'length', 8, 64, generate),
          h('div', { class: 'check-grid' },
            check('Uppercase  A–Z', 'upper', classToggle), check('Lowercase  a–z', 'lower', classToggle),
            check('Numbers  0–9', 'digits', classToggle), check('Symbols  !@#', 'symbols', classToggle),
            check('Avoid look-alikes (Il1O0)', 'ambiguous', (k, i) => { GS[k] = i.checked; generate(); })));
      } else if (GS.mode === 'passphrase') {
        const sep = h('select', { class: 'select', 'aria-label': 'Separator', value: GS.sep, onChange: () => { GS.sep = sep.value; generate(); } },
          h('option', { value: '-' }, 'Hyphen  -'), h('option', { value: '.' }, 'Period  .'), h('option', { value: '_' }, 'Underscore  _'),
          h('option', { value: ' ' }, 'Space'), h('option', { value: '' }, 'None'));
        opts.append(
          slider('Words', 'words', 3, 10, generate),
          h('div', { class: 'gen__row' }, h('span', { class: 'field__label' }, 'Separator'), sep),
          h('div', { class: 'check-grid' },
            check('Capitalize words', 'cap', (k, i) => { GS[k] = i.checked; generate(); }),
            check('Add a number', 'num', (k, i) => { GS[k] = i.checked; generate(); })),
          h('p', { class: 'field__hint' }, 'Built-in list: ' + VL.generator.WORDS.length + ' words (≈' + Math.log2(VL.generator.WORDS.length).toFixed(1) + ' bits each). Use 6+ words.'));
      } else {
        opts.append(slider('Digits', 'pin', 4, 12, generate));
      }
    }

    const modeSeg = C.segmented([{ value: 'password', label: 'Password' }, { value: 'passphrase', label: 'Passphrase' }, { value: 'pin', label: 'PIN' }],
      GS.mode, (v) => { GS.mode = v; renderOpts(); generate(); }, 'Generator type');

    const actions = h('div', { class: 'gen__actions' },
      h('button', { class: 'btn', type: 'button', onClick: generate }, icon('refresh', 16), 'Regenerate'),
      h('button', { class: 'btn', type: 'button', onClick: () => VL.ui.copy(current, 'Password copied') }, icon('copy', 16), 'Copy'),
      o.onUse ? h('button', { class: 'btn btn--primary', type: 'button', onClick: () => o.onUse(current) }, icon('check', 16), 'Use this password') : null);

    renderOpts();
    generate();
    return h('div', { class: 'gen' }, modeSeg, h('div', { class: 'gen__card' }, out, meter.el), actions, opts);
  }

  function page(app) {
    return h('div', { class: 'page__inner' },
      h('header', { class: 'page__head' }, h('div', null, h('h1', { class: 'page__title' }, 'Password generator'),
        h('p', { class: 'page__sub' }, 'Generated with your browser’s cryptographic random number generator. Nothing is sent anywhere.'))),
      h('div', { class: 'card card--pad' }, panel()));
  }

  function dialog(onUse) {
    const m = VL.ui.modal({ title: 'Generate a password', size: 'sm', body: null });
    m.body.append(panel({ onUse: (v) => { onUse(v); m.close(); } }));
    return m;
  }

  VL.views.generator = { panel, page, dialog };
})(globalThis);
