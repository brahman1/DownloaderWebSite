// Aval website: small enhancements. Every page works without this file (menus are <details>,
// the demonstration is a pair of radio buttons, the screenshots, the video and the checksums are plain
// links and text).
(function () {
  'use strict';
  var doc = document;
  var each = function (selector, run) { [].forEach.call(doc.querySelectorAll(selector), run); };

  // Language and navigation menus: Escape closes them and gives the focus back, so does a click outside.
  var menus = [].slice.call(doc.querySelectorAll('details.lang, details.menu'));
  var shut = function (menu, refocus) {
    if (!menu.open) return;
    menu.open = false;
    if (refocus) menu.querySelector('summary').focus();
  };
  doc.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') menus.forEach(function (menu) { shut(menu, menu.contains(doc.activeElement)); });
  });
  doc.addEventListener('click', function (event) {
    menus.forEach(function (menu) { if (!menu.contains(event.target) || (event.target.closest('a') && menu.classList.contains('menu'))) shut(menu, false); });
  });
  menus.forEach(function (menu) {
    menu.addEventListener('toggle', function () { if (menu.open) menus.forEach(function (other) { if (other !== menu) shut(other, false); }); });
  });

  // "Copy" buttons (SHA-256, link to the desktop versions): shown only here, since they need a script.
  // The text stays selectable next to them; if the clipboard refuses, it is selected for a manual copy.
  var status = doc.querySelector('.copy-status');
  var say = function (text) { if (status) { status.textContent = ''; setTimeout(function () { status.textContent = text; }, 30); } };
  each('button[data-copy]', function (button) {
    var label = button.innerHTML, timer;
    button.hidden = false;
    var done = function (ok) {
      var text = button.getAttribute(ok ? 'data-done' : 'data-fail');
      clearTimeout(timer);
      if (ok) button.textContent = text;
      else {
        var target = doc.getElementById(button.getAttribute('data-select'));
        if (target && window.getSelection) { var range = doc.createRange(); range.selectNodeContents(target); var selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); }
        var note = button.nextElementSibling && button.nextElementSibling.className === 'copy-fail' ? button.nextElementSibling : null;
        if (!note) { note = doc.createElement('span'); note.className = 'copy-fail'; button.parentNode.insertBefore(note, button.nextSibling); }
        note.textContent = text;
      }
      say(text);
      timer = setTimeout(function () { button.innerHTML = label; }, 2400);
    };
    button.addEventListener('click', function () {
      var value = button.getAttribute('data-copy');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(function () { done(true); }, function () { done(false); });
      else done(false);
    });
  });

  // "See the whole screenshot": the link opens the image; here it opens in place instead.
  // A <dialog> closes with Escape and gives the focus back to the link by itself.
  var dialog;
  doc.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[data-zoom]');
    if (!link || !window.HTMLDialogElement || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!dialog) {
      dialog = doc.createElement('dialog');
      dialog.className = 'lightbox';
      dialog.innerHTML = '<form method="dialog"><button class="btn btn-secondary btn-small"></button></form><img width="1280" height="800" alt="">';
      doc.body.appendChild(dialog);
      dialog.addEventListener('click', function (inner) { if (inner.target === dialog) dialog.close(); });
    }
    // The caption of a view of the demonstration is next to its figure, not in it: aria-describedby binds them.
    var note = link.closest('.demo-note'), figure = note ? doc.querySelector('[aria-describedby="' + note.id + '"]') : link.closest('figure');
    var shown = figure && figure.querySelector('img'), image = dialog.querySelector('img');
    var dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    image.src = dark ? link.href.replace('-light.png', '-dark.webp') : link.href.replace(/\.png$/, '.webp');
    image.alt = shown ? shown.alt : '';
    dialog.querySelector('button').textContent = link.getAttribute('data-close');
    dialog.showModal();
  });

  // "Watch the demo": the link opens the video file; here it opens a dialog with a player instead.
  // The player gets its source only now, so no byte of the video is fetched before the visitor asks.
  // Closing removes the player: the sound stops at once and reopening never leaves two of them.
  doc.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[data-video]');
    var box = link && doc.getElementById(link.getAttribute('data-video'));
    if (!box || !box.showModal || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (box.open) return;
    var slot = box.querySelector('.video-slot'), fail = box.querySelector('.video-fail');
    var video = doc.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.poster = slot.getAttribute('data-poster');
    video.setAttribute('aria-label', slot.getAttribute('data-label'));
    video.addEventListener('error', function () { fail.hidden = false; });
    video.src = slot.getAttribute('data-src');
    fail.hidden = true;
    slot.appendChild(video);
    box.showModal();
    // The click asked for the video: it starts, unless the visitor prefers reduced motion.
    if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      var started = video.play();
      if (started && started.catch) started.catch(function () {});
    }
  });
  each('dialog.video-box', function (box) {
    var player = function () { return box.querySelector('video'); };
    box.addEventListener('click', function (event) {
      var seek = event.target.closest('[data-seek]'), video = player();
      if (event.target === box) box.close();
      else if (seek && video) {
        video.currentTime = +seek.getAttribute('data-seek');
        var started = video.play();
        if (started && started.catch) started.catch(function () {});
      }
    });
    box.addEventListener('close', function () {
      var video = player();
      if (!video) return;
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    });
  });

  // The second view of the demonstration is not loaded with the page: fetch it once the page is idle,
  // so that switching views shows it at once.
  window.addEventListener('load', function () {
    (window.requestIdleCallback || function (run) { setTimeout(run, 800); })(function () {
      each('.demo img[loading="lazy"]', function (image) { image.loading = 'eager'; });
    });
  });
})();
