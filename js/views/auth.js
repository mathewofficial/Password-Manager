/* Vaultly — account screens: welcome, create account, sign in, Secret Key, restore */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});
  VL.views = VL.views || {};
  const { h, cx, icon, fill } = VL.ui;
  const C = VL.comp;

  function shell(children, wide) {
    return h('main', { class: 'auth' },
      h('div', { class: 'auth__bg', 'aria-hidden': 'true' }),
      h('div', { class: cx('auth__card', wide && 'auth__card--wide') },
        h('div', { class: 'auth__brand' }, VL.ui.brandMark(34), h('span', null, 'Vaultly')), children),
      h('p', { class: 'auth__foot' }, 'End-to-end encrypted on this device · AES-256-GCM · PBKDF2 650k'));
  }

  function errorBox() { return h('div', { class: 'banner banner--bad', role: 'alert', hidden: true }); }
  function setErr(box, m) { box.textContent = m || ''; box.hidden = !m; }
  function busy(btn, on, label) {
    btn.disabled = on;
    btn.classList.toggle('is-busy', on);
    if (label) btn.lastChild.textContent = on ? label : btn.dataset.label;
  }

  /* ---------- sign in ---------- */
  function signIn(app, accounts, selectedId) {
    let acc = accounts.find((a) => a.id === selectedId) || accounts[0];
    const err = errorBox();
    const root = h('div');

    function draw() {
      const needKey = !VL.device.getSecretKey(acc.id);
      const pw = C.passwordInput({ id: 'si-pw', autocomplete: 'current-password', autofocus: true, placeholder: 'Master password' });
      const sk = h('input', { class: 'input input--mono', id: 'si-sk', type: 'text', placeholder: 'V1-XXXXXX-XXXXX-XXXXX-XXXXX-XXXXX', autocomplete: 'off', spellcheck: false, autocapitalize: 'characters' });
      const submit = h('button', { class: 'btn btn--primary btn--block', type: 'submit', 'data-label': 'Unlock' }, icon('unlock', 16), 'Unlock');
      const hasPasskey = acc.passkeys && acc.passkeys.length;

      async function go(e) {
        e.preventDefault();
        setErr(err, '');
        if (!pw.input.value) { setErr(err, 'Enter your master password.'); pw.input.focus(); return; }
        busy(submit, true, 'Unlocking…');
        try {
          await VL.vault.unlock(acc.id, pw.input.value, needKey ? sk.value : null);
          app.onUnlocked();
        } catch (ex) {
          setErr(err, ex.message);
          busy(submit, false);
          if (ex.code === 'NEED_SECRET_KEY' || ex.code === 'BAD_SECRET_KEY') sk.focus(); else { pw.input.select(); }
        }
      }

      const switcher = accounts.length > 1 ? h('div', { class: 'acct-pick' }, accounts.map((a) => h('button', {
        type: 'button', class: cx('acct-pick__btn', a.id === acc.id && 'is-active'), title: a.email, 'aria-label': 'Sign in as ' + a.name, onClick: () => { acc = a; setErr(err, ''); draw(); },
      }, h('span', { class: 'acct-avatar', style: { background: a.color } }, VL.util.initials(a.name))))) : null;

      fill(root,
        h('h1', { class: 'auth__title' }, 'Welcome back'),
        h('div', { class: 'acct-chip' }, h('span', { class: 'acct-avatar acct-avatar--lg', style: { background: acc.color } }, VL.util.initials(acc.name)),
          h('div', null, h('b', null, acc.name), h('span', null, acc.email))),
        switcher,
        h('form', { class: 'stack', onSubmit: go, novalidate: true },
          err,
          C.field('Master password', pw.el, null, 'si-pw'),
          needKey ? C.field('Secret Key', sk, 'Required on a new device. Find it in your Emergency Kit.', 'si-sk') : null,
          submit),
        hasPasskey ? h('button', { class: 'btn btn--block', type: 'button', onClick: async (e) => {
          setErr(err, '');
          try { await VL.vault.unlockWithPasskey(acc.id); app.onUnlocked(); } catch (ex) { setErr(err, ex.name === 'NotAllowedError' ? 'Passkey sign-in was cancelled.' : ex.message); }
        } }, icon('fingerprint', 16), 'Unlock with passkey') : null,
        h('div', { class: 'auth__links' },
          h('button', { class: 'link', type: 'button', onClick: () => app.showCreate() }, 'Create another account'),
          h('span', { 'aria-hidden': 'true' }, '·'),
          h('button', { class: 'link', type: 'button', onClick: () => app.showRestore() }, 'Restore from backup')));
      setTimeout(() => pw.input.focus(), 30);
    }
    draw();
    return shell(root);
  }

  /* ---------- welcome / create ---------- */
  function create(app, hasAccounts) {
    const err = errorBox();
    const name = h('input', { class: 'input', id: 'ca-name', type: 'text', autocomplete: 'name', placeholder: 'Ada Lovelace', autofocus: true });
    const email = h('input', { class: 'input', id: 'ca-email', type: 'email', autocomplete: 'email', placeholder: 'ada@example.com', spellcheck: false });
    const meter = C.strengthMeter();
    const pw = C.passwordInput({ id: 'ca-pw', autocomplete: 'new-password', placeholder: 'At least 10 characters', onInput: (v) => meter.set(v),
      extra: h('button', { class: 'icon-btn icon-btn--sm', type: 'button', title: 'Suggest a passphrase', 'aria-label': 'Suggest a passphrase', onClick: () => { const p = VL.generator.passphrase({ words: 5, separator: '-', capitalize: true, number: true }).value; pw.input.value = p; pw.input.type = 'text'; meter.set(p); confirm.value = p; } }, icon('dice', 16)) });
    const confirm = h('input', { class: 'input input--mono', id: 'ca-pw2', type: 'password', autocomplete: 'new-password', placeholder: 'Repeat master password' });
    const submit = h('button', { class: 'btn btn--primary btn--block', type: 'submit', 'data-label': 'Create account' }, icon('shield', 16), 'Create account');

    async function go(e) {
      e.preventDefault();
      setErr(err, '');
      if (pw.input.value !== confirm.value) { setErr(err, 'The two passwords do not match.'); confirm.focus(); return; }
      busy(submit, true, 'Creating account…');
      try {
        const { secretKey } = await VL.vault.createAccount({ name: name.value, email: email.value, password: pw.input.value });
        app.showKit(secretKey);
      } catch (ex) { setErr(err, ex.message); busy(submit, false); }
    }

    return shell([
      h('h1', { class: 'auth__title' }, hasAccounts ? 'Create an account' : 'Take control of your passwords'),
      h('p', { class: 'auth__lead' }, 'Everything is encrypted with a key only you hold — your master password combined with a Secret Key generated on this device.'),
      h('form', { class: 'stack', onSubmit: go, novalidate: true },
        err, C.field('Name', name, null, 'ca-name'), C.field('Email', email, null, 'ca-email'),
        C.field('Master password', [pw.el, meter.el], 'Nobody can reset this for you. Make it long and memorable.', 'ca-pw'),
        C.field('Confirm master password', confirm, null, 'ca-pw2'), submit),
      h('div', { class: 'auth__links' },
        hasAccounts ? h('button', { class: 'link', type: 'button', onClick: () => app.boot() }, 'Back to sign in') : null,
        hasAccounts ? h('span', { 'aria-hidden': 'true' }, '·') : null,
        h('button', { class: 'link', type: 'button', onClick: () => app.showRestore() }, 'Restore from backup')),
    ]);
  }

  /* ---------- emergency kit ---------- */
  function kit(app, secretKey) {
    const acc = VL.vault.current();
    let saved = false;
    const go = h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: true, onClick: () => app.onUnlocked() }, 'Continue to my vault');
    const ack = h('input', { type: 'checkbox', onChange: () => { go.disabled = !ack.checked; } });
    return shell([
      h('div', { class: 'auth__badge' }, icon('shieldCheck', 22)),
      h('h1', { class: 'auth__title' }, 'Save your Emergency Kit'),
      h('p', { class: 'auth__lead' }, 'Your Secret Key is stored on this device only. You will need it — with your master password — to sign in anywhere else. We can’t recover it.'),
      h('div', { class: 'secretkey' },
        h('div', { class: 'secretkey__label' }, 'Secret Key'),
        h('div', { class: 'secretkey__value', 'data-testid': 'secret-key' }, C.colorize(secretKey)),
        h('div', { class: 'btn-row btn-row--center' },
          h('button', { class: 'btn btn--sm', type: 'button', onClick: () => VL.ui.copy(secretKey, 'Secret Key copied') }, icon('copy', 14), 'Copy'),
          h('button', { class: 'btn btn--sm', type: 'button', onClick: () => VL.ui.printNode(VL.comp.emergencyKit()) }, icon('printer', 14), 'Print kit'),
          h('button', { class: 'btn btn--sm', type: 'button', onClick: () => VL.ui.download('Vaultly-Emergency-Kit.html', VL.vault.emergencyKitHtml(), 'text/html') }, icon('download', 14), 'Download'))),
      h('label', { class: 'check check--block' }, ack, h('span', null, 'I have saved my Secret Key somewhere safe.')),
      go,
    ], true);
  }

  /* ---------- restore from backup ---------- */
  function restore(app, hasAccounts) {
    const err = errorBox();
    let backup = null;
    const info = h('div', { class: 'field__hint' }, 'Choose a .json backup exported from Vaultly.');
    const file = h('input', { type: 'file', accept: '.json,application/json', class: 'input', id: 'rs-file', onChange: async (e) => {
      setErr(err, ''); backup = null;
      const f = e.target.files[0];
      if (!f) return;
      try {
        backup = JSON.parse(await f.text());
        if (backup.format !== 'vaultly-backup') throw new Error('That file is not a Vaultly backup.');
        info.textContent = 'Backup for ' + backup.account.name + ' <' + backup.account.email + '> · ' + backup.records.filter((r) => r.kind === 'item').length + ' items';
      } catch (ex) { backup = null; info.textContent = ''; setErr(err, ex.message || 'Could not read that file.'); }
    } });
    const sk = h('input', { class: 'input input--mono', id: 'rs-sk', type: 'text', placeholder: 'V1-XXXXXX-XXXXX-XXXXX-XXXXX-XXXXX', autocomplete: 'off', spellcheck: false });
    const submit = h('button', { class: 'btn btn--primary btn--block', type: 'submit', 'data-label': 'Restore' }, icon('upload', 16), 'Restore');
    return shell([
      h('h1', { class: 'auth__title' }, 'Restore from backup'),
      h('p', { class: 'auth__lead' }, 'Your backup stays encrypted. You will unlock it with your master password afterwards.'),
      h('form', { class: 'stack', novalidate: true, onSubmit: async (e) => {
        e.preventDefault(); setErr(err, '');
        if (!backup) { setErr(err, 'Choose a backup file first.'); return; }
        busy(submit, true, 'Restoring…');
        try { await VL.vault.importBackup(backup, sk.value); VL.ui.toast('Backup restored — sign in to continue', { icon: 'check' }); app.boot(backup.account.id); }
        catch (ex) { setErr(err, ex.message); busy(submit, false); }
      } }, err, C.field('Backup file', [file, info], null, 'rs-file'), C.field('Secret Key', sk, 'From your Emergency Kit.', 'rs-sk'), submit),
      h('div', { class: 'auth__links' }, h('button', { class: 'link', type: 'button', onClick: () => app.boot() }, 'Back')),
    ]);
  }

  VL.views.auth = { signIn, create, kit, restore };
})(globalThis);
