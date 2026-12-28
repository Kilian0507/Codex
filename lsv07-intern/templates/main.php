<?php
if(!defined('ABSPATH'))exit;
// Sichtbarkeit der Hauptbereiche: Rolle ODER explizite Lese-Permission.
// So sehen Nutzer mit zugewiesenen Rechten den Bereich auch dann, wenn
// ihre WP-Rolle ihn nicht von Haus aus freischaltet.
$_lsvPerm = class_exists('LSV07I_Permissions');
$cS=LSV07I_Access::is_intern()
    || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ ) );
$cTRI=LSV07I_Access::is_tri_intern()
    || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_GRUPPE_READ ) );
$cTW=LSV07I_Access::is_triathlonwart();
$cFIT=LSV07I_Access::is_fit_intern()
    || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_GRUPPE_READ ) );
$cFW=LSV07I_Access::is_fitnesswart();
// Schwimmwart-Sicht (Abrechnungen genehmigen): Rolle ODER Permission
$cSW=LSV07I_Access::is_schwimmwart()
    || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_WART_READ ) );
// Finanzwart-/Kassen-Sicht: Rolle ODER Permission
$cKW=LSV07I_Access::is_finanzwart()
    || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ ) );
// Verwaltungs-Bereich sichtbar, sobald eine der beiden Sichten freigeschaltet ist
$cV=$cSW||$cKW;
/* Trainer-Bereich (eigene Abrechnung, Sonderabrechnung, Stammdaten).
   Er hängt am RECHT "Eigene Abrechnung sehen", nicht daran, ob zufällig ein
   Trainer-Datensatz existiert: Wer etwa nur alle Mannschaften einsehen darf,
   soll keinen Abrechnungs-Bereich bekommen, bloß weil er als Person in der
   Trainerliste steht. Für Altbestände ohne eingerichtete Rechte bleibt der
   Datensatz der Maßstab — sonst verlören die ihren Bereich. */
$_lsvExpl = $_lsvPerm && LSV07I_Permissions::hat_explizite_rechte( get_current_user_id() );
$cT = ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_EIGEN_READ ) )
    || ( ! $_lsvExpl && LSV07I_Access::is_trainer() );
$cA=LSV07I_Access::is_admin();
$first='home';

// Pro-Tab-Sichtbarkeit aus der zentralen Access-Map (Rolle ODER Leserecht).
// So lässt sich jeder Tab einzeln in der Rechteverwaltung freischalten.
$_lsvTabs = LSV07I_Access::get_access_map()['tabs'] ?? [];
$T = function($k) use ($_lsvTabs){ return !empty($_lsvTabs[$k]); };
/* Ein Bereich ist sichtbar, sobald mindestens einer seiner Reiter
   sichtbar ist. Früher stand hier eine Liste von Hand — und sie war
   unvollständig: sw_mb, sw_attest, sw_meld, sw_tp und sw_trainer
   fehlten. Ein Konto, dem man NUR den Trainingsplan freigab, bekam
   damit keinen Schwimmbereich und sah seinen Reiter nie. Darum zählt
   jetzt der Präfix: Jeder Reiter mit `sw_` gehört zu Schwimmen, und
   ein neuer Reiter braucht hier keine zweite Eintragung mehr. */
$_lsvHatReiter = function( $praefix ) use ( $_lsvTabs ) {
    if ( ! is_array( $_lsvTabs ) ) return false;   // nichts zu zählen
    foreach ( $_lsvTabs as $k => $v ) {
        if ( $v && strpos( $k, $praefix ) === 0 ) return true;
    }
    return false;
};
$cS   = $cS   || $_lsvHatReiter('sw_');
$cTRI = $cTRI || $_lsvHatReiter('tri_');
$cFIT = $cFIT || $_lsvHatReiter('fit_');
$cT   = $cT   || $T('tr_sonder');
$cA   = $cA   || $_lsvHatReiter('adm_');
// Darstellung (hell/dunkel/auto) serverseitig ermitteln, damit beim Laden
// nichts in der falschen Farbe aufblitzt.
$_lsv_theme = class_exists('LSV07I_Ajax_Profil')
    ? LSV07I_Ajax_Profil::theme_von( get_current_user_id() )
    : 'hell';
/**
 * Symbol für eine Navigationskachel. Alle Zeichen liegen hier zentral,
 * damit die Bereiche dieselbe Bildsprache verwenden.
 */
if ( ! function_exists( 'lsv07i_navsvg' ) ) {
function lsv07i_navsvg( $name ) {
    $p = [
        'gruppe'   => '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        'haken'    => '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
        'pokal'    => '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M6 3h12v6a6 6 0 0 1-12 0z"/><path d="M12 15v4M8 21h8"/>',
        'tausch'   => '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
        'stoppuhr' => '<circle cx="12" cy="13" r="8"/><path d="M12 13V9M9 2h6"/>',
        'blatt'    => '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/>',
        'person'   => '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>',
        'geld'     => '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
        'kasse'    => '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/><circle cx="17" cy="15" r="1.4"/>',
        'stern'    => '<polygon points="12 2 15.1 8.6 22 9.6 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.6 8.9 8.6 12 2"/>',
        'ausweis'  => '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5 17c.7-1.6 2.2-2.5 4-2.5s3.3.9 4 2.5"/><line x1="15.5" y1="10" x2="19" y2="10"/><line x1="15.5" y1="13.5" x2="19" y2="13.5"/>',
        'import'   => '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
        'schild'   => '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
        'kalender' => '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
        'log'      => '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1.2" fill="currentColor"/><circle cx="3.5" cy="12" r="1.2" fill="currentColor"/><circle cx="3.5" cy="18" r="1.2" fill="currentColor"/>',
        'attest'   => '<path d="M9 2h6v3h4v17H5V5h4z"/><line x1="12" y1="10" x2="12" y2="16"/><line x1="9" y1="13" x2="15" y2="13"/>',
        'zahnrad'  => '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
        'schwimmer'=> '<path d="M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><circle cx="17" cy="7" r="3"/>',
        'uhr'      => '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
        'mail'     => '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6 10-6"/>',
        'tabelle'  => '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="20"/>',
        'glocke'   => '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
        'buch'     => '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><line x1="9" y1="7" x2="16" y2="7"/><line x1="9" y1="11" x2="14" y2="11"/>',
    ];
    $inhalt = $p[ $name ] ?? $p['gruppe'];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"'
         . ' stroke-linecap="round" stroke-linejoin="round">' . $inhalt . '</svg>';
}
}

/** Eine Navigationskachel (verhält sich wie ein Reiter). */
if ( ! function_exists( 'lsv07i_navicon' ) ) {
function lsv07i_navicon( $panel, $label, $icon, $aktiv = false ) {
    echo '<button class="i-tab i-navicon' . ( $aktiv ? ' on' : '' ) . '"'
       . ' data-panel="' . esc_attr( $panel ) . '">'
       . '<span class="i-navicon-kachel">' . lsv07i_navsvg( $icon ) . '</span>'
       . '<span class="i-navicon-name">' . esc_html( $label ) . '</span>'
       . '</button>';
}
}

/**
 * Eine GRUPPENKACHEL: die obere Ebene eines Bereichs (ab 9.0.0).
 *
 * Sie schaltet nicht ein Panel, sondern eine Gruppe von Reitern — darum
 * `i-grp` und nicht `i-tab`. Welche Reiter zu ihr gehören, sagt deren
 * eigenes `data-grp`.
 */
if ( ! function_exists( 'lsv07i_grpicon' ) ) {
function lsv07i_grpicon( $grp, $label, $icon, $aktiv = false, $kacheln = false ) {
    /* `data-kacheln`: Diese Gruppe hat KEINE Reiterleiste. Ihre Teile
       stehen als Kacheln in ihrer Hauptansicht untereinander — eine
       Leiste über einer Ansicht, die ihre Teile selbst anbietet, wäre
       eine Reihe zu viel. */
    echo '<button class="i-grp i-navicon' . ( $aktiv ? ' on' : '' ) . '"'
       . ( $kacheln ? ' data-kacheln="1"' : '' )
       . ' data-grp="' . esc_attr( $grp ) . '">'
       . '<span class="i-navicon-kachel">' . lsv07i_navsvg( $icon ) . '</span>'
       . '<span class="i-navicon-name">' . esc_html( $label ) . '</span>'
       . '</button>';
}
}

/**
 * Ein Reiter der ZWEITEN Ebene (ab 9.0.0).
 *
 * Er trägt zusätzlich `data-grp`: damit weiss die Oberfläche, zu welcher
 * Gruppenkachel er gehört. Sonst ist er ein gewöhnlicher `.i-tab` — die
 * Panels selbst bleiben unverändert dort liegen, wo sie liegen. Das ist
 * Absicht: ein Panel zu verschieben heisst, tausende Zeilen Markup zu
 * verschieben, und jede verschobene Zeile ist eine Zeile, die beim
 * Verschieben kaputtgehen kann.
 */
if ( ! function_exists( 'lsv07i_subtab' ) ) {
function lsv07i_subtab( $grp, $panel, $label ) {
    echo '<button class="i-tab" data-grp="' . esc_attr( $grp ) . '"'
       . ' data-panel="' . esc_attr( $panel ) . '">' . esc_html( $label ) . '</button>';
}
}

/**
 * Eine Kachel, die einen anderen BEREICH öffnet.
 *
 * Für Kommunikation: Nachrichten und Tickets sind zwei Bereiche, stehen
 * aber unter einer Schaltfläche der Hauptnavigation.
 */
if ( ! function_exists( 'lsv07i_secicon' ) ) {
function lsv07i_secicon( $sec, $label, $icon, $aktiv = false ) {
    echo '<button class="i-secbtn i-navicon' . ( $aktiv ? ' on' : '' ) . '"'
       . ' data-sec="' . esc_attr( $sec ) . '">'
       . '<span class="i-navicon-kachel">' . lsv07i_navsvg( $icon ) . '</span>'
       . '<span class="i-navicon-name">' . esc_html( $label ) . '</span>'
       . '</button>';
}
}

if(!function_exists('lsv07i_isec')){function lsv07i_isec($k,$f){return 'style="display:'.($k===$f?'block':'none').'"';}}
?>
<div id="lsv07i-loader"></div>
<div id="lsv07i-toast" role="status" aria-live="polite"></div>
<script>
/* Browser-Leisten einfärben: Safari (iOS 15+) und Chrome färben ihre
   eigene Oberfläche (Adressleiste unten, Statusbereich oben) nach dem
   <meta name="theme-color">. Ohne diese Angabe bleiben die Leisten weiß
   und wirken wie ein heller Rand ober-/unterhalb der dunklen App.
   Vorhandene theme-color-Metas des Themes (auch Varianten mit media=
   dark/light) werden auf die App-Farbe umgestellt; fehlt eines, wird es
   erzeugt. Läuft bewusst ganz früh, damit nichts weiß aufblitzt.        */
(function(){
  /* Die gewählte Darstellung kommt aus PHP — dieses Skript läuft, bevor
     #lsv07i-root im DOM steht, ein getElementById käme also zu früh. */
  var wahl = <?php echo wp_json_encode( $_lsv_theme ); ?>;
  var dunkel = wahl === 'dunkel'
    || (wahl === 'auto' && window.matchMedia
        && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var farbe = dunkel ? '#12141c' : '#eef3fb'; /* = --g-bg der jeweiligen Darstellung */
  try{
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) {
      for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', farbe);
    } else {
      var m = document.createElement('meta');
      m.setAttribute('name', 'theme-color');
      m.setAttribute('content', farbe);
      (document.head || document.documentElement).appendChild(m);
    }
    /* color-scheme "light" erzwingen: steuert, ob Safari seine EIGENEN
       Flaechen (Leisten, Canvas) hell oder dunkel malt — hier immer hell,
       auch wenn das Geraet im dunklen System-Modus laeuft.              */
    var cs = document.querySelectorAll('meta[name="color-scheme"]');
    if (cs.length) {
      for (var j = 0; j < cs.length; j++) cs[j].setAttribute('content', 'light');
    } else {
      var c = document.createElement('meta');
      c.setAttribute('name', 'color-scheme');
      c.setAttribute('content', 'light');
      (document.head || document.documentElement).appendChild(c);
    }
    document.documentElement.style.colorScheme = 'light';
    /* viewport-fit=cover erzwingen: das Theme koennte sein viewport-Meta
       NACH unserem serverseitigen ausgeben (dann gilt seins, ohne cover,
       und die Seite reicht nicht hinter die Leisten). Eine Laufzeit-
       Aenderung am content wird von iOS-Safari neu ausgewertet.         */
    var vp = document.querySelectorAll('meta[name="viewport"]');
    var soll = 'width=device-width, initial-scale=1, viewport-fit=cover';
    if (vp.length) {
      for (var k = 0; k < vp.length; k++) vp[k].setAttribute('content', soll);
    } else {
      var v = document.createElement('meta');
      v.setAttribute('name', 'viewport');
      v.setAttribute('content', soll);
      (document.head || document.documentElement).appendChild(v);
    }
  }catch(e){}
})();

/* Theme-agnostische Isolierung: Statt geratener CSS-Selektoren für Header/
   Footer/Sidebar des jeweiligen WordPress-Themes (die je nach Theme anders
   heißen und daher nicht immer greifen — sichtbar z.B. an durchscheinendem
   Theme-Header unterhalb der App), blenden wir strukturell alles aus, was
   NICHT auf dem Pfad von <body> zu #lsv07i-root liegt. Läuft früh (bevor
   der Rest der Seite geparst ist) um Aufblitzen zu vermeiden, und wird in
   app.js am Ende des Footers erneut ausgeführt, um auch nachträglich im
   HTML folgende Elemente (z.B. Theme-Footer) zu erfassen.               */
window.lsv07iIsolate = function () {
  var root = document.getElementById('lsv07i-root');
  if (!root || !document.body.classList.contains('lsv07i-fullscreen')) return;
  // <html> spiegelt die fullscreen-Klasse von <body>, damit CSS-Regeln wie
  // overscroll-behavior (gegen iOS-Rubber-Band-Bounce) sofort greifen und
  // nicht erst auf $(document).ready in app.js warten müssen.
  document.documentElement.classList.add('lsv07i-fullscreen');
  function keep(node) {
    return node.id === 'lsv07i-loader' || node.id === 'wpadminbar'
      || node.tagName === 'SCRIPT' || node.tagName === 'STYLE' || node.tagName === 'NOSCRIPT' || node.tagName === 'LINK';
  }
  var el = root;
  while (el && el.parentElement && el.parentElement !== document.body) {
    var parent = el.parentElement;
    for (var i = 0; i < parent.children.length; i++) {
      var sib = parent.children[i];
      if (sib !== el && !keep(sib)) sib.style.setProperty('display', 'none', 'important');
    }
    // Wrapper selbst darf keine eigene Höhe/Breite/Padding einschränken
    parent.style.setProperty('max-width', 'none', 'important');
    parent.style.setProperty('width', '100%', 'important');
    parent.style.setProperty('margin', '0', 'important');
    parent.style.setProperty('padding', '0', 'important');
    el = parent;
  }
  if (el && el.parentElement === document.body) {
    var kids = document.body.children;
    for (var j = 0; j < kids.length; j++) {
      var k = kids[j];
      if (k === el || keep(k)) continue;
      k.style.setProperty('display', 'none', 'important');
    }
  }
};
window.lsv07iIsolate();
</script>
<?php /* `data-abr-modus`: der geltende Abrechnungsweg, damit er auch
         ohne Umweg über JavaScript in der Seite steht — die Prüfung
         liest ihn, und wer in den Quelltext schaut, sieht ihn. */ ?>
<div id="lsv07i-root" data-theme="<?php echo esc_attr($_lsv_theme);?>"
     data-abr-modus="<?php echo esc_attr( class_exists('LSV07I_Abrechnungsweg')
                            ? LSV07I_Abrechnungsweg::modus() : 'intern' );?>">

<!-- NAV -->
<div id="lsv07i-nav">
 <div id="lsv07i-nav-inner">
  <?php
  // WordPress-Custom-Logo (Theme-Customizer) — wenn gesetzt, anzeigen
  $_lsv_logo_id  = function_exists('get_theme_mod') ? get_theme_mod('custom_logo') : 0;
  $_lsv_logo_src = '';
  if ( $_lsv_logo_id ) {
      $img = wp_get_attachment_image_src( $_lsv_logo_id, 'medium' );
      if ( $img && ! empty( $img[0] ) ) $_lsv_logo_src = $img[0];
  }
  ?>
  <a id="lsv07i-extlogo" href="https://lsv07.info" target="_self" rel="noopener"
     title="Zur Vereinsseite lsv07.info"
     <?php echo $_lsv_logo_src ? '' : 'style="display:none"'; ?>>
   <?php if ( $_lsv_logo_src ): ?>
     <img src="<?php echo esc_url( $_lsv_logo_src ); ?>" alt="LSV07" />
   <?php endif; ?>
  </a>
  <div id="lsv07i-logo" data-sec="home" style="cursor:pointer"><span>LSV07 Intern</span></div>

  <!-- Desktop-Buttons -->
  <div id="lsv07i-nav-btns">
   <button class="i-nb<?php echo $first==='home'?' on':''?>" data-sec="home">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12 12 3l9 9"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg></span>
     <span>Start</span>
   </button>
   <?php if($cS):?><button class="i-nb<?php echo $first==='s'?' on':''?>" data-sec="s">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><circle cx="17" cy="7" r="3"/></svg></span>
     <span>Schwimmen</span>
   </button><?php endif;?>
   <?php if($cTRI):?><button class="i-nb<?php echo $first==='tri'?' on':''?>" data-sec="tri">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="m6 17 4-9 8 9"/><path d="m10 8 4-3"/></svg></span>
     <span>Triathlon</span>
   </button><?php endif;?>
   <?php if($cFIT):?><button class="i-nb<?php echo $first==='fit'?' on':''?>" data-sec="fit">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v16M18 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4M8 12h8"/></svg></span>
     <span>Fitness</span>
   </button><?php endif;?>
   <?php /* ══ ABRECHNUNG ══
            EINE Schaltfläche für alles, was abgerechnet wird. Bis 9.4.0
            waren es zwei: „Trainer" (eigene Abrechnung,
            Sonderabrechnung, Sportler, Stammdaten) und „Verwaltung"
            (eingereichte Abrechnungen, Kassenwart). Zwei Namen für eine
            Sache — und wer beides durfte, musste sich merken, welcher
            Knopf welchen Teil der Abrechnung öffnet.

            Welche Reiter darin stehen, entscheiden weiter die Rechte:
            $cT für die eigene Abrechnung, $cSW und $cKW für die
            Verwaltung. Die Schaltfläche steht, sobald eines davon da
            ist.

            Der Weg nach draussen (Admin → Verein → Konfiguration) ist
            kein eigener Bereich mehr, sondern ein Panel DARIN: Zeigt die
            Konfiguration auf „link", bleibt die Reiterleiste weg und es
            steht nur der Verweis da. */ ?>
   <?php if($cT||$cV):?><button class="i-nb" data-sec="abr">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></span>
     <span>Abrechnung</span>
   </button><?php endif;?>
   <?php /* Seit 9.11.0 ohne Nachrichtenfunktion: Die Schaltfläche führt
            direkt zu den Tickets. */ ?>
   <?php if(LSV07I_Access::has_any_access()):?><button class="i-nb" data-sec="tk" id="nav-tickets">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>
     <span>Tickets</span>
   </button><?php endif;?>
   <?php if($cA):?><button class="i-nb<?php echo $first==='a'?' on':''?>" data-sec="a">
     <span class="i-nb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span>
     <span>Admin</span>
   </button><?php endif;?>
  </div>

  <!-- Desktop: Name + Abmelden -->
  <div id="lsv07i-nav-right">
   <span id="lsv07i-navuser"><?php echo esc_html(wp_get_current_user()->display_name);?></span>
   <a href="<?php echo esc_url(wp_logout_url(get_permalink()));?>" id="lsv07i-logout">Abmelden</a>
  </div>

  <!-- Mobile: Hamburger-Button -->
  <button id="lsv07i-hamburger" aria-label="Menü öffnen">
   <span></span><span></span><span></span>
  </button>
 </div>
</div>

<!-- Mobile: Drawer-Overlay (öffnet die Sidebar von links) -->
<div id="lsv07i-drawer-overlay"></div>


<!-- BODY -->
<div id="lsv07i-body">
<?php /* Support-Modus (9.35.0): Leiste „Ansicht von …“ (für den Support) und
   Anfragen an mich (für die betrachtete Person). Beides füllt app.js. */ ?>
<div id="lsv-support-leiste" class="lsv-support-leiste" role="status" style="display:none"></div>
<div id="lsv-support-anfragen" class="lsv-support-anfragen" style="display:none"></div>

<!-- ═══════════════════════════════════════════════════════════════════════
     STARTSEITE / HOME
     ═══════════════════════════════════════════════════════════════════════ -->
<div id="i-sec-home" class="i-sec" <?php echo lsv07i_isec('home',$first);?>>
 <div class="i-sec-hd" style="display:none"><h2>Startseite</h2></div>

 <?php
 $_cu        = wp_get_current_user();
 $_bild_url  = class_exists('LSV07I_Ajax_Profil') ? LSV07I_Ajax_Profil::bild_url( $_cu->ID ) : '';
 $_initialen = class_exists('LSV07I_Ajax_Profil') ? LSV07I_Ajax_Profil::initialen( $_cu )    : '?';
 $_vorname   = $_cu->first_name ?: ( $_cu->display_name ?: $_cu->user_login );
 ?>

 <!-- ── Profilzeile ─────────────────────────────────────────────────── -->
 <div class="i-home-kopf">
  <div class="i-avatar i-avatar-gross" id="home-avatar">
   <?php if ( $_bild_url ): ?>
    <img src="<?php echo esc_url( $_bild_url ); ?>" alt="">
   <?php else: ?>
    <span class="i-avatar-init"><?php echo esc_html( $_initialen ); ?></span>
   <?php endif; ?>
  </div>
  <div class="i-home-kopf-text">
   <div class="i-home-kopf-gruss">Willkommen zurück</div>
   <div class="i-home-kopf-name" id="home-kopf-name"><?php echo esc_html( $_vorname ); ?></div>
  </div>
  <div class="i-home-kopf-aktionen">
   <button type="button" class="i-rundbtn" id="home-btn-ben" aria-label="Benachrichtigungen" title="Benachrichtigungen">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
    <span class="i-rundbtn-badge" id="home-ben-badge" style="display:none">0</span>
   </button>
   <button type="button" class="i-rundbtn" id="home-btn-einstellungen" aria-label="Einstellungen" title="Einstellungen">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
   </button>
  </div>
 </div>

 <!-- ── Schnellzugriff als App-Icons ────────────────────────────────── -->
 <div class="i-card i-home-karte">
  <div class="i-card-hd">Schnellzugriff</div>
  <div class="i-card-bd">
   <div id="home-widgets-grid" class="i-appgrid">
    <div class="i-muted" style="grid-column:1/-1;padding:6px 0">Noch keine Schnellzugriffe gewählt — über das Zahnrad oben unter „Widgets“ auswählen.</div>
   </div>
  </div>
 </div>

 <!-- ── Trainings-Statistik der letzten 5 Termine ───────────────────── -->
 <div class="i-card i-home-karte" id="home-karte-training" style="display:none">
  <div class="i-card-hd">
   Letzte 5 Trainings
   <select id="home-gruppe-sel" class="i-ctl" style="width:auto"></select>
  </div>
  <div class="i-card-bd" id="home-training-inhalt"><div class="i-laedt i-spin">Wird geladen…</div></div>
 </div>

 <!-- ── Beste Schwimmer je Mannschaft ─────────────────────────────────────────────── -->
 <?php if($cS):?>
 <div class="i-card i-home-karte" id="home-karte-top" style="display:none">
  <div class="i-card-hd">Beste Schwimmer je Mannschaft
   <span class="i-muted" style="font-size:11px;font-weight:400">meiste Strecken mit Bestzeit, dann kleinste Summe</span>
  </div>
  <div class="i-card-bd" id="home-top-inhalt"><div class="i-laedt i-spin">Wird geladen…</div></div>
 </div>
 <?php endif;?>

 <!-- ── Drei Info-Kacheln ───────────────────────────────────────────── -->
 <div class="i-home-info">
  <div class="i-card i-home-info-karte" id="home-info-abr">
   <div class="i-home-info-ico">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
   </div>
   <div class="i-home-info-txt">
    <div class="i-home-info-lbl">Abrechnung <span id="home-abr-quartal">–</span></div>
    <div class="i-home-info-wert" id="home-abr-betrag">…</div>
    <div class="i-home-info-sub" id="home-abr-status">&nbsp;</div>
   </div>
  </div>
  <div class="i-card i-home-info-karte" id="home-info-wk">
   <div class="i-home-info-ico">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M6 3h12v6a6 6 0 0 1-12 0z"/><path d="M12 15v4M8 21h8"/></svg>
   </div>
   <div class="i-home-info-txt">
    <div class="i-home-info-lbl">Nächster Wettkampf</div>
    <div class="i-home-info-wert" id="home-wk-name">…</div>
    <div class="i-home-info-sub" id="home-wk-datum">&nbsp;</div>
   </div>
  </div>
  <div class="i-card i-home-info-karte" id="home-info-tr">
   <div class="i-home-info-ico">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
   </div>
   <div class="i-home-info-txt">
    <div class="i-home-info-lbl">Nächstes Training</div>
    <div class="i-home-info-wert" id="home-tr-datum">…</div>
    <div class="i-home-info-sub" id="home-tr-sub">&nbsp;</div>
   </div>
  </div>
 </div>

 <?php if(!$cS && !$cTRI && !$cFIT):?>
 <div class="i-card"><div class="i-card-bd">
  <p>Willkommen im internen Bereich! Sie haben aktuell keine Berechtigung für Schwimmen, Triathlon oder Fitness. Wählen Sie oben einen Bereich aus, für den Sie freigeschaltet sind.</p>
 </div></div>
 <?php endif;?>

</div><!-- /i-sec-home -->

<?php /* ══ SCHWIMMEN ══ */ if($cS):?>

<div id="i-sec-s" class="i-sec" <?php echo lsv07i_isec('s',$first);?>>
 <div class="i-sec-hd" style="display:none"><h2>Schwimmen</h2></div>

 <?php
 /* ── Zwei Ebenen ab 9.0.0 ───────────────────────────────────────────
    Oben vier GRUPPEN, darunter die Reiter der gewählten Gruppe. Vorher
    standen hier zwölf Kacheln nebeneinander, und man musste wissen,
    welche zu welcher Arbeit gehört.

    Die Anwesenheit steht im Mannschaftsbuch: Dort wird sie erfasst, und
    das Mannschaftsbuch ist die Arbeit an einem Trainingstag. Im Dokument
    zur neuen Struktur ist sie nicht eigens genannt — sie ersatzlos
    wegzulassen hiesse aber, die am häufigsten benutzte Funktion zu
    verstecken.

    Die Trainerliste steht nicht mehr in Schwimmen: Personen gehören ab
    9.0.0 nach Admin → Personen. */
 ?>
 <?php /* 9.31.0: vier Kacheln, nach der Frage, mit der man kommt.
    Mannschaftsbuch (heute) · Schwimmer (eine Person) · Wettkämpfe ·
    Trainingspläne. Jede Kachel und jeder Knopf nur mit ihrem Recht. */
   $_swMb   = $T('sw_mb') || $T('sw_mann') || $T('sw_spr');
   $_swSw   = $T('sw_akte') || $T('sw_bz') || $T('sw_attest') || $T('sw_abz') || $T('sw_refl');
   $_swWkAnw= $T('sw_mb') && ( $T('sw_wk') || $T('sw_anw') );
   $_swWk   = $T('sw_wk') || $T('sw_meld') || $T('sw_meld_empf') || $_swWkAnw; ?>
 <div class="i-tabs i-navgrid i-grpnav">
  <?php if($_swMb):  lsv07i_grpicon('mb', 'Mannschaftsbuch','buch');      endif;?>
  <?php if($_swSw):  lsv07i_grpicon('sw', 'Schwimmer','schwimmer');       endif;?>
  <?php if($_swWk):  lsv07i_grpicon('wk', 'Wettkämpfe','pokal');          endif;?>
  <?php if($T('sw_tp')): lsv07i_grpicon('tp', 'Trainingspläne','blatt'); endif;?>
 </div>

 <div class="i-tabs i-subtabs">
  <?php if($T('sw_mb')):?><button class="i-tab" data-grp="mb" data-panel="i-p-mb" data-mb="anw">Heute</button><?php endif;?>
  <?php if($T('sw_spr')):     lsv07i_subtab('mb',  'i-p-spr',        'Vertretung');     endif;?>
  <?php if($T('sw_mb')||$T('sw_mann')):?><button class="i-tab" data-grp="mb" data-panel="i-p-mb" data-mb="mann">Mannschaft</button><?php endif;?>
  <?php if($T('sw_akte')):    lsv07i_subtab('sw',  'i-p-akte',       'Übersicht');      endif;?>
  <?php if($T('sw_bz')):      lsv07i_subtab('sw',  'i-p-bz',         'Bestzeiten');     endif;?>
  <?php if($T('sw_attest')):  lsv07i_subtab('sw',  'i-p-attest',     'Atteste');        endif;?>
  <?php if($T('sw_abz')):     lsv07i_subtab('sw',  'i-p-abz',        'Abzeichen');      endif;?>
  <?php if($T('sw_refl')):    lsv07i_subtab('sw',  'i-p-refl',       'Reflexion');      endif;?>
  <?php if($T('sw_wk')):      lsv07i_subtab('wk',  'i-p-wk',         'Termine');        endif;?>
  <?php if($T('sw_meld')):    lsv07i_subtab('wk',  'i-p-meld',       'Meldungen');      endif;?>
  <?php if($T('sw_meld_empf')):lsv07i_subtab('wk', 'i-p-meld-empf',  'Freigaben');      endif;?>
  <?php if($_swWkAnw):        lsv07i_subtab('wk',  'i-p-wk-anw',     'Anwesenheit');    endif;?>
  <?php if($T('sw_wk')):      lsv07i_subtab('wk',  'i-p-wk-stat',    'Statistik');      endif;?>
  <?php if($T('sw_tp')):      lsv07i_subtab('tp',  'i-p-tp',         'Trainingspläne'); endif;?>
 </div>

 <!-- ═══ MANNSCHAFTSBUCH ══════════════════════════════════════════════
      Drei Teile mit Knöpfen oben:
      - Anwesenheit: der Trainingstag (Trainer, Anwesenheit, Doku,
        Vermerke, Aufgaben), an Wettkampftagen dazu die Wettkampf-
        Anwesenheit — für denselben Tag und dieselbe Mannschaft.
      - Verwaltung: Bahnen, Statistik, Mannschaften, Atteste, Bestzeiten,
        Reflexion, Akte — als Kacheln offen untereinander.
      - Abzeichen.
      Jede Kachel nur mit ihrem Recht.                                  -->
 <?php
   $_mbAnw  = $T('sw_mb');                    // Heute
   $_mbVerw = $T('sw_mb') || $T('sw_mann');   // Mannschaft: Bahnen, Statistik, Mitglieder
   if ( $_mbAnw || $_mbVerw ):?>
 <div id="i-p-mb" class="i-panel" style="display:none">

  <div class="i-card" id="mb-kopf">
   <div class="i-card-bd">
    <?php if($T('sw_mb')):?>
    <div class="mb-kopfzeile" id="mb-kopfzeile">
     <div class="mb-feld">
      <div class="mb-lblzeile">
       <label class="i-lbl" for="mb-mann">Mannschaft</label>
       <button type="button" id="mb-standard" class="mb-standard-knopf" style="display:none"></button>
      </div>
      <select id="mb-mann" class="i-ctl"><option value="">Mannschaft wählen…</option></select>
     </div>
     <div class="mb-feld">
      <label class="i-lbl" for="mb-datum">Datum</label>
      <input type="date" id="mb-datum" class="i-ctl" value="<?php echo date('Y-m-d');?>">
     </div>
     <div class="mb-feld mb-feld-tasten">
      <button type="button" id="mb-tag-zurueck" class="i-btn i-btn-g" aria-label="Ein Tag zurück">‹</button>
      <button type="button" id="mb-heute" class="i-btn i-btn-g">Heute</button>
      <button type="button" id="mb-tag-vor" class="i-btn i-btn-g" aria-label="Ein Tag weiter">›</button>
     </div>
    </div>
    <?php endif;?>
    <?php /* Drei Teile: Anwesenheit (der Trainingstag, dazu Wettkampf-
       Anwesenheit und Ausfall), Verwaltung (alles Übrige, offen
       untereinander), Abzeichen (nur mit Recht bzw. wenn es welche gibt). */ ?>
   </div>
  </div>


  <!-- ══ Anwesenheit ══ -->
  <div id="mb-teil-anw" class="mb-ansicht" style="display:none">
 <?php if($T('sw_mb')):?>
  <!-- ── Dashboard ──────────────────────────────────────────────── -->
  <div id="mb-ansicht-buch">
   <?php /* Wettkampf-Anwesenheit steht seit 9.31.0 unter Wettkämpfe → Anwesenheit.
      Hat die Mannschaft an dem Tag einen Wettkampf, zeigt das Buch einen Hinweis mit Sprung dorthin. */ ?>
   <div id="mb-wk-hinweis" class="i-notice i-notice-b" style="display:none;margin-bottom:12px"></div>
   <?php /* Tagesstatus (9.34.0): abgesagt bzw. Termin ohne Anwesenheit, dazu
      der Knopf „Training absagen" — für wer das Recht dazu hat. */ ?>
   <div id="mb-tagstatus" style="display:none;margin-bottom:12px"></div>
 <?php /* Wettkampf-Anwesenheit (9.25.0): über den Umschalter „Training |
    Wettkampf" statt Trainer- und Anwesenheitskachel. Gezeigt werden die
    Wettkämpfe der Mannschaft am gewählten Tag; ohne Wettkampf ein
    Hinweis. Eine Session entsteht erst mit dem ersten Eintrag. */ ?>

   <!-- Trainer: ein Knopf je Person, der den Trainingstag in ihre
        Abrechnung einträgt — derselbe Weg wie der Haken „anwesend" im
        Reiter „Anwesenheit". -->
   <?php /* Trainingsplan des Tages (9.27.0): für alle Trainer der
      Mannschaft sichtbar; legen/wechseln mit Trainingsplan-Recht. */ ?>
   <div class="i-card mb-plan-karte" id="mb-plan-karte" style="margin-bottom:12px">
    <div class="i-card-hd">Trainingsplan des Tages
     <span class="i-bdg i-bdg-b" id="mb-plan-umfang">—</span>
    </div>
    <div class="i-card-bd" id="mb-plan"><span class="i-muted">Mannschaft und Datum wählen.</span></div>
   </div>

   <div class="i-card" id="mb-trainer-karte">
    <div class="i-card-hd">Trainer
     <span class="i-bdg i-bdg-b" id="mb-trainer-summe">—</span>
    </div>
    <div class="i-card-bd" id="mb-trainer"><span class="i-muted">Mannschaft und Datum wählen.</span></div>
   </div>

   <div class="i-card" id="mb-anw-karte" style="margin-top:12px">
    <div class="i-card-hd">Anwesenheit
     <span class="i-bdg i-bdg-b" id="mb-anw-summe">—</span>
     <?php /* Jeder Trainer stellt sich ein, welche Knöpfe er braucht.
        Die Einstellung hängt am Konto, nicht an der Mannschaft: Zwei
        Trainer derselben Mannschaft dürfen verschieden arbeiten. */ ?>
     <button type="button" id="mb-zust-einst" class="i-btn i-btn-g i-btn-sm">Knöpfe…</button>
    </div>
    <div class="i-card-bd" id="mb-anw"><span class="i-muted">Mannschaft und Datum wählen.</span></div>
   </div>

   <div class="i-card" style="margin-top:12px">
    <div class="i-card-hd">Dokumentation
     <span class="i-muted" id="mb-doku-status" style="font-size:12px"></span>
    </div>
    <div class="i-card-bd">
     <textarea id="mb-doku" class="i-ctl" rows="5" maxlength="8000" data-no-save
      placeholder="Was wurde heute gemacht? Worauf nächstes Mal nochmal eingehen? Sonstiges."></textarea>
     <div id="mb-alt-kommentar" class="i-notice" style="display:none;margin-top:10px"></div>
     <button type="button" id="mb-doku-save" class="i-btn i-btn-p" style="margin-top:10px">Dokumentation speichern</button>
    </div>
   </div>

   <div class="i-card" style="margin-top:12px">
    <div class="i-card-hd">Vermerke</div>
    <div class="i-card-bd">
     <div class="mb-formzeile">
      <select id="mb-v-person" class="i-ctl" data-no-save><option value="0">Ganze Mannschaft</option></select>
      <select id="mb-v-art" class="i-ctl" data-no-save></select>
      <input type="text" id="mb-v-text" class="i-ctl" maxlength="2000" data-no-save placeholder="Vermerk">
      <button type="button" id="mb-v-neu" class="i-btn i-btn-p">Eintragen</button>
     </div>
     <div id="mb-vermerke" style="margin-top:10px"><span class="i-muted">Noch kein Vermerk.</span></div>
    </div>
   </div>

   <div class="i-card" style="margin-top:12px">
    <div class="i-card-hd">Aufgaben</div>
    <div class="i-card-bd">
     <div class="mb-formzeile">
      <select id="mb-a-person" class="i-ctl" data-no-save><option value="">Person wählen…</option></select>
      <select id="mb-a-art" class="i-ctl" data-no-save></select>
      <input type="text" id="mb-a-text" class="i-ctl" maxlength="2000" data-no-save placeholder="Ergänzung (optional)">
      <button type="button" id="mb-a-neu" class="i-btn i-btn-p">Eintragen</button>
     </div>
     <div id="mb-aufgaben" style="margin-top:10px"><span class="i-muted">Noch keine Aufgabe.</span></div>
    </div>
   </div>
  </div>

 <?php endif;?>
  </div>

  <!-- ══ Mannschaft: Bahnen, Statistik, Mitglieder ══ -->
  <div id="mb-teil-verw" class="mb-ansicht" style="display:none">
 <?php if($T('sw_mb')):?>
  <!-- ── Bahnenbelegung ─────────────────────────────────────────── -->
  <div id="mb-ansicht-bahnen" class="mb-teil">
   <div class="i-card">
    <div class="i-card-hd">Bahnenbelegung
     <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <button type="button" id="mb-bahn-weniger" class="i-btn i-btn-g" aria-label="Eine Bahn weniger">−</button>
      <span id="mb-bahn-zahl" class="i-bdg i-bdg-b">0 Bahnen</span>
      <button type="button" id="mb-bahn-mehr" class="i-btn i-btn-g" aria-label="Eine Bahn mehr">+</button>
      <button type="button" id="mb-bahn-vorlage" class="i-btn i-btn-g">Vom letzten Mal</button>
      <button type="button" id="mb-bahn-save" class="i-btn i-btn-p">Speichern</button>
      <button type="button" id="mb-bahn-pdf" class="i-btn i-btn-g">PDF</button>
     </div>
    </div>
    <div class="i-card-bd">
     <div class="i-lbl-hint" id="mb-bahn-hinweis">Namen am Griff ziehen — oder antippen und dann die Bahn antippen.</div>
     <div class="mb-becken">
      <div class="mb-bahn mb-pool" data-bahn="-1">
       <div class="mb-bahn-kopf"><span class="mb-bahn-name">Noch nicht zugeteilt</span>
        <span class="i-bdg i-bdg-b mb-bahn-zahl">0</span></div>
       <div class="mb-bahn-liste" id="mb-pool"></div>
      </div>
      <div id="mb-bahnen"></div>
     </div>
    </div>
   </div>
  </div>

  <!-- ── Statistik ──────────────────────────────────────────────── -->
  <div id="mb-ansicht-stat" class="mb-teil">
   <div class="i-card">
    <div class="i-card-hd">Statistik
     <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <select id="mb-stat-person" class="i-ctl" style="width:auto" data-no-save><option value="0">Ganze Mannschaft</option></select>
      <input type="date" id="mb-stat-von" class="i-ctl" style="width:148px" value="<?php echo date('Y-m-01');?>" data-no-save>
      <input type="date" id="mb-stat-bis" class="i-ctl" style="width:148px" value="<?php echo date('Y-m-d');?>" data-no-save>
      <button type="button" id="mb-stat-laden" class="i-btn i-btn-p">Laden</button>
     </div>
    </div>
    <div class="i-card-bd" id="mb-stat-inhalt"><span class="i-muted">Zeitraum wählen und laden.</span></div>
   </div>
  </div>
 <?php endif;?>
 <?php if($T('sw_mann')):?>
 <!-- Mannschaft -->
 <div id="i-p-mann" class="mb-teil">
  <div class="i-card">
   <div class="i-card-hd">Mannschaftsverwaltung <select id="mv-filter" class="i-ctl" style="width:auto"><option value="">Alle Mannschaften</option></select>
   </div>
   <div class="i-card-bd" id="mv-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <?php endif;?>

  </div>

 </div>
 <?php endif;?>


 <!-- ═══ SCHWIMMER (9.31.0): Übersicht/Akte, Bestzeiten, Atteste, Abzeichen, Reflexion ═══ -->
 <?php if($T('sw_akte')):?>
 <div id="i-p-akte" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Akte</div>
     <div class="i-card-bd">
      <div class="i-muted" style="font-size:11px;margin-bottom:10px">Name, Geburtsdatum, Mannschaft(en), Anwesenheit je Mannschaft, aktuelle Bestzeiten und Kommentar — nur für die eigenen Mannschaften.</div>
      <label class="i-lbl">Mannschaft</label>
      <select id="akte-f-mann" class="i-ctl"><option value="">Alle meine Mannschaften</option></select>
      <label class="i-lbl">Zeitraum von</label>
      <input type="date" id="akte-f-von" class="i-ctl" value="<?php echo date('Y-01-01');?>">
      <label class="i-lbl">Zeitraum bis</label>
      <input type="date" id="akte-f-bis" class="i-ctl" value="<?php echo date('Y-m-d');?>">
      <button id="akte-laden" class="i-btn i-btn-g" style="width:100%;margin-top:10px">Anzeigen</button>
      <button id="akte-pdf" class="i-btn i-btn-p" style="width:100%;margin-top:8px" disabled>Als PDF herunterladen</button>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card">
     <div class="i-card-hd">Personen</div>
     <div class="i-card-bd" id="akte-liste"><div class="i-spin">Zeitraum wählen und auf „Anzeigen" klicken.</div></div>
    </div>
   </div>
  </div>
 </div>
 <?php endif;?>
 <?php if($T('sw_bz')):?>
 <!-- Bestzeiten -->
 <div id="i-p-bz" class="i-panel" style="display:none">
  <?php if($cA||$cSW):?>
  <div class="i-card">
   <div class="i-card-hd">Bestzeiten importieren</div>
   <div class="i-card-bd">
    <div style="margin-bottom:14px">
     <label class="i-lbl" style="margin-top:0">DSV-Bestzeitenexport oder Tabelle einfügen (Strg+V) – oder Datei wählen</label>
     <textarea id="bz-paste" class="i-ctl" rows="6" placeholder="Tabelle kopieren (Strg+C) und hier einfügen (Strg+V), oder unten eine CSV-/Excel-Datei wählen.&#10;Liste je Zeit: Spalten Name (oder Nachname/Vorname), Jahrgang, Strecke (oder Strecke + Lage), Zeit, Datum – Bahn und Wettkampf wahlweise.&#10;DSV-Bestzeitenexport: erste Spalte 'Name', dann die Strecken (50F, 100F, …); das Datum steht in der Zelle unter der Zeit." style="font-family:ui-monospace,monospace;font-size:12px;white-space:pre"></textarea>
     <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">
      <button id="bz-paste-vorschau" class="i-btn i-btn-p">Vorschau prüfen</button>
      <label class="i-btn i-btn-g i-btn-sm" for="bz-datei" style="cursor:pointer">Datei wählen (CSV, Excel)</label>
      <input type="file" id="bz-datei" accept=".csv,.txt,.tsv,.xlsx" hidden data-no-save>
      <button id="bz-paste-clear" class="i-btn i-btn-g i-btn-sm">Leeren</button>
     </div>
     <div class="i-muted" style="font-size:11px;margin-top:6px">Der Schwimmer wird mannschaftsübergreifend zugeordnet — seine aktuelle Mannschaft wird automatisch übernommen. <strong>Nichts wird überschrieben:</strong> Jede Zeit kommt mit ihrem Datum in den Verlauf; schon vorhandene Zeiten werden übersprungen.</div>
    </div>
    <div id="bz-paste-vorschau-box" style="display:none">
     <div id="bz-paste-vorschau-content"></div>
    </div>
    <div id="bz-upload-status" style="margin-top:8px"></div>
   </div>
  </div>
  <?php endif;?>

  <div class="i-card">
   <div class="i-card-hd">Bestzeiten-Rangliste
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
     <select id="bz-mann-filter" class="i-ctl" style="width:auto"><option value="">Alle Mannschaften</option></select>
     <select id="bz-strecke-filter" class="i-ctl" style="width:auto">
      <option value="">Alle Strecken</option>
      <option value="50F">50m Freistil</option><option value="100F">100m Freistil</option>
      <option value="200F">200m Freistil</option><option value="400F">400m Freistil</option>
      <option value="800F">800m Freistil</option><option value="1500F">1500m Freistil</option>
      <option value="50B">50m Brust</option><option value="100B">100m Brust</option>
      <option value="200B">200m Brust</option><option value="50R">50m Rücken</option>
      <option value="100R">100m Rücken</option><option value="200R">200m Rücken</option>
      <option value="50S">50m Schmetterling</option><option value="100S">100m Schmetterling</option>
      <option value="200S">200m Schmetterling</option>
      <option value="100L">100m Lagen</option><option value="200L">200m Lagen</option>
      <option value="400L">400m Lagen</option>
     </select>
     <button id="bz-laden" class="i-btn i-btn-g">Laden</button>
     <?php if($cA||$cSW):?><button id="bz-loeschen" class="i-btn i-btn-r i-btn-sm" style="display:none">Alle löschen</button><?php endif;?>
    </div>
   </div>
   <div class="i-card-bd" id="bz-content">
    <span class="i-muted">Mannschaft und/oder Strecke wählen, dann "Laden" klicken.</span>
   </div>
  </div>

  <div class="i-card">
   <div class="i-card-hd">Bestzeiten exportieren</div>
   <div class="i-card-bd">
    <div class="i-notice i-notice-b" style="margin-bottom:14px">Exportiert eine tabellarische Übersicht: eine Zeile pro Schwimmer, Strecken als Spalten.</div>
    <label class="i-lbl">Umfang</label>
    <select id="bz-exp-scope" class="i-ctl" style="margin-bottom:12px">
     <option value="alle">Alle Schwimmer</option>
     <option value="mannschaft">Einzelne Mannschaft</option>
     <option value="schwimmer">Einzelner Schwimmer</option>
    </select>
    <div id="bz-exp-mann-wrap" style="display:none;margin-bottom:12px">
     <label class="i-lbl">Mannschaft</label>
     <select id="bz-exp-mann" class="i-ctl"><option value="">– wählen –</option></select>
    </div>
    <div id="bz-exp-sw-wrap" style="display:none;margin-bottom:12px">
     <label class="i-lbl">Schwimmer</label>
     <select id="bz-exp-sw" class="i-ctl"><option value="">– wählen –</option></select>
    </div>
    <label class="i-lbl">Format</label>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
     <select id="bz-exp-format" class="i-ctl" style="width:auto">
      <option value="pdf">PDF (zum Drucken/Speichern)</option>
      <option value="csv">CSV (für Excel)</option>
     </select>
     <button id="bz-exp-start" class="i-btn i-btn-p">Exportieren</button>
    </div>
    <div id="bz-exp-status" style="margin-top:10px"></div>
   </div>
  </div>
 </div>
 <?php endif;?>
 <?php if($T('sw_attest')):?>
 <div id="i-p-attest" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Atteste
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
     <select id="attv-mann" class="i-ctl" style="width:auto" data-no-save><option value="">Alle Mannschaften</option></select>
     <select id="attv-zustand" class="i-ctl" style="width:auto" data-no-save>
      <option value="">Alle Zustände</option>
      <option value="abgelaufen">Abgelaufen</option>
      <option value="laeuft_ab">Läuft ab</option>
      <option value="keines">Kein Attest</option>
      <option value="gueltig">Gültig</option>
     </select>
     <input type="text" id="attv-suche" class="i-ctl" style="width:170px" placeholder="Name suchen…" data-no-save>
     <button type="button" id="attv-laden" class="i-btn i-btn-p">Laden</button>
    </div>
   </div>
   <div class="i-card-bd">
    <div class="attv-kacheln" id="attv-kacheln" style="display:none"></div>
    <div id="attv-liste"><span class="i-muted">Mannschaft wählen oder auf „Laden" tippen.</span></div>
   </div>
  </div>
 </div>
 <?php endif;?>
 <?php if($T('sw_abz')):?>
 <div id="i-p-abz" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Abzeichen</div>
     <div class="i-card-bd">
      <label class="i-lbl" for="abz-mann" style="margin-top:0">Mannschaft</label>
      <select id="abz-mann" class="i-ctl"><option value="">Mannschaft wählen…</option></select>
      <div id="abz-katalog" style="margin-top:12px"></div>
      <div id="abz-hochladen-zeile" style="display:none;margin-top:10px">
       <?php /* Mehrere Bilder auf einmal — jedes wird ein Abzeichen, sein
          Name ist der Dateiname ohne Endung. */ ?>
       <input type="file" id="abz-bilder" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden data-no-save>
       <button type="button" id="abz-bilder-btn" class="i-btn i-btn-p" style="width:100%">Bilder hochladen</button>
       <div class="i-lbl-hint" style="margin-top:4px">Mehrere auf einmal möglich. Jedes Bild wird ein Abzeichen; der Name ist der Dateiname ohne Endung.</div>
      </div>
      <button id="abz-neu" class="i-btn i-btn-g" style="width:100%;margin-top:8px;display:none">+ Abzeichen ohne Bild</button>
      <button id="abz-pdf" class="i-btn i-btn-p" style="width:100%;margin-top:8px" disabled>Übersicht als PDF</button>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card">
     <div class="i-card-hd">Wer hat welches Abzeichen</div>
     <div class="i-card-bd" id="abz-matrix"><div class="i-spin">Mannschaft wählen.</div></div>
    </div>
   </div>
  </div>
 </div>
 <?php endif;?>
 <?php if($T('sw_refl')):?>
 <!-- ═══ REFLEXIONSBÖGEN (nur Schwimmen) ═══════════════════════════ -->
 <div id="i-p-refl" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Reflexionsbögen
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <select id="refl-mann" class="i-ctl" style="width:auto">
      <option value="">Mannschaft wählen…</option>
     </select>
    </div>
   </div>
   <div class="i-card-bd">
    <div id="refl-saison-info" class="i-lbl-hint" style="margin-bottom:12px"></div>

    <!-- Sub-Navigation -->
    <div class="refl-subnav" id="refl-subnav" style="display:none">
     <button class="refl-subtab on" data-rsub="uebersicht">Übersicht</button>
     <button class="refl-subtab" data-rsub="auswertung">Auswertung</button>
     <button class="refl-subtab" data-rsub="fragen">Stammfragen</button>
    </div>

    <!-- Übersicht -->
    <div class="refl-sub" id="refl-sub-uebersicht" style="display:none">
     <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0">
      <div id="refl-stat" class="i-muted" style="font-size:13px"></div>
      <button id="refl-erstellen" class="i-btn i-btn-p">Bögen für Saison erstellen</button>
     </div>
     <div id="refl-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
    </div>

    <!-- Auswertung: Antworten aller abgegebenen Bögen, gebündelt pro Frage -->
    <div class="refl-sub" id="refl-sub-auswertung" style="display:none">
     <div id="refl-ausw-stat" class="i-muted" style="font-size:13px;margin:14px 0"></div>
     <div id="refl-ausw-inhalt"><div class="i-hint">Mannschaft wählen, dann wird die Auswertung geladen.</div></div>
    </div>

    <!-- Stammfragen -->
    <div class="refl-sub" id="refl-sub-fragen" style="display:none">
     <p class="i-lbl-hint" style="margin:14px 0">Diese Fragen gelten für alle Reflexionsbögen dieser Mannschaft. Beim Erstellen der Bögen wird der aktuelle Stand gespeichert.</p>
     <div id="refl-fragen-liste"></div>
     <button id="refl-frage-add" class="i-btn i-btn-g i-btn-sm" style="margin-top:8px">+ Frage hinzufügen</button>
     <div style="margin-top:14px">
      <button id="refl-fragen-save" class="i-btn i-btn-p">Fragen speichern</button>
     </div>
    </div>

    <div id="refl-empty" class="i-muted" style="padding:8px 0">Bitte oben eine Mannschaft wählen.</div>
   </div>
  </div>
 </div>
 <?php endif;?>

 <!-- ═══ WETTKÄMPFE → ANWESENHEIT (9.31.0, vorher im Mannschaftsbuch) ═══
      Eigene Auswahl von Mannschaft und Tag — getrennt vom Mannschaftsbuch,
      damit nie für eine andere Mannschaft gespeichert wird als die oben
      gewählte. -->
 <?php if($_swWkAnw):?>
 <div id="i-p-wk-anw" class="i-panel" style="display:none">
  <div class="i-card" style="margin-bottom:12px">
   <div class="i-card-bd">
    <div class="mb-kopfzeile">
     <div class="mb-feld">
      <label class="i-lbl" for="wka-mann">Mannschaft</label>
      <select id="wka-mann" class="i-ctl" data-no-save><option value="">Mannschaft wählen…</option></select>
     </div>
     <div class="mb-feld">
      <label class="i-lbl" for="wka-datum">Datum</label>
      <input type="date" id="wka-datum" class="i-ctl" value="<?php echo date('Y-m-d');?>" data-no-save>
     </div>
     <div class="mb-feld mb-feld-tasten">
      <button type="button" id="wka-zurueck" class="i-btn i-btn-g" aria-label="Ein Tag zurück">‹</button>
      <button type="button" id="wka-heute" class="i-btn i-btn-g">Heute</button>
      <button type="button" id="wka-vor" class="i-btn i-btn-g" aria-label="Ein Tag weiter">›</button>
     </div>
    </div>
   </div>
  </div>
   <div id="mb-wk" class="mb-teil" style="margin-bottom:12px">
    <div class="i-card" id="anw-form">
     <div class="i-card-hd" id="anw-form-titel">Wettkampf</div>
     <div class="i-card-bd">
      <div id="mb-wk-kein" class="i-notice" style="display:none">An diesem Tag hat die Mannschaft keinen Wettkampf. Wettkämpfe und ihre Mannschaften stehen unter Wettkämpfe → Termine. Das Training des Tages steht im Mannschaftsbuch unter „Heute“.</div>
      <div id="mb-wk-wahl" class="mb-wk-wahl" style="display:none"></div>
      <div id="anw-eintraege"></div>
      <div id="mb-wk-status" style="display:flex;align-items:center;gap:10px;margin-top:12px">
       <span id="anw-save-status" style="flex-shrink:0;font-size:12px;color:#6b6e85" title="Status der automatischen Speicherung">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#5b6072;vertical-align:middle"></span>
        <span class="txt">Noch nichts erfasst</span>
       </span>
      </div>
     </div>
    </div>
   </div>
 </div>
 <?php endif;?>

 <!-- Wettkämpfe -->
 <div id="i-p-wk" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Neuer Wettkampf</div>
     <div class="i-card-bd">
      <button id="wk-neu" class="i-btn i-btn-p" style="width:100%">+ Wettkampf anlegen</button>
      <div class="i-muted" style="font-size:11px;margin-top:8px">Wettkämpfe mit Datumsbereich, teilnehmenden Mannschaften und Abschnitten pro Tag anlegen. Anschließend kann im Reiter „Anwesenheit" pro Tag die Anwesenheit erfasst werden.</div>
     </div>
    </div>
    <!-- Wo die öffentliche Übersicht herkommt. Sie läuft ausschließlich
         über den Kurzbefehl auf einer WordPress-Seite — das Plugin hat
         dafür bewusst keine eigene Adresse. Damit steht hier, wie die
         Seite aussieht und wie sie wiederkommt, falls sie fehlt. -->
    <div class="i-card" style="margin-top:12px">
     <div class="i-card-hd">Öffentliche Übersicht</div>
     <div class="i-card-bd">
      <div class="i-muted" style="font-size:11px">Den Kurzbefehl <code>[lsv07_wettkaempfe]</code> in eine WordPress-Seite setzen — dort steht dann jeder <strong>freigegebene</strong> Wettkampf mit Zeitraum, Ort, den teilnehmenden Mannschaften und den Dokumenten, ohne Anmeldung.</div>
      <div class="i-muted" style="font-size:11px;margin-top:6px">Vergangene Wettkämpfe verschwinden dort 10&nbsp;Tage nach ihrem Ende. Fehlt die Seite, steht der Kurzbefehl nicht mehr drin.</div>
     </div>
    </div>
    <div class="i-card" style="margin-top:12px">
     <div class="i-card-hd">Filter</div>
     <div class="i-card-bd">
      <label class="i-lbl">Mannschaft</label>
      <select id="wk-f-mann" class="i-ctl"><option value="">Alle</option></select>
      <label class="i-lbl">Jahr</label>
      <input type="number" id="wk-f-jahr" class="i-ctl" min="2020" max="2099" value="<?php echo date('Y');?>">
      <button id="wk-laden" class="i-btn i-btn-g" style="width:100%;margin-top:10px">Laden</button>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card">
     <div class="i-card-hd">Wettkämpfe</div>
     <div class="i-card-bd" id="wk-liste"><div class="i-spin">Auf „Laden" klicken um Wettkämpfe anzuzeigen.</div></div>
    </div>
   </div>
  </div>
 </div>

 <!-- ═══ WETTKÄMPFE → STATISTIK (9.31.0, vorher in der Seitenleiste) ═══ -->
 <?php if($T('sw_wk')):?>
 <div id="i-p-wk-stat" class="i-panel" style="display:none">
    <div class="i-card">
     <div class="i-card-hd">Statistik
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
       <select id="wkstat-mann" class="i-ctl" style="width:auto"><option value="">Alle Mannschaften</option></select>
       <input type="date" id="wkstat-von" class="i-ctl" style="width:138px" value="<?php echo date('Y-01-01');?>">
       <input type="date" id="wkstat-bis" class="i-ctl" style="width:138px" value="<?php echo date('Y-12-31');?>">
       <button id="wkstat-laden" class="i-btn i-btn-g">Laden</button>
      </div>
     </div>
     <div class="i-card-bd" id="wkstat-content"><span class="i-muted">Zeitraum wählen und auf "Laden" klicken.</span></div>
    </div>
 </div>
 <?php endif;?>

 <!-- Springer -->
 <div id="i-p-spr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Springerschichten
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <input type="date" id="spr-von" class="i-ctl" style="width:142px" value="<?php echo date('Y-m-d');?>">
     <input type="date" id="spr-bis" class="i-ctl" style="width:142px" value="<?php echo date('Y-m-d',strtotime('+28 days'));?>">
     <select id="spr-mann-filter" class="i-ctl" style="width:auto"><option value="">Alle Mannschaften</option></select>
     <button id="spr-laden" class="i-btn i-btn-g">Anzeigen</button>
    </div>
   </div>
   <div class="i-card-bd">
    <span class="i-muted">Sie können sich als Springer für Trainings anderer Mannschaften eintragen (max. 2 pro Training).</span>
    <div id="spr-grid" style="margin-top:10px"><span class="i-muted">Zeitraum wählen und auf "Anzeigen" klicken.</span></div>
   </div>
  </div>
 </div>

 <!-- ═══ WETTKAMPFMELDUNGEN ═════════════════════════════════════════
      Zwei Schritte in einem Panel: Kopf → Raster (Schwimmer × Wettkampf).
      Immer nur ein Schritt sichtbar, damit es auf dem Handy nicht
      unübersichtlich wird.                                            -->
 <?php if($T('sw_meld_empf')):?>
 <!-- 9.39.0: Ansicht des Meldungs-Empfängers -->
 <div id="i-p-meld-empf" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Freigegebene Meldungen <button type="button" class="i-btn i-btn-g i-btn-sm" id="mempf-neu">Aktualisieren</button></div>
   <div class="i-card-bd">
    <div class="i-hint" style="margin-bottom:10px">Hier stehen alle Meldungen, die eine Mannschaft mit „Freigeben &amp; Mail an …“ freigegeben hat. Die Dateien für alle Mannschaften und DSV Form 101 entstehen nur hier (und beim Admin). Noch nicht freigegebene Mannschaften stehen grau dabei.</div>
    <div id="mempf-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
   </div>
  </div>
 </div>
 <?php endif;?>
 <?php if($T('sw_meld')):?>
 <div id="i-p-meld" class="i-panel" style="display:none">

  <!-- Bestehende Meldelisten -->
  <div class="i-card" id="meld-karte-liste">
   <div class="i-card-hd">Meldungen
    <div style="display:flex;gap:6px;flex-wrap:wrap">
     <button id="meld-import" class="i-btn i-btn-g">Meldung hochladen</button>
     <button id="meld-neu" class="i-btn i-btn-p">+ Neue Meldung</button>
    </div>
   </div>
   <div class="i-card-bd" id="meld-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>

  <!-- Schritt 1: Wettkampf und Mannschaft -->
  <div class="i-card" id="meld-karte-kopf" style="display:none">
   <div class="i-card-hd">
    <span><span class="meld-schritt">Schritt 1 von 2</span> Wettkampf und Mannschaft</span>
   </div>
   <div class="i-card-bd">
    <label class="i-lbl" for="meld-wk">Wettkampf</label>
    <select id="meld-wk" class="i-ctl"><option value="">Wettkampf wählen…</option></select>
    <label class="i-lbl" for="meld-mann">Mannschaft</label>
    <select id="meld-mann" class="i-ctl"><option value="">Mannschaft wählen…</option></select>
    <div class="meld-knopfzeile">
     <button id="meld-kopf-zurueck" class="i-btn i-btn-g">Abbrechen</button>
     <button id="meld-kopf-weiter" class="i-btn i-btn-p">Weiter zur Meldung</button>
    </div>
   </div>
  </div>

  <!-- Schritt 2: Raster Schwimmer × Wettkampf -->
  <div class="i-card" id="meld-karte-tab" style="display:none">
   <div class="i-card-hd">
    <span><span class="meld-schritt">Schritt 2 von 2</span> <span id="meld-tab-titel">Meldeliste</span> <span class="i-bdg i-bdg-b" id="meld-summe">0 Starts</span></span>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
     <button id="meld-tab-zurueck" class="i-btn i-btn-g">Zurück</button>
     <button id="meld-tab-fokus" class="i-btn i-btn-g" aria-pressed="false" title="Tabelle bildschirmfüllend und ganz sichtbar (Esc beendet)">Fokus</button>
     <span class="meld-fokus-zoom" role="group" aria-label="Zoom">
      <button type="button" class="i-btn i-btn-g" id="meld-zoom-aus" title="Kleiner (−)" aria-label="Kleiner">−</button>
      <button type="button" class="i-btn i-btn-g" id="meld-zoom-ganz" title="Alles zeigen (0)">Alles zeigen</button>
      <span class="meld-zoom-wert" id="meld-zoom-wert" aria-live="polite">100 %</span>
      <button type="button" class="i-btn i-btn-g" id="meld-zoom-ein" title="Größer (+)" aria-label="Größer">+</button>
     </span>
     <button id="meld-tab-speichern" class="i-btn i-btn-p">Speichern</button>
     <button id="meld-tab-export" class="i-btn i-btn-g">Exportieren</button>
     <button id="meld-tab-excel" class="i-btn i-btn-g" style="display:none" tabindex="-1" aria-hidden="true">Excel-Export</button>
     <button id="meld-tab-pdf" class="i-btn i-btn-g" style="display:none" tabindex="-1" aria-hidden="true">PDF-Export</button>
    </div>
   </div>
   <div class="i-card-bd">
    <div id="meld-tab-inhalt"></div>
   </div>
  </div>
 </div>
 <?php endif;?>

 <!-- ═══ TRAININGSPLAN (Titel + Sessions, Anzeige/PDF, Freigeben) ═══ -->
 <?php if($T('sw_tp')):?>
 <div id="i-p-tp" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Trainingsplan
    <span class="tp-kopf-knoepfe">
     <button id="tp-neu" class="i-btn i-btn-p">+ Neuer Trainingsplan</button>
     <button id="tp-neu-vorlage" class="i-btn i-btn-p" style="display:none">+ Neue Vorlage</button>
    </span>
   </div>
   <div class="i-card-bd">
    <div class="tp-subnav">
     <button class="tp-subtab on" data-tpsub="eigene">Meine Pläne</button>
     <button class="tp-subtab" data-tpsub="vorlagen">Vorlagen <span class="tp-korb-zahl" id="tp-vorlagen-zahl"></span></button>
     <button class="tp-subtab" data-tpsub="freigegeben">Freigegeben</button>
     <button class="tp-subtab" data-tpsub="planung">Planung</button>
     <button class="tp-subtab" data-tpsub="papierkorb" id="tp-tab-korb" hidden>Papierkorb <span class="tp-korb-zahl" id="tp-korb-zahl"></span></button>
    </div>
    <?php /* Bibliothek (9.27.0): Suche und Filter über Meine Pläne,
       Vorlagen und Freigegeben. Gefiltert wird im Browser. */ ?>
    <div class="tp-filter" id="tp-filter" role="search">
     <input type="search" id="tp-f-suche" class="i-ctl" placeholder="Suchen: Titel, Schlagwort, Name" aria-label="Pläne durchsuchen" data-no-save>
     <select id="tp-f-tag" class="i-ctl" aria-label="Schlagwort" data-no-save><option value="">Alle Schlagworte</option></select>
     <select id="tp-f-umfang" class="i-ctl" aria-label="Umfang" data-no-save></select>
     <select id="tp-f-int" class="i-ctl" aria-label="Intensität" data-no-save><option value="">Jede Intensität</option></select>
     <button type="button" id="tp-f-weg" class="i-btn i-btn-g i-btn-sm" hidden>Filter zurücksetzen</button>
    </div>
    <?php /* Nach dem Löschen: „Rückgängig" holt den Plan sofort zurück. */ ?>
    <div class="tp-rueck" id="tp-rueck" role="status" aria-live="polite" hidden></div>
    <div class="i-tp-sub" id="tp-sub-eigene">
     <div id="tp-liste-eigene" style="margin-top:14px"><div class="i-laedt i-spin">Wird geladen…</div></div>
    </div>
    <div class="i-tp-sub" id="tp-sub-freigegeben" style="display:none">
     <div class="i-muted" style="font-size:11px;margin:14px 0 0">Trainingspläne, die andere Trainer freigegeben haben — nur lesbar.</div>
     <div id="tp-liste-freigegeben" style="margin-top:10px"><div class="i-laedt i-spin">Wird geladen…</div></div>
    </div>
    <div class="i-tp-sub" id="tp-sub-vorlagen" style="display:none">
     <div class="i-muted" style="font-size:11px;margin:14px 0 0">Ganze Pläne zum Wiederverwenden. „Plan daraus erstellen" legt einen neuen eigenen Plan an.</div>
     <div id="tp-liste-vorlagen" style="margin-top:10px"></div>
    </div>
    <?php /* Wochen- und Saisonplanung (9.27.0): Kalender je Mannschaft,
       Pläne auf Trainingstage legen, geplanter Umfang gegen Wochenziel. */ ?>
    <div class="i-tp-sub" id="tp-sub-planung" style="display:none">
     <div class="tpk-wahl">
      <label class="tpk-feld"><span class="i-lbl">Mannschaft</span><select id="tpk-mann" class="i-ctl" data-no-save><option value="">Mannschaft wählen…</option></select></label>
      <label class="tpk-feld"><span class="i-lbl">Saison</span><select id="tpk-saison" class="i-ctl" data-no-save><option value="">Laufende Saison</option></select></label>
     </div>
     <div class="tpk-summe" id="tpk-summe" hidden></div>
     <div id="tpk-wochen" class="tpk-wochen"></div>
    </div>
    <div class="i-tp-sub" id="tp-sub-papierkorb" style="display:none">
     <div class="i-muted" style="font-size:11px;margin:14px 0 0">Gelöschte Pläne bleiben 30 Tage hier und lassen sich wiederherstellen; danach werden sie samt PDFs gelöscht.</div>
     <div id="tp-liste-papierkorb" style="margin-top:10px"></div>
    </div>
   </div>
  </div>
 </div>
 <?php endif;?>

</div>
<?php endif;?>

<?php /* ══ ABRECHNUNG ══

   EIN Bereich für alles, was abgerechnet wird — seit 9.5.0. Vorher
   waren es zwei: „Trainer" (i-sec-t) und „Verwaltung" (i-sec-v). Sie
   sind hier aufgegangen; ihre Panels sind unverändert, nur die
   Reiterleiste ist jetzt eine.

   Welche Reiter darin stehen, entscheiden die Rechte. `$_abrErst` ist
   der erste, den dieses Konto sehen darf — er ist der aktive Reiter UND
   das offene Panel. Das muss zusammenpassen: Die Oberfläche richtet
   eine Reiterreihe nur dann ein, wenn KEIN Reiter aktiv ist (siehe
   lsvReiterreiheEinrichten). Stünde ein Reiter auf „an", dessen Panel
   zu ist, blieb der Bereich leer. Darum kommt beides aus derselben
   Angabe.

   Darin steht auch der Weg nach draussen, als Panel: Zeigt die
   Konfiguration auf „link", bleibt die Reiterleiste weg und es steht
   nur der Verweis da. `data-abr` sagt, zu welchem Weg ein Teil gehört;
   beides steht in der Seite, damit das Umschalten sofort greift.

   Der Verweis führt nach aussen. Darum rel="noopener noreferrer": ohne
   noopener kann die geöffnete Seite über window.opener auf dieses
   Fenster zugreifen, ohne noreferrer schickt der Browser die aktuelle
   Adresse des internen Bereichs als Referrer mit — und die enthält
   Abschnitt und Panel, also eine Aussage darüber, was dieses Konto
   gerade tut. */
if($cT||$cV):
  $_abrModus = class_exists('LSV07I_Abrechnungsweg')
                 ? LSV07I_Abrechnungsweg::modus() : 'intern';
  /* Die Reiter der Abrechnung: Panel => [ Beschriftung, Symbol, Recht ].
     EINE Liste — aus ihr kommt die Reiterleiste, und aus ihr kommt
     auch, welcher Reiter der erste ist. Zwei Listen (eine fürs Zeichnen,
     eine für die Reihenfolge) liefen beim ersten neuen Reiter
     auseinander: Die Leiste hätte ihn, die Reihenfolge nicht. */
  $_abrAlle = [
    'i-p-tr-abr'      => [ 'Meine Abrechnung',          'geld',      $cT ],
    'i-p-tr-sonder'   => [ 'Sonderabrechnung',          'stern',     $cT && $T('tr_sonder') ],
    'i-p-tr-sportler' => [ 'Sportler',                  'schwimmer', $cT && $T('tr_sportler') ],
    'i-p-tr-sd'       => [ 'Stammdaten',                'ausweis',   $cT ],
    'i-p-vw-sw'       => [ 'Eingereichte Abrechnungen', 'haken',     $cSW ],
    'i-p-vw-kw'       => [ 'Kassenwart',                'kasse',     $cKW ],
  ];
  $_abrReiter = [];
  foreach ( $_abrAlle as $_p => $_d ) if ( $_d[2] ) $_abrReiter[] = $_p;
  $_abrErst = $_abrReiter[0] ?? '';
  /* Ein Teil, der zum geltenden Weg nicht gehört, steht auf
     display:none — aber er steht in der Seite. */
  $_abrWeg = function($modus) use ($_abrModus){
      return ' data-abr="'.esc_attr($modus).'"'
           . ($modus===$_abrModus ? '' : ' style="display:none"');
  };
  /* Das offene Panel — aus derselben Angabe wie der aktive Reiter. */
  $_abrZeig = function($p) use ($_abrErst){
      return ' style="display:'.($p === $_abrErst ? 'block' : 'none').'"';
  };
?>
<div id="i-sec-abr" class="i-sec" style="display:none">
 <div class="i-sec-hd" style="display:none"><h2>Abrechnung</h2></div>

 <!-- Der Weg nach draussen — nur im Weg „link" -->
 <div id="i-p-abr-link" class="i-panel"<?php echo $_abrWeg('link');?>>
  <div class="i-card">
   <div class="i-card-hd">Abrechnung</div>
   <div class="i-card-bd">
    <p style="margin:0 0 14px">Die Abrechnung läuft in einem eigenen Plugin.
     Dort stehen Übungsleiterabrechnung, Rechnungen und Belege.</p>
    <p style="margin:0">
     <a class="i-btn i-btn-p" style="text-decoration:none"
        href="<?php echo esc_url( class_exists('LSV07I_Abrechnungsweg')
                 ? LSV07I_Abrechnungsweg::ZIEL
                 : 'https://lsv07.info/lsv-abrechnung' );?>"
        target="_blank" rel="noopener noreferrer">Zur Abrechnung</a>
    </p>
   </div>
  </div>
 </div>

 <div class="i-tabs i-navgrid"<?php echo $_abrWeg('intern');?>>
  <?php foreach ( $_abrAlle as $_p => $_d ):
          if ( ! $_d[2] ) continue;
          lsv07i_navicon( $_p, $_d[0], $_d[1], $_p === $_abrErst );
        endforeach;?>
 </div>

 <?php if($cSW):?>
 <div id="i-p-vw-sw" class="i-panel"<?php echo $_abrZeig('i-p-vw-sw');?>>
  <div class="i-card">
   <div class="i-card-hd"><span id="vw-titel">Eingereichte Abrechnungen</span>
    <div style="display:flex;gap:6px;align-items:center">
     <select id="vw-filter" class="i-ctl" style="width:auto">
      <option value="">Alle Status</option>
      <option value="eingereicht">Eingereicht</option>
      <option value="genehmigt">Genehmigt</option>
      <option value="zurueck">Zurückgegeben</option>
      <option value="entwurf">Entwurf</option>
     </select>
     <select id="vw-archiv" class="i-ctl" style="width:auto" title="Archivierte Abrechnungen sind nur ausgeblendet — hier sind sie einsehbar">
      <option value="">Aktuelle</option>
      <option value="1">Archiv</option>
     </select>
     <button id="vw-laden" class="i-btn i-btn-g">Laden</button>
    </div>
   </div>
   <div class="i-card-bd" id="vw-liste"><span class="i-muted">Bitte auf "Laden" klicken.</span></div>
  </div>
 </div>
 <?php endif;?>
 <?php if($cKW):?>
 <div id="i-p-vw-kw" class="i-panel"<?php echo $_abrZeig('i-p-vw-kw');?>>
  <div class="i-tabs">
   <button class="i-tab on" data-panel="i-p-kw-liste">Genehmigte Abrechnungen</button>
   <button class="i-tab" data-panel="i-p-kw-jahr">Jahresübersicht</button>
   <?php $_kwApp = class_exists('LSV07I_Kassenapp') && ( LSV07I_Access::is_finanzwart()
                   || ( $_lsvPerm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_BEZAHLT ) ) );
   if ( $_kwApp ):?>
   <button class="i-tab" data-panel="i-p-kw-app">Kassen-App</button>
   <?php endif;?>
  </div>
  <div id="i-p-kw-liste" class="i-panel" style="display:block">
   <div class="i-card">
    <div class="i-card-hd">Genehmigte Abrechnungen<button id="kw-laden" class="i-btn i-btn-g">Laden</button></div>
    <div class="i-card-bd" id="kw-liste"><span class="i-muted">Bitte auf "Laden" klicken.</span></div>
   </div>
  </div>
  <div id="i-p-kw-jahr" class="i-panel" style="display:none">
   <div class="i-card">
    <div class="i-card-hd">Jahresübersicht Abrechnungen
    <div style="display:flex;gap:6px;align-items:center">
      <select id="kw-jahr-sel" class="i-ctl" style="width:auto"><option value="<?php echo date('Y');?>"><?php echo date('Y');?></option></select>
      <button id="kw-jahr-laden" class="i-btn i-btn-g">Laden</button>
      <button id="kw-csv-export" class="i-btn i-btn-p" style="display:none">CSV exportieren</button>
      <button id="kw-jahr-pdf" class="i-btn i-btn-g" style="display:none">PDF exportieren</button>
     </div>
    </div>
    <div class="i-card-bd" id="kw-jahr-content"><span class="i-muted">Bitte auf "Laden" klicken.</span></div>
   </div>
  </div>
  <?php if ( $_kwApp ):?>
  <div id="i-p-kw-app" class="i-panel" style="display:none">
   <div class="i-card">
    <div class="i-card-hd">Export für die Kassen-App</div>
    <div class="i-card-bd" id="kw-app">
     <p class="i-muted" style="margin:0 0 12px">Alle genehmigten, noch nicht bezahlten Abrechnungen als
      verschlüsselte Datei. Nur die unten hinterlegten Computer können sie öffnen. Die Datei selbst per
      E-Mail an die Finanzabteilung schicken. „Bezahlt“ danach wie gewohnt im Reiter „Genehmigte Abrechnungen“ antippen.</p>
     <div id="kw-app-stand" class="i-muted">Wird geladen…</div>
     <p style="margin:12px 0 0"><button id="kw-app-export" class="i-btn i-btn-p" disabled>Export-Datei erstellen</button></p>
    </div>
   </div>
   <div class="i-card">
    <div class="i-card-hd">Einrichtung</div>
    <div class="i-card-bd">
     <p style="margin:0 0 6px"><b>1. Prüfschlüssel des Vereins</b> — beim Einrichten der App eintragen.
      Daran erkennt die App, dass eine Datei wirklich von hier kommt.</p>
     <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
      <input id="kw-app-pruef" class="i-ctl" readonly style="flex:1;min-width:220px;font-family:monospace;font-size:12px">
      <button id="kw-app-pruef-kopie" class="i-btn i-btn-g">Kopieren</button>
     </div>
     <p class="i-muted" style="margin:4px 0 16px">Fingerabdruck: <span id="kw-app-pruef-fp" style="font-family:monospace"></span> — muss in der App genauso stehen.</p>
     <p style="margin:0 0 6px"><b>2. Computer mit der Kassen-App</b> — den App-Schlüssel aus der App hier einfügen.</p>
     <div id="kw-app-liste"></div>
     <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
      <input id="kw-app-name" class="i-ctl" maxlength="60" placeholder="Name, z. B. Laptop Kassenwart" style="flex:1;min-width:160px">
      <input id="kw-app-code" class="i-ctl" placeholder="KASSE1:…" autocomplete="off" spellcheck="false" style="flex:2;min-width:220px;font-family:monospace;font-size:12px">
      <button id="kw-app-add" class="i-btn i-btn-g">Hinterlegen</button>
     </div>
    </div>
   </div>
  </div>
  <?php endif;?>
 </div>
 <?php endif;?>
 <?php if($cSW):?>
 <div id="i-p-vw-trainer" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Trainer-Übersicht</div>
   <div class="i-card-bd" id="vw-trainer-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <?php endif;?>

 <?php /* ── Die Teile des Trainers: eigene Abrechnung,
          Sonderabrechnung, Sportler, Stammdaten. Unverändert; sie
          stehen nur nicht mehr in einem eigenen Bereich. ── */ ?>
 <?php if($cT):?>

 <div id="i-p-tr-abr" class="i-panel"<?php echo $_abrZeig('i-p-tr-abr');?>>
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Quartal wählen</div>
     <div class="i-card-bd">
      <label class="i-lbl">Quartal</label>
      <select id="tr-quartal" class="i-ctl">
       <option value="Q1">Q1 (Jan – Mrz)</option>
       <option value="Q2">Q2 (Apr – Jun)</option>
       <option value="Q3">Q3 (Jul – Sep)</option>
       <option value="Q4">Q4 (Okt – Dez)</option>
      </select>
      <label class="i-lbl">Jahr</label>
      <input type="number" id="tr-jahr" class="i-ctl" value="<?php echo date('Y');?>" min="2020" max="2035">
      <button id="tr-laden" class="i-btn i-btn-p" style="width:100%;margin-top:12px">Laden / Erstellen</button>
     </div>
    </div>
    <div id="tr-summary-card" class="i-card" style="display:none;margin-top:12px">
     <div class="i-card-hd">Zusammenfassung</div>
     <div class="i-card-bd" id="tr-summary"></div>
    </div>
   </div>
   <div class="i-main">
    <div id="tr-detail-card" class="i-card" style="display:none">
     <div class="i-card-hd"><span id="tr-titel">Abrechnung</span><div id="tr-aktionen"></div></div>
     <div class="i-card-bd">
      <div id="tr-statusbar"></div>
      <!-- Subtabs -->
      <div class="i-tabs" style="margin-bottom:14px">
       <button class="i-tab on" data-panel="i-p-tr-training">Trainingstage</button>
       <button class="i-tab" data-panel="i-p-tr-wk">Wettkämpfe</button>
       <button class="i-tab" data-panel="i-p-tr-km">Kilometergeld</button>
      </div>
      <div id="i-p-tr-training" class="i-panel" style="display:block">
       <div id="tr-tage"></div>
       <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button id="tr-add-tag" class="i-btn i-btn-g" style="display:none">+ Training manuell hinzufügen</button>
       </div>
      </div>
      <div id="i-p-tr-wk" class="i-panel" style="display:none">
       <div id="tr-wk-liste"></div>
       <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button id="tr-add-wk" class="i-btn i-btn-g" style="display:none">+ Wettkampf manuell</button>
        <button id="tr-add-wk-offen" class="i-btn i-btn-p" style="display:none">+ Wettkampftag aus Anwesenheit</button>
       </div>
      </div>
      <div id="i-p-tr-km" class="i-panel" style="display:none">
       <div class="i-notice i-notice-b" style="margin-bottom:12px">Bitte nur einfache Fahrt abgeben, die Rückfahrt wird automatisch dazugerechnet.</div>
       <div id="tr-km-info" class="i-notice i-notice-y" style="display:none"></div>
       <div id="tr-km-liste"></div>
       <button id="tr-add-km" class="i-btn i-btn-g" style="margin-top:10px;display:none">+ Fahrtkosten hinzufügen</button>
      </div>
     </div>
    </div>
   </div>
  </div>
 </div>

 <?php if($T('tr_sonder')):?>
 <!-- Sonderabrechnung: Tag + Stunden statt Mannschaftstraining. Nutzt
      dieselbe Quartals-Logik wie "Meine Abrechnung", aber mit eigenen
      DOM-IDs (tr-sonder-*) und einer einzigen, einfachen Eintragsliste. -->
 <div id="i-p-tr-sonder" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Quartal wählen</div>
     <div class="i-card-bd">
      <label class="i-lbl">Quartal</label>
      <select id="tr-sonder-quartal" class="i-ctl">
       <option value="Q1">Q1 (Jan – Mrz)</option>
       <option value="Q2">Q2 (Apr – Jun)</option>
       <option value="Q3">Q3 (Jul – Sep)</option>
       <option value="Q4">Q4 (Okt – Dez)</option>
      </select>
      <label class="i-lbl">Jahr</label>
      <input type="number" id="tr-sonder-jahr" class="i-ctl" value="<?php echo date('Y');?>" min="2020" max="2035">
      <button id="tr-sonder-laden" class="i-btn i-btn-p" style="width:100%;margin-top:12px">Laden / Erstellen</button>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div id="tr-sonder-detail-card" class="i-card" style="display:none">
     <div class="i-card-hd"><span id="tr-sonder-titel">Sonderabrechnung</span><div id="tr-sonder-aktionen"></div></div>
     <div class="i-card-bd">
      <div id="tr-sonder-statusbar"></div>
      <div class="i-lbl-hint" style="margin:10px 0">Ein Eintrag pro Tag: Datum auswählen und Stunden angeben.</div>
      <div id="tr-sonder-liste"></div>
      <button id="tr-sonder-add" class="i-btn i-btn-g" style="margin-top:10px;display:none">+ Eintrag hinzufügen</button>
     </div>
    </div>
   </div>
  </div>
 </div>
 <?php endif;?>

 <?php if($T('tr_sportler')):?>
 <!-- Trainer: eigene Sportler anlegen, bearbeiten und in eine andere
      Mannschaft verschieben. Nutzt dasselbe Schwimmer-Formular wie der
      Admin-Bereich (#m-sw), serverseitig auf die eigenen Mannschaften
      beschränkt. Eigenes Recht, kein Rollen-Fallback. -->
 <div id="i-p-tr-sportler" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Sportler
    <button id="tr-sw-neu" class="i-btn i-btn-p">+ Sportler anlegen</button>
   </div>
   <div class="i-card-bd" id="tr-sw-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <?php endif;?>

 <div id="i-p-tr-sd" class="i-panel" style="display:none">
  <div class="i-card" style="max-width:500px">
   <div class="i-card-hd">Stammdaten für Abrechnung</div>
   <div class="i-card-bd">
    <span class="i-muted">Diese Daten werden für die Abrechnung benötigt.</span>
    <label class="i-lbl">Stundensatz (EUR/Std.)</label><input type="number" id="sd-satz" class="i-ctl" step="0.01" min="0" max="9999.99" inputmode="decimal" placeholder="z.B. 12.00" data-no-save><div class="i-lbl-hint" id="sd-satz-hinweis">Jede Änderung wird protokolliert. Bereits eingereichte Abrechnungen behalten ihren Satz.</div>
    <label class="i-lbl">Kontoinhaber</label><input type="text" id="sd-empfaenger" class="i-ctl" placeholder="Name wie auf dem Konto" maxlength="200">
    <label class="i-lbl">IBAN</label><input type="text" id="sd-iban" class="i-ctl" placeholder="DE00 0000 0000 0000 0000 00" maxlength="34">
    <label class="i-lbl">BIC</label><input type="text" id="sd-bic" class="i-ctl" maxlength="11">
    <label class="i-lbl">Straße und Hausnummer</label><input type="text" id="sd-strasse" class="i-ctl">
    <div class="i-row" style="margin-top:0">
     <div class="i-f"><label class="i-lbl">PLZ</label><input type="text" id="sd-plz" class="i-ctl" maxlength="10"></div>
     <div class="i-f" style="flex:2"><label class="i-lbl">Ort</label><input type="text" id="sd-ort" class="i-ctl"></div>
    </div>
    <button id="sd-save" class="i-btn i-btn-p" style="margin-top:14px">Stammdaten speichern</button>
   </div>
  </div>
 </div>
 <?php endif;?>
</div><!-- /i-sec-abr -->
<?php endif;?>

<?php /* ══ ADMIN ══ */ if($cA):?>
<div id="i-sec-a" class="i-sec" <?php echo lsv07i_isec('a',$first);?>>
 <div class="i-sec-hd" style="display:none"><h2>Administration</h2></div>
 <?php $_adm = LSV07I_Access::is_admin(); ?>
 <?php /* Admin in Gruppen (9.0.0): Import, Rechte, Verein, Personen,
    Benachrichtigungen, Log — so steht es in der neuen Struktur.

    Zwei Dinge nennt die Struktur nicht, die es aber gibt:
    • Konfiguration — sie steht unter Verein. Ohne Navigationsplatz wäre
      sie nicht mehr erreichbar, und dort stehen die Schalter des
      Plugins.
    • Die Attest-Übersicht der Administration — sie steht unter Personen.
      Die Atteste einer Mannschaft stehen weiter in Schwimmen; dies hier
      ist der Blick über alle. */ ?>
 <div class="i-tabs i-navgrid i-grpnav">
  <?php if($_adm):            lsv07i_grpicon('imp',   'Import',  'import');  endif;?>
  <?php if($T('adm_rechte')): lsv07i_grpicon('rechte','Rechte',  'schild');  endif;?>
  <?php if($_adm||$T('adm_saison')): lsv07i_grpicon('verein','Verein','buch');endif;?>
  <?php if($_adm||$T('adm_atteste')):lsv07i_grpicon('pers', 'Personen','gruppe');endif;?>
  <?php if($_adm):            lsv07i_grpicon('ben',   'Benachrichtigungen','glocke');endif;?>
  <?php if($T('adm_log')):    lsv07i_grpicon('log',   'Log',     'log');     endif;?>
  <?php if($T('adm_support')):lsv07i_grpicon('support','Support','person');  endif;?>
 </div>
 <div class="i-tabs i-subtabs">
  <?php /* „Daten einlesen" ist der Weg für alle Datenarten. Der
     Personen-Assistent bleibt daneben: Er verknüpft zusätzlich
     WordPress-Konten und kennt Vor- und Nachname in einer Spalte. */ ?>
  <?php if($_adm):            lsv07i_subtab('imp',   'i-p-adm-import',      'Daten einlesen');endif;?>
  <?php if($_adm):            lsv07i_subtab('imp',   'i-p-adm-personen-csv','Personen-Assistent');endif;?>
  <?php if($_adm):            lsv07i_subtab('imp',   'i-p-adm-import-bz',   'Bestzeiten');   endif;?>
  <?php if($T('adm_rechte')): lsv07i_subtab('rechte','i-p-adm-rechte',      'Rechte');       endif;?>
  <?php if($T('adm_saison')): lsv07i_subtab('verein','i-p-adm-saison',      'Saisons');      endif;?>
  <?php if($_adm):            lsv07i_subtab('verein','i-p-adm-mannschaften','Mannschaften'); endif;?>
  <?php if($_adm):            lsv07i_subtab('verein','i-p-adm-zeiten',      'Trainingszeiten');endif;?>
  <?php if($_adm):            lsv07i_subtab('verein','i-p-adm-stammdaten',  'Stammdaten');   endif;?>
  <?php if($_adm):            lsv07i_subtab('verein','i-p-adm-cfg',         'Konfiguration'); endif;?>
  <?php if($_adm):            lsv07i_subtab('pers',  'i-p-adm-personen-tab','Personen');     endif;?>
  <?php if($_adm):            lsv07i_subtab('pers',  'i-p-adm-trainer',     'Trainer');      endif;?>
  <?php if($_adm):            lsv07i_subtab('pers',  'i-p-adm-sportler',    'Sportler');     endif;?>
  <?php if($T('adm_atteste')):lsv07i_subtab('pers',  'i-p-adm-atteste',     'Atteste');      endif;?>
  <?php if($_adm):            lsv07i_subtab('ben',   'i-p-adm-ben',         'Benachrichtigungen');endif;?>
  <?php if($_adm):            lsv07i_subtab('ben',   'i-p-adm-mail',        'Mails');        endif;?>
  <?php if($T('adm_log')):    lsv07i_subtab('log',   'i-p-adm-log',         'Log');          endif;?>
  <?php if($T('adm_support')):lsv07i_subtab('support','i-p-adm-support',    'Support-Modus');endif;?>
 </div>

 <!-- ═══ ZUSAMMENGEFÜHRTE VERWALTUNG (mit Sportart-Dropdown) ══════ -->
 <!-- Container Trainer -->
 <div id="i-p-adm-trainer" class="i-panel" style="display:none">
  <div class="i-sportfilter">
   <label class="i-lbl">Sportart</label>
   <select class="i-ctl i-sportart-sel" data-group="trainer" style="width:auto">
    <option value="s">Schwimmen</option>
    <option value="tri">Triathlon</option>
    <option value="fit">Fitness</option>
   </select>
  </div>
  <div class="pt-werkzeug">
   <button class="i-btn i-btn-g pt-gr-ansicht" data-gruppe="trainer" aria-pressed="false" title="Alle Daten der Trainer dieser Sportart in einer Tabelle — direkt bearbeiten">Tabelle</button>
   <button class="i-btn i-btn-g pt-gr-fusion" data-gruppe="trainer" title="Doppelt angelegte Trainer zusammenführen — 30 Tage rückgängig machbar">Doppelte zusammenführen</button>
   <input type="text" class="i-ctl pt-gr-suche" id="pt-suche-trainer" placeholder="Suchen…" aria-label="Trainer in der Tabelle suchen" style="display:none">
  </div>
  <div class="pt-host" id="pt-host-trainer" style="display:none"></div>
 </div>
 <!-- Container Personen (zentrale Personen-Tabelle) -->
 <div id="i-p-adm-personen-tab" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Personen
    <span style="display:inline-flex;gap:6px;flex-wrap:wrap">
     <button id="pers-ansicht" class="i-btn i-btn-g" aria-pressed="false" title="Alle Daten aller Personen in einer Tabelle — direkt bearbeiten">Tabelle</button>
     <button id="pers-fusion" class="i-btn i-btn-g" title="Doppelt angelegte Personen zu einer zusammenführen — 30 Tage rückgängig machbar">Doppelte zusammenführen</button>
     <button id="pers-add" class="i-btn i-btn-p">+ Person anlegen</button>
    </span>
   </div>
   <div class="i-card-bd">
    <div class="i-notice i-notice-b" style="margin-bottom:14px">Zentrale Personenliste über alle Sparten. Hier lassen sich Stammdaten, Sparten/Rollen und Mannschaften pflegen. Ein WordPress-Account ist optional — wird einer verknüpft, erhält die Person darüber in der Rechteverwaltung ihre Rechte.</div>
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
     <input type="text" id="pers-suche" class="i-ctl" placeholder="Suchen…" style="width:auto;flex:1;min-width:160px">
     <select id="pers-f-sparte" class="i-ctl" style="width:auto">
      <option value="">Alle Sparten</option>
      <option value="schwimmen">Schwimmen</option>
      <option value="triathlon">Triathlon</option>
      <option value="fitness">Fitness</option>
     </select>
     <select id="pers-f-rolle" class="i-ctl" style="width:auto">
      <option value="">Alle Rollen</option>
      <option value="sportler">Sportler</option>
      <option value="trainer">Trainer</option>
     </select>
    </div>
    <div id="pers-liste"><span class="i-laedt i-muted">Lädt…</span></div>
    <div id="pers-tabelle" class="pt-host" style="display:none"></div>
   </div>
  </div>
 </div>
 <!-- Container Mannschaften/Gruppen -->
 <div id="i-p-adm-mannschaften" class="i-panel" style="display:none">
  <div class="i-sportfilter">
   <label class="i-lbl">Sportart</label>
   <select class="i-ctl i-sportart-sel" data-group="mannschaften" style="width:auto">
    <option value="s">Schwimmen</option>
    <option value="tri">Triathlon</option>
    <option value="fit">Fitness</option>
   </select>
  </div>
 </div>
 <!-- Container Sportler -->
 <div id="i-p-adm-sportler" class="i-panel" style="display:none">
  <div class="i-sportfilter">
   <label class="i-lbl">Sportart</label>
   <select class="i-ctl i-sportart-sel" data-group="sportler" style="width:auto">
    <option value="s">Schwimmen</option>
    <option value="tri">Triathlon</option>
    <option value="fit">Fitness</option>
   </select>
  </div>
  <div class="pt-werkzeug">
   <button class="i-btn i-btn-g pt-gr-ansicht" data-gruppe="sportler" aria-pressed="false" title="Alle Daten der Sportler dieser Sportart in einer Tabelle — direkt bearbeiten">Tabelle</button>
   <button class="i-btn i-btn-g pt-gr-fusion" data-gruppe="sportler" title="Doppelt angelegte Sportler zusammenführen — 30 Tage rückgängig machbar">Doppelte zusammenführen</button>
   <input type="text" class="i-ctl pt-gr-suche" id="pt-suche-sportler" placeholder="Suchen…" aria-label="Sportler in der Tabelle suchen" style="display:none">
  </div>
  <div class="pt-host" id="pt-host-sportler" style="display:none"></div>
 </div>
 <!-- Container Zeiten -->
 <div id="i-p-adm-zeiten" class="i-panel" style="display:none">
  <div class="i-sportfilter">
   <label class="i-lbl">Sportart</label>
   <select class="i-ctl i-sportart-sel" data-group="zeiten" style="width:auto">
    <option value="s">Schwimmen</option>
    <option value="tri">Triathlon</option>
    <option value="fit">Fitness</option>
   </select>
  </div>
 </div>

 <!-- ═══ STAMMDATEN (Sparten-übergreifend) ═══════════════════════ -->
 <div id="i-p-adm-stammdaten" class="i-panel" style="display:block">
  <div class="i-card">
   <div class="i-card-hd">Stammdaten (alle Sparten)
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <select id="sd-sparte" class="i-ctl" style="width:auto">
      <option value="">Alle Sparten</option>
      <option value="schwimmen">Schwimmen</option>
      <option value="triathlon">Triathlon</option>
      <option value="fitness">Fitness</option>
     </select>
     <select id="sd-typ" class="i-ctl" style="width:auto">
      <option value="">Alle Typen</option>
      <option value="trainer">Trainer</option>
      <option value="sportler">Sportler</option>
      <option value="mannschaft">Mannschaft/Gruppe</option>
     </select>
     <input type="text" id="sd-suche" class="i-ctl" placeholder="Suche…" style="width:180px">
    </div>
   </div>
   <div class="i-card-bd">
    <div class="i-notice" style="margin-bottom:14px;font-size:13px">
     <strong>Übersicht:</strong> Hier siehst du alle Trainer, Sportler und Mannschaften/Gruppen aus allen Sparten.
     Filter oben nutzen, um die Liste einzugrenzen. Klick auf „Bearbeiten" öffnet den jeweiligen Detail-Tab.
    </div>
    <div id="sd-liste"><span class="i-laedt i-muted">Wird geladen…</span></div>
   </div>
  </div>
 </div>

 <!-- ═══ LOG ════════════════════════════════════════════════════════ -->
 <?php if($T('adm_support')):?>
 <!-- ═══ SUPPORT-MODUS (9.35.0) ═══ -->
 <div id="i-p-adm-support" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Zugriff anfragen</div>
     <div class="i-card-bd">
      <div class="i-muted" style="font-size:12px;margin-bottom:10px">Du siehst den internen Bereich genau so, wie die Person ihn sieht – mit ihren Rechten. <strong>Ändern lässt sich dabei nichts.</strong> Die Person muss zustimmen; danach ist die Ansicht höchstens 30&nbsp;Minuten offen. Alles wird protokolliert.</div>
      <label class="i-lbl" for="sup-person">Person</label>
      <select id="sup-person" class="i-ctl" data-no-save><option value="">Person wählen…</option></select>
      <label class="i-lbl" for="sup-grund">Grund (sieht die Person)</label>
      <textarea id="sup-grund" class="i-ctl" rows="3" maxlength="300" data-no-save placeholder="z.&nbsp;B. Die Abrechnung lässt sich nicht öffnen – ich schaue mir das an."></textarea>
      <button type="button" id="sup-anfragen" class="i-btn i-btn-p" style="width:100%;margin-top:10px">Zugriff anfragen</button>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card">
     <div class="i-card-hd">Meine Anfragen <button type="button" id="sup-neu-laden" class="i-btn i-btn-g i-btn-sm">Aktualisieren</button></div>
     <div class="i-card-bd" id="sup-liste"><span class="i-muted">Wird geladen…</span></div>
    </div>
   </div>
  </div>
 </div>
 <?php endif;?>

 <div id="i-p-adm-log" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Aktionsprotokoll
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <input type="text" id="log-search" class="i-ctl" placeholder="Suche…" style="width:160px">
     <select id="log-bereich" class="i-ctl" style="width:auto">
      <option value="">Alle Bereiche</option>
      <option value="Schwimmen">Schwimmen</option>
      <option value="Triathlon">Triathlon</option>
      <option value="Fitness">Fitness</option>
      <option value="Anwesenheit">Anwesenheit</option>
      <option value="Dateien">Dateien</option>
      <option value="Rechte">Rechte</option>
     </select>
     <input type="date" id="log-von" class="i-ctl" style="width:auto">
     <input type="date" id="log-bis" class="i-ctl" style="width:auto">
     <button id="log-laden" class="i-btn i-btn-p">Aktualisieren</button>
    </div>
   </div>
   <div class="i-card-bd">
    <div class="i-notice" style="margin-bottom:14px;font-size:13px">
     <strong>Protokolliert:</strong> Schreibzugriffe (Anlegen, Ändern, Löschen), Datei-Uploads und Rechte-Vergaben.
     Lesezugriffe werden nicht geloggt.
    </div>
    <div id="log-liste"><span class="i-muted">Klicke auf „Aktualisieren" um Einträge zu laden.</span></div>
   </div>
  </div>
 </div>

 <!-- ═══ SAISONS ════════════════════════════════════════════════════ -->
 <div id="i-p-adm-saison" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Saisons
    <div>
     <button id="saison-neu" class="i-btn i-btn-p i-btn-sm">+ Neue Saison</button>
    </div>
   </div>
   <div class="i-card-bd">
    <div class="i-notice" style="margin-bottom:14px;font-size:13px">
     <strong>So funktionieren Saisons:</strong>
     Jede Saison hat eigene Trainingszeiten. Nur eine Saison ist gleichzeitig aktiv;
     neue Trainingszeiten werden automatisch der aktiven Saison zugeordnet.
     <strong>Alte Saisons und ihre Slots bleiben erhalten</strong> — Anwesenheit
     und Abrechnung greifen weiterhin auf die historischen Daten zu.
     Beim Wechsel werden nur die neuen Trainingszeiten verwendet.
    </div>
    <div id="saison-liste"><span class="i-laedt i-muted">Lade…</span></div>
   </div>
  </div>
 </div>

 <!-- ═══ CSV-IMPORT ══════════════════════════════════════════════ -->
 <div id="i-p-adm-personen-csv" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Personen importieren
    <a href="<?php echo esc_url( admin_url( 'admin-ajax.php' ) . '?action=lsv07i_pers_csv_template&nonce=' . wp_create_nonce( 'lsv07i_nonce' ) );?>" class="i-btn i-btn-g i-btn-sm">Beispieldatei herunterladen</a>
   </div>
   <div class="i-card-bd">

    <ol class="pcsv-steps">
     <li class="pcsv-dot on"   data-step="1"><span>1</span> Datei wählen</li>
     <li class="pcsv-dot"      data-step="2"><span>2</span> Spalten zuordnen</li>
     <li class="pcsv-dot"      data-step="3"><span>3</span> Prüfen &amp; importieren</li>
    </ol>

    <!-- ── Schritt 1: Datei ───────────────────────────────────── -->
    <div id="pcsv-s1">
     <p>Lade eine Datei mit den Personendaten hoch — <strong>CSV</strong> oder <strong>Excel</strong>.
        Die Spaltenüberschriften darfst du frei benennen: im nächsten Schritt ordnest du jede Spalte
        selbst dem passenden Feld zu.</p>
     <label class="i-lbl" for="pers-csv-file">Datei auswählen</label>
     <input type="file" id="pers-csv-file" accept=".csv,.txt,.tsv,.xlsx,.xlsm,.xls,.ods">
     <details style="margin-top:16px">
      <summary style="cursor:pointer;font-size:13px;color:#6b6e85">Stattdessen Inhalt einfügen</summary>
      <textarea id="pers-csv-text" class="i-ctl" rows="8" style="font-family:ui-monospace,monospace;font-size:12px;margin-top:8px" placeholder="Vorname;Nachname;Geburtsdatum;…"></textarea>
      <button id="pcsv-text-weiter" class="i-btn i-btn-p" style="margin-top:8px">Weiter</button>
     </details>
    </div>

    <!-- ── Schritt 2: Zuordnung ───────────────────────────────── -->
    <div id="pcsv-s2" style="display:none">
     <div id="pcsv-map"></div>
     <div id="pcsv-map-hinweis" style="display:none;margin-top:10px"></div>

     <div class="pcsv-opt">
      <div class="i-f">
       <label class="i-lbl" for="pcsv-abgleich">Bestehende Personen erkennen an</label>
       <select id="pcsv-abgleich" class="i-ctl">
        <option value="name_jahr">Vorname + Nachname + Geburtsjahr</option>
        <option value="name">Vorname + Nachname</option>
        <option value="dsv_id">DSV-ID</option>
        <option value="mitgliedsnummer">Mitgliedsnummer</option>
        <option value="email">E-Mail-Adresse</option>
       </select>
      </div>
      <div class="i-f">
       <label class="i-lbl" for="pcsv-zuordnung">Sparten &amp; Mannschaften</label>
       <select id="pcsv-zuordnung" class="i-ctl">
        <option value="ergaenzen">ergänzen (Bestehendes bleibt)</option>
        <option value="ersetzen">ersetzen (durch die Datei überschreiben)</option>
       </select>
      </div>
      <div class="i-f">
       <label class="i-lbl" for="pcsv-delim">Trennzeichen</label>
       <select id="pcsv-delim" class="i-ctl">
        <option value=";">Semikolon ;</option>
        <option value=",">Komma ,</option>
        <option value="&#9;">Tabulator</option>
        <option value="|">Senkrechter Strich |</option>
       </select>
      </div>
     </div>

     <label class="pcsv-check"><input type="checkbox" id="pcsv-leere" checked>
      Leere Zellen überspringen — vorhandene Werte werden dann nicht gelöscht</label>
     <label class="pcsv-check"><input type="checkbox" id="pcsv-nur-update">
      Nur bestehende Personen aktualisieren, keine neuen anlegen</label>

     <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
      <button id="pcsv-vorschau" class="i-btn i-btn-p">Vorschau anzeigen</button>
      <button id="pcsv-zurueck-1" class="i-btn i-btn-g">Zurück</button>
      <button id="pcsv-abbrechen" class="i-btn i-btn-g i-btn-sm">Abbrechen</button>
     </div>
    </div>

    <!-- ── Schritt 3: Vorschau ────────────────────────────────── -->
    <div id="pcsv-s3" style="display:none">
     <div id="pcsv-vorschau-box"></div>
     <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
      <button id="pcsv-commit" class="i-btn i-btn-p">Importieren</button>
      <button id="pcsv-zurueck-2" class="i-btn i-btn-g">Zurück zur Zuordnung</button>
     </div>
    </div>

   </div>
  </div>
 </div>

 <div id="i-p-adm-tr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Trainer<button id="adm-tr-neu" class="i-btn i-btn-p">Neuer Trainer</button></div>
   <div class="i-card-bd" id="adm-tr-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-mn" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Mannschaften<button id="adm-mn-neu" class="i-btn i-btn-p">Neue Mannschaft</button></div>
   <div class="i-card-bd" id="adm-mn-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-sw" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Schwimmer
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <input type="text" id="adm-sw-suche" class="i-ctl" placeholder="Suchen (Name, DSV-ID, Email…)" style="width:240px">
     <select id="adm-sw-filt" class="i-ctl" style="width:auto"><option value="">Alle Mannschaften</option></select>
     <span id="adm-sw-count" class="i-muted" style="font-size:12px"></span>
     <button id="adm-sw-export" class="i-btn i-btn-g" title="Sichtbare Schwimmer mit Kontaktdaten und Kontaktpersonen als Excel-Datei herunterladen">Excel-Export</button>
     <button id="adm-sw-neu" class="i-btn i-btn-p">Neuer Schwimmer</button>
    </div>
   </div>
   <div class="i-card-bd" id="adm-sw-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-sl" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Trainingszeiten
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <select id="adm-sl-saison-filter" class="i-ctl" style="width:auto">
      <option value="aktiv">Aktive Saison</option>
      <option value="alle">Alle Saisons</option>
     </select>
     <button id="adm-sl-neu" class="i-btn i-btn-p">Neue Trainingszeit</button>
    </div>
   </div>
   <div class="i-card-bd" id="adm-sl-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <!-- Triathlon Admin-Panels -->
 <div id="i-p-adm-tri-gr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Triathlon-Gruppen<button id="tri-gruppe-neu" class="i-btn i-btn-p">+ Gruppe</button></div>
   <div class="i-card-bd" id="tri-gruppen-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-tri-sp" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Triathlon-Sportler
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <select id="tri-adm-gruppe-filter" class="i-ctl" style="width:auto"><option value="">Alle Gruppen</option></select>
     <button id="tri-adm-sportler-laden" class="i-btn i-btn-g">Laden</button>
     <button id="tri-sportler-neu" class="i-btn i-btn-p">+ Sportler</button>
    </div>
   </div>
   <div class="i-card-bd" id="tri-adm-sportler-liste"><span class="i-muted">Laden klicken.</span></div>
  </div>
 </div>
 <div id="i-p-adm-tri-tr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Triathlon-Trainer<button id="tri-trainer-neu" class="i-btn i-btn-p">+ Trainer</button></div>
   <div class="i-card-bd" id="tri-trainer-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

 <div id="i-p-adm-tri-sl" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Triathlon-Trainingszeiten<button id="tri-slot-neu" class="i-btn i-btn-p">+ Trainingszeit</button></div>
   <div class="i-card-bd" id="tri-sl-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

 <!-- ═══ FITNESS-ADMIN-PANELS (nach Triathlon-Vorbild) ═══════════ -->
 <div id="i-p-adm-fit-gr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Fitness-Gruppen<button id="fit-gruppe-neu" class="i-btn i-btn-p">+ Gruppe</button></div>
   <div class="i-card-bd" id="fit-gruppen-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-fit-sp" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Fitness-Sportler
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <select id="fit-adm-gruppe-filter" class="i-ctl" style="width:auto"><option value="">Alle Gruppen</option></select>
     <button id="fit-adm-sportler-laden" class="i-btn i-btn-g">Laden</button>
     <button id="fit-sportler-neu" class="i-btn i-btn-p">+ Sportler</button>
    </div>
   </div>
   <div class="i-card-bd" id="fit-adm-sportler-liste"><span class="i-muted">Laden klicken.</span></div>
  </div>
 </div>
 <div id="i-p-adm-fit-tr" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Fitness-Trainer<button id="fit-trainer-neu" class="i-btn i-btn-p">+ Trainer</button></div>
   <div class="i-card-bd" id="fit-trainer-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <div id="i-p-adm-fit-sl" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Fitness-Trainingszeiten<button id="fit-slot-neu" class="i-btn i-btn-p">+ Trainingszeit</button></div>
   <div class="i-card-bd" id="fit-sl-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

 <?php /* ══ DATEN EINLESEN (ab 9.0.0) ═══════════════════════════════════
    Ein Assistent für alle Datenarten. Vorher hatte jede Art ihren
    eigenen Import oder gar keinen: Trainer hier, Schwimmer dort,
    Personendaten in einem dritten Assistenten — und für Mannschaften,
    Trainingszeiten, Gruppen, Kontaktpersonen oder Atteste überhaupt
    keinen.

    Vier Schritte: Art wählen, Datei lesen, Spalten zuordnen, VORSCHAU
    ansehen, einlesen. Die Vorschau ist kein Beiwerk — eine Datei mit
    tausend Zeilen ändert tausend Datensätze, und was sie ändert, soll
    vorher auf dem Bildschirm stehen. */ ?>
 <div id="i-p-adm-import" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Daten einlesen</div>
   <div class="i-card-bd">

    <div class="imp-schritte">
     <span class="imp-dot on" data-s="1">1 · Datenart</span>
     <span class="imp-dot" data-s="2">2 · Spalten</span>
     <span class="imp-dot" data-s="3">3 · Vorschau</span>
     <span class="imp-dot" data-s="4">4 · Ergebnis</span>
    </div>

    <!-- Schritt 1: Art und Datei -->
    <div id="imp-s1">
     <label class="i-lbl" for="imp-art">Welche Daten?</label>
     <select id="imp-art" class="i-ctl"><option value="">— bitte wählen —</option></select>
     <div id="imp-art-info" style="display:none;margin-top:12px"></div>
     <div id="imp-quelle" style="display:none;margin-top:16px">
      <label class="i-lbl" for="imp-datei">Datei (CSV oder Excel)</label>
      <input type="file" id="imp-datei" class="i-ctl" accept=".csv,.txt,.xlsx,.xls">
      <div class="i-lbl-hint" style="margin:10px 0 4px">… oder eine Tabelle aus Excel einfügen (Strg+V):</div>
      <textarea id="imp-paste" class="i-ctl" rows="5" placeholder="Erste Zeile: die Spaltennamen." style="font-family:ui-monospace,monospace;font-size:12px;white-space:pre"></textarea>
      <div style="margin-top:12px">
       <button id="imp-lesen" class="i-btn i-btn-p">Weiter zur Spaltenzuordnung</button>
      </div>
     </div>
    </div>

    <!-- Schritt 2: Spalten zuordnen -->
    <div id="imp-s2" style="display:none">
     <div id="imp-s2-info" class="i-muted" style="font-size:12.5px;margin-bottom:10px"></div>
     <div id="imp-map"></div>
     <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
      <button id="imp-zurueck1" class="i-btn i-btn-g">Zurück</button>
      <button id="imp-vorschau" class="i-btn i-btn-p">Vorschau anzeigen</button>
     </div>
    </div>

    <!-- Schritt 3: Vorschau -->
    <div id="imp-s3" style="display:none">
     <div id="imp-vorschau-box"></div>
     <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
      <button id="imp-zurueck2" class="i-btn i-btn-g">Zurück</button>
      <button id="imp-schreiben" class="i-btn i-btn-p">Jetzt einlesen</button>
     </div>
    </div>

    <!-- Schritt 4: Ergebnis -->
    <div id="imp-s4" style="display:none">
     <div id="imp-ergebnis-box"></div>
     <div style="margin-top:14px">
      <button id="imp-neu" class="i-btn i-btn-p">Weitere Daten einlesen</button>
     </div>
    </div>

   </div>
  </div>
 </div>

 <?php /* Import → Bestzeiten.
    Die Struktur sagt, dass unter Import alle Daten einzulesen sind.
    Der Bestzeiten-Import steht dort, wo die Bestzeiten stehen — und
    bleibt dort: Ihn hierher zu KOPIEREN hiesse, zwei Stellen für eine
    Sache zu haben (und zwei Felder mit derselben Kennung, womit die
    Oberfläche nicht mehr weiss, welches gemeint ist). Ihn hierher zu
    VERSCHIEBEN hiesse, ihn dem Schwimmwart wegzunehmen: Der
    Admin-Bereich steht ihm nicht offen, der Bestzeiten-Reiter schon.
    Also steht hier der Weg dorthin. */ ?>
 <div id="i-p-adm-import-bz" class="i-panel" style="display:none">
  <div class="i-card" style="max-width:640px">
   <div class="i-card-hd">Bestzeiten einlesen</div>
   <div class="i-card-bd">
    <p style="margin:0 0 14px">Bestzeiten werden dort eingelesen, wo sie
     auch stehen: unter <strong>Schwimmen → Mannschaftsbuch →
     Bestzeiten</strong>. Eine Tabelle aus Excel einfügen, Vorschau
     prüfen, übernehmen.</p>
    <p style="margin:0">
     <button type="button" id="adm-import-bz-los" class="i-btn i-btn-p">Zu den Bestzeiten</button>
    </p>
   </div>
  </div>
 </div>

 <!-- Atteste: Ablauf-Übersicht + manueller Mail-Versand -->
 <div id="i-p-adm-atteste" class="i-panel" style="display:none">
  <div class="i-card" style="max-width:640px">
   <div class="i-card-hd">Erinnerungs-Vorlage</div>
   <div class="i-card-bd">
    <div class="i-lbl-hint" style="margin-bottom:12px">Platzhalter: <code>{name}</code> (voller Name), <code>{vorname}</code>, <code>{nachname}</code>, <code>{datum}</code> (Ablaufdatum). Die Mail wird erst beim Klick auf „Mail senden" verschickt — es gibt keinen automatischen Versand.</div>
    <label class="i-lbl" for="att-betreff">Betreff</label>
    <input type="text" id="att-betreff" class="i-ctl" placeholder="Betreff der Erinnerungs-Mail">
    <label class="i-lbl" for="att-text">Nachrichtentext</label>
    <textarea id="att-text" class="i-ctl" rows="7" placeholder="Text der Erinnerungs-Mail"></textarea>
    <div style="margin-top:14px">
     <button class="i-btn i-btn-p" id="att-tpl-save">Vorlage speichern</button>
    </div>
   </div>
  </div>
  <div class="i-card">
   <div class="i-card-hd">Ablaufende &amp; abgelaufene Atteste <span class="i-lbl-hint" style="font-weight:400">(nächste 30 Tage)</span></div>
   <div class="i-card-bd">
    <div id="att-liste"><div class="i-laedt i-lbl-hint">Wird geladen…</div></div>
   </div>
  </div>
 </div>

 <div id="i-p-adm-cfg" class="i-panel" style="display:none">
  <div class="i-card" style="max-width:540px">
   <div class="i-card-hd">Systemeinstellungen</div>
   <div class="i-card-bd">
    <label class="i-lbl">Kilometerpauschale (EUR/km)</label><input type="number" id="cfg-km" class="i-ctl" step="0.01">
    <label class="i-lbl">Mindestkilometer</label><input type="number" id="cfg-km-min" class="i-ctl">
    <label class="i-lbl">Wettkampfpauschale (EUR/Abschnitt)</label><input type="number" id="cfg-wk" class="i-ctl" step="0.01">
    <label class="i-lbl">E-Mail Schwimmwart</label><input type="email" id="cfg-mail" class="i-ctl">
    <label class="i-lbl">Anwesenheits-Mahnung nach (Stunden)</label><input type="number" id="cfg-mahn" class="i-ctl" min="1">

    <?php /* ══ WO WIRD ABGERECHNET? ══
       Die Auswahl kommt aus LSV07I_Abrechnungsweg::MODI, nicht von
       Hand: Eine zweite Liste hier wäre die Stelle, an der ein neuer
       Weg vergessen wird. */ ?>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid #e2ecf5">
     <span style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;display:block;margin-bottom:10px">Abrechnung</span>
     <label class="i-lbl" for="cfg-abr-modus">Wo wird abgerechnet?</label>
     <select id="cfg-abr-modus" class="i-ctl">
      <?php
      $_modi = class_exists('LSV07I_Abrechnungsweg')
                 ? LSV07I_Abrechnungsweg::MODI
                 : [ 'intern' => 'Im internen Bereich', 'link' => 'Über einen Link' ];
      foreach ( $_modi as $_k => $_label ):?>
       <option value="<?php echo esc_attr($_k);?>"><?php echo esc_html($_label);?></option>
      <?php endforeach;?>
     </select>
     <div class="i-muted" style="font-size:11px;margin-top:6px">
      „Im internen Bereich" bringt die Bereiche <strong>Trainer</strong>
      (eigene Abrechnung, Sonderabrechnung, Stammdaten) und
      <strong>Verwaltung</strong> (eingereichte Abrechnungen, Kassenwart)
      in die Navigation zurück. „Über einen Link" zeigt statt der beiden
      Bereiche eine Schaltfläche <strong>Abrechnung</strong>, die ins
      eigene Abrechnungs-Plugin führt. Die Umstellung gilt für alle und
      greift sofort — ohne Neuladen. Wer welche Abrechnung sehen darf,
      entscheiden weiter die Rechte; diese Einstellung gibt niemandem
      Zugriff und nimmt niemandem einen.
     </div>
    </div>

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid #e2ecf5">
     <span style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;display:block;margin-bottom:10px">Attest-Verwaltung</span>
     <label class="i-lbl">Vorwarnung Attest-Ablauf (Tage)</label>
     <input type="number" id="cfg-attest-tage" class="i-ctl" min="1" max="365" placeholder="21">
    </div>

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid #e2ecf5">
     <span style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;display:block;margin-bottom:10px">E-Mail-Benachrichtigungen</span>
     <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid #f0f4f8;cursor:pointer">
      <input type="checkbox" id="cfg-mail_deaktiviert" style="width:17px;height:17px;accent-color:#dc2626;flex-shrink:0;margin-top:2px">
      <span>
       <span style="display:block;font-size:13px;font-weight:500;color:#1c1d2e">Alle Mails komplett deaktivieren</span>
       <span style="display:block;font-size:11px;color:#6b6e85;margin-top:1px">Überschreibt alle einzelnen Benachrichtigungen. Die einzelnen Benachrichtigungen (welche Mail an wen) werden unter Admin → Mails verwaltet, inklusive Testmail-Versand.</span>
      </span>
     </label>
    </div>

    <button id="cfg-save" class="i-btn i-btn-p" style="margin-top:16px">Einstellungen speichern</button>
   </div>
  </div>
  <!-- Datensicherheit: Verschlüsselung der abgelegten Dateien -->
  <div class="i-card" style="max-width:540px;margin-top:16px">
   <div class="i-card-hd">Datensicherheit</div>
   <div class="i-card-bd" id="tresor-karte"><div class="i-laedt i-lbl-hint">Wird geladen…</div></div>
  </div>
 </div>

 <!-- Benachrichtigungen (Mail-Toggles) -->
 <div id="i-p-adm-mail" class="i-panel" style="display:none">
  <div class="i-card" style="max-width:560px">
   <div class="i-card-hd">E-Mail-Benachrichtigungen</div>
   <div class="i-card-bd">
    <div class="i-notice" style="background:rgba(91,148,255,0.15);border-left:3px solid #5b94ff;padding:10px 14px;margin-bottom:14px;border-radius:4px;font-size:13px">
     Mails werden über den in WordPress konfigurierten SMTP-Server versendet (z.B. WP Mail SMTP Plugin).
     Der globale Schalter unter Einstellungen deaktiviert alle Mails auf einmal.
    </div>

    <div style="margin-bottom:16px;padding:12px;background:rgba(91,148,255,0.06);border-radius:8px">
     <label class="i-lbl" style="margin-top:0">Test-E-Mail-Adresse</label>
     <input type="email" id="mailtg-test-email" class="i-ctl" placeholder="test@beispiel.de">
     <div class="i-muted" style="font-size:11px;margin-top:6px">An diese Adresse geht die Mail, wenn unten bei einer Benachrichtigung auf „Testmail" geklickt wird — unabhängig davon, ob der Haken gesetzt ist. So lässt sich jede Mail vorab genau so ansehen, wie sie später wirklich verschickt wird.</div>
    </div>

    <?php
    $mail_gruppen = [
      'Attest-Ablauf' => [
        [ 'mail_attest_trainer', 'Trainer aller Mannschaft-Mitglieder benachrichtigen (3 Wochen vor Ablauf)' ],
        [ 'mail_attest_kontakt', 'Kontaktperson des Schwimmers benachrichtigen (3 Wochen vor Ablauf)' ],
      ],
      'Trainingsanwesenheit' => [
        [ 'mail_anwesenheit_trainer', 'Trainer benachrichtigen wenn Anwesenheit nicht erfasst wurde (außer Training abgesagt)' ],
      ],
      'Springer' => [
        [ 'mail_springer_eintrag', 'Trainer benachrichtigen wenn sich ein Springer einträgt' ],
        [ 'mail_springer_austrag', 'Trainer benachrichtigen wenn sich ein Springer austrägt' ],
      ],
      'Bestzeiten' => [
        [ 'mail_bestzeiten_trainer', 'Trainer benachrichtigen wenn neue Bestzeiten für ihre Mannschaft hochgeladen wurden' ],
      ],
      'Abrechnung' => [
        [ 'mail_abr_schwimmwart', 'Schwimmwart benachrichtigen wenn eine Abrechnung eingereicht wurde' ],
        [ 'mail_abr_kassenwart',  'Kassenwart benachrichtigen wenn eine Abrechnung genehmigt wurde' ],
        [ 'mail_abr_trainer',     'Trainer benachrichtigen wenn Abrechnung genehmigt, zurückgegeben oder überwiesen wurde' ],
      ],
      'Wettkämpfe' => [
        [ 'mail_wk_approve_anfrage', 'Freigabe-Berechtigte benachrichtigen wenn ein neuer Wettkampf angelegt wurde' ],
        [ 'mail_wk_erinnerung_meldeergebnis', 'Erinnerungsadressen benachrichtigen: Meldeergebnis hochladen (3 Tage vor Beginn)' ],
        [ 'mail_wk_erinnerung_protokoll',     'Erinnerungsadressen benachrichtigen: Protokoll hochladen (1 Tag nach Ende)' ],
      ],
    ];
    foreach ( $mail_gruppen as $gruppe => $zeilen ): ?>
    <div style="margin-bottom:16px;padding-top:12px;border-top:1px solid #e2ecf5">
     <div style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px"><?php echo esc_html( $gruppe );?></div>
     <?php foreach ( $zeilen as [ $key, $label ] ): ?>
     <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:10px">
      <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;flex:1;min-width:0;font-size:13px;line-height:1.4">
       <input type="checkbox" class="mail-toggle" data-key="<?php echo $key?>" style="width:17px;height:17px;accent-color:#5b94ff;flex-shrink:0;margin-top:2px">
       <?php echo esc_html($label)?>
      </label>
      <button type="button" class="i-btn i-btn-g i-btn-sm mailtg-test" data-key="<?php echo $key?>" style="flex-shrink:0">Testmail</button>
     </div>
     <?php endforeach;?>
    </div>
    <?php endforeach; ?>
    <button id="mail-toggle-save" class="i-btn i-btn-p">Benachrichtigungen speichern</button>

    <div style="margin-top:16px;padding-top:12px;border-top:1px solid #e2ecf5">
     <div style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:4px">Wettkämpfe: zusätzliche Empfänger</div>
     <div class="i-muted" style="font-size:12px;margin-bottom:12px">Feste Adressen, die die jeweilige Wettkampf-Mail zusätzlich erhalten — unabhängig vom Rechte-System (Freigabe-Anfrage) bzw. den je Wettkampf hinterlegten Erinnerungsadressen.</div>
     <div id="wk-mail-empf-liste" style="margin-bottom:12px"></div>
     <div style="display:flex;flex-direction:column;gap:8px;padding:12px;background:rgba(91,148,255,0.06);border-radius:8px">
      <input type="email" id="wk-mail-empf-email" class="i-ctl" placeholder="E-Mail-Adresse">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="wk-mail-empf-freigabe" style="width:16px;height:16px;accent-color:#5b94ff"> Freigabe-Anfrage (bei Neuanlage eines Wettkampfs)</label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="wk-mail-empf-meld" style="width:16px;height:16px;accent-color:#5b94ff"> Meldeergebnis-Erinnerung (3 Tage vor Beginn)</label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="wk-mail-empf-prot" style="width:16px;height:16px;accent-color:#5b94ff"> Protokoll-Erinnerung (1 Tag nach Ende)</label>
      <button type="button" id="wk-mail-empf-add" class="i-btn i-btn-g">Hinzufügen / aktualisieren</button>
     </div>
    </div>

    <div style="margin-top:16px;padding-top:12px;border-top:1px solid #e2ecf5" id="mexp-karte">
     <div style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px;margin-bottom:4px">Meldungs-Export (DSV7, DSV8z, Lenex, DSV-Formulare)</div>
     <div class="i-muted" style="font-size:12px;margin-bottom:12px">Diese Angaben stehen in jeder Meldedatei und auf den DSV-Formularen 101/102. Pflicht für DSV-Dateien: Vereinsname, Vereins-ID, Landesverband, Ansprechperson mit E-Mail.</div>
     <div class="mexp-raster">
      <label class="mexp-feld"><span>Vereinsname</span><input type="text" id="mexp-verein" class="i-ctl" placeholder="z. B. LSV 07 e. V."></label>
      <label class="mexp-feld"><span>Vereins-ID (Vereinskennzahl DSV)</span><input type="text" id="mexp-kennzahl" class="i-ctl" placeholder="4 Ziffern"><small class="i-muted">Steht im DSV-Vereinsportal; 0 nur für Vereine außerhalb des DSV.</small></label>
      <label class="mexp-feld"><span>Landesschwimmverband (Kennzahl)</span><input type="text" id="mexp-lsv" class="i-ctl" placeholder="1–18"><small class="i-muted">Kennzahl des Landesverbands im DSV-Standard (0 Ausland, 99 Auswahl).</small></label>
      <label class="mexp-feld"><span>LSV-Kennziffer (für Form 101/102)</span><input type="text" id="mexp-lsv_kennziffer" class="i-ctl" placeholder="wie vom Landesverband vergeben"></label>
      <label class="mexp-feld"><span>Nation</span><input type="text" id="mexp-nation" class="i-ctl" placeholder="GER"></label>
     </div>
     <div style="font-size:12px;font-weight:700;margin:10px 0 6px">Ansprechperson für Meldungen</div>
     <div class="mexp-raster">
      <label class="mexp-feld"><span>Name, Vorname</span><input type="text" id="mexp-ap_name" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>E-Mail</span><input type="email" id="mexp-ap_email" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>Telefon</span><input type="text" id="mexp-ap_telefon" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>Mobil</span><input type="text" id="mexp-ap_mobil" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>Straße</span><input type="text" id="mexp-ap_strasse" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>PLZ</span><input type="text" id="mexp-ap_plz" class="i-ctl" placeholder=""></label>
      <label class="mexp-feld"><span>Ort</span><input type="text" id="mexp-ap_ort" class="i-ctl" placeholder=""></label>
     </div>
     <div style="font-size:12px;font-weight:700;margin:10px 0 6px">Meldungs-Empfänger („Freigeben &amp; Mail an …“)</div>
     <div class="i-muted" style="font-size:12px;margin-bottom:6px">Die Mannschaften geben ihre Meldung frei; der Empfänger bekommt eine Benachrichtigung und eine Mail mit Link (keine Dateien). Er sieht unter Schwimmen → Wettkämpfe → <strong>Freigaben</strong> alle freigegebenen Meldungen und erstellt dort die Dateien für alle Mannschaften. <strong>Nur er und der Admin</strong> können „alle Mannschaften“ und DSV Form 101 erstellen. Name und Adresse kommen aus seinem Konto.</div>
     <div class="mexp-raster">
      <label class="mexp-feld" style="grid-column:1/-1"><span>Empfänger-Konto</span><select id="mexp-empfaenger_user" class="i-ctl"><option value="0">— kein Empfänger —</option></select></label>
     </div>
     <div style="font-size:12px;font-weight:700;margin:10px 0 6px">Download-Knöpfe des Meldungs-Empfängers</div>
     <div id="mexp-formate" class="mexp-knoepfe"></div>
     <button type="button" id="mexp-speichern" class="i-btn i-btn-p" style="margin-top:10px">Meldungs-Export speichern</button>
    </div>
   </div>
  </div>
 </div>

 <!-- ═══ BENACHRICHTIGUNGEN (Admin erstellt, jeder Nutzer sieht sie) ═ -->
 <div id="i-p-adm-ben" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Benachrichtigungen
    <span style="display:inline-flex;gap:6px;flex-wrap:wrap">
     <button id="ben-geschlecht" class="i-btn i-btn-g" title="Benachrichtigung an die Trainer aller Mannschaften, deren Schwimmer noch kein Geschlecht haben">Geschlecht abfragen</button>
     <button id="ben-neu" class="i-btn i-btn-p">+ Neue Benachrichtigung</button>
    </span>
   </div>
   <div class="i-card-bd">
    <div class="i-notice" style="background:rgba(91,148,255,0.15);border-left:3px solid #5b94ff;padding:10px 14px;margin-bottom:14px;border-radius:4px;font-size:13px">
     Erscheint über die Glocke oben rechts auf der Startseite — für alle Nutzer, oder (z. B. „Geschlecht abfragen“) nur für die genannten Empfänger. Unten siehst du je Benachrichtigung, wer sie bereits gelesen hat.
    </div>
    <div id="ben-adm-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
   </div>
  </div>
 </div>

 <!-- ═══ RECHTE-VERWALTUNG (granular, neues System) ════════════════ -->
 <div id="i-p-adm-rechte" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Rechte-Verwaltung
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
     <input type="text" id="rechte-suche" class="i-ctl" placeholder="Name oder E-Mail suchen…" style="width:240px">
    </div>
   </div>
   <div class="i-card-bd">
    <div class="i-notice" style="margin-bottom:14px">
     <strong>Hinweis:</strong> Hier können einzelnen Benutzern feingranulare Rechte für jeden Bereich des Plugins zugewiesen werden.
     Klicke auf einen Benutzer, um seine Rechte zu bearbeiten oder ein Rollen-Template anzuwenden.
     Solange ein Benutzer noch keine expliziten Rechte hat (Spalte „Rechte" ist 0), gelten weiterhin die alten WordPress-Rollen.
    </div>
    <div id="rechte-liste"><span class="i-laedt i-muted">Wird geladen…</span></div>
   </div>
  </div>

  <div class="i-card" style="margin-top:14px">
   <div class="i-card-hd">Eigene Templates
    <div>
     <button id="rechte-tpl-neu" class="i-btn i-btn-p i-btn-sm">+ Neues Template</button>
    </div>
   </div>
   <div class="i-card-bd">
    <div class="i-notice i-notice-a" style="margin-bottom:10px;font-size:12.5px">
     System-Templates (Schwimmwart, Trainer-Schwimmen etc.) sind fest hinterlegt und können nicht bearbeitet oder gelöscht werden.
     Du kannst aber eigene Templates anlegen, um häufige Rechte-Sets schnell zuzuweisen.
    </div>
    <div id="rechte-tpl-liste"><span class="i-laedt i-muted">Wird geladen…</span></div>
   </div>
  </div>
 </div>

</div>
<?php endif;?>

<!-- Rechte: Bearbeiten-Modal -->
<div id="m-rechte" class="i-ov"><div class="i-modal" style="max-width:780px">
 <div class="i-mhd"><span id="m-rechte-ttl">Rechte bearbeiten</span><button class="i-mx" data-close="m-rechte">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="rechte-uid">
  <div id="rechte-userinfo" style="margin-bottom:14px;font-size:13px;color:var(--c-text-3)"></div>

  <label class="i-lbl">Vorlage anwenden</label>
  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:14px">
   <select id="rechte-tpl" class="i-ctl" style="width:auto;flex:1;min-width:200px"></select>
   <button id="rechte-tpl-apply" class="i-btn">Vorlage übernehmen</button>
  </div>

  <div class="i-notice i-notice-a" style="font-size:12px">
   <strong>Achtung:</strong> Beim Anwenden einer Vorlage werden alle bisherigen Rechte überschrieben.
   Danach lässt sich jedes Modul einzeln nachstellen.
  </div>

  <?php /* Zwei Ansichten auf dieselben Rechte (ab 9.0.0): oben die
     Module mit nichts / lesen / bearbeiten, daneben weiter die
     vollständige Liste aller Einzelrechte. Die Umschalter sind
     ABSICHTLICH keine `.i-tab`: Diese Klasse schaltet Panels eines
     Bereichs, und ein Umschalter ohne `data-panel` würde den Panels
     des Admin-Bereichs das Licht ausmachen. */ ?>
  <div class="i-tabs" id="rechte-ansichten" style="margin:18px 0 10px">
   <button type="button" class="i-tab-aehnlich rechte-ans on" data-ansicht="module">Module</button>
   <button type="button" class="i-tab-aehnlich rechte-ans" data-ansicht="einzeln">Alle Einzelrechte</button>
  </div>

  <div id="rechte-module" style="max-height:380px;overflow-y:auto;border:1px solid var(--c-line);border-radius:var(--r-sm);padding:8px;background:var(--c-dark-soft)">
   <div class="i-laedt i-muted" style="padding:12px;text-align:center">Lade…</div>
  </div>
  <div id="rechte-matrix" style="display:none;max-height:380px;overflow-y:auto;border:1px solid var(--c-line);border-radius:var(--r-sm);padding:8px;background:var(--c-dark-soft)">
   <div class="i-laedt i-muted" style="padding:12px;text-align:center">Lade…</div>
  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn" data-close="m-rechte">Abbrechen</button>
  <button id="rechte-als-vorlage" class="i-btn">Als Vorlage speichern</button>
  <button id="rechte-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Template: Anlegen / Bearbeiten -->
<div id="m-rechte-tpl" class="i-ov"><div class="i-modal" style="max-width:780px">
 <div class="i-mhd"><span id="m-rechte-tpl-ttl">Template</span><button class="i-mx" data-close="m-rechte-tpl">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="rechte-tpl-id">
  <label class="i-lbl">Name *</label>
  <input type="text" id="rechte-tpl-name" class="i-ctl" maxlength="120" placeholder="z.B. Trainer Anfänger">
  <label class="i-lbl">Beschreibung (optional)</label>
  <input type="text" id="rechte-tpl-desc" class="i-ctl" maxlength="500" placeholder="z.B. Trainer mit eingeschränkten Rechten">

  <div class="i-tabs" id="rechte-tpl-ansichten" style="margin:18px 0 10px">
   <button type="button" class="i-tab-aehnlich rechte-tpl-ans on" data-ansicht="module">Module</button>
   <button type="button" class="i-tab-aehnlich rechte-tpl-ans" data-ansicht="einzeln">Alle Einzelrechte</button>
  </div>
  <div id="rechte-tpl-module" style="max-height:380px;overflow-y:auto;border:1px solid var(--c-line);border-radius:var(--r-sm);padding:8px;background:var(--c-dark-soft)">
   <div class="i-laedt i-muted" style="padding:12px;text-align:center">Lade…</div>
  </div>
  <div id="rechte-tpl-matrix" style="display:none;max-height:380px;overflow-y:auto;border:1px solid var(--c-line);border-radius:var(--r-sm);padding:8px;background:var(--c-dark-soft)">
   <div class="i-laedt i-muted" style="padding:12px;text-align:center">Lade…</div>
  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn" data-close="m-rechte-tpl">Abbrechen</button>
  <button id="rechte-tpl-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Mannschaftsbuch: welche Anwesenheits-Knöpfe will ich? -->
<div id="m-mb-zust" class="i-ov"><div class="i-modal" style="max-width:460px">
 <div class="i-mhd"><span>Anwesenheits-Knöpfe</span><button class="i-mx" data-close="m-mb-zust">&#10005;</button></div>
 <div class="i-mbd">
  <div class="i-notice" style="font-size:12.5px;margin-bottom:12px">
   Welche Knöpfe sollen bei jeder Person stehen? Die Einstellung gilt nur
   für dich. <strong>Anwesend</strong> ist immer dabei — daran hängen die
   Abrechnung und die Statistik.
  </div>
  <div id="mb-zust-liste"></div>
  <div class="i-lbl-hint" style="margin-top:12px">
   Ein Zustand, den du ausblendest, bleibt gültig: Wo er schon gesetzt ist,
   steht sein Knopf weiter — sonst wäre die Angabe unsichtbar und ein Klick
   würde sie überschreiben, ohne dass du es siehst.
  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn" data-close="m-mb-zust">Abbrechen</button>
  <button id="mb-zust-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Saison: Anlegen/Bearbeiten -->
<div id="m-saison" class="i-ov"><div class="i-modal" style="max-width:480px">
 <div class="i-mhd"><span id="m-saison-ttl">Saison</span><button class="i-mx" data-close="m-saison">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="saison-id">
  <label class="i-lbl">Name *</label>
  <input type="text" id="saison-name" class="i-ctl" maxlength="120" placeholder="z.B. „Sommer 2026"">
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px">
   <div>
    <label class="i-lbl">Start *</label>
    <input type="date" id="saison-start" class="i-ctl">
   </div>
   <div>
    <label class="i-lbl">Ende (optional)</label>
    <input type="date" id="saison-ende" class="i-ctl">
   </div>
  </div>
  <div class="i-lbl-hint" style="margin-top:8px">
   Das Ende-Datum ist optional. Es dient nur der Übersicht — die tatsächlich genutzten
   Trainingszeiten werden über das Aktivieren-Flag gesteuert.
  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn" data-close="m-saison">Abbrechen</button>
  <button id="saison-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Personen: Bearbeiten-Modal -->
<?php /* ══ TRIATHLON ══ */ if($cTRI):?>
<div id="i-sec-tri" class="i-sec" <?php echo lsv07i_isec('tri',$first);?>>
 <div class="i-sec-hd" style="display:none"><h2>Triathlon</h2></div>
 <div class="i-tabs i-navgrid i-grpnav">
  <?php /* Eine Gruppe „Mannschaftsbuch" wie in Schwimmen. */ ?>
  <?php if($T('tri_mann')||$T('tri_anw')||$T('tri_trainer')):
          lsv07i_grpicon('mb','Mannschaftsbuch','buch'); endif;?>
 </div>
 <div class="i-tabs i-subtabs">
  <?php if($T('tri_anw')):     lsv07i_subtab('mb','i-p-tri-anw',        'Anwesenheit');endif;?>
  <?php if($T('tri_mann')):    lsv07i_subtab('mb','i-p-tri-mann',       'Gruppen');    endif;?>
  <?php if($T('tri_trainer')): lsv07i_subtab('mb','i-p-tri-trainer-ub', 'Trainer');    endif;?>
 </div>

 <!-- Mannschaftsübersicht -->
 <div id="i-p-tri-mann" class="i-panel" style="display:block">
  <div class="i-card">
   <div class="i-card-hd">Gruppen &amp; Sportler
    <select id="tri-mann-filter" class="i-ctl" style="width:auto"><option value="">Alle Gruppen</option></select>
   </div>
   <div class="i-card-bd" id="tri-mann-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

 <!-- Anwesenheit erfassen -->
 <div id="i-p-tri-anw" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Anwesenheit erfassen</div>
     <div class="i-card-bd">
      <label class="i-lbl">Trainingszeit</label>
      <select id="tri-anw-slot" class="i-ctl"><option value="">Trainingszeit wählen…</option></select>
      <label class="i-lbl">Datum</label>
      <input type="date" id="tri-anw-datum" class="i-ctl" value="<?php echo date('Y-m-d');?>">
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
       <button id="tri-anw-laden" class="i-btn i-btn-p">Laden</button>
       <button id="tri-anw-ausfall" class="i-btn i-btn-g">Ausgefallen</button>
      </div>
     </div>
    </div>
    <div class="i-card" style="margin-top:12px">
     <div class="i-card-hd">Vergangene Sessions</div>
     <div class="i-card-bd">
      <label class="i-lbl">Gruppe</label>
      <select id="tri-sess-gruppe" class="i-ctl"><option value="">Alle Gruppen</option></select>
      <label class="i-lbl">Monat</label>
      <input type="month" id="tri-sess-monat" class="i-ctl" value="<?php echo date('Y-m');?>"<?php
        if ( ! LSV07I_Access::is_admin() && class_exists('LSV07I_Saison') ) {
          $aktive_saison = LSV07I_Saison::active();
          if ( $aktive_saison && ! empty( $aktive_saison['start_datum'] ) ) {
            echo ' min="' . esc_attr( substr( $aktive_saison['start_datum'], 0, 7 ) ) . '" title="Vergangene Saisons sind nur für Admins einsehbar."';
          }
        }
      ?>>
      <button id="tri-sess-suchen" class="i-btn i-btn-g" style="width:100%;margin-top:10px">Suchen</button>
      <div id="tri-sess-liste" style="margin-top:8px"></div>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card" id="tri-anw-form-card" style="display:none">
     <div class="i-card-hd" id="tri-anw-titel">Anwesenheit</div>
     <div class="i-card-bd">
      <div id="tri-anw-eintraege"></div>
      <button id="tri-anw-save" class="i-btn i-btn-p" style="width:100%;margin-top:12px">Alle speichern</button>
     </div>
    </div>
    <?php /* 9.41.0: Abrechnen je Trainer — wie im Mannschaftsbuch Schwimmen */ ?>
    <div class="i-card" id="tri-anw-trainer-card" style="display:none;margin-top:12px">
     <div class="i-card-hd">Trainer <span class="i-muted" id="tri-anw-trainer-summe" style="font-weight:400"></span></div>
     <div class="i-card-bd" id="tri-anw-trainer"></div>
    </div>
   </div>
  </div>
 </div>
 <!-- Trainer-Übersicht (Triathlonwart/Admin) -->
 <?php if($T('tri_trainer')):?>
 <div id="i-p-tri-trainer-ub" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Triathlon-Trainer</div>
   <div class="i-card-bd" id="tri-trainer-ub-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <?php endif;?>
</div>
<?php endif;?>

<?php /* ══ FITNESS ══ */ if($cFIT):?>
<div id="i-sec-fit" class="i-sec" <?php echo lsv07i_isec('fit',$first);?>>
 <div class="i-sec-hd" style="display:none"><h2>Fitness</h2></div>
 <div class="i-tabs i-navgrid i-grpnav">
  <?php if($T('fit_mann')||$T('fit_anw')||$T('fit_trainer')):
          lsv07i_grpicon('mb','Mannschaftsbuch','buch'); endif;?>
 </div>
 <div class="i-tabs i-subtabs">
  <?php if($T('fit_anw')):     lsv07i_subtab('mb','i-p-fit-anw',        'Anwesenheit');endif;?>
  <?php if($T('fit_mann')):    lsv07i_subtab('mb','i-p-fit-mann',       'Gruppen');    endif;?>
  <?php if($T('fit_trainer')): lsv07i_subtab('mb','i-p-fit-trainer-ub', 'Trainer');    endif;?>
 </div>

 <!-- Mannschaftsübersicht -->
 <div id="i-p-fit-mann" class="i-panel" style="display:block">
  <div class="i-card">
   <div class="i-card-hd">Gruppen &amp; Sportler
    <select id="fit-mann-filter" class="i-ctl" style="width:auto"><option value="">Alle Gruppen</option></select>
   </div>
   <div class="i-card-bd" id="fit-mann-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

 <!-- Anwesenheit erfassen -->
 <div id="i-p-fit-anw" class="i-panel" style="display:none">
  <div class="i-2col">
   <div class="i-side">
    <div class="i-card">
     <div class="i-card-hd">Anwesenheit erfassen</div>
     <div class="i-card-bd">
      <label class="i-lbl">Trainingszeit</label>
      <select id="fit-anw-slot" class="i-ctl"><option value="">Trainingszeit wählen…</option></select>
      <label class="i-lbl">Datum</label>
      <input type="date" id="fit-anw-datum" class="i-ctl" value="<?php echo date('Y-m-d');?>">
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
       <button id="fit-anw-laden" class="i-btn i-btn-p">Laden</button>
       <button id="fit-anw-ausfall" class="i-btn i-btn-g">Ausgefallen</button>
      </div>
     </div>
    </div>
    <div class="i-card" style="margin-top:12px">
     <div class="i-card-hd">Vergangene Sessions</div>
     <div class="i-card-bd">
      <label class="i-lbl">Gruppe</label>
      <select id="fit-sess-gruppe" class="i-ctl"><option value="">Alle Gruppen</option></select>
      <label class="i-lbl">Monat</label>
      <input type="month" id="fit-sess-monat" class="i-ctl" value="<?php echo date('Y-m');?>"<?php
        if ( ! LSV07I_Access::is_admin() && class_exists('LSV07I_Saison') ) {
          $aktive_saison = LSV07I_Saison::active();
          if ( $aktive_saison && ! empty( $aktive_saison['start_datum'] ) ) {
            echo ' min="' . esc_attr( substr( $aktive_saison['start_datum'], 0, 7 ) ) . '" title="Vergangene Saisons sind nur für Admins einsehbar."';
          }
        }
      ?>>
      <button id="fit-sess-suchen" class="i-btn i-btn-g" style="width:100%;margin-top:10px">Suchen</button>
      <div id="fit-sess-liste" style="margin-top:8px"></div>
     </div>
    </div>
   </div>
   <div class="i-main">
    <div class="i-card" id="fit-anw-form-card" style="display:none">
     <div class="i-card-hd" id="fit-anw-titel">Anwesenheit</div>
     <div class="i-card-bd">
      <div id="fit-anw-eintraege"></div>
      <button id="fit-anw-save" class="i-btn i-btn-p" style="width:100%;margin-top:12px">Alle speichern</button>
     </div>
    </div>
    <?php /* 9.41.0: Abrechnen je Trainer — wie im Mannschaftsbuch Schwimmen */ ?>
    <div class="i-card" id="fit-anw-trainer-card" style="display:none;margin-top:12px">
     <div class="i-card-hd">Trainer <span class="i-muted" id="fit-anw-trainer-summe" style="font-weight:400"></span></div>
     <div class="i-card-bd" id="fit-anw-trainer"></div>
    </div>
   </div>
  </div>
 </div>
 <!-- Trainer-Übersicht (Fitnesswart/Admin) -->
 <?php if($T('fit_trainer')):?>
 <div id="i-p-fit-trainer-ub" class="i-panel" style="display:none">
  <div class="i-card">
   <div class="i-card-hd">Fitness-Trainer</div>
   <div class="i-card-bd" id="fit-trainer-ub-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>
 <?php endif;?>
</div>
<?php endif;?>

<!-- Fitness: Gruppe-Modal -->
<div id="m-fit-gruppe" class="i-ov"><div class="i-modal" style="max-width:400px">
 <div class="i-mhd"><span id="m-fit-gruppe-ttl">Gruppe</span><button class="i-mx" data-close="m-fit-gruppe">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="fit-g-id">
  <label class="i-lbl">Name *</label><input type="text" id="fit-g-name" class="i-ctl">
  <label class="i-lbl">Reihenfolge</label><input type="number" id="fit-g-order" class="i-ctl" value="0" min="0">
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-fit-gruppe">Abbrechen</button>
  <button id="fit-g-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Fitness: Sportler-Modal -->
<div id="m-fit-sportler" class="i-ov"><div class="i-modal" style="max-width:500px">
 <div class="i-mhd"><span id="m-fit-sportler-ttl">Sportler</span><button class="i-mx" data-close="m-fit-sportler">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="fit-s-id">
  <label class="i-lbl">Vorname</label><input type="text" id="fit-s-first" class="i-ctl">
  <label class="i-lbl">Nachname *</label><input type="text" id="fit-s-last" class="i-ctl">
  <label class="i-lbl">Geburtsdatum</label><input type="date" id="fit-s-birth" class="i-ctl">
  <label class="i-lbl">E-Mail</label><input type="email" id="fit-s-email" class="i-ctl">
  <label class="i-lbl">Gruppen (Mehrfachauswahl)</label>
  <div id="fit-s-gruppen-cb" style="border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px;max-height:150px;overflow-y:auto;background:rgba(255,255,255,0.05)"></div>
  <label class="i-lbl">Notizen</label><textarea id="fit-s-notes" class="i-ctl" rows="2"></textarea>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-fit-sportler">Abbrechen</button>
  <button id="fit-s-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Fitness: Trainer-Modal -->
<div id="m-fit-trainer" class="i-ov"><div class="i-modal" style="max-width:480px">
 <div class="i-mhd"><span id="m-fit-trainer-ttl">Trainer</span><button class="i-mx" data-close="m-fit-trainer">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="fit-t-id">
  <label class="i-lbl">Name *</label><input type="text" id="fit-t-name" class="i-ctl">
  <label class="i-lbl">E-Mail</label><input type="email" id="fit-t-email" class="i-ctl">
  <label class="i-lbl">WordPress-Konto</label>
  <select id="fit-t-user" class="i-ctl"><option value="">Kein Konto</option></select>
  <label class="i-lbl">Gruppen</label>
  <div id="fit-t-gruppen-cb" style="border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px;max-height:120px;overflow-y:auto;background:rgba(255,255,255,0.05)"></div>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-fit-trainer">Abbrechen</button>
  <button id="fit-t-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Trainer-Detail-Popup (Schwimmwart) -->
<div id="m-trainer-detail" class="i-ov"><div class="i-modal" style="max-width:560px">
 <div class="i-mhd"><span id="m-trainer-detail-ttl">Trainer-Details</span><button class="i-mx" data-close="m-trainer-detail">&#10005;</button></div>
 <div class="i-mbd" id="m-trainer-detail-bd" style="padding:0"></div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-trainer-detail">Schließen</button></div>
</div></div>

<!-- Fitness: Slot-Modal -->
<div id="m-fit-slot" class="i-ov"><div class="i-modal" style="max-width:400px">
 <div class="i-mhd"><span id="m-fit-slot-ttl">Trainingszeit</span><button class="i-mx" data-close="m-fit-slot">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="fit-sl-id">
  <label class="i-lbl">Gruppe *</label>
  <select id="fit-sl-gruppe" class="i-ctl"><option value="">Gruppe wählen…</option></select>
  <label class="i-lbl">Wochentag</label>
  <select id="fit-sl-wt" class="i-ctl">
   <option value="1">Montag</option><option value="2">Dienstag</option>
   <option value="3">Mittwoch</option><option value="4">Donnerstag</option>
   <option value="5">Freitag</option><option value="6">Samstag</option><option value="7">Sonntag</option>
  </select>
  <label class="i-lbl">Von</label><input type="time" id="fit-sl-von" class="i-ctl">
  <label class="i-lbl">Bis</label><input type="time" id="fit-sl-bis" class="i-ctl">
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-fit-slot">Abbrechen</button>
  <button id="fit-sl-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>


<!-- Triathlon: Gruppe-Modal -->
<div id="m-tri-gruppe" class="i-ov"><div class="i-modal" style="max-width:400px">
 <div class="i-mhd"><span id="m-tri-gruppe-ttl">Gruppe</span><button class="i-mx" data-close="m-tri-gruppe">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="tri-g-id">
  <label class="i-lbl">Name *</label><input type="text" id="tri-g-name" class="i-ctl">
  <label class="i-lbl">Reihenfolge</label><input type="number" id="tri-g-order" class="i-ctl" value="0" min="0">
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-tri-gruppe">Abbrechen</button>
  <button id="tri-g-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Triathlon: Sportler-Modal -->
<div id="m-tri-sportler" class="i-ov"><div class="i-modal" style="max-width:500px">
 <div class="i-mhd"><span id="m-tri-sportler-ttl">Sportler</span><button class="i-mx" data-close="m-tri-sportler">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="tri-s-id">
  <label class="i-lbl">Vorname</label><input type="text" id="tri-s-first" class="i-ctl">
  <label class="i-lbl">Nachname *</label><input type="text" id="tri-s-last" class="i-ctl">
  <label class="i-lbl">Geburtsdatum</label><input type="date" id="tri-s-birth" class="i-ctl">
  <label class="i-lbl">E-Mail</label><input type="email" id="tri-s-email" class="i-ctl">
  <label class="i-lbl">Gruppen (Mehrfachauswahl)</label>
  <div id="tri-s-gruppen-cb" style="border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px;max-height:150px;overflow-y:auto;background:rgba(255,255,255,0.05)"></div>
  <label class="i-lbl">Notizen</label><textarea id="tri-s-notes" class="i-ctl" rows="2"></textarea>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-tri-sportler">Abbrechen</button>
  <button id="tri-s-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Triathlon: Trainer-Modal -->
<div id="m-tri-trainer" class="i-ov"><div class="i-modal" style="max-width:480px">
 <div class="i-mhd"><span id="m-tri-trainer-ttl">Trainer</span><button class="i-mx" data-close="m-tri-trainer">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="tri-t-id">
  <label class="i-lbl">Name *</label><input type="text" id="tri-t-name" class="i-ctl">
  <label class="i-lbl">E-Mail</label><input type="email" id="tri-t-email" class="i-ctl">
  <label class="i-lbl">WordPress-Konto</label>
  <select id="tri-t-user" class="i-ctl"><option value="">Kein Konto</option></select>
  <label class="i-lbl">Gruppen</label>
  <div id="tri-t-gruppen-cb" style="border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px;max-height:120px;overflow-y:auto;background:rgba(255,255,255,0.05)"></div>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-tri-trainer">Abbrechen</button>
  <button id="tri-t-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Trainer-Detail-Popup (Schwimmwart) -->
<!-- Triathlon: Slot-Modal -->
<div id="m-tri-slot" class="i-ov"><div class="i-modal" style="max-width:400px">
 <div class="i-mhd"><span id="m-tri-slot-ttl">Trainingszeit</span><button class="i-mx" data-close="m-tri-slot">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="tri-sl-id">
  <label class="i-lbl">Gruppe *</label>
  <select id="tri-sl-gruppe" class="i-ctl"><option value="">Gruppe wählen…</option></select>
  <label class="i-lbl">Wochentag</label>
  <select id="tri-sl-wt" class="i-ctl">
   <option value="1">Montag</option><option value="2">Dienstag</option>
   <option value="3">Mittwoch</option><option value="4">Donnerstag</option>
   <option value="5">Freitag</option><option value="6">Samstag</option><option value="7">Sonntag</option>
  </select>
  <label class="i-lbl">Von</label><input type="time" id="tri-sl-von" class="i-ctl">
  <label class="i-lbl">Bis</label><input type="time" id="tri-sl-bis" class="i-ctl">
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-tri-slot">Abbrechen</button>
  <button id="tri-sl-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<?php /* ══ TICKETS ══ */ if(LSV07I_Access::has_any_access()):?>
<div id="i-sec-tk" class="i-sec" style="display:none">
 <div class="i-sec-hd" style="display:none"><h2>Tickets</h2></div>

 <div class="i-card" style="margin-bottom:12px">
  <div class="i-card-hd" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
   <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
    <span style="font-weight:600">Tickets</span>
    <select id="tk-status-filter" class="i-ctl" style="width:auto">
     <option value="">Alle Status</option>
     <option value="offen">Offen</option>
     <option value="in_arbeit">In Arbeit</option>
     <option value="wartet">Wartet auf Rückmeldung</option>
     <option value="erledigt">Erledigt</option>
     <option value="geschlossen">Geschlossen</option>
    </select>
   </div>
   <button id="tk-neu-btn" class="i-btn i-btn-p">+ Neues Ticket</button>
  </div>
  <div class="i-card-bd">
   <div id="tk-info" class="i-muted" style="font-size:12px;margin-bottom:8px"></div>
   <div id="tk-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
  </div>
 </div>

</div><!-- /i-sec-tk -->

<!-- Modal: Neues Ticket erstellen -->
<div id="m-tk-neu" class="i-ov"><div class="i-modal" style="max-width:640px">
 <div class="i-mhd"><span>Neues Ticket</span><button class="i-mx" data-close="m-tk-neu">&#10005;</button></div>
 <div class="i-mbd">
  <label class="i-lbl">Titel <span style="color:#b91c1c">*</span></label>
  <input type="text" id="tk-neu-titel" class="i-ctl" maxlength="200" placeholder="Kurze Zusammenfassung">

  <div style="display:flex;gap:10px;margin-top:10px">
   <div style="flex:1">
    <label class="i-lbl">Kategorie</label>
    <select id="tk-neu-kategorie" class="i-ctl">
     <option value="frage">Frage / Hilfe</option>
     <option value="verbesserung">Verbesserungsvorschlag / Idee</option>
     <option value="bug">Bug / Fehler im Plugin</option>
     <option value="organisation">Organisatorisches</option>
     <option value="schwimmer">Schwimmer hinzufügen oder verschieben</option>
     <option value="datenaenderung">Daten ändern</option>
    </select>
   </div>
   <div style="flex:1">
    <label class="i-lbl">Priorität</label>
    <select id="tk-neu-prioritaet" class="i-ctl">
     <option value="niedrig">Niedrig</option>
     <option value="normal" selected>Normal</option>
     <option value="hoch">Hoch</option>
     <option value="dringend">Dringend</option>
    </select>
   </div>
  </div>

  <label class="i-lbl" style="margin-top:10px">Beschreibung</label>
  <textarea id="tk-neu-text" class="i-ctl" rows="6" placeholder="Was ist passiert? Was ist dein Anliegen?"></textarea>

  <div style="margin-top:10px">
   <label class="i-btn i-btn-g i-btn-sm" style="cursor:pointer;margin:0">
    + Datei oder Bild anhängen
    <input type="file" id="tk-neu-file" multiple style="display:none">
   </label>
   <div id="tk-neu-anhaenge" style="margin-top:8px"></div>
  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-tk-neu">Abbrechen</button>
  <button id="tk-neu-save" class="i-btn i-btn-p">Ticket erstellen</button>
 </div>
</div></div>

<!-- Modal: Ticket-Detail mit Chat-Verlauf -->
<div id="m-tk-detail" class="i-ov"><div class="i-modal" style="max-width:780px">
 <div class="i-mhd">
  <span id="m-tk-detail-title">Ticket</span>
  <button class="i-mx" data-close="m-tk-detail">&#10005;</button>
 </div>
 <div class="i-mbd" style="display:flex;flex-direction:column;gap:12px;max-height:70vh">
  <!-- Meta-Block: Kategorie, Status, Priorität, Zuweisung -->
  <div id="tk-detail-meta" class="tk-meta"></div>

  <!-- Chat-Verlauf -->
  <div id="tk-detail-verlauf" class="tk-verlauf"></div>

  <!-- Eingabe -->
  <div id="tk-detail-input-wrap">
   <div id="tk-detail-anhaenge-pending" style="margin-bottom:6px"></div>
   <div style="display:flex;gap:6px;align-items:flex-end">
    <textarea id="tk-detail-text" class="i-ctl" rows="2" placeholder="Antwort schreiben…" style="flex:1;resize:vertical;min-height:42px"></textarea>
    <label class="i-btn i-btn-g i-btn-sm" style="cursor:pointer;margin:0" title="Datei anhängen">
     📎
     <input type="file" id="tk-detail-file" multiple style="display:none">
    </label>
    <button id="tk-detail-senden" class="i-btn i-btn-p">Senden</button>
   </div>
  </div>
 </div>
 <div class="i-mft">
  <button id="tk-detail-loeschen" class="i-btn i-btn-r i-btn-sm" style="display:none">Ticket löschen</button>
  <button class="i-btn i-btn-r" data-close="m-tk-detail">Schließen</button>
 </div>
</div></div>
<?php endif;?>

</div><!-- /body -->

<!-- ══ MODALS ══ -->
<div id="m-abz" class="i-ov"><div class="i-modal" style="max-width:460px">
 <div class="i-mhd"><span id="m-abz-ttl">Abzeichen</span><button class="i-mx" data-close="m-abz">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="abz-id">
  <label class="i-lbl" for="abz-name" style="margin-top:0">Bezeichnung</label>
  <input type="text" id="abz-name" class="i-ctl" maxlength="80" placeholder="z. B. Seepferdchen" data-no-save>
  <label class="i-lbl" for="abz-bild">Bild (optional)</label>
  <div class="i-abz-bildzeile">
   <div id="abz-bild-vorschau" class="i-abz-bild i-abz-bild-gross"></div>
   <div style="flex:1;min-width:0">
    <input type="file" id="abz-bild" class="i-ctl" accept="image/png,image/jpeg,image/webp,image/gif" data-no-save>
    <div class="i-lbl-hint">JPG, PNG, WebP oder GIF, höchstens 3 MB. Wird auf 256 Pixel verkleinert.</div>
    <label id="abz-bild-weg-zeile" style="display:none;margin-top:6px"><input type="checkbox" id="abz-bild-weg"> Bild entfernen</label>
   </div>
  </div>
 </div>
 <div class="i-mft">
  <button id="abz-loeschen" class="i-btn i-btn-r" style="margin-right:auto;display:none">Löschen</button>
  <button class="i-btn" data-close="m-abz">Abbrechen</button>
  <button id="abz-speichern" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>
<div id="m-trainer" class="i-ov"><div class="i-modal" style="max-width:640px">
 <div class="i-mhd"><span id="m-trainer-ttl">Trainer</span><button class="i-mx" data-close="m-trainer">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mt-id">
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">Nachname *</label><input type="text" id="mt-nachname" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">Vorname *</label><input type="text" id="mt-vorname" class="i-ctl"></div>
  </div>
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">Geburtsdatum *</label><input type="date" id="mt-geburt" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">Telefon</label><input type="text" id="mt-telefon" class="i-ctl"></div>
  </div>
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">E-Mail Privat</label><input type="email" id="mt-email-privat" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">E-Mail Geschäftlich</label><input type="email" id="mt-email-geschaeft" class="i-ctl"></div>
  </div>

  <div style="margin-top:12px;padding-top:10px;border-top:1px solid #e2ecf5">
   <div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-bottom:10px">Qualifikationen &amp; Dokumente</div>
   <div class="i-row">
    <div class="i-f"><label class="i-lbl">Führungszeugnis gültig bis</label><input type="date" id="mt-fuehrungszeugnis" class="i-ctl"></div>
    <div class="i-f"><label class="i-lbl">Rettungsschwimmer gültig bis</label><input type="date" id="mt-rettungsschwimmer" class="i-ctl"></div>
   </div>
   <div class="i-row">
    <div class="i-f"><label class="i-lbl">Lizenznummer</label><input type="text" id="mt-lizenznummer" class="i-ctl"></div>
    <div class="i-f"><label class="i-lbl">Lizenz gültig bis</label><input type="date" id="mt-lizenz-gueltig" class="i-ctl"></div>
   </div>
   <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;margin-top:6px">
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="mt-trainervertrag" style="width:15px;height:15px;accent-color:#5b94ff"> Trainervertrag vorhanden</label>
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="mt-trainerlizenz" style="width:15px;height:15px;accent-color:#5b94ff"> Trainerlizenz vorhanden</label>
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="mt-verhaltenskodex" style="width:15px;height:15px;accent-color:#5b94ff"> Verhaltenskodex unterzeichnet</label>
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" id="mt-datenschutz" style="width:15px;height:15px;accent-color:#5b94ff"> Datenschutzerklärung unterzeichnet</label>
   </div>
  </div>

  <div style="margin-top:12px;padding-top:10px;border-top:1px solid #e2ecf5">
   <div style="font-size:11px;font-weight:700;color:#2a5fd0;text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">Mannschaften (Haupttrainer)</div>
   <div id="mt-mann" class="i-cbg"></div>
  </div>

  <div style="margin-top:12px;padding-top:10px;border-top:1px solid #e2ecf5">
   <label class="i-lbl">WordPress-Konto (für Login)</label>
   <select id="mt-user" class="i-ctl"><option value="0">Kein Konto</option></select>
  </div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-trainer">Abbrechen</button><button id="mt-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<div id="m-mann" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="m-mann-ttl">Mannschaft</span><button class="i-mx" data-close="m-mann">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mm-id">
  <label class="i-lbl">Name *</label><input type="text" id="mm-name" class="i-ctl">
  <label class="i-lbl">Reihenfolge</label><input type="number" id="mm-sort" class="i-ctl" value="0">
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-mann">Abbrechen</button><button id="mm-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<div id="m-sw" class="i-ov"><div class="i-modal" style="max-width:560px">
 <div class="i-mhd"><span id="m-sw-ttl">Schwimmer</span><button class="i-mx" data-close="m-sw">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="msw-id">
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">Nachname *</label><input type="text" id="msw-last" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">Vorname *</label><input type="text" id="msw-first" class="i-ctl"></div>
  </div>
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">Geburtsdatum *</label><input type="date" id="msw-birth" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">Attest gültig bis</label><input type="date" id="msw-attest" class="i-ctl"></div>
  </div>
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">DSV-ID</label><input type="text" id="msw-dsv" class="i-ctl" placeholder="Optional"></div>
   <div class="i-f" style="display:flex;align-items:flex-end;padding-bottom:6px">
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">
     <input type="checkbox" id="msw-datenschutz" style="width:15px;height:15px;accent-color:#5b94ff"> Datenschutzerklärung unterzeichnet
    </label>
   </div>
  </div>
  <label class="i-lbl">Mannschaften (Mehrfachauswahl) *</label>
  <div id="msw-gruppen-cb" style="border:1px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px;max-height:140px;overflow-y:auto;background:rgba(255,255,255,0.05);margin-bottom:8px"></div>
  <label class="i-lbl">Notizen</label><input type="text" id="msw-notes" class="i-ctl" placeholder="Optional">

  <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e2ecf5">
   <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
    <span style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Kontaktpersonen</span>
    <button type="button" id="msw-add-kontakt" class="i-btn i-btn-g i-btn-sm">+ Kontakt hinzufügen</button>
   </div>
   <div id="msw-kontakte-liste"></div>
  </div>

  <!-- Dateien (nur beim Bearbeiten sichtbar) -->
  <div id="msw-dateien-block" style="margin-top:14px;padding-top:12px;border-top:1px solid #e2ecf5;display:none">
   <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">
    <span style="font-size:12px;font-weight:700;color:#6b6e85;text-transform:uppercase;letter-spacing:.4px">Dateien (Atteste, Bestätigungen)</span>
    <button type="button" id="msw-datei-add" class="i-btn i-btn-g i-btn-sm">+ Datei hochladen</button>
   </div>
   <div class="i-lbl-hint" style="margin-bottom:6px">PDF, JPG, PNG · max. 5 MB pro Datei</div>
   <div id="msw-datei-form" style="display:none;padding:10px;background:var(--c-blue-soft);border-radius:8px;margin-bottom:8px">
    <label class="i-lbl" style="margin-top:0">Datei wählen</label>
    <input type="file" id="msw-datei-input" accept=".pdf,.jpg,.jpeg,.png" class="i-ctl">
    <label class="i-lbl">Kommentar (optional)</label>
    <input type="text" id="msw-datei-kommentar" class="i-ctl" placeholder="z.B. 'Attest 2025/2026'" maxlength="500">
    <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:10px">
     <button type="button" id="msw-datei-cancel" class="i-btn i-btn-g i-btn-sm">Abbrechen</button>
     <button type="button" id="msw-datei-upload" class="i-btn i-btn-p i-btn-sm">Hochladen</button>
    </div>
   </div>
   <div id="msw-datei-liste"><span class="i-laedt i-muted" style="font-size:12px">Lade…</span></div>
  </div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-sw">Abbrechen</button><button id="msw-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<!-- Verwaltung: Abrechnung einem Trainer/Quartal zuordnen -->
<div id="m-abr-zu" class="i-ov"><div class="i-modal" style="max-width:560px">
 <div class="i-mhd"><span>Abrechnung zuordnen</span><button class="i-mx" data-close="m-abr-zu">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="abrzu-id">
  <div class="i-hint" style="margin-bottom:14px">Eine Abrechnung wird über Trainer-Profil, Sparte, Quartal und Jahr gefunden. Passt eines davon nicht, bleibt sie beim Trainer unsichtbar — hier lässt sie sich umhängen, ohne dass Einträge verloren gehen.</div>
  <div id="abrzu-aktuell" class="i-notice" style="margin-bottom:14px;font-size:12px"></div>

  <label class="i-lbl" style="margin-top:0">Trainer-Profil</label>
  <select id="abrzu-trainer" class="i-ctl"><option value="">Wird geladen…</option></select>
  <div class="i-hint" style="margin-top:4px;font-size:12px">Deaktivierte Profile sind gekennzeichnet. Hat eine Person zwei Profile, gehört die Abrechnung an das aktive.</div>

  <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
   <div style="flex:1 1 120px">
    <label class="i-lbl" style="margin-top:0">Sparte</label>
    <select id="abrzu-bereich" class="i-ctl">
     <option value="schwimmen">Schwimmen</option>
     <option value="triathlon">Triathlon</option>
     <option value="fitness">Fitness</option>
     <option value="sonder">Sonderabrechnung</option>
    </select>
   </div>
   <div style="flex:1 1 90px">
    <label class="i-lbl" style="margin-top:0">Quartal</label>
    <select id="abrzu-quartal" class="i-ctl">
     <option value="Q1">Q1</option><option value="Q2">Q2</option>
     <option value="Q3">Q3</option><option value="Q4">Q4</option>
    </select>
   </div>
   <div style="flex:1 1 90px">
    <label class="i-lbl" style="margin-top:0">Jahr</label>
    <input type="number" id="abrzu-jahr" class="i-ctl" min="2000" max="2100" step="1">
   </div>
  </div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-abr-zu">Abbrechen</button><button id="abrzu-save" class="i-btn i-btn-p">Zuordnen</button></div>
</div></div>

<!-- Trainingsplan: Anlegen/Bearbeiten -->
<div id="m-tp" class="i-ov"><div class="i-modal tp-ed-modal" style="max-width:760px">
 <div class="i-mhd"><span id="m-tp-ttl">Trainingsplan</span>
  <?php /* Rückgängig/Wiederholen für alles im Editor (seit 9.26.0). */ ?>
  <span class="tp-undo">
   <button type="button" id="tp-undo" class="i-btn i-btn-g i-btn-sm" disabled title="Rückgängig (Strg+Z)" aria-label="Rückgängig">&#8630; <span class="tp-undo-txt">Rückgängig</span></button>
   <button type="button" id="tp-redo" class="i-btn i-btn-g i-btn-sm" disabled title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen">&#8631; <span class="tp-undo-txt">Wiederholen</span></button>
  </span>
  <button class="i-mx" data-close="m-tp">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="tp-id">
  <label class="i-lbl" style="margin-top:0">Titel</label>
  <input type="text" id="tp-titel" class="i-ctl" placeholder="z.B. Ausdauereinheit Woche 12" maxlength="200">
  <label class="i-lbl" for="tp-schlagworte">Schlagworte <span class="i-lbl-hint" style="display:inline">(durch Komma getrennt, höchstens 10)</span></label>
  <input type="text" id="tp-schlagworte" class="i-ctl" placeholder="z.B. Ausdauer, Technik, Jugend" maxlength="400" data-no-save>
  <div class="tp-schlagwort-vorschlaege" id="tp-schlagwort-vorschlaege"></div>
  <?php /* Umfang des Plans: gesamt und je Lage, rechnet beim Tippen mit. */ ?>
  <div class="tp-umfang" id="tp-umfang" hidden></div>

  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:18px;gap:8px;flex-wrap:wrap">
   <span class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px">Sessions <span class="tp-tipp">· antippen zum Bearbeiten</span></span>
   <div class="tp-ed-knoepfe">
    <button type="button" id="tp-vorlage-einfuegen" class="i-btn i-btn-g i-btn-sm">Vorlage einfügen</button>
    <button type="button" id="tp-abschnitt-add" class="i-btn i-btn-g i-btn-sm">+ Abschnitt</button>
    <button type="button" id="tp-serie-add" class="i-btn i-btn-g i-btn-sm">+ Serie</button>
    <button type="button" id="tp-session-add" class="i-btn i-btn-g i-btn-sm">+ Session</button>
   </div>
  </div>
  <div id="tp-sessions-liste" style="margin-top:8px"></div>
  <datalist id="tp-abschnitt-namen"><option value="Einschwimmen"><option value="Hauptteil"><option value="Ausschwimmen"><option value="Technik"><option value="Sprint"><option value="Beine"><option value="Spielerisch"></datalist>

  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px;gap:8px;flex-wrap:wrap">
   <span class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px">PDFs</span>
   <label class="i-btn i-btn-g i-btn-sm" style="margin:0">
    PDF hinzufügen
    <input type="file" id="tp-datei-input" accept="application/pdf,.pdf" hidden>
   </label>
  </div>
  <div class="i-hint" style="margin-top:6px;font-size:12px">Eingescannte Pläne o.&nbsp;Ä. — im Vollbild werden die Seiten formatfüllend angezeigt. Bis zu 20 PDFs, je maximal 20&nbsp;MB.</div>
  <div id="tp-datei-liste" style="margin-top:8px"></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-tp">Abbrechen</button><button id="tp-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<!-- Trainingsplan: Vorlage aus einer Session auswählen und einfügen -->
<div id="m-tp-vorlage" class="i-ov"><div class="i-modal" style="max-width:600px">
 <div class="i-mhd"><span>Vorlage einfügen</span><button class="i-mx" data-close="m-tp-vorlage">&#10005;</button></div>
 <div class="i-mbd">
  <div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin-bottom:6px">Meine Vorlagen</div>
  <div id="tpv-liste-eigene" style="margin-bottom:16px"><div class="i-laedt i-spin">Wird geladen…</div></div>
  <div class="i-muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;margin-bottom:6px">Freigegeben</div>
  <div id="tpv-liste-freigegeben"></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-tp-vorlage">Schließen</button></div>
</div></div>

<!-- Trainingsplan: Ansicht (im System + PDF-Export) -->
<div id="m-tp-view" class="i-ov"><div class="i-modal" style="max-width:720px">
 <div class="i-mhd"><span id="m-tp-view-ttl">Trainingsplan</span><button class="i-mx" data-close="m-tp-view">&#10005;</button></div>
 <div class="i-mbd">
  <div id="tp-view-meta" class="i-muted" style="font-size:12px;margin-bottom:14px"></div>
  <div id="tp-view-sessions"></div>
  <div id="tp-view-dateien"></div>
 </div>
 <div class="i-mft tp-view-fuss"><button class="i-btn i-btn-r" data-close="m-tp-view">Schließen</button><button id="tp-view-kopie" class="i-btn i-btn-g">Kopieren</button><button id="tp-view-vorlage" class="i-btn i-btn-g">Als Vorlage speichern</button><button id="tp-view-vollbild" class="i-btn i-btn-g">Vollbild</button><button id="tp-view-pdf" class="i-btn i-btn-p">Als PDF herunterladen</button></div>
</div></div>

<!-- Trainingsplan: Plan wählen und auf einen Tag legen (Mannschaftsbuch, Planung) -->
<div id="m-tp-wahl" class="i-ov"><div class="i-modal" style="max-width:600px">
 <div class="i-mhd"><span id="m-tp-wahl-ttl">Plan wählen</span><button class="i-mx" data-close="m-tp-wahl">&#10005;</button></div>
 <div class="i-mbd">
  <input type="search" id="tp-wahl-suche" class="i-ctl" placeholder="Suchen: Titel, Schlagwort, Name" aria-label="Pläne durchsuchen" data-no-save>
  <div id="tp-wahl-liste" style="margin-top:10px"></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-tp-wahl">Abbrechen</button></div>
</div></div>

<!-- Trainingsplan: Vollbild-Ansicht fürs Becken. Bewusst ausserhalb der
     Modal-Struktur, damit sie den ganzen Bildschirm einnimmt. -->
<div id="tp-vollbild" hidden>
 <div class="tpv-kopf">
  <div class="tpv-marke">
   <span class="tpv-marke-label">Trainingsplan</span>
   <div class="tpv-titel" id="tpv-titel"></div>
  </div>
  <?php /* Aktuelle Uhrzeit mit Sekunden (Uhr des Geräts). */ ?>
  <time class="tpv-uhr" id="tpv-uhr" aria-label="Aktuelle Uhrzeit"></time>
  <div class="tpv-knoepfe">
   <span class="tpv-zoom">
    <button type="button" id="tpv-kleiner" class="tpv-btn" aria-label="Schrift kleiner">−</button>
    <span class="tpv-zoom-wert" id="tpv-zoom-wert" aria-live="polite">100&nbsp;%</span>
    <button type="button" id="tpv-groesser" class="tpv-btn" aria-label="Schrift größer">+</button>
   </span>
   <button type="button" id="tpv-alle" class="tpv-btn" hidden>Alle Übungen</button>
   <button type="button" id="tpv-zurueck" class="tpv-btn tpv-btn-pfeil" hidden aria-label="Vorherige Übung">‹</button>
   <button type="button" id="tpv-weiter" class="tpv-btn tpv-btn-pfeil" hidden aria-label="Nächste Übung">›</button>
   <button type="button" id="tpv-split" class="tpv-btn">Splitscreen</button>
   <button type="button" id="tpv-badeuhr-btn" class="tpv-btn" aria-pressed="true" title="Badeuhr ein-/ausblenden">Badeuhr</button>
   <button type="button" id="tpv-presenter-btn" class="tpv-btn" aria-expanded="false" aria-controls="tpv-presenter" title="Bedienung mit einem Presenter (Fernbedienung)">Presenter</button>
   <button type="button" id="tpv-einklappen" class="tpv-btn tpv-btn-pfeil" aria-expanded="true" aria-controls="tpv-kopf" title="Menüleiste einklappen (Doppelklick holt sie zurück)" aria-label="Menüleiste einklappen">⌃</button>
   <button type="button" id="tpv-schliessen" class="tpv-btn tpv-btn-x" aria-label="Vollbild schließen">✕</button>
  </div>
 </div>
 <!-- Bleibt bei eingeklappter Leiste als einziger sichtbarer Hinweis stehen. -->
 <button type="button" id="tpv-griff" class="tpv-griff" aria-label="Menüleiste ausklappen"><span></span></button>
 <div class="tpv-fortschritt" id="tpv-fortschritt" hidden></div>
 <div class="tpv-hinweis" id="tpv-hinweis">Auf eine Übung tippen, um sie allein groß anzuzeigen.</div>
 <div class="tpv-inhalt" id="tpv-inhalt"></div>
 <?php /* Badeuhr (Pace Clock) — schwebt oben rechts. Ein Tipp ändert die Grösse. */ ?>
 <div class="tpv-badeuhr" id="tpv-badeuhr" hidden title="Tippen: Grösse ändern"></div>
 <?php /* Presenter: kurze Rückmeldung je Tastendruck, freie Stoppuhr, Hilfe. */ ?>
 <div class="tpv-meldung" id="tpv-meldung" role="status" aria-live="polite" hidden></div>
 <div class="tpv-frei" id="tpv-frei" hidden><span class="tpv-frei-name">Stoppuhr</span><span class="tpv-frei-zeit" id="tpv-frei-zeit">0:00,0</span></div>
 <div class="tpv-waehler tpv-presenter" id="tpv-presenter" hidden>
  <div class="tpv-waehler-box">
   <div class="tpv-waehler-kopf">
    <span>Bedienung mit einem Presenter</span>
    <button type="button" id="tpv-presenter-zu" class="tpv-btn tpv-btn-mini tpv-btn-x" aria-label="Hilfe schließen">✕</button>
   </div>
   <div class="tpv-presenter-text">
    <table class="tpv-presenter-tab">
     <tr><th>Taste am Presenter</th><th>Wirkung</th></tr>
     <tr><td>Weiter (Bild ab, →)</td><td>nächste Übung – aus der Übersicht die erste; bei PDFs die nächste Datei</td></tr>
     <tr><td>Zurück (Bild auf, ←)</td><td>vorherige Übung – von der ersten zurück zur Übersicht</td></tr>
     <tr><td>Bildschirm schwarz (B oder .)</td><td>gewähltes Werkzeug starten / stoppen (Stoppuhr, Countdown, Startsignal). Hat die Übung keins: freie Stoppuhr</td></tr>
     <tr><td>Bildschirm schwarz, zweimal schnell</td><td>zurücksetzen (Stoppuhr, Countdown) bzw. Startsignal abbrechen</td></tr>
     <tr><td>Präsentation starten (F5)</td><td>nächstes Werkzeug der Übung wählen (blau umrandet)</td></tr>
    </table>
    <label class="tpv-presenter-esc"><input type="checkbox" id="tpv-presenter-esc"> Meine Start-Taste sendet abwechselnd F5 und Esc: Esc wählt dann ebenfalls das nächste Werkzeug (statt zurück zur Übersicht)</label>
    <p class="tpv-presenter-hinweis">Die Einstellung merkt sich dieses Gerät. Sendet die Taste Esc, verlässt der Browser sein echtes Vollbild; der Plan bleibt trotzdem bildschirmfüllend offen.</p>
   </div>
  </div>
 </div>
 <!-- Plan-Auswahl für den Splitscreen. Liegt bewusst INNERHALB der
      Vollbild-Ebene: im echten Vollbild zeichnet der Browser nur deren
      Teilbaum — ein normales Modal wäre unsichtbar. -->
 <div class="tpv-waehler" id="tpv-waehler" hidden>
  <div class="tpv-waehler-box">
   <div class="tpv-waehler-kopf">
    <span>Zweiten Trainingsplan wählen</span>
    <button type="button" id="tpv-waehler-zu" class="tpv-btn tpv-btn-mini tpv-btn-x" aria-label="Auswahl schließen">✕</button>
   </div>
   <div class="tpv-waehler-liste" id="tpv-waehler-liste"></div>
  </div>
 </div>
</div>

<!-- Benachrichtigungen: Ansicht für alle Nutzer (über die Glocke auf der Startseite) -->
<div id="m-ben" class="i-ov"><div class="i-modal" style="max-width:560px">
 <div class="i-mhd"><span>Benachrichtigungen</span><button class="i-mx" data-close="m-ben">&#10005;</button></div>
 <div class="i-mbd" id="ben-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
</div></div>

<?php /* Benachrichtigungen: das Popup beim Start.

   Es geht auf, solange etwas ungelesen ist — und zeigt NUR das
   Ungelesene. Wer eine Benachrichtigung als gelesen markiert, bekommt
   sie nicht wieder vorgesetzt; nachlesen kann er sie weiter über die
   Glocke auf der Startseite. „Später" schliesst nur: Dann ploppt sie
   beim nächsten Start wieder auf, denn gelesen ist sie nicht.

   Keine Eingabefelder darin — darum merkt sich die Oberfläche dieses
   Fenster nicht als offenes Formular (lsvModalHasInputs). */ ?>
<div id="m-ben-pop" class="i-ov"><div class="i-modal" style="max-width:580px">
 <div class="i-mhd"><span id="ben-pop-ttl">Neue Benachrichtigung</span><button class="i-mx" data-close="m-ben-pop">&#10005;</button></div>
 <div class="i-mbd">
  <div class="i-hint" style="margin-bottom:12px">Was du als gelesen markierst,
   ploppt nicht wieder auf. Nachlesen kannst du es jederzeit über die Glocke
   auf der Startseite.</div>
  <div id="ben-pop-liste"></div>
 </div>
 <div class="i-mft">
  <button type="button" class="i-btn i-btn-g" data-close="m-ben-pop">Später</button>
  <button type="button" id="ben-pop-alle" class="i-btn i-btn-p">Alle als gelesen markieren</button>
 </div>
</div></div>

<!-- Benachrichtigungen: Admin erstellt eine neue -->
<div id="m-ben-neu" class="i-ov"><div class="i-modal" style="max-width:560px">
 <div class="i-mhd"><span>Neue Benachrichtigung</span><button class="i-mx" data-close="m-ben-neu">&#10005;</button></div>
 <div class="i-mbd">
  <label class="i-lbl" style="margin-top:0">Titel</label>
  <input type="text" id="ben-titel" class="i-ctl" maxlength="200" placeholder="z.B. Wartungsarbeiten am Wochenende">
  <label class="i-lbl">Text</label>
  <textarea id="ben-text" class="i-ctl" rows="5" placeholder="Text der Benachrichtigung…"></textarea>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-ben-neu">Abbrechen</button><button id="ben-save" class="i-btn i-btn-p">Senden</button></div>
</div></div>

<div id="m-slot" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="m-slot-ttl">Trainingszeit</span><button class="i-mx" data-close="m-slot">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="msl-id">
  <label class="i-lbl">Mannschaft *</label><select id="msl-mann" class="i-ctl"><option value="">Wählen…</option></select>
  <label class="i-lbl">Wochentag</label>
  <select id="msl-wt" class="i-ctl">
   <option value="1">Montag</option><option value="2">Dienstag</option><option value="3">Mittwoch</option>
   <option value="4">Donnerstag</option><option value="5">Freitag</option><option value="6">Samstag</option><option value="7">Sonntag</option>
  </select>
  <div class="i-row"><div class="i-f"><label class="i-lbl">Von *</label><input type="time" id="msl-von" class="i-ctl"></div><div class="i-f"><label class="i-lbl">Bis *</label><input type="time" id="msl-bis" class="i-ctl"></div></div>
  <label class="msl-ohne" style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;cursor:pointer">
   <input type="checkbox" id="msl-ohne" style="margin-top:3px">
   <span><strong>Zählt nicht in der Anwesenheit</strong><br>
   <span class="i-muted" style="font-size:12px">Z.&nbsp;B. ein freiwilliges Zusatztraining. Die Anwesenheit kann im Mannschaftsbuch erfasst werden, fließt aber nie in Statistik, Quote, Akte oder Startseite ein. Die Trainer rechnen normal ab.</span></span>
  </label>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-slot">Abbrechen</button><button id="msl-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<div id="m-wk" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="m-wk-ttl">Wettkampf</span><button class="i-mx" data-close="m-wk">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mwk-id"><input type="hidden" id="mwk-abr-id">
  <label class="i-lbl">Datum *</label><input type="date" id="mwk-datum" class="i-ctl">
  <label class="i-lbl">Wettkampfname</label><input type="text" id="mwk-name" class="i-ctl" placeholder="z.B. Stadtmeisterschaften">
  <label class="i-lbl">Anzahl Abschnitte *</label><input type="number" id="mwk-abschnitte" class="i-ctl" min="1" value="1">
  <div id="mwk-berechnung" class="i-notice i-notice-g" style="margin-top:10px;display:none"></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-wk">Abbrechen</button><button id="mwk-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<!-- Doppelte Personen zusammenführen (9.22.0) -->
<div id="m-pers-fusion" class="i-ov"><div class="i-modal" style="max-width:820px">
 <div class="i-mhd"><span>Doppelte Personen zusammenführen</span><button class="i-mx" data-close="m-pers-fusion">&#10005;</button></div>
 <div class="i-mbd" id="pf-inhalt"></div>
</div></div>
<!-- Person anlegen/bearbeiten (Admin-Tab Personen) -->
<div id="m-pers-adm" class="i-ov"><div class="i-modal" style="max-width:640px">
 <div class="i-mhd"><span id="m-pers-adm-ttl">Person anlegen</span><button class="i-mx" data-close="m-pers-adm">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mpers-id">
  <div class="mpers-grid">
   <div><label class="i-lbl">Vorname *</label><input type="text" id="mpers-vorname" class="i-ctl"></div>
   <div><label class="i-lbl">Nachname *</label><input type="text" id="mpers-nachname" class="i-ctl"></div>
   <div><label class="i-lbl">Geburtsdatum</label><input type="date" id="mpers-geburtsdatum" class="i-ctl"></div>
   <div><label class="i-lbl">Geschlecht</label>
    <select id="mpers-geschlecht" class="i-ctl">
     <option value="">–</option><option value="M">männlich</option>
     <option value="W">weiblich</option><option value="D">divers</option>
    </select>
   </div>
   <div><label class="i-lbl">E-Mail</label><input type="email" id="mpers-email" class="i-ctl"></div>
   <div><label class="i-lbl">Telefon</label><input type="text" id="mpers-telefon" class="i-ctl"></div>
   <div><label class="i-lbl">DSV-ID</label><input type="text" id="mpers-dsv" class="i-ctl"></div>
   <div><label class="i-lbl">Mitgliedsnummer</label><input type="text" id="mpers-mnr" class="i-ctl"></div>
  </div>

  <label class="i-lbl" style="margin-top:12px">WordPress-Account</label>
  <select id="mpers-wpuser" class="i-ctl"><option value="">– kein Account –</option></select>
  <div class="i-muted" style="font-size:12px;margin-top:4px">Nur nötig, wenn sich die Person anmelden soll. Über den Account erhält sie in der Rechteverwaltung ihre Rechte.</div>

  <label class="i-lbl" style="margin-top:12px">Sparten &amp; Rollen</label>
  <div class="mpers-box">
   <table class="mpers-sr-tbl">
    <thead><tr><th></th><th>Sportler</th><th>Trainer</th></tr></thead>
    <tbody>
     <tr><td><strong>Schwimmen</strong></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="schwimmen" data-rolle="sportler"></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="schwimmen" data-rolle="trainer"></td></tr>
     <tr><td><strong>Triathlon</strong></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="triathlon" data-rolle="sportler"></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="triathlon" data-rolle="trainer"></td></tr>
     <tr><td><strong>Fitness</strong></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="fitness" data-rolle="sportler"></td>
      <td><input type="checkbox" class="mpers-sr" data-sparte="fitness" data-rolle="trainer"></td></tr>
    </tbody>
   </table>
  </div>

  <label class="i-lbl" style="margin-top:12px">Mannschaften</label>
  <div id="mpers-mann" class="mpers-box mpers-box-scroll">
   <span class="i-muted">Erst oben eine Sparte anhaken, dann erscheinen hier die Mannschaften.</span>
  </div>

  <label class="i-lbl" style="margin-top:12px">Notizen</label>
  <textarea id="mpers-notizen" class="i-ctl" rows="2"></textarea>

  <label class="pcsv-check"><input type="checkbox" id="mpers-aktiv" checked> Aktiv</label>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-pers-adm">Abbrechen</button>
  <button id="mpers-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<div id="m-km" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="m-km-ttl">Fahrtkosten</span><button class="i-mx" data-close="m-km">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mkm-id"><input type="hidden" id="mkm-abr-id">
  <label class="i-lbl">Datum *</label><input type="date" id="mkm-datum" class="i-ctl">
  <label class="i-lbl">Beschreibung</label><input type="text" id="mkm-beschr" class="i-ctl" placeholder="z.B. Fahrt zum Wettkampf Stadtbad">
  <label class="i-lbl">Kilometer (einfache Strecke) *</label><input type="number" id="mkm-km" class="i-ctl" step="0.1" min="0.1" placeholder="0">
  <div style="font-size:12px;color:#6b6e85;margin-top:4px">Bitte nur einfache Fahrt abgeben, die Rückfahrt wird automatisch dazugerechnet.</div>
  <label class="i-lbl" style="margin-top:12px">Anzahl gefahrener Tage *</label><input type="number" id="mkm-tage" class="i-ctl" step="1" min="1" value="1" placeholder="1">
  <div style="font-size:12px;color:#6b6e85;margin-top:4px">Pro Tag werden eine Hin- und eine Rückfahrt berechnet.</div>
  <div id="mkm-berechnung" class="i-notice i-notice-g" style="margin-top:10px;display:none"></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-km">Abbrechen</button><button id="mkm-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<!-- ── Modal: Reflexionsbogen ansehen (global) ──────────────────── -->
<div id="m-refl-bogen" class="i-ov"><div class="i-modal" style="max-width:640px">
 <div class="i-mhd"><span id="m-refl-bogen-title">Reflexionsbogen</span><button class="i-mx" data-close="m-refl-bogen">&#10005;</button></div>
 <div class="i-mbd" id="m-refl-bogen-body"></div>
 <div class="i-mft"><button class="i-btn" data-close="m-refl-bogen">Schließen</button></div>
</div></div>

<!-- ── Modal: Erstellte Links anzeigen (global) ─────────────────── -->
<div id="m-refl-links" class="i-ov"><div class="i-modal" style="max-width:600px">
 <div class="i-mhd"><span>Zugangsschlüssel &amp; Links</span><button class="i-mx" data-close="m-refl-links">&#10005;</button></div>
 <div class="i-mbd" id="m-refl-links-body"></div>
 <div class="i-mft"><button class="i-btn" data-close="m-refl-links">Schließen</button></div>
</div></div>

<!-- ══ EINSTELLUNGEN (Zahnrad auf der Startseite) ══════════════════ -->
<div id="m-einst" class="i-ov"><div class="i-modal i-modal-einst" style="max-width:720px">
 <div class="i-mhd"><span>Einstellungen</span><button class="i-mx" data-close="m-einst">&#10005;</button></div>
 <div class="i-mbd i-einst-bd">
  <nav class="i-einst-nav" role="tablist">
   <button type="button" class="i-einst-tab on" data-ziel="einst-darstellung">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    <span>Darstellung</span>
   </button>
   <button type="button" class="i-einst-tab" data-ziel="einst-passwort">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
    <span>Passwort</span>
   </button>
   <button type="button" class="i-einst-tab" data-ziel="einst-kontakt">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="m4 7 8 6 8-6"/></svg>
    <span>Kontaktdaten</span>
   </button>
   <button type="button" class="i-einst-tab" data-ziel="einst-bild">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/></svg>
    <span>Profilbild</span>
   </button>
   <button type="button" class="i-einst-tab" data-ziel="einst-widgets">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
    <span>Widgets</span>
   </button>
  </nav>

  <div class="i-einst-inhalt">

   <!-- Darstellung -->
   <section id="einst-darstellung" class="i-einst-seite">
    <h4 class="i-einst-ttl">Darstellung</h4>
    <p class="i-lbl-hint">Gilt nur für den internen Bereich und nur für dein Konto.</p>
    <div class="i-themewahl">
     <label class="i-themekarte">
      <input type="radio" name="lsv-theme" value="hell">
      <span class="i-themevorschau i-themevorschau-hell"><span></span><span></span><span></span></span>
      <span class="i-themename">Hell</span>
     </label>
     <label class="i-themekarte">
      <input type="radio" name="lsv-theme" value="dunkel">
      <span class="i-themevorschau i-themevorschau-dunkel"><span></span><span></span><span></span></span>
      <span class="i-themename">Dunkel</span>
     </label>
     <label class="i-themekarte">
      <input type="radio" name="lsv-theme" value="auto">
      <span class="i-themevorschau i-themevorschau-auto"><span></span><span></span><span></span></span>
      <span class="i-themename">Automatisch</span>
     </label>
    </div>
    <p class="i-lbl-hint" style="margin-top:12px">„Automatisch“ folgt der Einstellung deines Geräts.</p>
   </section>

   <!-- Passwort -->
   <section id="einst-passwort" class="i-einst-seite" style="display:none">
    <h4 class="i-einst-ttl">Passwort ändern</h4>
    <label class="i-lbl">Aktuelles Passwort</label>
    <input type="password" id="einst-pw-alt" class="i-ctl" autocomplete="current-password" data-no-save>
    <label class="i-lbl" style="margin-top:10px">Neues Passwort</label>
    <input type="password" id="einst-pw-neu" class="i-ctl" autocomplete="new-password" data-no-save>
    <div class="i-lbl-hint">Mindestens 10 Zeichen.</div>
    <label class="i-lbl" style="margin-top:10px">Neues Passwort wiederholen</label>
    <input type="password" id="einst-pw-neu2" class="i-ctl" autocomplete="new-password" data-no-save>
    <button id="einst-pw-save" class="i-btn i-btn-p" style="margin-top:14px">Passwort ändern</button>
   </section>

   <!-- Kontaktdaten -->
   <section id="einst-kontakt" class="i-einst-seite" style="display:none">
    <h4 class="i-einst-ttl">Kontaktdaten</h4>
    <label class="i-lbl">E-Mail-Adresse</label>
    <input type="email" id="einst-email" class="i-ctl" autocomplete="email">
    <label class="i-lbl" style="margin-top:10px">Aktuelles Passwort <span style="font-weight:400">(nur nötig, wenn du die E-Mail-Adresse änderst)</span></label>
    <input type="password" id="einst-email-pw" class="i-ctl" autocomplete="current-password" data-no-save>
    <label class="i-lbl" style="margin-top:10px">Telefon</label>
    <input type="text" id="einst-telefon" class="i-ctl" autocomplete="tel">
    <div class="i-lbl-hint">Die Telefonnummer wird in deinem Personen-Datensatz gespeichert, sofern einer verknüpft ist.</div>
    <button id="einst-kontakt-save" class="i-btn i-btn-p" style="margin-top:14px">Speichern</button>
   </section>

   <!-- Profilbild -->
   <section id="einst-bild" class="i-einst-seite" style="display:none">
    <h4 class="i-einst-ttl">Profilbild</h4>
    <div class="i-bildwahl">
     <div class="i-avatar i-avatar-gross" id="einst-bild-vorschau"><span class="i-avatar-init">?</span></div>
     <div class="i-bildwahl-aktionen">
      <input type="file" id="einst-bild-datei" accept="image/jpeg,image/png,image/webp" hidden>
      <button type="button" id="einst-bild-waehlen" class="i-btn i-btn-p">Bild auswählen</button>
      <button type="button" id="einst-bild-weg" class="i-btn i-btn-r" style="display:none">Entfernen</button>
      <div class="i-lbl-hint">JPG, PNG oder WebP, maximal 3 MB. Das Bild wird mittig quadratisch zugeschnitten.</div>
     </div>
    </div>
   </section>

   <!-- Widgets -->
   <section id="einst-widgets" class="i-einst-seite" style="display:none">
    <h4 class="i-einst-ttl">Schnellzugriffe</h4>
    <p class="i-lbl-hint">Wähle, welche Symbole auf deiner Startseite erscheinen. Die Auswahl gilt nur für dich.</p>
    <div id="einst-widgets-body"></div>
    <button id="einst-widgets-save" class="i-btn i-btn-p" style="margin-top:14px">Auswahl speichern</button>
   </section>

  </div>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-einst">Schließen</button>
 </div>
</div></div>

<div id="m-tag" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="mat-ttl">Training hinzufügen</span><button class="i-mx" data-close="m-tag">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mat-id"><input type="hidden" id="mat-abr-id">
  <label class="i-lbl">Datum *</label><input type="date" id="mat-datum" class="i-ctl">
  <label class="i-lbl">Mannschaft</label><select id="mat-mann" class="i-ctl"><option value="">Wählen…</option></select>
  <label class="i-lbl">Stunden *</label><input type="number" id="mat-std" class="i-ctl" step="0.25" min="0.25" value="1.5">
  <label class="i-lbl" id="mat-begr-lbl">Begründung * <span style="color:#6b6e85;font-weight:400;font-size:11px">(Pflicht für manuelle Einträge)</span></label>
  <textarea id="mat-begr" class="i-ctl" placeholder="Warum wurde dieses Training nicht automatisch erfasst?"></textarea>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-tag">Abbrechen</button><button id="mat-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<div id="m-tr-sonder" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span id="mts-ttl">Eintrag hinzufügen</span><button class="i-mx" data-close="m-tr-sonder">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mts-id"><input type="hidden" id="mts-abr-id">
  <label class="i-lbl">Datum *</label><input type="date" id="mts-datum" class="i-ctl">
  <label class="i-lbl">Stunden *</label><input type="number" id="mts-stunden" class="i-ctl" step="0.25" min="0.25" value="1">
  <label class="i-lbl">Beschreibung <span style="color:#6b6e85;font-weight:400;font-size:11px">(optional)</span></label>
  <input type="text" id="mts-beschreibung" class="i-ctl" placeholder="z.B. Vereinsfest, Sondereinsatz …" maxlength="200">
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-tr-sonder">Abbrechen</button><button id="mts-save" class="i-btn i-btn-p">Speichern</button></div>
</div></div>

<div id="m-rg" class="i-ov"><div class="i-modal">
 <div class="i-mhd"><span>Abrechnung zurückgeben</span><button class="i-mx" data-close="m-rg">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="rg-id">
  <label class="i-lbl">Grund *</label>
  <textarea id="rg-grund" class="i-ctl" placeholder="Bitte beschreiben, was korrigiert werden soll…"></textarea>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-rg">Abbrechen</button><button id="rg-send" class="i-btn i-btn-r">Zurückgeben</button></div>
</div></div>

<!-- Schwimmer-Profil Modal -->
<div id="m-sw-profil" class="i-ov"><div class="i-modal" style="max-width:520px">
 <div class="i-mhd"><span id="m-sw-profil-ttl">Schwimmer-Profil</span><button class="i-mx" data-close="m-sw-profil">&#10005;</button></div>
 <div class="i-mbd" id="m-sw-profil-bd" style="padding:0"></div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-sw-profil">Schließen</button></div>
</div></div>

<!-- Bestzeiten-Popup (aus Schwimmer-Profil) -->
<div id="m-sw-bz" class="i-ov"><div class="i-modal" style="max-width:520px">
 <div class="i-mhd"><span id="m-sw-bz-ttl">Bestzeiten</span><button class="i-mx" data-close="m-sw-bz">&#10005;</button></div>
 <div class="i-mbd" id="m-sw-bz-bd"></div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-sw-bz">Schließen</button></div>
</div></div>

<!-- Bestzeiten-Verlauf als Grafik (9.30.0) -->
<div id="m-bz-verlauf" class="i-ov"><div class="i-modal" style="max-width:820px">
 <div class="i-mhd"><span id="m-bz-verlauf-ttl">Bestzeiten-Verlauf</span><button class="i-mx" data-close="m-bz-verlauf">&#10005;</button></div>
 <div class="i-mbd" id="m-bz-verlauf-bd"></div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-bz-verlauf">Schließen</button></div>
</div></div>

<!-- DSV-Ausschreibung (Format 7/8): Vorschau vor dem Übernehmen -->
<div id="m-dsv7" class="i-ov"><div class="i-modal" style="max-width:760px">
 <div class="i-mhd"><span>DSV-Ausschreibung übernehmen</span><button class="i-mx" data-close="m-dsv7">&#10005;</button></div>
 <div class="i-mbd" id="dsv7-inhalt"></div>
 <div class="i-mft">
  <button class="i-btn i-btn-g" data-close="m-dsv7">Abbrechen</button>
  <button id="dsv7-uebernehmen" class="i-btn i-btn-p">Übernehmen</button>
 </div>
</div></div>

<!-- Wettkampf anlegen/bearbeiten -->
<div id="m-wkedit" class="i-ov"><div class="i-modal" style="max-width:620px">
 <div class="i-mhd"><span id="mwke-ttl">Wettkampf anlegen</span><button class="i-mx" data-close="m-wkedit">&#10005;</button></div>
 <div class="i-mbd">
  <input type="hidden" id="mwke-id">
  <div class="mwke-dsv7">
   <label class="i-lbl" for="mwke-dsv7">DSV-Ausschreibung <span class="i-lbl-hint" style="display:inline">(optional, Datei .dsv7, .dsv8 oder gepackt .dsv8z — füllt die Felder und die Wettkampfliste der Meldung)</span></label>
   <?php /* Ohne accept: iPhone/iPad graut unbekannte Endungen wie .dsv8 sonst aus. Der Server prüft jede Datei. */ ?>
   <input type="file" id="mwke-dsv7" class="i-ctl" data-no-save>
   <div id="mwke-dsv7-gesp"></div>
   <div id="mwke-dsv7-info"></div>
  </div>
  <label class="i-lbl">Name *</label>
  <input type="text" id="mwke-name" class="i-ctl" placeholder="z.B. Stadtmeisterschaften 2026">
  <label class="i-lbl">Ort *</label>
  <input type="text" id="mwke-ort" class="i-ctl" placeholder="z.B. Stadtbad Mannheim">
  <div class="i-row">
   <div class="i-f"><label class="i-lbl">Datum von *</label><input type="date" id="mwke-von" class="i-ctl"></div>
   <div class="i-f"><label class="i-lbl">Datum bis *</label><input type="date" id="mwke-bis" class="i-ctl"></div>
  </div>
  <label class="i-lbl" for="mwke-meldeschluss">Meldeschluss <span class="i-lbl-hint" style="display:inline">(optional)</span></label>
  <input type="datetime-local" id="mwke-meldeschluss" class="i-ctl">
  <label class="i-lbl">Teilnehmende Mannschaften *</label>
  <div id="mwke-mann" style="display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid rgba(255,255,255,0.15);border-radius:6px;background:rgba(255,255,255,0.05);min-height:44px"></div>
  <label class="i-lbl" style="margin-top:12px">Abschnitte pro Tag *</label>
  <div class="i-muted" style="font-size:11px;margin-bottom:6px">Geplante Anzahl Abschnitte pro Wettkampftag (z.B. 2 = Vormittag + Nachmittag).</div>
  <div id="mwke-tage"></div>

  <!-- Dokumente, Freigabe und Erinnerungsadressen: erst sichtbar, sobald der
       Wettkampf angelegt ist (brauchen eine ID). Bei Neuanlage erscheint
       dieser Block direkt nach dem ersten Speichern. -->
  <div id="mwke-erw" style="display:none">

   <div class="mwke-trenner">Dokumente</div>
   <div class="i-muted" style="font-size:11px;margin-bottom:10px">Nur PDF, maximal 10&nbsp;MB. Jedes hier hochgeladene Dokument wird auf der öffentlichen Übersichtsseite verlinkt, sobald der Wettkampf freigegeben ist.</div>
   <div id="mwke-dok-ausschreibung" class="mwke-dok" data-typ="ausschreibung" data-label="Ausschreibung *"></div>
   <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13px;margin:2px 0 12px">
    <input type="checkbox" id="mwke-ohne-ausschreibung" style="width:16px;height:16px;accent-color:#5b94ff;flex-shrink:0;margin-top:2px">
    <span>Zu diesem Wettkampf gibt es keine Ausschreibung
     <span class="i-muted" style="display:block;font-size:11px">Dann ist sie keine Pflicht und die Freigabe geht auch ohne sie.</span>
    </span>
   </label>
   <div id="mwke-dok-meldeergebnis" class="mwke-dok" data-typ="meldeergebnis" data-label="Meldeergebnis"></div>
   <div id="mwke-dok-protokoll" class="mwke-dok" data-typ="protokoll" data-label="Protokoll"></div>

   <div class="mwke-trenner">Links</div>
   <div class="i-muted" style="font-size:11px;margin-bottom:10px">Für Unterlagen, die nicht als PDF vorliegen, sondern im Netz stehen (z.&nbsp;B. Ausschreibung im Verbandsportal, Livetiming, Ergebnisdienst). Der Name, den du vergibst, steht später auf dem Knopf — direkt neben Ausschreibung, Meldeergebnis und Protokoll.</div>
   <div id="mwke-link-liste"></div>
   <button type="button" id="mwke-link-neu" class="i-btn i-btn-g i-btn-sm" style="margin-bottom:4px">+ Link hinzufügen</button>

   <div class="mwke-trenner">Erinnerungs-E-Mails</div>
   <div class="i-muted" style="font-size:11px;margin-bottom:8px">Die Empfänger der automatischen Erinnerungen (3&nbsp;Tage vor Beginn: Meldeergebnis hochladen, 1&nbsp;Tag nach Ende: Protokoll hochladen) werden zentral unter <strong>Admin&nbsp;→&nbsp;Mails</strong> gepflegt und gelten für alle Wettkämpfe.</div>

   <!-- Nur sichtbar für Nutzer mit dem Freigabe-Recht (LSV07I.access.can_wk_approve) -->
   <div id="mwke-freigabe-block" style="display:none">
    <div class="mwke-trenner">Freigabe</div>
    <div id="mwke-freigabe-status" class="i-notice" style="margin-bottom:10px"></div>
    <button type="button" id="mwke-freigeben" class="i-btn i-btn-p" style="width:100%">Jetzt freigeben</button>
    <button type="button" id="mwke-unapprove" class="i-btn i-btn-r" style="width:100%;display:none">Freigabe zurückziehen</button>
   </div>
  </div>
 </div>
 <div class="i-mft">
  <?php if($cA||$cSW):?><button id="mwke-del" class="i-btn i-btn-r" style="margin-right:auto;display:none">Löschen</button><?php endif;?>
  <button class="i-btn i-btn-r" data-close="m-wkedit">Abbrechen</button>
  <button id="mwke-save" class="i-btn i-btn-p">Speichern</button>
 </div>
</div></div>

<!-- Offene Wettkampftage (für manuelles Nachtragen in der Abrechnung) -->
<div id="m-wkoffen" class="i-ov"><div class="i-modal" style="max-width:620px">
 <div class="i-mhd"><span>Wettkampftag hinzufügen</span><button class="i-mx" data-close="m-wkoffen">&#10005;</button></div>
 <div class="i-mbd">
  <div class="i-muted" style="font-size:12px;margin-bottom:8px">Wählen Sie Wettkampftage aus, die Sie Ihrer Abrechnung nachträglich hinzufügen möchten.</div>
  <div id="mwko-liste"><div class="i-laedt i-spin">Wird geladen…</div></div>
 </div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-wkoffen">Schließen</button></div>
</div></div>

<!-- Archiv der älteren Atteste einer Person. Angehängt ist immer nur das
     neueste; hier stehen die abgelösten. -->
<?php if($T('sw_attest')):?>
<div id="m-attv-archiv" class="i-ov"><div class="i-modal" style="max-width:640px">
 <div class="i-mhd"><span id="m-attv-archiv-ttl">Archiv</span><button class="i-mx" data-close="m-attv-archiv">&#10005;</button></div>
 <div class="i-mbd" id="attv-archiv-inhalt"><div class="i-laedt i-spin">Wird geladen…</div></div>
 <div class="i-mft"><button class="i-btn i-btn-r" data-close="m-attv-archiv">Schließen</button></div>
</div></div>
<?php endif;?>

<!-- Meldeliste aus einer Datei übernehmen. Erwartet wird die Datei, die der
     Excel-Export erzeugt — Wettkampf und Mannschaft werden hier gewählt,
     weil in der Datei nur ihre Namen stehen. Die Zeilen landen in der
     Meldetabelle und werden dort wie immer von Hand gespeichert; ein Import
     ersetzt also keine abgegebene Meldung, ohne dass jemand hinsieht. -->
<?php if($T('sw_meld')):?>
<div id="m-meld-imp" class="i-ov"><div class="i-modal" style="max-width:720px">
 <div class="i-mhd"><span>Meldung hochladen</span><button class="i-mx" data-close="m-meld-imp">&#10005;</button></div>
 <div class="i-mbd">
  <label class="i-lbl" for="mimp-wk">Wettkampf</label>
  <select id="mimp-wk" class="i-ctl" data-no-save><option value="">Wettkampf wählen…</option></select>
  <label class="i-lbl" for="mimp-mann">Mannschaft</label>
  <select id="mimp-mann" class="i-ctl" data-no-save><option value="">Mannschaft wählen…</option></select>
  <label class="i-lbl" style="margin-top:12px">Datei</label>
  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
   <label class="i-btn i-btn-g" style="cursor:pointer;margin:0">
    Excel- oder CSV-Datei wählen
    <input type="file" id="mimp-datei" accept=".xlsx,.xlsm,.xls,.csv" style="display:none">
   </label>
   <span id="mimp-dateiname" class="i-muted" style="font-size:12px"></span>
  </div>
  <div class="i-lbl-hint" style="margin-top:8px">Spalten wie im Excel-Export: Schwimmer/in, Jahrgang, Attest&nbsp;bis, Abschnitt, WettkampfNr., Strecke, Meldezeit. Eine Zeile mit „Staffel" als Name wird als Staffel übernommen.</div>
  <div id="mimp-ergebnis" style="margin-top:14px"></div>
 </div>
 <div class="i-mft">
  <button class="i-btn i-btn-r" data-close="m-meld-imp">Abbrechen</button>
  <button id="mimp-uebernehmen" class="i-btn i-btn-p" disabled>Übernehmen</button>
 </div>
</div></div>
<?php endif;?>
</div><!-- /root -->
