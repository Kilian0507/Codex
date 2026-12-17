'use strict';
/* Nach dem Packen:
   1. Windows: Symbol + Versionsangaben in die .exe (ohne Wine, mit resedit).
   2. Härtung der Electron-Binärdatei („Fuses“): kein Start als reines Node,
      keine NODE_OPTIONS, kein Debug-Port, App nur aus dem eigenen Archiv.
   3. Zurücklesen — stimmt etwas nicht, bricht der Build ab. */
const fs = require('fs');
const path = require('path');
const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } = require('@electron/fuses');
const AN = 49, AUS = 48;   // '1' / '0' im Fuse-Draht

const SOLL = {
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
};

function exeBeschriften(exe, version) {
  const ResEdit = require('resedit');
  const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe));
  const res = ResEdit.NtExecutableResource.from(pe);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const gruppen = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const id = gruppen.length ? gruppen[0].id : 1, lang = gruppen.length ? gruppen[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  const [a, b, c] = version.split('.').map(Number);
  vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: 'LSV07 Kasse', ProductName: 'LSV07 Kasse', CompanyName: 'LSV07',
    LegalCopyright: 'LSV07', OriginalFilename: 'lsv07-kasse.exe', InternalName: 'lsv07-kasse', FileVersion: version, ProductVersion: version });
  vi.removeStringValue({ lang: 1033, codepage: 1200 }, 'SquirrelAwareVersion');
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(exe, Buffer.from(pe.generate()));
}

exports.default = async function afterPack(ctx) {
  const p = ctx.electronPlatformName;
  let ziel;
  if (p === 'darwin') ziel = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
  else if (p === 'win32') ziel = path.join(ctx.appOutDir, fs.readdirSync(ctx.appOutDir).find((f) => /\.exe$/i.test(f) && !/^(elevate|uninstall)/i.test(f)) || 'fehlt.exe');
  else ziel = path.join(ctx.appOutDir, ctx.packager.executableName);
  if (!fs.existsSync(ziel)) throw new Error('afterPack: Programmdatei nicht gefunden: ' + ziel);
  if (p === 'win32') exeBeschriften(ziel, ctx.packager.appInfo.version);
  if (p === 'darwin') {
    // Mac: Netz-Ausnahmen (ATS) zurücknehmen — die App lädt nichts aus dem Netz.
    const plist = path.join(ziel, 'Contents', 'Info.plist');
    let x = fs.readFileSync(plist, 'utf8');
    const k = x.indexOf('<key>NSAppTransportSecurity</key>');
    if (k >= 0) {
      const start = x.indexOf('<dict>', k); let i = start, tiefe = 0;
      do { const auf = x.indexOf('<dict>', i), zu = x.indexOf('</dict>', i);
        if (auf >= 0 && auf < zu) { tiefe++; i = auf + 6; } else { tiefe--; i = zu + 7; } } while (tiefe > 0);
      x = x.slice(0, k) + '<key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><false/></dict>' + x.slice(i);
    }
    if (!x.includes('<key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><false/></dict>')) throw new Error('afterPack: ATS in Info.plist nicht gesetzt');
    fs.writeFileSync(plist, x);
  }
  await flipFuses(ziel, { version: FuseVersion.V1, resetAdHocDarwinSignature: false, ...SOLL });
  const ist = await getCurrentFuseWire(ziel);
  for (const [k, v] of Object.entries(SOLL)) {
    const erwartet = v ? AN : AUS;
    if (ist[k] !== erwartet) throw new Error(`afterPack: Fuse ${FuseV1Options[k]} nicht gesetzt (${ziel})`);
  }
  console.log(`  • afterPack: ${path.basename(ziel)} gehärtet (Fuses geprüft)${p === 'win32' ? ', Symbol gesetzt' : ''}`);
};
