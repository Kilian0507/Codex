<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_OD_Tabellen (seit 9.28.0)
 * --------------------------------
 * Speicherort „OneDrive": Die Daten des internen Bereichs liegen nicht in
 * der Datenbank des Webservers, sondern verschlüsselt in der SharePoint-
 * Bibliothek des Vereins. In der Datenbank bleibt nur der leere Aufbau
 * der Tabellen.
 *
 * So läuft eine Anfrage:
 *   1. Greift eine SQL-Abfrage auf eine Tabelle des Plugins zu, lädt diese
 *      Schicht die Tabelle aus OneDrive in eine TEMPORÄRE Tabelle gleichen
 *      Namens. MySQL/MariaDB verdeckt damit die leere echte Tabelle — der
 *      ganze übrige Code bleibt unverändert. Temporäre Tabellen gehören
 *      nur dieser Verbindung und verschwinden am Ende der Anfrage.
 *   2. Beim ersten Schreiben wartet die Anfrage auf die Schreibsperre
 *      (Warteschlange: immer nur eine schreibende Anfrage zur Zeit) und
 *      prüft, ob eine geladene Tabelle inzwischen verändert wurde — dann
 *      wird sie frisch geladen.
 *   3. Am Ende werden geänderte Tabellen verschlüsselt nach OneDrive
 *      geschrieben, jeweils nur, wenn die Version noch dieselbe ist
 *      (If-Match). Erst danach geht die Antwort an den Browser; scheitert
 *      das Speichern, bekommt er eine Fehlermeldung statt „gespeichert".
 *
 * Das Protokoll (lsv07i_log) wird nur angehängt: Jede Anfrage legt ihre
 * neuen Einträge als eigene kleine Datei ab, geladen wird es nur zum Lesen.
 *
 * Ablage: tabellen/<name>.lsvt bzw. teile/<name>/<zeit>-<zufall>.lsvt,
 * Inhalt: gzip-JSON, mit dem Tresor verschlüsselt und an den Pfad gebunden.
 */
class LSV07I_OD_Tabellen {

    const MODUS     = 'lsv07i_speicher';         // 'datenbank' | 'onedrive'
    const VORLAST   = 'lsv07i_od_vorlast';       // Aktion => Tabellen (nur Namen)
    const EXTRA     = [ 'lsv07_gruppen', 'mv_swimmers' ];
    const ANHAENGEN = [ 'lsv07i_log' ];
    const TEILE_AB  = 20;    // ab so vielen Protokoll-Teilen zusammenführen
    const SPERRE_WARTEN = 60;

    private static $an = false;          // Schicht aktiv in dieser Anfrage
    private static $intern = false;      // eigene Abfragen nicht abfangen
    private static $geladen = [];        // name => ['etag','hash','spalten','neu'=>bool]
    private static $schmutzig = [];      // name => true
    private static $angehaengt = [];     // name => true (nur neue Zeilen, nicht geladen)
    private static $schema_geaendert = [];
    private static $sperre = null;
    private static $create = [];
    private static $zweite = null;
    private static $fehler = null;
    private static $aktion = '';
    private static $abgeschlossen = false;
    private static $vorladen_offen = false;
    private static $gelesen = [];        // für den Browser-Speicher: name => etag
    /** >0, solange eine Abfrage über eine Roh-Verbindung läuft (siehe LSV07I_OD_Roh_DB). */
    public static $roh = 0;

    // ── Ein/aus ──────────────────────────────────────────────────────────

    public static function modus() { return get_option( self::MODUS, 'datenbank' ) === 'onedrive' ? 'onedrive' : 'datenbank'; }

    public static function tabelle_erlaubt( $name ) {
        return is_string( $name ) && ( preg_match( '/^lsv07i_[a-z0-9_]{1,50}$/', $name ) || in_array( $name, self::EXTRA, true ) );
    }

    /** Beim Laden des Plugins: im OneDrive-Modus die Abfragen übernehmen. */
    public static function start() {
        if ( self::modus() !== 'onedrive' || ! LSV07I_OD_Graph::eingerichtet() ) return;
        self::einschalten();
        if ( wp_doing_ajax() ) ob_start();
        /* Vor WordPress' eigenem Aufräumen (wp_ob_end_flush_all, Priorität 1
           an „shutdown"): Sonst ist die Antwort schon hinaus, bevor feststeht,
           ob OneDrive gespeichert hat. Die Shutdown-Funktion bleibt als Netz
           (z. B. wenn „shutdown" nie feuert) — doppelt läuft nichts. */
        add_action( 'shutdown', [ __CLASS__, 'beim_ende' ], 0 );
        register_shutdown_function( [ __CLASS__, 'beim_ende' ] );
    }

    /** Für Assistent und Prüfungen: Schicht in dieser Anfrage an. */
    public static function einschalten() {
        if ( self::$an ) return;
        self::$an = true;
        self::$aktion = isset( $_REQUEST['action'] ) ? sanitize_key( (string) $_REQUEST['action'] ) : ( wp_doing_cron() ? 'cron' : 'seite' );
        add_filter( 'query', [ __CLASS__, 'abfangen' ], 1 );
        /* Bringt der Browser ein Kennzeichen mit, wird erst geprüft — ist
           alles unverändert, braucht die Anfrage gar keine Tabelle. */
        if ( class_exists( 'LSV07I_OD_Browser' ) && LSV07I_OD_Browser::mit_kennzeichen() ) self::$vorladen_offen = true;
        else self::vorladen();
    }

    /** Nach der Prüfung des Browser-Kennzeichens: doch vorladen. */
    public static function vorladen_nachholen() {
        if ( ! self::$an || ! self::$vorladen_offen ) return;
        self::$vorladen_offen = false;
        self::vorladen();
    }

    public static function an() { return self::$an; }

    /** Für die Prüfungen: Zustand wie bei einer neuen Anfrage. */
    public static function zuruecksetzen() {
        global $wpdb;
        self::$intern = true;
        foreach ( array_keys( self::$geladen + self::$angehaengt ) as $n ) $wpdb->query( "DROP TEMPORARY TABLE IF EXISTS `{$wpdb->prefix}{$n}`" );
        self::$intern = false;
        self::$geladen = self::$schmutzig = self::$angehaengt = self::$schema_geaendert = self::$gelesen = self::$create = [];
        self::$fehler = null; self::$abgeschlossen = false;
        self::sperre_frei();
        if ( self::$an ) { self::$aktion = isset( $_REQUEST['action'] ) ? sanitize_key( (string) $_REQUEST['action'] ) : 'seite'; self::vorladen(); }
    }

    // ── Pfade und Inhalte ────────────────────────────────────────────────

    public static function rel( $name ) { return 'tabellen/' . $name . '.lsvt'; }
    public static function teile_rel( $name ) { return 'teile/' . $name; }

    public static function packen( $rel, array $daten ) {
        $gz = gzencode( wp_json_encode( $daten ), 6 );
        return $gz === false ? null : LSV07I_Tresor::verschluesseln( $gz, 'lsv07i-od:' . $rel );
    }

    public static function auspacken( $rel, $roh ) {
        $gz = LSV07I_Tresor::entschluesseln( (string) $roh, 'lsv07i-od:' . $rel );
        if ( ! is_string( $gz ) ) return null;
        $j = @gzdecode( $gz );
        $d = is_string( $j ) ? json_decode( $j, true ) : null;
        return is_array( $d ) ? $d : null;
    }

    private static function wert_raus( $v ) {
        if ( $v === null ) return null;
        $v = (string) $v;
        return mb_check_encoding( $v, 'UTF-8' ) ? $v : [ 'b' => base64_encode( $v ) ];
    }
    private static function wert_rein( $v ) {
        if ( is_array( $v ) ) return isset( $v['b'] ) ? (string) base64_decode( (string) $v['b'], true ) : '';
        return $v === null ? null : (string) $v;
    }

    // ── Abfangen ─────────────────────────────────────────────────────────

    /** Welche Tabellen des Plugins nennt diese Abfrage? */
    public static function tabellen_in( $sql ) {
        global $wpdb;
        $p = preg_quote( $wpdb->prefix, '/' );
        if ( ! preg_match_all( '/(?<![A-Za-z0-9_])' . $p . '((?:lsv07i_[a-z0-9_]+)|lsv07_gruppen|mv_swimmers)(?![A-Za-z0-9_])/', $sql, $m ) ) return [];
        return array_values( array_unique( array_filter( $m[1], [ __CLASS__, 'tabelle_erlaubt' ] ) ) );
    }

    public static function abfangen( $sql ) {
        if ( self::$intern || self::$roh > 0 || ! self::$an ) return $sql;
        $t = self::tabellen_in( $sql );
        if ( ! $t ) return $sql;
        $wort = strtoupper( (string) strtok( ltrim( $sql, " \t\n\r(" ), " \t\n\r(" ) );
        if ( in_array( $wort, [ 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN' ], true ) ) return $sql;
        if ( $wort === 'CREATE' ) return $sql;                       // Aufbau der echten Tabelle
        /* Nach einem Fehler erreicht KEINE Abfrage mehr die echten (leeren)
           Tabellen: Lesen gäbe stillschweigend „nichts", Schreiben landete
           auf dem Webserver statt in OneDrive. */
        if ( self::$fehler ) return self::abbruch_sql();
        if ( $wort === 'ALTER' ) { self::aendern( $sql, $t ); return $sql; }
        if ( $wort === 'DROP' ) { self::entfernen( $sql, $t ); return $sql; }
        $schreibt = in_array( $wort, [ 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'TRUNCATE' ], true );
        if ( $schreibt && ! self::sperre_holen() ) return self::abbruch_sql();
        foreach ( $t as $n ) {
            if ( isset( self::$geladen[ $n ] ) ) continue;
            if ( $schreibt && $wort === 'INSERT' && in_array( $n, self::ANHAENGEN, true ) && count( $t ) === 1 ) {
                if ( ! isset( self::$angehaengt[ $n ] ) && ! self::leer_anlegen( $n ) ) return self::abbruch_sql();
                self::$angehaengt[ $n ] = true;
                continue;
            }
            if ( ! self::laden( [ $n ] ) ) return self::abbruch_sql();
        }
        if ( $schreibt ) foreach ( $t as $n ) if ( ! isset( self::$angehaengt[ $n ] ) ) self::$schmutzig[ $n ] = true;
        return $sql;
    }

    /** Nach einem Fehler läuft keine Abfrage auf die (dann leeren) Tabellen mehr. */
    private static function abbruch_sql() { return 'SELECT * FROM (SELECT 1) AS lsv07i_od_fehler WHERE 0 = 1 /* OneDrive nicht erreichbar */'; }

    private static function intern_query( $sql ) {
        global $wpdb;
        $alt = self::$intern; self::$intern = true;
        $r = $wpdb->query( $sql );
        self::$intern = $alt;
        return $r;
    }

    private static function zweite() {
        if ( ! self::$zweite ) self::$zweite = LSV07I_OD_Roh_DB::neu();
        return self::$zweite;
    }

    /** ALTER: auch auf die echte Tabelle (zweite Verbindung sieht die temporäre nicht). */
    private static function aendern( $sql, array $t ) {
        foreach ( $t as $n ) {
            unset( self::$create[ $n ] );            // Aufbau neu lesen — auch wenn die Tabelle erst später geladen wird
            if ( ! isset( self::$geladen[ $n ] ) && ! isset( self::$angehaengt[ $n ] ) ) continue;
            self::zweite()->query( $sql );
            self::$schmutzig[ $n ] = true; self::$schema_geaendert[ $n ] = true;
        }
    }

    private static function entfernen( $sql, array $t ) {
        foreach ( $t as $n ) {
            unset( self::$create[ $n ] );
            if ( isset( self::$geladen[ $n ] ) || isset( self::$angehaengt[ $n ] ) ) {
                self::zweite()->query( $sql );
                unset( self::$geladen[ $n ], self::$angehaengt[ $n ], self::$schmutzig[ $n ] );
            }
            if ( self::sperre_holen() ) LSV07I_OD_Graph::loeschen( self::rel( $n ) );
        }
    }

    // ── Laden ────────────────────────────────────────────────────────────

    private static function create_sql( $n ) {
        global $wpdb;
        if ( isset( self::$create[ $n ] ) ) return self::$create[ $n ];
        $alt = self::$intern; self::$intern = true;
        $row = $wpdb->get_row( "SHOW CREATE TABLE `{$wpdb->prefix}{$n}`", ARRAY_N );
        self::$intern = $alt;
        if ( ! $row ) return null;
        return self::$create[ $n ] = preg_replace( '/^CREATE TABLE /', 'CREATE TEMPORARY TABLE ', $row[1], 1 );
    }

    private static function leer_anlegen( $n ) {
        $c = self::create_sql( $n );
        if ( ! $c ) return self::fehler( 'Tabelle ' . $n . ' fehlt in der Datenbank.' );
        return self::intern_query( $c ) !== false || self::fehler( 'Tabelle ' . $n . ' ließ sich nicht anlegen.' );
    }

    /** Tabellen aus OneDrive in temporäre Tabellen laden (mehrere parallel). */
    private static function laden( array $namen ) {
        $namen = array_values( array_filter( $namen, fn( $n ) => ! isset( self::$geladen[ $n ] ) ) );
        if ( ! $namen ) return true;
        $normal = array_values( array_diff( $namen, self::ANHAENGEN ) );
        $anh    = array_values( array_intersect( $namen, self::ANHAENGEN ) );
        $inhalte = [];
        if ( $normal ) {
            $r = LSV07I_OD_Graph::lesen_viele( array_map( [ __CLASS__, 'rel' ], $normal ) );
            if ( $r === false ) return self::fehler( 'OneDrive ist nicht erreichbar: ' . LSV07I_OD_Graph::$fehler );
            foreach ( $normal as $n ) $inhalte[ $n ] = $r[ self::rel( $n ) ] ?? null;
        }
        foreach ( $normal as $n ) {
            $datei = $inhalte[ $n ];
            $daten = null;
            if ( $datei ) {
                $daten = self::auspacken( self::rel( $n ), $datei['inhalt'] );
                if ( $daten === null ) return self::fehler( 'Die Tabelle ' . $n . ' in OneDrive lässt sich nicht entschlüsseln (anderer Tresor-Schlüssel?).' );
            }
            if ( ! self::fuellen( $n, $daten ? [ $daten ] : [ ], $datei ? $datei['etag'] : '' ) ) return false;
        }
        foreach ( $anh as $n ) {
            $liste = LSV07I_OD_Graph::liste( self::teile_rel( $n ) );
            if ( $liste === false ) return self::fehler( 'OneDrive ist nicht erreichbar: ' . LSV07I_OD_Graph::$fehler );
            $rels = [];
            foreach ( (array) $liste as $name => $info ) if ( ! $info['ordner'] && substr( $name, -5 ) === '.lsvt' ) $rels[] = self::teile_rel( $n ) . '/' . $name;
            sort( $rels );
            $teile = [];
            if ( $rels ) {
                $r = LSV07I_OD_Graph::lesen_viele( $rels );
                if ( $r === false ) return self::fehler( 'OneDrive ist nicht erreichbar: ' . LSV07I_OD_Graph::$fehler );
                $ersetzt = [];
                foreach ( $rels as $rel ) {
                    if ( ! $r[ $rel ] ) continue;
                    $d = self::auspacken( $rel, $r[ $rel ]['inhalt'] );
                    if ( $d === null ) return self::fehler( 'Ein Teil von ' . $n . ' lässt sich nicht entschlüsseln.' );
                    foreach ( (array) ( $d['ersetzt'] ?? [] ) as $x ) $ersetzt[ (string) $x ] = true;
                    $teile[ basename( $rel ) ] = $d;
                }
                /* Bricht ein Zusammenführen zwischen Schreiben und Löschen ab,
                   stehen die alten Teile noch da — sie stecken aber schon in der
                   Gesamtdatei und dürfen nicht doppelt zählen. */
                $teile = array_values( array_diff_key( $teile, $ersetzt ) );
            }
            $neu = isset( self::$angehaengt[ $n ] );
            if ( ! self::fuellen( $n, $teile, implode( ',', $rels ), $neu ) ) return false;
            self::$geladen[ $n ]['teile'] = $rels;
        }
        return true;
    }

    /** Temporäre Tabelle anlegen und mit den Zeilen aus einer oder mehreren Dateien füllen. */
    private static function fuellen( $n, array $dateien, $etag, $schon_da = false ) {
        global $wpdb;
        $t = $wpdb->prefix . $n;
        if ( ! $schon_da ) {
            if ( ! self::leer_anlegen( $n ) ) return false;
        } else {
            // Angehängte Zeilen dieser Anfrage zur Seite legen, dann alles laden und wieder dazu
            self::intern_query( "CREATE TEMPORARY TABLE `{$t}__neu` AS SELECT * FROM `$t`" );
            self::intern_query( "TRUNCATE TABLE `$t`" );
        }
        $alt = self::$intern; self::$intern = true;
        $spalten_jetzt = $wpdb->get_col( "SHOW COLUMNS FROM `$t`" );
        /* Anhänge-Tabellen (Protokoll): Die Teile wurden unabhängig voneinander
           geschrieben, ihre IDs können sich überschneiden. Die ID wird beim
           Zusammenführen neu vergeben — auf Protokoll-IDs verweist nichts. */
        if ( in_array( $n, self::ANHAENGEN, true ) ) {
            foreach ( (array) $wpdb->get_results( "SHOW COLUMNS FROM `$t`", ARRAY_A ) as $c ) {
                if ( stripos( (string) $c['Extra'], 'auto_increment' ) !== false ) $spalten_jetzt = array_values( array_diff( $spalten_jetzt, [ $c['Field'] ] ) );
            }
        }
        self::$intern = $alt;
        if ( in_array( $n, self::ANHAENGEN, true ) ) $dateien = self::anhang_ordnen( $dateien );
        $next = 0;
        foreach ( $dateien as $d ) {
            $sp = is_array( $d['spalten'] ?? null ) ? $d['spalten'] : [];
            $idx = [];
            foreach ( $sp as $i => $c ) if ( in_array( $c, $spalten_jetzt, true ) ) $idx[ $i ] = $c;
            if ( ! $idx ) continue;
            $liste = '`' . implode( '`,`', $idx ) . '`';
            $werte = [];
            foreach ( (array) ( $d['zeilen'] ?? [] ) as $z ) {
                $w = [];
                foreach ( $idx as $i => $c ) { $v = self::wert_rein( $z[ $i ] ?? null ); $w[] = $v === null ? 'NULL' : "'" . $wpdb->_real_escape( $v ) . "'"; }
                $werte[] = '(' . implode( ',', $w ) . ')';
                if ( count( $werte ) >= 400 ) { if ( self::intern_query( "INSERT INTO `$t` ($liste) VALUES " . implode( ',', $werte ) ) === false ) return self::fehler( 'Zeilen von ' . $n . ' ließen sich nicht laden: ' . $wpdb->last_error ); $werte = []; }
            }
            if ( $werte && self::intern_query( "INSERT INTO `$t` ($liste) VALUES " . implode( ',', $werte ) ) === false ) return self::fehler( 'Zeilen von ' . $n . ' ließen sich nicht laden: ' . $wpdb->last_error );
            $next = max( $next, (int) ( $d['next_id'] ?? 0 ) );
        }
        if ( $schon_da ) {
            self::intern_query( "INSERT INTO `$t` SELECT * FROM `{$t}__neu`" );
            self::intern_query( "DROP TEMPORARY TABLE `{$t}__neu`" );
            unset( self::$angehaengt[ $n ] );
            self::$schmutzig[ $n ] = true;        // mit den neuen Zeilen ganz neu schreiben
        }
        if ( $next > 0 ) self::intern_query( "ALTER TABLE `$t` AUTO_INCREMENT = " . (int) $next );
        self::$geladen[ $n ] = [ 'etag' => $etag, 'hash' => self::inhalt_hash( $n ), 'teile' => [], 'next' => $next ];
        self::$gelesen[ $n ] = $etag;
        return true;
    }

    /**
     * Protokoll-Teile in zeitlicher Reihenfolge: Die IDs werden beim
     * Zusammenführen der Reihe nach vergeben — ohne Sortierung bekämen ältere
     * Einträge (aus einer Gesamtdatei) höhere IDs als neuere, und die Liste
     * stünde durcheinander. Gleiche Zeit: Reihenfolge der Teile, dann der Zeilen.
     */
    public static function anhang_ordnen( array $dateien ) {
        $dateien = array_values( $dateien );
        if ( count( $dateien ) < 2 ) return $dateien;
        $reihen = [];
        foreach ( $dateien as $pi => $d ) {
            $dateien[ $pi ]['zeilen'] = array_values( (array) ( $d['zeilen'] ?? [] ) );
            $iz = array_search( 'zeitpunkt', (array) ( $d['spalten'] ?? [] ), true );
            foreach ( $dateien[ $pi ]['zeilen'] as $ri => $z ) $reihen[] = [ $iz === false ? '' : (string) ( $z[ $iz ] ?? '' ), $pi, $ri ];
        }
        usort( $reihen, fn( $a, $b ) => $a <=> $b );
        $aus = []; $cur = null; $curpi = -1;
        foreach ( $reihen as [ , $pi, $ri ] ) {
            if ( $pi !== $curpi ) {
                if ( $cur ) $aus[] = $cur;
                $curpi = $pi;
                $cur = [ 'spalten' => $dateien[ $pi ]['spalten'] ?? [], 'zeilen' => [], 'next_id' => (int) ( $dateien[ $pi ]['next_id'] ?? 0 ) ];
            }
            $cur['zeilen'][] = $dateien[ $pi ]['zeilen'][ $ri ];
        }
        if ( $cur ) $aus[] = $cur;
        return $aus;
    }

    private static function inhalt_hash( $n ) {
        global $wpdb;
        $alt = self::$intern; self::$intern = true;
        $r = $wpdb->get_row( "CHECKSUM TABLE `{$wpdb->prefix}{$n}`", ARRAY_N );
        $c = $wpdb->get_var( "SELECT COUNT(*) FROM `{$wpdb->prefix}{$n}`" );
        self::$intern = $alt;
        return ( $r[1] ?? '' ) . ':' . $c;
    }

    /** Vorab laden, was diese Aktion beim letzten Mal brauchte — parallel. */
    private static function vorladen() {
        $m = get_option( self::VORLAST, [] );
        $l = is_array( $m ) && isset( $m[ self::$aktion ] ) ? array_values( array_filter( (array) $m[ self::$aktion ], [ __CLASS__, 'tabelle_erlaubt' ] ) ) : [];
        $l = array_values( array_diff( $l, self::ANHAENGEN ) );
        if ( $l ) {
            global $wpdb;
            $da = [];
            $alt = self::$intern; self::$intern = true;
            foreach ( $l as $n ) if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . $n ) ) ) ) $da[] = $n;
            self::$intern = $alt;
            self::laden( $da );
        }
    }

    // ── Schreibsperre ────────────────────────────────────────────────────

    private static function sperre_holen() {
        if ( self::$sperre ) return true;
        $f = trailingslashit( sys_get_temp_dir() ) . 'lsv07i-od-' . md5( (string) ( LSV07I_OD_Graph::konfig()['site_id'] ?? '' ) . ABSPATH ) . '.lock';
        $fh = @fopen( $f, 'c' );
        if ( ! $fh ) return self::fehler( 'Die Schreibsperre ließ sich nicht anlegen.' );
        $bis = time() + self::SPERRE_WARTEN;
        while ( ! flock( $fh, LOCK_EX | LOCK_NB ) ) {
            if ( time() > $bis ) { fclose( $fh ); return self::fehler( 'Gerade speichern viele gleichzeitig. Bitte gleich noch einmal versuchen.' ); }
            usleep( 100000 );
        }
        self::$sperre = $fh;
        // Hat sich eine geladene Tabelle inzwischen geändert? Dann frisch laden.
        $normal = array_values( array_diff( array_keys( self::$geladen ), self::ANHAENGEN ) );
        if ( $normal ) {
            $mm = LSV07I_OD_Graph::meta_viele( array_map( [ __CLASS__, 'rel' ], $normal ) );
            if ( $mm === false ) return self::fehler( 'OneDrive ist nicht erreichbar: ' . LSV07I_OD_Graph::$fehler );
            $neu = [];
            foreach ( $normal as $n ) {
                $e = $mm[ self::rel( $n ) ]['etag'] ?? '';
                if ( $e !== self::$geladen[ $n ]['etag'] ) $neu[] = $n;
            }
            foreach ( $neu as $n ) { self::intern_query( "DROP TEMPORARY TABLE IF EXISTS `" . $GLOBALS['wpdb']->prefix . $n . "`" ); unset( self::$geladen[ $n ] ); }
            if ( $neu && ! self::laden( $neu ) ) return false;
        }
        return true;
    }

    private static function sperre_frei() {
        if ( self::$sperre ) { flock( self::$sperre, LOCK_UN ); fclose( self::$sperre ); self::$sperre = null; }
    }

    private static function fehler( $text ) {
        if ( ! self::$fehler ) self::$fehler = $text;
        return false;
    }

    public static function letzter_fehler() { return self::$fehler; }

    // ── Abschluss ────────────────────────────────────────────────────────

    /** Zeilen einer temporären Tabelle für die Ablage. */
    private static function auslesen( $n ) {
        global $wpdb;
        $t = $wpdb->prefix . $n;
        $alt = self::$intern; self::$intern = true;
        $sp = $wpdb->get_col( "SHOW COLUMNS FROM `$t`" );
        $pk = $wpdb->get_col( "SHOW KEYS FROM `$t` WHERE Key_name = 'PRIMARY'", 4 );
        $ord = $pk ? ' ORDER BY `' . implode( '`,`', $pk ) . '`' : '';
        $rows = $wpdb->get_results( "SELECT * FROM `$t`$ord", ARRAY_N );
        /* Zähler für neue IDs: temporäre Tabellen stehen nicht im
           information_schema — also grösste ID + 1, aber nie kleiner als
           beim Laden (sonst käme eine gelöschte ID wieder). */
        $ai = 0;
        foreach ( (array) $wpdb->get_results( "SHOW COLUMNS FROM `$t`", ARRAY_A ) as $c ) {
            if ( stripos( (string) $c['Extra'], 'auto_increment' ) !== false ) { $ai = (int) $wpdb->get_var( "SELECT MAX(`" . $c['Field'] . "`) FROM `$t`" ) + 1; break; }
        }
        $ai = max( $ai, (int) ( self::$geladen[ $n ]['next'] ?? 0 ) );
        self::$intern = $alt;
        $z = [];
        foreach ( (array) $rows as $r ) $z[] = array_map( [ __CLASS__, 'wert_raus' ], $r );
        return [ 'v' => 1, 'spalten' => $sp, 'zeilen' => $z, 'next_id' => (int) $ai ];
    }

    /**
     * Änderungen nach OneDrive schreiben. true, oder WP_Error — dann ist
     * (mindestens) eine Änderung NICHT gespeichert.
     */
    public static function abschliessen() {
        if ( self::$abgeschlossen ) return self::$fehler ? new WP_Error( 'onedrive', self::$fehler ) : true;
        self::$abgeschlossen = true;
        try {
            if ( self::$fehler ) return new WP_Error( 'onedrive', self::$fehler );
            global $wpdb;
            // Neue Protokoll-Zeilen: je Anfrage eine eigene Datei, ohne Konflikt
            foreach ( array_keys( self::$angehaengt ) as $n ) {
                $d = self::auslesen( $n );
                if ( ! $d['zeilen'] ) continue;
                $rel = self::teile_rel( $n ) . '/' . gmdate( 'YmdHis' ) . '-' . bin2hex( random_bytes( 6 ) ) . '.lsvt';
                $ct = self::packen( $rel, $d );
                if ( $ct === null || ! self::schreiben_mit_wdh( $rel, $ct, '*' ) ) return new WP_Error( 'onedrive', 'Das Protokoll ließ sich nicht in OneDrive speichern: ' . LSV07I_OD_Graph::$fehler );
            }
            foreach ( array_keys( self::$schmutzig ) as $n ) {
                if ( ! isset( self::$geladen[ $n ] ) ) continue;
                if ( empty( self::$schema_geaendert[ $n ] ) && self::inhalt_hash( $n ) === self::$geladen[ $n ]['hash'] ) continue;
                $d = self::auslesen( $n );
                if ( in_array( $n, self::ANHAENGEN, true ) ) {
                    // Ganz neu schreiben: eine Datei mit allem, dann die alten Teile weg
                    $rel = self::teile_rel( $n ) . '/' . gmdate( 'YmdHis' ) . '-gesamt-' . bin2hex( random_bytes( 6 ) ) . '.lsvt';
                    $d['ersetzt'] = array_map( 'basename', (array) self::$geladen[ $n ]['teile'] );
                    $ct = self::packen( $rel, $d );
                    if ( $ct === null || ! self::schreiben_mit_wdh( $rel, $ct, '*' ) ) return new WP_Error( 'onedrive', 'Speichern in OneDrive fehlgeschlagen: ' . LSV07I_OD_Graph::$fehler );
                    foreach ( (array) self::$geladen[ $n ]['teile'] as $alt ) LSV07I_OD_Graph::loeschen( $alt );
                    continue;
                }
                $ct = self::packen( self::rel( $n ), $d );
                if ( $ct === null ) return new WP_Error( 'onedrive', 'Verschlüsseln fehlgeschlagen (Tresor).' );
                $e = self::$geladen[ $n ]['etag'];
                $r = self::schreiben_mit_wdh( self::rel( $n ), $ct, $e === '' ? '*' : $e );
                if ( $r === 'konflikt' ) return new WP_Error( 'konflikt', 'Jemand anderes hat gleichzeitig gespeichert. Bitte die Seite neu laden und die Änderung noch einmal machen.' );
                if ( ! $r ) return new WP_Error( 'onedrive', 'Speichern in OneDrive fehlgeschlagen: ' . LSV07I_OD_Graph::$fehler );
                self::$geladen[ $n ]['etag'] = $r;
            }
            self::vorlast_merken();
            return true;
        } finally {
            self::sperre_frei();
        }
    }

    /**
     * Protokoll-Teile zu einer Datei zusammenführen (stündlich): jede Anfrage,
     * die etwas protokolliert, legt eine kleine Datei an — ohne Zusammenführen
     * würden es immer mehr und das Laden immer langsamer.
     */
    public static function teile_zusammen( $ab = self::TEILE_AB ) {
        if ( ! self::$an ) return false;
        $gemacht = false;
        foreach ( self::ANHAENGEN as $n ) {
            $l = LSV07I_OD_Graph::liste( self::teile_rel( $n ) );
            if ( ! is_array( $l ) || count( $l ) < $ab ) continue;
            if ( ! self::sperre_holen() ) return false;
            if ( isset( self::$angehaengt[ $n ] ) ) continue;    // eigene neue Zeilen: beim nächsten Mal
            /* Schon geladen? Dann bleibt es dabei: Teile, die seitdem dazukamen,
               stehen nicht in der Gesamtdatei, werden aber auch nicht gelöscht. */
            if ( ! isset( self::$geladen[ $n ] ) && ! self::laden( [ $n ] ) ) return false;
            self::$schmutzig[ $n ] = true; self::$schema_geaendert[ $n ] = true;
            $gemacht = true;
        }
        return $gemacht;
    }

    private static function schreiben_mit_wdh( $rel, $ct, $wenn ) {
        for ( $i = 0; $i < 3; $i++ ) {
            $r = LSV07I_OD_Graph::schreiben( $rel, $ct, $wenn );
            if ( $r === 'konflikt' ) return 'konflikt';
            if ( $r ) return $r;
            usleep( 300000 * ( $i + 1 ) );
        }
        return null;
    }

    /** Merken, welche Tabellen diese Aktion braucht (nur Namen), fürs Vorabladen. */
    private static function vorlast_merken() {
        $namen = array_values( array_diff( array_keys( self::$geladen ), self::ANHAENGEN ) );
        sort( $namen );
        $m = get_option( self::VORLAST, [] );
        if ( ! is_array( $m ) ) $m = [];
        if ( ( $m[ self::$aktion ] ?? null ) === $namen ) return;
        $m[ self::$aktion ] = $namen;
        if ( count( $m ) > 300 ) $m = array_slice( $m, -300, null, true );
        self::$intern = true;
        update_option( self::VORLAST, $m, false );
        self::$intern = false;
    }

    /** Am Ende der Anfrage: speichern, und wenn das scheitert, die Antwort ersetzen. */
    public static function beim_ende() {
        static $fertig = false;
        if ( $fertig ) return;
        $fertig = true;
        $r = self::abschliessen();
        if ( $r === true ) {
            if ( wp_doing_ajax() && ob_get_level() ) {
                if ( ! headers_sent() && class_exists( 'LSV07I_OD_Browser' ) ) {
                    $k = LSV07I_OD_Browser::kennzeichen( ob_get_contents() );
                    if ( $k !== '' ) header( LSV07I_OD_Browser::KOPF . ': ' . $k );
                }
                @ob_end_flush();
            }
            return;
        }
        if ( class_exists( 'LSV07I_Log' ) ) error_log( 'LSV07-Intern OneDrive: ' . $r->get_error_message() );
        if ( wp_doing_ajax() && ob_get_level() ) {
            while ( ob_get_level() ) @ob_end_clean();
            if ( ! headers_sent() ) { status_header( $r->get_error_code() === 'konflikt' ? 409 : 503 ); header( 'Content-Type: application/json; charset=utf-8' ); }
            echo wp_json_encode( [ 'success' => false, 'data' => [ 'message' => $r->get_error_message() . ' Die Änderung wurde NICHT gespeichert.' ] ] );
        }
    }

    /**
     * Für den Browser-Speicher: die in dieser Anfrage gelesenen Tabellen
     * mit ihrem Stand (eTag) — oder null, wenn die Anfrage etwas geändert
     * oder protokolliert hat oder ein Fehler auftrat.
     */
    public static function gelesen_stand() {
        if ( ! self::$an || self::$schmutzig || self::$angehaengt || self::$fehler || self::$schema_geaendert ) return null;
        $g = self::$gelesen; ksort( $g );
        return $g ?: null;
    }

    /** Der jetzige Stand (eTag) dieser Tabellen in OneDrive — wie beim Laden gebildet. false bei Fehler. */
    public static function stand_von( array $namen ) {
        $namen = array_values( array_unique( array_filter( $namen, [ __CLASS__, 'tabelle_erlaubt' ] ) ) );
        if ( ! $namen ) return false;
        $aus = [];
        $normal = array_values( array_diff( $namen, self::ANHAENGEN ) );
        if ( $normal ) {
            $mm = LSV07I_OD_Graph::meta_viele( array_map( [ __CLASS__, 'rel' ], $normal ) );
            if ( $mm === false ) return false;
            foreach ( $normal as $n ) $aus[ $n ] = (string) ( $mm[ self::rel( $n ) ]['etag'] ?? '' );
        }
        foreach ( array_intersect( $namen, self::ANHAENGEN ) as $n ) {
            $l = LSV07I_OD_Graph::liste( self::teile_rel( $n ) );
            if ( $l === false ) return false;
            $rels = [];
            foreach ( (array) $l as $name => $info ) if ( ! $info['ordner'] && substr( $name, -5 ) === '.lsvt' ) $rels[] = self::teile_rel( $n ) . '/' . $name;
            sort( $rels );
            $aus[ $n ] = implode( ',', $rels );
        }
        return $aus;
    }
}

/**
 * Eine zweite Datenbank-Verbindung, an der Tabellen-Schicht vorbei: Sie
 * sieht die echten (im OneDrive-Betrieb leeren) Tabellen. WordPress gibt
 * JEDE Abfrage jeder wpdb-Verbindung durch den Filter „query" — darum
 * meldet sich diese Klasse dort ab, solange sie fragt.
 */
class LSV07I_OD_Roh_DB extends wpdb {
    public static function neu() {
        $db = new self( DB_USER, DB_PASSWORD, DB_NAME, DB_HOST );
        $db->set_prefix( $GLOBALS['wpdb']->prefix );
        return $db;
    }
    public function query( $query ) {
        LSV07I_OD_Tabellen::$roh++;
        try { return parent::query( $query ); } finally { LSV07I_OD_Tabellen::$roh--; }
    }
}
