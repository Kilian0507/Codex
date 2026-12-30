<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * LSV07I_Meldung_Export — Meldung einer Mannschaft zu einem Wettkampf
 * ausgeben (9.37.0):
 *
 *  - DSV7 und DSV8z: Vereinsmeldeliste nach DSV-Standard Format 7
 *    (Stand 31.08.2022, gültig bis 31.12.2026) bzw. Format 8 (gültig ab
 *    01.08.2026), DSV8 gepackt als .DSV8z (ZIP mit genau einer .DSV8).
 *    UTF-8 ohne BOM, CRLF, jedes Feld mit „;“ abgeschlossen. Dateiname
 *    JJJJ-MM-TT-Ort-Verein-Me.DSVn (Datum des letzten Abschnitts, Ort auf 8,
 *    Verein auf 16 Zeichen, Umlaute ersetzt).
 *  - Lenex 3.0 (.lxf = ZIP mit einer .lef), wie es Meldeprogramme lesen.
 *  - DSV-Form 101 (Meldebogen) und 102 (Meldeliste): die Original-Vorlagen
 *    des DSV (Stand 06.08.2025), nur die Formularfelder werden gefüllt.
 *
 * PDF, Excel und CSV entstehen im Browser aus derselben Meldetabelle.
 *
 * Grundsätze:
 *  - Nichts wird geraten. DSV7/DSV8/Lenex gibt es nur, wenn die
 *    DSV-Ausschreibung eingelesen ist und jede Angabe eindeutig vorliegt;
 *    sonst nennt das Popup, was fehlt.
 *  - Ausgegeben wird der gespeicherte Stand. Keine Datei wird auf dem
 *    Server abgelegt; Zwischendateien (ZIP) werden sofort gelöscht.
 *  - Kein Attest-Datum in den Dateien (Gesundheitsdaten bleiben intern).
 *  - „Mail an …“ verschickt keine Daten, nur einen Hinweis mit Link in den
 *    internen Bereich.
 */
class LSV07I_Meldung_Export {

    const OPTION   = 'lsv07i_meld_export';
    const VORLAGEN = 'assets/vorlagen/';
    /** Format 7 gilt laut DSV bis einschließlich dieses Tages */
    const F7_BIS   = '2026-12-31';

    const TECHNIK  = [ 'F' => 'Freistil', 'R' => 'Rücken', 'B' => 'Brust', 'S' => 'Schmetterling', 'L' => 'Lagen', 'X' => 'Sonderform' ];
    const BAHN     = [ '16', '20', '25', '33', '50', 'FW', 'X' ];
    const ZEITMESS = [ 'HANDZEIT', 'AUTOMATISCH', 'HALBAUTOMATISCH' ];

    public static function init() {
        $map = [
            'lsv07i_meld_export_info'     => 'info',
            'lsv07i_meld_export'          => 'herunterladen',
            'lsv07i_meld_export_mail'     => 'mail',              // 9.39.0: Freigeben + Mail
            'lsv07i_meld_freigabe_zurueck'=> 'freigabe_zurueck',
            'lsv07i_meld_empfang_liste'   => 'empfang_liste',
            'lsv07i_meld_export_cfg_get'  => 'cfg_get',
            'lsv07i_meld_export_cfg_save' => 'cfg_save',
        ];
        foreach ( $map as $action => $m ) add_action( 'wp_ajax_' . $action, [ __CLASS__, $m ] );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Einstellungen (Admin)
    // ═══════════════════════════════════════════════════════════════════

    /** 9.42.0: alle Formate des Export-Fensters (Reihenfolge = Knöpfe). */
    const FORMATE = [ 'pdf' => 'PDF', 'xlsx' => 'Excel', 'csv' => 'CSV', 'dsv7' => 'DSV7', 'dsv8z' => 'DSV8z',
                      'form101' => 'DSV Form 101', 'form102' => 'DSV Form 102', 'lenex' => 'Lenex', 'easyclub' => 'Excel EasyClub' ];

    /**
     * 9.42.0: Sieht der angemeldete Nutzer diesen Knopf? Der Admin sieht
     * immer alles; der Meldungs-Empfänger nur, was der Admin für ihn
     * eingestellt hat. (Trainer: das Fenster zeigt ihnen ohnehin nur PDF.)
     */
    public static function sichtbar( $format ) {
        if ( LSV07I_Access::is_admin() || ! self::ist_empfaenger() ) return true;
        return in_array( $format, self::cfg()['empf_formate'], true );
    }

    public static function cfg() {
        $d = [
            'verein' => '', 'kennzahl' => '', 'lsv' => '', 'lsv_kennziffer' => '', 'nation' => 'GER',
            'ap_name' => '', 'ap_email' => '', 'ap_telefon' => '', 'ap_mobil' => '', 'ap_strasse' => '', 'ap_plz' => '', 'ap_ort' => '',
            'mail_name' => '', 'mail_email' => '', 'empfaenger_user' => 0,
            'empf_formate' => array_keys( self::FORMATE ),
        ];
        $o = get_option( self::OPTION, [] );
        $c = array_merge( $d, is_array( $o ) ? array_intersect_key( $o, $d ) : [] );
        /* 9.39.0: Der Empfänger ist ein Konto im internen Bereich. Name und
           Adresse kommen immer aus dem Konto (nicht mehr frei eingetippt). */
        $c['empfaenger_user'] = (int) $c['empfaenger_user'];
        // 9.42.0: welche Knöpfe der Meldungs-Empfänger sieht (Admin → Meldungs-Export)
        $c['empf_formate'] = array_values( array_intersect( array_keys( self::FORMATE ), array_map( 'strval', (array) $c['empf_formate'] ) ) );
        $u = $c['empfaenger_user'] ? get_userdata( $c['empfaenger_user'] ) : null;
        if ( $u && is_email( $u->user_email ) ) {
            $c['mail_name'] = $u->display_name ?: $u->user_login; $c['mail_email'] = $u->user_email;
        } else {
            $c['empfaenger_user'] = 0; $c['mail_name'] = ''; $c['mail_email'] = '';
        }
        return $c;
    }

    /** 9.39.0: Ist der angemeldete Nutzer der Meldungs-Empfänger? */
    public static function ist_empfaenger() {
        $uid = get_current_user_id();
        return $uid > 0 && $uid === self::cfg()['empfaenger_user'];
    }
    /** Nur Empfänger und Admin: Dateien für alle Mannschaften, DSV Form 101, Empfangsansicht. */
    public static function darf_alle() {
        return LSV07I_Access::is_admin() || self::ist_empfaenger();
    }

    public static function cfg_get() {
        LSV07I_Access::check( 'admin' );
        $nutzer = [];
        foreach ( get_users( [ 'orderby' => 'display_name', 'number' => 500, 'fields' => [ 'ID', 'display_name', 'user_login', 'user_email' ] ] ) as $u ) {
            if ( ! is_email( $u->user_email ) ) continue;
            $nutzer[] = [ 'id' => (int) $u->ID, 'name' => $u->display_name ?: $u->user_login, 'email' => $u->user_email ];
        }
        wp_send_json_success( [ 'cfg' => self::cfg(), 'nutzer' => $nutzer, 'formate' => self::FORMATE ] );
    }

    public static function cfg_save() {
        LSV07I_Access::check( 'admin' );
        $in = fn( $k, $max = 100 ) => self::zk( wp_unslash( $_POST[ $k ] ?? '' ), $max );
        $c = [
            'verein' => $in( 'verein', 100 ), 'kennzahl' => $in( 'kennzahl', 10 ), 'lsv' => $in( 'lsv', 10 ),
            'lsv_kennziffer' => $in( 'lsv_kennziffer', 20 ), 'nation' => strtoupper( $in( 'nation', 3 ) ) ?: 'GER',
            'ap_name' => $in( 'ap_name' ), 'ap_email' => sanitize_email( wp_unslash( $_POST['ap_email'] ?? '' ) ),
            'ap_telefon' => $in( 'ap_telefon', 40 ), 'ap_mobil' => $in( 'ap_mobil', 40 ), 'ap_strasse' => $in( 'ap_strasse' ),
            'ap_plz' => $in( 'ap_plz', 10 ), 'ap_ort' => $in( 'ap_ort' ),
            'empfaenger_user' => absint( $_POST['empfaenger_user'] ?? 0 ),
            // Fehlt das Feld (älterer Browser-Stand), bleibt die bisherige Auswahl.
            'empf_formate' => isset( $_POST['empf_formate'] )
                ? array_values( array_intersect( array_keys( self::FORMATE ),
                    array_map( 'sanitize_key', explode( ',', (string) wp_unslash( $_POST['empf_formate'] ) ) ) ) )
                : self::cfg()['empf_formate'],
        ];
        $f = function ( $t, $feld ) { wp_send_json_error( [ 'message' => $t, 'feld' => $feld ] ); };
        if ( $c['kennzahl'] !== '' && ! preg_match( '/^\d{1,4}$/', $c['kennzahl'] ) ) $f( 'Die Vereins-ID (Vereinskennzahl des DSV) hat höchstens vier Ziffern.', 'kennzahl' );
        if ( $c['lsv'] !== '' && ( ! preg_match( '/^\d{1,2}$/', $c['lsv'] ) || ( (int) $c['lsv'] > 18 && (int) $c['lsv'] !== 99 ) ) ) $f( 'Die Kennzahl des Landesschwimmverbands ist 1 bis 18 (0 = Ausland, 99 = Auswahl).', 'lsv' );
        if ( ! preg_match( '/^[A-Z]{3}$/', $c['nation'] ) ) $f( 'Nationenkürzel: drei Buchstaben, z. B. GER.', 'nation' );
        if ( ! empty( $_POST['ap_email'] ) && ! is_email( $c['ap_email'] ) ) $f( 'Die E-Mail der Ansprechperson ist ungültig.', 'ap_email' );
        if ( $c['empfaenger_user'] ) {
            $u = get_userdata( $c['empfaenger_user'] );
            if ( ! $u ) $f( 'Dieses Konto gibt es nicht.', 'empfaenger_user' );
            if ( ! is_email( $u->user_email ) ) $f( 'Das gewählte Konto hat keine gültige E-Mail-Adresse.', 'empfaenger_user' );
        }
        update_option( self::OPTION, $c, false );
        LSV07I_Log::write( 'meldung.export.einstellungen', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'einstellung', 'ziel_name' => 'Meldungs-Export' ] );
        wp_send_json_success( [ 'message' => 'Gespeichert.', 'cfg' => self::cfg() ] );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Ausschreibung merken (beim Einlesen der DSV-Wettkampfdefinitionsliste)
    // ═══════════════════════════════════════════════════════════════════

    private static function meta_spalte() {
        static $da = false;
        if ( $da ) return;
        $da = true;
        global $wpdb;
        $t = $wpdb->prefix . 'lsv07i_wettkampf';
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'dsv_meta'" ) ) $wpdb->query( "ALTER TABLE $t ADD COLUMN dsv_meta TEXT NULL" );
    }

    /**
     * 9.38.1: Die DSV-Ausschreibung selbst bleibt beim Wettkampf liegen
     * (eigene Tabelle, damit Listen mit SELECT * nicht 1 MB mitschleppen).
     * Gespeichert wird der entpackte Text der DSV7/DSV8-Datei.
     */
    private static function datei_tabelle() {
        static $da = false;
        if ( $da ) return;
        $da = true;
        global $wpdb;
        $t = $wpdb->prefix . 'lsv07i_wettkampf_dsv';
        $wpdb->query( "CREATE TABLE IF NOT EXISTS $t (
            wettkampf_id    INT UNSIGNED NOT NULL,
            dateiname       VARCHAR(200) NOT NULL DEFAULT '',
            format          TINYINT UNSIGNED NOT NULL DEFAULT 0,
            inhalt          MEDIUMTEXT NOT NULL,
            gespeichert_am  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            gespeichert_von BIGINT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (wettkampf_id)
        ) " . $wpdb->get_charset_collate() );
    }

    /** Angaben zur gespeicherten Ausschreibung (ohne Inhalt) oder null. */
    public static function gespeichert( $wettkampf_id ) {
        self::datei_tabelle();
        global $wpdb;
        $r = $wpdb->get_row( $wpdb->prepare( "SELECT dateiname, format, gespeichert_am, LENGTH(inhalt) AS groesse FROM {$wpdb->prefix}lsv07i_wettkampf_dsv WHERE wettkampf_id = %d", (int) $wettkampf_id ), ARRAY_A );
        return $r ? [ 'dateiname' => $r['dateiname'], 'format' => (int) $r['format'], 'gespeichert_am' => $r['gespeichert_am'], 'groesse' => (int) $r['groesse'] ] : null;
    }

    /** Text der gespeicherten Ausschreibung oder null. */
    public static function gespeicherter_text( $wettkampf_id ) {
        self::datei_tabelle();
        global $wpdb;
        $t = $wpdb->get_var( $wpdb->prepare( "SELECT inhalt FROM {$wpdb->prefix}lsv07i_wettkampf_dsv WHERE wettkampf_id = %d", (int) $wettkampf_id ) );
        return $t === null ? null : (string) $t;
    }

    public static function datei_loeschen( $wettkampf_id ) {
        self::datei_tabelle();
        global $wpdb;
        $wpdb->delete( $wpdb->prefix . 'lsv07i_wettkampf_dsv', [ 'wettkampf_id' => (int) $wettkampf_id ], [ '%d' ] );
    }

    /**
     * Listen von vor 9.37.0 (oder von Hand gepflegte) kennen die genaue
     * DSV-Art eines Wettkampfs nicht. Stimmen Nummer, Abschnitt und Strecke
     * mit der Ausschreibung überein, wird sie nachgetragen. Geändertes
     * bleibt unangetastet — es wird nichts geraten.
     */
    public static function dsv_nachtragen( $wettkampf_id, array $wettkaempfe ) {
        global $wpdb;
        $p = $wpdb->prefix;
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_wettkampf_wk LIKE 'dsv'" ) ) return 0;
        $aus = [];
        foreach ( $wettkaempfe as $w ) if ( ! empty( $w['dsv'] ) ) $aus[ LSV07I_Ajax_Meldung::nr_schluessel( $w['nr'] ) ] = $w;
        $n = 0;
        foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, nr, abschnitt, strecke FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d AND ( dsv IS NULL OR dsv = '' )", (int) $wettkampf_id ), ARRAY_A ) as $row ) {
            $w = $aus[ LSV07I_Ajax_Meldung::nr_schluessel( $row['nr'] ) ] ?? null;
            if ( ! $w || (string) $w['abschnitt'] !== (string) $row['abschnitt'] || (string) $w['strecke'] !== (string) $row['strecke'] ) continue;
            $n += (int) $wpdb->update( $p . 'lsv07i_wettkampf_wk', [ 'dsv' => wp_json_encode( $w['dsv'] ), 'quelle' => 'dsv7' ], [ 'id' => (int) $row['id'] ] );
        }
        return $n;
    }

    /**
     * Fehlen Eckdaten oder DSV-Arten, aber die Ausschreibung liegt
     * gespeichert vor: aus ihr ergänzen (z. B. nach einem Update).
     */
    private static function aus_gespeicherter_ergaenzen( $wettkampf_id, $meta_fehlt ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $fehlt_dsv = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d AND ( dsv IS NULL OR dsv = '' )", (int) $wettkampf_id ) );
        if ( ! $meta_fehlt && ! $fehlt_dsv ) return false;
        $text = self::gespeicherter_text( $wettkampf_id );
        if ( $text === null ) return false;
        $r = LSV07I_Dsv7::lesen( $text );
        if ( ! $r['ok'] ) return false;
        if ( $meta_fehlt ) self::ausschreibung_merken( $wettkampf_id, $r['daten'] );
        elseif ( $fehlt_dsv ) self::dsv_nachtragen( $wettkampf_id, $r['daten']['wettkaempfe'] ?? [] );
        return true;
    }

    /**
     * @param string|null $text  Inhalt der DSV-Datei (entpackt) — wird gespeichert
     */
    public static function ausschreibung_merken( $wettkampf_id, array $daten, $text = null, $dateiname = '' ) {
        global $wpdb;
        $fehler = [];
        self::meta_spalte();
        if ( $text !== null && $text !== '' ) {
            self::datei_tabelle();
            $wpdb->replace( $wpdb->prefix . 'lsv07i_wettkampf_dsv', [
                'wettkampf_id' => (int) $wettkampf_id, 'dateiname' => self::zk( sanitize_file_name( (string) $dateiname ) ?: 'Ausschreibung.dsv', 200 ),
                'format' => (int) ( $daten['format'] ?? 0 ), 'inhalt' => $text,
                'gespeichert_am' => current_time( 'mysql' ), 'gespeichert_von' => get_current_user_id(),
            ] );
            // 9.38.2: nachlesen statt dem Rückgabewert trauen
            if ( self::gespeicherter_text( $wettkampf_id ) !== $text ) $fehler[] = 'DSV-Datei nicht gespeichert' . ( $wpdb->last_error ? ' (' . $wpdb->last_error . ')' : '' );
        }
        self::dsv_nachtragen( $wettkampf_id, $daten['wettkaempfe'] ?? [] );
        $v = $daten['veranstaltung'] ?? [];
        $meta = [
            'format' => (int) ( $daten['format'] ?? 0 ),
            'name' => (string) ( $v['name'] ?? '' ), 'ort' => (string) ( $v['ort'] ?? '' ),
            'bahn' => strtoupper( (string) ( $v['bahn'] ?? '' ) ), 'zeitmessung' => strtoupper( (string) ( $v['zeitmessung'] ?? '' ) ),
            'abschnitte' => array_values( array_map( fn( $a ) => [ 'nr' => (int) $a['nr'], 'datum' => (string) $a['datum'],
                'anfang' => (string) ( $a['anfang'] ?? $a['beginn'] ?? '' ), 'relativ' => ! empty( $a['relativ'] ) ], $daten['abschnitte'] ?? [] ) ),
            'eingelesen' => current_time( 'mysql' ),
        ];
        $json = wp_json_encode( $meta );
        if ( $json === false ) { $fehler[] = 'Eckdaten nicht lesbar (Zeichensatz)'; return $fehler; }
        $wpdb->update( $wpdb->prefix . 'lsv07i_wettkampf', [ 'dsv_meta' => $json ], [ 'id' => (int) $wettkampf_id ] );
        if ( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_meta FROM {$wpdb->prefix}lsv07i_wettkampf WHERE id = %d", (int) $wettkampf_id ) ) !== $json ) {
            $fehler[] = 'Eckdaten nicht gespeichert' . ( $wpdb->last_error ? ' (' . $wpdb->last_error . ')' : '' );
        }
        return $fehler;   // leer = alles gespeichert
    }

    /**
     * 9.38.2: Was liegt zu diesem Wettkampf vor? Für die Anzeige im
     * Export-Fenster, wenn die Ausschreibung fehlt.
     */
    public static function diagnose( $wettkampf_id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        self::meta_spalte();
        $w = $wpdb->get_row( $wpdb->prepare( "SELECT id, name, datum_von, dsv_meta FROM {$p}lsv07i_wettkampf WHERE id = %d", (int) $wettkampf_id ), ARRAY_A );
        $hat_dsv = (bool) $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_wettkampf_wk LIKE 'dsv'" );
        return [
            'wettkampf_id' => (int) $wettkampf_id, 'wettkampf' => $w ? $w['name'] : '', 'datum' => $w ? $w['datum_von'] : '',
            'spalte' => (bool) $wpdb->get_results( "SHOW COLUMNS FROM {$p}lsv07i_wettkampf LIKE 'dsv_meta'" ),
            'eckdaten' => $w && is_array( json_decode( (string) $w['dsv_meta'], true ) ),
            'datei' => self::gespeichert( $wettkampf_id ),
            'liste' => (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d", (int) $wettkampf_id ) ),
            'liste_dsv' => $hat_dsv ? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d AND dsv IS NOT NULL AND dsv <> ''", (int) $wettkampf_id ) ) : 0,
            'server' => defined( 'LSV07I_VERSION' ) ? LSV07I_VERSION : '',
        ];
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Daten einer Meldung sammeln
    // ═══════════════════════════════════════════════════════════════════

    /**
     * @param bool $alle  9.38.0: alle gemeldeten Mannschaften dieses Wettkampfs
     *                    (nur, wenn der Nutzer jede davon sehen darf)
     * @return array|null
     */
    public static function modell( $meldung_id, $alle = false, array $ohne = [] ) {
        $kopf = self::kopf_fuer_export( $meldung_id );
        if ( ! $kopf ) return null;
        if ( $alle && ! self::darf_alle() ) return null;
        $fehlen = [];
        self::meta_spalte();
        global $wpdb;
        $p = $wpdb->prefix;
        $meta = json_decode( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_meta FROM {$p}lsv07i_wettkampf WHERE id = %d", (int) $kopf['wettkampf_id'] ) ), true );
        if ( self::aus_gespeicherter_ergaenzen( (int) $kopf['wettkampf_id'], ! is_array( $meta ) ) ) {
            $meta = json_decode( (string) $wpdb->get_var( $wpdb->prepare( "SELECT dsv_meta FROM {$p}lsv07i_wettkampf WHERE id = %d", (int) $kopf['wettkampf_id'] ) ), true );
        }
        $meld_ids = [ (int) $kopf['id'] ]; $mannschaften = [ (string) $kopf['mannschaft_name'] ];
        $mname = [ (int) $kopf['id'] => (string) $kopf['mannschaft_name'] ];
        $frei_liste = []; $ausgeschlossen = [];
        if ( $alle ) {
            // 9.39.0: nur freigegebene Meldungen (Empfänger/Admin); die übrigen werden als „fehlen“ genannt
            $meld_ids = []; $mannschaften = [];
            foreach ( (array) $wpdb->get_results( $wpdb->prepare(
                "SELECT m.id, g.name, m.freigegeben_am FROM {$p}lsv07i_meldung m LEFT JOIN {$p}lsv07_gruppen g ON g.id = m.mannschaft_id
                  WHERE m.wettkampf_id = %d ORDER BY g.sort_order ASC, g.name ASC, m.id ASC", (int) $kopf['wettkampf_id'] ), ARRAY_A ) as $mr ) {
                if ( empty( $mr['freigegeben_am'] ) ) { $fehlen[] = (string) $mr['name']; continue; }
                $frei_liste[] = [ 'id' => (int) $mr['id'], 'name' => (string) $mr['name'], 'ohne' => in_array( (int) $mr['id'], $ohne, true ) ];
                // 9.45.0: vom Empfänger abgewählt (z. B. schon erledigt) — nicht im Export
                if ( in_array( (int) $mr['id'], $ohne, true ) ) { $ausgeschlossen[] = (string) $mr['name']; continue; }
                $meld_ids[] = (int) $mr['id']; $mannschaften[] = (string) $mr['name']; $mname[ (int) $mr['id'] ] = (string) $mr['name'];
            }
        }
        $in_m = $meld_ids ? implode( ',', $meld_ids ) : '0';
        $starts = $wpdb->get_results(
            "SELECT id, meldung_id, schwimmer_id, ist_staffel, schwimmer_name, jahrgang, abschnitt, wettkampf_nr, strecke, meldezeit, aufstellung
               FROM {$p}lsv07i_meldung_start WHERE meldung_id IN ($in_m) ORDER BY FIELD(meldung_id, $in_m), sortierung ASC, id ASC", ARRAY_A ) ?: [];
        $wkl = [];
        foreach ( (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT nr, art, abschnitt, strecke, ist_staffel, geschlecht, jg_von, jg_bis, wertungen, dsv, quelle
               FROM {$p}lsv07i_wettkampf_wk WHERE wettkampf_id = %d", (int) $kopf['wettkampf_id'] ), ARRAY_A ) as $w ) {
            $w['dsv'] = $w['quelle'] === 'dsv7' ? json_decode( (string) $w['dsv'], true ) : null;
            $w['wertungen'] = json_decode( (string) $w['wertungen'], true );
            $wkl[ LSV07I_Ajax_Meldung::nr_schluessel( $w['nr'] ) ] = $w;
        }
        // 9.40.3: Aufstellung der Staffeln (Schwimmer-IDs je Position, 0 = offen)
        foreach ( $starts as &$s0 ) {
            $a0 = (int) $s0['ist_staffel'] === 1 ? json_decode( (string) ( $s0['aufstellung'] ?? '' ), true ) : null;
            $s0['aufstellung'] = is_array( $a0 ) ? array_map( 'intval', array_values( $a0 ) ) : [];
        }
        unset( $s0 );
        $ids = array_values( array_unique( array_filter( array_merge(
            array_map( fn( $s ) => (int) $s['schwimmer_id'], $starts ),
            ...array_map( fn( $s ) => $s['aufstellung'], $starts ) ) ) ) );
        /* Stammdaten: Kader (mv_swimmers: Name, Geburtsdatum, DSV-ID), dazu
           die Personenverwaltung (Geschlecht; DSV-ID/Geburtsdatum, wo der
           Kader keine hat). */
        $pers = []; $dsv_abw = [];
        if ( $ids ) {
            $in = implode( ',', $ids );
            foreach ( (array) $wpdb->get_results( "SELECT id, first_name AS vorname, last_name AS nachname, birth_date AS geburtsdatum, dsv_id
                  FROM {$p}mv_swimmers WHERE id IN ($in)", ARRAY_A ) as $r ) $pers[ (int) $r['id'] ] = $r + [ 'geschlecht' => '' ];
            if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_personen' ) ) ) ) {
                /* 9.42.2: DSV-ID und Geburtsdatum aus den Personendaten haben
                   Vorrang vor dem Kader. Admin → Personen und der Personen-
                   Import ändern nur die Personendaten; der Kader behielt die
                   alte Angabe, und die landete in DSV7, Lenex und EasyClub.
                   Bei doppelten Personen zählt die erste gültige Angabe
                   (aktive zuerst). */
                $dsv_ok = function ( $v ) { $v = preg_replace( '/\D/', '', (string) $v ); return preg_match( '/^[1-9]\d{5}$/', $v ) ? $v : ''; };
                $geb_ok = fn( $v ) => preg_match( '/^\d{4}-\d\d-\d\d$/', (string) $v ) && $v !== '0000-00-00' ? (string) $v : '';
                $von_pd = [];
                foreach ( (array) $wpdb->get_results( "SELECT legacy_swimmer_id AS id, vorname, nachname, geburtsdatum, geschlecht, dsv_id
                      FROM {$p}lsv07i_personen WHERE legacy_swimmer_id IN ($in) ORDER BY aktiv DESC, id ASC", ARRAY_A ) as $r ) {
                    $id = (int) $r['id']; $k = $pers[ $id ] ?? [ 'vorname' => '', 'nachname' => '', 'geburtsdatum' => '', 'dsv_id' => '', 'geschlecht' => '' ];
                    foreach ( [ 'vorname', 'nachname' ] as $f ) if ( trim( (string) $k[ $f ] ) === '' ) $k[ $f ] = $r[ $f ];
                    foreach ( [ 'dsv_id' => $dsv_ok, 'geburtsdatum' => $geb_ok ] as $f => $ok ) {
                        $neu = $ok( $r[ $f ] );
                        if ( $neu === '' || isset( $von_pd[ $id ][ $f ] ) ) continue;
                        $alt = $ok( $k[ $f ] );
                        if ( $f === 'dsv_id' && $alt !== '' && $alt !== $neu ) $dsv_abw[] = trim( $r['vorname'] . ' ' . $r['nachname'] ) . ' (Kader ' . $alt . ', Personendaten ' . $neu . ')';
                        $k[ $f ] = $neu; $von_pd[ $id ][ $f ] = true;
                    }
                    if ( ( ! isset( $von_pd[ $id ]['g'] ) ) && in_array( strtoupper( (string) $r['geschlecht'] ), [ 'M', 'W', 'D' ], true ) ) { $k['geschlecht'] = $r['geschlecht']; $von_pd[ $id ]['g'] = true; }
                    $pers[ $id ] = $k;
                }
            }
        }
        /* Meldezeit: die der Meldung; fehlt sie, die Bestzeit aus dem
           internen Bereich (gleiche Bahnlänge, sonst die schnellste). */
        $bz = LSV07I_Ajax_Meldung::bestzeiten( $ids );
        $bahn = is_array( $meta ) ? (string) ( $meta['bahn'] ?? '' ) : '';
        $aus_bz = 0; $doppelt = []; $schon = []; $je_wk = []; $reihen = [];
        // 9.43.0: Staffel-Nummer je Wettkampf über alle Mannschaften (nur eine „1. Mannschaft“)
        $st_num = LSV07I_Ajax_Meldung::staffel_nummern( (int) $kopf['wettkampf_id'] );   // 9.42.0: Reihenfolge wie in der Meldetabelle
        $schwimmer = []; $staffeln = [];
        foreach ( $starts as $s ) {
            $wk = $wkl[ LSV07I_Ajax_Meldung::nr_schluessel( $s['wettkampf_nr'] ) ] ?? null;
            $start = [ 'nr' => (string) $s['wettkampf_nr'], 'abschnitt' => (string) $s['abschnitt'], 'strecke' => (string) $s['strecke'],
                       'zeit' => self::zeit_hs( $s['meldezeit'] ), 'zeit_roh' => (string) $s['meldezeit'], 'wk' => $wk, 'aus_bz' => false ];
            if ( (int) $s['ist_staffel'] === 1 ) {
                $nr = LSV07I_Ajax_Meldung::nr_schluessel( $s['wettkampf_nr'] );
                $je_wk[ $nr ] = ( $je_wk[ $nr ] ?? 0 ) + 1;
                $start['mannschaft_nr'] = $st_num[ (int) $s['id'] ] ?? $je_wk[ $nr ];     // „1. Mannschaft“, „2. Mannschaft“ … je Wettkampf über alle Mannschaften
                $start['aufstellung'] = $s['aufstellung'];
                $staffeln[] = $start;
                $reihen[] = [ 'mannschaft' => $mname[ (int) $s['meldung_id'] ] ?? '', 'staffel' => true, 'sid' => 0, 'start' => $start ];
                continue;
            }
            $sid = (int) $s['schwimmer_id'];
            if ( ! $start['zeit'] && ! empty( $bz[ $sid ][ $start['strecke'] ] ) ) {
                $je = $bz[ $sid ][ $start['strecke'] ];
                $t = $je[ $bahn ] ?? null;
                if ( $t === null ) { uasort( $je, fn( $a, $b ) => self::zeit_hs( $a ) <=> self::zeit_hs( $b ) ); $t = reset( $je ); }
                if ( self::zeit_hs( $t ) ) { $start['zeit'] = self::zeit_hs( $t ); $start['aus_bz'] = true; $aus_bz++; }
            }
            $schluessel = $sid . '|' . LSV07I_Ajax_Meldung::nr_schluessel( $s['wettkampf_nr'] );
            if ( isset( $schon[ $schluessel ] ) ) $doppelt[] = [ $sid, $s['wettkampf_nr'] ];
            $schon[ $schluessel ] = true;
            if ( ! isset( $schwimmer[ $sid ] ) ) {
                $r = $pers[ $sid ] ?? null;
                $g = strtoupper( (string) ( $r['geschlecht'] ?? '' ) );
                $dsv = preg_replace( '/\D/', '', (string) ( $r['dsv_id'] ?? '' ) );
                $geb = (string) ( $r['geburtsdatum'] ?? '' );
                $schwimmer[ $sid ] = [
                    'id' => $sid,
                    'vorname' => self::zk( $r['vorname'] ?? '' ), 'nachname' => self::zk( $r['nachname'] ?? '' ),
                    'name_roh' => self::zk( $s['schwimmer_name'] ),
                    'jahrgang' => (int) ( $s['jahrgang'] ?: ( $geb ? substr( $geb, 0, 4 ) : 0 ) ),
                    'geburtsdatum' => preg_match( '/^\d{4}-\d\d-\d\d$/', $geb ) && $geb !== '0000-00-00' ? $geb : '',
                    'geschlecht' => in_array( $g, [ 'M', 'W', 'D' ], true ) ? $g : '',
                    'dsv_id' => preg_match( '/^[1-9]\d{5}$/', $dsv ) ? $dsv : '',
                    'starts' => [],
                ];
            }
            $schwimmer[ $sid ]['starts'][] = $start;
            $reihen[] = [ 'mannschaft' => $mname[ (int) $s['meldung_id'] ] ?? '', 'staffel' => false, 'sid' => $sid, 'start' => $start ];
        }
        /* 9.40.3: Wer nur in einer Staffel schwimmt, gehört trotzdem in die
           Personenliste (DSV: PNMELDUNG ohne STARTPN, Lenex: ATHLETE ohne ENTRY). */
        foreach ( $staffeln as $st ) foreach ( $st['aufstellung'] as $asid ) {
            if ( ! $asid || isset( $schwimmer[ $asid ] ) ) continue;
            $r = $pers[ $asid ] ?? null;
            if ( ! $r ) continue;
            $g = strtoupper( (string) ( $r['geschlecht'] ?? '' ) );
            $dsv = preg_replace( '/\D/', '', (string) ( $r['dsv_id'] ?? '' ) );
            $geb = (string) ( $r['geburtsdatum'] ?? '' );
            $schwimmer[ $asid ] = [
                'id' => $asid, 'vorname' => self::zk( $r['vorname'] ?? '' ), 'nachname' => self::zk( $r['nachname'] ?? '' ),
                'name_roh' => self::zk( trim( ( $r['vorname'] ?? '' ) . ' ' . ( $r['nachname'] ?? '' ) ) ),
                'jahrgang' => (int) ( $geb ? substr( $geb, 0, 4 ) : 0 ),
                'geburtsdatum' => preg_match( '/^\d{4}-\d\d-\d\d$/', $geb ) && $geb !== '0000-00-00' ? $geb : '',
                'geschlecht' => in_array( $g, [ 'M', 'W', 'D' ], true ) ? $g : '',
                'dsv_id' => preg_match( '/^[1-9]\d{5}$/', $dsv ) ? $dsv : '',
                'starts' => [],
            ];
        }
        if ( $alle ) $kopf['mannschaft_name'] = count( $mannschaften ) === 1 ? $mannschaften[0] : 'alle freigegebenen Mannschaften (' . count( $mannschaften ) . ')';
        $jahr = is_array( $meta ) && ! empty( $meta['abschnitte'] ) ? (int) substr( min( array_column( $meta['abschnitte'], 'datum' ) ), 0, 4 ) : (int) substr( (string) $kopf['datum_von'], 0, 4 );
        $namen = [];
        foreach ( $schwimmer as $sw ) $namen[ $sw['id'] ] = $sw;
        return [ 'kopf' => $kopf, 'meta' => is_array( $meta ) ? $meta : null, 'schwimmer' => array_values( $schwimmer ), 'staffeln' => $staffeln,
                 'anzahl' => count( $starts ), 'cfg' => self::cfg(), 'jahr' => $jahr, 'alle' => (bool) $alle, 'mannschaften' => $mannschaften, 'fehlen' => $fehlen,
                 'frei_liste' => $frei_liste, 'ausgeschlossen' => $ausgeschlossen,
                 'reihen' => $reihen, 'dsv_abweichung' => $dsv_abw,
                 'aus_bz' => $aus_bz, 'doppelt' => array_map( fn( $d ) => self::name( $namen[ $d[0] ] ) . ' (Wettkampf ' . $d[1] . ')', $doppelt ) ];
    }

    /**
     * Altersklasse aus dem Geburtsjahr (DSV: Jahrgangsalter =
     * Veranstaltungsjahr − Geburtsjahr). Ab 20 die Masters-Gruppen in
     * Fünferschritten: AK 20, 25, 30 …
     */
    public static function ak( $jahrgang, $jahr ) {
        $a = (int) $jahr - (int) $jahrgang;
        if ( ! $jahrgang || $a < 0 || $a > 120 ) return '';
        return (string) ( $a >= 20 ? intdiv( $a, 5 ) * 5 : $a );
    }

    /** „Nachname, Vorname“ wie im DSV üblich; sonst der gespeicherte Name. */
    public static function name( array $s ) {
        if ( $s['nachname'] !== '' && $s['vorname'] !== '' ) return $s['nachname'] . ', ' . $s['vorname'];
        return $s['name_roh'];
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Prüfen: was geht, was fehlt
    // ═══════════════════════════════════════════════════════════════════

    public static function pruefen( array $m ) {
        $c = $m['cfg']; $leer = $m['anzahl'] === 0;
        $verein = [];
        if ( $c['verein'] === '' ) $verein[] = 'Vereinsname (Admin → Meldungs-Export)';
        if ( $c['ap_name'] === '' || $c['ap_email'] === '' ) $verein[] = 'Ansprechperson mit Name und E-Mail (Admin → Meldungs-Export)';
        $dsv_verein = $verein;
        if ( $c['kennzahl'] === '' ) $dsv_verein[] = 'Vereins-ID / Vereinskennzahl (Admin → Meldungs-Export)';
        if ( $c['lsv'] === '' ) $dsv_verein[] = 'Kennzahl des Landesschwimmverbands (Admin → Meldungs-Export)';

        $zip = class_exists( 'ZipArchive' );
        $daten = []; $f8 = []; $lenex = []; $hinweise = []; $gemeinsam = [];
        $meta = $m['meta'];
        if ( ! $meta ) {
            $daten[] = 'Die DSV-Ausschreibung ist nicht eingelesen (unten „DSV-Datei hier einlesen“ oder Wettkampf bearbeiten → DSV-Datei einlesen). Ohne sie fehlen Bahnlänge, Zeitmessung, Abschnittszeiten und die genaue Art jedes Wettkampfs.';
        } else {
            if ( ! in_array( $meta['bahn'], self::BAHN, true ) ) $daten[] = 'Bahnlänge in der Ausschreibung fehlt oder ist unbekannt.';
            if ( ! in_array( $meta['zeitmessung'], self::ZEITMESS, true ) ) $daten[] = 'Zeitmessung in der Ausschreibung fehlt oder ist unbekannt.';
            if ( $meta['bahn'] === 'X' ) $lenex[] = 'Bahnlänge „X“ (sonstige) gibt es in Lenex nicht.';
            $abschnitte = array_column( $meta['abschnitte'], null, 'nr' );
            $fehlend = []; $ohne_def = [];
            foreach ( self::alle_starts( $m ) as $st ) {
                $d = $st['wk']['dsv'] ?? null;
                if ( ! $d ) { $ohne_def[ $st['nr'] ] = true; continue; }
                if ( ! isset( $abschnitte[ $d['abschnitt'] ] ) ) $fehlend[ $d['abschnitt'] ] = true;
                if ( in_array( $d['aus'], [ 'KB', 'KR' ], true ) || $d['g'] === 'D' ) $f8[] = 'Wettkampf ' . $d['nr'] . ' nutzt Angaben, die es erst ab Format 8 gibt.';
            }
            if ( $ohne_def ) $daten[] = 'Wettkampf ' . implode( ', ', array_keys( $ohne_def ) ) . ' steht nicht (unverändert) in der eingelesenen Ausschreibung. Nummer prüfen oder Ausschreibung neu einlesen.';
            if ( $fehlend ) $daten[] = 'Abschnitt ' . implode( ', ', array_keys( $fehlend ) ) . ' fehlt in der Ausschreibung.';
            foreach ( $meta['abschnitte'] as $a ) if ( $a['anfang'] === '' && isset( $fehlend[ $a['nr'] ] ) === false ) {
                // Anfangszeit ist Pflicht in der Meldeliste
                if ( self::abschnitt_benutzt( $m, $a['nr'] ) ) $daten[] = 'Abschnitt ' . $a['nr'] . ': Anfangszeit fehlt in der Ausschreibung.';
            }
        }
        $ohne_g = []; $ohne_jg = []; $ohne_dsv = []; $ohne_geb = []; $divers = [];
        foreach ( $m['schwimmer'] as $s ) {
            $n = self::name( $s );
            if ( $s['geschlecht'] === '' ) $ohne_g[] = $n;
            if ( $s['jahrgang'] < 1900 ) $ohne_jg[] = $n;
            if ( $s['dsv_id'] === '' ) $ohne_dsv[] = $n;
            if ( $s['geburtsdatum'] === '' ) $ohne_geb[] = $n;
            if ( $s['geschlecht'] === 'D' ) $divers[] = $n;
        }
        if ( $ohne_g ) $gemeinsam[] = 'Geschlecht fehlt (in der Meldetabelle links beim Namen eintragen oder die Trainer auffordern): ' . implode( ', ', $ohne_g ) . '.';
        if ( $m['doppelt'] ) $gemeinsam[] = 'Doppelt gemeldet: ' . implode( ', ', $m['doppelt'] ) . '.';
        if ( $m['aus_bz'] ) $hinweise[] = $m['aus_bz'] . ' Meldezeit(en) fehlten in der Meldung und kommen aus den Bestzeiten.';
        if ( $ohne_jg ) $daten[] = 'Jahrgang fehlt: ' . implode( ', ', $ohne_jg ) . '.';
        if ( $ohne_geb ) $lenex[] = 'Geburtsdatum fehlt (Personenverwaltung), Lenex verlangt es: ' . implode( ', ', $ohne_geb ) . '.';
        if ( $divers ) $lenex[] = 'Lenex 3.0 kennt beim Schwimmer nur männlich/weiblich: ' . implode( ', ', $divers ) . '.';
        if ( ! empty( $m['dsv_abweichung'] ) ) $hinweise[] = 'DSV-ID aus den Personendaten genommen, im Kader stand eine andere: ' . implode( ', ', $m['dsv_abweichung'] ) . '.';
        if ( $ohne_dsv ) $hinweise[] = 'Ohne DSV-ID (wird nach Norm als 0 gemeldet; viele Ausrichter brauchen sie): ' . implode( ', ', $ohne_dsv ) . '.';
        foreach ( $m['staffeln'] as $st ) {
            if ( empty( $st['wk']['dsv'] ) ) continue;
            if ( self::staffel_klasse( $st['wk'] ) === null ) $daten[] = 'Staffel in Wettkampf ' . $st['nr'] . ': die Wertungsklasse ist nicht eindeutig (mehrere Klassen oder Altersklassen) — so lässt sich die Staffel nicht melden.';
        }
        if ( gmdate( 'Y-m-d' ) > self::F7_BIS ) $f7_hinweis = 'Format 7 gilt laut DSV nur bis 31.12.2026 — bitte DSV8z nehmen, wenn der Ausrichter nichts anderes sagt.';

        $ok = function ( array $gruende ) use ( $leer ) { if ( $leer ) array_unshift( $gruende, 'Die Meldung hat noch keine (gespeicherten) Starts.' ); return [ 'ok' => ! $gruende, 'gruende' => array_values( array_unique( $gruende ) ) ]; };
        $ohne_zip = $zip ? [] : [ 'Dieser Server kann keine ZIP-Dateien schreiben (PHP-Erweiterung „zip“ fehlt).' ];
        $dok = LSV07I_Docx_Formular::verfuegbar() ? [] : [ 'Dieser Server kann keine Word-Dateien schreiben (PHP „zip“/„dom“ fehlt).' ];
        $c = $m['cfg'];
        /* 9.40.0: Alle Dateiformate (DSV, Lenex, Formulare, EasyClub) erstellt
           nur der Meldungs-Empfänger (und der Admin). Die Mannschaft
           exportiert PDF und gibt frei. */
        $nur = self::darf_alle() ? [] : [ 'Dateiformate erstellt nur ' . ( $c['mail_name'] !== '' ? $c['mail_name'] . ' (Meldungs-Empfänger)' : 'der Meldungs-Empfänger' ) . ' oder der Admin — bitte die Meldung freigeben.' ];
        $res = [
            // 9.42.0: PDF, Excel und CSV auch für den Empfänger (aus den gespeicherten Meldungen)
            'pdf'     => $ok( [] ),
            'xlsx'    => $ok( $nur ),
            'csv'     => $ok( $nur ),
            'dsv7'    => $ok( array_merge( $nur, $dsv_verein, $gemeinsam, $daten, $f8 ) ) + [ 'hinweis' => $f7_hinweis ?? '' ],
            'dsv8z'   => $ok( array_merge( $nur, $dsv_verein, $gemeinsam, $daten, $ohne_zip ) ),
            'lenex'   => $ok( array_merge( $nur, $dsv_verein, $gemeinsam, $daten, $lenex, $ohne_zip ) ),
            'form101' => $ok( array_merge( $nur, $verein, $gemeinsam, $dok ) ),
            'form102' => $ok( array_merge( $nur, $verein, $gemeinsam, $dok ) ),
            'easyclub'=> $ok( array_merge( $nur, $gemeinsam, $zip ? [] : $ohne_zip, self::easyclub_luecken( $m ) ) ) + [ 'hinweis' => self::easyclub_hinweis( $m ) ],
            'mail'    => self::mail_bereit( $c, $m ),
            'hinweise' => $hinweise,
        ];
        foreach ( array_keys( self::FORMATE ) as $k ) {
            if ( ! self::sichtbar( $k ) ) $res[ $k ] = [ 'ok' => false, 'versteckt' => true, 'gruende' => [ 'Vom Admin ausgeblendet.' ] ];
        }
        return $res;
    }

    /**
     * 9.42.0: Meldeliste als Tabelle (für PDF, Excel, CSV des Empfängers) —
     * dieselben Spalten wie die Liste der Mannschaft, ohne Attest
     * (Gesundheitsdaten gehen nicht mit). Bei „alle“ mit Spalte Mannschaft.
     */
    public static function tabelle( array $m ) {
        $str = class_exists( 'LSV07I_Ajax_Bestzeiten' ) ? LSV07I_Ajax_Bestzeiten::STRECKEN : [];
        $sw = []; foreach ( $m['schwimmer'] as $s ) $sw[ $s['id'] ] = $s;
        $oder = fn( $v ) => ( $v === '' || $v === null || $v === 0 ) ? '–' : $v;
        $kopf = [ 'Nr.' ];
        if ( $m['alle'] ) $kopf[] = 'Mannschaft';
        $z = [ array_merge( $kopf, [ 'Schwimmer/in', 'Jahrgang', 'Abschnitt', 'WettkampfNr.', 'Strecke', 'Meldezeit' ] ) ];
        $lfd = 0;
        foreach ( $m['reihen'] as $r ) {
            $st = $r['start'];
            if ( $r['staffel'] ) {
                $nn = [];
                foreach ( $st['aufstellung'] as $asid ) if ( $asid && isset( $sw[ $asid ] ) ) $nn[] = $sw[ $asid ]['nachname'] !== '' ? $sw[ $asid ]['nachname'] : $sw[ $asid ]['name_roh'];
                $name = $st['mannschaft_nr'] . '. Mannschaft' . ( $nn ? ' (' . implode( ', ', $nn ) . ')' : '' );
                $jg = '–';
            } else {
                $s = $sw[ $r['sid'] ] ?? null;
                $name = $s ? $oder( self::name( $s ) ) : '–';
                $jg = $s ? $oder( (int) $s['jahrgang'] ) : '–';
            }
            $zeile = [ ++$lfd ];
            if ( $m['alle'] ) $zeile[] = $oder( $r['mannschaft'] );
            $z[] = array_merge( $zeile, [ $name, $jg, $oder( $st['abschnitt'] ), $oder( $st['nr'] ),
                $oder( $str[ $st['strecke'] ] ?? self::strecke_kurz( $st ) ), self::zeit_dsv( $st['zeit'] ) ] );
        }
        return $z;
    }
    public static function titel( array $m ) {
        return $m['kopf']['wettkampf_name'] . ' – ' . $m['kopf']['mannschaft_name'];
    }
    /** CSV wie die der Mannschaft: Semikolon, UTF-8 mit BOM, Formeln entschärft. */
    public static function csv( array $zeilen ) {
        $zelle = function ( $v ) {
            $t = (string) $v;
            if ( preg_match( '/^[=+\-@\t\r]/', $t ) ) $t = "'" . $t;
            return preg_match( '/[";\r\n]/', $t ) ? '"' . str_replace( '"', '""', $t ) . '"' : $t;
        };
        return "\xEF\xBB\xBF" . implode( "\r\n", array_map( fn( $z ) => implode( ';', array_map( $zelle, $z ) ), $zeilen ) ) . "\r\n";
    }

    /** 9.38.1: Kann „Mail an …“ gehen? Gründe stehen vorher im Fenster, nicht erst nach dem Klick. */
    private static function mail_bereit( array $c, array $m = null ) {
        $g = [];
        if ( ! $c['empfaenger_user'] ) $g[] = 'Kein Empfänger-Konto gewählt (Admin → Mails → Meldungs-Export).';
        if ( $m && $m['alle'] ) $g[] = 'Freigeben geht je Mannschaft (Umschalter „Diese Mannschaft“).';
        elseif ( $m && ! empty( $m['kopf']['freigegeben_am'] ) ) $g[] = 'Schon freigegeben am ' . mysql2date( 'd.m.Y H:i', $m['kopf']['freigegeben_am'] ) . '.';
        $aus = (string) LSV07I_DB::get_config( 'mail_deaktiviert', '0' ) === '1';
        return [ 'ok' => ! $g, 'gruende' => $g, 'name' => $c['mail_name'],
                 'hinweis' => $aus ? 'Alle Mails sind abgeschaltet (Admin → Konfiguration) — der Empfänger bekommt nur die Benachrichtigung im internen Bereich.' : '' ];
    }

    private static function alle_starts( array $m ) {
        $l = $m['staffeln'];
        foreach ( $m['schwimmer'] as $s ) foreach ( $s['starts'] as $st ) $l[] = $st;
        return $l;
    }
    private static function abschnitt_benutzt( array $m, $nr ) {
        foreach ( self::alle_starts( $m ) as $st ) if ( (int) ( $st['wk']['dsv']['abschnitt'] ?? -1 ) === (int) $nr ) return true;
        return false;
    }

    /**
     * Wertungsklasse einer Staffel: [typ, min, max] — offen, wenn die
     * Ausschreibung keine nennt; eindeutig, wenn genau eine
     * Jahrgangswertung mit Grenzen da ist; sonst null (nicht raten).
     */
    public static function staffel_klasse( $wk ) {
        if ( ! empty( $wk['dsv']['ak'] ) ) return null;
        $wl = is_array( $wk['wertungen'] ?? null ) ? $wk['wertungen'] : [];
        if ( ! $wl ) return [ 'JG', 0, null ];
        if ( count( $wl ) !== 1 ) return null;
        [ $von, $bis ] = $wl[0];
        if ( ! $von && ! $bis ) return [ 'JG', 0, null ];
        if ( $von && $bis ) return [ 'JG', (int) $von, (int) $bis ];
        return null;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Endpunkte
    // ═══════════════════════════════════════════════════════════════════

    /** Darf der Nutzer die Meldungen seiner Mannschaften exportieren (Recht „Exportieren“)? */
    private static function darf_team_export() {
        return LSV07I_Access::is_admin() || ( class_exists( 'LSV07I_Permissions' ) && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EXPORT ) );
    }
    /**
     * 9.39.0: Kopf einer Meldung für den Export. Wer exportieren darf, bekommt
     * die Meldungen seiner Mannschaften; Empfänger und Admin zusätzlich jede
     * freigegebene (Admin: jede).
     */
    private static function kopf_fuer_export( $meldung_id ) {
        $k = self::darf_team_export() ? LSV07I_Ajax_Meldung::export_kopf( $meldung_id ) : null;
        return $k ?: LSV07I_Ajax_Meldung::kopf_fuer_empfang( $meldung_id );
    }
    private static function laden() {
        LSV07I_Access::check( self::darf_alle() ? 'meld_empfang' : 'sw_meld_export' );
        $alle = sanitize_key( wp_unslash( $_POST['umfang'] ?? '' ) ) === 'alle';
        if ( $alle && ! self::darf_alle() ) {
            $c = self::cfg();
            wp_send_json_error( [ 'message' => 'Dateien für alle Mannschaften erstellt nur ' . ( $c['mail_name'] !== '' ? $c['mail_name'] . ' (Meldungs-Empfänger)' : 'der Meldungs-Empfänger' ) . ' oder der Admin.' ], 403 );
        }
        $ohne = $alle ? array_values( array_filter( array_map( 'absint', explode( ',', (string) wp_unslash( $_POST['ohne'] ?? '' ) ) ) ) ) : [];
        $m = self::modell( absint( $_POST['id'] ?? 0 ), $alle, $ohne );
        if ( ! $m ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden oder keine Berechtigung.' ], 403 );
        return $m;
    }

    public static function info() {
        $m = self::laden();
        $a = self::darf_alle() ? ( $m['alle'] ? $m : self::modell( absint( $_POST['id'] ?? 0 ), true ) ) : null;
        $k = $m['kopf'];
        wp_send_json_success( [ 'formate' => self::pruefen( $m ), 'anzahl' => $m['anzahl'], 'umfang' => $m['alle'] ? 'alle' : 'eine',
            'alle' => [ 'moeglich' => (bool) $a && count( $a['frei_liste'] ) > 0, 'mannschaften' => $a ? $a['mannschaften'] : [], 'anzahl' => $a ? $a['anzahl'] : 0,
                        'fehlen' => $a ? $a['fehlen'] : [],
                        // 9.45.0: freigegebene Mannschaften zum Ab-/Anwählen
                        'liste' => $a ? $a['frei_liste'] : [], 'ausgeschlossen' => $a ? $a['ausgeschlossen'] : [] ],
            'freigabe' => [ 'am' => $k['freigegeben_am'] ?? null, 'von' => $k['freigegeben_von_name'] ?? '', 'empfaenger' => self::cfg()['mail_name'],
                            'darf_zurueck' => ! empty( $k['freigegeben_am'] ) && self::darf_team_export() && LSV07I_Ajax_Meldung::export_kopf( (int) $k['id'] ) !== null ],
            'darf_alle' => self::darf_alle(),
            'ausschreibung' => $m['meta'] ? [ 'format' => $m['meta']['format'], 'eingelesen' => $m['meta']['eingelesen'] ?? '' ] : null,
            'diagnose' => self::diagnose( (int) $m['kopf']['wettkampf_id'] ) ] );
    }

    public static function herunterladen() {
        $m = self::laden();
        $format = sanitize_key( wp_unslash( $_POST['format'] ?? '' ) );
        $p = self::pruefen( $m );
        if ( ! isset( $p[ $format ] ) || $format === 'mail' ) wp_send_json_error( [ 'message' => 'Unbekanntes Format.' ] );
        if ( ! $p[ $format ]['ok'] ) wp_send_json_error( [ 'message' => implode( ' ', $p[ $format ]['gruende'] ) ] );
        $tab = null;
        if ( in_array( $format, [ 'pdf', 'xlsx', 'csv' ], true ) ) {
            // Die Mannschaft erzeugt diese drei im Browser aus der offenen Tabelle.
            if ( ! self::darf_alle() ) wp_send_json_error( [ 'message' => 'PDF, Excel und CSV der Mannschaft entstehen in der Meldetabelle.' ], 403 );
            $tab = self::tabelle( $m );
        }
        try {
            switch ( $format ) {
                case 'xlsx':    [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-Meldeliste.xlsx', self::xlsx( array_merge( [ [ self::titel( $m ) ], [] ], $tab ), 'Meldung' ), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ]; break;
                case 'csv':     [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-Meldeliste.csv', self::csv( $tab ), 'text/csv; charset=utf-8' ]; break;
                case 'pdf':     [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-Meldeliste.pdf', '', 'application/pdf' ]; break;   // baut der Browser
                case 'dsv7':    [ $name, $bytes, $mime ] = [ self::dateiname( $m, 7 ), self::dsv( $m, 7 ), 'text/plain; charset=utf-8' ]; break;
                case 'dsv8z':   $n8 = self::dateiname( $m, 8 ); [ $name, $bytes, $mime ] = [ $n8 . 'z', self::zip( [ $n8 => self::dsv( $m, 8 ) ] ), 'application/zip' ]; break;
                case 'lenex':   $base = self::dateistamm( $m ); [ $name, $bytes, $mime ] = [ $base . '.lxf', self::zip( [ $base . '.lef' => self::lenex( $m ) ] ), 'application/zip' ]; break;
                case 'form101': [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-DSV-Form-101-Meldebogen.docx', self::form101( $m ), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ]; break;
                case 'form102': [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-DSV-Form-102-Meldeliste.docx', self::form102( $m ), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ]; break;
                case 'easyclub': [ $name, $bytes, $mime ] = [ self::dateistamm( $m ) . '-EasyClub.xlsx', self::easyclub( $m ), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ]; break;
            }
        } catch ( Throwable $e ) {
            wp_send_json_error( [ 'message' => 'Die Datei ließ sich nicht erzeugen: ' . $e->getMessage() ] );
        }
        LSV07I_Log::write( 'meldung.export', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'meldung', 'ziel_id' => (int) $m['kopf']['id'],
            'ziel_name' => $m['kopf']['wettkampf_name'] . ' — ' . $m['kopf']['mannschaft_name'], 'details' => strtoupper( $format ) . ', ' . $m['anzahl'] . ' Starts'
                . ( $m['ausgeschlossen'] ? ', ohne ' . implode( ', ', $m['ausgeschlossen'] ) : '' ) ] );
        if ( $format === 'pdf' ) wp_send_json_success( [ 'dateiname' => $name, 'titel' => self::titel( $m ), 'tabelle' => $tab ] );
        wp_send_json_success( [ 'dateiname' => $name, 'mime' => $mime, 'daten' => base64_encode( $bytes ) ] );
    }

    /** Hinweis mit Link — keine Meldedaten in der Mail. */
    /**
     * 9.39.0: „Freigeben und Mail an …“. Die Meldung wird freigegeben (und
     * damit gesperrt), der Empfänger bekommt eine Benachrichtigung im
     * internen Bereich und — wenn Mails an sind — eine Mail mit Link in seine
     * Ansicht. Keine Anhänge, keine Namen in der Mail.
     */
    public static function mail() {
        $m = self::laden();
        $c = $m['cfg'];
        $bereit = self::mail_bereit( $c, $m );
        if ( ! $bereit['ok'] ) wp_send_json_error( [ 'message' => implode( ' ', $bereit['gruende'] ) ] );
        if ( $m['anzahl'] === 0 ) wp_send_json_error( [ 'message' => 'Die Meldung hat noch keine gespeicherten Starts.' ] );
        // Freigeben geht nur aus der eigenen Mannschaft heraus (Recht „Exportieren“)
        if ( ! self::darf_team_export() || ! LSV07I_Ajax_Meldung::export_kopf( (int) $m['kopf']['id'] ) ) wp_send_json_error( [ 'message' => 'Freigeben kann nur, wer für diese Mannschaft exportieren darf.' ], 403 );
        global $wpdb;
        $p = $wpdb->prefix;
        $jetzt = current_time( 'mysql' );
        $n = $wpdb->query( $wpdb->prepare( "UPDATE {$p}lsv07i_meldung SET freigegeben_am = %s, freigegeben_von = %d WHERE id = %d AND freigegeben_am IS NULL",
            $jetzt, get_current_user_id(), (int) $m['kopf']['id'] ) );
        if ( ! $n ) wp_send_json_error( [ 'message' => 'Die Meldung ist schon freigegeben oder ließ sich nicht freigeben.' ] );
        $wk = $m['kopf']['wettkampf_name'] . ' — ' . $m['kopf']['mannschaft_name'];
        LSV07I_Log::write( 'meldung.freigabe', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'meldung', 'ziel_id' => (int) $m['kopf']['id'],
            'ziel_name' => $wk, 'details' => $m['anzahl'] . ' Starts, an ' . $c['mail_name'] ] );

        $seite = esc_url_raw( wp_unslash( $_POST['seite'] ?? '' ) );
        $host = wp_parse_url( home_url(), PHP_URL_HOST );
        if ( ! $seite || wp_parse_url( $seite, PHP_URL_HOST ) !== $host || ! in_array( wp_parse_url( $seite, PHP_URL_SCHEME ), [ 'http', 'https' ], true ) ) $seite = home_url( '/' );
        $seite = strtok( $seite, '#' ) . '#meldeempfang-' . (int) $m['kopf']['wettkampf_id'];
        $u = wp_get_current_user();
        $wer = $u && $u->display_name ? $u->display_name : 'Jemand';
        // Benachrichtigung (Glocke) — kommt auch an, wenn der Server keine Mails verschickt
        if ( class_exists( 'LSV07I_Ajax_Benachrichtigung' ) ) {
            LSV07I_Ajax_Benachrichtigung::anlegen( 'Meldung freigegeben: ' . $wk,
                $wer . " hat die Meldung freigegeben.\n\nVeranstaltung: " . $m['kopf']['wettkampf_name'] . "\nMannschaft: " . $m['kopf']['mannschaft_name']
                . "\nStarts: " . $m['anzahl'] . "\n\nZu finden unter Schwimmen → Wettkämpfe → Freigaben.",
                [ (int) $c['empfaenger_user'] ], 'Meldungs-Empfänger ' . $c['mail_name'] );
        }
        $antwort = 'Freigegeben — ' . $c['mail_name'] . ' sieht die Meldung jetzt in seiner Ansicht. Ändern geht erst wieder nach „Freigabe zurückziehen“.';
        if ( (string) LSV07I_DB::get_config( 'mail_deaktiviert', '0' ) === '1' ) {
            wp_send_json_success( [ 'message' => $antwort . ' (Mails sind abgeschaltet — nur Benachrichtigung im internen Bereich.)' ] );
        }
        $text = 'Hallo ' . $c['mail_name'] . ",\n\n"
            . $wer . ' hat eine Meldung freigegeben:' . "\n\n"
            . 'Veranstaltung: ' . $m['kopf']['wettkampf_name'] . "\n"
            . 'Mannschaft: ' . $m['kopf']['mannschaft_name'] . "\n"
            . 'Starts: ' . $m['anzahl'] . "\n\n"
            . "In deiner Ansicht im internen Bereich öffnen (dort die Dateien erstellen, auch für alle freigegebenen Mannschaften):\n"
            . $seite . "\n\n"
            . "Aus Datenschutzgründen hängen keine Dateien an dieser Mail. Zum Öffnen ist eine Anmeldung im internen Bereich nötig.\n";
        /* 9.38.1: Warum wp_mail scheitert, sagt WordPress nur über
           „wp_mail_failed“ — den Grund fangen, protokollieren und dem Admin
           zeigen (andere sehen nur, dass es am Mailversand liegt). */
        $grund = '';
        $fang = function ( $e ) use ( &$grund ) { if ( is_wp_error( $e ) ) $grund = $e->get_error_message(); };
        add_action( 'wp_mail_failed', $fang );
        $ok = LSV07I_Mail::send( $c['mail_email'], 'Meldung freigegeben: ' . $wk, $text );
        remove_action( 'wp_mail_failed', $fang );
        if ( ! $ok ) {
            $grund = rtrim( self::zk( wp_strip_all_tags( $grund ), 300 ), ' .' );
            LSV07I_Log::write( 'meldung.export.mail_fehler', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'meldung', 'ziel_id' => (int) $m['kopf']['id'],
                'ziel_name' => $m['kopf']['wettkampf_name'], 'erfolg' => 0, 'details' => $grund !== '' ? $grund : 'wp_mail gab false zurück' ] );
            $admin = LSV07I_Access::is_admin();
            wp_send_json_success( [ 'warnung' => true, 'message' => $antwort . ' Aber: Der Server konnte die Mail nicht verschicken'
                . ( $admin && $grund !== '' ? ': ' . $grund : '' ) . '. Die Benachrichtigung im internen Bereich ist angekommen. '
                . ( $admin ? 'Prüfen: Admin → Mails → „Testmail“. Kommt auch die nicht an, ist auf dem Server kein Mailversand eingerichtet (z. B. SMTP-Plugin).' : 'Bitte den Admin informieren.' ) ] );
        }
        wp_send_json_success( [ 'message' => $antwort . ' Mail an ' . $c['mail_name'] . ' ist raus.' ] );
    }

    /** 9.39.0: Freigabe zurückziehen — die Mannschaft kann wieder ändern. */
    public static function freigabe_zurueck() {
        LSV07I_Access::check( 'sw_meld_export' );
        $id = absint( $_POST['id'] ?? 0 );
        $k = LSV07I_Ajax_Meldung::export_kopf( $id );
        if ( ! $k ) wp_send_json_error( [ 'message' => 'Meldung nicht gefunden oder keine Berechtigung.' ], 403 );
        if ( empty( $k['freigegeben_am'] ) ) wp_send_json_error( [ 'message' => 'Die Meldung ist nicht freigegeben.' ] );
        global $wpdb;
        $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}lsv07i_meldung SET freigegeben_am = NULL, freigegeben_von = 0 WHERE id = %d", $id ) );
        $wk = $k['wettkampf_name'] . ' — ' . $k['mannschaft_name'];
        LSV07I_Log::write( 'meldung.freigabe_zurueck', [ 'bereich' => 'Schwimmen', 'ziel_typ' => 'meldung', 'ziel_id' => $id, 'ziel_name' => $wk ] );
        $c = self::cfg();
        if ( $c['empfaenger_user'] && class_exists( 'LSV07I_Ajax_Benachrichtigung' ) ) {
            $u = wp_get_current_user();
            LSV07I_Ajax_Benachrichtigung::anlegen( 'Freigabe zurückgezogen: ' . $wk,
                ( $u && $u->display_name ? $u->display_name : 'Jemand' ) . " hat die Freigabe zurückgezogen und ändert die Meldung noch.\n\nVeranstaltung: " . $k['wettkampf_name'] . "\nMannschaft: " . $k['mannschaft_name'],
                [ (int) $c['empfaenger_user'] ], 'Meldungs-Empfänger ' . $c['mail_name'] );
        }
        wp_send_json_success( [ 'message' => 'Freigabe zurückgezogen — die Meldung lässt sich wieder ändern. Danach erneut freigeben.' ] );
    }

    /**
     * 9.39.0: Ansicht des Empfängers — Wettkämpfe mit freigegebenen
     * Meldungen, je Mannschaft Stand der Freigabe. Nur Empfänger und Admin.
     */
    public static function empfang_liste() {
        LSV07I_Access::check( 'meld_empfang' );
        global $wpdb;
        $p = $wpdb->prefix;
        LSV07I_Ajax_Meldung::kopf_fuer_empfang( 0 );   // legt fehlende Spalten an
        $rows = (array) $wpdb->get_results(
            "SELECT m.id, m.wettkampf_id, m.freigegeben_am, m.freigegeben_von, g.name AS mannschaft,
                    w.name AS wettkampf, w.ort, w.datum_von, w.datum_bis, w.meldeschluss,
                    ( SELECT COUNT(*) FROM {$p}lsv07i_meldung_start s WHERE s.meldung_id = m.id ) AS starts
               FROM {$p}lsv07i_meldung m
               JOIN {$p}lsv07i_wettkampf w ON w.id = m.wettkampf_id
          LEFT JOIN {$p}lsv07_gruppen g ON g.id = m.mannschaft_id
              WHERE m.wettkampf_id IN ( SELECT wettkampf_id FROM {$p}lsv07i_meldung WHERE freigegeben_am IS NOT NULL )
           ORDER BY w.datum_von DESC, w.id DESC, g.sort_order ASC, g.name ASC LIMIT 2000", ARRAY_A );
        $wk = [];
        foreach ( $rows as $r ) {
            $w = (int) $r['wettkampf_id'];
            if ( ! isset( $wk[ $w ] ) ) $wk[ $w ] = [ 'id' => $w, 'name' => $r['wettkampf'], 'ort' => $r['ort'], 'datum_von' => $r['datum_von'], 'datum_bis' => $r['datum_bis'],
                                                      'meldeschluss' => $r['meldeschluss'], 'mannschaften' => [], 'freigegeben' => 0, 'offen' => 0 ];
            $u = $r['freigegeben_von'] ? get_userdata( (int) $r['freigegeben_von'] ) : null;
            $frei = ! empty( $r['freigegeben_am'] );
            $wk[ $w ]['mannschaften'][] = [ 'meldung_id' => $frei || LSV07I_Access::is_admin() ? (int) $r['id'] : 0, 'name' => (string) $r['mannschaft'],
                'freigegeben_am' => $r['freigegeben_am'], 'von' => $u ? ( $u->display_name ?: $u->user_login ) : '', 'starts' => (int) $r['starts'] ];
            $wk[ $w ][ $frei ? 'freigegeben' : 'offen' ]++;
        }
        wp_send_json_success( [ 'wettkaempfe' => array_values( array_slice( $wk, 0, 60, true ) ), 'empfaenger' => self::cfg()['mail_name'] ] );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  DSV7 / DSV8 — Vereinsmeldeliste
    // ═══════════════════════════════════════════════════════════════════

    /** Benutzte Wettkämpfe (nach Nummer) und Abschnitte, aus der Ausschreibung. */
    private static function benutzt( array $m ) {
        $wk = []; $ab = [];
        foreach ( self::alle_starts( $m ) as $st ) { $d = $st['wk']['dsv']; $wk[ $d['nr'] . '|' . $d['art'] ] = $d; $ab[ $d['abschnitt'] ] = true; }
        uasort( $wk, fn( $a, $b ) => $a['nr'] <=> $b['nr'] ?: strcmp( $a['art'], $b['art'] ) );
        $abschnitte = array_values( array_filter( $m['meta']['abschnitte'], fn( $a ) => isset( $ab[ $a['nr'] ] ) ) );
        usort( $abschnitte, fn( $a, $b ) => $a['nr'] <=> $b['nr'] );
        return [ $wk, $abschnitte ];
    }

    public static function dsv( array $m, $version ) {
        $c = $m['cfg']; $meta = $m['meta'];
        [ $wks, $abschnitte ] = self::benutzt( $m );
        $z = [];
        $el = function ( $name, array $felder ) use ( &$z ) { $z[] = $name . ':' . implode( '', array_map( fn( $f ) => self::feld( $f ) . ';', $felder ) ); };
        $z[] = 'FORMAT:Vereinsmeldeliste;' . (int) $version . ';';
        $el( 'ERZEUGER', [ 'LSV07 Intern', defined( 'LSV07I_VERSION' ) ? LSV07I_VERSION : '9', $c['ap_email'] ] );
        $el( 'VERANSTALTUNG', [ $meta['name'] !== '' ? $meta['name'] : $m['kopf']['wettkampf_name'], $meta['ort'] !== '' ? $meta['ort'] : $m['kopf']['ort'], $meta['bahn'], $meta['zeitmessung'] ] );
        foreach ( $abschnitte as $a ) $el( 'ABSCHNITT', [ $a['nr'], self::datum_de( $a['datum'] ), $a['anfang'], $a['relativ'] ? 'J' : 'N' ] );
        foreach ( $wks as $d ) {
            // Anzahl Starter immer angeben (bei Lagen unterscheidet sie Einzel und Staffel)
            $el( 'WETTKAMPF', [ $d['nr'], $d['art'], $d['abschnitt'], $d['anz'], $d['meter'], $d['tech'], $d['aus'], $d['g'], $d['qnr'], $d['qart'] ] );
        }
        $verein = [ $c['verein'], (int) $c['kennzahl'], (int) $c['lsv'], $c['nation'] ];
        if ( $version >= 8 ) $verein[] = 'N';   // Lastschrift: keine Erlaubnis erteilt
        $el( 'VEREIN', $verein );
        $el( 'ANSPRECHPARTNER', [ $c['ap_name'], $c['ap_strasse'], $c['ap_plz'], $c['ap_ort'], $c['nation'], $c['ap_telefon'], '', $c['ap_email'] ] );
        $vid = 0; $vid_von = [];
        foreach ( $m['schwimmer'] as $s ) {
            $vid++; $vid_von[ $s['id'] ] = $vid;
            $el( 'PNMELDUNG', [ self::name( $s ), $s['dsv_id'] !== '' ? $s['dsv_id'] : '0', $vid, $s['geschlecht'], $s['jahrgang'], '', '', 'GER', '', '' ] );
            // ohne Meldezeit: leer (Norm: leer oder 00:00:00,00 heißt ohne Meldezeit)
            foreach ( $s['starts'] as $st ) $el( 'STARTPN', [ $vid, $st['wk']['dsv']['nr'], self::zeit_dsv( $st['zeit'] ) ] );
        }
        $sid = 0;
        foreach ( $m['staffeln'] as $st ) {
            $sid++;
            $d = $st['wk']['dsv'];
            [ $typ, $min, $max ] = self::staffel_klasse( $st['wk'] );
            $el( 'STMELDUNG', [ $st['mannschaft_nr'], $sid, $typ, $min, $max === null ? $min : $max, $st['mannschaft_nr'] . '. Mannschaft' ] );
            $el( 'STARTST', [ $sid, $d['nr'], self::zeit_dsv( $st['zeit'] ) ] );
            // 9.40.3: Aufstellung (DSV: STAFFELPERSON Staffel-ID; Wettkampf; Person-ID; Position)
            foreach ( $st['aufstellung'] as $pos => $asid ) {
                if ( $asid && isset( $vid_von[ $asid ] ) ) $el( 'STAFFELPERSON', [ $sid, $d['nr'], $vid_von[ $asid ], $pos + 1 ] );
            }
        }
        $z[] = 'DATEIENDE';
        return implode( "\r\n", $z ) . "\r\n";
    }

    /** Ein Feld: kein Semikolon, kein Zeilenumbruch, kein Kommentarzeichen. */
    private static function feld( $v ) {
        $t = self::zk( (string) $v, 200 );
        return str_replace( [ ';', '(*', '*)' ], [ ',', '(', ')' ], $t );
    }

    /** JJJJ-MM-TT-Ort-Verein-Me.DSVn (Norm: Datum letzter Abschnitt, Ort 8, Verein 16 Zeichen). */
    public static function dateiname( array $m, $version ) {
        return self::dateistamm( $m ) . '.DSV' . (int) $version;
    }
    public static function dateistamm( array $m ) {
        $c = $m['cfg']; $meta = $m['meta'];
        $daten = $meta ? array_column( $meta['abschnitte'], 'datum' ) : [];
        $letzter = $daten ? max( $daten ) : (string) $m['kopf']['datum_bis'];
        $ort = self::kurzname( $meta && $meta['ort'] !== '' ? $meta['ort'] : (string) $m['kopf']['ort'], 8 ) ?: 'Ort';
        $verein = self::kurzname( $c['verein'], 16 ) ?: 'Verein';
        return $letzter . '-' . $ort . '-' . $verein . '-Me';
    }
    private static function kurzname( $t, $max ) {
        $t = strtr( (string) $t, [ 'ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'Ä' => 'Ae', 'Ö' => 'Oe', 'Ü' => 'Ue', 'ß' => 'ss', 'ẞ' => 'SS' ] );
        if ( function_exists( 'remove_accents' ) ) $t = remove_accents( $t );
        return substr( preg_replace( '/[^A-Za-z0-9]/', '', $t ), 0, $max );
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Lenex 3.0
    // ═══════════════════════════════════════════════════════════════════

    const L_STROKE = [ 'F' => 'FREE', 'R' => 'BACK', 'B' => 'BREAST', 'S' => 'FLY', 'L' => 'MEDLEY', 'X' => 'UNKNOWN' ];
    const L_TECH   = [ 'GL' => '', 'BE' => 'KICK', 'AR' => 'PULL', 'ST' => 'START', 'WE' => 'TURN', 'GB' => 'GLIDE', 'KB' => 'KICK', 'KR' => 'KICK', 'X' => '' ];
    const L_ROUND  = [ 'V' => 'PRE', 'Z' => 'SEM', 'F' => 'FIN', 'E' => 'TIM' ];
    const L_COURSE = [ '25' => 'SCM', '50' => 'LCM', '16' => 'SCM16', '20' => 'SCM20', '33' => 'SCM33', 'FW' => 'OPEN' ];
    const L_TIMING = [ 'AUTOMATISCH' => 'AUTOMATIC', 'HALBAUTOMATISCH' => 'SEMIAUTOMATIC', 'HANDZEIT' => 'MANUAL3' ];

    public static function lenex( array $m ) {
        $c = $m['cfg']; $meta = $m['meta'];
        [ $wks, $abschnitte ] = self::benutzt( $m );
        $x = new DOMDocument( '1.0', 'UTF-8' );
        $x->formatOutput = true;
        $neu = function ( $name, array $attr = [], $eltern = null ) use ( $x ) {
            $e = $x->createElement( $name );
            foreach ( $attr as $k => $v ) if ( $v !== '' && $v !== null ) $e->setAttribute( $k, self::zk( (string) $v, 200 ) );
            if ( $eltern ) $eltern->appendChild( $e );
            return $e;
        };
        $root = $neu( 'LENEX', [ 'version' => '3.0' ], $x );
        $kon = $neu( 'CONSTRUCTOR', [ 'name' => 'LSV07 Intern', 'version' => defined( 'LSV07I_VERSION' ) ? LSV07I_VERSION : '9' ], $root );
        $neu( 'CONTACT', [ 'name' => $c['verein'], 'email' => $c['ap_email'] ], $kon );
        $meet = $neu( 'MEET', [ 'name' => $meta['name'] ?: $m['kopf']['wettkampf_name'], 'city' => $meta['ort'] ?: $m['kopf']['ort'], 'nation' => 'GER',
                                'course' => self::L_COURSE[ $meta['bahn'] ] ?? '', 'timing' => self::L_TIMING[ $meta['zeitmessung'] ] ?? '' ], $neu( 'MEETS', [], $root ) );
        $jahr = (int) substr( min( array_column( $meta['abschnitte'], 'datum' ) ), 0, 4 );
        $sessions = $neu( 'SESSIONS', [], $meet );
        foreach ( $abschnitte as $a ) {
            $s = $neu( 'SESSION', [ 'number' => $a['nr'], 'date' => $a['datum'], 'daytime' => $a['relativ'] ? '' : $a['anfang'] ], $sessions );
            $ev = $neu( 'EVENTS', [], $s );
            foreach ( $wks as $d ) {
                if ( $d['abschnitt'] !== $a['nr'] ) continue;
                $g = [ 'M' => 'M', 'W' => 'F', 'X' => $d['anz'] > 1 ? 'X' : '' ][ $d['g'] ] ?? '';
                $e = $neu( 'EVENT', [ 'eventid' => self::event_id( $d ), 'number' => $d['nr'], 'gender' => $g, 'round' => self::L_ROUND[ $d['art'] ] ], $ev );
                $stroke = self::L_STROKE[ $d['tech'] ];
                $sonder = $stroke === 'UNKNOWN' || $d['aus'] === 'X';
                $neu( 'SWIMSTYLE', [ 'distance' => $d['meter'], 'relaycount' => $d['anz'], 'stroke' => $sonder ? 'UNKNOWN' : $stroke,
                    'technique' => $sonder ? '' : self::L_TECH[ $d['aus'] ],
                    'name' => $sonder ? LSV07I_Dsv7::strecke( $d['anz'], $d['meter'], $d['tech'], $d['aus'] ) : '' ], $e );
            }
        }
        $club = $neu( 'CLUB', [ 'name' => $c['verein'], 'code' => $c['kennzahl'], 'nation' => $c['nation'], 'region' => $c['lsv'], 'type' => 'CLUB' ], $neu( 'CLUBS', [], $meet ) );
        $neu( 'CONTACT', [ 'name' => $c['ap_name'], 'email' => $c['ap_email'], 'phone' => $c['ap_telefon'], 'mobile' => $c['ap_mobil'],
                           'street' => $c['ap_strasse'], 'zip' => $c['ap_plz'], 'city' => $c['ap_ort'] ], $club );
        if ( $m['schwimmer'] ) {
            $ath = $neu( 'ATHLETES', [], $club ); $aid = 0; $aid_von = [];
            foreach ( $m['schwimmer'] as $s ) {
                $aid++; $aid_von[ $s['id'] ] = $aid;
                $a = $neu( 'ATHLETE', [ 'athleteid' => $aid, 'lastname' => $s['nachname'] ?: $s['name_roh'], 'firstname' => $s['vorname'],
                    'gender' => $s['geschlecht'] === 'W' ? 'F' : 'M', 'birthdate' => $s['geburtsdatum'], 'license' => $s['dsv_id'], 'nation' => 'GER' ], $ath );
                if ( ! $s['starts'] ) continue;   // nur Staffel: Athlet ohne Einzelmeldung
                $en = $neu( 'ENTRIES', [], $a );
                foreach ( $s['starts'] as $st ) $neu( 'ENTRY', [ 'eventid' => self::event_id( $st['wk']['dsv'] ), 'entrytime' => self::zeit_lenex( $st['zeit'] ) ], $en );
            }
        }
        if ( $m['staffeln'] ) {
            $rel = $neu( 'RELAYS', [], $club );
            foreach ( $m['staffeln'] as $st ) {
                $d = $st['wk']['dsv'];
                [ , $min, $max ] = self::staffel_klasse( $st['wk'] );
                $r = $neu( 'RELAY', [ 'number' => $st['mannschaft_nr'], 'name' => $st['mannschaft_nr'] . '. Mannschaft', 'gender' => [ 'M' => 'M', 'W' => 'F' ][ $d['g'] ] ?? 'X',
                    'agemin' => $min ? $jahr - ( $max ?: $min ) : -1, 'agemax' => $min ? $jahr - $min : -1, 'agetotalmin' => -1, 'agetotalmax' => -1 ], $rel );
                $ent = $neu( 'ENTRY', [ 'eventid' => self::event_id( $d ), 'entrytime' => self::zeit_lenex( $st['zeit'] ) ], $neu( 'ENTRIES', [], $r ) );
                // 9.40.3: Aufstellung (RELAYPOSITION number + athleteid)
                $rp = null;
                foreach ( $st['aufstellung'] as $pos => $asid ) {
                    if ( ! $asid || ! isset( $aid_von[ $asid ] ) ) continue;
                    if ( ! $rp ) $rp = $neu( 'RELAYPOSITIONS', [], $ent );
                    $neu( 'RELAYPOSITION', [ 'number' => $pos + 1, 'athleteid' => $aid_von[ $asid ] ], $rp );
                }
            }
        }
        return $x->saveXML();
    }
    /** Eindeutige Event-ID: Nummer, bei mehreren Läufen derselben Nummer mit Art. */
    private static function event_id( array $d ) { return (int) $d['nr'] * 10 + array_search( $d['art'], [ 'E', 'V', 'Z', 'F' ], true ); }

    // ═══════════════════════════════════════════════════════════════════
    //  DSV-Form 101 und 102 (Word-Originale)
    // ═══════════════════════════════════════════════════════════════════

    public static function form101( array $m ) {
        $c = $m['cfg']; $k = $m['kopf'];
        $doc = new LSV07I_Docx_Formular( LSV07I_DIR . self::VORLAGEN . 'DSV-Form-101-Meldebogen.docx' );
        $felder = $doc->felder();
        $text = array_values( array_filter( $felder, fn( $f ) => $f['typ'] === 'text' ) );
        $haken = array_values( array_filter( $felder, fn( $f ) => $f['typ'] === 'check' ) );
        if ( count( $text ) < 31 || count( $haken ) < 4 ) throw new RuntimeException( 'Die Vorlage DSV-Form 101 hat nicht die erwarteten Felder.' );
        $einzel = 0; foreach ( $m['schwimmer'] as $s ) $einzel += count( $s['starts'] );
        $staffel = count( $m['staffeln'] );
        $werte = [
            0 => ( $m['meta']['name'] ?? '' ) ?: $k['wettkampf_name'],
            1 => self::datum_de( $k['datum_von'] ), 2 => $k['datum_bis'] !== $k['datum_von'] ? self::datum_de( $k['datum_bis'] ) : '',
            3 => ( $m['meta']['ort'] ?? '' ) ?: $k['ort'],
            4 => $c['verein'], 5 => $c['kennzahl'], 6 => $c['lsv_kennziffer'],
            7 => $c['ap_name'], 8 => $c['ap_telefon'], 9 => $c['ap_email'], 10 => $c['ap_mobil'],
            11 => $c['ap_strasse'], 12 => trim( $c['ap_plz'] . ' ' . $c['ap_ort'] ),
            // Tabelle: Zeile „Einzelmeldungen Meldeliste“ und „Staffelmeldungen Meldeliste“
            19 => $einzel ? (string) $einzel : '', 23 => $staffel ? (string) $staffel : '',
        ];
        foreach ( $werte as $i => $v ) $doc->text( $text[ $i ], (string) $v );
        $doc->haken( $haken[2], $einzel > 0 );
        $doc->haken( $haken[3], $staffel > 0 );
        return $doc->speichern();
    }

    public static function form102( array $m ) {
        $c = $m['cfg']; $k = $m['kopf'];
        $doc = new LSV07I_Docx_Formular( LSV07I_DIR . self::VORLAGEN . 'DSV-Form-102-Meldeliste.docx' );
        $kopf = array_slice( array_values( array_filter( $doc->felder(), fn( $f ) => $f['typ'] === 'text' ) ), 0, 4 );
        $tbl = $doc->xp->query( '//w:body/w:tbl' )->item( 0 );
        if ( count( $kopf ) < 4 || ! $tbl ) throw new RuntimeException( 'Die Vorlage DSV-Form 102 hat nicht die erwarteten Felder.' );
        $veranst = ( $m['meta']['name'] ?? '' ) ?: $k['wettkampf_name'];
        $zeitraum = self::datum_de( $k['datum_von'] ) . ( $k['datum_bis'] !== $k['datum_von'] ? ' – ' . self::datum_de( $k['datum_bis'] ) : '' );
        foreach ( [ $veranst . ', ' . ( ( $m['meta']['ort'] ?? '' ) ?: $k['ort'] ) . ', ' . $zeitraum, $c['verein'], $c['kennzahl'], $c['lsv_kennziffer'] ] as $i => $v ) $doc->text( $kopf[ $i ], $v );

        /* 9.38.0: jede Zeile ist ein Start und vollständig ausgefüllt, die
           laufende Nummer steigt je Zeile (auch beim selben Namen).
           Spalten: lfd. Nr | Name, Vorname | Nat. | DSV-ID | m/w | Jg. | AK | WK | Strecke | Meldezeit */
        $zeilen = []; $lfd = 0;
        foreach ( $m['schwimmer'] as $s ) {
            foreach ( $s['starts'] as $st ) {
                $zeilen[] = [ ++$lfd, self::name( $s ), 'GER', $s['dsv_id'] !== '' ? $s['dsv_id'] : '0', $s['geschlecht'] ?: '–',
                              $s['jahrgang'] ?: '–', self::ak( $s['jahrgang'], $m['jahr'] ) ?: '–', $st['nr'], self::strecke_kurz( $st ), self::zeit_dsv( $st['zeit'] ) ];
            }
        }
        foreach ( $m['staffeln'] as $st ) {
            $g = $st['wk']['geschlecht'] ?? '';
            $kl = self::staffel_klasse( $st['wk'] ?? [] );
            $jg = $kl && $kl[1] ? ( $kl[2] && $kl[2] !== $kl[1] ? $kl[1] . '–' . $kl[2] : (string) $kl[1] ) : 'offen';
            $ak = $kl && $kl[1] ? ( $kl[2] && $kl[2] !== $kl[1] ? self::ak( $kl[2], $m['jahr'] ) . '–' . self::ak( $kl[1], $m['jahr'] ) : self::ak( $kl[1], $m['jahr'] ) ) : 'offen';
            $namen_st = [];
            foreach ( $st['aufstellung'] as $asid ) if ( $asid ) foreach ( $m['schwimmer'] as $sw ) if ( $sw['id'] === $asid ) $namen_st[] = $sw['nachname'] !== '' ? $sw['nachname'] : $sw['name_roh'];
            $zeilen[] = [ ++$lfd, $st['mannschaft_nr'] . '. Mannschaft' . ( $namen_st ? ' (' . implode( ', ', $namen_st ) . ')' : '' ), 'GER', '–', in_array( $g, [ 'M', 'W' ], true ) ? $g : 'X',
                          $jg, $ak, $st['nr'], self::strecke_kurz( $st ), self::zeit_dsv( $st['zeit'] ) ];
        }
        // Datenzeilen der Vorlage (je 10 Felder); fehlende werden angehängt
        $rows = array_values( array_filter( iterator_to_array( $doc->xp->query( 'w:tr', $tbl ) ),
            fn( $tr ) => count( $doc->felder( $tr ) ) >= 10 ) );
        if ( ! $rows ) throw new RuntimeException( 'Die Vorlage DSV-Form 102 hat keine Meldezeilen.' );
        while ( count( $rows ) < count( $zeilen ) ) {
            $letzte = end( $rows );
            $kopie = $letzte->cloneNode( true );
            $letzte->parentNode->insertBefore( $kopie, $letzte->nextSibling );
            $rows[] = $kopie;
        }
        foreach ( $zeilen as $i => $werte ) {
            $f = $doc->felder( $rows[ $i ] );
            foreach ( $werte as $j => $v ) $doc->text( $f[ $j ], (string) $v );
        }
        return $doc->speichern();
    }

    /** „100 B“, „4x50 F“ wie im Formular erklärt; sonst die gespeicherte Strecke. */
    public static function strecke_kurz( array $st ) {
        $d = $st['wk']['dsv'] ?? null;
        if ( $d && $d['tech'] !== 'X' && $d['meter'] > 0 ) {
            $t = ( $d['anz'] > 1 ? $d['anz'] . 'x' : '' ) . $d['meter'] . ' ' . $d['tech'];
            $aus = LSV07I_Dsv7::AUSUEBUNG[ $d['aus'] ] ?? '';
            return $aus !== '' ? $t . ' ' . $aus : $t;
        }
        if ( preg_match( '/^(\d+)([FRBSL])$/', $st['strecke'], $x ) ) return $x[1] . ' ' . $x[2];
        return $st['strecke'];
    }

    // ═══════════════════════════════════════════════════════════════════
    //  Hilfen
    // ═══════════════════════════════════════════════════════════════════

    /** Meldezeit „1:02,45“ / „32,1“ / „1:02.45“ → Hundertstel (0 = keine). */
    public static function zeit_hs( $t ) {
        $t = trim( (string) $t );
        if ( preg_match( '/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{2})$/', $t, $d ) ) return ( (int) $d[1] * 3600 + (int) $d[2] * 60 + (int) $d[3] ) * 100 + (int) $d[4];   // DSV-Format
        if ( ! preg_match( '/^(?:(\d{1,2}):)?(\d{1,2})[,.](\d{1,2})$/', $t, $x ) ) return 0;
        $hs = strlen( $x[3] ) === 1 ? (int) $x[3] * 10 : (int) $x[3];
        return ( (int) $x[1] * 60 + (int) $x[2] ) * 100 + $hs;
    }
    public static function zeit_dsv( $hs ) {
        $hs = (int) $hs;
        return sprintf( '%02d:%02d:%02d,%02d', intdiv( $hs, 360000 ), intdiv( $hs, 6000 ) % 60, intdiv( $hs, 100 ) % 60, $hs % 100 );
    }
    /* 9.38.1: ohne Meldezeit und ohne Bestzeit steht überall 0 im
       DSV-Zeitformat (Wunsch des Vereins) statt leer bzw. „NT“. */
    const OHNE_ZEIT = '00:00:00,00';
    public static function zeit_lenex( $hs ) {
        return str_replace( ',', '.', self::zeit_dsv( $hs ) );
    }
    public static function zeit_text( $hs ) {
        if ( ! $hs ) return '';
        $min = intdiv( $hs, 6000 ); $rest = $hs % 6000;
        return ( $min ? $min . ':' . sprintf( '%02d', intdiv( $rest, 100 ) ) : (string) intdiv( $rest, 100 ) ) . ',' . sprintf( '%02d', $rest % 100 );
    }
    public static function datum_de( $d ) {
        return preg_match( '/^(\d{4})-(\d\d)-(\d\d)/', (string) $d, $x ) ? "$x[3].$x[2].$x[1]" : '';
    }
    /** Text: keine Steuerzeichen, Leerraum zusammengefasst, gekürzt. */
    public static function zk( $t, $max = 100 ) {
        $t = preg_replace( '/[\x00-\x1F\x7F]+/u', ' ', (string) $t );
        $t = trim( preg_replace( '/\s+/u', ' ', (string) $t ) );
        return function_exists( 'mb_substr' ) ? mb_substr( $t, 0, $max ) : substr( $t, 0, $max );
    }
    /** ZIP im Speicher bauen (Zwischendatei wird sofort gelöscht). */
    /**
     * Excel-Tabelle zum Einlesen in EasyClub (Veranstaltung → Bearbeiten →
     * Import). Spalten (in EasyClub die Nummer eintragen; „Vor- und
     * Nachname“ und Startrecht = 0; Tabellenname „Meldung“; Daten beginnen
     * in Zeile 2; Aufhören, wenn Spalte 1 leer ist):
     *  1 Nachname · 2 Vorname · 3 Geburtstag · 4 Geschlecht · 5 DSV-Id ·
     *  6 Merker Staffel · 7 Wk-Nummer · 8 Meldezeit · 9 Jahrgang
     * Einzelstarts mit Merker Staffel N, Staffeln mit J. Meldezeit im
     * DSV-Format, ohne Zeit 00:00:00,00.
     */
    /* 9.42.3: nach der EasyClub-Hilfe (Meldungen importieren): Pflicht sind
       Nachname, Vorname, Jahrgang (hier aus dem Geburtstag), Wettkampfnummer
       und Meldezeit; Geschlecht m/w; Merker Staffel = J nur bei Staffeln.
       Die Spalte Jahrgang entfällt (in EasyClub „Jahrgang“ = 0), der
       Geburtstag steht als Text TT.MM.JJJJ wie im DSV-Standard. Alle Zellen
       sind Text, damit kein Leseweg Zahlen oder Datumswerte umdeutet. */
    const EASYCLUB_SPALTEN = [ 'Nachname', 'Vorname', 'Geburtstag', 'Geschlecht', 'DSV-Id', 'Merker Staffel', 'Wk-Nummer', 'Meldezeit', 'Jahrgang' ];
    /**
     * 9.43.0: auch Staffeln (EasyClub-Hilfe: das Wort „Mannschaft“ im
     * Namen und Merker Staffel = J). 9.46.0: Nachname „Mannschaft“, Vorname
     * die Nummer (fest je Wettkampf über alle Mannschaften), Geschlecht m/w/x,
     * Jahrgang = Staffeljahrgang (ein Jahrgang oder 0 = offen). Die neue
     * Spalte 9 „Jahrgang“ steht hinten, damit die Spalten 1–8 bleiben;
     * bei Schwimmern ist es das Geburtsjahr.
     */
    public static function easyclub_zeilen( array $m ) {
        $t = fn( $v ) => [ 'text' => (string) $v ];
        $z = [ self::EASYCLUB_SPALTEN ];
        $sw = []; foreach ( $m['schwimmer'] as $s ) $sw[ $s['id'] ] = $s;
        foreach ( $m['reihen'] as $r ) {
            $st = $r['start'];
            if ( $r['staffel'] ) {
                $g = strtoupper( (string) ( $st['wk']['geschlecht'] ?? '' ) );
                // 9.46.0: wie EasyClub es erwartet — Nachname „Mannschaft“, Vorname die Nummer
                $z[] = [ $t( 'Mannschaft' ), $t( $st['mannschaft_nr'] ), $t( '' ), $t( in_array( $g, [ 'M', 'W' ], true ) ? $g : 'X' ),
                         $t( '0' ), $t( 'J' ), $t( $st['nr'] ), $t( self::zeit_dsv( $st['zeit'] ) ), $t( self::easyclub_staffel_jg( $st ) ) ];
                continue;
            }
            $s = $sw[ $r['sid'] ] ?? null;
            if ( ! $s ) continue;
            $nn = $s['nachname'] !== '' ? $s['nachname'] : $s['name_roh'];
            $z[] = [ $t( $nn ), $t( $s['vorname'] ), $t( self::datum_de( $s['geburtsdatum'] ) ), $t( $s['geschlecht'] ),
                     $t( $s['dsv_id'] !== '' ? $s['dsv_id'] : '0' ), $t( 'N' ), $t( $st['nr'] ), $t( self::zeit_dsv( $st['zeit'] ) ),
                     $t( $s['geburtsdatum'] !== '' ? substr( $s['geburtsdatum'], 0, 4 ) : ( $s['jahrgang'] ?: '' ) ) ];
        }
        return $z;
    }
    /** Staffeln mit Jahrgangsbereich gehen als 0 (offen) — EasyClub kennt keinen Bereich. */
    private static function easyclub_hinweis( array $m ) {
        $nr = [];
        foreach ( $m['staffeln'] as $st ) {
            $kl = self::staffel_klasse( $st['wk'] ?? [] );
            if ( $kl && $kl[1] && $kl[2] && $kl[2] !== $kl[1] ) $nr[ $st['nr'] ] = true;
        }
        return $nr ? 'Staffel in Wettkampf ' . implode( ', ', array_keys( $nr ) ) . ': Jahrgangsbereich — in EasyClub als Jahrgang 0 (offen), dort bei Bedarf anpassen.' : '';
    }
    /** Staffeljahrgang für EasyClub: ein Jahrgang, sonst 0 (offen). */
    private static function easyclub_staffel_jg( array $st ) {
        $kl = self::staffel_klasse( $st['wk'] ?? [] );
        if ( $kl && $kl[1] && ( ! $kl[2] || $kl[2] === $kl[1] ) ) return (string) $kl[1];
        return '0';
    }
    /** 9.42.3: Was EasyClub sonst ablehnt (und den ganzen Import zurücknimmt). */
    private static function easyclub_luecken( array $m ) {
        $ohne_geb = []; $ohne_vn = []; $divers = [];
        foreach ( $m['schwimmer'] as $s ) {
            if ( ! $s['starts'] ) continue;
            $n = self::name( $s );
            if ( $s['geburtsdatum'] === '' ) $ohne_geb[] = $n;
            if ( trim( $s['vorname'] ) === '' || trim( $s['nachname'] ) === '' ) $ohne_vn[] = $n;
            if ( $s['geschlecht'] === 'D' ) $divers[] = $n;
        }
        $g = [];
        if ( $ohne_geb ) $g[] = 'Geburtsdatum fehlt (Admin → Personen) — EasyClub braucht es für den Jahrgang: ' . implode( ', ', $ohne_geb ) . '.';
        if ( $ohne_vn ) $g[] = 'Vor- und Nachname getrennt eintragen (Admin → Personen): ' . implode( ', ', $ohne_vn ) . '.';
        if ( $divers ) $g[] = 'EasyClub kennt beim Schwimmer nur m/w: ' . implode( ', ', $divers ) . '.';
        return $g;
    }
    public static function easyclub( array $m ) {
        return self::xlsx( self::easyclub_zeilen( $m ), 'Meldung' );
    }

    /**
     * Schlanker XLSX-Schreiber (eine Tabelle, Text als Inline-String,
     * reine Ganzzahlen als Zahl). Texte, die mit = + - @ beginnen, bekommen
     * ein ' davor — sonst rechnete Excel sie aus.
     */
    public static function xlsx( array $zeilen, $blatt = 'Tabelle1' ) {
        $x = fn( $t ) => htmlspecialchars( (string) $t, ENT_QUOTES | ENT_XML1, 'UTF-8' );
        $spalte = function ( $i ) { $s = ''; for ( $i++; $i > 0; $i = intdiv( $i - 1, 26 ) ) $s = chr( 65 + ( $i - 1 ) % 26 ) . $s; return $s; };
        $rows = '';
        foreach ( array_values( $zeilen ) as $r => $zeile ) {
            $rows .= '<row r="' . ( $r + 1 ) . '">';
            foreach ( array_values( $zeile ) as $c => $v ) {
                $ref = $spalte( $c ) . ( $r + 1 );
                // 9.42.1: Datum als Excel-Seriennummer (Tage seit 30.12.1899) mit Datumsformat
                if ( is_array( $v ) && isset( $v['datum'] ) && preg_match( '/^(\d{4})-(\d\d)-(\d\d)$/', (string) $v['datum'], $dm ) && checkdate( (int) $dm[2], (int) $dm[3], (int) $dm[1] ) ) {
                    $serie = intdiv( gmmktime( 0, 0, 0, (int) $dm[2], (int) $dm[3], (int) $dm[1] ), 86400 ) + 25569;
                    $rows .= '<c r="' . $ref . '" s="2"><v>' . $serie . '</v></c>';
                    continue;
                }
                // 9.42.3: erzwungener Text (auch reine Ziffern bleiben Text)
                if ( is_array( $v ) && array_key_exists( 'text', $v ) ) {
                    $t = (string) $v['text'];
                    if ( preg_match( '/^[=+\-@]/', $t ) ) $t = "'" . $t;
                    $rows .= '<c r="' . $ref . '" t="inlineStr"' . ( $r === 0 ? ' s="1"' : '' ) . '><is><t xml:space="preserve">' . $x( $t ) . '</t></is></c>';
                    continue;
                }
                if ( is_array( $v ) ) $v = '';
                if ( is_int( $v ) || ( is_string( $v ) && preg_match( '/^(0|[1-9]\d{0,8})$/', $v ) ) ) {
                    $rows .= '<c r="' . $ref . '"><v>' . (int) $v . '</v></c>';
                } else {
                    $t = (string) $v;
                    if ( preg_match( '/^[=+\-@]/', $t ) ) $t = "'" . $t;
                    $rows .= '<c r="' . $ref . '" t="inlineStr"' . ( $r === 0 ? ' s="1"' : '' ) . '><is><t xml:space="preserve">' . $x( $t ) . '</t></is></c>';
                }
            }
            $rows .= '</row>';
        }
        $ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
        $nr = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        return self::zip( [
            '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
            '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                . '<Relationship Id="rId1" Type="' . $nr . '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' . $ns . '" xmlns:r="' . $nr . '"><sheets><sheet name="' . $x( substr( $blatt, 0, 31 ) ) . '" sheetId="1" r:id="rId1"/></sheets></workbook>',
            'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                . '<Relationship Id="rId1" Type="' . $nr . '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' . $nr . '/styles" Target="styles.xml"/></Relationships>',
            'xl/styles.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' . $ns . '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
                . '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders>'
                // 9.42.1: vollständige Standard-Formatvorlage; Datum = eingebautes Format 14 (zeigt in deutschem Excel TT.MM.JJJJ, jedes Leseprogramm kennt es als Datum)
                . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
                . '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
                . '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
            'xl/worksheets/sheet1.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' . $ns . '"><sheetData>' . $rows . '</sheetData></worksheet>',
        ] );
    }

    public static function zip( array $dateien ) {
        if ( ! function_exists( 'wp_tempnam' ) ) require_once ABSPATH . 'wp-admin/includes/file.php';
        $tmp = wp_tempnam( 'lsv07i-export' );
        $z = new ZipArchive();
        if ( $z->open( $tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE ) !== true ) { @unlink( $tmp ); throw new RuntimeException( 'ZIP nicht erzeugbar.' ); }
        foreach ( $dateien as $name => $inhalt ) { $z->addFromString( $name, $inhalt ); $z->setCompressionName( $name, ZipArchive::CM_DEFLATE ); }
        $z->close();
        $b = (string) file_get_contents( $tmp );
        @unlink( $tmp );
        return $b;
    }
}
