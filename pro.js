(function () {
  var C = window.TAMIS || {};
  if (!C.supabaseUrl || !C.supabaseKey) return;

  function start() {
    var lib = window.supabase;
    if (!lib || !lib.createClient) return;
    var db = lib.createClient(C.supabaseUrl, C.supabaseKey, {
      auth: { storageKey: 'tamis-pro-session', detectSessionInUrl: true }
    });

    var vid = localStorage.getItem('tamis_vid');
    if (!vid) {
      vid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
      localStorage.setItem('tamis_vid', vid);
    }
    db.rpc('enregistrer_visite', { vid: vid });

    var box = null;
    function el(tag, css, txt) {
      var e = document.createElement(tag);
      if (css) e.style.cssText = css;
      if (txt) e.textContent = txt;
      return e;
    }
    var inp = 'width:100%;padding:12px;margin:6px 0;border:1px solid #ccc;border-radius:10px;font-size:16px;box-sizing:border-box';
    var btn = 'width:100%;padding:12px;margin:8px 0;border:0;border-radius:10px;background:#111827;color:#fff;font-size:16px;cursor:pointer';
    var lnk = 'background:none;border:0;color:#555;text-decoration:underline;cursor:pointer;margin-top:6px';

    function ouvrir() {
      if (box) box.remove();
      box = el('div', 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px');
      var card = el('div', 'background:#fff;color:#111;border-radius:16px;padding:24px;width:100%;max-width:420px;max-height:90vh;overflow:auto;font-family:system-ui,sans-serif');
      box.appendChild(card);
      document.body.appendChild(box);
      return card;
    }
    function fermer() {
      if (box) { box.remove(); box = null; }
      if (location.hash.indexOf('pro') > -1) history.replaceState(null, '', location.pathname);
    }
    function entete(card, titre) {
      var h = el('div', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px');
      h.appendChild(el('h2', 'margin:0;font-size:22px', titre));
      var x = el('button', 'background:none;border:0;font-size:24px;cursor:pointer', '×');
      x.onclick = fermer;
      h.appendChild(x);
      card.appendChild(h);
    }

    function pageConnexion() {
      var card = ouvrir();
      entete(card, 'Mon espace pro');
      var mail = el('input', inp); mail.type = 'email'; mail.placeholder = 'Adresse e-mail'; mail.autocomplete = 'email';
      var pw = el('input', inp); pw.type = 'password'; pw.placeholder = 'Mot de passe'; pw.autocomplete = 'current-password';
      var msg = el('p', 'color:#b45309;font-size:14px;min-height:18px;margin:4px 0');
      var go = el('button', btn, 'Se connecter');
      var oubli = el('button', lnk, 'Mot de passe oublié ?');
      card.append(mail, pw, msg, go, oubli);

      go.onclick = async function () {
        msg.textContent = '';
        var r = await db.auth.signInWithPassword({ email: mail.value.trim(), password: pw.value });
        if (r.error) { msg.textContent = 'Identifiants incorrects.'; return; }
        pageStats();
      };
      oubli.onclick = async function () {
        if (!mail.value.trim()) { msg.textContent = 'Saisis ton e-mail ci-dessus.'; return; }
        await db.auth.resetPasswordForEmail(mail.value.trim(), { redirectTo: location.origin + '/#pro' });
        msg.style.color = '#166534';
        msg.textContent = 'Si ce compte existe, un e-mail vient de partir.';
      };
    }

    function pageNouveauMdp() {
      var card = ouvrir();
      entete(card, 'Nouveau mot de passe');
      var pw = el('input', inp); pw.type = 'password'; pw.placeholder = 'Nouveau mot de passe (8 caractères min.)'; pw.autocomplete = 'new-password';
      var msg = el('p', 'color:#b45309;font-size:14px;min-height:18px;margin:4px 0');
      var go = el('button', btn, 'Enregistrer');
      card.append(pw, msg, go);
      go.onclick = async function () {
        if (pw.value.length < 8) { msg.textContent = '8 caractères minimum.'; return; }
        var r = await db.auth.updateUser({ password: pw.value });
        if (r.error) { msg.textContent = 'Échec, réessaie.'; return; }
        pageStats();
      };
    }

    async function pageStats() {
      var r = await db.rpc('stats_pro');
      if (r.error || !r.data) {
        await db.auth.signOut();
        pageConnexion();
        var m = box.querySelector('p');
        if (m) m.textContent = 'Identifiants incorrects.';
        return;
      }
      var d = r.data;
      var card = ouvrir();
      entete(card, 'Mon espace pro');
      function ligne(l, v) {
        var row = el('div', 'display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eee');
        row.append(el('span', '', l), el('strong', '', String(v)));
        card.appendChild(row);
      }
      ligne('Visites (1 par visiteur et par jour)', d.visites_total);
      ligne('Visiteurs uniques', d.visiteurs_uniques);
      ligne('Comptes créés', d.comptes);
      card.appendChild(el('h3', 'margin:16px 0 6px;font-size:16px', 'Adresses e-mail'));
      var ul = el('ul', 'margin:0;padding-left:18px;font-size:14px;word-break:break-all');
      (d.emails || []).forEach(function (e) { ul.appendChild(el('li', '', e)); });
      card.appendChild(ul);
      var out = el('button', btn, 'Me déconnecter');
      out.onclick = async function () { await db.auth.signOut(); fermer(); };
      card.appendChild(out);
    }

    async function route() {
      if (location.hash.indexOf('pro') === -1) return;
      var s = await db.auth.getSession();
      if (s.data && s.data.session) pageStats(); else pageConnexion();
    }

    db.auth.onAuthStateChange(function (ev) {
      if (ev === 'PASSWORD_RECOVERY') pageNouveauMdp();
    });
    window.addEventListener('hashchange', route);
    route();
  }

  if (window.supabase && window.supabase.createClient) start();
  else {
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
    s.onload = start;
    document.head.appendChild(s);
  }
})();
