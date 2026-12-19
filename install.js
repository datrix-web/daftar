(function () {
  'use strict';
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { });
    });
  }
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.__installPrompt = e;
    document.dispatchEvent(new CustomEvent('daftar-installable'));
  });
  window.addEventListener('appinstalled', function () {
    window.__installPrompt = null;
    document.dispatchEvent(new CustomEvent('daftar-installable'));
  });
  document.addEventListener('daftar-install', function () {
    var d = window.__installPrompt;
    if (!d) return;
    d.prompt();
    d.userChoice.then(function (choice) {
      if (choice && choice.outcome === 'accepted') {
        window.__installPrompt = null;
        document.dispatchEvent(new CustomEvent('daftar-installable'));
      }
    });
  });
})();
