(function () {
  'use strict';
  var localHosts = { 'localhost': 1, '127.0.0.1': 1, '[::1]': 1 };
  var raw = window.__API_BASE__ || '';
  var unresolved = raw.indexOf('__PORT_') === 0;
  var API = unresolved ? (localHosts[location.hostname] ? 'http://localhost:8000' : null) : raw;

  document.getElementById('yr').textContent = new Date().getFullYear();

  // Mobile nav
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('nav');
  toggle.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  nav.addEventListener('click', function (e) {
    if (e.target.closest('a')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
  });

  // Header shadow on scroll
  var header = document.querySelector('.header');
  window.addEventListener('scroll', function () {
    header.classList.toggle('scrolled', window.scrollY > 8);
  }, { passive: true });

  function post(path, body) {
    if (!API) return Promise.reject(new Error('Form service is not connected.'));
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) {
        var err = new Error('Request failed'); err.detail = j && j.detail; throw err;
      });
      return r.json();
    });
  }

  function collect(form) {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') data[el.name] = el.checked;
      else data[el.name] = el.value.trim();
    });
    form.querySelectorAll('.chips[data-group]').forEach(function (g) {
      data[g.dataset.group] = Array.prototype.map.call(g.querySelectorAll('input:checked'), function (i) { return i.value; });
    });
    return data;
  }

  function validate(form, required) {
    var firstBad = null;
    form.querySelectorAll('.field').forEach(function (f) { f.classList.remove('invalid'); });
    required.forEach(function (name) {
      var el = form.elements[name];
      var ok = el && el.value.trim() !== '';
      if (ok && el.type === 'email') ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim());
      if (ok && el.type === 'tel') ok = el.value.replace(/\D/g, '').length >= 10;
      if (!ok) { el.closest('.field').classList.add('invalid'); el.setAttribute('aria-invalid', 'true'); firstBad = firstBad || el; }
      else el.removeAttribute('aria-invalid');
    });
    // optional email format check
    var em = form.elements.email;
    if (em && em.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) {
      em.closest('.field').classList.add('invalid'); firstBad = firstBad || em;
    }
    if (firstBad) firstBad.focus();
    return !firstBad;
  }

  function wire(id, path, required, extra, successMsg) {
    var form = document.getElementById(id);
    var status = form.querySelector('.form-status');
    var btn = form.querySelector('button[type="submit"]');
    var label = btn.textContent;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      status.className = 'form-status';
      if (!validate(form, required)) {
        status.textContent = 'Please complete the highlighted fields.';
        status.classList.add('err');
        return;
      }
      var data = collect(form);
      if (extra) extra(data);
      btn.disabled = true; btn.textContent = 'Sending…';
      post(path, data).then(function () {
        form.reset();
        form.classList.add('sent');
        status.textContent = successMsg;
        status.classList.add('ok');
      }).catch(function () {
        status.textContent = 'Sorry, something went wrong and your information was not sent. Please try again, or call [PHONE].';
        status.classList.add('err');
      }).then(function () { btn.disabled = false; btn.textContent = label; });
    });
  }

  wire('seller-form', '/api/seller', ['name', 'phone', 'address'], function (d) {
    d.consent_text = d.consent ? document.getElementById('seller-consent-text').textContent.trim() : '';
    d.disclosure_shown = 'This solicitation is not from a licensed real estate professional. KMSJ LLC may assign its purchase contract to another buyer; expected buyer legal name disclosed in writing before any contract.';
  }, 'Thank you. We received your property details and will reach out soon. Nothing is binding until you sign a written agreement.');

  wire('rental-form', '/api/rental', ['name', 'phone'], function (d) {
    d.consent_text = d.consent ? document.getElementById('rental-consent-text').textContent.trim() : '';
    d.rto_interest = d.rto_interest ? 'yes' : 'no';
  }, 'Thank you. You’re on our rental interest list. We’ll contact you when a home that fits becomes available.');

  wire('buyer-form', '/api/buyer', ['name', 'phone', 'email'], function (d) {
    d.consent_text = d.consent ? document.getElementById('buyer-consent-text').textContent.trim() : '';
  }, 'Thank you. You’re on the list. We’ll reach out to confirm your buy box.');

  wire('contact-form', '/api/contact', ['name', 'message'], null,
    'Thank you. Your message was received.');

  // ---------- Admin view (#admin) ----------
  var adminView = document.getElementById('admin-view');
  var main = document.getElementById('main');
  var adminKey = null;
  var current = 'sellers';
  var cache = {};

  function showAdmin(on) {
    adminView.hidden = !on;
    main.hidden = on;
    if (on) window.scrollTo(0, 0);
  }
  function route() { showAdmin(location.hash === '#admin'); }
  window.addEventListener('hashchange', route);
  route();

  function get(kind) {
    return fetch(API + '/api/admin/' + kind, { headers: { 'X-Admin-Key': adminKey }, credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  var HIDE = { visitor_id: 1, user_agent: 1, consent_text: 1, disclosure_shown: 1 };
  function render(kind) {
    var rows = cache[kind] || [];
    var table = document.getElementById('admin-table');
    if (!rows.length) { table.innerHTML = '<tbody><tr><td class="admin-empty">No submissions yet.</td></tr></tbody>'; return; }
    var cols = Object.keys(rows[0]).filter(function (c) { return !HIDE[c]; });
    table.innerHTML = '<thead><tr>' + cols.map(function (c) { return '<th>' + esc(c.replace(/_/g, ' ')) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + cols.map(function (c) { var v = r[c]; if (c === 'consent') v = v ? 'Yes' : 'No'; return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody>';
  }

  document.getElementById('admin-login').addEventListener('submit', function (e) {
    e.preventDefault();
    var st = this.querySelector('.form-status');
    adminKey = this.elements.key.value;
    st.className = 'form-status'; st.textContent = 'Loading…';
    Promise.all(['sellers', 'rentals', 'buyers', 'messages'].map(function (k) {
      return get(k).then(function (rows) { cache[k] = rows; });
    })).then(function () {
      st.textContent = '';
      document.getElementById('admin-login').hidden = true;
      document.getElementById('admin-data').hidden = false;
      Object.keys(cache).forEach(function (k) {
        var el = document.querySelector('[data-count="' + k + '"]'); if (el) el.textContent = '(' + cache[k].length + ')';
      });
      render(current);
    }).catch(function () { st.textContent = 'That key didn’t work, or the form service is offline.'; st.classList.add('err'); });
  });

  document.querySelectorAll('.admin-tabs [role="tab"]').forEach(function (b) {
    b.addEventListener('click', function () {
      current = b.dataset.kind;
      document.querySelectorAll('.admin-tabs [role="tab"]').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      render(current);
    });
  });

  document.getElementById('admin-csv').addEventListener('click', function () {
    var rows = cache[current] || [];
    if (!rows.length) return;
    var cols = Object.keys(rows[0]);
    var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var csv = [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return q(r[c]); }).join(','); })).join('\n');
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    var a = document.createElement('a'); a.href = url; a.download = 'kmsj_' + current + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
})();
