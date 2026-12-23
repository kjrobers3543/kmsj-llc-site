(function () {
  'use strict';
  var ENDPOINT = 'https://api.web3forms.com/submit';
  // Public Web3Forms key: routes submissions to the KMSJ inbox, safe in page code
  var ACCESS_KEY = '43c24e72-295b-46a1-a4c0-a13765a91b98';
  var FALLBACK = 'Sorry, something went wrong and your information was not sent. Please try again, or email us at <a href="mailto:kimberly@kmsjllc.com">kimberly@kmsjllc.com</a>.';

  var yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();

  // Mobile nav
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('nav');
  toggle.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  nav.addEventListener('click', function (e) {
    if (e.target.closest('a')) {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open menu');
    }
  });

  var header = document.querySelector('.header');
  window.addEventListener('scroll', function () {
    header.classList.toggle('scrolled', window.scrollY > 8);
  }, { passive: true });

  // Human-readable labels for the emailed table
  function labelFor(el) {
    if (el.dataset.label) return el.dataset.label;
    var lab = el.closest('label');
    if (!lab) return el.name;
    var span = lab.querySelector(':scope > span');
    return (span ? span.textContent : el.name).replace(/\*/g, '').trim();
  }

  function collect(form) {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.closest('.chips')) return;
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
    var em = form.elements.email;
    if (em && em.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) {
      em.closest('.field').classList.add('invalid'); firstBad = firstBad || em;
    }
    if (firstBad) firstBad.focus();
    return !firstBad;
  }

  // Build the Web3Forms payload with readable keys
  function payload(form, data, subject, extras) {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.name === '_honey' || el.closest('.chips') || el.name === 'consent') return;
      if (out.hasOwnProperty(labelFor(el))) return;
      var v = data[el.name];
      if (el.type === 'checkbox') v = v ? 'Yes' : 'No';
      out[labelFor(el)] = v || '';
    });
    form.querySelectorAll('.chips[data-group]').forEach(function (g) {
      var NAMES = { areas: 'Areas', property_types: 'Property types', rehab_levels: 'Rehab levels accepted', funding: 'Funding' };
      var key = NAMES[g.dataset.group] || g.dataset.group.replace(/_/g, ' ');
      out[key] = (data[g.dataset.group] || []).join(', ');
    });
    Object.keys(extras || {}).forEach(function (k) { out[k] = extras[k]; });
    out.access_key = ACCESS_KEY;
    out.subject = subject;
    out.from_name = 'KMSJ Website';
    if (data.email) out.replyto = data.email;
    return out;
  }

  function wire(id, subject, required, extras, successMsg) {
    var form = document.getElementById(id);
    if (!form) return;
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
      if (data._honey) { form.reset(); status.textContent = successMsg; status.classList.add('ok'); return; }
      var body = payload(form, data, subject, extras ? extras(form, data) : null);
      btn.disabled = true; btn.textContent = 'Sending…';
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || j.success === false || j.success === 'false') throw new Error(j.message || 'Request failed');
          return j;
        });
      }).then(function () {
        form.reset();
        status.textContent = successMsg;
        status.classList.add('ok');
      }).catch(function () {
        status.innerHTML = FALLBACK;
        status.classList.add('err');
      }).then(function () { btn.disabled = false; btn.textContent = label; });
    });
  }

  function consent(form, id) {
    var cb = form.querySelector('input[name="consent"]');
    var txt = document.getElementById(id);
    return {
      'Consent to calls/texts': cb && cb.checked ? 'Yes' : 'No',
      'Consent wording shown': cb && cb.checked && txt ? txt.textContent.replace(/\s+/g, ' ').trim() : '',
      'Submitted at': new Date().toISOString(),
      'Page': location.href
    };
  }

  wire('seller-form', 'KMSJ: Seller lead', ['name', 'phone', 'address'], function (f) {
    var x = consent(f, 'seller-consent-text');
    x['Disclosure shown'] = 'This solicitation is not from a licensed real estate professional. KMSJ LLC may assign its purchase contract to another buyer and markets contract interests, not properties; expected buyer legal name disclosed in writing before any contract.';
    return x;
  }, 'Thank you. We received your property details and will reach out soon. Nothing is binding until you sign a written agreement.');

  wire('rental-form', 'KMSJ: Rental interest', ['name', 'phone'], function (f) {
    return consent(f, 'rental-consent-text');
  }, 'Thank you. You’re on our rental interest list. We’ll contact you when a home that fits becomes available.');

  wire('buyer-form', 'KMSJ: Cash buyer signup', ['name', 'phone', 'email'], function (f) {
    return consent(f, 'buyer-consent-text');
  }, 'Thank you. You’re on the list. We’ll reach out to confirm your buy box.');

  wire('contact-form', 'KMSJ: Contact message', ['name', 'message'], function () {
    return { 'Submitted at': new Date().toISOString(), 'Page': location.href };
  }, 'Thank you. Your message was received.');
})();
