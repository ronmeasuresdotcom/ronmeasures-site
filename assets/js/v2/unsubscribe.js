/* ronmeasures.com v2, unsubscribe page. Loads after core.js.
   It sends the ?u=<token> of the email link to the backend. Then it shows the email
   that came off the list, or the fallback message.
   The page has three messages: wait, done and fail. "wait" is on the screen at the
   start, and the answer of the backend picks one of the other two. */
(function () {
  'use strict';

  var RM = window.RM;
  var root = document.querySelector('[data-ty]');
  if (!root) return;
  var blocks = Array.prototype.slice.call(root.querySelectorAll('[data-s]'));
  var mail = root.querySelector('[data-mail]');
  if (!blocks.length) return;

  // Shows one message and hides the other two. Focus goes to the headline of the
  // message that shows, so that a screen reader reads it.
  function show(name) {
    var head = null;
    blocks.forEach(function (el) {
      var on = el.getAttribute('data-s') === name;
      el.hidden = !on;
      if (on) head = el.querySelector('[data-h]');
    });
    if (head) { try { head.focus({ preventScroll: true }); } catch (e) {} }
  }

  var token = '';
  try { token = new URLSearchParams(location.search).get('u') || ''; } catch (e) {}
  token = token.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);

  // No shared script, or a link with no token: there is nothing to send.
  if (!RM || !token) { show('fail'); return; }

  var request;
  // keepalive: the browser finishes the request also when the person closes the tab at once
  try { request = RM.send({ action: 'unsubscribe', token: token }, { keepalive: true }); } catch (e) { show('fail'); return; }

  request.then(function (res) {
    if (res && res.ok && res.email && mail) {
      mail.textContent = String(res.email);
      RM.store.del('rm_id');   // the next checklist visit shows the full form, with its consent note
      show('done');
    } else {
      show('fail');
    }
  }).catch(function () { show('fail'); });
})();
