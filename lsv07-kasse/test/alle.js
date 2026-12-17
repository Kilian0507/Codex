// Alle Prüfungen ohne Oberfläche: node test/alle.js
// Mit Oberfläche (braucht Playwright + Bildschirm/Xvfb): node test/e2e.test.js
const { spawnSync } = require('child_process');
let rot = 0;
for (const t of ['qr.test.js', 'tresor.test.js', 'daten.test.js', 'zusatz.test.js']) {
  console.log('\n=== ' + t);
  const r = spawnSync(process.execPath, [require('path').join(__dirname, t)], { stdio: 'inherit' });
  if (r.status !== 0) rot++;
}
console.log(rot ? `\n${rot} Prüfdatei(en) rot` : '\nAlles grün');
process.exitCode = rot ? 1 : 0;
