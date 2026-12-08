<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_OD_Umzug (seit 9.28.0)
 * -----------------------------
 * Der Umzug-Assistent: Verbindung einrichten und testen → alles nach
 * OneDrive kopieren → Kopie prüfen → umschalten → Webserver leeren. Bis
 * zum Leeren (und auch danach) gibt es den Rückweg: alles aus OneDrive
 * zurück in die Datenbank kopieren und wieder umschalten.
 *
 * Während Kopieren und Zurückkopieren steht der interne Bereich auf
 * „Wartung": Andere Anfragen werden abgewiesen, damit nichts zwischen
 * Kopie und Umschalten verloren geht.
 *
 * Alles nur für die WordPress-Administration; Umschalten, Zurück und
 * Leeren nur nach erneuter Eingabe des eigenen Passworts.
 */
class LSV07I_OD_Umzug {

    const STAND   = 'lsv07i_od_umzug';
    const WARTUNG = 'lsv07i_wartung';
    const FEHL_MAX = 5;
    const ZEIT    = 20;      // Sekunden je Schritt

    public static function init() {
        foreach ( [ 'status', 'verbinden', 'kopieren', 'pruefen', 'umschalten', 'zurueck', 'leeren', 'wartung_aus' ] as $a ) {
            add_action( 'wp_ajax_lsv07i_od_' . $a, [ __CLASS__, $a ] );
        }
        add_action( 'admin_init', [ __CLASS__, 'wartung_pruefen' ], 0 );
    }

    // ── Wartung ──────────────────────────────────────────────────────────

    /** Während des Umzugs: alle anderen Anfragen des Bereichs abweisen. */
    public static function wartung_pruefen() {
        if ( ! wp_doing_ajax() || ! get_option( self::WARTUNG ) ) return;
        $a = (string) ( $_REQUEST['action'] ?? '' );
        if ( strpos( $a, 'lsv07i_' ) !== 0 || strpos( $a, 'lsv07i_od_' ) === 0 ) return;
        wp_send_json_error( [ 'message' => 'Der interne Bereich zieht gerade um (Wartung). Bitte in ein paar Minuten erneut versuchen.' ], 503 );
    }

    // ── Rechte ───────────────────────────────────────────────────────────

    private static function nur_admin() {
        LSV07I_Access::check( 'admin' );
        if ( ! current_user_can( 'manage_options' ) || ! LSV07I_Access::is_admin_raw() ) {
            wp_send_json_error( [ 'message' => 'Den Speicherort ändert nur die WordPress-Administration.' ], 403 );
        }
    }

    private static function passwort_pruefen() {
        $k = 'lsv07i_od_fehl_' . get_current_user_id();
        if ( (int) get_transient( $k ) >= self::FEHL_MAX ) wp_send_json_error( [ 'message' => 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' ], 429 );
        $u = wp_get_current_user();
        $pw = (string) wp_unslash( $_POST['wp_passwort'] ?? '' );
        if ( ! $u || $pw === '' || ! wp_check_password( $pw, $u->user_pass, $u->ID ) ) {
            set_transient( $k, (int) get_transient( $k ) + 1, 15 * MINUTE_IN_SECONDS );
            wp_send_json_error( [ 'message' => 'Dein WordPress-Passwort stimmt nicht.' ], 403 );
        }
    }

    private static function log( $aktion, $details ) {
        if ( class_exists( 'LSV07I_Log' ) ) LSV07I_Log::write( $aktion, [ 'bereich' => 'System', 'details' => $details ] );
    }

    // ── Hilfen ───────────────────────────────────────────────────────────

    /** Tabellen des Plugins in der Datenbank (ohne Präfix). */
    public static function tabellen() {
        global $wpdb;
        $p = $wpdb->prefix; $out = [];
        foreach ( (array) $wpdb->get_col( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_' ) . '%' ) ) as $t ) {
            $n = substr( $t, strlen( $p ) );
            if ( LSV07I_OD_Tabellen::tabelle_erlaubt( $n ) ) $out[] = $n;
        }
        foreach ( LSV07I_OD_Tabellen::EXTRA as $n ) if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . $n ) ) ) ) $out[] = $n;
        sort( $out );
        return $out;
    }

    /** Eine Verbindung OHNE temporäre Tabellen (sieht die echten Tabellen). */
    private static function db() {
        static $db = null;
        if ( ! $db ) $db = LSV07I_OD_Roh_DB::neu();
        return $db;
    }

    private static function wert_raus( $v ) {
        if ( $v === null ) return null;
        $v = (string) $v;
        return mb_check_encoding( $v, 'UTF-8' ) ? $v : [ 'b' => base64_encode( $v ) ];
    }

    /** Zeilen einer echten Tabelle im Ablageformat. */
    public static function tabelle_lesen( $n ) {
        $db = self::db(); $t = $db->prefix . $n;
        $sp = $db->get_col( "SHOW COLUMNS FROM `$t`" );
        $pk = $db->get_col( "SHOW KEYS FROM `$t` WHERE Key_name = 'PRIMARY'", 4 );
        $rows = $db->get_results( "SELECT * FROM `$t`" . ( $pk ? ' ORDER BY `' . implode( '`,`', $pk ) . '`' : '' ), ARRAY_N );
        $ai = (int) $db->get_var( $db->prepare( 'SELECT AUTO_INCREMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s', $t ) );
        $z = [];
        foreach ( (array) $rows as $r ) $z[] = array_map( [ __CLASS__, 'wert_raus' ], $r );
        return [ 'v' => 1, 'spalten' => $sp, 'zeilen' => $z, 'next_id' => $ai ];
    }

    private static function max_id( array $d ) {
        $i = array_search( 'id', $d['spalten'], true );
        if ( $i === false ) return 0;
        $m = 0; foreach ( $d['zeilen'] as $z ) $m = max( $m, (int) $z[ $i ] );
        return $m;
    }

    private static function lokale_dateien() {
        $basis = LSV07I_OD_Dateien::lokal_privat();
        $l = [];
        if ( ! is_dir( $basis ) ) return $l;
        $it = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( $basis, FilesystemIterator::SKIP_DOTS ) );
        foreach ( $it as $f ) {
            if ( $f->isLink() || ! $f->isFile() ) continue;
            $rel = str_replace( '\\', '/', substr( $f->getPathname(), strlen( $basis ) + 1 ) );
            if ( in_array( basename( $rel ), LSV07I_OD_Dateien::SCHUTZ, true ) ) continue;
            $l[] = $rel;
        }
        sort( $l );
        return $l;
    }

    private static function od_dateien( $rel = 'dateien', &$aus = [] ) {
        $l = LSV07I_OD_Graph::liste( $rel );
        if ( $l === false ) return false;
        foreach ( (array) $l as $n => $i ) {
            if ( $i['ordner'] ) { if ( self::od_dateien( $rel . '/' . $n, $aus ) === false ) return false; }
            else $aus[ substr( $rel . '/' . $n, 8 ) ] = $i['groesse'];
        }
        return $aus;
    }

    private static function stand() { $s = get_option( self::STAND, [] ); return is_array( $s ) ? $s : []; }
    private static function stand_setzen( array $s ) { update_option( self::STAND, $s, false ); }

    /** MySQL 8 kann eine temporäre Tabelle nicht zweimal in einer Abfrage öffnen. */
    public static function db_kann() {
        $db = self::db();
        $db->suppress_errors( true );
        $db->query( 'CREATE TEMPORARY TABLE lsv07i_od_probe ( id INT )' );
        $db->query( 'INSERT INTO lsv07i_od_probe VALUES (1)' );
        $ok = $db->get_var( 'SELECT COUNT(*) FROM lsv07i_od_probe a JOIN lsv07i_od_probe b ON a.id = b.id' );
        $db->query( 'DROP TEMPORARY TABLE IF EXISTS lsv07i_od_probe' );
        $db->suppress_errors( false );
        return (string) $ok === '1';
    }

    // ── Endpunkte ────────────────────────────────────────────────────────

    public static function status() {
        self::nur_admin();
        $k = LSV07I_OD_Graph::konfig();
        wp_send_json_success( [
            'modus'      => LSV07I_OD_Tabellen::modus(),
            'eingerichtet' => LSV07I_OD_Graph::eingerichtet(),
            'konfig'     => [ 'tenant' => $k['tenant'] ?? '', 'client_id' => $k['client_id'] ?? '', 'host' => $k['host'] ?? '', 'pfad' => $k['pfad'] ?? '', 'ordner' => $k['ordner'] ?? 'LSV07-Intern', 'site_name' => $k['site_name'] ?? '' ],
            'geheimnis'  => LSV07I_OD_Graph::geheimnis() !== '',
            'stand'      => self::stand(),
            'wartung'    => (bool) get_option( self::WARTUNG ),
            'lokal'      => [ 'zeilen' => self::lokal_zeilen(), 'dateien' => count( self::lokale_dateien() ) ],
        ] );
    }

    private static function lokal_zeilen() {
        $db = self::db(); $n = 0;
        foreach ( self::tabellen() as $t ) $n += (int) $db->get_var( "SELECT COUNT(*) FROM `{$db->prefix}{$t}`" );
        return $n;
    }

    /** Verbindung speichern und testen: Anmeldung, Site, Schreiben/Lesen/Löschen, Datenbank. */
    public static function verbinden() {
        self::nur_admin();
        self::passwort_pruefen();
        $k = LSV07I_OD_Graph::konfig();
        foreach ( [ 'tenant', 'client_id', 'host', 'pfad', 'ordner' ] as $f ) $k[ $f ] = trim( sanitize_text_field( wp_unslash( $_POST[ $f ] ?? ( $k[ $f ] ?? '' ) ) ) );
        if ( ! preg_match( '/^[0-9a-f-]{36}$|^[a-z0-9.-]+$/i', $k['tenant'] ) || ! preg_match( '/^[0-9a-f-]{36}$|^[a-z0-9-]+$/i', $k['client_id'] ) ) wp_send_json_error( [ 'message' => 'Tenant-ID und Client-ID bitte so eintragen, wie Entra sie anzeigt.' ] );
        if ( ! preg_match( '/^[A-Za-z0-9 ._-]{1,60}$/', $k['ordner'] ?: 'LSV07-Intern' ) ) wp_send_json_error( [ 'message' => 'Der Ordnername darf nur Buchstaben, Ziffern, Leerzeichen, Punkt, Binde- und Unterstrich enthalten.' ] );
        update_option( LSV07I_OD_Graph::KONFIG, $k, false );
        $g = (string) wp_unslash( $_POST['geheimnis'] ?? '' );
        if ( $g !== '' && ! LSV07I_OD_Graph::geheimnis_setzen( $g ) ) wp_send_json_error( [ 'message' => 'Das Geheimnis ließ sich nicht verschlüsselt speichern (Tresor).' ] );
        if ( LSV07I_OD_Graph::geheimnis() === '' ) wp_send_json_error( [ 'message' => 'Bitte das Client-Geheimnis eintragen.' ] );
        delete_transient( LSV07I_OD_Graph::TOKEN );
        if ( ! LSV07I_OD_Graph::token( true ) ) wp_send_json_error( [ 'message' => LSV07I_OD_Graph::$fehler ] );
        $s = LSV07I_OD_Graph::site_aufloesen( $k['host'], $k['pfad'] );
        if ( ! $s ) wp_send_json_error( [ 'message' => LSV07I_OD_Graph::$fehler . ' Hat der Microsoft-365-Admin der App die Site freigegeben (Sites.Selected)?' ] );
        $k['site_id'] = $s['id']; $k['site_name'] = $s['name'];
        update_option( LSV07I_OD_Graph::KONFIG, $k, false );
        $probe = 'probe-' . bin2hex( random_bytes( 4 ) ) . '.txt';
        $e = LSV07I_OD_Graph::schreiben( $probe, 'probe', '*' );
        $l = $e ? LSV07I_OD_Graph::lesen( $probe ) : null;
        $d = $e ? LSV07I_OD_Graph::loeschen( $probe ) : false;
        if ( ! $e || ! $l || $l['inhalt'] !== 'probe' || ! $d ) wp_send_json_error( [ 'message' => 'Schreiben/Lesen in der Site klappt nicht: ' . LSV07I_OD_Graph::$fehler . ' Hat die App Schreibrecht („write") auf die Site?' ] );
        if ( ! self::db_kann() ) wp_send_json_error( [ 'message' => 'Die Datenbank dieses Servers unterstützt die nötigen Zwischentabellen nicht (MySQL 8). Bitte den Hoster nach MariaDB fragen.' ] );
        self::log( 'onedrive.verbunden', 'Site ' . $s['name'] );
        wp_send_json_success( [ 'site' => $s['name'], 'url' => $s['url'] ] );
    }

    /** In Schritten alles nach OneDrive kopieren (Wartung an). */
    public static function kopieren() {
        self::nur_admin();
        if ( ! LSV07I_OD_Graph::eingerichtet() ) wp_send_json_error( [ 'message' => 'Bitte zuerst die Verbindung einrichten.' ] );
        if ( LSV07I_OD_Tabellen::modus() === 'onedrive' ) wp_send_json_error( [ 'message' => 'Der Speicherort ist schon OneDrive.' ] );
        $s = self::stand();
        if ( empty( $_POST['weiter'] ) || ( $s['phase'] ?? '' ) !== 'kopieren' ) {
            update_option( self::WARTUNG, 1, false );
            $s = [ 'phase' => 'kopieren', 'tabellen' => self::tabellen(), 'dateien' => self::lokale_dateien(), 'kopiert_t' => 0, 'kopiert_d' => 0, 'gesamt_t' => 0, 'gesamt_d' => 0, 'start' => time() ];
            $s['gesamt_t'] = count( $s['tabellen'] ); $s['gesamt_d'] = count( $s['dateien'] );
            self::log( 'onedrive.kopieren', 'Start: ' . $s['gesamt_t'] . ' Tabellen, ' . $s['gesamt_d'] . ' Dateien' );
        }
        $bis = time() + self::ZEIT;
        while ( $s['tabellen'] && time() < $bis ) {
            $n = array_shift( $s['tabellen'] );
            $d = self::tabelle_lesen( $n );
            if ( in_array( $n, LSV07I_OD_Tabellen::ANHAENGEN, true ) ) $s['log_bis'][ $n ] = self::max_id( $d );
            $rel = in_array( $n, LSV07I_OD_Tabellen::ANHAENGEN, true ) ? LSV07I_OD_Tabellen::teile_rel( $n ) . '/' . gmdate( 'YmdHis' ) . '-gesamt-umzug.lsvt' : LSV07I_OD_Tabellen::rel( $n );
            if ( in_array( $n, LSV07I_OD_Tabellen::ANHAENGEN, true ) ) {
                $alt = LSV07I_OD_Graph::liste( LSV07I_OD_Tabellen::teile_rel( $n ) );
                foreach ( (array) $alt as $an => $ai ) LSV07I_OD_Graph::loeschen( LSV07I_OD_Tabellen::teile_rel( $n ) . '/' . $an );
            }
            $ct = LSV07I_OD_Tabellen::packen( $rel, $d );
            if ( $ct === null || ! LSV07I_OD_Graph::schreiben( $rel, $ct ) ) { array_unshift( $s['tabellen'], $n ); self::stand_setzen( $s ); wp_send_json_error( [ 'message' => 'Tabelle ' . $n . ': ' . LSV07I_OD_Graph::$fehler ] ); }
            $s['kopiert_t']++;
        }
        $basis = LSV07I_OD_Dateien::lokal_privat();
        while ( ! $s['tabellen'] && $s['dateien'] && time() < $bis ) {
            $rel = array_shift( $s['dateien'] );
            $inhalt = file_get_contents( $basis . '/' . $rel );
            if ( $inhalt === false || ! LSV07I_OD_Graph::schreiben( 'dateien/' . $rel, $inhalt ) ) { array_unshift( $s['dateien'], $rel ); self::stand_setzen( $s ); wp_send_json_error( [ 'message' => 'Datei ' . $rel . ': ' . LSV07I_OD_Graph::$fehler ] ); }
            $s['kopiert_d']++;
        }
        $fertig = ! $s['tabellen'] && ! $s['dateien'];
        if ( $fertig ) { $s['phase'] = 'kopiert'; self::log( 'onedrive.kopiert', $s['kopiert_t'] . ' Tabellen, ' . $s['kopiert_d'] . ' Dateien' ); }
        self::stand_setzen( $s );
        wp_send_json_success( [ 'fertig' => $fertig, 'kopiert_t' => $s['kopiert_t'], 'gesamt_t' => $s['gesamt_t'], 'kopiert_d' => $s['kopiert_d'], 'gesamt_d' => $s['gesamt_d'] ] );
    }

    /** Kopie prüfen: jede Tabelle ganz (Zeilen gleich), jede Datei (Grösse; Inhalt einer Stichprobe). */
    public static function pruefen() {
        self::nur_admin();
        $s = self::stand();
        if ( ( $s['phase'] ?? '' ) !== 'kopiert' && ( $s['phase'] ?? '' ) !== 'geprueft' ) wp_send_json_error( [ 'message' => 'Bitte zuerst kopieren.' ] );
        $fehler = [];
        $tab = self::tabellen();
        $rels = array_map( fn( $n ) => LSV07I_OD_Tabellen::rel( $n ), array_values( array_diff( $tab, LSV07I_OD_Tabellen::ANHAENGEN ) ) );
        $r = LSV07I_OD_Graph::lesen_viele( $rels );
        if ( $r === false ) wp_send_json_error( [ 'message' => LSV07I_OD_Graph::$fehler ] );
        foreach ( $tab as $n ) {
            if ( in_array( $n, LSV07I_OD_Tabellen::ANHAENGEN, true ) ) continue;
            $rel = LSV07I_OD_Tabellen::rel( $n );
            $d = $r[ $rel ] ? LSV07I_OD_Tabellen::auspacken( $rel, $r[ $rel ]['inhalt'] ) : null;
            $lokal = self::tabelle_lesen( $n );
            if ( ! $d || wp_json_encode( $d['zeilen'] ) !== wp_json_encode( $lokal['zeilen'] ) ) $fehler[] = 'Tabelle ' . $n;
        }
        $od = self::od_dateien();
        if ( $od === false ) wp_send_json_error( [ 'message' => LSV07I_OD_Graph::$fehler ] );
        $basis = LSV07I_OD_Dateien::lokal_privat(); $lokal = self::lokale_dateien();
        foreach ( $lokal as $rel ) if ( ! isset( $od[ $rel ] ) || $od[ $rel ] !== filesize( $basis . '/' . $rel ) ) $fehler[] = 'Datei ' . $rel;
        $stich = array_slice( $lokal, 0, 0 ); shuffle( $lokal ); $stich = array_slice( $lokal, 0, 20 );
        if ( $stich ) {
            $rr = LSV07I_OD_Graph::lesen_viele( array_map( fn( $x ) => 'dateien/' . $x, $stich ) );
            foreach ( $stich as $x ) if ( ! $rr || ! $rr[ 'dateien/' . $x ] || $rr[ 'dateien/' . $x ]['inhalt'] !== file_get_contents( $basis . '/' . $x ) ) $fehler[] = 'Datei ' . $x . ' (Inhalt)';
        }
        if ( $fehler ) wp_send_json_error( [ 'message' => 'Die Kopie weicht ab: ' . implode( ', ', array_slice( $fehler, 0, 10 ) ) . ( count( $fehler ) > 10 ? ' …' : '' ) . '. Bitte noch einmal kopieren.' ] );
        $s['phase'] = 'geprueft'; self::stand_setzen( $s );
        self::log( 'onedrive.geprueft', count( $tab ) . ' Tabellen, ' . count( self::lokale_dateien() ) . ' Dateien' );
        wp_send_json_success( [ 'tabellen' => count( $tab ), 'dateien' => count( self::lokale_dateien() ) ] );
    }

    public static function umschalten() {
        self::nur_admin();
        self::passwort_pruefen();
        if ( ( self::stand()['phase'] ?? '' ) !== 'geprueft' ) wp_send_json_error( [ 'message' => 'Bitte zuerst kopieren und prüfen.' ] );
        /* Protokoll-Einträge, die NACH dem Kopieren des Protokolls entstanden
           (kopiert, geprüft …), sonst blieben sie in der Datenbank zurück. */
        $s = self::stand();
        foreach ( LSV07I_OD_Tabellen::ANHAENGEN as $n ) {
            $d = self::tabelle_lesen( $n );
            $bis = (int) ( $s['log_bis'][ $n ] ?? PHP_INT_MAX );
            $i = array_search( 'id', $d['spalten'], true );
            if ( $i === false ) continue;
            $d['zeilen'] = array_values( array_filter( $d['zeilen'], fn( $z ) => (int) $z[ $i ] > $bis ) );
            if ( ! $d['zeilen'] ) continue;
            $rel = LSV07I_OD_Tabellen::teile_rel( $n ) . '/' . gmdate( 'YmdHis' ) . '-umzug-nachtrag-' . bin2hex( random_bytes( 4 ) ) . '.lsvt';
            $ct = LSV07I_OD_Tabellen::packen( $rel, $d );
            if ( $ct === null || ! LSV07I_OD_Graph::schreiben( $rel, $ct, '*' ) ) wp_send_json_error( [ 'message' => 'Das Protokoll ließ sich nicht vollständig übertragen: ' . LSV07I_OD_Graph::$fehler ] );
        }
        update_option( LSV07I_OD_Tabellen::MODUS, 'onedrive', true );
        $s['phase'] = 'onedrive'; $s['umgeschaltet'] = time(); self::stand_setzen( $s );
        delete_option( self::WARTUNG );
        // Ab jetzt gilt OneDrive — auch für den Eintrag über das Umschalten selbst
        LSV07I_OD_Tabellen::einschalten();
        self::log( 'onedrive.umgeschaltet', 'Speicherort jetzt OneDrive' );
        $r = LSV07I_OD_Tabellen::abschliessen();
        if ( is_wp_error( $r ) ) error_log( 'LSV07-Intern OneDrive: Protokolleintrag zum Umschalten nicht gespeichert: ' . $r->get_error_message() );
        wp_send_json_success( [ 'modus' => 'onedrive' ] );
    }

    /** Rückweg: alles aus OneDrive zurück in die Datenbank und den privaten Ordner, dann umschalten. */
    public static function zurueck() {
        self::nur_admin();
        self::passwort_pruefen();
        if ( LSV07I_OD_Tabellen::modus() !== 'onedrive' ) wp_send_json_error( [ 'message' => 'Der Speicherort ist schon die Datenbank.' ] );
        @set_time_limit( 0 );
        update_option( self::WARTUNG, 1, false );
        $db = self::db();
        foreach ( self::tabellen() as $n ) {
            $anh = in_array( $n, LSV07I_OD_Tabellen::ANHAENGEN, true );
            $teile = [];
            if ( $anh ) {
                $l = LSV07I_OD_Graph::liste( LSV07I_OD_Tabellen::teile_rel( $n ) );
                if ( $l === false ) self::zurueck_fehler( LSV07I_OD_Graph::$fehler );
                $rels = []; foreach ( (array) $l as $x => $i ) if ( ! $i['ordner'] ) $rels[] = LSV07I_OD_Tabellen::teile_rel( $n ) . '/' . $x;
            } else $rels = [ LSV07I_OD_Tabellen::rel( $n ) ];
            $r = $rels ? LSV07I_OD_Graph::lesen_viele( $rels ) : [];
            if ( $r === false ) self::zurueck_fehler( LSV07I_OD_Graph::$fehler );
            $ersetzt = [];
            foreach ( $rels as $rel ) if ( ! empty( $r[ $rel ] ) ) {
                $d = LSV07I_OD_Tabellen::auspacken( $rel, $r[ $rel ]['inhalt'] );
                if ( $d === null ) self::zurueck_fehler( 'Tabelle ' . $n . ' nicht lesbar.' );
                foreach ( (array) ( $d['ersetzt'] ?? [] ) as $x ) $ersetzt[ (string) $x ] = true;
                $teile[ basename( $rel ) ] = $d;
            }
            $teile = array_values( array_diff_key( $teile, $ersetzt ) );   // schon in einer Gesamtdatei enthalten
            if ( $anh ) $teile = LSV07I_OD_Tabellen::anhang_ordnen( $teile );
            $t = $db->prefix . $n;
            $db->query( "TRUNCATE TABLE `$t`" );
            $jetzt = $db->get_col( "SHOW COLUMNS FROM `$t`" );
            if ( $anh ) foreach ( (array) $db->get_results( "SHOW COLUMNS FROM `$t`", ARRAY_A ) as $c ) if ( stripos( (string) $c['Extra'], 'auto_increment' ) !== false ) $jetzt = array_values( array_diff( $jetzt, [ $c['Field'] ] ) );
            foreach ( $teile as $d ) {
                $idx = []; foreach ( (array) $d['spalten'] as $i => $c ) if ( in_array( $c, $jetzt, true ) ) $idx[ $i ] = $c;
                if ( ! $idx ) continue;
                foreach ( array_chunk( (array) $d['zeilen'], 300 ) as $teil ) {
                    $werte = [];
                    foreach ( $teil as $z ) { $w = []; foreach ( $idx as $i => $c ) { $v = $z[ $i ] ?? null; if ( is_array( $v ) ) $v = (string) base64_decode( (string) ( $v['b'] ?? '' ), true ); $w[] = $v === null ? 'NULL' : "'" . $db->_real_escape( (string) $v ) . "'"; } $werte[] = '(' . implode( ',', $w ) . ')'; }
                    if ( $db->query( "INSERT INTO `$t` (`" . implode( '`,`', $idx ) . '`) VALUES ' . implode( ',', $werte ) ) === false ) self::zurueck_fehler( 'Tabelle ' . $n . ': ' . $db->last_error );
                }
                if ( ! empty( $d['next_id'] ) && ! $anh ) $db->query( "ALTER TABLE `$t` AUTO_INCREMENT = " . (int) $d['next_id'] );
            }
        }
        // Dateien zurück
        $od = self::od_dateien();
        if ( $od === false ) self::zurueck_fehler( LSV07I_OD_Graph::$fehler );
        $basis = LSV07I_OD_Dateien::lokal_privat();
        foreach ( array_chunk( array_keys( $od ), 20 ) as $gruppe ) {
            $r = LSV07I_OD_Graph::lesen_viele( array_map( fn( $x ) => 'dateien/' . $x, $gruppe ) );
            if ( $r === false ) self::zurueck_fehler( LSV07I_OD_Graph::$fehler );
            foreach ( $gruppe as $x ) {
                if ( empty( $r[ 'dateien/' . $x ] ) ) continue;
                wp_mkdir_p( dirname( $basis . '/' . $x ) );
                if ( file_put_contents( $basis . '/' . $x, $r[ 'dateien/' . $x ]['inhalt'] ) === false ) self::zurueck_fehler( 'Datei ' . $x . ' nicht schreibbar.' );
            }
        }
        if ( class_exists( 'LSV07I_TP_Dateien' ) ) { update_option( LSV07I_OD_Tabellen::MODUS, 'datenbank', true ); LSV07I_TP_Dateien::base_dir(); }
        update_option( LSV07I_OD_Tabellen::MODUS, 'datenbank', true );
        self::stand_setzen( [ 'phase' => 'zurueck', 'zeit' => time() ] );
        delete_option( self::WARTUNG );
        self::log( 'onedrive.zurueck', 'Speicherort wieder Datenbank' );
        wp_send_json_success( [ 'modus' => 'datenbank', 'dateien' => count( $od ) ] );
    }

    private static function zurueck_fehler( $text ) {
        delete_option( self::WARTUNG );
        wp_send_json_error( [ 'message' => 'Zurückkopieren abgebrochen — der Speicherort bleibt OneDrive. ' . $text ] );
    }

    /** Nach dem Umschalten: Datenbank-Tabellen leeren (Aufbau bleibt) und lokale Dateien löschen. */
    public static function leeren() {
        self::nur_admin();
        if ( (string) wp_unslash( $_POST['bestaetigung'] ?? '' ) !== 'LEEREN' ) wp_send_json_error( [ 'message' => 'Zur Bestätigung bitte „LEEREN" eintippen.' ] );
        self::passwort_pruefen();
        if ( LSV07I_OD_Tabellen::modus() !== 'onedrive' ) wp_send_json_error( [ 'message' => 'Erst umschalten, dann leeren.' ] );
        $db = self::db(); $n = 0;
        foreach ( self::tabellen() as $t ) { $db->query( "TRUNCATE TABLE `{$db->prefix}{$t}`" ); $n++; }
        $basis = LSV07I_OD_Dateien::lokal_privat(); $d = 0;
        if ( is_dir( $basis ) ) {
            $it = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( $basis, FilesystemIterator::SKIP_DOTS ), RecursiveIteratorIterator::CHILD_FIRST );
            foreach ( $it as $f ) { if ( $f->isDir() && ! $f->isLink() ) @rmdir( $f->getPathname() ); else { @unlink( $f->getPathname() ); $d++; } }
            @rmdir( $basis );
        }
        $s = self::stand(); $s['geleert'] = time(); self::stand_setzen( $s );
        self::log( 'onedrive.geleert', $n . ' Tabellen geleert, ' . $d . ' Dateien gelöscht' );
        wp_send_json_success( [ 'tabellen' => $n, 'dateien' => $d ] );
    }

    public static function wartung_aus() {
        self::nur_admin();
        delete_option( self::WARTUNG );
        $s = self::stand(); if ( ( $s['phase'] ?? '' ) === 'kopieren' ) { $s['phase'] = 'abgebrochen'; self::stand_setzen( $s ); }
        wp_send_json_success();
    }
}
