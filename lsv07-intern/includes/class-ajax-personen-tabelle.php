<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Ajax_Personen_Tabelle (9.21.0)
 * -------------------------------------
 * Tabellenansicht aller Personen für den Admin: alle Daten einer Person in
 * einer Zeile, direkt bearbeitbar, dazu Massenaktionen.
 *
 * Grundsätze:
 *  - Nur Admin (wie die übrige Personenverwaltung), Nonce Pflicht.
 *  - Bankdaten und Adresse (Trainer-Stammdaten, Abrechnung) stehen NICHT in
 *    der Tabelle — Entscheid des Vereins. Sie werden weder geladen noch
 *    geschrieben.
 *  - Die Daten liegen heute doppelt: in lsv07i_personen und in den alten
 *    Tabellen (mv_swimmers, lsv07i_trainer, lsv07i_tri_*). Gemeinsame Felder
 *    (Name, Geburtsdatum, E-Mail, DSV-ID, Telefon, Aktiv) werden beim
 *    Speichern überall mitgeschrieben, damit z. B. die Meldung das neue
 *    Geburtsdatum sieht. Weichen sie heute schon ab, zeigt die Tabelle das.
 *  - Speichern ist alles oder nichts: Erst wird jede Zeile geprüft (Werte,
 *    Konflikte), nur wenn alles stimmt, wird in einer Transaktion
 *    geschrieben.
 *  - Konflikt: Jede Zeile trägt einen Stand (Prüfsumme aller Werte). Hat
 *    jemand die Person inzwischen geändert, wird nicht überschrieben.
 *  - Protokoll nennt nur, WELCHE Felder geändert wurden, nicht die Werte.
 */
class LSV07I_Ajax_Personen_Tabelle {

    const MAX_ZEILEN  = 500;    // Zeilen je Speichern
    const MAX_MASSEN  = 2000;   // Personen je Massenaktion

    /** Feld => [ Quelle, Typ, Spalte in der Quelle, Beschriftung ] */
    const FELDER = [
        'vorname'             => [ 'p',   'name',       'vorname',          'Vorname' ],
        'nachname'            => [ 'p',   'name',       'nachname',         'Nachname' ],
        'geburtsdatum'        => [ 'p',   'geburt',     'geburtsdatum',     'Geburtsdatum' ],
        'geschlecht'          => [ 'p',   'geschlecht', 'geschlecht',       'Geschlecht' ],
        'email'               => [ 'p',   'email',      'email',            'E-Mail' ],
        'telefon'             => [ 'p',   'text60',     'telefon',          'Telefon' ],
        'dsv_id'              => [ 'p',   'text40',     'dsv_id',           'DSV-ID' ],
        'mitgliedsnummer'     => [ 'p',   'text40',     'mitgliedsnummer',  'Mitgliedsnummer' ],
        'aktiv'               => [ 'p',   'bool',       'aktiv',            'Aktiv' ],
        'notes'               => [ 'p',   'lang',       'notes',            'Notizen' ],
        'sw_attest'           => [ 'sw',  'datum',      'attest_expires',   'Attest bis' ],
        'sw_datenschutz'      => [ 'sw',  'bool',       'datenschutz',      'Datenschutz (Schwimmer)' ],
        'sw_notes'            => [ 'sw',  'lang',       'notes',            'Notizen (Schwimmer)' ],
        'tr_email_geschaeft'  => [ 'tr',  'email',      'email_geschaeft',  'E-Mail geschäftlich' ],
        'tr_trainervertrag'   => [ 'tr',  'bool',       'trainervertrag',   'Trainervertrag' ],
        'tr_fuehrungszeugnis' => [ 'tr',  'datum',      'fuehrungszeugnis', 'Führungszeugnis vom' ],
        'tr_verhaltenskodex'  => [ 'tr',  'bool',       'verhaltenskodex',  'Verhaltenskodex' ],
        'tr_datenschutz'      => [ 'tr',  'bool',       'datenschutz',      'Datenschutz (Trainer)' ],
        'tr_rettungsschwimmer'=> [ 'tr',  'datum',      'rettungsschwimmer','Rettungsschwimmer bis' ],
        'tr_trainerlizenz'    => [ 'tr',  'bool',       'trainerlizenz',    'Trainerlizenz' ],
        'tr_lizenznummer'     => [ 'tr',  'text60',     'lizenznummer',     'Lizenznummer' ],
        'tr_lizenz_gueltig'   => [ 'tr',  'datum',      'lizenz_gueltig',   'Lizenz gültig bis' ],
        'tri_notes'           => [ 'tri', 'lang',       'notes',            'Notizen (Triathlon)' ],
        'fit_notes'           => [ 'fs',  'lang',       'notes',            'Notizen (Fitness)' ],
    ];

    /**
     * Gemeinsame Felder: Personen-Feld => [ Quelle => Spalte(n) ].
     * Diese Spalten werden beim Speichern mitgeschrieben und beim Laden
     * verglichen.
     */
    const ABGLEICH = [
        'vorname'      => [ 'sw' => 'first_name', 'tri' => 'first_name', 'tr' => 'vorname', 'fs' => 'first_name' ],
        'nachname'     => [ 'sw' => 'last_name',  'tri' => 'last_name',  'fs' => 'last_name' ],
        'geburtsdatum' => [ 'sw' => 'birth_date', 'tri' => 'birth_date', 'tr' => 'geburtsdatum', 'fs' => 'birth_date' ],
        'email'        => [ 'sw' => 'email',      'tri' => 'email',      'tr' => 'email_privat', 'trt' => 'email', 'fs' => 'email', 'ft' => 'email' ],
        'telefon'      => [ 'tr' => 'telefon' ],
        'dsv_id'       => [ 'sw' => 'dsv_id' ],
        'aktiv'        => [ 'sw' => 'active',     'tri' => 'aktiv',      'tr' => 'aktiv',        'trt' => 'aktiv', 'fs' => 'aktiv', 'ft' => 'aktiv' ],
    ];

    const QUELLE_TEXT = [ 'sw' => 'Schwimmer', 'tr' => 'Trainer', 'tri' => 'Triathlon', 'trt' => 'Triathlon-Trainer', 'fs' => 'Fitness', 'ft' => 'Fitness-Trainer' ];
    /** Alte Datensätze: Art => [ Spalte in lsv07i_personen, Tabelle ] */
    const LEGACY = [ 'sw' => [ 'legacy_swimmer_id', 'mv_swimmers' ], 'tr' => [ 'legacy_trainer_id', 'lsv07i_trainer' ], 'tri' => [ 'legacy_tri_sportler_id', 'lsv07i_tri_sportler' ],
                     'trt' => [ 'legacy_tri_trainer_id', 'lsv07i_tri_trainer' ], 'fs' => [ 'legacy_fit_sportler_id', 'lsv07i_fit_sportler' ], 'ft' => [ 'legacy_fit_trainer_id', 'lsv07i_fit_trainer' ] ];

    public static function init() {
        foreach ( [ 'laden', 'speichern', 'massen' ] as $a ) {
            add_action( 'wp_ajax_lsv07i_pers_tab_' . $a, [ __CLASS__, $a ] );
        }
    }

    private static function require_admin() {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) LSV07I_Access::schluessel_abgelehnt();
        if ( ! LSV07I_Access::is_admin_raw() ) wp_send_json_error( [ 'message' => 'Keine Berechtigung.' ] );
    }

    private static function hat_tabelle( $t ) {
        global $wpdb;
        static $c = [];
        if ( ! isset( $c[ $t ] ) ) $c[ $t ] = (bool) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . $t ) ) );
        return $c[ $t ];
    }

    /* ── Laden ─────────────────────────────────────────────────────────── */

    public static function laden() {
        self::require_admin();
        $abgleich = class_exists( 'LSV07I_Personen_Abgleich' ) ? LSV07I_Personen_Abgleich::fehlende_verknuepfen() : [ 'verknuepft' => 0, 'neu' => 0 ];
        wp_send_json_success( [
            'abgleich'     => $abgleich,
            'zeilen'       => array_values( self::zeilen( null ) ),
            'felder'       => array_map( fn( $f ) => [ 'quelle' => $f[0], 'typ' => $f[1], 'label' => $f[3] ], self::FELDER ),
            'mannschaften' => self::mannschaften(),
        ] );
    }

    /** Mannschaften je Sparte: [ sparte => [ id => name ] ] */
    private static function mannschaften() {
        global $wpdb;
        $p = $wpdb->prefix;
        $out = [ 'schwimmen' => [], 'triathlon' => [], 'fitness' => [] ];
        foreach ( (array) $wpdb->get_results( "SELECT id, name FROM {$p}lsv07_gruppen ORDER BY name", ARRAY_A ) as $r ) $out['schwimmen'][ (int) $r['id'] ] = $r['name'];
        if ( self::hat_tabelle( 'lsv07i_tri_gruppen' ) ) foreach ( (array) $wpdb->get_results( "SELECT id, name FROM {$p}lsv07i_tri_gruppen ORDER BY name", ARRAY_A ) as $r ) $out['triathlon'][ (int) $r['id'] ] = $r['name'];
        if ( self::hat_tabelle( 'lsv07i_fit_gruppen' ) ) foreach ( (array) $wpdb->get_results( "SELECT id, name FROM {$p}lsv07i_fit_gruppen ORDER BY name", ARRAY_A ) as $r ) $out['fitness'][ (int) $r['id'] ] = $r['name'];
        return $out;
    }

    /**
     * Zeilen laden (alle oder nur $ids). Jede Zeile: id, werte (alle FELDER,
     * null = kein Datensatz dieser Art), hat (sw/tr/tri/trt), abweichungen,
     * nur-lesen-Angaben und stand (Prüfsumme der Werte).
     */
    private static function zeilen( $ids ) {
        if ( class_exists( 'LSV07I_Personen_Abgleich' ) ) LSV07I_Personen_Abgleich::schema();
        global $wpdb;
        $p = $wpdb->prefix;
        $wo = '';
        if ( $ids !== null ) {
            $ids = array_values( array_unique( array_filter( array_map( 'intval', (array) $ids ) ) ) );
            if ( ! $ids ) return [];
            $wo = ' WHERE id IN (' . implode( ',', $ids ) . ')';
        }
        $personen = (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen$wo ORDER BY nachname, vorname, id", ARRAY_A );
        if ( ! $personen ) return [];

        $sammle = function ( $spalte ) use ( $personen ) {
            return array_values( array_unique( array_filter( array_map( fn( $r ) => (int) $r[ $spalte ], $personen ) ) ) );
        };
        $lade = function ( $tabelle, $ids ) use ( $wpdb, $p ) {
            if ( ! $ids || ! self::hat_tabelle( $tabelle ) ) return [];
            $out = [];
            foreach ( (array) $wpdb->get_results( "SELECT * FROM {$p}$tabelle WHERE id IN (" . implode( ',', $ids ) . ')', ARRAY_A ) as $r ) $out[ (int) $r['id'] ] = $r;
            return $out;
        };
        $alt = [];
        foreach ( self::LEGACY as $art => [ $sp, $tab ] ) $alt[ $art ] = array_key_exists( $sp, $personen[0] ) ? $lade( $tab, $sammle( $sp ) ) : [];
        $pids = array_map( fn( $r ) => (int) $r['id'], $personen );
        $in   = implode( ',', $pids );

        $sr = [];
        foreach ( (array) $wpdb->get_results( "SELECT person_id, sparte, rolle FROM {$p}lsv07i_personen_sparten_rolle WHERE person_id IN ($in) AND aktiv = 1 ORDER BY sparte, rolle", ARRAY_A ) as $r ) {
            $sr[ (int) $r['person_id'] ][] = [ 'sparte' => $r['sparte'], 'rolle' => $r['rolle'] ];
        }
        $mn_namen = self::mannschaften();
        $mn = [];
        $mn_add = function ( $pid, $sparte, $rolle, $mid, $art ) use ( &$mn, $mn_namen ) {
            if ( ! $mid ) return;
            $k = $sparte . '|' . $rolle . '|' . $mid;
            if ( isset( $mn[ $pid ][ $k ] ) ) return;
            $mn[ $pid ][ $k ] = [ 'sparte' => $sparte, 'rolle' => $rolle, 'id' => (int) $mid, 'name' => $mn_namen[ $sparte ][ $mid ] ?? ( '#' . $mid ), 'art' => $art ];
        };
        foreach ( (array) $wpdb->get_results( "SELECT person_id, sparte, mannschaft_id, rolle FROM {$p}lsv07i_personen_mannschaft WHERE person_id IN ($in)", ARRAY_A ) as $r ) {
            $mn_add( (int) $r['person_id'], $r['sparte'], $r['rolle'], (int) $r['mannschaft_id'], 'person' );
        }
        // Zusätzlich, was in den alten Tabellen gilt (das ist, was der Rest des Plugins sieht)
        $p_von = [];
        foreach ( $personen as $r ) {
            foreach ( self::LEGACY as $q => [ $sp ] ) {
                if ( (int) ( $r[ $sp ] ?? 0 ) ) $p_von[ $q ][ (int) $r[ $sp ] ][] = (int) $r['id'];
            }
        }
        $legacy_mn = function ( $sql, $q, $sparte, $rolle, $art ) use ( $wpdb, $p_von, $mn_add ) {
            if ( empty( $p_von[ $q ] ) ) return;
            foreach ( (array) $wpdb->get_results( sprintf( $sql, implode( ',', array_keys( $p_von[ $q ] ) ) ), ARRAY_A ) as $r ) {
                foreach ( $p_von[ $q ][ (int) $r['lid'] ] ?? [] as $pid ) $mn_add( $pid, $sparte, $rolle, (int) $r['mid'], $art );
            }
        };
        $legacy_mn( "SELECT id AS lid, team_id AS mid FROM {$p}mv_swimmers WHERE id IN (%s)", 'sw', 'schwimmen', 'sportler', 'haupt' );
        if ( self::hat_tabelle( 'lsv07i_swimmer_gruppen' ) ) $legacy_mn( "SELECT swimmer_id AS lid, gruppe_id AS mid FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id IN (%s)", 'sw', 'schwimmen', 'sportler', 'zusatz' );
        if ( self::hat_tabelle( 'lsv07i_trainer_mannschaft' ) ) $legacy_mn( "SELECT trainer_id AS lid, mannschaft_id AS mid FROM {$p}lsv07i_trainer_mannschaft WHERE trainer_id IN (%s)", 'tr', 'schwimmen', 'trainer', 'legacy' );
        if ( self::hat_tabelle( 'lsv07i_tri_sportler_gruppe' ) ) $legacy_mn( "SELECT sportler_id AS lid, gruppe_id AS mid FROM {$p}lsv07i_tri_sportler_gruppe WHERE sportler_id IN (%s)", 'tri', 'triathlon', 'sportler', 'legacy' );
        if ( self::hat_tabelle( 'lsv07i_tri_trainer_gruppe' ) ) $legacy_mn( "SELECT trainer_id AS lid, gruppe_id AS mid FROM {$p}lsv07i_tri_trainer_gruppe WHERE trainer_id IN (%s)", 'trt', 'triathlon', 'trainer', 'legacy' );
        if ( self::hat_tabelle( 'lsv07i_fit_sportler_gruppe' ) ) $legacy_mn( "SELECT sportler_id AS lid, gruppe_id AS mid FROM {$p}lsv07i_fit_sportler_gruppe WHERE sportler_id IN (%s)", 'fs', 'fitness', 'sportler', 'legacy' );
        if ( self::hat_tabelle( 'lsv07i_fit_trainer_gruppe' ) ) $legacy_mn( "SELECT trainer_id AS lid, gruppe_id AS mid FROM {$p}lsv07i_fit_trainer_gruppe WHERE trainer_id IN (%s)", 'ft', 'fitness', 'trainer', 'legacy' );

        $kontakte = [];
        if ( ! empty( $p_von['sw'] ) && self::hat_tabelle( 'lsv07i_kontakte' ) ) {
            foreach ( (array) $wpdb->get_results( "SELECT swimmer_id, name, telefon, email FROM {$p}lsv07i_kontakte WHERE swimmer_id IN (" . implode( ',', array_keys( $p_von['sw'] ) ) . ') ORDER BY sort_order, id', ARRAY_A ) as $k ) {
                $kontakte[ (int) $k['swimmer_id'] ][] = trim( $k['name'] . ( $k['telefon'] !== '' ? ' (' . $k['telefon'] . ')' : '' ) . ( $k['email'] !== '' ? ' ' . $k['email'] : '' ) );
            }
        }

        $wp_namen = [];
        $uids = $sammle( 'wp_user_id' );
        if ( $uids ) foreach ( get_users( [ 'include' => $uids, 'fields' => [ 'ID', 'display_name', 'user_login' ] ] ) as $u ) $wp_namen[ (int) $u->ID ] = $u->display_name . ' (' . $u->user_login . ')';

        $out = [];
        foreach ( $personen as $r ) {
            $pid = (int) $r['id'];
            $q = [ 'p' => $r ];
            foreach ( self::LEGACY as $art => [ $sp ] ) $q[ $art ] = $alt[ $art ][ (int) ( $r[ $sp ] ?? 0 ) ] ?? null;
            $werte = [];
            foreach ( self::FELDER as $k => [ $quelle, $typ, $spalte ] ) {
                $werte[ $k ] = $q[ $quelle ] === null ? null : self::anzeige( $typ, $q[ $quelle ][ $spalte ] ?? null );
            }
            $abw = [];
            foreach ( self::ABGLEICH as $k => $ziele ) {
                $typ = self::FELDER[ $k ][1];
                foreach ( $ziele as $quelle => $spalte ) {
                    if ( $q[ $quelle ] === null ) continue;
                    $v = self::anzeige( $typ, $q[ $quelle ][ $spalte ] ?? null );
                    if ( (string) $v !== (string) $werte[ $k ] ) $abw[ $k ][] = [ 'quelle' => self::QUELLE_TEXT[ $quelle ], 'wert' => $v ];
                }
            }
            $sw_id = (int) $r['legacy_swimmer_id'];
            $out[ $pid ] = [
                'id'             => $pid,
                'werte'          => $werte,
                'hat'            => array_map( fn( $x ) => $x !== null, array_diff_key( $q, [ 'p' => 1 ] ) ),
                'abweichungen'   => (object) $abw,
                'wp_konto'       => (int) $r['wp_user_id'] ? ( $wp_namen[ (int) $r['wp_user_id'] ] ?? '(Konto gelöscht)' ) : '',
                'sparten_rollen' => $sr[ $pid ] ?? [],
                'mannschaften'   => array_values( $mn[ $pid ] ?? [] ),
                'kontakte'       => $q['sw'] !== null ? ( $kontakte[ $sw_id ] ?? [] ) : null,
                'stand'          => self::stand( $q ),
            ];
        }
        return $out;
    }

    /** Prüfsumme über alle Werte, die die Tabelle zeigt oder schreibt. */
    private static function stand( array $q ) {
        $teile = [];
        foreach ( self::FELDER as $k => [ $quelle, , $spalte ] ) $teile[] = $q[ $quelle ] === null ? null : (string) ( $q[ $quelle ][ $spalte ] ?? '' );
        foreach ( self::ABGLEICH as $ziele ) foreach ( $ziele as $quelle => $spalte ) $teile[] = $q[ $quelle ] === null ? null : (string) ( $q[ $quelle ][ $spalte ] ?? '' );
        $teile[] = $q['tr'] !== null ? (string) $q['tr']['name'] : null;
        $teile[] = $q['trt'] !== null ? (string) $q['trt']['name'] : null;
        $teile[] = ( $q['ft'] ?? null ) !== null ? (string) $q['ft']['name'] : null;
        return md5( wp_json_encode( $teile ) );
    }

    /** Zeichenzahl — ohne mbstring nicht abstürzen (wie im CSV-Import). */
    private static function laenge( $s ) {
        return function_exists( 'mb_strlen' ) ? mb_strlen( $s, 'UTF-8' ) : (int) preg_match_all( '/./us', (string) $s );
    }

    private static function anzeige( $typ, $v ) {
        if ( $typ === 'bool' ) return (int) $v ? 1 : 0;
        if ( $typ === 'datum' || $typ === 'geburt' ) return ( $v && $v !== '0000-00-00' ) ? (string) $v : '';
        return (string) ( $v ?? '' );
    }

    /* ── Speichern ─────────────────────────────────────────────────────── */

    /**
     * Wert prüfen und vereinheitlichen. Gibt [ wert ] zurück oder einen
     * Fehlertext (string).
     */
    private static function pruefen( $typ, $roh ) {
        if ( is_array( $roh ) || is_object( $roh ) ) return 'nicht lesbar';
        $v = trim( (string) $roh );
        switch ( $typ ) {
            case 'name':
                $v = sanitize_text_field( $v );
                if ( $v === '' ) return 'darf nicht leer sein';
                if ( self::laenge( $v ) > 80 ) return 'zu lang (höchstens 80 Zeichen)';
                return [ $v ];
            case 'text60':
            case 'text40':
                $v = sanitize_text_field( $v );
                $max = $typ === 'text60' ? 60 : 40;
                if ( self::laenge( $v ) > $max ) return "zu lang (höchstens $max Zeichen)";
                return [ $v ];
            case 'email':
                if ( $v === '' ) return [ '' ];
                if ( strlen( $v ) > 150 || ! is_email( $v ) ) return 'keine gültige E-Mail-Adresse';
                return [ sanitize_email( $v ) ];
            case 'geschlecht':
                $v = strtoupper( $v );
                if ( ! in_array( $v, [ '', 'M', 'W', 'D' ], true ) ) return 'nur m, w, d oder leer';
                return [ $v ];
            case 'bool':
                if ( ! in_array( $v, [ '0', '1' ], true ) ) return 'nur ja oder nein';
                return [ (int) $v ];
            case 'lang':
                $v = sanitize_textarea_field( $v );
                if ( self::laenge( $v ) > 5000 ) return 'zu lang (höchstens 5000 Zeichen)';
                return [ $v ];
            case 'datum':
            case 'geburt':
                if ( $v === '' ) return [ '' ];
                if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m ) || ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) ) return 'kein gültiges Datum';
                if ( (int) $m[1] < 1900 || (int) $m[1] > 2100 ) return 'Jahr ausserhalb 1900–2100';
                if ( $typ === 'geburt' && $v > current_time( 'Y-m-d' ) ) return 'liegt in der Zukunft';
                return [ $v ];
        }
        return 'unbekanntes Feld';
    }

    /** Wert für die Datenbank (leere Daten → NULL, wo die Spalte das erlaubt). */
    private static function db_wert( $typ, $v ) {
        if ( ( $typ === 'datum' || $typ === 'geburt' ) && $v === '' ) return null;
        if ( $typ === 'geschlecht' && $v === '' ) return null;
        return $v;
    }

    public static function speichern() {
        self::require_admin();
        $roh = json_decode( wp_unslash( (string) ( $_POST['aenderungen'] ?? '' ) ), true );
        if ( ! is_array( $roh ) || ! $roh ) wp_send_json_error( [ 'message' => 'Keine Änderungen empfangen.' ] );
        if ( count( $roh ) > self::MAX_ZEILEN ) wp_send_json_error( [ 'message' => 'Zu viele Zeilen auf einmal (höchstens ' . self::MAX_ZEILEN . ').' ] );

        $ids = [];
        foreach ( $roh as $z ) {
            if ( ! is_array( $z ) || ! isset( $z['id'], $z['felder'] ) || ! is_array( $z['felder'] ) || ! ctype_digit( (string) $z['id'] ) ) {
                wp_send_json_error( [ 'message' => 'Änderungen nicht lesbar.' ] );
            }
            $ids[] = (int) $z['id'];
        }
        if ( count( $ids ) !== count( array_unique( $ids ) ) ) wp_send_json_error( [ 'message' => 'Eine Person steht doppelt in den Änderungen.' ] );

        $jetzt = self::zeilen( $ids );
        $fehler = []; $konflikte = []; $plan = [];
        foreach ( $roh as $z ) {
            $id = (int) $z['id'];
            if ( ! isset( $jetzt[ $id ] ) ) { $fehler[] = [ 'id' => $id, 'feld' => '', 'text' => 'Person gibt es nicht mehr.' ]; continue; }
            $zeile = $jetzt[ $id ];
            $name  = $zeile['werte']['vorname'] . ' ' . $zeile['werte']['nachname'];
            if ( ! hash_equals( $zeile['stand'], (string) ( $z['stand'] ?? '' ) ) ) { $konflikte[] = [ 'id' => $id, 'name' => $name ]; continue; }
            if ( count( $z['felder'] ) > count( self::FELDER ) ) { $fehler[] = [ 'id' => $id, 'feld' => '', 'text' => 'Zu viele Felder.' ]; continue; }
            $neu = [];
            foreach ( $z['felder'] as $k => $v ) {
                if ( ! isset( self::FELDER[ $k ] ) ) { $fehler[] = [ 'id' => $id, 'feld' => (string) $k, 'text' => 'Unbekanntes Feld.' ]; continue; }
                [ $quelle, $typ, , $label ] = self::FELDER[ $k ];
                if ( $quelle !== 'p' && empty( $zeile['hat'][ $quelle ] ) ) { $fehler[] = [ 'id' => $id, 'feld' => $k, 'text' => "$name: $label gibt es hier nicht (kein " . self::QUELLE_TEXT[ $quelle ] . '-Datensatz).' ]; continue; }
                $w = self::pruefen( $typ, $v );
                if ( is_string( $w ) ) { $fehler[] = [ 'id' => $id, 'feld' => $k, 'text' => "$name, $label: $w." ]; continue; }
                // Geändert — oder gleich, aber ein verknüpfter Datensatz weicht ab:
                // dann wird angeglichen (überall derselbe Wert).
                if ( (string) $w[0] !== (string) $zeile['werte'][ $k ] || ! empty( $zeile['abweichungen']->$k ) ) $neu[ $k ] = $w[0];
            }
            if ( array_key_exists( 'geburtsdatum', $neu ) && $neu['geburtsdatum'] === '' && $zeile['hat']['sw'] ) {
                $fehler[] = [ 'id' => $id, 'feld' => 'geburtsdatum', 'text' => "$name: Schwimmer brauchen ein Geburtsdatum." ];
            }
            if ( $neu ) $plan[ $id ] = $neu;
        }
        if ( $fehler || $konflikte ) {
            wp_send_json_error( [
                'message'   => $konflikte
                    ? 'Nicht gespeichert: ' . count( $konflikte ) . ( count( $konflikte ) === 1 ? ' Person wurde' : ' Personen wurden' ) . ' inzwischen woanders geändert. Bitte neu laden und die Änderungen erneut eintragen.'
                    : 'Nicht gespeichert: Bitte die markierten Felder korrigieren.',
                'fehler'    => $fehler,
                'konflikte' => $konflikte,
            ] );
        }
        if ( ! $plan ) wp_send_json_success( [ 'anzahl' => 0, 'zeilen' => [], 'message' => 'Nichts geändert.' ] );

        global $wpdb;
        $p = $wpdb->prefix;
        $personen = [];
        foreach ( (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen WHERE id IN (" . implode( ',', array_keys( $plan ) ) . ')', ARRAY_A ) as $r ) $personen[ (int) $r['id'] ] = $r;
        $wpdb->query( 'START TRANSACTION' );
        foreach ( $plan as $id => $neu ) {
            $r = $personen[ $id ];
            $lid = []; $tab = [ 'p' => 'lsv07i_personen' ];
            foreach ( self::LEGACY as $art => [ $sp, $tb ] ) { $lid[ $art ] = (int) ( $r[ $sp ] ?? 0 ); $tab[ $art ] = $tb; }
            $upd = [];
            foreach ( $neu as $k => $v ) {
                [ $quelle, $typ, $spalte ] = self::FELDER[ $k ];
                $upd[ $quelle ][ $spalte ] = self::db_wert( $typ, $v );
                foreach ( self::ABGLEICH[ $k ] ?? [] as $q => $sp ) {
                    if ( ! $lid[ $q ] ) continue;
                    $upd[ $q ][ $sp ] = self::db_wert( $typ, $v );
                    if ( $q === 'tr' && $sp === 'email_privat' ) $upd['tr']['email'] = $v;   // alte Spalte, wie im Trainer-Dialog
                }
            }
            // Trainer-Namen: "Vorname Nachname" wie im Trainer-Dialog
            if ( isset( $neu['vorname'] ) || isset( $neu['nachname'] ) ) {
                $voll = trim( ( $neu['vorname'] ?? $r['vorname'] ) . ' ' . ( $neu['nachname'] ?? $r['nachname'] ) );
                if ( $lid['tr'] )  $upd['tr']['name']  = $voll;
                if ( $lid['trt'] ) $upd['trt']['name'] = $voll;
                if ( $lid['ft'] )  $upd['ft']['name']  = $voll;
            }
            foreach ( $upd as $q => $daten ) {
                $wo = $q === 'p' ? $id : $lid[ $q ];
                if ( $q !== 'p' && ! self::hat_tabelle( $tab[ $q ] ) ) continue;
                if ( $wpdb->update( $p . $tab[ $q ], $daten, [ 'id' => $wo ] ) === false ) {
                    $wpdb->query( 'ROLLBACK' );
                    wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Nicht gespeichert — es wurde nichts geändert.' ) ] );
                }
            }
        }
        $wpdb->query( 'COMMIT' );
        foreach ( $plan as $id => $neu ) {
            LSV07I_Log::write( 'personen.tabelle', [
                'bereich' => 'Admin', 'ziel_typ' => 'person', 'ziel_id' => $id,
                'ziel_name' => trim( ( $neu['vorname'] ?? $personen[ $id ]['vorname'] ) . ' ' . ( $neu['nachname'] ?? $personen[ $id ]['nachname'] ) ),
                'details' => 'Tabelle: ' . implode( ', ', array_map( fn( $k ) => self::FELDER[ $k ][3], array_keys( $neu ) ) ),
            ] );
        }
        $n = count( $plan );
        wp_send_json_success( [ 'anzahl' => $n, 'zeilen' => array_values( self::zeilen( array_keys( $plan ) ) ),
            'message' => $n === 1 ? '1 Person gespeichert.' : $n . ' Personen gespeichert.' ] );
    }

    /* ── Massenaktionen ────────────────────────────────────────────────── */

    public static function massen() {
        self::require_admin();
        global $wpdb;
        $p = $wpdb->prefix;
        $ids = json_decode( wp_unslash( (string) ( $_POST['ids'] ?? '' ) ), true );
        if ( ! is_array( $ids ) || ! $ids ) wp_send_json_error( [ 'message' => 'Keine Personen gewählt.' ] );
        if ( count( $ids ) > self::MAX_MASSEN ) wp_send_json_error( [ 'message' => 'Zu viele Personen auf einmal.' ] );
        foreach ( $ids as $i ) if ( ! is_int( $i ) && ! ( is_string( $i ) && ctype_digit( $i ) ) ) wp_send_json_error( [ 'message' => 'Auswahl nicht lesbar.' ] );
        $ids = array_values( array_unique( array_map( 'intval', $ids ) ) );
        $aktion = (string) ( $_POST['aktion'] ?? '' );
        if ( ! in_array( $aktion, [ 'aktiv', 'inaktiv', 'rolle_add', 'rolle_weg', 'mannschaft_add', 'mannschaft_weg' ], true ) ) wp_send_json_error( [ 'message' => 'Unbekannte Aktion.' ] );
        $sparte = (string) ( $_POST['sparte'] ?? '' );
        $rolle  = (string) ( $_POST['rolle'] ?? '' );
        $mid    = absint( $_POST['mannschaft_id'] ?? 0 );
        if ( $aktion !== 'aktiv' && $aktion !== 'inaktiv' ) {
            if ( ! in_array( $sparte, LSV07I_Personen::SPARTEN, true ) || ! in_array( $rolle, LSV07I_Personen::ROLLEN, true ) ) wp_send_json_error( [ 'message' => 'Bitte Sparte und Rolle wählen.' ] );
        }
        $mn_name = '';
        if ( $aktion === 'mannschaft_add' || $aktion === 'mannschaft_weg' ) {
            $mn = self::mannschaften();
            if ( ! $mid || ! isset( $mn[ $sparte ][ $mid ] ) ) wp_send_json_error( [ 'message' => 'Diese Mannschaft gibt es in der Sparte nicht.' ] );
            $mn_name = $mn[ $sparte ][ $mid ];
        }

        $personen = [];
        foreach ( (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen WHERE id IN (" . implode( ',', $ids ) . ')', ARRAY_A ) as $r ) $personen[ (int) $r['id'] ] = $r;
        if ( count( $personen ) !== count( $ids ) ) wp_send_json_error( [ 'message' => 'Mindestens eine gewählte Person gibt es nicht mehr. Bitte neu laden.' ] );

        $ok = true; $q = function ( $sql ) use ( $wpdb, &$ok ) { if ( $wpdb->query( $sql ) === false ) $ok = false; };
        $geaendert = 0; $ohne = []; $uebersprungen = [];
        $wpdb->query( 'START TRANSACTION' );
        foreach ( $personen as $id => $r ) {
            $name = $r['vorname'] . ' ' . $r['nachname'];
            $sw = (int) $r['legacy_swimmer_id']; $tr = (int) $r['legacy_trainer_id']; $tri = (int) $r['legacy_tri_sportler_id']; $trt = (int) $r['legacy_tri_trainer_id'];
            $fs = (int) ( $r['legacy_fit_sportler_id'] ?? 0 ); $ft = (int) ( $r['legacy_fit_trainer_id'] ?? 0 );
            switch ( $aktion ) {
                case 'aktiv':
                case 'inaktiv':
                    $a = $aktion === 'aktiv' ? 1 : 0;
                    $q( $wpdb->prepare( "UPDATE {$p}lsv07i_personen SET aktiv = %d WHERE id = %d", $a, $id ) );
                    if ( $sw )  $q( $wpdb->prepare( "UPDATE {$p}mv_swimmers SET active = %d WHERE id = %d", $a, $sw ) );
                    if ( $tr )  $q( $wpdb->prepare( "UPDATE {$p}lsv07i_trainer SET aktiv = %d WHERE id = %d", $a, $tr ) );
                    if ( $tri && self::hat_tabelle( 'lsv07i_tri_sportler' ) ) $q( $wpdb->prepare( "UPDATE {$p}lsv07i_tri_sportler SET aktiv = %d WHERE id = %d", $a, $tri ) );
                    if ( $trt && self::hat_tabelle( 'lsv07i_tri_trainer' ) )  $q( $wpdb->prepare( "UPDATE {$p}lsv07i_tri_trainer SET aktiv = %d WHERE id = %d", $a, $trt ) );
                    if ( $fs && self::hat_tabelle( 'lsv07i_fit_sportler' ) )  $q( $wpdb->prepare( "UPDATE {$p}lsv07i_fit_sportler SET aktiv = %d WHERE id = %d", $a, $fs ) );
                    if ( $ft && self::hat_tabelle( 'lsv07i_fit_trainer' ) )   $q( $wpdb->prepare( "UPDATE {$p}lsv07i_fit_trainer SET aktiv = %d WHERE id = %d", $a, $ft ) );
                    $geaendert++;
                    break;

                case 'rolle_add':
                    $q( $wpdb->prepare( "INSERT INTO {$p}lsv07i_personen_sparten_rolle (person_id, sparte, rolle, aktiv) VALUES (%d, %s, %s, 1) ON DUPLICATE KEY UPDATE aktiv = 1", $id, $sparte, $rolle ) );
                    $geaendert++;
                    break;

                case 'rolle_weg':
                    $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_personen_sparten_rolle WHERE person_id = %d AND sparte = %s AND rolle = %s", $id, $sparte, $rolle ) );
                    $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_personen_mannschaft WHERE person_id = %d AND sparte = %s AND rolle = %s", $id, $sparte, $rolle ) );
                    $geaendert++;
                    break;

                case 'mannschaft_add':
                    $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_personen_mannschaft (person_id, sparte, mannschaft_id, rolle) VALUES (%d, %s, %d, %s)", $id, $sparte, $mid, $rolle ) );
                    $q( $wpdb->prepare( "INSERT INTO {$p}lsv07i_personen_sparten_rolle (person_id, sparte, rolle, aktiv) VALUES (%d, %s, %s, 1) ON DUPLICATE KEY UPDATE aktiv = 1", $id, $sparte, $rolle ) );
                    $mit = true;
                    if ( $sparte === 'schwimmen' && $rolle === 'sportler' && $sw ) {
                        $team = (int) $wpdb->get_var( $wpdb->prepare( "SELECT team_id FROM {$p}mv_swimmers WHERE id = %d", $sw ) );
                        if ( ! $team ) $q( $wpdb->prepare( "UPDATE {$p}mv_swimmers SET team_id = %d WHERE id = %d", $mid, $sw ) );
                        elseif ( $team !== $mid ) $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_swimmer_gruppen (swimmer_id, gruppe_id) VALUES (%d, %d)", $sw, $mid ) );
                    } elseif ( $sparte === 'schwimmen' && $rolle === 'trainer' && $tr ) {
                        $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_trainer_mannschaft (trainer_id, mannschaft_id) VALUES (%d, %d)", $tr, $mid ) );
                    } elseif ( $sparte === 'triathlon' && $rolle === 'sportler' && $tri && self::hat_tabelle( 'lsv07i_tri_sportler_gruppe' ) ) {
                        $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_tri_sportler_gruppe (sportler_id, gruppe_id) VALUES (%d, %d)", $tri, $mid ) );
                    } elseif ( $sparte === 'triathlon' && $rolle === 'trainer' && $trt && self::hat_tabelle( 'lsv07i_tri_trainer_gruppe' ) ) {
                        $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_tri_trainer_gruppe (trainer_id, gruppe_id) VALUES (%d, %d)", $trt, $mid ) );
                    } elseif ( $sparte === 'fitness' && $rolle === 'sportler' && $fs && self::hat_tabelle( 'lsv07i_fit_sportler_gruppe' ) ) {
                        $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_fit_sportler_gruppe (sportler_id, gruppe_id) VALUES (%d, %d)", $fs, $mid ) );
                    } elseif ( $sparte === 'fitness' && $rolle === 'trainer' && $ft && self::hat_tabelle( 'lsv07i_fit_trainer_gruppe' ) ) {
                        $q( $wpdb->prepare( "INSERT IGNORE INTO {$p}lsv07i_fit_trainer_gruppe (trainer_id, gruppe_id) VALUES (%d, %d)", $ft, $mid ) );
                    } else {
                        $mit = false;
                    }
                    if ( ! $mit ) $ohne[] = $name;
                    $geaendert++;
                    break;

                case 'mannschaft_weg':
                    if ( $sparte === 'schwimmen' && $rolle === 'sportler' && $sw ) {
                        $team = (int) $wpdb->get_var( $wpdb->prepare( "SELECT team_id FROM {$p}mv_swimmers WHERE id = %d", $sw ) );
                        if ( $team === $mid ) {
                            // Hauptmannschaft: nur, wenn eine Zusatz-Mannschaft nachrücken kann
                            $nach = (int) $wpdb->get_var( $wpdb->prepare( "SELECT gruppe_id FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id = %d AND gruppe_id <> %d ORDER BY gruppe_id LIMIT 1", $sw, $mid ) );
                            if ( ! $nach ) { $uebersprungen[] = $name; break; }
                            $q( $wpdb->prepare( "UPDATE {$p}mv_swimmers SET team_id = %d WHERE id = %d", $nach, $sw ) );
                            $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id = %d AND gruppe_id = %d", $sw, $nach ) );
                        }
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id = %d AND gruppe_id = %d", $sw, $mid ) );
                    } elseif ( $sparte === 'schwimmen' && $rolle === 'trainer' && $tr ) {
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_trainer_mannschaft WHERE trainer_id = %d AND mannschaft_id = %d", $tr, $mid ) );
                    } elseif ( $sparte === 'triathlon' && $rolle === 'sportler' && $tri && self::hat_tabelle( 'lsv07i_tri_sportler_gruppe' ) ) {
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_tri_sportler_gruppe WHERE sportler_id = %d AND gruppe_id = %d", $tri, $mid ) );
                    } elseif ( $sparte === 'triathlon' && $rolle === 'trainer' && $trt && self::hat_tabelle( 'lsv07i_tri_trainer_gruppe' ) ) {
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_tri_trainer_gruppe WHERE trainer_id = %d AND gruppe_id = %d", $trt, $mid ) );
                    } elseif ( $sparte === 'fitness' && $rolle === 'sportler' && $fs && self::hat_tabelle( 'lsv07i_fit_sportler_gruppe' ) ) {
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_fit_sportler_gruppe WHERE sportler_id = %d AND gruppe_id = %d", $fs, $mid ) );
                    } elseif ( $sparte === 'fitness' && $rolle === 'trainer' && $ft && self::hat_tabelle( 'lsv07i_fit_trainer_gruppe' ) ) {
                        $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_fit_trainer_gruppe WHERE trainer_id = %d AND gruppe_id = %d", $ft, $mid ) );
                    }
                    $q( $wpdb->prepare( "DELETE FROM {$p}lsv07i_personen_mannschaft WHERE person_id = %d AND sparte = %s AND mannschaft_id = %d AND rolle = %s", $id, $sparte, $mid, $rolle ) );
                    $geaendert++;
                    break;
            }
            if ( ! $ok ) break;
        }
        if ( ! $ok ) {
            $wpdb->query( 'ROLLBACK' );
            wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Nicht ausgeführt — es wurde nichts geändert.' ) ] );
        }
        $wpdb->query( 'COMMIT' );

        $texte = [ 'aktiv' => 'aktiv gesetzt', 'inaktiv' => 'inaktiv gesetzt', 'rolle_add' => "Rolle $sparte: $rolle zugewiesen", 'rolle_weg' => "Rolle $sparte: $rolle entfernt",
                   'mannschaft_add' => "zu „{$mn_name}“ ($rolle) hinzugefügt", 'mannschaft_weg' => "aus „{$mn_name}“ ($rolle) entfernt" ];
        LSV07I_Log::write( 'personen.massen', [ 'bereich' => 'Admin', 'ziel_typ' => 'person', 'ziel_id' => 0, 'ziel_name' => $geaendert . ' Personen',
            'details' => 'Massenaktion: ' . $texte[ $aktion ] . ' (' . $geaendert . ' Personen' . ( $uebersprungen ? ', ' . count( $uebersprungen ) . ' übersprungen' : '' ) . ')' ] );
        $msg = $geaendert . ( $geaendert === 1 ? ' Person ' : ' Personen ' ) . $texte[ $aktion ] . '.';
        if ( $ohne ) $msg .= ' ' . count( $ohne ) . ' davon ohne ' . ( $rolle === 'trainer' ? 'Trainer' : 'Sportler' ) . '-Datensatz in der Sparte: nur in der Personenverwaltung eingetragen.';
        if ( $uebersprungen ) $msg .= ' Übersprungen (Hauptmannschaft, keine andere zum Nachrücken): ' . implode( ', ', $uebersprungen ) . '.';
        wp_send_json_success( [ 'geaendert' => $geaendert, 'ohne_datensatz' => $ohne, 'uebersprungen' => $uebersprungen,
            'zeilen' => array_values( self::zeilen( array_keys( $personen ) ) ), 'message' => $msg ] );
    }
}
