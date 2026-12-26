<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Personen_Fusion (9.22.0)
 * -------------------------------
 * Doppelte Personen zusammenführen — mit Rückgängig für 30 Tage.
 *
 * Ablauf:
 *  1. vorschlaege  — mögliche Dubletten (gleicher Name + Geburtsdatum,
 *                    gleiche DSV-ID, gleiche E-Mail).
 *  2. vorschau     — beide Personen nebeneinander, was umzieht, welche
 *                    Doppelungen wie gelöst werden, was die Fusion sperrt.
 *                    Dazu ein Stand (Prüfsumme), damit zwischen Vorschau
 *                    und Ausführen nichts unbemerkt anders wird.
 *  3. ausfuehren   — in EINER Transaktion: alle Verweise der zweiten
 *                    Person (B) gehen auf die bleibende (A) über, auch in
 *                    den alten Tabellen (Schwimmer, Trainer, Triathlon) und
 *                    in SwimView. Danach wird B gelöscht.
 *  4. zurueck      — nimmt eine Fusion zurück, solange sie nicht älter als
 *                    30 Tage ist.
 *
 * Rückgängig: Jeder einzelne Schritt (geänderte Spalte, gelöschte oder
 * neu angelegte Zeile) steht in einem Journal. Das Journal enthält Daten
 * der gelöschten Person und liegt darum VERSCHLÜSSELT im Tresor
 * (AES-256-GCM, an die Fusion gebunden). Nach 30 Tagen, nach dem
 * Zurücknehmen oder bei einer Datenschutz-Löschung wird es gelöscht. Kann
 * der Tresor nicht verschlüsseln, wird NICHT fusioniert.
 *
 * Doppelungen (beide Personen haben denselben Eintrag):
 *  - reine Zuordnungen (Mannschaft, Rolle, Abzeichen, Ausschluss,
 *    Springer, Gelesen): der Eintrag von B fällt weg — es geht nichts
 *    verloren;
 *  - Anwesenheit im selben Training / Wettkampf / Mannschaftsbuch-Tag:
 *    der Eintrag von A bleibt;
 *  - Bestzeit auf derselben Strecke: die schnellere bleibt;
 *  - Start im selben Wettkampf derselben Meldung: der von A bleibt;
 *  - Trainer-Bankdaten bei beiden: die von A bleiben;
 *  - Abrechnung im selben Quartal, Reflexionsbogen in derselben Saison:
 *    SPERREN die Fusion — Geld und Texte der Sportler werden nicht von
 *    Hand-zu-Hand vereinigt. Erst klären, dann fusionieren.
 * Alles, was wegfällt, steht im Journal und kommt beim Zurücknehmen
 * wieder.
 *
 * WordPress-Konten werden nie gelöscht. Haben beide eins, wählt der Admin,
 * welches bleibt; das andere ist danach keiner Person zugeordnet.
 */
class LSV07I_Personen_Fusion {

    const TAGE = 30;

    /** Personenfelder, die in der Vorschau gewählt werden. */
    const FELDER = [
        'vorname' => 'Vorname', 'nachname' => 'Nachname', 'geburtsdatum' => 'Geburtsdatum', 'geschlecht' => 'Geschlecht',
        'email' => 'E-Mail', 'telefon' => 'Telefon', 'dsv_id' => 'DSV-ID', 'mitgliedsnummer' => 'Mitgliedsnummer',
        'aktiv' => 'Aktiv', 'notes' => 'Notizen',
    ];
    const TYP = [ 'vorname' => 'name', 'nachname' => 'name', 'geburtsdatum' => 'geburt', 'geschlecht' => 'geschlecht', 'email' => 'email',
                  'telefon' => 'text60', 'dsv_id' => 'text40', 'mitgliedsnummer' => 'text40', 'aktiv' => 'bool', 'notes' => 'lang' ];

    /**
     * Verweise je Art: [ Tabelle, Spalte, Zusatzbedingung, Doppel-Schlüssel (weitere Spalten), Regel, Titel ]
     * Regel: weg (B fällt weg) | a (A bleibt) | schneller | sperren | frei (keine Doppelung möglich)
     */
    const VERWEISE = [
        'p' => [
            [ 'lsv07i_personen_sparten_rolle', 'person_id', '', [ 'sparte', 'rolle' ], 'weg', 'Sparten/Rollen' ],
            [ 'lsv07i_personen_mannschaft', 'person_id', '', [ 'sparte', 'mannschaft_id', 'rolle' ], 'weg', 'Mannschaften (Personenverwaltung)' ],
            [ 'lsv07i_personen_migration_log', 'person_id', '', [], 'frei', 'Übernahme-Protokoll' ],
        ],
        'sw' => [
            [ 'lsv07i_swimmer_gruppen', 'swimmer_id', '', [ 'gruppe_id' ], 'weg', 'Zusatz-Mannschaften' ],
            [ 'lsv07i_anwesenheit_eintraege', 'teilnehmer_id', "teilnehmer_typ = 'schwimmer'", [ 'anwesenheit_id' ], 'a', 'Anwesenheiten im Training' ],
            [ 'lsv07i_wettkampf_anw_eintraege', 'teilnehmer_id', "teilnehmer_typ = 'schwimmer'", [ 'wk_anwesenheit_id' ], 'a', 'Anwesenheiten bei Wettkämpfen' ],
            [ 'lsv07i_mb_anwesenheit', 'schwimmer_id', '', [ 'tag_id' ], 'a', 'Mannschaftsbuch: Anwesenheit' ],
            [ 'lsv07i_mb_eintrag', 'schwimmer_id', '', [], 'frei', 'Mannschaftsbuch: Einträge' ],
            /* 9.30.0: Bestzeiten sind ein Verlauf — alle Zeiten beider Personen bleiben, nur exakt gleiche (Strecke, Zeit, Datum) fallen weg. */
            [ 'lsv07i_bestzeiten', 'swimmer_id', '', [ 'strecke', 'zeit_sek', 'datum' ], 'weg', 'Bestzeiten' ],
            [ 'lsv07i_meldung_start', 'schwimmer_id', '', [ 'meldung_id', 'wettkampf_nr' ], 'a', 'Wettkampf-Meldungen' ],
            [ 'lsv07i_abzeichen_vergabe', 'swimmer_id', '', [ 'abzeichen_id' ], 'weg', 'Abzeichen' ],
            [ 'lsv07i_kontakte', 'swimmer_id', '', [], 'frei', 'Notfallkontakte' ],
            [ 'lsv07i_schwimmer_dateien', 'schwimmer_id', '', [], 'frei', 'Dateien (Atteste u. a.)' ],
            [ 'lsv07i_refl_bogen', 'swimmer_id', '', [ 'saison_id' ], 'sperren', 'Reflexionsbögen' ],
            [ 'lsv07s_nachricht', 'schwimmer_id', 'schwimmer_id <> 0', [], 'frei', 'SwimView: Nachrichten' ],
            [ 'lsv07s_gelesen', 'schwimmer_id', '', [ 'nachricht_id' ], 'weg', 'SwimView: gelesen' ],
            [ 'lsv07s_code', 'schwimmer_id', '', [], 'a1', 'SwimView: Zugangscode' ],
            [ 'lsv07s_spur', 'schwimmer_id', 'schwimmer_id <> 0', [], 'frei', 'SwimView: Protokoll' ],
        ],
        'tr' => [
            [ 'lsv07i_trainer_mannschaft', 'trainer_id', '', [ 'mannschaft_id' ], 'weg', 'Betreute Mannschaften' ],
            [ 'lsv07i_anwesenheit_eintraege', 'teilnehmer_id', "teilnehmer_typ = 'trainer'", [ 'anwesenheit_id' ], 'a', 'Anwesenheiten als Trainer' ],
            [ 'lsv07i_wettkampf_anw_eintraege', 'teilnehmer_id', "teilnehmer_typ = 'trainer'", [ 'wk_anwesenheit_id' ], 'a', 'Wettkampf-Einsätze als Trainer' ],
            [ 'lsv07i_anwesenheit_ausschluss', 'trainer_id', '', [ 'slot_id' ], 'weg', 'Ausschlüsse' ],
            [ 'lsv07i_springer', 'trainer_id', '', [ 'slot_id', 'training_datum' ], 'weg', 'Springer-Einsätze' ],
            [ 'lsv07i_abrechnung', 'trainer_id', '', [ 'bereich', 'quartal', 'jahr' ], 'sperren', 'Abrechnungen' ],
            [ 'lsv07i_trainer_stammdaten', 'trainer_id', '', [], 'a1', 'Bankdaten/Adresse' ],
        ],
        'tri' => [
            [ 'lsv07i_tri_sportler_gruppe', 'sportler_id', '', [ 'gruppe_id' ], 'weg', 'Triathlon-Gruppen' ],
            [ 'lsv07i_tri_anwesenheit_eintraege', 'sportler_id', '', [ 'anwesenheit_id' ], 'a', 'Triathlon-Anwesenheiten' ],
        ],
        'trt' => [
            [ 'lsv07i_tri_trainer_gruppe', 'trainer_id', '', [ 'gruppe_id' ], 'weg', 'Triathlon-Gruppen (Trainer)' ],
        ],
        'fs' => [
            [ 'lsv07i_fit_sportler_gruppe', 'sportler_id', '', [ 'gruppe_id' ], 'weg', 'Fitness-Gruppen' ],
            [ 'lsv07i_fit_anwesenheit_eintraege', 'sportler_id', '', [ 'anwesenheit_id' ], 'a', 'Fitness-Anwesenheiten' ],
        ],
        'ft' => [
            [ 'lsv07i_fit_trainer_gruppe', 'trainer_id', '', [ 'gruppe_id' ], 'weg', 'Fitness-Gruppen (Trainer)' ],
        ],
    ];
    const LEGACY = [ 'sw' => [ 'legacy_swimmer_id', 'mv_swimmers', 'Schwimmer' ], 'tr' => [ 'legacy_trainer_id', 'lsv07i_trainer', 'Trainer' ],
                     'tri' => [ 'legacy_tri_sportler_id', 'lsv07i_tri_sportler', 'Triathlon' ], 'trt' => [ 'legacy_tri_trainer_id', 'lsv07i_tri_trainer', 'Triathlon-Trainer' ],
                     'fs' => [ 'legacy_fit_sportler_id', 'lsv07i_fit_sportler', 'Fitness' ], 'ft' => [ 'legacy_fit_trainer_id', 'lsv07i_fit_trainer', 'Fitness-Trainer' ] ];

    public static function init() {
        foreach ( [ 'vorschlaege', 'vorschau', 'ausfuehren', 'liste', 'zurueck', 'sammel' ] as $a ) add_action( 'wp_ajax_lsv07i_fusion_' . $a, [ __CLASS__, $a ] );
        add_action( 'lsv07i_fusion_aufraeumen', [ __CLASS__, 'aufraeumen' ] );
        if ( ! wp_next_scheduled( 'lsv07i_fusion_aufraeumen' ) ) wp_schedule_event( strtotime( 'tomorrow 3:17' ), 'daily', 'lsv07i_fusion_aufraeumen' );
    }

    private static function require_admin() {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) LSV07I_Access::schluessel_abgelehnt();
        if ( ! LSV07I_Access::is_admin_raw() ) wp_send_json_error( [ 'message' => 'Keine Berechtigung.' ] );
    }

    private static function da( $t ) {
        global $wpdb;
        static $c = [];
        if ( ! isset( $c[ $t ] ) ) $c[ $t ] = (bool) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . $t ) ) );
        return $c[ $t ];
    }

    public static function tabelle() {
        global $wpdb;
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}lsv07i_fusion (
            id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
            erstellt_am  DATETIME NOT NULL,
            erstellt_von BIGINT UNSIGNED NOT NULL DEFAULT 0,
            bleibt_id    INT UNSIGNED NOT NULL,
            weg_id       INT UNSIGNED NOT NULL,
            bleibt_name  VARCHAR(200) NOT NULL DEFAULT '',
            weg_name     VARCHAR(200) NOT NULL DEFAULT '',
            status       VARCHAR(20) NOT NULL DEFAULT 'aktiv',
            ablauf       DATETIME NOT NULL,
            journal      LONGTEXT NULL,
            zurueck_am   DATETIME NULL,
            zurueck_von  BIGINT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (id),
            KEY idx_bleibt (bleibt_id),
            KEY idx_status (status, ablauf)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
    }

    /** Abgelaufene Journale löschen (Datensparsamkeit). Die Zeile bleibt als Nachweis ohne Inhalt. */
    public static function aufraeumen() {
        global $wpdb;
        if ( ! self::da( 'lsv07i_fusion' ) ) return;
        $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}lsv07i_fusion SET journal = NULL, status = 'abgelaufen' WHERE status = 'aktiv' AND ablauf < %s", current_time( 'mysql' ) ) );
        $wpdb->query( "UPDATE {$wpdb->prefix}lsv07i_fusion SET journal = NULL WHERE status <> 'aktiv' AND journal IS NOT NULL" );
    }

    /* ── Vorschläge ────────────────────────────────────────────────────── */

    private static function norm( $s ) {
        $s = strtr( (string) $s, [ 'Ä' => 'ae', 'Ö' => 'oe', 'Ü' => 'ue', 'ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss' ] );
        $s = function_exists( 'remove_accents' ) ? remove_accents( $s ) : $s;
        return preg_replace( '/[^a-z0-9]/', '', strtolower( $s ) );
    }

    /**
     * 9.40.1: Zusammenführen nur, wenn Vorname und Nachname EXAKT gleich
     * sind (Leerzeichen am Rand und doppelte Leerzeichen zählen nicht;
     * Groß-/Kleinschreibung und Umlaute schon) und das Geburtsdatum gleich
     * ist — oder genau einen Tag abweicht (bekannter Fehler beim Einlesen:
     * das Duplikat steht einen Tag früher). Ohne Geburtsdatum keine
     * Zusammenführung.
     */
    private static function name_schluessel( array $r ) {
        $n = fn( $s ) => preg_replace( '/\s+/u', ' ', trim( (string) $s ) );
        if ( $n( $r['vorname'] ?? '' ) === '' || $n( $r['nachname'] ?? '' ) === '' || self::geb_tag( $r ) === null ) return null;
        return $n( $r['vorname'] ) . "\n" . $n( $r['nachname'] );
    }
    /** Geburtsdatum als Tageszahl (UTC, ohne Zeitzonenfehler) oder null. */
    private static function geb_tag( array $r ) {
        $g = (string) ( $r['geburtsdatum'] ?? '' );
        if ( ! preg_match( '/^(\d{4})-(\d\d)-(\d\d)$/', $g, $x ) || $g === '0000-00-00' || ! checkdate( (int) $x[2], (int) $x[3], (int) $x[1] ) ) return null;
        return intdiv( gmmktime( 12, 0, 0, (int) $x[2], (int) $x[3], (int) $x[1] ), 86400 );
    }
    /** 0 = gleiches Geburtsdatum, 1 = ein Tag Unterschied, null = passt nicht */
    private static function abweichung( array $a, array $b ) {
        $ka = self::name_schluessel( $a );
        if ( $ka === null || $ka !== self::name_schluessel( $b ) ) return null;
        $d = abs( self::geb_tag( $a ) - self::geb_tag( $b ) );
        return $d <= 1 ? $d : null;
    }
    private static function exakt_gleich( array $a, array $b ) { return self::abweichung( $a, $b ) !== null; }
    const NUR_EXAKT = 'Zusammenführen geht nur, wenn Vorname und Nachname exakt gleich sind und das Geburtsdatum gleich ist (oder genau einen Tag abweicht).';

    public static function vorschlaege() {
        self::require_admin();
        global $wpdb;
        if ( class_exists( 'LSV07I_Personen_Abgleich' ) ) LSV07I_Personen_Abgleich::fehlende_verknuepfen();
        // Optional nur eine Sparte/Rolle (Reiter Trainer bzw. Sportler)
        $wo = '';
        $sparte = (string) ( $_POST['sparte'] ?? '' ); $rolle = (string) ( $_POST['rolle'] ?? '' );
        if ( $sparte !== '' || $rolle !== '' ) {
            if ( ! in_array( $sparte, LSV07I_Personen::SPARTEN, true ) || ! in_array( $rolle, LSV07I_Personen::ROLLEN, true ) ) wp_send_json_error( [ 'message' => 'Unbekannte Sparte oder Rolle.' ] );
            $sp = '';
            foreach ( LSV07I_Personen_Abgleich::ARTEN as [ $s, , $sa, $ro ] ) if ( $sa === $sparte && $ro === $rolle ) $sp = $s;
            $wo = $wpdb->prepare( " WHERE $sp IS NOT NULL OR id IN ( SELECT person_id FROM {$wpdb->prefix}lsv07i_personen_sparten_rolle WHERE sparte = %s AND rolle = %s AND aktiv = 1 )", $sparte, $rolle );
        }
        $rows = (array) $wpdb->get_results( "SELECT id, vorname, nachname, geburtsdatum, email, dsv_id, aktiv FROM {$wpdb->prefix}lsv07i_personen$wo ORDER BY nachname, vorname, id", ARRAY_A );
        $gruppen = [];
        foreach ( $rows as $r ) {
            // 9.40.1: nur exakt gleicher Vorname und Nachname (Geburtsdatum unten: gleich oder ±1 Tag)
            $k = self::name_schluessel( $r );
            if ( $k !== null ) $gruppen[ 'n:' . $k ][] = $r;
        }
        $paare = [];
        foreach ( $gruppen as $k => $g ) {
            if ( count( $g ) < 2 || count( $g ) > 20 ) continue;
            for ( $i = 0; $i < count( $g ); $i++ ) for ( $j = $i + 1; $j < count( $g ); $j++ ) {
                [ $a, $b ] = [ $g[ $i ], $g[ $j ] ];
                $abw = self::abweichung( $a, $b );
                if ( $abw === null ) continue;   // Namensvetter (Geburtsdatum mehr als einen Tag auseinander)
                $key = min( $a['id'], $b['id'] ) . '-' . max( $a['id'], $b['id'] );
                $grund = $abw === 0 ? 'gleicher Name und Geburtstag' : 'gleicher Name, Geburtstag einen Tag versetzt — richtiges Datum in der Vorschau wählen';
                if ( ! isset( $paare[ $key ] ) ) $paare[ $key ] = [ 'a' => self::kurz( $a ), 'b' => self::kurz( $b ), 'gruende' => [] ];
                if ( ! in_array( $grund, $paare[ $key ]['gruende'], true ) ) $paare[ $key ]['gruende'][] = $grund;
            }
        }
        $paare = array_values( $paare );
        usort( $paare, fn( $x, $y ) => count( $y['gruende'] ) <=> count( $x['gruende'] ) );
        $paare = array_slice( $paare, 0, 200 );
        $hk = self::herkunft( array_merge( array_map( fn( $pp ) => $pp['a']['id'], $paare ), array_map( fn( $pp ) => $pp['b']['id'], $paare ) ) );
        foreach ( $paare as &$pp ) foreach ( [ 'a', 'b' ] as $s ) $pp[ $s ]['herkunft'] = $hk[ $pp[ $s ]['id'] ] ?? [ 'herkunft' => [], 'inaktiv' => [] ];
        unset( $pp );
        wp_send_json_success( [ 'paare' => $paare ] );
    }

    private static function kurz( $r ) {
        return [ 'id' => (int) $r['id'], 'name' => trim( $r['vorname'] . ' ' . $r['nachname'] ), 'geburtsdatum' => (string) $r['geburtsdatum'], 'aktiv' => (int) $r['aktiv'] ];
    }

    /* ── Herkunft (9.24.0) ─────────────────────────────────────────────── */

    const QUELLE = [ 'mv_swimmers' => 'Schwimmer', 'lsv07i_trainer' => 'Trainer', 'lsv07i_tri_sportler' => 'Triathlon-Sportler',
                     'lsv07i_tri_trainer' => 'Triathlon-Trainer', 'lsv07i_fit_sportler' => 'Fitness-Sportler', 'lsv07i_fit_trainer' => 'Fitness-Trainer' ];

    private static function de( $dt ) {
        $dt = (string) $dt;
        return preg_match( '/^(\d{4})-(\d{2})-(\d{2})/', $dt, $m ) ? "$m[3].$m[2].$m[1]" : $dt;
    }

    /**
     * Woher stammt eine Person, und warum ist sie (oder ihr Datensatz)
     * inaktiv? Aus den Spuren, die es gibt: Umstellungs-Protokoll 6.6.0
     * (mit dem ursprünglichen Namen), Protokoll (Einlesen, Anlegen und
     * Löschen von Schwimmern/Trainern, Tabelle, automatisches Verknüpfen)
     * und dem Anlegedatum. Was nur zeitlich passt, heisst „vermutlich".
     * Das Protokoll reicht 180 Tage zurück.
     *
     * @return array [ person_id => [ 'herkunft' => string[], 'inaktiv' => string[] ] ]
     */
    public static function herkunft( array $ids ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $ids = array_values( array_unique( array_filter( array_map( 'intval', $ids ) ) ) );
        if ( ! $ids ) return [];
        $in = implode( ',', $ids );
        $P = [];
        foreach ( (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen WHERE id IN ($in)", ARRAY_A ) as $r ) $P[ (int) $r['id'] ] = $r;
        $out = [];
        foreach ( $P as $id => $r ) $out[ $id ] = [ 'herkunft' => [], 'inaktiv' => [] ];
        if ( ! $P ) return $out;

        // 1. Umstellung 6.6.0 und (ab 9.24) automatisches Verknüpfen, je Person festgehalten
        $mig = [];
        if ( self::da( 'lsv07i_personen_migration_log' ) ) {
            foreach ( (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen_migration_log WHERE person_id IN ($in) AND aktion IN ('neu','erweitert','auto_neu','auto_verknuepft') ORDER BY zeitpunkt, id", ARRAY_A ) as $m ) {
                $mig[ (int) $m['person_id'] ][] = $m;
            }
        }
        // 2. Protokoll: Einlesen, Verknüpfen, Datensätze, Tabelle
        $log = function ( $wo ) use ( $wpdb, $p ) {
            if ( ! self::da( 'lsv07i_log' ) ) return [];
            return (array) $wpdb->get_results( "SELECT aktion, ziel_typ, ziel_id, user_name, details, zeitpunkt FROM {$p}lsv07i_log WHERE $wo ORDER BY zeitpunkt, id", ARRAY_A );
        };
        $global = $log( "aktion LIKE 'import.%' OR aktion = 'personen.abgleich'" );
        $leg = [];
        foreach ( [ 'sw' => [ 'legacy_swimmer_id', 'schwimmer' ], 'tr' => [ 'legacy_trainer_id', 'trainer' ] ] as $art => [ $sp, $typ ] ) {
            $lids = array_filter( array_map( fn( $r ) => (int) $r[ $sp ], $P ) );
            if ( ! $lids ) continue;
            foreach ( $log( $wpdb->prepare( 'ziel_typ = %s', $typ ) . " AND aktion IN ('$typ.create','$typ.delete') AND ziel_id IN ('" . implode( "','", $lids ) . "')" ) as $l ) $leg[ $typ ][ (string) $l['ziel_id'] ][] = $l;
        }
        $tab = [];
        foreach ( $log( "aktion = 'personen.tabelle' AND ziel_typ = 'person' AND ziel_id IN ('" . implode( "','", array_keys( $P ) ) . "') AND details LIKE '%Aktiv%'" ) as $l ) $tab[ (string) $l['ziel_id'] ][] = $l;

        foreach ( $P as $id => $r ) {
            $h = &$out[ $id ]['herkunft'];
            $neu_aus_umstellung = false;
            foreach ( $mig[ $id ] ?? [] as $m ) {
                $was = self::QUELLE[ $m['quelle'] ] ?? $m['quelle'];
                $orig = trim( (string) $m['notiz'] );
                switch ( $m['aktion'] ) {
                    case 'neu':
                        $neu_aus_umstellung = true;
                        $t = 'Umstellung 6.6.0 am ' . self::de( $m['zeitpunkt'] ) . ': neu angelegt aus „' . $orig . '“';
                        if ( in_array( $m['quelle'], [ 'lsv07i_trainer', 'lsv07i_tri_trainer' ], true ) ) $t .= ' — der Name stand in einem Feld und wurde geteilt (letztes Wort = Nachname)';
                        $h[] = $t; break;
                    case 'erweitert':       $h[] = 'Umstellung 6.6.0 am ' . self::de( $m['zeitpunkt'] ) . ': „' . $orig . '“ an diese Person gehängt'; break;
                    case 'auto_neu':        $h[] = 'Automatisch angelegt am ' . self::de( $m['zeitpunkt'] ) . ' aus „' . $orig . '“ (kein eindeutiger Treffer)'; break;
                    case 'auto_verknuepft': $h[] = 'Automatisch verknüpft am ' . self::de( $m['zeitpunkt'] ) . ': „' . $orig . '“'; break;
                }
            }
            $hat_eigene_spur = $neu_aus_umstellung || array_filter( $mig[ $id ] ?? [], fn( $m ) => $m['aktion'] === 'auto_neu' );
            if ( ! $hat_eigene_spur ) {
                // Zeitlich passender Vorgang (vermutlich)
                $erst = strtotime( (string) $r['erstellt_am'] );
                $treffer = null;
                foreach ( $global as $l ) {
                    $d = abs( strtotime( $l['zeitpunkt'] ) - $erst );
                    $fenster = $l['aktion'] === 'personen.abgleich' ? 120 : 900;
                    if ( $d <= $fenster && ( ! $treffer || $d < $treffer[1] ) ) $treffer = [ $l, $d ];
                }
                if ( $treffer ) {
                    $l = $treffer[0];
                    $h[] = $l['aktion'] === 'personen.abgleich'
                        ? 'Vermutlich automatisch angelegt am ' . self::de( $l['zeitpunkt'] ) . ' (9.23, kein eindeutiger Treffer)'
                        : 'Vermutlich beim Einlesen am ' . self::de( $l['zeitpunkt'] ) . ( $l['user_name'] !== '' ? ' von ' . $l['user_name'] : '' ) . ' (' . $l['details'] . ')';
                } else {
                    $h[] = 'Angelegt am ' . self::de( $r['erstellt_am'] ) . ' — der Weg ist nicht festgehalten (Personen-Assistent, von Hand oder vor dem Protokoll)';
                }
            }
            foreach ( [ 'sw' => [ 'legacy_swimmer_id', 'schwimmer', 'Schwimmer' ], 'tr' => [ 'legacy_trainer_id', 'trainer', 'Trainer' ] ] as $art => [ $sp, $typ, $wort ] ) {
                foreach ( $leg[ $typ ][ (string) (int) $r[ $sp ] ] ?? [] as $l ) {
                    if ( $l['aktion'] === "$typ.create" ) $h[] = "$wort-Datensatz angelegt am " . self::de( $l['zeitpunkt'] ) . ( $l['user_name'] !== '' ? ' von ' . $l['user_name'] : '' );
                }
            }

            // Inaktiv: warum?
            $ia = &$out[ $id ]['inaktiv'];
            foreach ( self::LEGACY as $art => [ $sp, $tb, $wort ] ) {
                $lid = (int) ( $r[ $sp ] ?? 0 );
                if ( ! $lid || ! self::da( $tb ) ) continue;
                $spalte = $art === 'sw' ? 'active' : 'aktiv';
                $akt = $wpdb->get_var( $wpdb->prepare( "SELECT $spalte FROM {$p}$tb WHERE id = %d", $lid ) );
                if ( $akt === null || (int) $akt === 1 ) continue;
                $typ = $art === 'sw' ? 'schwimmer' : ( $art === 'tr' ? 'trainer' : '' );
                $del = null;
                foreach ( $typ ? ( $leg[ $typ ][ (string) $lid ] ?? [] ) : [] as $l ) if ( $l['aktion'] === "$typ.delete" ) $del = $l;
                $ia[] = "$wort-Datensatz ist stillgelegt" . ( $del ? ' (gelöscht am ' . self::de( $del['zeitpunkt'] ) . ( $del['user_name'] !== '' ? ' von ' . $del['user_name'] : '' ) . ' — „Löschen" legt nur still)' : ( $neu_aus_umstellung ? ' (vermutlich schon vor der Umstellung 6.6.0 — sie übernahm „inaktiv")' : '' ) );
            }
            if ( ! (int) $r['aktiv'] ) {
                $tl = $tab[ (string) $id ] ?? [];
                $l = $tl ? end( $tl ) : null;
                if ( $l ) $ia[] = 'In der Personen-Tabelle zuletzt geändert am ' . self::de( $l['zeitpunkt'] ) . ( $l['user_name'] !== '' ? ' von ' . $l['user_name'] : '' );
                elseif ( ! $ia ) $ia[] = 'Grund nicht festgehalten (z. B. Massenaktion, Einlesen mit Spalte „Aktiv“ oder vor dem Protokoll)';
                array_unshift( $ia, 'Person ist inaktiv' );
            }
            unset( $h, $ia );
        }
        return $out;
    }

    /* ── Vorschau ──────────────────────────────────────────────────────── */

    private static function person( $id ) {
        global $wpdb;
        return $id ? $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}lsv07i_personen WHERE id = %d", $id ), ARRAY_A ) : null;
    }

    private static function legacy_zeile( $art, $id ) {
        global $wpdb;
        if ( ! $id || ! self::da( self::LEGACY[ $art ][1] ) ) return null;
        return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}" . self::LEGACY[ $art ][1] . ' WHERE id = %d', $id ), ARRAY_A );
    }

    /**
     * Alles, was die Fusion von A und B betrifft: Personen, alte
     * Datensätze, Verweise mit Doppelungen. Grundlage für Vorschau,
     * Stand und Ausführen.
     */
    private static function lage( $a_id, $b_id ) {
        if ( class_exists( 'LSV07I_Personen_Abgleich' ) ) LSV07I_Personen_Abgleich::schema();
        global $wpdb;
        $p = $wpdb->prefix;
        $A = self::person( $a_id ); $B = self::person( $b_id );
        if ( ! $A || ! $B ) return null;
        $lage = [ 'A' => $A, 'B' => $B, 'legacy' => [], 'verweise' => [], 'sperren' => [] ];
        foreach ( self::LEGACY as $art => [ $spalte ] ) {
            $la = (int) ( $A[ $spalte ] ?? 0 ); $lb = (int) ( $B[ $spalte ] ?? 0 );
            $lage['legacy'][ $art ] = [ 'a' => $la, 'b' => $lb, 'a_zeile' => self::legacy_zeile( $art, $la ), 'b_zeile' => self::legacy_zeile( $art, $lb ) ];
        }
        $paare = [ 'p' => [ (int) $A['id'], (int) $B['id'] ] ];
        foreach ( self::LEGACY as $art => $x ) {
            $l = $lage['legacy'][ $art ];
            if ( $l['a'] && $l['b'] && $l['a'] !== $l['b'] ) $paare[ $art ] = [ $l['a'], $l['b'] ];
        }
        foreach ( $paare as $art => [ $va, $vb ] ) {
            foreach ( self::VERWEISE[ $art ] as [ $t, $sp, $wo, $dop, $regel, $titel ] ) {
                if ( ! self::da( $t ) ) continue;
                $bed = $wo !== '' ? " AND $wo" : '';
                $n = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}$t WHERE $sp = %d$bed", $vb ) );
                $doppelt = 0;
                if ( $n && ( $dop || $regel === 'a1' ) ) {
                    if ( $regel === 'a1' ) {
                        $doppelt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}$t WHERE $sp = %d$bed", $va ) ) ? $n : 0;
                    } else {
                        $on = implode( ' AND ', array_map( fn( $c ) => "x.$c <=> y.$c", $dop ) );
                        $bx = $wo !== '' ? ' AND ' . preg_replace( '/\b(teilnehmer_typ|schwimmer_id)\b/', 'x.$1', $wo ) . ' AND ' . preg_replace( '/\b(teilnehmer_typ|schwimmer_id)\b/', 'y.$1', $wo ) : '';
                        $doppelt = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}$t x JOIN {$p}$t y ON $on WHERE x.$sp = %d AND y.$sp = %d$bx", $vb, $va ) );
                    }
                }
                if ( ! $n ) continue;
                $lage['verweise'][] = [ 'art' => $art, 'tabelle' => $t, 'titel' => $titel, 'anzahl' => $n, 'doppelt' => $doppelt, 'regel' => $regel ];
                if ( $regel === 'sperren' && $doppelt ) $lage['sperren'][] = "$titel: beide Personen haben Einträge für denselben Zeitraum ($doppelt). Bitte zuerst klären — solche Einträge werden nicht automatisch vereinigt.";
            }
        }
        return $lage;
    }

    /** Prüfsumme über alles, was die Fusion liest. */
    private static function stand( array $lage ) {
        $l = [];
        foreach ( $lage['legacy'] as $art => $x ) $l[ $art ] = [ $x['a_zeile'], $x['b_zeile'] ];
        return md5( wp_json_encode( [ $lage['A'], $lage['B'], $l, $lage['verweise'] ] ) );
    }

    private static function regel_text( $v ) {
        if ( ! $v['doppelt'] ) return '';
        switch ( $v['regel'] ) {
            case 'weg':       return $v['doppelt'] . ' doppelt — bei beiden vorhanden, einer reicht';
            case 'a':         return $v['doppelt'] . ' doppelt — der Eintrag der bleibenden Person gilt';
            case 'a1':        return 'beide haben welche — die der bleibenden Person gelten';
            case 'schneller': return $v['doppelt'] . ' auf derselben Strecke — die schnellere Zeit bleibt';
            case 'sperren':   return $v['doppelt'] . ' im selben Zeitraum — sperrt die Fusion';
        }
        return '';
    }

    public static function vorschau() {
        self::require_admin();
        $a = absint( $_POST['bleibt'] ?? 0 ); $b = absint( $_POST['weg'] ?? 0 );
        if ( ! $a || ! $b || $a === $b ) wp_send_json_error( [ 'message' => 'Bitte zwei verschiedene Personen wählen.' ] );
        $lage = self::lage( $a, $b );
        if ( ! $lage ) wp_send_json_error( [ 'message' => 'Mindestens eine der beiden Personen gibt es nicht (mehr).' ] );
        if ( ! self::exakt_gleich( $lage['A'], $lage['B'] ) ) wp_send_json_error( [ 'message' => self::NUR_EXAKT ] );
        $werte = [];
        foreach ( self::FELDER as $k => $label ) {
            $werte[ $k ] = [ 'label' => $label, 'a' => self::anzeige( $k, $lage['A'][ $k ] ), 'b' => self::anzeige( $k, $lage['B'][ $k ] ) ];
        }
        $konto = function ( $uid ) { $u = $uid ? get_user_by( 'id', $uid ) : null; return $uid ? [ 'id' => (int) $uid, 'name' => $u ? $u->display_name . ' (' . $u->user_login . ')' : '(Konto gelöscht)' ] : null; };
        $legacy = [];
        foreach ( $lage['legacy'] as $art => $x ) {
            if ( ! $x['a'] && ! $x['b'] ) continue;
            $legacy[] = [ 'art' => self::LEGACY[ $art ][2], 'a' => (bool) $x['a'], 'b' => (bool) $x['b'],
                'text' => $x['a'] && $x['b'] ? ( $x['a'] === $x['b'] ? 'gemeinsamer Datensatz' : 'beide haben einen — sie werden zu einem vereinigt' ) : ( $x['a'] ? 'nur die bleibende Person' : 'nur die zweite — er geht auf die bleibende über' ) ];
        }
        wp_send_json_success( [
            'a' => self::kurz( $lage['A'] ), 'b' => self::kurz( $lage['B'] ),
            'werte' => $werte,
            'konten' => [ 'a' => $konto( (int) $lage['A']['wp_user_id'] ), 'b' => $konto( (int) $lage['B']['wp_user_id'] ) ],
            'legacy' => $legacy,
            'verweise' => array_map( fn( $v ) => [ 'titel' => $v['titel'], 'anzahl' => $v['anzahl'], 'doppelt' => $v['doppelt'], 'regel' => self::regel_text( $v ) ], $lage['verweise'] ),
            'sperren' => $lage['sperren'],
            'tresor' => class_exists( 'LSV07I_Tresor' ) && LSV07I_Tresor::verschluesseln( 'probe', 'probe' ) !== null,
            'stand' => self::stand( $lage ),
            'tage' => self::TAGE,
            'herkunft' => ( function () use ( $a, $b ) { $hk = self::herkunft( [ $a, $b ] ); return [ 'a' => $hk[ $a ] ?? null, 'b' => $hk[ $b ] ?? null ]; } )(),
        ] );
    }

    private static function anzeige( $k, $v ) {
        if ( self::TYP[ $k ] === 'bool' ) return (int) $v ? '1' : '0';
        if ( self::TYP[ $k ] === 'geburt' ) return ( $v && $v !== '0000-00-00' ) ? (string) $v : '';
        return (string) ( $v ?? '' );
    }

    /* ── Ausführen ─────────────────────────────────────────────────────── */

    private static $journal = [];
    private static $ok = true;

    private static function j_upd( $t, $id, $sp, $alt, $neu ) {
        global $wpdb;
        if ( (string) $alt === (string) $neu && ( $alt === null ) === ( $neu === null ) ) return;
        if ( $wpdb->update( $wpdb->prefix . $t, [ $sp => $neu ], [ 'id' => $id ] ) === false ) { self::$ok = false; return; }
        self::$journal[] = [ 'u', $t, (int) $id, $sp, $alt, $neu ];
    }
    private static function j_del( $t, array $zeile ) {
        global $wpdb;
        // Mit eigener Nummer: genau diese Zeile; sonst über alle Spalten
        $wo = array_key_exists( 'id', $zeile ) ? [ 'id' => $zeile['id'] ] : $zeile;
        if ( $wpdb->delete( $wpdb->prefix . $t, $wo ) !== 1 ) { self::$ok = false; return; }
        self::$journal[] = [ 'd', $t, $zeile ];
    }
    private static function j_ins( $t, array $zeile ) {
        global $wpdb;
        if ( $wpdb->insert( $wpdb->prefix . $t, $zeile ) === false ) { self::$ok = false; return; }
        self::$journal[] = [ 'i', $t, $zeile ];
    }

    /** Alle Verweise einer Art von $vb auf $va umhängen — mit den Regeln für Doppelungen. */
    private static function umhaengen( $art, $va, $vb ) {
        global $wpdb;
        $p = $wpdb->prefix;
        foreach ( self::VERWEISE[ $art ] as [ $t, $sp, $wo, $dop, $regel ] ) {
            if ( ! self::da( $t ) || ! self::$ok ) continue;
            $bed = $wo !== '' ? " AND $wo" : '';
            $zeilen = (array) $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$p}$t WHERE $sp = %d$bed", $vb ), ARRAY_A );
            $hat_id = $zeilen && array_key_exists( 'id', $zeilen[0] );
            foreach ( $zeilen as $z ) {
                $gegen = null;
                if ( $regel === 'a1' ) {
                    $gegen = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$p}$t WHERE $sp = %d$bed LIMIT 1", $va ), ARRAY_A );
                } elseif ( $dop ) {
                    $w = [ $wpdb->prepare( "$sp = %d", $va ) ];
                    foreach ( $dop as $c ) $w[] = $z[ $c ] === null ? "$c IS NULL" : $wpdb->prepare( "$c = %s", $z[ $c ] );
                    $gegen = $wpdb->get_row( "SELECT * FROM {$p}$t WHERE " . implode( ' AND ', $w ) . $bed . ' LIMIT 1', ARRAY_A );
                }
                if ( $gegen ) {
                    if ( $regel === 'schneller' && (float) $z['zeit_sek'] > 0 && ( (float) $gegen['zeit_sek'] <= 0 || (float) $z['zeit_sek'] < (float) $gegen['zeit_sek'] ) ) {
                        self::j_del( $t, $gegen );              // B ist schneller: A's Zeit weicht
                    } else {
                        self::j_del( $t, $z );                  // B's Eintrag fällt weg
                        continue;
                    }
                }
                if ( $hat_id ) {
                    self::j_upd( $t, (int) $z['id'], $sp, $z[ $sp ], $va );
                } else {
                    // Tabellen ohne eigene Nummer (z. B. Schlüssel aus zwei Spalten): löschen und neu anlegen
                    self::j_del( $t, $z );
                    $neu = $z; $neu[ $sp ] = $va;
                    self::j_ins( $t, $neu );
                }
            }
        }
    }

    private static function pruefen( $k, $roh ) {
        $typ = self::TYP[ $k ];
        $v = trim( (string) $roh );
        switch ( $typ ) {
            case 'name': $v = sanitize_text_field( $v ); return ( $v === '' || self::laenge( $v ) > 80 ) ? null : $v;
            case 'text60': case 'text40': $v = sanitize_text_field( $v ); return self::laenge( $v ) > ( $typ === 'text60' ? 60 : 40 ) ? null : $v;
            case 'email': return $v === '' ? '' : ( is_email( $v ) && strlen( $v ) <= 150 ? sanitize_email( $v ) : null );
            case 'geschlecht': $v = strtoupper( $v ); return in_array( $v, [ '', 'M', 'W', 'D' ], true ) ? $v : null;
            case 'bool': return in_array( $v, [ '0', '1' ], true ) ? (int) $v : null;
            case 'lang': $v = sanitize_textarea_field( $v ); return self::laenge( $v ) > 5000 ? null : $v;
            case 'geburt':
                if ( $v === '' ) return '';
                if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m ) || ! checkdate( (int) $m[2], (int) $m[3], (int) $m[1] ) || $v > current_time( 'Y-m-d' ) || (int) $m[1] < 1900 ) return null;
                return $v;
        }
        return null;
    }

    private static function laenge( $s ) {
        return function_exists( 'mb_strlen' ) ? mb_strlen( $s, 'UTF-8' ) : (int) preg_match_all( '/./us', (string) $s );
    }

    public static function ausfuehren() {
        self::require_admin();
        global $wpdb;
        $p = $wpdb->prefix;
        $a = absint( $_POST['bleibt'] ?? 0 ); $b = absint( $_POST['weg'] ?? 0 );
        if ( ! $a || ! $b || $a === $b ) wp_send_json_error( [ 'message' => 'Bitte zwei verschiedene Personen wählen.' ] );
        $lage = self::lage( $a, $b );
        if ( ! $lage ) wp_send_json_error( [ 'message' => 'Mindestens eine der beiden Personen gibt es nicht (mehr).' ] );
        if ( ! self::exakt_gleich( $lage['A'], $lage['B'] ) ) wp_send_json_error( [ 'message' => self::NUR_EXAKT ] );
        if ( ! hash_equals( self::stand( $lage ), (string) ( $_POST['stand'] ?? '' ) ) ) wp_send_json_error( [ 'message' => 'Seit der Vorschau hat sich etwas geändert. Bitte die Vorschau neu laden.' ] );
        if ( $lage['sperren'] ) wp_send_json_error( [ 'message' => 'Zusammenführen gesperrt: ' . implode( ' ', $lage['sperren'] ) ] );

        $roh = json_decode( wp_unslash( (string) ( $_POST['werte'] ?? '' ) ), true );
        if ( ! is_array( $roh ) ) wp_send_json_error( [ 'message' => 'Werte nicht lesbar.' ] );
        $werte = [];
        foreach ( self::FELDER as $k => $label ) {
            if ( ! array_key_exists( $k, $roh ) ) wp_send_json_error( [ 'message' => "$label fehlt." ] );
            $v = self::pruefen( $k, $roh[ $k ] );
            if ( $v === null ) wp_send_json_error( [ 'message' => "$label: Wert ungültig." ] );
            $werte[ $k ] = $v;
        }
        // Name ist bei beiden gleich — er bleibt. Geburtsdatum: eins der beiden (bei einem Tag Abweichung wählt der Admin)
        foreach ( [ 'vorname', 'nachname' ] as $k ) $werte[ $k ] = self::pruefen( $k, $lage['A'][ $k ] ) ?? $werte[ $k ];
        if ( ! in_array( $werte['geburtsdatum'], [ (string) $lage['A']['geburtsdatum'], (string) $lage['B']['geburtsdatum'] ], true ) ) wp_send_json_error( [ 'message' => 'Als Geburtsdatum geht nur eins der beiden vorhandenen.' ] );
        $werte['aktiv'] = 1;   // 9.40.2: die zusammengeführte Person ist immer aktiv
        $sw_hat = $lage['legacy']['sw']['a'] || $lage['legacy']['sw']['b'];
        if ( $sw_hat && $werte['geburtsdatum'] === '' ) wp_send_json_error( [ 'message' => 'Schwimmer brauchen ein Geburtsdatum.' ] );
        $konto = absint( $_POST['wp_user_id'] ?? 0 );
        if ( $konto && $konto !== (int) $lage['A']['wp_user_id'] && $konto !== (int) $lage['B']['wp_user_id'] ) wp_send_json_error( [ 'message' => 'Dieses WordPress-Konto gehört keiner der beiden Personen.' ] );
        if ( ! $konto && ( (int) $lage['A']['wp_user_id'] || (int) $lage['B']['wp_user_id'] ) ) wp_send_json_error( [ 'message' => 'Bitte das WordPress-Konto wählen, das bleibt.' ] );
        if ( ! class_exists( 'LSV07I_Tresor' ) || LSV07I_Tresor::verschluesseln( 'probe', 'probe' ) === null ) {
            wp_send_json_error( [ 'message' => 'Der Tresor kann gerade nicht verschlüsseln — ohne sichere Rückgängig-Sicherung wird nicht zusammengeführt.' ] );
        }

        $e = self::durchfuehren( $lage, $a, $b, $werte, $konto );
        if ( ! $e['ok'] ) wp_send_json_error( [ 'message' => $e['message'] ] );
        wp_send_json_success( [ 'fusion_id' => $e['fusion_id'], 'schritte' => $e['schritte'],
            'message' => 'Zusammengeführt. Rückgängig ist ' . self::TAGE . ' Tage lang möglich.' ] );
    }

    /**
     * 9.40.2: Mehrere Vorschläge auf einmal zusammenführen. Je Paar bleibt
     * die ältere Person (kleinere Nummer); von jedem Feld bleibt der
     * vorhandene Wert (bei beiden: der der bleibenden), beim Geburtsdatum
     * (ein Tag Abweichung) das spätere. Die Person ist danach aktiv.
     * Paare, bei denen beide ein eigenes WordPress-Konto haben oder etwas
     * sperrt, werden übersprungen — mit Grund. Jede Zusammenführung ist
     * einzeln 30 Tage rückgängig zu machen.
     */
    public static function sammel() {
        self::require_admin();
        $roh = json_decode( wp_unslash( (string) ( $_POST['paare'] ?? '' ) ), true );
        if ( ! is_array( $roh ) || ! $roh ) wp_send_json_error( [ 'message' => 'Keine Paare gewählt.' ] );
        if ( count( $roh ) > 100 ) wp_send_json_error( [ 'message' => 'Höchstens 100 Paare auf einmal.' ] );
        if ( ! class_exists( 'LSV07I_Tresor' ) || LSV07I_Tresor::verschluesseln( 'probe', 'probe' ) === null ) {
            wp_send_json_error( [ 'message' => 'Der Tresor kann gerade nicht verschlüsseln — ohne sichere Rückgängig-Sicherung wird nicht zusammengeführt.' ] );
        }
        $wohin = [];   // weggefallene Person → in welche sie aufging
        $ziel = function ( $id ) use ( &$wohin ) { $n = 0; while ( isset( $wohin[ $id ] ) && $n++ < 200 ) $id = $wohin[ $id ]; return $id; };
        $ok = 0; $ueber = [];
        foreach ( $roh as $pp ) {
            $x = $ziel( absint( $pp['a'] ?? 0 ) ); $y = $ziel( absint( $pp['b'] ?? 0 ) );
            if ( ! $x || ! $y || $x === $y ) continue;   // schon in derselben Person
            [ $a, $b ] = [ min( $x, $y ), max( $x, $y ) ];
            $lage = self::lage( $a, $b );
            $name = $lage ? trim( $lage['A']['vorname'] . ' ' . $lage['A']['nachname'] ) : '#' . $a;
            if ( ! $lage ) { $ueber[] = $name . ': gibt es nicht (mehr).'; continue; }
            if ( ! self::exakt_gleich( $lage['A'], $lage['B'] ) ) { $ueber[] = $name . ': ' . self::NUR_EXAKT; continue; }
            if ( $lage['sperren'] ) { $ueber[] = $name . ': ' . implode( ' ', $lage['sperren'] ); continue; }
            $ka = (int) $lage['A']['wp_user_id']; $kb = (int) $lage['B']['wp_user_id'];
            if ( $ka && $kb && $ka !== $kb ) { $ueber[] = $name . ': beide haben ein WordPress-Konto — bitte einzeln zusammenführen und das Konto wählen.'; continue; }
            $werte = [];
            foreach ( self::FELDER as $k => $label ) {
                $va = self::anzeige( $k, $lage['A'][ $k ] ); $vb = self::anzeige( $k, $lage['B'][ $k ] );
                $werte[ $k ] = self::pruefen( $k, $va !== '' ? $va : $vb ) ?? '';
            }
            $ga = (string) $lage['A']['geburtsdatum']; $gb = (string) $lage['B']['geburtsdatum'];
            $werte['geburtsdatum'] = $gb > $ga ? $gb : $ga;   // ein Tag versetzt: das spätere
            $werte['aktiv'] = 1;
            $e = self::durchfuehren( $lage, $a, $b, $werte, $ka ?: $kb );
            if ( ! $e['ok'] ) { $ueber[] = $name . ': ' . $e['message']; continue; }
            $wohin[ $b ] = $a; $ok++;
        }
        wp_send_json_success( [ 'zusammengefuehrt' => $ok, 'uebersprungen' => $ueber,
            'message' => $ok . ' Paar(e) zusammengeführt' . ( $ueber ? ', ' . count( $ueber ) . ' übersprungen' : '' ) . '. Jede Zusammenführung ist ' . self::TAGE . ' Tage lang einzeln rückgängig zu machen.' ] );
    }

    /** Eine Zusammenführung in einer Transaktion mit verschlüsseltem Journal. */
    private static function durchfuehren( array $lage, $a, $b, array $werte, $konto ) {
        global $wpdb;
        $p = $wpdb->prefix;
        self::tabelle();   // vor der Transaktion: CREATE beendet sonst die Transaktion
        self::$journal = []; self::$ok = true;
        $A = $lage['A']; $B = $lage['B'];
        $wpdb->query( 'START TRANSACTION' );

        // 1. Alte Datensätze: vereinigen oder übernehmen
        $neu_legacy = [];
        foreach ( self::LEGACY as $art => [ $spalte, $tab ] ) {
            $l = $lage['legacy'][ $art ];
            $neu_legacy[ $art ] = $l['a'] ?: $l['b'];
            if ( ! self::$ok ) break;
            if ( $l['a'] && $l['b'] && $l['a'] !== $l['b'] ) {
                self::umhaengen( $art, $l['a'], $l['b'] );
                self::legacy_vereinigen( $art, $l['a_zeile'], $l['b_zeile'], $konto );
            } elseif ( ! $l['a'] && $l['b'] ) {
                self::j_upd( 'lsv07i_personen', $a, $spalte, $A[ $spalte ], $l['b'] );
            }
            // B verweist nicht mehr auf den alten Datensatz (die Zeile von B wird unten gelöscht)
        }
        // 2. Verweise der Person selbst
        if ( self::$ok ) self::umhaengen( 'p', $a, $b );
        // 3. Personenfelder und Konto auf A, Abgleich in die alten Datensätze
        if ( self::$ok ) {
            foreach ( $werte as $k => $v ) {
                $db = ( $v === '' && in_array( $k, [ 'geburtsdatum', 'geschlecht' ], true ) ) ? null : $v;
                self::j_upd( 'lsv07i_personen', $a, $k, $A[ $k ], $db );
            }
            self::j_upd( 'lsv07i_personen', $a, 'wp_user_id', $A['wp_user_id'], $konto );
            $tab = array_map( fn( $x ) => $x[1], self::LEGACY );
            foreach ( $neu_legacy as $art => $lid ) {
                if ( ! $lid || ! self::da( $tab[ $art ] ) ) continue;
                $z = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$p}{$tab[ $art ]} WHERE id = %d", $lid ), ARRAY_A );
                if ( ! $z ) continue;
                foreach ( LSV07I_Ajax_Personen_Tabelle::ABGLEICH as $k => $ziele ) {
                    if ( ! isset( $ziele[ $art ] ) ) continue;
                    $v = $werte[ $k ];
                    $db = ( $v === '' && $k === 'geburtsdatum' ) ? null : $v;
                    self::j_upd( $tab[ $art ], $lid, $ziele[ $art ], $z[ $ziele[ $art ] ], $db );
                    if ( $art === 'tr' && $ziele[ $art ] === 'email_privat' ) self::j_upd( 'lsv07i_trainer', $lid, 'email', $z['email'], $v );
                }
                if ( $art === 'tr' || $art === 'trt' || $art === 'ft' ) {
                    self::j_upd( $tab[ $art ], $lid, 'name', $z['name'], trim( $werte['vorname'] . ' ' . $werte['nachname'] ) );
                    if ( (int) $z['wp_user_id'] !== $konto && $konto ) self::j_upd( $tab[ $art ], $lid, 'wp_user_id', $z['wp_user_id'], $konto );
                }
            }
        }
        // 4. Person B löschen
        if ( self::$ok ) self::j_del( 'lsv07i_personen', $B );

        if ( ! self::$ok ) {
            $wpdb->query( 'ROLLBACK' );
            return [ 'ok' => false, 'message' => LSV07I_Meldung::datenbank( 'Nicht zusammengeführt — es wurde nichts geändert.' ) ];
        }
        // 5. Journal verschlüsselt ablegen
        $jetzt = current_time( 'mysql' );
        $wpdb->insert( "{$p}lsv07i_fusion", [ 'erstellt_am' => $jetzt, 'erstellt_von' => get_current_user_id(), 'bleibt_id' => $a, 'weg_id' => $b,
            'bleibt_name' => trim( $werte['vorname'] . ' ' . $werte['nachname'] ), 'weg_name' => trim( $B['vorname'] . ' ' . $B['nachname'] ),
            'status' => 'aktiv', 'ablauf' => gmdate( 'Y-m-d H:i:s', strtotime( $jetzt ) + self::TAGE * DAY_IN_SECONDS ) ] );
        $fid = (int) $wpdb->insert_id;
        $geheim = $fid ? LSV07I_Tresor::verschluesseln( wp_json_encode( self::$journal ), 'lsv07i_fusion:' . $fid ) : null;
        if ( $geheim === null || $wpdb->update( "{$p}lsv07i_fusion", [ 'journal' => base64_encode( $geheim ) ], [ 'id' => $fid ] ) === false ) {
            $wpdb->query( 'ROLLBACK' );
            return [ 'ok' => false, 'message' => 'Die Rückgängig-Sicherung liess sich nicht sicher ablegen — nicht zusammengeführt, nichts geändert.' ];
        }
        $wpdb->query( 'COMMIT' );
        LSV07I_Log::write( 'personen.fusion', [ 'bereich' => 'Admin', 'ziel_typ' => 'person', 'ziel_id' => $a, 'ziel_name' => trim( $werte['vorname'] . ' ' . $werte['nachname'] ),
            'details' => 'Zusammengeführt mit Person #' . $b . ' (' . count( self::$journal ) . ' Schritte, rückgängig bis ' . self::TAGE . ' Tage)' ] );
        return [ 'ok' => true, 'fusion_id' => $fid, 'schritte' => count( self::$journal ) ];
    }

    /**
     * Zwei alte Datensätze derselben Art vereinigen: A bleibt, leere
     * Felder von A werden mit B gefüllt, Daten: das spätere, Ja/Nein: ja,
     * wenn eins ja; Notizen werden zusammengefügt. Danach wird B gelöscht.
     */
    private static function legacy_vereinigen( $art, $za, $zb, $konto ) {
        if ( ! $za || ! $zb ) return;
        $tab = self::LEGACY[ $art ][1];
        $spaeter = [ 'sw' => [ 'attest_expires' ], 'tr' => [ 'fuehrungszeugnis', 'rettungsschwimmer', 'lizenz_gueltig' ] ];
        $oder    = [ 'sw' => [ 'datenschutz' ], 'tr' => [ 'trainervertrag', 'verhaltenskodex', 'datenschutz', 'trainerlizenz' ] ];
        $fuellen = [ 'tr' => [ 'email_geschaeft', 'lizenznummer', 'display_name' ], 'sw' => [ 'display_name' ] ];
        foreach ( $spaeter[ $art ] ?? [] as $c ) {
            $va = (string) $za[ $c ]; $vb = (string) $zb[ $c ];
            if ( $vb !== '' && $vb !== '0000-00-00' && ( $va === '' || $va === '0000-00-00' || $vb > $va ) ) self::j_upd( $tab, (int) $za['id'], $c, $za[ $c ], $zb[ $c ] );
        }
        foreach ( $oder[ $art ] ?? [] as $c ) if ( ! (int) $za[ $c ] && (int) $zb[ $c ] ) self::j_upd( $tab, (int) $za['id'], $c, $za[ $c ], $zb[ $c ] );
        foreach ( $fuellen[ $art ] ?? [] as $c ) if ( (string) $za[ $c ] === '' && (string) $zb[ $c ] !== '' ) self::j_upd( $tab, (int) $za['id'], $c, $za[ $c ], $zb[ $c ] );
        if ( array_key_exists( 'notes', $za ) ) {
            $na = trim( (string) $za['notes'] ); $nb = trim( (string) $zb['notes'] );
            if ( $nb !== '' && $nb !== $na ) self::j_upd( $tab, (int) $za['id'], 'notes', $za['notes'], $na === '' ? $nb : $na . "\n\n" . $nb );
        }
        if ( $art === 'sw' ) {
            // Hauptmannschaft von B wird Zusatz-Mannschaft von A (falls anders und noch nicht da)
            global $wpdb;
            $tb = (int) $zb['team_id'];
            if ( $tb && $tb !== (int) $za['team_id'] && ! $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM {$wpdb->prefix}lsv07i_swimmer_gruppen WHERE swimmer_id = %d AND gruppe_id = %d", $za['id'], $tb ) ) ) {
                if ( ! (int) $za['team_id'] ) self::j_upd( $tab, (int) $za['id'], 'team_id', $za['team_id'], $tb );
                else self::j_ins( 'lsv07i_swimmer_gruppen', [ 'swimmer_id' => (int) $za['id'], 'gruppe_id' => $tb ] );
            }
            // Mehrere „aktuelle" Dateien derselben Art: die von A bleiben aktuell
            if ( self::da( 'lsv07i_schwimmer_dateien' ) ) {
                foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT b.id, b.aktuell FROM {$wpdb->prefix}lsv07i_schwimmer_dateien b WHERE b.schwimmer_id = %d AND b.aktuell = 1
                        AND EXISTS ( SELECT 1 FROM {$wpdb->prefix}lsv07i_schwimmer_dateien a WHERE a.schwimmer_id = %d AND a.art = b.art AND a.aktuell = 1 AND a.id <> b.id )", $za['id'], $za['id'] ), ARRAY_A ) as $d ) {
                    // (die umgehängten Dateien von B tragen jetzt schon A's Nummer)
                    if ( self::ist_von_b( (int) $d['id'] ) ) self::j_upd( 'lsv07i_schwimmer_dateien', (int) $d['id'], 'aktuell', 1, 0 );
                }
            }
            // Anmeldungen in SwimView: die Sitzungen von B enden (neu anmelden)
            if ( self::da( 'lsv07s_sitzung' ) ) $wpdb->delete( $wpdb->prefix . 'lsv07s_sitzung', [ 'schwimmer_id' => (int) $zb['id'] ] );
        }
        self::j_del( $tab, $zb );
    }

    /** Wurde diese Datei in dieser Fusion von B umgehängt? */
    private static function ist_von_b( $id ) {
        foreach ( self::$journal as $s ) if ( $s[0] === 'u' && $s[1] === 'lsv07i_schwimmer_dateien' && $s[2] === $id && $s[3] === 'schwimmer_id' ) return true;
        return false;
    }

    /* ── Liste und Rückgängig ──────────────────────────────────────────── */

    public static function liste() {
        self::require_admin();
        global $wpdb;
        if ( ! self::da( 'lsv07i_fusion' ) ) wp_send_json_success( [ 'fusionen' => [] ] );
        self::aufraeumen();
        $rows = (array) $wpdb->get_results( "SELECT id, erstellt_am, erstellt_von, bleibt_id, bleibt_name, weg_name, status, ablauf, zurueck_am FROM {$wpdb->prefix}lsv07i_fusion ORDER BY id DESC LIMIT 50", ARRAY_A );
        $out = [];
        foreach ( $rows as $r ) {
            $u = get_user_by( 'id', (int) $r['erstellt_von'] );
            $out[] = [ 'id' => (int) $r['id'], 'am' => $r['erstellt_am'], 'von' => $u ? $u->display_name : '', 'bleibt' => $r['bleibt_name'], 'weg' => $r['weg_name'],
                       'status' => $r['status'], 'bis' => $r['ablauf'], 'zurueck_am' => $r['zurueck_am'], 'kann_zurueck' => $r['status'] === 'aktiv' ];
        }
        wp_send_json_success( [ 'fusionen' => $out ] );
    }

    public static function zurueck() {
        self::require_admin();
        global $wpdb;
        $p = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );
        if ( ! $id || ! self::da( 'lsv07i_fusion' ) ) wp_send_json_error( [ 'message' => 'Diese Zusammenführung gibt es nicht.' ] );
        self::aufraeumen();
        $f = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$p}lsv07i_fusion WHERE id = %d", $id ), ARRAY_A );
        if ( ! $f ) wp_send_json_error( [ 'message' => 'Diese Zusammenführung gibt es nicht.' ] );
        if ( $f['status'] !== 'aktiv' || ! $f['journal'] ) wp_send_json_error( [ 'message' => $f['status'] === 'zurueck' ? 'Schon zurückgenommen.' : 'Nicht mehr möglich — die Frist von ' . self::TAGE . ' Tagen ist abgelaufen.' ] );
        $klar = LSV07I_Tresor::entschluesseln( base64_decode( (string) $f['journal'], true ), 'lsv07i_fusion:' . $id );
        $journal = $klar === null ? null : json_decode( $klar, true );
        if ( ! is_array( $journal ) ) wp_send_json_error( [ 'message' => 'Die Rückgängig-Sicherung lässt sich nicht lesen (Schlüssel fehlt oder Inhalt verändert). Es wurde nichts geändert.' ] );

        $uebersprungen = 0; $ok = true;
        $wpdb->query( 'START TRANSACTION' );
        foreach ( array_reverse( $journal ) as $s ) {
            if ( ! is_array( $s ) || ! in_array( $s[0] ?? '', [ 'u', 'd', 'i' ], true ) || ! preg_match( '/^(lsv07i_|lsv07s_|mv_)[a-z_]+$/', (string) ( $s[1] ?? '' ) ) ) { $ok = false; break; }
            $t = $p . $s[1];
            if ( $s[0] === 'u' ) {
                [ , , $rid, $sp, $alt, $neu ] = $s;
                if ( ! preg_match( '/^[a-z_]+$/', (string) $sp ) ) { $ok = false; break; }
                $jetzt = $wpdb->get_row( $wpdb->prepare( "SELECT `$sp` AS v FROM $t WHERE id = %d", $rid ), ARRAY_A );
                // Inzwischen anders geändert (oder Zeile weg): den neueren Stand nicht überschreiben
                if ( ! $jetzt || (string) $jetzt['v'] !== (string) $neu || ( $jetzt['v'] === null ) !== ( $neu === null ) ) { $uebersprungen++; continue; }
                if ( $wpdb->update( $t, [ $sp => $alt ], [ 'id' => $rid ] ) === false ) { $ok = false; break; }
            } elseif ( $s[0] === 'd' ) {
                $z = (array) $s[2];
                if ( isset( $z['id'] ) && $wpdb->get_var( $wpdb->prepare( "SELECT 1 FROM $t WHERE id = %d", $z['id'] ) ) ) { $uebersprungen++; continue; }
                if ( $wpdb->insert( $t, $z ) === false ) { $uebersprungen++; continue; }   // z. B. inzwischen doppelt
            } else {
                $z = (array) $s[2];
                $n = $wpdb->delete( $t, $z );
                if ( $n === false ) { $ok = false; break; }
                if ( ! $n ) $uebersprungen++;
            }
        }
        if ( ! $ok ) {
            $wpdb->query( 'ROLLBACK' );
            wp_send_json_error( [ 'message' => 'Zurücknehmen fehlgeschlagen — es wurde nichts geändert.' ] );
        }
        $wpdb->update( "{$p}lsv07i_fusion", [ 'status' => 'zurueck', 'journal' => null, 'zurueck_am' => current_time( 'mysql' ), 'zurueck_von' => get_current_user_id() ], [ 'id' => $id ] );
        $wpdb->query( 'COMMIT' );
        LSV07I_Log::write( 'personen.fusion_zurueck', [ 'bereich' => 'Admin', 'ziel_typ' => 'person', 'ziel_id' => (int) $f['bleibt_id'], 'ziel_name' => $f['bleibt_name'],
            'details' => 'Zusammenführung zurückgenommen' . ( $uebersprungen ? " ($uebersprungen Schritte übersprungen, weil inzwischen geändert)" : '' ) ] );
        wp_send_json_success( [ 'uebersprungen' => $uebersprungen,
            'message' => 'Zurückgenommen: „' . $f['weg_name'] . '“ ist wieder eine eigene Person.' . ( $uebersprungen ? ' ' . $uebersprungen . ' Änderungen seit der Zusammenführung wurden beibehalten.' : '' ) ] );
    }
}
