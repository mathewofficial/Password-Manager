/* Vaultly — settings page */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon } = VL.ui;
  const C = VL.comp;

  const ACCENTS = [['blue', '#3b6cf6'], ['violet', '#7c5cf5'], ['green', '#12a36b'], ['orange', '#e8730c'], ['rose', '#e0386b'], ['teal', '#0e9fb5']];

  function card(title, sub, ...kids) {
    return h('section', { class: 'card card--pad stack set' }, h('div', null, h('h2', { class: 'set__title' }, title), sub ? h('p', { class: 'set__sub' }, sub) : null), ...kids);
  }
  function row(label, hint, control) {
    return h('div', { class: 'set-row' }, h('div', { class: 'set-row__text' }, h('b', null, label), hint ? h('span', null, hint) : null), h('div', { class: 'set-row__ctl' }, control));
  }
  function select(options, value, onChange, label) {
    const s = h('select', { class: 'select select--auto', 'aria-label': label, value: String(value), onChange: () => onChange(s.value) },
      options.map((o) => h('option', { value: String(o[0]) }, o[1])));
    return s;
  }

  /* ---------- dialogs ---------- */
  function changePassword(app) {
    const err = h('div', { class: 'banner banner--bad', role: 'alert', hidden: true });
    const cur = C.passwordInput({ id: 'cp-cur', autocomplete: 'current-password', autofocus: true });
    const meter = C.strengthMeter();
    const nw = C.passwordInput({ id: 'cp-new', autocomplete: 'new-password', onInput: (v) => meter.set(v) });
    const nw2 = h('input', { class: 'input input--mono', id: 'cp-new2', type: 'password', autocomplete: 'new-password' });
    const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Change password');
    const m = VL.ui.modal({
      title: 'Change master password', size: 'sm',
      body: h('form', { class: 'stack', novalidate: true, onSubmit: async (e) => {
        e.preventDefault(); err.hidden = true;
        if (nw.input.value !== nw2.value) { err.textContent = 'The new passwords do not match.'; err.hidden = false; return; }
        submit.disabled = true;
        try { await VL.vault.changeMasterPassword(cur.input.value, nw.input.value); m.close(); VL.ui.toast('Master password changed', { icon: 'check' }); }
        catch (ex) { err.textContent = ex.message; err.hidden = false; submit.disabled = false; }
      } }, err, C.field('Current master password', cur.el, null, 'cp-cur'), C.field('New master password', [nw.el, meter.el], null, 'cp-new'), C.field('Confirm new password', nw2, null, 'cp-new2'),
      h('div', { class: 'modal__foot modal__foot--inline' }, h('button', { class: 'btn', type: 'button', onClick: () => m.close() }, 'Cancel'), submit)),
    });
  }

  async function showSecretKey() {
    const ok = await VL.ui.promptDialog({ title: 'Show Secret Key', message: 'Enter your master password to view your Secret Key.', type: 'password', label: 'Master password', confirmText: 'Show',
      validate: async (v) => ((await VL.vault.verifyMasterPassword(v)) ? '' : 'Incorrect master password.') });
    if (ok == null) return;
    const sk = VL.vault.getSecretKey();
    VL.ui.modal({ title: 'Your Secret Key', size: 'md', body: h('div', { class: 'stack' },
      h('div', { class: 'secretkey' }, h('div', { class: 'secretkey__value' }, C.colorize(sk || 'Not available on this device')),
        h('div', { class: 'btn-row btn-row--center' }, h('button', { class: 'btn btn--sm', type: 'button', onClick: () => VL.ui.copy(sk, 'Secret Key copied') }, icon('copy', 14), 'Copy'),
