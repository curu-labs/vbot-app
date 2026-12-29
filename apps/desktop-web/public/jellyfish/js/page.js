// Puts the words and colours of config.js into the page. The jellyfish itself is in jellyfish.min.js.
(function () {
  'use strict';
  var config = window.JELLYFISH, names = { light: 'day', dark: 'night' }, kept;

  // Light or dark, before anything is painted: the visitor's last choice, or startWith.
  // scene.html?mode=day|night, set by the host app (VBot change: not the visitor's stored choice).
  kept = new URLSearchParams(location.search).get('mode');
  document.body.className = kept === 'day' || kept === 'night' ? kept : names[config.startWith] || 'day';
  // VBot change: the host app sets color-scheme on <html>. If this page's differs, Chromium paints the iframe on an opaque backdrop instead of transparent.
  document.documentElement.style.colorScheme = document.body.className === 'night' ? 'dark' : 'light';

  // With paletteDots, a visitor can open the page in another palette: index.html?palette=wine
  var palettes = window.PALETTES || {}, choices = ['blue'].concat(Object.keys(palettes)), own = config.colors, asked;
  if (config.paletteDots) asked = new URLSearchParams(location.search).get('palette');
  if (choices.indexOf(asked) >= 0) config.palette = asked;

  // A palette chosen by name takes the place of the colours in config.js.
  var palette = palettes[config.palette];
  if (palette) config.colors = palette;
  else if (config.palette && config.palette !== 'blue') console.warn('There is no palette called "' + config.palette + '" in palettes.js.');
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }).join(' '); }

  // The colours, as CSS variables that css/style.css uses.
  var style = document.createElement('style');
  style.textContent = Object.keys(names).map(function (mode) {
    var c = config.colors[mode], water = c.water.map(function (s) { return s[1] + ' ' + s[0] * 100 + '%'; }).join(', ');
    return '.' + names[mode] + ' { --water: linear-gradient(' + water + ');' + ['name', 'tagline', 'heading', 'projectText', 'contactText', 'notice'].map(function (key) { return ' --' + key + ': ' + c[key] + ';'; }).join('') +
      (palette ? ' --lightGlow: ' + rgb(palette.light.halo) + '; --deepGlow: ' + rgb(palette.dark.water[1][1]) + ';' : '') + ' }';
  }).join('\n');
  document.head.append(style);

  document.title = config.title;
  document.querySelector('meta[name="description"]').content = config.description;

  function lines(element, text) {                 // \n becomes a new line
    text.split('\n').forEach(function (line, i) { if (i) element.append(document.createElement('br')); element.append(line); });
    return element;
  }
  function link(item, text) {
    var a = document.createElement('a'); a.href = item.link; a.textContent = text;
    if (/^https?:/.test(item.link)) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  function dots() {                               // one dot for each palette, in its own water
    var list = document.createElement('nav'); list.className = 'dots'; list.setAttribute('aria-label', 'Colours');
    choices.forEach(function (name) {
      var a = document.createElement('a'), dot = document.createElement('span'), water = (palettes[name] || own).dark.water;
      a.href = '?palette=' + name; a.title = name; a.setAttribute('aria-label', name);
      if (name === (palette ? config.palette : 'blue')) a.setAttribute('aria-current', 'true');
      dot.style.background = 'linear-gradient(' + water[2][1] + ', ' + water[6][1] + ')';
      a.addEventListener('click', function (event) {          // a reload, so the page stays where it was scrolled to
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault(); history.replaceState(null, '', a.href); location.reload();
      });
      a.append(dot); list.append(a);
    });
    return list;
  }

  window.fillPage = function () {                 // called at the end of index.html, when its elements are there
    function at(selector) { return document.querySelector(selector); }
    lines(at('.halo'), config.name); lines(at('h1'), config.name); lines(at('.name p'), config.tagline);
    if (config.paletteDots) at('.side').append(dots());
    at('#round feFlood').setAttribute('flood-color', config.colors.light.halo);
    at('.spine').textContent = config.handle; at('.notice').textContent = config.notice;
    config.menu.forEach(function (item) { at('.top-right').append(link(item, item.text)); });

    at('#built h2').textContent = config.projects.heading;
    config.projects.list.forEach(function (project) {
      at('.project').append(link(project, project.name), lines(document.createElement('span'), project.text));
    });

    var contact = config.contact, list = contact.links.map(function (item) { return link(item, item.text); });
    if (contact.email) list.unshift(link({ link: 'mailto:' + contact.email }, 'Email'));
    if (contact.text) { var words = document.createElement('span'); words.textContent = contact.text; list.unshift(words); }
    at('#contact h2').textContent = contact.heading;
    list.forEach(function (element, i) { if (i) at('.links').append(document.createElement('br')); at('.links').append(element); });
  };
})();
