// Recording size calculator. The arithmetic (top) is shared with build.js, which writes the static table
// with it, and with site.test.js. The page part (bottom) only runs in a browser: nothing typed here is
// sent, stored or put in the address.
(function (root, make) {
  'use strict';
  var size = make();
  if (typeof module === 'object' && module.exports) module.exports = size;
  else size.start(root.document);
})(typeof self === 'undefined' ? this : self, function () {
  'use strict';

  /** Gigabytes (1 GB = 1,000,000,000 bytes) of one hour at 1 Mbit/s: 3600 s x 1,000,000 bits / 8. */
  var GB_PER_MBIT_HOUR = 0.45;
  /** 1 GiB = 1,073,741,824 bytes: the unit Windows counts in, although it writes "GB". */
  var GB_PER_GIB = 1.073741824;
  var LIMITS = {
    bitrate: { above: 0, max: 1000 },
    hours: { min: 0, max: 8760, emptyIs: 0 },
    minutes: { min: 0, max: 59, whole: true, emptyIs: 0 },
    sessions: { min: 1, max: 10000, whole: true },
    margin: { min: 0, max: 500, emptyIs: 0 },
  };

  /**
   * What a person types, as a number: "4.5" and "4,5" are the same, "10 000" is ten thousand.
   * NaN when it is not a number, or when it could be read two ways ("6,000" in English: 6 or 6000? "6 5": 6.5 or 65?
   * "6.000" in German, Spanish or Portuguese, where the dot groups thousands: 6 or 6000?).
   */
  function parse(text, language) {
    var clean = String(text).trim();
    if (/^\d{1,3}([ \u00a0\u202f]\d{3})+([.,]\d+)?$/.test(clean)) clean = clean.replace(/[ \u00a0\u202f]/g, '');
    if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(clean)) return NaN;
    if (/^en/.test(language || '') && /^[+-]?[1-9]\d{0,2},\d{3}$/.test(clean)) return NaN;
    if (/^(de|es|pt)/.test(language || '') && /^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(clean)) return NaN;
    return Number(clean.replace(',', '.'));
  }

  function valid(name, value) {
    var limit = LIMITS[name];
    if (typeof value !== 'number' || !isFinite(value)) return false;
    if (limit.whole && Math.floor(value) !== value) return false;
    if (limit.above !== undefined && value <= limit.above) return false;
    return !(limit.min !== undefined && value < limit.min) && value <= limit.max;
  }

  /** Reads the five texts. errors names the fields to correct; numbers is null as soon as there is one. */
  function read(texts, language) {
    var numbers = {}, errors = [];
    Object.keys(LIMITS).forEach(function (name) {
      var text = String(texts[name] === undefined ? '' : texts[name]).trim();
      var value = text === '' && LIMITS[name].emptyIs !== undefined ? LIMITS[name].emptyIs : parse(text, language);
      if (valid(name, value)) numbers[name] = value; else errors.push(name);
    });
    if (numbers.hours === 0 && numbers.minutes === 0) errors.push('duration');
    return { numbers: errors.length ? null : numbers, errors: errors };
  }

  /** Nothing is rounded here: only what is shown is. Sizes in gigabytes (GB). */
  function compute(n) {
    var raw = n.bitrate * (n.hours + n.minutes / 60) * GB_PER_MBIT_HOUR * n.sessions;
    return { raw: raw, advised: raw * (1 + n.margin / 100) };
  }

  /**
   * At most two decimals, in the way of the language. Tiny binary leftovers (2.02499999…) are removed first.
   * A size too small to be written that way is not zero: tiny ("less than {n}") says so.
   */
  function show(value, language, tiny) {
    var write = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
    if (tiny && value > 0 && value < 0.005) return tiny.replace('{n}', write.format(0.01));
    return write.format(Number(value.toPrecision(12)));
  }

  function start(doc) {
    var form = doc.getElementById('size-form');
    if (!form) return;
    var language = doc.documentElement.lang;
    var names = Object.keys(LIMITS);
    var field = function (name) { return form.elements[name]; };
    var out = function (name) { return doc.getElementById('size-' + name); };
    var result = doc.getElementById('size-result');
    var timer;

    function mark(name, message) {
      var input = field(name), note = doc.getElementById('error-' + name);
      if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      note.textContent = message || '';
      note.hidden = !message;
    }
    /** Read aloud once the typing pauses, not at each key. */
    function say(text) { clearTimeout(timer); timer = setTimeout(function () { out('spoken').textContent = text; }, 700); }

    function update() {
      var texts = {};
      names.forEach(function (name) { texts[name] = field(name).value; });
      var answer = read(texts, language);
      names.forEach(function (name) { mark(name, answer.errors.indexOf(name) < 0 ? '' : field(name).getAttribute('data-error')); });
      if (answer.errors.indexOf('duration') >= 0) mark('hours', form.getAttribute('data-no-duration'));
      result.classList.toggle('is-waiting', !answer.numbers);
      out('waiting').hidden = !!answer.numbers;
      if (!answer.numbers) {
        // No old figure stays next to a value that is refused.
        ['raw', 'advised', 'raw-gib', 'advised-gib'].forEach(function (name) { out(name).textContent = '–'; });
        say(out('waiting').textContent);
        return;
      }
      var sizes = compute(answer.numbers);
      var write = function (value) { return show(value, language, result.getAttribute('data-tiny')); };
      out('raw').textContent = write(sizes.raw);
      out('advised').textContent = write(sizes.advised);
      out('raw-gib').textContent = write(sizes.raw / GB_PER_GIB);
      out('advised-gib').textContent = write(sizes.advised / GB_PER_GIB);
      say(result.getAttribute('data-spoken').replace('{raw}', write(sizes.raw)).replace('{advised}', write(sizes.advised)));
    }

    form.addEventListener('input', update);
    form.addEventListener('submit', function (event) { event.preventDefault(); update(); });
    form.addEventListener('reset', function () { setTimeout(update, 0); });
    // Coming back with the browser's Back button, the fields may keep what was typed.
    window.addEventListener('pageshow', update);
    update();
    // Only now does the page show the form: without this file, a figure that never changes would be a wrong answer.
    doc.documentElement.classList.add('calculator-ready');
  }

  return { GB_PER_MBIT_HOUR: GB_PER_MBIT_HOUR, GB_PER_GIB: GB_PER_GIB, parse: parse, read: read, compute: compute, show: show, start: start };
});
