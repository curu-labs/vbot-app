// Everything that is easy to change. Save, then reload the page.
// Colours marked "hex" must be written as '#rrggbb'. The others can be any CSS colour.
window.JELLYFISH = {

  // ---------- words ----------
  title: 'ASCII Jellyfish',                       // the browser tab
  description: 'A giant jellyfish, drawn in text characters, swimming down the page.',
  // Background-only use inside VBot: every visible word is empty (scene.css hides the page chrome as well).
  name: '',
  tagline: '',
  handle: '',
  menu: [],
  projects: { heading: '', list: [] },
  contact: { heading: '', text: '', email: '', links: [] },
  notice: '',

  // The letters of these words are hidden in the jellyfish: here and there one stands in place of a 1 or a 0.
  hiddenWords: ['vbot'],

  // ---------- colours ----------
  startWith: 'light',                             // 'light' or 'dark'; a visitor who clicks the icon keeps their own choice
  palette: 'blue',                                // 'blue', or one from palettes.js: 'wine', 'dusk', 'lagoon', 'jade', 'iris', 'ember', 'moss', 'rose'
  paletteDots: false,                             // the small dots under the light/dark button, for visitors to try every palette. false for none
  colors: {                                       // the colours of 'blue'. The other palettes have their own, in palettes.js
    light: {
      // VBot 浅色主题：白天浅海（参考白天水下照片）——暖沙棕伞盖 + 淡粉触须，配浅海青绿水色与沙底。
      // The water, from the top of the page (0) to its end (1). hex
      water: [[0, '#8cc4f0'], [0.12, '#74b2e6'], [0.25, '#5a9edc'], [0.37, '#3f86cc'], [0.50, '#1f5aa3'], [0.62, '#0f3677'], [0.75, '#071d4c'], [0.88, '#030b24'], [1, '#02040b']],
      jellyfish: ['#b79b80', '#9a7d62', '#7d6045'],                                   // faint parts to the densest. 3 hex
      tentacles: ['#8f6b7a', '#a9828f', '#c9a7ad', '#e0c7cb', '#f4e9e9'],             // further down, where the water is dark. 5 hex
      name: '#0b0e13', halo: '#e8ddc8',           // the big letters, and the light round them
      tagline: '#020407',
      heading: 'rgb(150 176 250 / 0.85)', projectText: '#94a9e9', contactText: '#6f88d6', notice: '#6f88d6'
    },
    dark: {
      water: [[0, '#02040b'], [0.12, '#030b24'], [0.25, '#071d4c'], [0.38, '#0f3677'], [0.50, '#1f5aa3'], [0.63, '#3f86cc'], [0.75, '#5a9edc'], [0.88, '#74b2e6'], [1, '#8cc4f0']],
      jellyfish: ['#122296', '#243eeb', '#548cfa', '#96cdff', '#e8f8ff'],             // faint parts to the brightest. 5 hex
      tentacles: ['#1a2ea0', '#081260'],                                              // further down, where the water is light. 2 hex
      name: 'rgb(150 176 252)',
      tagline: '#dbe5ff',
      heading: '#060d2c', projectText: '#04081c', contactText: '#04081c', notice: '#04081c'
    },
    glow: '#c98f5f',                              // the light inside the bell. hex（浅色主题：暖沙棕水母的琥珀内光；暗色主题见下方按 ?mode= 覆盖）
    ring: '#0c2280'                               // the faint light in the water round it. hex（引擎已把 ring 渐变 alpha 置零，仅占位）
  }
};

// VBot：glow 是明暗主题共用的，宿主按 ?mode=day|night 加载本页（见 scene.html / AsciiJellyfish），
// 暗色主题用原来伞内光的深蓝，浅色主题才是暖沙棕的琥珀光。
if (new URLSearchParams(location.search).get('mode') === 'night') window.JELLYFISH.colors.glow = '#1634b9';
