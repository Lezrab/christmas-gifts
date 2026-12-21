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

  // Pas encore connecté : la page de connexion aura besoin du captcha, on ouvre la connexion d'avance
  try {
    var connected = Object.keys(localStorage).some(function (key) {
      return /^sb-.+-auth-token$/.test(key);
    });
    if (!connected && location.hostname !== 'localhost') {
      var link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = 'https://challenges.cloudflare.com';
      document.head.appendChild(link);
    }
  } catch (e) {}
})();
