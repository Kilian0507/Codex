<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * Support-Modus (9.35.0): die Ansicht einer anderen Person öffnen — nur
 * lesen, nur mit ihrer Zustimmung, höchstens 30 Minuten.
 *
 * Ablauf
 *  1. Wer darf (Administrator oder Recht „Support-Modus"), fragt im
 *     Admin-Bereich für eine Person an, mit Grund.
 *  2. Die Person sieht die Anfrage im internen Bereich (und per Mail) und
 *     erlaubt oder lehnt ab. Eine Anfrage verfällt nach 24 Stunden.
 *  3. Nach dem Erlauben öffnet der Support die Ansicht (innerhalb von 24
 *     Stunden). Sie läuft höchstens 30 Minuten; Support und Person können
 *     sie jederzeit beenden.
 *
 * Sicherheit
 *  - Die Ansicht hängt am Anmelde-Token DIESES Browsers: Auf anderen
 *    Geräten derselben Person (des Supports) gilt sie nicht.
 *  - Gewechselt wird nur für die Seite des internen Bereichs und für
 *    dessen AJAX-Aufrufe (lsv07i_*). wp-admin, REST, Anmeldung, Cron und
 *    die Steueraufrufe des Supports laufen immer als der Support selbst.
 *  - Nur lesen, dreifach:
 *      a) Aktionen, die nach Ändern aussehen, und Uploads werden vor dem
 *         Aufruf abgelehnt;
 *      b) JEDE schreibende Datenbankabfrage wird nicht ausgeführt — bei
 *         Tabellen des Plugins bricht der AJAX-Aufruf mit einer Meldung
 *         ab, sonst wird sie still übergangen (nur das Protokoll darf
 *         schreiben);
 *      c) Mails gehen nicht hinaus.
 *  - Andere Administratoren und man selbst sind ausgenommen.
 *  - Alles steht im Protokoll: Anfrage, Entscheidung, Beginn, Ende,
 *    abgelehnte Änderungsversuche — dort unter dem Namen des Supports.
 */
class LSV07I_Support {

    const META           = 'lsv07i_support_sitzung';
    const DAUER          = 1800;    // 30 Minuten
    const GUELTIG        = 86400;   // Anfrage und Erlaubnis: 24 Stunden
    const NONCE          = 'lsv07i_support';

    /** Aufrufe des Supports selbst — laufen NIE in der fremden Ansicht. */
    const STEUER = [
        'lsv07i_support_personen', 'lsv07i_support_anfragen', 'lsv07i_support_meine',
        'lsv07i_support_zurueckziehen', 'lsv07i_support_starten', 'lsv07i_support_beenden',
        'lsv07i_support_status',
    ];
    /** Aufrufe der betrachteten Person. */
    const ZIEL = [ 'lsv07i_support_an_mich', 'lsv07i_support_entscheiden', 'lsv07i_support_widerrufen' ];

    /** Aktionsnamen, die nach Ändern aussehen — vor dem Aufruf ablehnen. */
    const AENDERN = '/(save|speicher|delete|_del\b|_del_|loesch|remove|entfern|upload|hochlad|mail|send|senden|_set\b|_set_|setzen|update|create|anlegen|_add|_neu\b|import|commit|einreich|genehmig|zurueckgeb|bezahlt|archiv|zuordn|toggle|mark_|approve|freigeb|_status\b|spaet|doku|eintrag|standard|zustaende|abrechnen|_trainer\b|restore|wiederherst|fusion|merge|verschieb|kopie|copy|dupliz|papierkorb|tausch|eintragen|austragen|ausschliess|einschliess|reset|vergeb|zuweis|ziel_save|als_gelesen|bewerten|antwort|abschnitte|leeren|starten|beenden|uebernehmen|verknuepf|zusammenf)/i';

    const LESEN = '/(_get(_|$)|_liste?$|_archiv$)/';

    private static $aktiv   = false;
    private static $echt    = 0;
    private static $sitzung = null;
    private static $im_log  = false;

    public static function init() {
        add_filter( 'determine_current_user', [ __CLASS__, 'wer' ], 99 );
        add_action( 'init',          [ __CLASS__, 'aufraeumen' ], 1 );
        add_action( 'admin_init',    [ __CLASS__, 'ajax_waechter' ], 0 );
        add_filter( 'query',         [ __CLASS__, 'sql_waechter' ], 1 );
        add_filter( 'pre_wp_mail',   [ __CLASS__, 'mail_waechter' ], 1, 1 );
        add_filter( 'show_admin_bar', [ __CLASS__, 'adminleiste' ], 99 );
        foreach ( array_merge( self::STEUER, self::ZIEL ) as $a ) {
            add_action( 'wp_ajax_' . $a, [ __CLASS__, str_replace( 'lsv07i_support_', 'a_', $a ) ] );
        }
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Zustand
    // ═══════════════════════════════════════════════════════════════════

    public static function aktiv()     { return self::$aktiv; }
    public static function echt_id()   { return self::$echt; }
    public static function ziel_id()   { return self::$aktiv ? (int) self::$sitzung['ziel_id'] : 0; }

    private static function tab() { global $wpdb; return $wpdb->prefix . 'lsv07i_support'; }

    public static function tabelle_sicherstellen() {
        global $wpdb;
        $t = self::tab();
        if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) === $t ) return;
        $wpdb->query( "CREATE TABLE IF NOT EXISTS $t (
            id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
            supporter_id   BIGINT UNSIGNED NOT NULL,
            ziel_id        BIGINT UNSIGNED NOT NULL,
            grund          VARCHAR(300) NOT NULL DEFAULT '',
            status         VARCHAR(20) NOT NULL DEFAULT 'offen',
            angefragt_am   DATETIME NOT NULL,
            entschieden_am DATETIME NULL,
            beginn         DATETIME NULL,
            bis            DATETIME NULL,
            ende           DATETIME NULL,
            PRIMARY KEY (id),
            KEY idx_supporter (supporter_id),
            KEY idx_ziel (ziel_id)
        ) " . $wpdb->get_charset_collate() );
    }

    private static function jetzt()    { return current_time( 'mysql' ); }
    private static function ts( $d )   { return $d ? strtotime( $d ) : 0; }
    private static function token()    { return function_exists( 'wp_get_session_token' ) ? (string) wp_get_session_token() : ''; }

    /** Darf diese Person den Support-Modus benutzen? (ohne get_current_user_id) */
    public static function darf_support( $uid ) {
        $uid = (int) $uid;
        if ( ! $uid ) return false;
        if ( user_can( $uid, 'administrator' ) ) return true;
        return class_exists( 'LSV07I_Permissions' )
            && defined( 'LSV07I_Permissions::ADMIN_SUPPORT' )
            && LSV07I_Permissions::can( $uid, LSV07I_Permissions::ADMIN_SUPPORT );
    }

    /** Darf diese Person betrachtet werden? Nicht man selbst, keine Administratoren. */
    private static function ziel_erlaubt( $ziel, $supporter ) {
        $ziel = (int) $ziel;
        if ( ! $ziel || $ziel === (int) $supporter ) return false;
        if ( ! get_userdata( $ziel ) ) return false;
        return ! user_can( $ziel, 'administrator' );
    }

    private static function name( $uid ) {
        $u = get_userdata( (int) $uid );
        return $u ? ( $u->display_name ?: $u->user_login ) : '—';
    }

    /**
     * Die laufende, gültige Sitzung des Supports $uid in DIESEM Browser —
     * oder null. Ruft nichts auf, was den aktuellen Nutzer braucht (läuft
     * auch innerhalb von determine_current_user).
     */
    private static function sitzung_fuer( $uid ) {
        $uid = (int) $uid;
        $m = get_user_meta( $uid, self::META, true );
        if ( ! is_array( $m ) || empty( $m['id'] ) || empty( $m['token'] ) ) return null;
        $tok = self::token();
        if ( $tok === '' || ! hash_equals( (string) $m['token'], hash( 'sha256', $tok ) ) ) return null;
        global $wpdb;
        $t = self::tab();
        if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) !== $t ) return null;
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d AND supporter_id = %d", (int) $m['id'], $uid ), ARRAY_A );
        if ( ! $row || $row['status'] !== 'laeuft' ) return null;
        if ( self::ts( $row['bis'] ) <= current_time( 'timestamp' ) ) return null;
        if ( ! self::darf_support( $uid ) ) return null;
        if ( ! self::ziel_erlaubt( $row['ziel_id'], $uid ) ) return null;
        return $row;
    }

    /** Betrifft diese Anfrage den internen Bereich (und nicht den Support selbst)? */
    private static function anfrage_betroffen() {
        $uri = (string) ( $_SERVER['REQUEST_URI'] ?? '' );
        if ( defined( 'REST_REQUEST' ) || isset( $_GET['rest_route'] ) || strpos( $uri, '/wp-json/' ) !== false ) return false;
        if ( strpos( $uri, 'wp-login.php' ) !== false ) return false;
        if ( ( defined( 'DOING_CRON' ) && DOING_CRON ) || ( defined( 'WP_CLI' ) && WP_CLI ) ) return false;
        if ( wp_doing_ajax() ) {
            $a = $_REQUEST['action'] ?? '';
            if ( ! is_string( $a ) || strpos( $a, 'lsv07i_' ) !== 0 ) return false;
            if ( in_array( $a, self::STEUER, true ) ) return false;
            return true;
        }
        if ( is_admin() ) return false;   // wp-admin bleibt beim Support selbst
        return true;
    }

    /** determine_current_user: in der Support-Ansicht die betrachtete Person. */
    public static function wer( $user_id ) {
        static $fertig = false, $ergebnis = null;
        if ( ! $user_id ) return $user_id;
        if ( $fertig ) {
            return ( $ergebnis && (int) $user_id === $ergebnis[0] ) ? $ergebnis[1] : $user_id;
        }
        $fertig = true;
        if ( ! self::anfrage_betroffen() ) return $user_id;
        $s = self::sitzung_fuer( (int) $user_id );
        if ( ! $s ) return $user_id;
        $ergebnis      = [ (int) $user_id, (int) $s['ziel_id'] ];
        self::$echt    = (int) $user_id;
        self::$sitzung = $s;
        self::$aktiv   = true;
        return (int) $s['ziel_id'];
    }

    /** Abgelaufene Sitzungen abschliessen (als der Support selbst, nicht in der Ansicht). */
    public static function aufraeumen() {
        if ( self::$aktiv ) return;
        $uid = get_current_user_id();
        if ( ! $uid ) return;
        $m = get_user_meta( $uid, self::META, true );
        if ( ! is_array( $m ) || empty( $m['id'] ) ) return;
        global $wpdb;
        $t = self::tab();
        if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) !== $t ) { delete_user_meta( $uid, self::META ); return; }
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d AND supporter_id = %d", (int) $m['id'], $uid ), ARRAY_A );
        if ( $row && $row['status'] === 'laeuft' && self::ts( $row['bis'] ) <= current_time( 'timestamp' ) ) {
            $wpdb->update( $t, [ 'status' => 'abgelaufen', 'ende' => $row['bis'] ], [ 'id' => (int) $row['id'] ] );
            self::log( 'support.ende', $row, 'nach 30 Minuten abgelaufen' );
            $row['status'] = 'abgelaufen';
        }
        if ( ! $row || $row['status'] !== 'laeuft' ) delete_user_meta( $uid, self::META );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Nur lesen
    // ═══════════════════════════════════════════════════════════════════

    private static function ablehnen( $wie ) {
        $a = is_string( $_REQUEST['action'] ?? null ) ? $_REQUEST['action'] : '';
        self::log( 'support.blockiert', self::$sitzung, $wie . ( $a !== '' ? ': ' . $a : '' ), false );
        wp_send_json_error( [
            'message' => 'Support-Ansicht: Hier wird nur angesehen – Änderungen sind gesperrt.',
            'support' => 1,
        ], 403 );
    }

    /** Vor dem AJAX-Aufruf: Ändern, Uploads und die Aufrufe der Person sperren. */
    public static function ajax_waechter() {
        if ( ! self::$aktiv || ! wp_doing_ajax() ) return;
        $a = is_string( $_REQUEST['action'] ?? null ) ? $_REQUEST['action'] : '';
        if ( strpos( $a, 'lsv07i_support_' ) === 0 ) self::ablehnen( 'Support-Aufruf' );
        if ( ! empty( $_FILES ) )                    self::ablehnen( 'Upload' );
        // Lese-Aufrufe mit „verdächtigem" Namen (…_get_trainer, attv_archiv,
        // abr_get_or_create) bleiben offen — schreiben sie doch, greift die
        // Datenbank-Sperre.
        if ( preg_match( self::AENDERN, $a ) && ! preg_match( self::LESEN, $a ) ) self::ablehnen( 'Aktion' );
    }

    /**
     * Jede schreibende Abfrage in der Support-Ansicht wird NICHT ausgeführt.
     * Tabellen des Plugins: AJAX bricht mit Meldung ab. Sonst still (z. B.
     * Zwischenspeicher von WordPress). Nur das Protokoll darf schreiben.
     */
    public static function sql_waechter( $q ) {
        if ( ! self::$aktiv ) return $q;
        $t = ltrim( (string) $q, " \t\n\r(" );
        if ( preg_match( '/^(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN|SET\s+NAMES|SET\s+SESSION|SET\s+@@)\b/i', $t ) ) {
            if ( ! preg_match( '/\bINTO\s+(OUTFILE|DUMPFILE)\b/i', $t ) ) return $q;
        }
        global $wpdb;
        if ( preg_match( '/^INSERT\s+INTO\s+`?' . preg_quote( $wpdb->prefix . 'lsv07i_log', '/' ) . '`?\s/i', $t ) ) return $q;
        $plugin = preg_match( '/^(INSERT|UPDATE|DELETE|REPLACE)\b/i', $t )
               && preg_match( '/`?' . preg_quote( $wpdb->prefix, '/' ) . '(lsv07i_|lsv07_|mv_)/i', $t );
        if ( $plugin && wp_doing_ajax() ) self::ablehnen( 'Datenbank' );
        return 'SELECT 0 FROM DUAL WHERE 0';
    }

    public static function mail_waechter( $r ) {
        return self::$aktiv ? false : $r;
    }

    public static function adminleiste( $zeigen ) {
        return self::$aktiv ? false : $zeigen;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Protokoll
    // ═══════════════════════════════════════════════════════════════════

    /** Ins Protokoll — als der Support, nie als die betrachtete Person. */
    private static function log( $aktion, $row, $details = '', $erfolg = true ) {
        if ( ! class_exists( 'LSV07I_Log' ) ) return;
        $ziel = $row ? (int) $row['ziel_id'] : 0;
        $sup  = $row ? (int) $row['supporter_id'] : 0;
        self::$im_log = true;
        LSV07I_Log::write( $aktion, [
            'bereich'   => 'Support',
            'ziel_typ'  => 'user',
            'ziel_id'   => $ziel,
            'ziel_name' => $ziel ? self::name( $ziel ) : '',
            'erfolg'    => $erfolg,
            'details'   => trim( 'Support: ' . ( $sup ? self::name( $sup ) : '—' ) . ( $details !== '' ? ' · ' . $details : '' ) ),
        ] );
        self::$im_log = false;
    }

    /** Für LSV07I_Log::write: wer wirklich handelt. */
    public static function log_person() {
        if ( ! self::$aktiv ) return null;
        return [ self::$echt, self::name( self::$echt ), '[Support-Ansicht von ' . self::name( self::ziel_id() ) . '] ' ];
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Daten für die Seite
    // ═══════════════════════════════════════════════════════════════════

    /** Für LSV07I in der Seite. Die Steuer-Nonce gehört immer dem Support selbst. */
    public static function seitendaten() {
        $daten = [ 'darf' => false, 'aktiv' => false ];
        if ( self::$aktiv ) {
            $ziel = self::ziel_id();
            wp_set_current_user( self::$echt );
            $nonce = wp_create_nonce( self::NONCE );
            wp_set_current_user( $ziel );
            return [
                'darf'      => true,
                'aktiv'     => true,
                'ziel_name' => self::name( $ziel ),
                'bis'       => self::$sitzung['bis'],
                'rest'      => max( 0, self::ts( self::$sitzung['bis'] ) - current_time( 'timestamp' ) ),
                'nonce'     => $nonce,
            ];
        }
        $uid = get_current_user_id();
        $daten['darf']  = self::darf_support( $uid );
        $daten['nonce'] = wp_create_nonce( self::NONCE );
        return $daten;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Aufrufe des Supports
    // ═══════════════════════════════════════════════════════════════════

    private static function steuer_pruefen() {
        if ( ! check_ajax_referer( self::NONCE, 'nonce', false ) ) {
            wp_send_json_error( [ 'message' => 'Sitzung abgelaufen. Bitte die Seite neu laden.' ], 403 );
        }
        $uid = get_current_user_id();
        if ( ! $uid || ! self::darf_support( $uid ) ) {
            wp_send_json_error( [ 'message' => 'Den Support-Modus dürfen nur Administratoren und Personen mit dem Recht „Support-Modus“ benutzen.' ], 403 );
        }
        self::tabelle_sicherstellen();
        return $uid;
    }

    /** Status für die Liste: offene/erlaubte Anfragen verfallen nach 24 Stunden. */
    private static function status_heute( $r ) {
        $jetzt = current_time( 'timestamp' );
        if ( $r['status'] === 'offen'   && self::ts( $r['angefragt_am'] ) + self::GUELTIG <= $jetzt ) return 'verfallen';
        if ( $r['status'] === 'erlaubt' && self::ts( $r['entschieden_am'] ) + self::GUELTIG <= $jetzt ) return 'verfallen';
        if ( $r['status'] === 'laeuft'  && self::ts( $r['bis'] ) <= $jetzt ) return 'abgelaufen';
        return $r['status'];
    }

    private static function zeile( $r, $sicht ) {
        return [
            'id'             => (int) $r['id'],
            'person'         => self::name( $sicht === 'support' ? $r['ziel_id'] : $r['supporter_id'] ),
            'grund'          => (string) $r['grund'],
            'status'         => self::status_heute( $r ),
            'angefragt_am'   => (string) $r['angefragt_am'],
            'entschieden_am' => (string) ( $r['entschieden_am'] ?? '' ),
            'beginn'         => (string) ( $r['beginn'] ?? '' ),
            'bis'            => (string) ( $r['bis'] ?? '' ),
            'ende'           => (string) ( $r['ende'] ?? '' ),
        ];
    }

    public static function a_personen() {
        $uid = self::steuer_pruefen();
        $liste = [];
        foreach ( get_users( [ 'orderby' => 'display_name', 'order' => 'ASC', 'fields' => [ 'ID', 'display_name', 'user_login' ] ] ) as $u ) {
            if ( ! self::ziel_erlaubt( $u->ID, $uid ) ) continue;
            $liste[] = [ 'id' => (int) $u->ID, 'name' => $u->display_name ?: $u->user_login ];
        }
        wp_send_json_success( [ 'personen' => $liste ] );
    }

    public static function a_anfragen() {
        $uid  = self::steuer_pruefen();
        $ziel = absint( $_POST['ziel_id'] ?? 0 );
        $grund = trim( sanitize_textarea_field( wp_unslash( $_POST['grund'] ?? '' ) ) );
        if ( ! self::ziel_erlaubt( $ziel, $uid ) ) {
            wp_send_json_error( [ 'message' => 'Diese Person kann nicht ausgewählt werden (man selbst und Administratoren sind ausgenommen).' ] );
        }
        $len = function_exists( 'mb_strlen' ) ? mb_strlen( $grund ) : strlen( $grund );
        if ( $len < 5 || $len > 300 ) wp_send_json_error( [ 'message' => 'Bitte einen Grund angeben (5 bis 300 Zeichen) – die Person sieht ihn.' ] );
        global $wpdb;
        $t = self::tab();
        foreach ( (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM $t WHERE supporter_id = %d AND ziel_id = %d AND status IN ('offen','erlaubt','laeuft')", $uid, $ziel ), ARRAY_A ) as $r ) {
            if ( in_array( self::status_heute( $r ), [ 'offen', 'erlaubt', 'laeuft' ], true ) ) {
                wp_send_json_error( [ 'message' => 'Für diese Person gibt es schon eine offene oder erlaubte Anfrage.' ] );
            }
        }
        $wpdb->insert( $t, [ 'supporter_id' => $uid, 'ziel_id' => $ziel, 'grund' => $grund, 'status' => 'offen', 'angefragt_am' => self::jetzt() ] );
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d", (int) $wpdb->insert_id ), ARRAY_A );
        self::log( 'support.anfrage', $row, 'Grund: ' . $grund );
        $u = get_userdata( $ziel );
        if ( $u && is_email( $u->user_email ) && class_exists( 'LSV07I_Mail' ) ) {
            LSV07I_Mail::send( $u->user_email, 'Support-Anfrage im internen Bereich',
                'Hallo ' . self::name( $ziel ) . ",\n\n"
                . self::name( $uid ) . " bittet darum, deine Ansicht im internen Bereich für höchstens 30 Minuten ansehen zu dürfen – nur ansehen, es kann dabei nichts geändert werden.\n\n"
                . "Grund: $grund\n\n"
                . "Du kannst die Anfrage im internen Bereich erlauben oder ablehnen. Ohne Antwort verfällt sie nach 24 Stunden. Einen erlaubten Zugriff kannst du dort jederzeit beenden.\n" );
        }
        wp_send_json_success( [ 'message' => 'Anfrage gestellt. ' . self::name( $ziel ) . ' muss zustimmen.' ] );
    }

    public static function a_meine() {
        $uid = self::steuer_pruefen();
        global $wpdb;
        $t = self::tab();
        $rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE supporter_id = %d ORDER BY id DESC LIMIT 30", $uid ), ARRAY_A );
        wp_send_json_success( [ 'anfragen' => array_map( fn( $r ) => self::zeile( $r, 'support' ), (array) $rows ) ] );
    }

    private static function eigene_zeile( $uid ) {
        global $wpdb;
        $t = self::tab();
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d AND supporter_id = %d", absint( $_POST['id'] ?? 0 ), $uid ), ARRAY_A );
        if ( ! $row ) wp_send_json_error( [ 'message' => 'Anfrage nicht gefunden.' ], 404 );
        return $row;
    }

    public static function a_zurueckziehen() {
        $uid = self::steuer_pruefen();
        $row = self::eigene_zeile( $uid );
        if ( ! in_array( self::status_heute( $row ), [ 'offen', 'erlaubt' ], true ) ) wp_send_json_error( [ 'message' => 'Diese Anfrage ist schon abgeschlossen.' ] );
        global $wpdb;
        $wpdb->update( self::tab(), [ 'status' => 'zurueckgezogen', 'ende' => self::jetzt() ], [ 'id' => (int) $row['id'] ] );
        self::log( 'support.zurueckgezogen', $row );
        wp_send_json_success( [ 'message' => 'Anfrage zurückgezogen.' ] );
    }

    public static function a_starten() {
        $uid = self::steuer_pruefen();
        $row = self::eigene_zeile( $uid );
        if ( self::status_heute( $row ) !== 'erlaubt' ) {
            wp_send_json_error( [ 'message' => 'Die Ansicht lässt sich nur öffnen, wenn die Person zugestimmt hat (innerhalb von 24 Stunden).' ] );
        }
        if ( ! self::ziel_erlaubt( $row['ziel_id'], $uid ) ) wp_send_json_error( [ 'message' => 'Diese Person kann nicht mehr ausgewählt werden.' ] );
        $tok = self::token();
        if ( $tok === '' ) wp_send_json_error( [ 'message' => 'Keine Anmeldung gefunden. Bitte neu anmelden.' ], 403 );
        global $wpdb;
        $t = self::tab();
        // Höchstens eine laufende Ansicht je Support
        foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE supporter_id = %d AND status = 'laeuft'", $uid ), ARRAY_A ) as $alt ) {
            $wpdb->update( $t, [ 'status' => 'beendet', 'ende' => self::jetzt() ], [ 'id' => (int) $alt['id'] ] );
            self::log( 'support.ende', $alt, 'durch neue Ansicht beendet' );
        }
        $beginn = current_time( 'timestamp' );
        $wpdb->update( $t, [ 'status' => 'laeuft', 'beginn' => date( 'Y-m-d H:i:s', $beginn ), 'bis' => date( 'Y-m-d H:i:s', $beginn + self::DAUER ) ], [ 'id' => (int) $row['id'] ] );
        update_user_meta( $uid, self::META, [ 'id' => (int) $row['id'], 'token' => hash( 'sha256', $tok ) ] );
        self::log( 'support.beginn', $row, 'höchstens 30 Minuten, nur lesen' );
        wp_send_json_success( [ 'message' => 'Ansicht von ' . self::name( $row['ziel_id'] ) . ' wird geöffnet.' ] );
    }

    public static function a_beenden() {
        if ( ! check_ajax_referer( self::NONCE, 'nonce', false ) ) wp_send_json_error( [ 'message' => 'Sitzung abgelaufen. Bitte die Seite neu laden.' ], 403 );
        $uid = get_current_user_id();
        if ( ! $uid ) wp_send_json_error( [ 'message' => 'Nicht angemeldet.' ], 403 );
        self::tabelle_sicherstellen();
        $m = get_user_meta( $uid, self::META, true );
        if ( is_array( $m ) && ! empty( $m['id'] ) ) {
            global $wpdb;
            $t = self::tab();
            $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d AND supporter_id = %d", (int) $m['id'], $uid ), ARRAY_A );
            if ( $row && $row['status'] === 'laeuft' ) {
                $abgelaufen = self::ts( $row['bis'] ) <= current_time( 'timestamp' );
                $wpdb->update( $t, [ 'status' => $abgelaufen ? 'abgelaufen' : 'beendet', 'ende' => $abgelaufen ? $row['bis'] : self::jetzt() ], [ 'id' => (int) $row['id'] ] );
                self::log( 'support.ende', $row, $abgelaufen ? 'nach 30 Minuten abgelaufen' : 'vom Support beendet' );
            }
        }
        delete_user_meta( $uid, self::META );
        wp_send_json_success( [ 'message' => 'Support-Ansicht beendet.' ] );
    }

    public static function a_status() {
        if ( ! check_ajax_referer( self::NONCE, 'nonce', false ) ) wp_send_json_error( [ 'message' => 'Sitzung abgelaufen.' ], 403 );
        $s = self::sitzung_fuer( get_current_user_id() );
        wp_send_json_success( $s ? [ 'aktiv' => true, 'ziel_name' => self::name( $s['ziel_id'] ), 'bis' => $s['bis'],
            'rest' => max( 0, self::ts( $s['bis'] ) - current_time( 'timestamp' ) ) ] : [ 'aktiv' => false ] );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Aufrufe der betrachteten Person
    // ═══════════════════════════════════════════════════════════════════

    private static function ziel_pruefen() {
        if ( self::$aktiv ) self::ablehnen( 'Support-Aufruf' );   // nie aus der Ansicht heraus
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) {
            wp_send_json_error( [ 'message' => 'Sitzung abgelaufen. Bitte die Seite neu laden.' ], 403 );
        }
        $uid = get_current_user_id();
        if ( ! $uid ) wp_send_json_error( [ 'message' => 'Nicht angemeldet.' ], 403 );
        self::tabelle_sicherstellen();
        return $uid;
    }

    public static function a_an_mich() {
        $uid = self::ziel_pruefen();
        global $wpdb;
        $t = self::tab();
        $rows = (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE ziel_id = %d ORDER BY id DESC LIMIT 30", $uid ), ARRAY_A );
        $offen = []; $erlaubt = []; $verlauf = [];
        foreach ( $rows as $r ) {
            $z = self::zeile( $r, 'ziel' );
            if ( $z['status'] === 'offen' ) $offen[] = $z;
            elseif ( in_array( $z['status'], [ 'erlaubt', 'laeuft' ], true ) ) $erlaubt[] = $z;
            elseif ( count( $verlauf ) < 5 ) $verlauf[] = $z;
        }
        wp_send_json_success( [ 'offen' => $offen, 'erlaubt' => $erlaubt, 'verlauf' => $verlauf ] );
    }

    private static function meine_zeile( $uid ) {
        global $wpdb;
        $t = self::tab();
        $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM $t WHERE id = %d AND ziel_id = %d", absint( $_POST['id'] ?? 0 ), $uid ), ARRAY_A );
        if ( ! $row ) wp_send_json_error( [ 'message' => 'Anfrage nicht gefunden.' ], 404 );
        return $row;
    }

    public static function a_entscheiden() {
        $uid = self::ziel_pruefen();
        $row = self::meine_zeile( $uid );
        if ( self::status_heute( $row ) !== 'offen' ) wp_send_json_error( [ 'message' => 'Diese Anfrage ist nicht mehr offen.' ] );
        $ja = ! empty( $_POST['erlauben'] ) && $_POST['erlauben'] !== '0';
        global $wpdb;
        $wpdb->update( self::tab(), [ 'status' => $ja ? 'erlaubt' : 'abgelehnt', 'entschieden_am' => self::jetzt() ], [ 'id' => (int) $row['id'] ] );
        self::log( $ja ? 'support.erlaubt' : 'support.abgelehnt', $row, 'durch ' . self::name( $uid ) );
        wp_send_json_success( [ 'message' => $ja ? 'Erlaubt. Der Zugriff ist höchstens 30 Minuten möglich und kann jederzeit beendet werden.' : 'Abgelehnt.' ] );
    }

    public static function a_widerrufen() {
        $uid = self::ziel_pruefen();
        $row = self::meine_zeile( $uid );
        if ( ! in_array( self::status_heute( $row ), [ 'erlaubt', 'laeuft' ], true ) ) wp_send_json_error( [ 'message' => 'Dieser Zugriff ist schon beendet.' ] );
        global $wpdb;
        $wpdb->update( self::tab(), [ 'status' => 'widerrufen', 'ende' => self::jetzt() ], [ 'id' => (int) $row['id'] ] );
        self::log( 'support.ende', $row, 'von ' . self::name( $uid ) . ' beendet' );
        wp_send_json_success( [ 'message' => 'Zugriff beendet.' ] );
    }
}
