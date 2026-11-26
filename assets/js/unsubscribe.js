/* Unsubscribe page: sends the ?u=<token> from the email link to the Apps Script,
   then shows the email that came off the list, or the fallback message. */
(function () {
  'use strict';
  var RM = window.RM;
  var wait = document.getElementById('unsub-wait');
  var done = document.getElementById('unsub-done');
  var fail = document.getElementById('unsub-error');
  if (!wait || !done || !fail) return;

  function show(el) {
    wait.hidden = true;
    done.hidden = el !== done;
    fail.hidden = el !== fail;
    try { el.focus({ preventScroll: true }); } catch (e) {}
  }

  var token = '';
  try { token = new URLSearchParams(location.search).get('u') || ''; } catch (e) {}
  token = token.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);

  if (!RM || !token) { show(fail); return; }

  RM.send({ action: 'unsubscribe', token: token }).then(function (res) {
    if (res && res.ok && res.email) {
      document.getElementById('unsub-email').textContent = res.email;
      RM.store.del('rm_id');   // next checklist visit shows the full form, with its consent note
      show(done);
    } else {
      show(fail);
    }
  }).catch(function () { show(fail); });
})();
