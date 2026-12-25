/* Footer visit counter: each page load adds one visit and shows the total.
   Fails silently (counter stays hidden) if the API is unreachable. */
(function () {
  var wrap = document.getElementById('visitCounter');
  var num = document.getElementById('visitCount');
  if (!wrap || !num || !window.fetch) return;
  fetch('/api/visits', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}'
  }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (d && typeof d.visits === 'number') {
        num.textContent = d.visits.toLocaleString();
        wrap.hidden = false;
      }
    }).catch(function () { /* keep hidden */ });
})();
