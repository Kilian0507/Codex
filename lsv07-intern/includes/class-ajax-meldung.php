<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Ajax_Meldung
 * -------------------
 * Wettkampfmeldungen: pro Wettkampf und Mannschaft eine Meldeliste.
 *
 * Ablauf in der Oberfläche:
 *   1. Kopf     — Wettkampf, Mannschaft, Anzahl Abschnitte, Anzahl
 *                 Wettkampfnummern (lsv07i_meldung)
 *   2. Auswahl  — welche Schwimmer melden und wie oft jeder startet
 *   3. Tabelle  — pro Start eine Zeile mit Abschnitt, Wettkampfnummer,
 *                 Strecke und optionaler Meldezeit (lsv07i_meldung_start)
 *
 * Name und Jahrgang liegen in der Start-Zeile als Kopie. Eine einmal
 * abgegebene Meldung bleibt damit korrekt, auch wenn der Schwimmer später
 * die Mannschaft wechselt oder aus dem System entfernt wird.
 *
 * Rechte: ausschliesslich über die granulare Rechteverwaltung
 * (schwimmen.meldung.*). Es gibt bewusst keinen Fallback auf die
 * Schwimmen-Rolle — wer melden darf, wird ausdrücklich benannt.
 * Administratoren dürfen immer.
 */

class LSV07I_Ajax_Meldung {

    /** Zeitformat der Meldezeit, z.B. 1:02,45 oder 32,10 */
    const ZEIT_MUSTER = '/^\d{0,2}:?\d{1,2}[,.]\d{1,2}$/';

    public static function init() {
        $map = [
            'lsv07i_meld_list'        => 'list_all',
            'lsv07i_meld_get'         => 'get',
            'lsv07i_meld_save_kopf'   => 'save_kopf',
            'lsv07i_meld_save_starts' => 'save_starts',
            'lsv07i_meld_delete'      => 'delete',
            'lsv07i_meld_schwimmer'   => 'schwimmer',
            'lsv07i_meld_basis'       => 'basis',
            'lsv07i_meld_import'      => 'import_vorschau',
            'lsv07i_meld_wkl_get'     => 'wkl_get',
            'lsv07i_meld_wkl_save'    => 'wkl_save',
            'lsv07i_meld_auswahl_save'=> 'auswahl_save',
            'lsv07i_meld_geschlecht'  => 'geschlecht_setzen',
            'lsv07i_meld_geschlecht_aufforderung' => 'geschlecht_aufforderung',
            'lsv07i_meld_dsv_id'      => 'dsv_id_setzen',
        ];
        foreach ( $map as $action => $methode ) {
            add_action( 'wp_ajax_' . $action, [ __CLASS__, $methode ] );
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  Hilfen
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Legt die beiden Tabellen an, falls sie fehlen. Normalerweise erledigt
     * das der Versions-Block beim Plugin-Update; bricht der ab, würde der
     * Bereich sonst dauerhaft mit einem SQL-Fehler antworten. Läuft nur
     * einmal pro Request und nur in den Meldungs-Endpunkten.
     */
    private static function tabellen_sicherstellen() {
        static $geprueft = false;
        if ( $geprueft ) return;
        $geprueft = true;
        global $wpdb;
        $p = $wpdb->prefix;
        self::wkl_tabelle( $p );
        if ( class_exists( 'LSV07I_Ajax_Wettkampf' ) ) LSV07I_Ajax_Wettkampf::meldeschluss_spalte_sicherstellen();
        if ( $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_meldung'" ) ) {
            // 9.40.3: Staffelaufstellung (JSON: Schwimmer-IDs je Position, 0 = offen)
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE 'aufstellung'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start ADD COLUMN aufstellung TEXT NULL" );
            }
            // 9.46.0: feste Staffel-Nummer je Wettkampf (über alle Mannschaften)
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE 'staffel_nr'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start ADD COLUMN staffel_nr SMALLINT UNSIGNED NULL" );
            }
            // 9.39.0: Freigabe an den Meldungs-Empfänger
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung LIKE 'freigegeben_am'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung ADD COLUMN freigegeben_am DATETIME NULL, ADD COLUMN freigegeben_von BIGINT UNSIGNED NOT NULL DEFAULT 0" );
            }
            // Tabellen da — nur noch die in 7.65.0 ergänzte Spalte prüfen
            $att = $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE 'attest_bis'" );
            if ( empty( $att ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start
                               ADD COLUMN attest_bis DATE DEFAULT NULL AFTER meldezeit" );
            }
            // 8.10.0: Staffel-Starts. Eine Staffel hat keinen einzelnen
            // Schwimmer, nur Abschnitt, Wettkampfnummer und eine frei
            // eingetippte Streckenbezeichnung (z. B. "4x50 Freistil") —
            // die passt nicht in die alten 10 Zeichen der Strecken-Spalte.
            $stf = $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE 'ist_staffel'" );
            if ( empty( $stf ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start
                               ADD COLUMN ist_staffel TINYINT(1) NOT NULL DEFAULT 0 AFTER schwimmer_id" );
            }
            $str = $wpdb->get_row( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE 'strecke'" );
            if ( $str && stripos( (string) $str->Type, 'varchar(10)' ) !== false ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start
                               MODIFY COLUMN strecke VARCHAR(60) NOT NULL DEFAULT ''" );
            }
            self::freitext_nachruesten( $p );
            // 9.18.0: Auswahl der Wettkämpfe je Mannschaft (abgewählte Nummern)
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung LIKE 'ohne_wk'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung ADD COLUMN ohne_wk TEXT NULL AFTER wettkampfnummern" );
            }
            // 9.19.0: Abschnitte, in denen ein Schwimmer NICHT startet (nur mit DSV7)
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_meldung LIKE 'abschnitte_aus'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung ADD COLUMN abschnitte_aus TEXT NULL AFTER ohne_wk" );
            }
            return;
        }
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_meldung (
            id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
            wettkampf_id     INT UNSIGNED NOT NULL,
            mannschaft_id    INT UNSIGNED NOT NULL,
            abschnitte       TINYINT UNSIGNED NOT NULL DEFAULT 1,
            wettkampfnummern SMALLINT UNSIGNED NOT NULL DEFAULT 1,
            ohne_wk          TEXT NULL,
            abschnitte_aus   TEXT NULL,
            angelegt_von     BIGINT UNSIGNED NOT NULL DEFAULT 0,
            angelegt_am      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            geaendert_am     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_wk_mann (wettkampf_id, mannschaft_id),
            KEY idx_mannschaft (mannschaft_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_meldung_start (
            id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
            meldung_id      INT UNSIGNED NOT NULL,
            schwimmer_id    INT UNSIGNED NOT NULL DEFAULT 0,
            ist_staffel     TINYINT(1) NOT NULL DEFAULT 0,
            schwimmer_name  VARCHAR(200) NOT NULL DEFAULT '',
            jahrgang        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            abschnitt       VARCHAR(20) NOT NULL DEFAULT '',
            wettkampf_nr    VARCHAR(20) NOT NULL DEFAULT '',
            strecke         VARCHAR(60) NOT NULL DEFAULT '',
            meldezeit       VARCHAR(12) NOT NULL DEFAULT '',
            attest_bis      DATE DEFAULT NULL,
            sortierung      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (id),
            KEY idx_meldung (meldung_id, sortierung)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
    }

    /**
     * 8.25.0: Abschnitt und Wettkampfnummer waren Zahlenspalten, weil die
     * Oberfläche nur Auswahllisten anbot. Ausschreibungen halten sich daran
     * aber nicht — „1a", „12/13" oder „A" kommen vor. Beides wird deshalb
     * zu Text. Vorhandene Zahlen wandern unverändert mit; die alte 0 stand
     * für „nichts gewählt" und wird zum leeren Feld, sonst stünde in jeder
     * bisher leeren Zelle plötzlich eine 0.
     */
    private static function freitext_nachruesten( $p ) {
        global $wpdb;
        foreach ( [ 'abschnitt', 'wettkampf_nr' ] as $spalte ) {
            $info = $wpdb->get_row( "SHOW COLUMNS FROM {$p}lsv07i_meldung_start LIKE '{$spalte}'" );
            if ( ! $info || stripos( (string) ( $info->Type ?? '' ), 'varchar' ) !== false ) continue;
            $wpdb->query( "ALTER TABLE {$p}lsv07i_meldung_start
                           MODIFY COLUMN {$spalte} VARCHAR(20) NOT NULL DEFAULT ''" );
            $wpdb->query( "UPDATE {$p}lsv07i_meldung_start SET {$spalte} = ''
                            WHERE {$spalte} = '0'" );
        }
    }

    /**
     * Mannschaften, die der angemeldete Nutzer bearbeiten darf.
     * Rückgabe null = alle (Admin/Schwimmwart), sonst Liste von IDs.
     */
    private static function erlaubte_mannschaften() {
        return LSV07I_Access::erlaubte_mannschaften();   // die EINE Regel, siehe dort
    }

    /** Prüft, ob der Nutzer diese Mannschaft melden darf. */
    private static function darf_mannschaft( $mannschaft_id ) {
        $erlaubt = self::erlaubte_mannschaften();
        if ( $erlaubt === null ) return true;
        return in_array( (int) $mannschaft_id, $erlaubt, true );
    }

    /** Jahrgang aus einem Geburtsdatum (leer wenn unbekannt). */
    private static function jahrgang( $geburtsdatum ) {
        $jahr = (int) substr( (string) $geburtsdatum, 0, 4 );
        return ( $jahr >= 1900 && $jahr <= 2100 ) ? $jahr : 0;
    }

    /**
     * Rechtefrage ohne Abbruch — anders als LSV07I_Access::check(), das bei
     * fehlendem Recht sofort mit einer Fehlerantwort aussteigt.
     */
    private static function darf( $recht ) {
        if ( LSV07I_Access::is_admin() ) return true;
        return class_exists( 'LSV07I_Permissions' )
            && LSV07I_Permissions::can_current( $recht );
    }

    /** Bekannte Strecken (Kürzel => Klartext), leer wenn das Modul fehlt. */
    private static function strecken() {
        return class_exists( 'LSV07I_Ajax_Bestzeiten' ) ? LSV07I_Ajax_Bestzeiten::STRECKEN : [];
    }

    /** Text bereinigen und auf die Spaltenbreite begrenzen. */
    private static function text_kurz( $text, $max ) {
        $text = sanitize_text_field( (string) $text );
        // Mehrfache Leerzeichen zusammenziehen, damit die Liste ruhig wirkt.
        $text = trim( preg_replace( '/\s+/u', ' ', $text ) );
        if ( function_exists( 'mb_substr' ) ) return mb_substr( $text, 0, $max );
        return substr( $text, 0, $max );
    }

    /**
     * Strecke. Die Liste aus den Bestzeiten ist ein Vorschlag, keine
     * Schranke: Ausschreibungen kennen Staffeln ("4x50 Freistil"), Mixed-
     * Wertungen und Sonderstrecken, die dort nie stehen werden. Deshalb
     * wird gespeichert, was dasteht — nur das Kürzel einer bekannten
     * Strecke bleibt das Kürzel, damit Auswertungen weiter greifen. Wer
     * den Klartext einer bekannten Strecke eintippt oder eine exportierte
     * Datei zurückspielt, landet ebenfalls beim Kürzel.
     */
    private static function strecke_pruefen( $wert ) {
        $wert = self::text_kurz( $wert, 60 );
        if ( $wert === '' ) return '';
        $bekannt = self::strecken();
        if ( isset( $bekannt[ $wert ] ) ) return $wert;
        $gesucht = self::streckenschluessel( $wert, $bekannt );
        return $gesucht !== '' ? $gesucht : $wert;
    }

    /**
     * Sucht zu einer Eingabe das Kürzel einer bekannten Strecke — egal ob
     * das Kürzel selbst, der Klartext oder eine Schreibweise mit anderen
     * Leerzeichen eingetippt wurde ("50 m Freistil", "50mfreistil").
     * Leerer Rückgabewert heisst: nicht in der Liste, also freier Text.
     */
    private static function streckenschluessel( $wert, $bekannt ) {
        $norm = static function ( $s ) {
            $s = (string) $s;
            $s = function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
            return (string) preg_replace( '/\s+/u', '', $s );
        };
        $suche = $norm( $wert );
        if ( $suche === '' ) return '';
        foreach ( $bekannt as $kuerzel => $name ) {
            if ( $norm( $kuerzel ) === $suche || $norm( $name ) === $suche ) return $kuerzel;
        }
        return '';
    }

    /**
     * Abschnitt und Wettkampfnummer. Die Anzahl im Kopf der Meldung füllt
     * nur die Vorschlagsliste — gemeldet wird, was in der Ausschreibung
     * steht, und das ist nicht immer eine reine Zahl. Eine "0" aus der
     * alten Zahlenspalte bedeutete "nichts gewählt" und bleibt leer.
     */
    private static function kennung_pruefen( $wert ) {
        $wert = self::text_kurz( $wert, 20 );
        return $wert === '0' ? '' : $wert;
    }

    /**
     * Meldezeit vereinheitlichen: Punkt wird zu Komma, Leerzeichen fliegen
     * raus. Unpassende Eingaben werden verworfen statt gespeichert.
     */
    private static function zeit_pruefen( $zeit ) {
        $zeit = trim( (string) $zeit );
        if ( $zeit === '' ) return '';
        $zeit = str_replace( [ ' ', '.' ], [ '', ',' ], $zeit );
        /* 9.40.1: Gespeichert wird immer im DSV-Zeitformat HH:MM:SS,hh.
           Angenommen werden 1:02,45 / 32,1 / 00:01:02,45; 00:00:00,00 = keine Zeit. */
        if ( preg_match( '/^(\d{1,2}):(\d{2}):(\d{2}),(\d{2})$/', $zeit, $d ) ) {
            $hs = ( (int) $d[1] * 3600 + (int) $d[2] * 60 + (int) $d[3] ) * 100 + (int) $d[4];
        } elseif ( preg_match( self::ZEIT_MUSTER, $zeit ) && preg_match( '/^(?:(\d{1,2}):)?(\d{1,2}),(\d{1,2})$/', $zeit, $x ) ) {
            if ( (int) $x[2] > 59 && $x[1] !== '' ) return '';
            $hs = ( (int) $x[1] * 60 + (int) $x[2] ) * 100 + ( strlen( $x[3] ) === 1 ? (int) $x[3] * 10 : (int) $x[3] );
        } else {
            return '';
        }
        if ( $hs <= 0 ) return '';
        return sprintf( '%02d:%02d:%02d,%02d', intdiv( $hs, 360000 ), intdiv( $hs, 6000 ) % 60, intdiv( $hs, 100 ) % 60, $hs % 100 );
    }

    /**
     * Datum aus dem Formular prüfen. Erlaubt ist ein leeres Feld oder ein
     * echtes Datum im Format JJJJ-MM-TT; alles andere wird verworfen, damit
     * kein Unsinn in der DATE-Spalte landet.
     */
    private static function datum_pruefen( $wert ) {
        $wert = trim( (string) $wert );
        if ( $wert === '' || $wert === '0000-00-00' ) return null;
        if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $wert, $t ) ) return null;
        if ( ! checkdate( (int) $t[2], (int) $t[3], (int) $t[1] ) ) return null;
        return $wert;
    }

    /** Meldung inkl. Wettkampf- und Mannschaftsname laden (oder null). */
    private static function kopf_laden( $meldung_id ) {
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $k = $wpdb->get_row( $wpdb->prepare(
            "SELECT m.*, w.name AS wettkampf_name, w.ort, w.datum_von, w.datum_bis, w.meldeschluss,
                    g.name AS mannschaft_name
               FROM {$p}lsv07i_meldung m
          LEFT JOIN {$p}lsv07i_wettkampf w ON w.id = m.wettkampf_id
          LEFT JOIN {$p}lsv07_gruppen  g ON g.id = m.mannschaft_id
              WHERE m.id = %d",
            absint( $meldung_id )
        ), ARRAY_A );
        if ( $k ) {
            $u = ! empty( $k['freigegeben_von'] ) ? get_userdata( (int) $k['freigegeben_von'] ) : null;
            $k['freigegeben_von_name'] = $u ? ( $u->display_name ?: $u->user_login ) : '';
        }
        return $k;
    }

    /**
     * 9.39.0: Kopf ohne Mannschaftsprüfung — NUR für den Meldungs-Empfänger
     * und den Admin, und nur, wenn die Meldung freigegeben ist (Admin: immer).
     */
    public static function kopf_fuer_empfang( $meldung_id ) {
        if ( ! LSV07I_Meldung_Export::darf_alle() ) return null;
        $k = self::kopf_laden( $meldung_id );
        if ( ! $k ) return null;
        if ( empty( $k['freigegeben_am'] ) && ! LSV07I_Access::is_admin() ) return null;
        return $k;
    }

    /** Freigegebene Meldungen sind gesperrt, bis die Freigabe zurückgezogen ist. */
    private static function gesperrt_pruefen( $kopf ) {
        if ( empty( $kopf['freigegeben_am'] ) ) return;
        wp_send_json_error( [ 'message' => 'Die Meldung ist freigegeben (' . mysql2date( 'd.m.Y H:i', $kopf['freigegeben_am'] )
            . ( $kopf['freigegeben_von_name'] ? ', ' . $kopf['freigegeben_von_name'] : '' ) . ') und deshalb gesperrt. Zum Ändern zuerst „Freigabe zurückziehen“.', 'gesperrt' => true ] );
    }
    /** Hat der Wettkampf freigegebene Meldungen? Dann bleibt die gemeinsame Wettkampfliste, wie sie ist. */
    public static function wettkampf_hat_freigabe( $wettkampf_id ) {
        self::tabellen_sicherstellen();
        global $wpdb;
        return (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$wpdb->prefix}lsv07i_meldung WHERE wettkampf_id = %d AND freigegeben_am IS NOT NULL", (int) $wettkampf_id ) ) > 0;
    }

    /**
     * 9.37.0 für den Export: Kopf einer Meldung, nur wenn der Nutzer die
     * Mannschaft sehen darf; sonst null. Legt fehlende Spalten an.
     */
    public static function export_kopf( $meldung_id ) {
        self::tabellen_sicherstellen();
        $kopf = self::kopf_laden( $meldung_id );
        if ( ! $kopf || ! self::darf_mannschaft( $kopf['mannschaft_id'] ) ) return null;
        return $kopf;
    }

    /** Normalisierte Wettkampfnummer (für den Export). */
    public static function nr_schluessel( $nr ) { return self::nr_norm( $nr ); }

    /**
     * 9.43.0: Staffeln werden je Wettkampf über ALLE Mannschaften des
     * Vereins durchnummeriert — es gibt nur eine „1. Mannschaft“, die
     * weiteren folgen (Reihenfolge der Mannschaften wie in der Liste, dann
     * die Reihenfolge in der Meldung). Liefert [ start_id => Nummer ].
     */
    /**
     * 9.46.0: Die Nummer wird beim Speichern vergeben und bleibt dann fest
     * (Spalte staffel_nr): Eine neue Staffel bekommt die kleinste Nummer, die
     * im selben Wettkampf noch keine Mannschaft hat. Hat eine andere
     * Mannschaft schon 1 (und 2), geht es bei 2 (bzw. 3) weiter. Staffeln aus
     * der Zeit davor bekommen hier einmalig eine Nummer (Reihenfolge der
     * Mannschaften) und behalten sie. Liefert [ start_id => Nummer ].
     */
    public static function staffel_nummern( $wettkampf_id ) {
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $rows = self::staffel_reihe( $wettkampf_id );
        $belegt = []; $out = [];
        foreach ( $rows as $r ) if ( (int) $r['staffel_nr'] > 0 ) {
            $belegt[ self::nr_norm( $r['wettkampf_nr'] ) ][ (int) $r['staffel_nr'] ] = true;
            $out[ (int) $r['id'] ] = (int) $r['staffel_nr'];
        }
        foreach ( $rows as $r ) {
            if ( (int) $r['staffel_nr'] > 0 ) continue;
            $k = self::nr_norm( $r['wettkampf_nr'] );
            $n = self::staffel_frei( $belegt[ $k ] ?? [] );
            $belegt[ $k ][ $n ] = true; $out[ (int) $r['id'] ] = $n;
            $wpdb->update( $p . 'lsv07i_meldung_start', [ 'staffel_nr' => $n ], [ 'id' => (int) $r['id'] ], [ '%d' ], [ '%d' ] );
        }
        return $out;
    }
    /** Kleinste Nummer ab 1, die noch nicht belegt ist. */
    private static function staffel_frei( array $belegt ) {
        for ( $n = 1; isset( $belegt[ $n ] ); $n++ );
        return $n;
    }
    /** Alle Staffel-Starts des Wettkampfs in der Reihenfolge der Mannschaften. */
    private static function staffel_reihe( $wettkampf_id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        return (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT ms.id, ms.meldung_id, ms.wettkampf_nr, ms.staffel_nr FROM {$p}lsv07i_meldung_start ms
               JOIN {$p}lsv07i_meldung m ON m.id = ms.meldung_id
          LEFT JOIN {$p}lsv07_gruppen g ON g.id = m.mannschaft_id
              WHERE m.wettkampf_id = %d AND ms.ist_staffel = 1
           ORDER BY g.sort_order ASC, g.name ASC, m.id ASC, ms.sortierung ASC, ms.id ASC", (int) $wettkampf_id ), ARRAY_A );
    }
    /** Nummern, die ANDERE Mannschaften im Wettkampf haben: [ nr_norm => [ Nummer, … ] ] (für die Anzeige neuer Staffeln). */
    public static function staffel_belegt( $wettkampf_id, $meldung_id ) {
        $num = self::staffel_nummern( $wettkampf_id );
        $out = [];
        foreach ( self::staffel_reihe( $wettkampf_id ) as $r ) {
            if ( (int) $r['meldung_id'] === (int) $meldung_id ) continue;
            $out[ self::nr_norm( $r['wettkampf_nr'] ) ][] = $num[ (int) $r['id'] ] ?? 0;
        }
        return $out;
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  Endpunkte
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Auswahllisten für Schritt 1: Wettkämpfe und Mannschaften, jeweils
     * beschränkt auf das, was der Nutzer melden darf.
     */
    public static function basis() {
        LSV07I_Access::check( 'sw_meld_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $erlaubt = self::erlaubte_mannschaften();

        $mannschaften = [];
        foreach ( (array) LSV07I_DB::get_mannschaften() as $g ) {
            if ( $erlaubt !== null && ! in_array( (int) $g['id'], $erlaubt, true ) ) continue;
            $mannschaften[] = [ 'id' => (int) $g['id'], 'name' => $g['name'] ];
        }

        // Wettkämpfe: die letzten zwei Jahre und alles Kommende reichen für
        // die Meldung — ältere Wettkämpfe blähen die Liste nur auf.
        $wettkaempfe = $wpdb->get_results(
            "SELECT id, name, ort, datum_von, datum_bis
               FROM {$p}lsv07i_wettkampf
              WHERE datum_bis >= DATE_SUB(CURDATE(), INTERVAL 2 YEAR)
           ORDER BY datum_von DESC, id DESC",
            ARRAY_A
        );
        // Teilnehmende Mannschaften je Wettkampf mitgeben, damit die
        // Oberfläche die Mannschaftsauswahl passend vorfiltern kann.
        $zuord = [];
        if ( ! empty( $wettkaempfe ) ) {
            $ids = array_filter( array_map( fn( $w ) => (int) $w['id'], $wettkaempfe ), fn( $i ) => $i > 0 );
            if ( ! empty( $ids ) ) {
                $in = implode( ',', $ids );
                $rows = $wpdb->get_results(
                    "SELECT wettkampf_id, mannschaft_id
                       FROM {$p}lsv07i_wettkampf_mannschaft
                      WHERE wettkampf_id IN ($in)", ARRAY_A );
                foreach ( $rows as $r ) {
                    $zuord[ (int) $r['wettkampf_id'] ][] = (int) $r['mannschaft_id'];
                }
            }
        }
        foreach ( $wettkaempfe as &$w ) {
            $w['id']            = (int) $w['id'];
            $w['mannschaften']  = $zuord[ $w['id'] ] ?? [];
        }
        unset( $w );

        wp_send_json_success( [
            'wettkaempfe'  => $wettkaempfe,
            'mannschaften' => $mannschaften,
            'strecken'     => class_exists( 'LSV07I_Ajax_Bestzeiten' ) ? LSV07I_Ajax_Bestzeiten::STRECKEN : [],
            'darf_edit'    => self::darf( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EDIT ),
            'darf_delete'  => self::darf( LSV07I_Permissions::SCHWIMMEN_MELDUNG_DELETE ),
            'darf_export'  => self::darf( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EXPORT ),
        ] );
    }

    /** Alle Meldelisten, die der Nutzer sehen darf. */
    public static function list_all() {
        LSV07I_Access::check( 'sw_meld_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $erlaubt = self::erlaubte_mannschaften();
        $where   = '1=1';
        if ( $erlaubt !== null ) {
            if ( empty( $erlaubt ) ) { wp_send_json_success( [] ); return; }
            $where .= ' AND m.mannschaft_id IN (' . implode( ',', $erlaubt ) . ')';
        }

        $rows = $wpdb->get_results(
            "SELECT m.id, m.wettkampf_id, m.mannschaft_id, m.abschnitte, m.wettkampfnummern,
                    m.geaendert_am, w.name AS wettkampf_name, w.datum_von, w.datum_bis,
                    g.name AS mannschaft_name,
                    (SELECT COUNT(*) FROM {$p}lsv07i_meldung_start s WHERE s.meldung_id = m.id) AS starts
               FROM {$p}lsv07i_meldung m
          LEFT JOIN {$p}lsv07i_wettkampf w ON w.id = m.wettkampf_id
          LEFT JOIN {$p}lsv07_gruppen  g ON g.id = m.mannschaft_id
              WHERE $where
           ORDER BY w.datum_von DESC, m.id DESC",
            ARRAY_A
        );

        wp_send_json_success( $rows ?: [] );
    }

    /** Eine Meldeliste mit allen Starts. */
    public static function get() {
        LSV07I_Access::check( 'sw_meld_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $id   = absint( $_POST['id'] ?? 0 );
        $kopf = $id ? self::kopf_laden( $id ) : null;
        if ( ! $kopf ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden.' ] );
        if ( ! self::darf_mannschaft( $kopf['mannschaft_id'] ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }

        $starts = $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_meldung_start
              WHERE meldung_id = %d ORDER BY sortierung ASC, id ASC",
            $id
        ), ARRAY_A );

        $kopf['ohne_wk'] = self::ohne_lesen( $kopf['ohne_wk'] ?? null );
        $kopf['abschnitte_aus'] = (object) self::aus_lesen( $kopf['abschnitte_aus'] ?? null );
        wp_send_json_success( [
            'kopf'           => $kopf,
            'starts'         => $starts ?: [],
            'wettkampfliste' => self::wkl_laden( (int) $kopf['wettkampf_id'] ),
            'bahn'           => self::bahn( (int) $kopf['wettkampf_id'] ),
            'darf_liste'     => self::darf( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EDIT ) && self::darf_wettkampf( (int) $kopf['wettkampf_id'] ),
            'staffel_belegt' => (object) self::staffel_belegt( (int) $kopf['wettkampf_id'], $id ),
        ] );
    }

    /** Abschnitte je Schwimmer, in denen er NICHT startet: [ sid => [ "2", … ] ]. */
    private static function aus_lesen( $json ) {
        $a = json_decode( (string) $json, true );
        if ( ! is_array( $a ) ) return [];
        $out = [];
        foreach ( $a as $sid => $liste ) {
            if ( ! ctype_digit( (string) $sid ) || ! is_array( $liste ) ) continue;
            $l = [];
            foreach ( $liste as $ab ) {
                if ( is_int( $ab ) ) $ab = (string) $ab;
                if ( is_string( $ab ) && $ab !== '' && strlen( $ab ) <= 20 && ! in_array( $ab, $l, true ) ) $l[] = $ab;
            }
            if ( $l ) $out[ (int) $sid ] = $l;
        }
        return $out;
    }

    /** Abgewählte Wettkampfnummern einer Meldung (normalisiert); leer = alle gewählt. */
    private static function ohne_lesen( $json ) {
        $a = json_decode( (string) $json, true );
        if ( ! is_array( $a ) ) return [];
        $out = [];
        foreach ( $a as $nr ) {
            if ( is_int( $nr ) ) $nr = (string) $nr;
            if ( is_string( $nr ) && $nr !== '' && strlen( $nr ) <= 20 ) $out[] = $nr;
        }
        return array_values( array_unique( $out ) );
    }

    /**
     * 9.18.0: An welchen Wettkämpfen startet diese Mannschaft? Gespeichert
     * wird, was NICHT angehakt ist — so sind neue Wettkämpfe der Liste von
     * selbst dabei. Die Auswahl gilt nur für diese Meldung (Wettkampf ×
     * Mannschaft); die gemeinsame Wettkampfliste bleibt unberührt, ebenso
     * schon gemeldete Starts.
     */
    public static function auswahl_save() {
        LSV07I_Access::check( 'sw_meld_edit' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $id   = absint( $_POST['meldung_id'] ?? 0 );
        $kopf = $id ? self::kopf_laden( $id ) : null;
        if ( ! $kopf ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden.' ] );
        if ( ! self::darf_mannschaft( $kopf['mannschaft_id'] ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }
        self::gesperrt_pruefen( $kopf );
        $roh = json_decode( (string) wp_unslash( $_POST['ohne'] ?? '' ), true );
        if ( ! is_array( $roh ) ) wp_send_json_error( [ 'message' => 'Die Auswahl ist nicht lesbar.' ] );
        if ( count( $roh ) > self::WKL_MAX ) wp_send_json_error( [ 'message' => 'Die Auswahl ist zu lang.' ] );
        // Nur Nummern, die in der Liste stehen — normalisiert wie überall.
        $da = [];
        foreach ( self::wkl_laden( (int) $kopf['wettkampf_id'] ) as $e ) $da[ self::nr_norm( $e['nr'] ) ] = true;
        $ohne = [];
        foreach ( $roh as $nr ) {
            if ( ! is_string( $nr ) && ! is_int( $nr ) ) wp_send_json_error( [ 'message' => 'Die Auswahl ist nicht lesbar.' ] );
            $n = self::nr_norm( self::kennung_pruefen( (string) $nr ) );
            if ( $n !== '' && isset( $da[ $n ] ) && ! in_array( $n, $ohne, true ) ) $ohne[] = $n;   // als Text: „2" darf keine Zahl werden
        }
        $ok = $wpdb->update( $p . 'lsv07i_meldung', [ 'ohne_wk' => $ohne ? wp_json_encode( $ohne ) : null, 'geaendert_am' => current_time( 'mysql' ) ], [ 'id' => $id ] );
        if ( $ok === false ) wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die Auswahl konnte nicht gespeichert werden.' ) ] );
        LSV07I_Log::write( 'meldung.auswahl', [
            'bereich' => 'Schwimmen', 'ziel_typ' => 'meldung', 'ziel_id' => $id,
            'ziel_name' => $kopf['wettkampf_name'] . ' — ' . $kopf['mannschaft_name'],
            'details' => ( count( $da ) - count( $ohne ) ) . ' von ' . count( $da ) . ' Wettkämpfen gewählt',
        ] );
        wp_send_json_success( [ 'ohne_wk' => $ohne, 'message' => ( count( $da ) - count( $ohne ) ) . ' von ' . count( $da ) . ' Wettkämpfen gewählt.' ] );
    }

    /**
     * Schritt 1 speichern. Gibt es für Wettkampf × Mannschaft schon eine
     * Meldung, wird sie aktualisiert statt eine zweite anzulegen.
     */
    public static function save_kopf() {
        LSV07I_Access::check( 'sw_meld_edit' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $wettkampf_id  = absint( $_POST['wettkampf_id'] ?? 0 );
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        /* Seit 9.17.0 ergeben sich Abschnitte und Nummern aus der
           Wettkampfliste. Die alten Zählfelder bleiben nur, wo sie noch
           geschickt werden (Import); sonst bleibt der gespeicherte Wert. */
        $zaehl_da      = isset( $_POST['abschnitte'] ) || isset( $_POST['wettkampfnummern'] );
        $abschnitte    = max( 1, min( 60, absint( $_POST['abschnitte'] ?? 1 ) ) );
        $nummern       = max( 1, min( 999, absint( $_POST['wettkampfnummern'] ?? 1 ) ) );

        if ( ! $wettkampf_id )  wp_send_json_error( [ 'message' => 'Bitte einen Wettkampf wählen.' ] );
        if ( ! $mannschaft_id ) wp_send_json_error( [ 'message' => 'Bitte eine Mannschaft wählen.' ] );
        if ( ! self::darf_mannschaft( $mannschaft_id ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }

        $wk = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, name FROM {$p}lsv07i_wettkampf WHERE id = %d", $wettkampf_id ), ARRAY_A );
        if ( ! $wk ) wp_send_json_error( [ 'message' => 'Wettkampf nicht gefunden.' ] );

        $vorhanden = $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$p}lsv07i_meldung WHERE wettkampf_id = %d AND mannschaft_id = %d",
            $wettkampf_id, $mannschaft_id
        ) );

        if ( $vorhanden ) {
            $felder = [ 'geaendert_am' => current_time( 'mysql' ) ];
            if ( $zaehl_da ) { $felder['abschnitte'] = $abschnitte; $felder['wettkampfnummern'] = $nummern; }
            $ok = $wpdb->update( $p . 'lsv07i_meldung', $felder, [ 'id' => (int) $vorhanden ] );
            if ( $ok === false ) {
                wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die Meldung konnte nicht gespeichert werden.' ) ] );
            }
            $id = (int) $vorhanden;
        } else {
            $ok = $wpdb->insert(
                $p . 'lsv07i_meldung',
                [
                    'wettkampf_id'     => $wettkampf_id,
                    'mannschaft_id'    => $mannschaft_id,
                    'abschnitte'       => $abschnitte,
                    'wettkampfnummern' => $nummern,
                    'angelegt_von'     => get_current_user_id(),
                    'angelegt_am'      => current_time( 'mysql' ),
                    'geaendert_am'     => current_time( 'mysql' ),
                ],
                [ '%d', '%d', '%d', '%d', '%d', '%s', '%s' ]
            );
            if ( ! $ok ) {
                wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die Meldung konnte nicht angelegt werden.' ) ] );
            }
            $id = (int) $wpdb->insert_id;
        }

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( $vorhanden ? 'meldung.update' : 'meldung.create', [
                'bereich'   => 'Schwimmen',
                'ziel_typ'  => 'meldung',
                'ziel_id'   => $id,
                'ziel_name' => $wk['name'],
                'details'   => $zaehl_da ? $abschnitte . ' Abschnitte, ' . $nummern . ' Wettkampfnummern' : '',
            ] );
        }

        wp_send_json_success( [
            'id'    => $id,
            'kopf'  => self::kopf_laden( $id ),
            'neu'   => ! $vorhanden,
        ] );
    }

    /**
     * Schritt 2 + 3 speichern: die komplette Startliste wird ersetzt.
     * Erwartet $_POST['starts'] als JSON-Liste von Objekten mit
     * schwimmer_id, abschnitt, wettkampf_nr, strecke, meldezeit.
     */
    public static function save_starts() {
        LSV07I_Access::check( 'sw_meld_edit' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $meldung_id = absint( $_POST['meldung_id'] ?? 0 );
        $kopf = $meldung_id ? self::kopf_laden( $meldung_id ) : null;
        if ( ! $kopf ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden.' ] );
        if ( ! self::darf_mannschaft( $kopf['mannschaft_id'] ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }
        self::gesperrt_pruefen( $kopf );

        $roh = wp_unslash( $_POST['starts'] ?? '[]' );
        $liste = json_decode( (string) $roh, true );
        if ( ! is_array( $liste ) ) wp_send_json_error( [ 'message' => 'Startliste nicht lesbar.' ] );
        if ( count( $liste ) > 500 ) {
            wp_send_json_error( [ 'message' => 'Mehr als 500 Starts sind nicht vorgesehen.' ] );
        }

        // Namen und Jahrgänge frisch aus der Mannschaft holen, damit nichts
        // aus dem Browser übernommen wird, was dort manipuliert sein könnte.
        $stamm = [];
        foreach ( (array) LSV07I_DB::get_schwimmer( (int) $kopf['mannschaft_id'] ) as $s ) {
            $stamm[ (int) $s['id'] ] = [
                'name'       => trim( $s['first_name'] . ' ' . $s['last_name'] ),
                'jahrgang'   => self::jahrgang( $s['birth_date'] ),
                'attest_bis' => self::datum_pruefen( $s['attest_expires'] ?? '' ),
            ];
        }

        /* Wettkampfliste: Wo die Nummer in der Liste steht, gelten deren
           Abschnitt und Strecke, und Geschlecht und Jahrgang müssen passen.
           Starts ausserhalb der Liste (ältere Meldungen, Import) bleiben
           erlaubt, wie sie sind. */
        $wkl   = [];
        foreach ( self::wkl_laden( (int) $kopf['wettkampf_id'] ) as $e ) $wkl[ self::nr_norm( $e['nr'] ) ] = $e;
        $gesch = self::geschlechter( array_keys( $stamm ) );
        $schon = [];
        $fehler = function ( $text ) { wp_send_json_error( [ 'message' => $text ] ); };

        /* 9.19.0: Abschnitte je Schwimmer — nur für Wettkämpfe aus einer
           DSV7-Ausschreibung. Gespeichert wird, wo jemand NICHT startet. */
        $dsv7_abschnitte = [];
        foreach ( $wkl as $e ) if ( $e['quelle'] === 'dsv7' && $e['abschnitt'] !== '' ) $dsv7_abschnitte[ $e['abschnitt'] ] = true;
        $aus = self::aus_lesen( $kopf['abschnitte_aus'] ?? null );
        $aus_neu = null;
        if ( isset( $_POST['abschnitte_aus'] ) ) {
            $roh_aus = json_decode( (string) wp_unslash( $_POST['abschnitte_aus'] ), true );
            if ( ! is_array( $roh_aus ) ) wp_send_json_error( [ 'message' => 'Die Abschnitte sind nicht lesbar.' ] );
            $aus = [];
            foreach ( $roh_aus as $aus_sid => $aus_liste ) {   // eigene Namen: $liste ist die Startliste
                if ( ! ctype_digit( (string) $aus_sid ) || ! isset( $stamm[ (int) $aus_sid ] ) ) continue;
                if ( ! is_array( $aus_liste ) || count( $aus_liste ) > 60 ) wp_send_json_error( [ 'message' => 'Die Abschnitte sind nicht lesbar.' ] );
                $l = [];
                foreach ( $aus_liste as $ab ) {
                    $ab = self::kennung_pruefen( is_scalar( $ab ) ? (string) $ab : '' );
                    if ( isset( $dsv7_abschnitte[ $ab ] ) && ! in_array( $ab, $l, true ) ) $l[] = $ab;
                }
                if ( $l ) $aus[ (int) $aus_sid ] = $l;
            }
            $aus_neu = $aus;
        }

        $zeilen = [];
        $sort   = 0;
        foreach ( $liste as $eintrag ) {
            if ( ! is_array( $eintrag ) ) continue;
            $nr_roh = self::kennung_pruefen( $eintrag['wettkampf_nr'] ?? '' );
            $wk_e   = $nr_roh !== '' ? ( $wkl[ self::nr_norm( $nr_roh ) ] ?? null ) : null;
            if ( $wk_e ) {
                $ist_st = ! empty( $eintrag['ist_staffel'] );
                if ( $ist_st !== (bool) $wk_e['ist_staffel'] ) {
                    $fehler( 'Wettkampf ' . $wk_e['nr'] . ' ist laut Wettkampfliste ' . ( $wk_e['ist_staffel'] ? 'eine Staffel' : 'keine Staffel' ) . '.' );
                }
                $eintrag['wettkampf_nr'] = $wk_e['nr'];
                $eintrag['abschnitt']    = $wk_e['abschnitt'];
                $eintrag['strecke']      = $wk_e['strecke'];
            }

            // ── Staffel ────────────────────────────────────────────────
            // Kein einzelner Schwimmer, keine Meldezeit, kein Attest —
            // nur Abschnitt, Wettkampfnummer und die frei eingetippte
            // Streckenbezeichnung.
            if ( ! empty( $eintrag['ist_staffel'] ) ) {
                /* 9.40.3: Meldezeit der Staffel und (freiwillig) die Aufstellung:
                   je Position ein Schwimmer der Mannschaft oder 0 (= noch offen). */
                $strecke_st = self::strecke_pruefen( $eintrag['strecke'] ?? '' );
                $anz = preg_match( '/^\s*(\d+)\s*[x×]/iu', $strecke_st, $am ) ? max( 2, min( 10, (int) $am[1] ) ) : 4;
                $auf = [];
                if ( isset( $eintrag['aufstellung'] ) && is_array( $eintrag['aufstellung'] ) ) {
                    if ( count( $eintrag['aufstellung'] ) > $anz ) $fehler( 'Staffel in Wettkampf ' . ( $eintrag['wettkampf_nr'] ?? '' ) . ': höchstens ' . $anz . ' Schwimmer.' );
                    foreach ( array_values( $eintrag['aufstellung'] ) as $pos => $asid ) {
                        $asid = absint( $asid );
                        if ( ! $asid ) { $auf[] = 0; continue; }
                        if ( ! isset( $stamm[ $asid ] ) ) $fehler( 'Staffel in Wettkampf ' . ( $eintrag['wettkampf_nr'] ?? '' ) . ': Position ' . ( $pos + 1 ) . ' ist kein Schwimmer dieser Mannschaft.' );
                        if ( in_array( $asid, $auf, true ) ) $fehler( 'Staffel in Wettkampf ' . ( $eintrag['wettkampf_nr'] ?? '' ) . ': ' . $stamm[ $asid ]['name'] . ' steht zweimal in derselben Staffel.' );
                        $sg = $gesch[ $asid ] ?? '';
                        if ( $sg === '' ) $fehler( 'Für ' . $stamm[ $asid ]['name'] . ' ist kein Geschlecht hinterlegt — bitte zuerst eintragen (in der Meldetabelle links beim Namen).' );
                        $wg = $wk_e ? strtoupper( (string) $wk_e['geschlecht'] ) : '';
                        if ( in_array( $wg, [ 'M', 'W' ], true ) && in_array( $sg, [ 'M', 'W' ], true ) && $sg !== $wg ) {
                            $fehler( 'Staffel in Wettkampf ' . ( $eintrag['wettkampf_nr'] ?? '' ) . ': ' . $stamm[ $asid ]['name'] . ' passt nicht (Staffel nur ' . ( $wg === 'M' ? 'männlich' : 'weiblich' ) . ').' );
                        }
                        $auf[] = $asid;
                    }
                    while ( $auf && end( $auf ) === 0 ) array_pop( $auf );
                }
                $zeilen[] = [
                    'meldung_id'     => $meldung_id,
                    'schwimmer_id'   => 0,
                    'ist_staffel'    => 1,
                    'schwimmer_name' => '',
                    'jahrgang'       => 0,
                    'abschnitt'      => self::kennung_pruefen( $eintrag['abschnitt'] ?? '' ),
                    'wettkampf_nr'   => self::kennung_pruefen( $eintrag['wettkampf_nr'] ?? '' ),
                    'strecke'        => $strecke_st,
                    'meldezeit'      => self::zeit_pruefen( $eintrag['meldezeit'] ?? '' ),
                    'attest_bis'     => null,
                    'aufstellung'    => $auf ? wp_json_encode( $auf ) : null,
                    'sortierung'     => $sort++,
                ];
                continue;
            }

            $sid = absint( $eintrag['schwimmer_id'] ?? 0 );
            if ( ! isset( $stamm[ $sid ] ) ) continue;   // fremder Schwimmer: überspringen
            /* 9.38.0: Ohne Geschlecht keine Meldung (DSV-Datei und Formular
               verlangen es). Eintragen geht in der Meldetabelle oder unter
               Schwimmer; die Trainer lassen sich dazu auffordern. */
            if ( ( $gesch[ $sid ] ?? '' ) === '' ) {
                $fehler( 'Für ' . $stamm[ $sid ]['name'] . ' ist kein Geschlecht hinterlegt — bitte zuerst eintragen (in der Meldetabelle links beim Namen).' );
            }

            /* Geprüft wird nur, was aus einer DSV7-Ausschreibung stammt. Eine
               von Hand angelegte Liste ist Information, keine Regel. */
            if ( $wk_e && $wk_e['quelle'] === 'dsv7' ) {
                $name = $stamm[ $sid ]['name'];
                $sg   = $gesch[ $sid ] ?? '';
                if ( $wk_e['abschnitt'] !== '' && in_array( $wk_e['abschnitt'], $aus[ $sid ] ?? [], true ) ) {
                    $fehler( $name . ' startet nicht in Abschnitt ' . $wk_e['abschnitt'] . ' — Wettkampf ' . $wk_e['nr'] . ' geht so nicht.' );
                }
                if ( in_array( $wk_e['geschlecht'], [ 'M', 'W' ], true ) && in_array( $sg, [ 'M', 'W' ], true ) && $sg !== $wk_e['geschlecht'] ) {
                    $fehler( $name . ' darf in Wettkampf ' . $wk_e['nr'] . ' nicht starten (nur ' . ( $wk_e['geschlecht'] === 'M' ? 'männlich' : 'weiblich' ) . ').' );
                }
                $jg = $stamm[ $sid ]['jahrgang'];
                if ( $wk_e['wertungen'] ) {
                    if ( ! self::wertung_passt( $wk_e['wertungen'], $jg, $sg ) ) {
                        $fehler( $name . ' (Jahrgang ' . $jg . ') passt in Wettkampf ' . $wk_e['nr'] . ' in keine Wertung (' . self::wertungen_text( $wk_e['wertungen'] ) . ').' );
                    }
                } elseif ( $jg && ( ( $wk_e['jg_von'] && $jg < $wk_e['jg_von'] ) || ( $wk_e['jg_bis'] && $jg > $wk_e['jg_bis'] ) ) ) {
                    $fehler( $name . ' (Jahrgang ' . $jg . ') darf in Wettkampf ' . $wk_e['nr'] . ' nicht starten (Jahrgänge ' . self::jg_text( $wk_e ) . ').' );
                }
            }
            if ( $wk_e ) {
                $name = $stamm[ $sid ]['name'];
                $schluessel = $sid . '|' . self::nr_norm( $wk_e['nr'] );
                if ( isset( $schon[ $schluessel ] ) ) $fehler( $name . ' ist für Wettkampf ' . $wk_e['nr'] . ' doppelt gemeldet.' );
                $schon[ $schluessel ] = true;
            }

            // Attest-Datum: anders als Name und Jahrgang kommt es bewusst aus
            // dem Formular — es darf für diese eine Meldung abweichen. Fehlt
            // es, greifen die Stammdaten. Geschrieben wird nur hier, die
            // Stammdaten des Schwimmers bleiben unverändert.
            $attest = array_key_exists( 'attest_bis', $eintrag )
                ? self::datum_pruefen( $eintrag['attest_bis'] )
                : $stamm[ $sid ]['attest_bis'];

            $zeilen[] = [
                'meldung_id'     => $meldung_id,
                'schwimmer_id'   => $sid,
                'ist_staffel'    => 0,
                'schwimmer_name' => $stamm[ $sid ]['name'],
                'jahrgang'       => $stamm[ $sid ]['jahrgang'],
                'abschnitt'      => self::kennung_pruefen( $eintrag['abschnitt'] ?? '' ),
                'wettkampf_nr'   => self::kennung_pruefen( $eintrag['wettkampf_nr'] ?? '' ),
                'strecke'        => self::strecke_pruefen( $eintrag['strecke'] ?? '' ),
                'meldezeit'      => self::zeit_pruefen( $eintrag['meldezeit'] ?? '' ),
                'attest_bis'     => $attest,
                'sortierung'     => $sort++,
            ];
        }

        /* 9.46.0: feste Staffel-Nummern. Bisherige Staffeln dieser Meldung
           behalten je Wettkampf ihre Nummern (in ihrer Reihenfolge), neue
           bekommen die kleinste freie Nummer im Wettkampf. */
        $num = self::staffel_nummern( (int) $kopf['wettkampf_id'] );
        $eigen = []; $fremd = [];
        foreach ( self::staffel_reihe( (int) $kopf['wettkampf_id'] ) as $r ) {
            $k = self::nr_norm( $r['wettkampf_nr'] ); $n = $num[ (int) $r['id'] ] ?? 0;
            if ( (int) $r['meldung_id'] === $meldung_id ) $eigen[ $k ][] = $n; else $fremd[ $k ][ $n ] = true;
        }
        foreach ( $zeilen as &$z ) {
            if ( (int) $z['ist_staffel'] !== 1 ) continue;
            $k = self::nr_norm( $z['wettkampf_nr'] );
            $n = ! empty( $eigen[ $k ] ) ? array_shift( $eigen[ $k ] ) : 0;
            if ( ! $n || isset( $fremd[ $k ][ $n ] ) ) $n = self::staffel_frei( $fremd[ $k ] ?? [] );
            $fremd[ $k ][ $n ] = true;   // gilt ab jetzt als belegt (auch für weitere eigene Staffeln)
            $z['staffel_nr'] = $n;
        }
        unset( $z );

        $wpdb->query( $wpdb->prepare(
            "DELETE FROM {$p}lsv07i_meldung_start WHERE meldung_id = %d", $meldung_id ) );

        foreach ( $zeilen as $z ) {
            // Formate nach Feldnamen (9.40.3: Staffelzeilen haben zusätzlich „aufstellung“)
            $ok = $wpdb->insert( $p . 'lsv07i_meldung_start', $z,
                array_map( fn( $k ) => in_array( $k, [ 'meldung_id', 'schwimmer_id', 'ist_staffel', 'jahrgang', 'sortierung', 'staffel_nr' ], true ) ? '%d' : '%s', array_keys( $z ) ) );
            if ( ! $ok ) {
                wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Ein Start konnte nicht gespeichert werden.' ) ] );
            }
        }

        $felder = [ 'geaendert_am' => current_time( 'mysql' ) ];
        if ( $aus_neu !== null ) $felder['abschnitte_aus'] = $aus_neu ? wp_json_encode( (object) $aus_neu ) : null;
        $wpdb->update( $p . 'lsv07i_meldung', $felder, [ 'id' => $meldung_id ] );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'meldung.starts', [
                'bereich'   => 'Schwimmen',
                'ziel_typ'  => 'meldung',
                'ziel_id'   => $meldung_id,
                'ziel_name' => $kopf['wettkampf_name'] . ' — ' . $kopf['mannschaft_name'],
                'details'   => count( $zeilen ) . ' Starts gespeichert',
            ] );
        }

        $gespeichert = $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_meldung_start
              WHERE meldung_id = %d ORDER BY sortierung ASC, id ASC", $meldung_id ), ARRAY_A );

        wp_send_json_success( [
            'anzahl'  => count( $zeilen ),
            'starts'  => $gespeichert ?: [],
            'staffel_belegt' => (object) self::staffel_belegt( (int) $kopf['wettkampf_id'], $meldung_id ),
            'message' => count( $zeilen ) === 1
                ? 'Meldung gespeichert — 1 Start.'
                : 'Meldung gespeichert — ' . count( $zeilen ) . ' Starts.',
        ] );
    }

    /** Meldeliste samt Starts löschen. */
    public static function delete() {
        LSV07I_Access::check( 'sw_meld_delete' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        $id   = absint( $_POST['id'] ?? 0 );
        $kopf = $id ? self::kopf_laden( $id ) : null;
        if ( ! $kopf ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden.' ] );
        if ( ! self::darf_mannschaft( $kopf['mannschaft_id'] ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }
        self::gesperrt_pruefen( $kopf );

        $wpdb->query( $wpdb->prepare(
            "DELETE FROM {$p}lsv07i_meldung_start WHERE meldung_id = %d", $id ) );
        $wpdb->delete( $p . 'lsv07i_meldung', [ 'id' => $id ], [ '%d' ] );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'meldung.delete', [
                'bereich'   => 'Schwimmen',
                'ziel_typ'  => 'meldung',
                'ziel_id'   => $id,
                'ziel_name' => $kopf['wettkampf_name'] . ' — ' . $kopf['mannschaft_name'],
            ] );
        }

        wp_send_json_success( [ 'message' => 'Meldung gelöscht.' ] );
    }

    /** Schwimmer einer Mannschaft mit Jahrgang — Grundlage für Schritt 2. */
    public static function schwimmer() {
        LSV07I_Access::check( 'sw_meld_read' );
        self::tabellen_sicherstellen();

        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        if ( ! $mannschaft_id ) wp_send_json_error( [ 'message' => 'Keine Mannschaft angegeben.' ] );
        if ( ! self::darf_mannschaft( $mannschaft_id ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }

        $kader = (array) LSV07I_DB::get_schwimmer( $mannschaft_id );
        $ids   = array_map( fn( $s ) => (int) $s['id'], $kader );
        $gesch = self::geschlechter( $ids );
        $bz    = self::bestzeiten( $ids );
        global $wpdb;
        $mit_id = $ids ? array_map( 'intval', (array) $wpdb->get_col(
            "SELECT id FROM {$wpdb->prefix}mv_swimmers WHERE TRIM(dsv_id) <> '' AND id IN (" . implode( ',', $ids ) . ")" ) ) : [];
        if ( $ids && $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . 'lsv07i_personen' ) ) ) ) {
            $mit_id = array_merge( $mit_id, array_map( 'intval', (array) $wpdb->get_col(
                "SELECT legacy_swimmer_id FROM {$wpdb->prefix}lsv07i_personen WHERE TRIM(COALESCE(dsv_id,'')) <> '' AND legacy_swimmer_id IN (" . implode( ',', $ids ) . ")" ) ) );
        }
        $out = [];
        foreach ( $kader as $s ) {
            $out[] = [
                'dsv_id_fehlt' => ! in_array( (int) $s['id'], $mit_id, true ),
                'geschlecht' => $gesch[ (int) $s['id'] ] ?? '',
                'id'         => (int) $s['id'],
                'name'       => trim( $s['first_name'] . ' ' . $s['last_name'] ),
                'nachname'   => $s['last_name'],
                'vorname'    => $s['first_name'],
                'jahrgang'   => self::jahrgang( $s['birth_date'] ),
                // Vorbelegung für die Meldetabelle — dort einzeln änderbar
                'attest_bis' => self::datum_pruefen( $s['attest_expires'] ?? '' ),
                // 9.38.0: beste Zeit je Strecke und Bahn (für die Meldezeit)
                'bestzeiten' => (object) ( $bz[ (int) $s['id'] ] ?? [] ),
            ];
        }

        wp_send_json_success( $out );
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  Wettkampfliste (9.17.0)
    // ═══════════════════════════════════════════════════════════════════════
    /*
     * Je Wettkampf eine Liste der Wettkämpfe der Ausschreibung: Nummer,
     * Abschnitt, Strecke, Staffel, Geschlecht, Jahrgänge. Sie gilt für alle
     * Mannschaften dieses Wettkampfs. Wer meldet, wählt nur noch die Nummer
     * (im Raster ein Häkchen); Abschnitt und Strecke kommen von hier.
     */

    const WKL_MAX = 200;

    private static function wkl_tabelle( $p ) {
        global $wpdb;
        static $da = false;
        if ( $da ) return;
        $da = true;
        if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_wettkampf_wk' ) ) ) ) {
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_wettkampf_wk LIKE 'wertungen'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_wettkampf_wk ADD COLUMN art CHAR(1) NOT NULL DEFAULT '' AFTER nr,
                               ADD COLUMN wertungen TEXT NULL AFTER jg_bis, ADD COLUMN pflicht TEXT NULL AFTER wertungen" );
            }
            // 9.37.0: vollständige DSV-Definition je Wettkampf (für den Meldeexport)
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_wettkampf_wk LIKE 'dsv'" ) ) {
                $wpdb->query( "ALTER TABLE {$p}lsv07i_wettkampf_wk ADD COLUMN dsv TEXT NULL AFTER pflicht" );
            }
            return;
        }
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_wettkampf_wk (
            id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
            wettkampf_id  INT UNSIGNED NOT NULL,
            nr            VARCHAR(20) NOT NULL,
            art           CHAR(1) NOT NULL DEFAULT '',
            abschnitt     VARCHAR(20) NOT NULL DEFAULT '',
            strecke       VARCHAR(60) NOT NULL DEFAULT '',
            ist_staffel   TINYINT(1) NOT NULL DEFAULT 0,
            geschlecht    CHAR(1) NOT NULL DEFAULT '',
            jg_von        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            jg_bis        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            wertungen     TEXT NULL,
            pflicht       TEXT NULL,
            dsv           TEXT NULL,
            sortierung    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            quelle        VARCHAR(10) NOT NULL DEFAULT 'hand',
            geaendert_von BIGINT UNSIGNED NOT NULL DEFAULT 0,
            geaendert_am  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_wk (wettkampf_id, sortierung)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
    }

    /** Nummer für den Vergleich: ohne Leerzeichen, klein. „12 a" = „12a". */
    private static function nr_norm( $nr ) {
        $nr = preg_replace( '/\s+/u', '', (string) $nr );
        return function_exists( 'mb_strtolower' ) ? mb_strtolower( $nr ) : strtolower( $nr );
    }

    private static function jg_text( $e ) {
        if ( $e['jg_von'] && $e['jg_bis'] ) return $e['jg_von'] === $e['jg_bis'] ? (string) $e['jg_von'] : $e['jg_von'] . '–' . $e['jg_bis'];
        if ( $e['jg_von'] ) return $e['jg_von'] . ' und jünger';
        if ( $e['jg_bis'] ) return $e['jg_bis'] . ' und älter';
        return 'alle';
    }

    /** Wertungen [[von, bis, g], …] (0 = offen) oder null = keine Jahrgangsliste. */
    private static function wertungen_lesen( $json ) {
        $a = json_decode( (string) $json, true );
        if ( ! is_array( $a ) || ! $a ) return null;
        $out = [];
        foreach ( $a as $w ) {
            if ( ! is_array( $w ) || count( $w ) !== 3 || ! is_int( $w[0] ) || ! is_int( $w[1] ) || ! in_array( $w[2], [ '', 'M', 'W', 'X', 'D' ], true ) ) return null;
            $out[] = [ $w[0], $w[1], $w[2] ];
        }
        return $out;
    }

    /** Pflichtzeiten [[von, bis, hundertstel, g], …]; leer = keine. */
    private static function pflicht_lesen( $json ) {
        $a = json_decode( (string) $json, true );
        if ( ! is_array( $a ) ) return [];
        $out = [];
        foreach ( $a as $w ) {
            if ( ! is_array( $w ) || count( $w ) !== 4 || ! is_int( $w[0] ) || ! is_int( $w[1] ) || ! is_int( $w[2] ) || $w[2] <= 0 || ! in_array( $w[3], [ '', 'M', 'W', 'D' ], true ) ) return [];
            $out[] = [ $w[0], $w[1], $w[2], $w[3] ];
        }
        return $out;
    }

    /** Passt ein Jahrgang/Geschlecht zu einer Wertung? Unbekanntes passt (die Oberfläche warnt). */
    private static function wertung_passt( array $wl, $jg, $g ) {
        foreach ( $wl as [ $v, $b, $wg ] ) {
            if ( $jg && ( ( $v && $jg < $v ) || ( $b && $jg > $b ) ) ) continue;
            // Wie beim Wettkampf: Nur männlich/weiblich schliessen sich aus.
            // Divers-Wertungen sind für alle offen, divers Gemeldete passen
            // in jede Wertung (Entscheid des Vereins).
            if ( in_array( $wg, [ 'M', 'W' ], true ) && in_array( $g, [ 'M', 'W' ], true ) && $wg !== $g ) continue;
            return true;
        }
        return false;
    }

    private static function wertungen_text( array $wl ) {
        return implode( ', ', array_map( fn( $w ) => self::jg_text( [ 'jg_von' => $w[0], 'jg_bis' => $w[1] ] ) . ( in_array( $w[2], [ 'M', 'W', 'D' ], true ) ? ' (' . strtolower( $w[2] ) . ')' : '' ), $wl ) );
    }

    /**
     * Die Liste aus einer DSV7-Ausschreibung übernehmen (ersetzt die
     * vorhandene). Die Zeilen kommen aus LSV07I_Dsv7::lesen() — dort ist
     * jede Angabe schon geprüft.
     */
    public static function wkl_aus_dsv7( $wettkampf_id, array $wettkaempfe ) {
        global $wpdb;
        $p = $wpdb->prefix;
        self::wkl_tabelle( $p );
        $wpdb->query( 'START TRANSACTION' );
        $wpdb->query( $wpdb->prepare( "DELETE FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d", (int) $wettkampf_id ) );
        $z = 0;
        foreach ( $wettkaempfe as $w ) {
            $ok = $wpdb->insert( $p . 'lsv07i_wettkampf_wk', [
                'wettkampf_id' => (int) $wettkampf_id, 'nr' => (string) $w['nr'], 'art' => (string) $w['art'],
                'abschnitt' => (string) $w['abschnitt'], 'strecke' => self::text_kurz( $w['strecke'], 60 ),
                'ist_staffel' => $w['ist_staffel'] ? 1 : 0, 'geschlecht' => $w['geschlecht'] === 'X' ? 'X' : $w['geschlecht'],
                'jg_von' => (int) $w['jg_von'], 'jg_bis' => (int) $w['jg_bis'],
                'wertungen' => $w['wertungen'] ? wp_json_encode( $w['wertungen'] ) : null,
                'pflicht' => $w['pflicht'] ? wp_json_encode( $w['pflicht'] ) : null,
                'dsv' => ! empty( $w['dsv'] ) ? wp_json_encode( $w['dsv'] ) : null,
                'sortierung' => ++$z, 'quelle' => 'dsv7',
                'geaendert_von' => get_current_user_id(), 'geaendert_am' => current_time( 'mysql' ),
            ] );
            if ( ! $ok ) { $wpdb->query( 'ROLLBACK' ); return false; }
        }
        $wpdb->query( 'COMMIT' );
        return $z;
    }

    /** Die Liste eines Wettkampfs, sortiert. */
    private static function wkl_laden( $wettkampf_id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        self::wkl_tabelle( $p );
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT nr, art, abschnitt, strecke, ist_staffel, geschlecht, jg_von, jg_bis, wertungen, pflicht, quelle
               FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d ORDER BY sortierung ASC, id ASC",
            (int) $wettkampf_id ), ARRAY_A );
        return array_map( fn( $r ) => [
            'nr' => $r['nr'], 'abschnitt' => $r['abschnitt'], 'strecke' => $r['strecke'],
            'ist_staffel' => (int) $r['ist_staffel'], 'geschlecht' => $r['geschlecht'],
            'jg_von' => (int) $r['jg_von'], 'jg_bis' => (int) $r['jg_bis'], 'quelle' => $r['quelle'],
            'wertungen' => self::wertungen_lesen( $r['wertungen'] ),
            'pflicht' => self::pflicht_lesen( $r['pflicht'] ),
        ], $rows ?: [] );
    }

    /**
     * Darf der Nutzer die Liste dieses Wettkampfs ändern? Sie gilt für alle
     * Mannschaften des Wettkampfs. Wer für eine von ihnen melden darf, darf
     * sie pflegen; ist keine zugeordnet, jeder mit Melderecht.
     */
    private static function darf_wettkampf( $wettkampf_id ) {
        $erlaubt = self::erlaubte_mannschaften();
        if ( $erlaubt === null ) return true;
        global $wpdb;
        $zug = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare(
            "SELECT mannschaft_id FROM {$wpdb->prefix}lsv07i_wettkampf_mannschaft WHERE wettkampf_id = %d", (int) $wettkampf_id ) ) );
        if ( ! $zug ) return ! empty( $erlaubt );
        return (bool) array_intersect( $zug, $erlaubt );
    }

    /**
     * 9.38.0: Beste Zeit je Schwimmer, Strecke und Bahn aus den Bestzeiten:
     * [ sid => [ '100B' => [ '25' => '1:02,45', '50' => … , '' => … ] ] ]
     * ('' = Bahn unbekannt). Die Meldetabelle nimmt die der Bahnlänge des
     * Wettkampfs, sonst die schnellste.
     */
    public static function bestzeiten( array $ids ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $ids = array_values( array_filter( array_map( 'intval', $ids ) ) );
        if ( ! $ids || ! $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_bestzeiten' ) ) ) ) return [];
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_bestzeiten LIKE 'swimmer_id'" ) ) return [];
        $mit_bahn = (bool) $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_bestzeiten LIKE 'bahn'" );
        $rows = $wpdb->get_results( "SELECT swimmer_id, strecke, " . ( $mit_bahn ? "COALESCE(bahn,'')" : "''" ) . " AS bahn, MIN(zeit_sek) AS sek
              FROM {$p}lsv07i_bestzeiten WHERE zeit_sek > 0 AND swimmer_id IN (" . implode( ',', $ids ) . ")
          GROUP BY swimmer_id, strecke, bahn", ARRAY_A );
        $out = [];
        foreach ( (array) $rows as $r ) {
            $hs = (int) round( (float) $r['sek'] * 100 );
            if ( $hs <= 0 ) continue;
            $min = intdiv( $hs, 6000 ); $rest = $hs % 6000;
            $t = ( $min ? $min . ':' . sprintf( '%02d', intdiv( $rest, 100 ) ) : (string) intdiv( $rest, 100 ) ) . ',' . sprintf( '%02d', $rest % 100 );
            $out[ (int) $r['swimmer_id'] ][ (string) $r['strecke'] ][ (string) $r['bahn'] ] = $t;
        }
        return $out;
    }

    /** Bahnlänge aus der eingelesenen DSV-Ausschreibung ('' wenn unbekannt). */
    private static function bahn( $wettkampf_id ) {
        global $wpdb;
        $t = $wpdb->prefix . 'lsv07i_wettkampf';
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'dsv_meta'" ) ) return '';
        $m = json_decode( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_meta FROM $t WHERE id = %d", (int) $wettkampf_id ) ), true );
        return is_array( $m ) ? (string) ( $m['bahn'] ?? '' ) : '';
    }

    /**
     * 9.38.0: Geschlecht eines Schwimmers aus der Meldetabelle eintragen —
     * nur, solange keins hinterlegt ist (ändern bleibt der
     * Personenverwaltung vorbehalten), nur für Schwimmer der eigenen
     * Mannschaft.
     */
    public static function geschlecht_setzen() {
        LSV07I_Access::check( 'sw_meld_edit' );
        global $wpdb;
        $p = $wpdb->prefix;
        $mid = absint( $_POST['mannschaft_id'] ?? 0 );
        $sid = absint( $_POST['schwimmer_id'] ?? 0 );
        $g   = strtoupper( sanitize_key( wp_unslash( $_POST['geschlecht'] ?? '' ) ) );
        if ( ! in_array( $g, [ 'M', 'W', 'D' ], true ) ) wp_send_json_error( [ 'message' => 'Bitte männlich, weiblich oder divers wählen.' ] );
        if ( ! $mid || ! self::darf_mannschaft( $mid ) ) wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ], 403 );
        $kader = array_map( fn( $s ) => (int) $s['id'], (array) LSV07I_DB::get_schwimmer( $mid ) );
        if ( ! in_array( $sid, $kader, true ) ) wp_send_json_error( [ 'message' => 'Dieser Schwimmer gehört nicht zur Mannschaft.' ], 403 );
        self::person_sicherstellen( $sid );   // 9.39.1: fehlende Person verknüpfen/anlegen
        $pers = $wpdb->get_row( $wpdb->prepare( "SELECT id, vorname, nachname, geschlecht FROM {$p}lsv07i_personen WHERE legacy_swimmer_id = %d LIMIT 1", $sid ), ARRAY_A );
        if ( ! $pers ) wp_send_json_error( [ 'message' => 'Der Schwimmer steht nicht in der Personenverwaltung — bitte dort anlegen lassen.' ] );
        if ( in_array( strtoupper( (string) $pers['geschlecht'] ), [ 'M', 'W', 'D' ], true ) ) wp_send_json_error( [ 'message' => 'Das Geschlecht ist schon hinterlegt. Ändern geht in der Personenverwaltung.' ] );
        $wpdb->update( $p . 'lsv07i_personen', [ 'geschlecht' => $g ], [ 'id' => (int) $pers['id'] ] );
        LSV07I_Log::write( 'person.geschlecht', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'person', 'ziel_id' => (int) $pers['id'],
            'ziel_name' => trim( $pers['vorname'] . ' ' . $pers['nachname'] ), 'details' => 'Geschlecht aus der Meldetabelle eingetragen' ] );
        wp_send_json_success( [ 'geschlecht' => $g, 'message' => 'Gespeichert.' ] );
    }

    /**
     * 9.39.0: Fehlende DSV-ID direkt in der Meldetabelle eintragen. Nur
     * eintragen, nicht ändern (das bleibt der Personenverwaltung). Eine
     * DSV-ID gehört genau einer Person — schon vergebene werden abgelehnt,
     * ohne zu verraten, wem sie gehört.
     */
    public static function dsv_id_setzen() {
        LSV07I_Access::check( 'sw_meld_edit' );
        global $wpdb;
        $p = $wpdb->prefix;
        $mid = absint( $_POST['mannschaft_id'] ?? 0 );
        $sid = absint( $_POST['schwimmer_id'] ?? 0 );
        $dsv = preg_replace( '/\s+/', '', (string) wp_unslash( $_POST['dsv_id'] ?? '' ) );
        if ( ! preg_match( '/^[1-9]\d{5}$/', $dsv ) ) wp_send_json_error( [ 'message' => 'Die DSV-ID hat sechs Ziffern (z. B. 123456).' ] );
        if ( ! $mid || ! self::darf_mannschaft( $mid ) ) wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ], 403 );
        $kader = array_map( fn( $s ) => (int) $s['id'], (array) LSV07I_DB::get_schwimmer( $mid ) );
        if ( ! in_array( $sid, $kader, true ) ) wp_send_json_error( [ 'message' => 'Dieser Schwimmer gehört nicht zur Mannschaft.' ], 403 );
        $sw = $wpdb->get_row( $wpdb->prepare( "SELECT id, first_name, last_name, dsv_id FROM {$p}mv_swimmers WHERE id = %d", $sid ), ARRAY_A );
        if ( ! $sw ) wp_send_json_error( [ 'message' => 'Schwimmer nicht gefunden.' ] );
        $hat_pers = (bool) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_personen' ) ) );
        $pers_dsv = $hat_pers ? (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_id FROM {$p}lsv07i_personen WHERE legacy_swimmer_id = %d LIMIT 1", $sid ) ) : '';
        if ( trim( (string) $sw['dsv_id'] ) !== '' || trim( $pers_dsv ) !== '' ) wp_send_json_error( [ 'message' => 'Die DSV-ID ist schon hinterlegt. Ändern geht in der Personenverwaltung.' ] );
        $vergeben = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}mv_swimmers WHERE TRIM(dsv_id) = %s AND id <> %d", $dsv, $sid ) )
                  + ( $hat_pers ? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}lsv07i_personen WHERE TRIM(COALESCE(dsv_id,'')) = %s AND ( legacy_swimmer_id IS NULL OR legacy_swimmer_id <> %d )", $dsv, $sid ) ) : 0 );
        if ( $vergeben ) wp_send_json_error( [ 'message' => 'Diese DSV-ID ist schon bei einer anderen Person eingetragen. Bitte die Nummer prüfen.' ] );
        $wpdb->update( $p . 'mv_swimmers', [ 'dsv_id' => $dsv ], [ 'id' => $sid ] );
        if ( trim( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_id FROM {$p}mv_swimmers WHERE id = %d", $sid ) ) ) !== $dsv ) {
            wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die DSV-ID konnte nicht gespeichert werden.' ) ] );
        }
        /* 9.39.1: immer auch in den Personendaten. Ist der Schwimmer dort noch
           nicht als Person verknüpft, verknüpft (oder anlegt) ihn derselbe
           Abgleich, den die Personenverwaltung nutzt. */
        if ( $hat_pers ) {
            self::person_sicherstellen( $sid );
            $wpdb->query( $wpdb->prepare( "UPDATE {$p}lsv07i_personen SET dsv_id = %s WHERE legacy_swimmer_id = %d AND TRIM(COALESCE(dsv_id,'')) = ''", $dsv, $sid ) );
            if ( trim( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_id FROM {$p}lsv07i_personen WHERE legacy_swimmer_id = %d LIMIT 1", $sid ) ) ) !== $dsv ) {
                wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die DSV-ID ist beim Schwimmer gespeichert, aber nicht in den Personendaten — bitte in der Personenverwaltung prüfen.' ) ] );
            }
        }
        LSV07I_Log::write( 'person.dsv_id', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'schwimmer', 'ziel_id' => $sid,
            'ziel_name' => trim( $sw['first_name'] . ' ' . $sw['last_name'] ), 'details' => 'DSV-ID aus der Meldetabelle eingetragen' ] );
        wp_send_json_success( [ 'dsv_id' => $dsv, 'message' => 'DSV-ID gespeichert (auch in den Personendaten).' ] );
    }

    /** 9.39.1: Schwimmer ohne Personen-Datensatz mit der Personenverwaltung verknüpfen (oder dort anlegen). */
    private static function person_sicherstellen( $sid ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $da = fn() => (bool) $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$p}lsv07i_personen WHERE legacy_swimmer_id = %d LIMIT 1", (int) $sid ) );
        if ( $da() ) return true;
        if ( class_exists( 'LSV07I_Personen_Abgleich' ) ) LSV07I_Personen_Abgleich::fehlende_verknuepfen();
        return $da();
    }

    /**
     * 9.38.0: Trainer auffordern, fehlende Geschlechter einzutragen — als
     * Benachrichtigung nur an die Trainer der jeweiligen Mannschaft (sie
     * sehen nur die Namen ihrer eigenen Schwimmer). Mit mannschaft_id für
     * eine Mannschaft (wer dort melden darf), ohne für alle (Admin,
     * Schwimmwart).
     */
    public static function geschlecht_aufforderung() {
        LSV07I_Access::check( 'sw_meld_edit' );
        global $wpdb;
        $p = $wpdb->prefix;
        $mid = absint( $_POST['mannschaft_id'] ?? 0 );
        if ( $mid ) {
            if ( ! self::darf_mannschaft( $mid ) ) wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ], 403 );
            $mids = [ $mid ];
        } else {
            if ( ! ( LSV07I_Access::is_admin() || LSV07I_Access::is_schwimmwart() ) ) wp_send_json_error( [ 'message' => 'Nur Admin oder Schwimmwart können alle Trainer auffordern.' ], 403 );
            $mids = array_map( 'intval', (array) $wpdb->get_col( "SELECT DISTINCT mannschaft_id FROM {$p}lsv07i_trainer_mannschaft" ) );
        }
        $gesendet = 0; $ohne_trainer = []; $schwimmer = 0;
        foreach ( $mids as $m ) {
            $kader = (array) LSV07I_DB::get_schwimmer( $m );
            $gesch = self::geschlechter( array_map( fn( $s ) => (int) $s['id'], $kader ) );
            $fehlt = array_values( array_filter( $kader, fn( $s ) => ( $gesch[ (int) $s['id'] ] ?? '' ) === '' ) );
            if ( ! $fehlt ) continue;
            $name = (string) $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$p}lsv07_gruppen WHERE id = %d", $m ) );
            $uids = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare(
                "SELECT DISTINCT t.wp_user_id FROM {$p}lsv07i_trainer t JOIN {$p}lsv07i_trainer_mannschaft tm ON tm.trainer_id = t.id
                  WHERE tm.mannschaft_id = %d AND t.aktiv = 1 AND t.wp_user_id > 0", $m ) ) );
            if ( ! $uids ) { $ohne_trainer[] = $name; continue; }
            $namen = array_map( fn( $s ) => trim( $s['last_name'] . ', ' . $s['first_name'] ), $fehlt );
            sort( $namen, SORT_NATURAL | SORT_FLAG_CASE );
            $text = "Für die Wettkampfmeldung fehlt bei diesen Schwimmerinnen und Schwimmern der Mannschaft „{$name}“ das Geschlecht:

• "
                . implode( "
• ", $namen )
                . "

Bitte eintragen: Schwimmen → Wettkämpfe → Meldungen → Meldung öffnen → links beim Namen (oder in der Personenverwaltung). "
                . 'Ohne Geschlecht lässt sich niemand melden — DSV-Meldedatei und Meldeliste verlangen es.';
            if ( LSV07I_Ajax_Benachrichtigung::anlegen( 'Bitte Geschlecht eintragen: ' . $name, $text, $uids, 'Trainer von ' . $name ) ) { $gesendet++; $schwimmer += count( $fehlt ); }
        }
        LSV07I_Log::write( 'meldung.geschlecht.aufforderung', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'mannschaft', 'ziel_id' => $mid,
            'details' => $gesendet . ' Benachrichtigung(en), ' . $schwimmer . ' Schwimmer' ] );
        if ( ! $gesendet && ! $ohne_trainer ) wp_send_json_success( [ 'gesendet' => 0, 'message' => 'Bei allen Schwimmern ist das Geschlecht schon hinterlegt.' ] );
        wp_send_json_success( [ 'gesendet' => $gesendet, 'ohne_trainer' => $ohne_trainer,
            'message' => $gesendet . ' Aufforderung(en) gesendet (' . $schwimmer . ' Schwimmer).' . ( $ohne_trainer ? ' Ohne Trainer mit Konto: ' . implode( ', ', $ohne_trainer ) . '.' : '' ) ] );
    }

    /** Geschlecht je Schwimmer (M, W, D oder leer = unbekannt) aus der Personenverwaltung. */
    private static function geschlechter( array $ids ) {
        global $wpdb;
        $p   = $wpdb->prefix;
        $ids = array_values( array_filter( array_map( 'intval', $ids ) ) );
        if ( ! $ids ) return [];
        if ( ! $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_personen' ) ) ) ) return [];
        $rows = $wpdb->get_results(
            "SELECT legacy_swimmer_id AS id, geschlecht FROM {$p}lsv07i_personen
              WHERE legacy_swimmer_id IN (" . implode( ',', $ids ) . ")", ARRAY_A );
        $out = [];
        foreach ( (array) $rows as $r ) {
            $g = strtoupper( (string) $r['geschlecht'] );
            $out[ (int) $r['id'] ] = in_array( $g, [ 'M', 'W', 'D' ], true ) ? $g : '';
        }
        return $out;
    }

    public static function wkl_get() {
        LSV07I_Access::check( 'sw_meld_read' );
        self::tabellen_sicherstellen();
        $wk = absint( $_POST['wettkampf_id'] ?? 0 );
        global $wpdb;
        if ( ! $wk || ! $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$wpdb->prefix}lsv07i_wettkampf WHERE id = %d", $wk ) ) ) {
            wp_send_json_error( [ 'message' => 'Wettkampf nicht gefunden.' ] );
        }
        wp_send_json_success( [
            'eintraege'  => self::wkl_laden( $wk ),
            'darf_liste' => self::darf( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EDIT ) && self::darf_wettkampf( $wk ),
        ] );
    }

    /**
     * Die Liste eines Wettkampfs ersetzen. Jede Zeile wird geprüft; eine
     * falsche Zeile hält die ganze Liste auf, damit nichts halb gespeichert
     * wird.
     */
    public static function wkl_save() {
        LSV07I_Access::check( 'sw_meld_edit' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $wk = absint( $_POST['wettkampf_id'] ?? 0 );
        $wk_row = $wk ? $wpdb->get_row( $wpdb->prepare( "SELECT id, name FROM {$p}lsv07i_wettkampf WHERE id = %d", $wk ), ARRAY_A ) : null;
        if ( ! $wk_row ) wp_send_json_error( [ 'message' => 'Wettkampf nicht gefunden.' ] );
        if ( ! self::darf_wettkampf( $wk ) ) wp_send_json_error( [ 'message' => 'Für diesen Wettkampf fehlt die Berechtigung.' ] );
        if ( self::wettkampf_hat_freigabe( $wk ) ) wp_send_json_error( [ 'message' => 'Für diesen Wettkampf sind schon Meldungen freigegeben — die gemeinsame Wettkampfliste bleibt deshalb, wie sie ist. Zum Ändern müssen die Mannschaften ihre Freigabe zurückziehen.' ] );

        $liste = json_decode( (string) wp_unslash( $_POST['eintraege'] ?? '' ), true );
        if ( ! is_array( $liste ) ) wp_send_json_error( [ 'message' => 'Die Liste ist nicht lesbar.' ] );
        if ( count( $liste ) > self::WKL_MAX ) wp_send_json_error( [ 'message' => 'Mehr als ' . self::WKL_MAX . ' Wettkämpfe sind nicht vorgesehen.' ] );

        $alt = [];
        foreach ( (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT nr, art, abschnitt, strecke, ist_staffel, geschlecht, jg_von, jg_bis, wertungen, pflicht, dsv, quelle
               FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d", $wk ), ARRAY_A ) as $a ) $alt[ self::nr_norm( $a['nr'] ) ] = $a;

        $out = []; $nrs = []; $z = 0;
        foreach ( $liste as $e ) {
            $z++;
            if ( ! is_array( $e ) ) wp_send_json_error( [ 'message' => "Zeile $z ist nicht lesbar." ] );
            $nr = self::kennung_pruefen( $e['nr'] ?? '' );
            if ( $nr === '' ) wp_send_json_error( [ 'message' => "Zeile $z: Bitte eine Wettkampfnummer angeben.", 'zeile' => $z, 'feld' => 'nr' ] );
            $n = self::nr_norm( $nr );
            if ( isset( $nrs[ $n ] ) ) wp_send_json_error( [ 'message' => "Wettkampf $nr steht doppelt in der Liste.", 'zeile' => $z, 'feld' => 'nr' ] );
            $nrs[ $n ] = true;
            $strecke = self::strecke_pruefen( $e['strecke'] ?? '' );
            if ( $strecke === '' ) wp_send_json_error( [ 'message' => "Wettkampf $nr: Bitte die Strecke angeben.", 'zeile' => $z, 'feld' => 'strecke' ] );
            $g = strtoupper( (string) ( $e['geschlecht'] ?? '' ) );
            if ( ! in_array( $g, [ '', 'M', 'W', 'D', 'X' ], true ) ) wp_send_json_error( [ 'message' => "Wettkampf $nr: Geschlecht nicht verstanden.", 'zeile' => $z, 'feld' => 'geschlecht' ] );
            $jg = [];
            foreach ( [ 'jg_von', 'jg_bis' ] as $f ) {
                $roh = trim( (string) ( $e[ $f ] ?? '' ) );
                if ( $roh === '' || $roh === '0' ) { $jg[ $f ] = 0; continue; }
                if ( ! ctype_digit( $roh ) || (int) $roh < 1900 || (int) $roh > 2100 ) {
                    wp_send_json_error( [ 'message' => "Wettkampf $nr: Jahrgang „" . self::text_kurz( $roh, 10 ) . "\" nicht verstanden (vierstellig, z. B. 2012).", 'zeile' => $z, 'feld' => $f ] );
                }
                $jg[ $f ] = (int) $roh;
            }
            if ( $jg['jg_von'] && $jg['jg_bis'] && $jg['jg_von'] > $jg['jg_bis'] ) {
                wp_send_json_error( [ 'message' => "Wettkampf $nr: Der erste Jahrgang muss der ältere sein (z. B. 2010–2014).", 'zeile' => $z, 'feld' => 'jg_von' ] );
            }
            $row = [
                'wettkampf_id' => $wk, 'nr' => $nr, 'abschnitt' => self::kennung_pruefen( $e['abschnitt'] ?? '' ),
                'strecke' => $strecke, 'ist_staffel' => empty( $e['ist_staffel'] ) ? 0 : 1, 'geschlecht' => $g,
                'jg_von' => $jg['jg_von'], 'jg_bis' => $jg['jg_bis'], 'sortierung' => $z,
                'quelle' => 'hand', 'geaendert_von' => get_current_user_id(), 'geaendert_am' => current_time( 'mysql' ),
            ];
            /* Aus der DSV7: Wertungen und Pflichtzeiten bleiben nur, solange
               der Eintrag selbst unverändert ist. Wer Jahrgänge oder
               Geschlecht von Hand ändert, meint seine Angabe. */
            $a = $alt[ $n ] ?? null;
            if ( $a && $a['quelle'] === 'dsv7' && $a['nr'] === $nr && $a['abschnitt'] === $row['abschnitt'] && $a['strecke'] === $strecke
                 && (int) $a['ist_staffel'] === $row['ist_staffel'] && $a['geschlecht'] === $g
                 && (int) $a['jg_von'] === $jg['jg_von'] && (int) $a['jg_bis'] === $jg['jg_bis'] ) {
                $row['art'] = $a['art']; $row['wertungen'] = $a['wertungen']; $row['pflicht'] = $a['pflicht']; $row['dsv'] = $a['dsv'] ?? null; $row['quelle'] = 'dsv7';
            }
            $out[] = $row;
        }

        $wpdb->query( 'START TRANSACTION' );
        $wpdb->query( $wpdb->prepare( "DELETE FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d", $wk ) );
        foreach ( $out as $row ) {
            if ( ! $wpdb->insert( $p . 'lsv07i_wettkampf_wk', $row ) ) {
                $wpdb->query( 'ROLLBACK' );
                wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die Wettkampfliste konnte nicht gespeichert werden.' ) ] );
            }
        }
        $wpdb->query( 'COMMIT' );

        LSV07I_Log::write( 'meldung.wettkampfliste', [
            'bereich' => 'Schwimmen', 'ziel_typ' => 'wettkampf', 'ziel_id' => $wk, 'ziel_name' => $wk_row['name'],
            'details' => count( $out ) . ' Wettkämpfe',
        ] );
        wp_send_json_success( [ 'eintraege' => self::wkl_laden( $wk ), 'message' => 'Wettkampfliste gespeichert — ' . count( $out ) . ' Wettkämpfe.' ] );
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  Import einer Meldeliste
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Datum aus einer hochgeladenen Datei lesen. Der Export schreibt
     * 14.01.2026, Excel liefert je nach Zellformat auch 2026-01-14 oder
     * 14.1.2026. Alles andere gilt als kein Datum.
     */
    private static function datum_lesen( $wert ) {
        $wert = trim( (string) $wert );
        if ( $wert === '' ) return null;
        if ( preg_match( '/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/', $wert, $t ) ) {
            $wert = sprintf( '%04d-%02d-%02d', (int) $t[3], (int) $t[2], (int) $t[1] );
        }
        return self::datum_pruefen( $wert );
    }

    /**
     * Eine Meldeliste aus einer hochgeladenen Datei vorbereiten.
     *
     * Die Datei wird im Browser gelesen — dort liegt die Excel-Bibliothek
     * ohnehin für den Export. Hierher kommen nur die fertigen Zeilen als
     * JSON. Geschrieben wird dabei nichts: diese Antwort füllt die
     * Meldetabelle, geprüft und gespeichert wird danach wie immer von Hand.
     * So kann ein Import eine bestehende Meldung nicht unbemerkt ersetzen.
     *
     * Die Namen aus der Datei werden mit dem Kader der gewählten Mannschaft
     * verglichen — mit demselben Abgleich wie beim Bestzeiten-Import, der
     * Umlaute, vertauschte Vor- und Nachnamen, Doppelnamen und Tippfehler
     * verzeiht. Wer nicht zugeordnet werden kann, wird benannt statt
     * stillschweigend verschluckt.
     */
    public static function import_vorschau() {
        LSV07I_Access::check( 'sw_meld_edit' );
        self::tabellen_sicherstellen();

        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        if ( ! $mannschaft_id ) wp_send_json_error( [ 'message' => 'Bitte eine Mannschaft wählen.' ] );
        if ( ! self::darf_mannschaft( $mannschaft_id ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ] );
        }

        $liste = json_decode( (string) wp_unslash( $_POST['zeilen'] ?? '' ), true );
        if ( ! is_array( $liste ) ) {
            wp_send_json_error( [ 'message' => 'Die Datei konnte nicht gelesen werden.' ] );
        }
        if ( ! count( $liste ) ) {
            wp_send_json_error( [ 'message' => 'In der Datei steht keine einzige Startzeile.' ] );
        }
        if ( count( $liste ) > 500 ) {
            wp_send_json_error( [ 'message' => 'Mehr als 500 Starts sind nicht vorgesehen.' ] );
        }

        // Kader der Mannschaft — nur dort wird nach den Namen gesucht.
        $kader  = [];
        $attest = [];
        foreach ( (array) LSV07I_DB::get_schwimmer( $mannschaft_id ) as $s ) {
            $kader[] = [
                'id'         => (int) $s['id'],
                'first_name' => $s['first_name'],
                'last_name'  => $s['last_name'],
                'birth_date' => $s['birth_date'] ?? '',
            ];
            $attest[ (int) $s['id'] ] = self::datum_pruefen( $s['attest_expires'] ?? '' );
        }

        $zeilen      = [];
        $max_absch   = 0;
        $max_nummer  = 0;
        $zahl        = [ 'starts' => 0, 'staffeln' => 0, 'offen' => 0, 'hinweise' => 0 ];

        foreach ( $liste as $r ) {
            if ( ! is_array( $r ) ) continue;

            $name      = self::text_kurz( $r['name'] ?? '', 200 );
            $abschnitt = self::kennung_pruefen( $r['abschnitt'] ?? '' );
            $nummer    = self::kennung_pruefen( $r['wettkampf_nr'] ?? '' );
            $strecke   = self::strecke_pruefen( $r['strecke'] ?? '' );
            $zeit_roh  = self::text_kurz( $r['meldezeit'] ?? '', 12 );
            $zeit      = self::zeit_pruefen( $zeit_roh );
            $jahrgang  = self::jahrgang_lesen( $r['jahrgang'] ?? '' );

            // Ganz leere Zeile: überspringen, nicht melden.
            if ( $name === '' && $abschnitt === '' && $nummer === '' && $strecke === '' && $zeit_roh === '' ) {
                continue;
            }

            // Vorschlagsumfang mitzählen, soweit es Zahlen sind.
            if ( ctype_digit( $abschnitt ) ) $max_absch  = max( $max_absch,  (int) $abschnitt );
            if ( ctype_digit( $nummer ) )    $max_nummer = max( $max_nummer, (int) $nummer );

            $hinweise = [];

            // ── Staffel ──────────────────────────────────────────────────
            // Der Export schreibt „Staffel" in die Namensspalte. Eine Zeile
            // ohne Namen, die sonst gefüllt ist, ist auch eine: ein echter
            // Start ohne Namen wäre nicht zuzuordnen.
            $ist_staffel = ! empty( $r['ist_staffel'] )
                        || preg_match( '/^staffel\b/i', $name )
                        || $name === '';
            if ( $ist_staffel ) {
                if ( $name === '' ) $hinweise[] = 'Zeile ohne Namen — als Staffel übernommen';
                $zeilen[] = [
                    'zeile'        => absint( $r['zeile'] ?? 0 ),
                    'status'       => 'staffel',
                    'ist_staffel'  => 1,
                    'schwimmer_id' => 0,
                    'name'         => 'Staffel',
                    'datei_name'   => $name,
                    'jahrgang'     => 0,
                    'abschnitt'    => $abschnitt,
                    'wettkampf_nr' => $nummer,
                    'strecke'      => $strecke,
                    'meldezeit'    => '',
                    'attest_bis'   => '',
                    'hinweis'      => implode( '; ', $hinweise ),
                ];
                $zahl['staffeln']++;
                if ( $hinweise ) $zahl['hinweise']++;
                continue;
            }

            // ── Einzelstart ──────────────────────────────────────────────
            if ( $zeit_roh !== '' && $zeit === '' ) {
                $hinweise[] = 'Meldezeit „' . $zeit_roh . '" nicht verstanden — Feld bleibt leer';
            }

            $treffer = self::kader_treffer( $name, $jahrgang, $kader );

            if ( ! $treffer ) {
                $zeilen[] = [
                    'zeile'        => absint( $r['zeile'] ?? 0 ),
                    'status'       => 'unbekannt',
                    'ist_staffel'  => 0,
                    'schwimmer_id' => 0,
                    'name'         => $name,
                    'datei_name'   => $name,
                    'jahrgang'     => $jahrgang,
                    'abschnitt'    => $abschnitt,
                    'wettkampf_nr' => $nummer,
                    'strecke'      => $strecke,
                    'meldezeit'    => $zeit,
                    'attest_bis'   => '',
                    'hinweis'      => 'In dieser Mannschaft nicht gefunden',
                ];
                $zahl['offen']++;
                continue;
            }

            if ( ( $treffer['confidence'] ?? '' ) === 'ambiguous' ) {
                $namen = [];
                foreach ( (array) ( $treffer['kandidaten'] ?? [] ) as $k ) {
                    $namen[] = trim( ( $k['first_name'] ?? '' ) . ' ' . ( $k['last_name'] ?? '' ) );
                }
                $zeilen[] = [
                    'zeile'        => absint( $r['zeile'] ?? 0 ),
                    'status'       => 'mehrdeutig',
                    'ist_staffel'  => 0,
                    'schwimmer_id' => 0,
                    'name'         => $name,
                    'datei_name'   => $name,
                    'jahrgang'     => $jahrgang,
                    'abschnitt'    => $abschnitt,
                    'wettkampf_nr' => $nummer,
                    'strecke'      => $strecke,
                    'meldezeit'    => $zeit,
                    'attest_bis'   => '',
                    'hinweis'      => 'Mehrere passen: ' . implode( ', ', $namen ),
                ];
                $zahl['offen']++;
                continue;
            }

            $sid = (int) $treffer['id'];
            if ( ! empty( $treffer['hinweis'] ) ) $hinweise[] = $treffer['hinweis'];

            // Attest: aus der Datei, wenn dort ein Datum steht, sonst aus
            // den Stammdaten — wie beim Anlegen einer Zeile von Hand.
            $attest_roh   = trim( (string) ( $r['attest_bis'] ?? '' ) );
            $attest_datei = self::datum_lesen( $attest_roh );
            if ( $attest_roh !== '' && ! $attest_datei ) {
                $hinweise[] = 'Attest-Datum „' . $attest_roh . '" nicht verstanden — Stammdaten gelten';
            }

            $zeilen[] = [
                'zeile'        => absint( $r['zeile'] ?? 0 ),
                'status'       => $hinweise ? 'hinweis' : 'ok',
                'ist_staffel'  => 0,
                'schwimmer_id' => $sid,
                'name'         => trim( $treffer['first_name'] . ' ' . $treffer['last_name'] ),
                'datei_name'   => $name,
                'jahrgang'     => (int) ( $treffer['jahrgang'] ?? 0 ),
                'abschnitt'    => $abschnitt,
                'wettkampf_nr' => $nummer,
                'strecke'      => $strecke,
                'meldezeit'    => $zeit,
                'attest_bis'   => (string) ( $attest_datei ?: ( $attest[ $sid ] ?? '' ) ),
                'hinweis'      => implode( '; ', $hinweise ),
            ];
            $zahl['starts']++;
            if ( $hinweise ) $zahl['hinweise']++;
        }

        if ( ! count( $zeilen ) ) {
            wp_send_json_error( [ 'message' => 'In der Datei steht keine einzige Startzeile.' ] );
        }

        wp_send_json_success( [
            'zeilen'           => $zeilen,
            'zusammenfassung'  => $zahl,
            'abschnitte'       => max( 1, min( 60, $max_absch ) ),
            'wettkampfnummern' => max( 1, min( 999, $max_nummer ) ),
        ] );
    }

    /** Jahrgang aus einer Zelle (vierstellige Jahreszahl, sonst 0). */
    private static function jahrgang_lesen( $wert ) {
        if ( ! preg_match( '/(\d{4})/', (string) $wert, $t ) ) return 0;
        $jahr = (int) $t[1];
        return ( $jahr >= 1900 && $jahr <= 2100 ) ? $jahr : 0;
    }

    /**
     * Einen Namen aus der Datei im Kader suchen. Der Abgleich der
     * Bestzeiten kennt Umlaute, „Nachname, Vorname", Doppelnamen und
     * Tippfehler; fehlt das Modul, bleibt der Vergleich auf den
     * geschriebenen Namen beschränkt.
     */
    private static function kader_treffer( $name, $jahrgang, $kader ) {
        if ( $name === '' || ! $kader ) return null;
        if ( class_exists( 'LSV07I_Ajax_Bestzeiten' ) ) {
            return LSV07I_Ajax_Bestzeiten::match_schwimmer( $name, $jahrgang, $kader );
        }
        $suche = preg_replace( '/\s+/u', ' ', strtolower( trim( $name ) ) );
        foreach ( $kader as $s ) {
            $voll = strtolower( trim( $s['first_name'] . ' ' . $s['last_name'] ) );
            if ( $voll === $suche ) {
                return [
                    'id'         => (int) $s['id'],
                    'first_name' => $s['first_name'],
                    'last_name'  => $s['last_name'],
                    'jahrgang'   => self::jahrgang( $s['birth_date'] ?? '' ),
                    'confidence' => 'exact',
                    'hinweis'    => '',
                ];
            }
        }
        return null;
    }
}
