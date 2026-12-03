<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Personen_Abgleich (9.23.0)
 * ---------------------------------
 * Verknüpft alte Sportler-/Trainer-Datensätze, die noch keinen Eintrag in
 * der Personenverwaltung haben (z. B. nach der Umstellung direkt in
 * Schwimmen, Triathlon oder Fitness angelegt), mit einer Person.
 *
 * Vorsichtig — lieber eine Person zu viel als eine falsche Verknüpfung:
 *  - an eine bestehende Person wird nur gehängt, wenn GENAU EINE passt und
 *    diese noch keinen Datensatz dieser Art hat:
 *      gleiches WordPress-Konto, oder
 *      gleicher Name (Reihenfolge, Umlaute, Gross-Klein egal) UND gleicher Geburtstag, oder
 *      gleicher Name UND gleiche E-Mail;
 *  - sonst wird eine neue Person angelegt. Steckt dahinter eine
 *    Doppelung, schlägt „Doppelte zusammenführen" sie vor.
 * Nur gleicher Name reicht NICHT (Namensvetter).
 *
 * Dazu bekommt die Personenverwaltung die Verknüpfung zu Fitness
 * (legacy_fit_sportler_id, legacy_fit_trainer_id).
 */
class LSV07I_Personen_Abgleich {

    const SCHEMA = 1;

    /** Art => [ Spalte in lsv07i_personen, alte Tabelle, Sparte, Rolle ] */
    const ARTEN = [
        'sw'  => [ 'legacy_swimmer_id',      'mv_swimmers',         'schwimmen', 'sportler' ],
        'tr'  => [ 'legacy_trainer_id',      'lsv07i_trainer',      'schwimmen', 'trainer' ],
        'tri' => [ 'legacy_tri_sportler_id', 'lsv07i_tri_sportler', 'triathlon', 'sportler' ],
        'trt' => [ 'legacy_tri_trainer_id',  'lsv07i_tri_trainer',  'triathlon', 'trainer' ],
        'fs'  => [ 'legacy_fit_sportler_id', 'lsv07i_fit_sportler', 'fitness',   'sportler' ],
        'ft'  => [ 'legacy_fit_trainer_id',  'lsv07i_fit_trainer',  'fitness',   'trainer' ],
    ];

    private static function da( $t ) {
        global $wpdb;
        static $c = [];
        if ( ! isset( $c[ $t ] ) ) $c[ $t ] = (bool) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . $t ) ) );
        return $c[ $t ];
    }

    /** Fitness-Spalten in lsv07i_personen sicherstellen (einmal je Schema-Stand). */
    public static function schema() {
        if ( (int) get_option( 'lsv07i_personen_abgleich_schema', 0 ) >= self::SCHEMA ) return;
        global $wpdb;
        $t = $wpdb->prefix . 'lsv07i_personen';
        if ( ! self::da( 'lsv07i_personen' ) ) return;
        $da = array_flip( (array) $wpdb->get_col( "SHOW COLUMNS FROM $t" ) );
        foreach ( [ 'legacy_fit_sportler_id', 'legacy_fit_trainer_id' ] as $sp ) {
            if ( ! isset( $da[ $sp ] ) ) {
                $wpdb->query( "ALTER TABLE $t ADD COLUMN $sp INT UNSIGNED DEFAULT NULL, ADD KEY idx_$sp ($sp)" );
            }
        }
        $da = array_flip( (array) $wpdb->get_col( "SHOW COLUMNS FROM $t" ) );
        if ( isset( $da['legacy_fit_sportler_id'], $da['legacy_fit_trainer_id'] ) ) update_option( 'lsv07i_personen_abgleich_schema', self::SCHEMA, false );
    }

    public static function norm( $s ) {
        $s = strtr( (string) $s, [ 'Ä' => 'ae', 'Ö' => 'oe', 'Ü' => 'ue', 'ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss' ] );
        $s = function_exists( 'remove_accents' ) ? remove_accents( $s ) : $s;
        return preg_replace( '/[^a-z0-9]/', '', strtolower( $s ) );
    }

    /**
     * Namensschlüssel, Reihenfolge egal: „Max Muster" = „Muster Max" (auch
     * wenn Vor- und Nachname in den Feldern vertauscht stehen). Die Wörter
     * werden vereinheitlicht (Umlaute, Akzente, Gross-/Klein) und sortiert.
     */
    public static function namenschluessel( $vor, $nach ) {
        $w = preg_split( '/[\s\-]+/u', trim( (string) $vor . ' ' . (string) $nach ) );
        $w = array_values( array_filter( array_map( [ __CLASS__, 'norm' ], (array) $w ), 'strlen' ) );
        sort( $w );
        return implode( '|', $w );
    }

    /** "Nachname, Vorname" oder "Vorname … Nachname" (letztes Wort). */
    public static function namen_teilen( $voll ) {
        $voll = trim( preg_replace( '/\s+/u', ' ', (string) $voll ) );
        if ( strpos( $voll, ',' ) !== false ) { [ $n, $v ] = array_map( 'trim', explode( ',', $voll, 2 ) ); return [ $v, $n ]; }
        $teile = explode( ' ', $voll );
        if ( count( $teile ) < 2 ) return [ '', $voll ];
        $n = array_pop( $teile );
        return [ implode( ' ', $teile ), $n ];
    }

    /** Vorname, Nachname, Geburtstag, E-Mail, Konto, Aktiv eines alten Datensatzes. */
    private static function daten( $art, array $z ) {
        switch ( $art ) {
            case 'sw': case 'tri': case 'fs':
                return [ trim( (string) $z['first_name'] ), trim( (string) $z['last_name'] ), (string) ( $z['birth_date'] ?? '' ), trim( (string) ( $z['email'] ?? '' ) ), 0, (int) ( $z['active'] ?? $z['aktiv'] ?? 1 ) ];
            case 'tr':
                $vor = trim( (string) $z['vorname'] );
                $voll = trim( (string) $z['name'] );
                if ( $vor !== '' && stripos( $voll, $vor ) === 0 ) $nach = trim( substr( $voll, strlen( $vor ) ) );
                else { [ $v2, $nach ] = self::namen_teilen( $voll ); if ( $vor === '' ) $vor = $v2; }
                return [ $vor, $nach, (string) ( $z['geburtsdatum'] ?? '' ), trim( (string) ( $z['email_privat'] ?: $z['email'] ) ), (int) $z['wp_user_id'], (int) $z['aktiv'] ];
            default: // trt, ft: nur ein Namensfeld
                [ $vor, $nach ] = self::namen_teilen( $z['name'] );
                return [ $vor, $nach, '', trim( (string) $z['email'] ), (int) ( $z['wp_user_id'] ?? 0 ), (int) $z['aktiv'] ];
        }
    }

    /**
     * Alle fehlenden Verknüpfungen herstellen.
     * @return array{verknuepft:int, neu:int}
     */
    public static function fehlende_verknuepfen() {
        self::schema();
        global $wpdb;
        $p = $wpdb->prefix;
        $erg = [ 'verknuepft' => 0, 'neu' => 0 ];
        if ( ! self::da( 'lsv07i_personen' ) ) return $erg;
        $spalten = array_flip( (array) $wpdb->get_col( "SHOW COLUMNS FROM {$p}lsv07i_personen" ) );
        $personen = null;   // erst laden, wenn es etwas zu tun gibt
        foreach ( self::ARTEN as $art => [ $sp, $tab, $sparte, $rolle ] ) {
            if ( ! isset( $spalten[ $sp ] ) || ! self::da( $tab ) ) continue;
            $offen = (array) $wpdb->get_results( "SELECT t.* FROM {$p}$tab t WHERE NOT EXISTS ( SELECT 1 FROM {$p}lsv07i_personen x WHERE x.$sp = t.id ) ORDER BY t.id LIMIT 500", ARRAY_A );
            if ( ! $offen ) continue;
            if ( $personen === null ) $personen = (array) $wpdb->get_results( "SELECT * FROM {$p}lsv07i_personen", ARRAY_A );
            foreach ( $offen as $z ) {
                [ $vor, $nach, $geb, $mail, $konto, $aktiv ] = self::daten( $art, $z );
                if ( $vor === '' && $nach === '' ) continue;
                $n = self::namenschluessel( $vor, $nach );
                $treffer = [];
                foreach ( $personen as $i => $pe ) {
                    if ( ! empty( $pe[ $sp ] ) ) continue;   // hat schon einen Datensatz dieser Art
                    $gleich_name = $n !== '' && self::namenschluessel( $pe['vorname'], $pe['nachname'] ) === $n;
                    $geb_p = (string) $pe['geburtsdatum'];
                    if ( ( $konto && (int) $pe['wp_user_id'] === $konto )
                      || ( $gleich_name && $geb !== '' && $geb !== '0000-00-00' && $geb_p === $geb )
                      || ( $gleich_name && $mail !== '' && strcasecmp( trim( $pe['email'] ), $mail ) === 0 ) ) {
                        $treffer[] = $i;
                    }
                }
                if ( count( $treffer ) === 1 ) {
                    $i = $treffer[0];
                    if ( $wpdb->update( "{$p}lsv07i_personen", [ $sp => (int) $z['id'] ], [ 'id' => (int) $personen[ $i ]['id'] ] ) === false ) continue;
                    $personen[ $i ][ $sp ] = (int) $z['id'];
                    $pid = (int) $personen[ $i ]['id'];
                    $erg['verknuepft']++;
                } else {
                    $neu = [ 'vorname' => $vor, 'nachname' => $nach, 'geburtsdatum' => ( $geb !== '' && $geb !== '0000-00-00' ) ? $geb : null,
                             'email' => $mail, 'telefon' => '', 'dsv_id' => $art === 'sw' ? (string) ( $z['dsv_id'] ?? '' ) : '', 'mitgliedsnummer' => '',
                             'wp_user_id' => $konto && ! self::konto_belegt( $personen, $konto ) ? $konto : 0, 'aktiv' => $aktiv ? 1 : 0, $sp => (int) $z['id'] ];
                    if ( $wpdb->insert( "{$p}lsv07i_personen", $neu ) === false ) continue;
                    $pid = (int) $wpdb->insert_id;
                    $neu['id'] = $pid;
                    $personen[] = $neu + array_fill_keys( array_keys( self::ARTEN_SPALTEN() ), null );
                    $erg['neu']++;
                }
                $wpdb->query( $wpdb->prepare( "INSERT INTO {$p}lsv07i_personen_sparten_rolle (person_id, sparte, rolle, aktiv) VALUES (%d, %s, %s, 1) ON DUPLICATE KEY UPDATE aktiv = 1", $pid, $sparte, $rolle ) );
                // Spur je Person (9.24.0): woher sie stammt, sieht man später beim Zusammenführen
                if ( self::da( 'lsv07i_personen_migration_log' ) ) {
                    $wpdb->insert( "{$p}lsv07i_personen_migration_log", [ 'quelle' => $tab, 'quelle_id' => (string) (int) $z['id'], 'person_id' => $pid,
                        'aktion' => count( $treffer ) === 1 ? 'auto_verknuepft' : 'auto_neu', 'notiz' => substr( trim( in_array( $art, [ 'tr', 'trt', 'ft' ], true ) ? (string) $z['name'] : $z['first_name'] . ' ' . $z['last_name'] ), 0, 200 ) ] );
                }
            }
        }
        if ( $erg['verknuepft'] || $erg['neu'] ) {
            LSV07I_Log::write( 'personen.abgleich', [ 'bereich' => 'Admin', 'ziel_typ' => 'person', 'ziel_id' => 0, 'ziel_name' => 'Personenverwaltung',
                'details' => 'Fehlende Personen verknüpft: ' . $erg['verknuepft'] . ' an bestehende Personen, ' . $erg['neu'] . ' neu angelegt' ] );
        }
        return $erg;
    }

    private static function ARTEN_SPALTEN() {
        $o = []; foreach ( self::ARTEN as $a ) $o[ $a[0] ] = true; return $o;
    }

    private static function konto_belegt( array $personen, $konto ) {
        foreach ( $personen as $pe ) if ( (int) ( $pe['wp_user_id'] ?? 0 ) === (int) $konto ) return true;
        return false;
    }
}
