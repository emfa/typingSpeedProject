(function () {
  'use strict';
  // Plain for every visitor: the arch, the heading and the text. Nobody's details are on this page.
  document.getElementById('arch').innerHTML = window.Qubool.jaaliSVG('Kaif & Jabeen', { width: 380, height: 140, cell: 60 });
  // A device that used the old open links may still remember a reply; it no longer applies.
  try { localStorage.removeItem('qubool:open'); } catch (e) {}
})();
