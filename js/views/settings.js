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
          h('button', { class: 'btn btn--sm', type: 'button', onClick: () => VL.ui.printNode(VL.comp.emergencyKit()) }, icon('printer', 14), 'Print Emergency Kit'))),
      h('p', { class: 'field__hint' }, 'Keep it offline. Anyone with your Secret Key and master password can open your vault.')) });
  }

  async function addPasskey(app) {
    const sup = VL.passkeys.deviceSupport();
    if (!sup.ok) { VL.ui.toast(sup.reason, { type: 'error', icon: 'alert', duration: 6000 }); return; }
    const label = await VL.ui.promptDialog({ title: 'Add a passkey', message: 'Name this passkey so you can recognise it later. Your device will ask you to verify with biometrics, PIN or a security key.', label: 'Name', value: navigator.platform || 'This device', confirmText: 'Continue' });
    if (label == null) return;
    try { await VL.vault.addDevicePasskey(label.trim() || 'This device'); VL.ui.toast('Passkey added — you can now unlock with it', { icon: 'check' }); app.refresh(); }
    catch (e) { VL.ui.toast(e.name === 'NotAllowedError' ? 'Passkey setup was cancelled' : e.message, { type: 'error', icon: 'alert', duration: 6000 }); }
  }

  function importDialog(app) {
    const err = h('div', { class: 'banner banner--bad', role: 'alert', hidden: true });
    const file = h('input', { type: 'file', accept: '.csv,text/csv', class: 'input', id: 'im-file' });
    const m = VL.ui.modal({ title: 'Import logins from CSV', size: 'sm', body: h('div', { class: 'stack' },
      h('p', { class: 'modal__text' }, 'Works with exports from 1Password, Chrome, Firefox, Bitwarden and most others. Needs a password column; title, url, username, notes and totp are picked up if present.'),
      err, C.field('CSV file', file, null, 'im-file')),
      footer: [h('button', { class: 'btn', type: 'button', onClick: () => m.close() }, 'Cancel'), h('button', { class: 'btn btn--primary', type: 'button', onClick: async () => {
        err.hidden = true;
        const f = file.files[0];
        if (!f) { err.textContent = 'Choose a file.'; err.hidden = false; return; }
        try {
          const list = VL.csv.toLogins(VL.csv.parse(await f.text()));
          const n = await VL.vault.importLogins(list);
          m.close(); VL.ui.toast('Imported ' + n + ' login' + (n === 1 ? '' : 's'), { icon: 'check' }); app.refresh();
        } catch (e) { err.textContent = e.message; err.hidden = false; }
      } }, 'Import')] });
  }

  async function exportCsv() {
    const ok = await VL.ui.confirmDialog({ title: 'Export unencrypted CSV?', message: 'The file will contain all your passwords and one-time password secrets in plain text. Anyone who gets it can read them. Delete it as soon as you’re done.', confirmText: 'Export anyway', danger: true });
    if (!ok) return;
    VL.ui.download('vaultly-export.csv', VL.csv.fromItems(VL.vault.items()), 'text/csv');
  }

  async function backup() {
    const b = await VL.vault.exportBackup();
    VL.ui.download('vaultly-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(b, null, 2), 'application/json');
    VL.ui.toast('Encrypted backup downloaded', { icon: 'check' });
  }

  async function deleteAccount(app) {
    const acc = VL.vault.current();
    const ok = await VL.ui.promptDialog({ title: 'Delete account', message: 'This permanently erases “' + acc.name + '” and every item in it from this device. Type DELETE to confirm.', label: 'Confirmation', confirmText: 'Delete account', danger: true,
      validate: (v) => (v.trim() === 'DELETE' ? '' : 'Type DELETE in capitals.') });
    if (ok == null) return;
    await VL.vault.deleteAccount(acc.id);
    app.boot();
    VL.ui.toast('Account deleted', { icon: 'trash' });
  }

  /* ---------- page ---------- */
  function page(app) {
    const acc = VL.vault.current();
    const P = VL.prefs;
    const applyTheme = (t) => { P.set('theme', t); document.documentElement.setAttribute('data-theme', t); };
    const applyAccent = (a) => { P.set('accent', a); document.documentElement.setAttribute('data-accent', a); };
    const name = h('input', { class: 'input', type: 'text', value: acc.name, 'aria-label': 'Display name' });
    const sup = VL.passkeys.deviceSupport();

    const passkeyList = (acc.passkeys || []).map((p) => h('div', { class: 'pk-row' },
      h('span', { class: 'pk-row__icon' }, icon('fingerprint', 18)),
      h('div', { class: 'pk-row__text' }, h('b', null, p.label), h('span', null, 'Added ' + VL.util.fmtDate(p.created))),
      h('button', { class: 'btn btn--sm btn--danger-ghost', type: 'button', onClick: async () => {
        if (await VL.ui.confirmDialog({ title: 'Remove passkey?', message: 'You will no longer be able to unlock with “' + p.label + '”. Your master password still works.', confirmText: 'Remove', danger: true })) { await VL.vault.removeDevicePasskey(p.id); app.refresh(); }
      } }, 'Remove')));

    return h('div', { class: 'page__inner' },
      h('header', { class: 'page__head' }, h('div', null, h('h1', { class: 'page__title' }, 'Settings'), h('p', { class: 'page__sub' }, acc.email))),

      card('Profile', null,
        h('div', { class: 'acct-chip' }, h('span', { class: 'acct-avatar acct-avatar--lg', style: { background: acc.color } }, VL.util.initials(acc.name)), h('div', null, h('b', null, acc.name), h('span', null, acc.email))),
        row('Display name', null, h('div', { class: 'inline-form' }, name, h('button', { class: 'btn btn--sm', type: 'button', onClick: async () => { await VL.vault.updateProfile({ name: name.value }); VL.ui.toast('Profile saved', { icon: 'check' }); app.refresh(); } }, 'Save')))),

      card('Security', 'Your master password and Secret Key protect everything.',
        row('Master password', 'Change the password used to unlock this vault.', h('button', { class: 'btn btn--sm', type: 'button', onClick: () => changePassword(app) }, 'Change…')),
        row('Secret Key', 'View it, or print your Emergency Kit.', h('button', { class: 'btn btn--sm', type: 'button', onClick: showSecretKey }, icon('key', 14), 'Show…')),
        row('Auto-lock', 'Lock the vault after a period of inactivity.', select([[0, 'Never'], [1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']], P.get('autolockMin'), (v) => { P.set('autolockMin', Number(v)); app.resetIdle(); }, 'Auto-lock')),
        row('Lock when tab is hidden', 'Lock as soon as you switch away.', C.switchEl(P.get('lockOnHide'), (v) => P.set('lockOnHide', v), 'Lock when hidden').querySelector('.switch')),
        row('Clear clipboard', 'Wipe copied passwords after a delay.', select([[0, 'Never'], [15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes']], P.get('clipboardClearSec'), (v) => P.set('clipboardClearSec', Number(v)), 'Clipboard clear delay'))),

      card('Passkey unlock', 'Unlock this vault with Touch ID, Windows Hello, Face ID or a security key instead of typing your master password.',
        sup.ok ? null : h('div', { class: 'banner banner--warn' }, icon('alert', 18), h('span', null, sup.reason)),
        passkeyList.length ? h('div', { class: 'stack stack--tight' }, passkeyList) : null,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', disabled: !sup.ok, onClick: () => addPasskey(app) }, icon('fingerprint', 16), passkeyList.length ? 'Add another passkey' : 'Add a passkey')),
        h('p', { class: 'field__hint' }, 'Uses the WebAuthn PRF extension: the passkey derives a key that wraps your vault key. Your master password remains the fallback.')),

      card('Appearance', null,
        row('Theme', null, C.segmented([{ value: 'auto', label: 'Auto', icon: 'laptop' }, { value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }], P.get('theme'), applyTheme, 'Theme')),
        row('Accent colour', null, h('div', { class: 'swatches', role: 'group', 'aria-label': 'Accent colour' }, ACCENTS.map(([k, c]) => {
          const b = h('button', { type: 'button', class: 'swatch', style: { '--c': c }, title: k, 'aria-label': k, 'aria-pressed': String(P.get('accent') === k), onClick: () => { applyAccent(k); b.parentNode.querySelectorAll('.swatch').forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); } });
          return b;
        })))),

      card('Data', 'Your vault is stored encrypted in this browser. Back it up regularly.',
        row('Encrypted backup', 'Download a copy you can restore on another device with your Secret Key.', h('button', { class: 'btn btn--sm', type: 'button', onClick: backup }, icon('download', 14), 'Download')),
        row('Import from CSV', 'Bring logins over from another password manager.', h('button', { class: 'btn btn--sm', type: 'button', onClick: () => importDialog(app) }, icon('upload', 14), 'Import…')),
        row('Export to CSV', 'Plain-text export of every item. Handle with care.', h('button', { class: 'btn btn--sm', type: 'button', onClick: exportCsv }, icon('download', 14), 'Export…')),
        VL.storage.persistent ? null : h('div', { class: 'banner banner--warn' }, icon('alert', 18), h('span', null, 'Browser storage is unavailable, so this session is kept in memory only and will be lost when you close the tab. Download a backup.'))),

      card('Danger zone', null,
        row('Sign out', 'Lock the vault and return to sign-in.', h('button', { class: 'btn btn--sm', type: 'button', onClick: () => app.lock() }, icon('lock', 14), 'Lock now')),
        row('Delete account', 'Erase this account and all its items from this device.', h('button', { class: 'btn btn--sm btn--danger', type: 'button', onClick: () => deleteAccount(app) }, icon('trash', 14), 'Delete…'))));
  }

  VL.views.settings = { page };
})(globalThis);
