// Mode clair ou sombre, appliqué avant le premier affichage (évite un éclair blanc la nuit).
// Fichier à part : la politique de sécurité interdit les scripts écrits dans la page.
// Même règle que src/app/services/mode.ts.
(function () {
  var mode = null;
  try {
    mode = localStorage.getItem('mode');
  } catch (e) {}
  var dark = mode === 'dark' || (mode !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
