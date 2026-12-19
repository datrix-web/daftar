(function () {
  'use strict';
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { });
    });
  }
  var deferred = null;
  var btn = document.getElementById('installBtn');
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (btn && !standalone) btn.classList.add('on');
  });
  if (btn) {
    btn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') btn.classList.remove('on');
        deferred = null;
      });
    });
  }
  window.addEventListener('appinstalled', function () {
    if (btn) btn.classList.remove('on');
  });
})();
