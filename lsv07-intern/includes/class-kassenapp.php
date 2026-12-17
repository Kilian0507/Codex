<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * Kassen-App (9.36.0): Export der genehmigten Abrechnungen für die
 * Kassen-App auf dem Computer des Kassenwarts — als Datei, die der
 * Kassenwart selbst per E-Mail weiterschickt.
 *
 *  - Prüfschlüssel des Vereins (Ed25519): einmal erzeugt; der geheime
 *    Teil liegt verschlüsselt im Tresor. Der öffentliche Teil wird in der
 *    App bei der Einrichtung eingetragen — sie öffnet nur, was er
 *    unterschrieben hat.
 *  - App-Schlüssel (X25519): je Computer einer, hier hinterlegt. Jeder
 *    Export ist nur für diese Computer lesbar.
 *  - Exportiert wird, was genehmigt und noch nicht bezahlt ist — nie die
 *    eigene Abrechnung (Vier-Augen-Prinzip, wie bei „bezahlt").
 *  - „Bezahlt" tippt der Kassenwart danach hier an (wie bisher).
 */
class LSV07I_Kassenapp {

    const OPT_PRUEF = 'lsv07i_kassenapp_pruef';
    const OPT_APPS  = 'lsv07i_kassenapp_schluessel';
    const BINDUNG   = 'lsv07i_kassenapp_pruef';
    const BINDUNG_APPS = 'lsv07i_kassenapp_schluessel';
    const MAX_APPS  = 10;

    public static function init() {
        foreach ( [ 'info', 'schluessel_add', 'schluessel_del', 'export', 'liste_neu' ] as $a ) {
            add_action( 'wp_ajax_lsv07i_kassenapp_' . $a, [ __CLASS__, $a ] );
        }
    }

    /** Wer darf: Kassenrecht „bezahlt" oder Finanzwart (wie bei „bezahlt"). */
    private static function pruefen() {
        LSV07I_Access::check( 'verwaltung' );
        if ( ! ( LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_BEZAHLT ) || LSV07I_Access::is_finanzwart() ) ) {
            wp_send_json_error( [ 'message' => 'Für die Kassen-App fehlt die Berechtigung.' ], 403 );
        }
        /* Support-Ansicht: Kassendaten verlassen den Server nicht, und
           Schlüssel werden nicht angelegt (Schreiben in wp_options würde
           dort still verworfen). */
        if ( class_exists( 'LSV07I_Support' ) && LSV07I_Support::aktiv() ) {
            wp_send_json_error( [ 'message' => 'In der Support-Ansicht ist die Kassen-App gesperrt.', 'support' => 1 ], 403 );
        }
        if ( ! LSV07I_Kassenapp_Format::verfuegbar() ) {
            wp_send_json_error( [ 'message' => 'Auf dem Server fehlt die Verschlüsselung (PHP sodium und openssl). Bitte den Hoster fragen.' ] );
        }
        /* Der Unterschriftsschlüssel und die Liste der Computer liegen im
           Tresor. Liegt dessen Hauptschlüssel selbst in der Datenbank, wäre
           beides bei einem Datenbank-Leck offen — dann lieber gar nicht. */
        if ( ! in_array( LSV07I_Tresor::quelle(), [ 'konstante', 'datei' ], true ) ) {
            wp_send_json_error( [ 'message' => 'Die Kassen-App braucht einen Tresor-Schlüssel außerhalb der Datenbank (Schlüsseldatei oder LSV07I_SCHLUESSEL in wp-config.php). Bitte im Admin-Bereich unter „Tresor“ einrichten.', 'tresor' => 1 ] );
        }
    }

    private static function log( $aktion, $details, $erfolg = true ) {
        if ( ! class_exists( 'LSV07I_Log' ) ) return;
        LSV07I_Log::write( $aktion, [ 'bereich' => 'Kassen-App', 'details' => $details, 'erfolg' => $erfolg ] );
    }

    // ── Prüfschlüssel des Vereins ────────────────────────────────────────

    /** [pk, sk] — erzeugt beim ersten Mal; der geheime Teil nur verschlüsselt. */
    private static function pruefschluessel() {
        $o = get_option( self::OPT_PRUEF );
        if ( is_array( $o ) && ! empty( $o['pk'] ) && ! empty( $o['sk'] ) ) {
            $roh = base64_decode( $o['sk'], true );
            $sk  = $roh !== false ? LSV07I_Tresor::entschluesseln( $roh, self::BINDUNG ) : null;
            if ( $sk === null || strlen( $sk ) !== SODIUM_CRYPTO_SIGN_SECRETKEYBYTES ) {
                throw new RuntimeException( 'Der Prüfschlüssel lässt sich nicht mehr entschlüsseln (Tresor-Schlüssel geändert?).' );
            }
            // Nach einem Schlüsselwechsel im Tresor gleich neu einpacken
            if ( LSV07I_Tresor::braucht_umschluesseln( $roh ) ) {
                $neu = LSV07I_Tresor::verschluesseln( $sk, self::BINDUNG );
                if ( $neu !== null ) { $o['sk'] = base64_encode( $neu ); update_option( self::OPT_PRUEF, $o, false ); }
            }
            /* Der öffentliche Teil steckt im (geschützten) geheimen Teil —
               den gespeicherten pk nie ungeprüft glauben: Wer nur die
               Datenbank ändert, soll keinen fremden Prüfschlüssel anzeigen
               lassen können. */
            return [ sodium_crypto_sign_publickey_from_secretkey( $sk ), $sk ];
        }
        $kp = sodium_crypto_sign_keypair();
        $sk = sodium_crypto_sign_secretkey( $kp );
        $pk = sodium_crypto_sign_publickey( $kp );
        $enc = LSV07I_Tresor::verschluesseln( $sk, self::BINDUNG );
        if ( $enc === null ) throw new RuntimeException( 'Der Tresor ist nicht bereit – der Prüfschlüssel kann nicht sicher abgelegt werden.' );
        /* add_option legt nur an, wenn es die Option noch nicht gibt — zwei
           gleichzeitige erste Aufrufe erzeugen so nicht zwei Schlüssel. */
        if ( ! add_option( self::OPT_PRUEF, [ 'pk' => base64_encode( $pk ), 'sk' => base64_encode( $enc ), 'am' => current_time( 'mysql' ) ], '', false ) ) {
            sodium_memzero( $sk );
            wp_cache_delete( self::OPT_PRUEF, 'options' );
            return self::pruefschluessel();
        }
        self::log( 'kassenapp.pruefschluessel', 'Prüfschlüssel des Vereins erzeugt: ' . LSV07I_Kassenapp_Format::fingerabdruck( $pk ) );
        return [ $pk, $sk ];
    }

    /**
     * Die hinterlegten Computer — im Tresor verschlüsselt und damit auch
     * gegen Veränderung geschützt: Wer nur die Datenbank ändern kann, kann
     * keinen eigenen Computer einschmuggeln. Lässt sich die Liste nicht
     * prüfen, gibt es keinen Export (lieber zu als falsch).
     */
    private static function apps() {
        $o = get_option( self::OPT_APPS, '' );
        if ( $o === '' || $o === [] || $o === false ) return [];
        /* Unverschlüsselt (Stand 9.36.0, oder von außen in die Datenbank
           geschrieben) wird NICHT übernommen — sonst könnte so jemand einen
           eigenen Computer einschmuggeln. Dann: Liste zurücksetzen und die
           Computer neu hinterlegen. */
        if ( ! is_string( $o ) ) throw new RuntimeException( 'Die Liste der hinterlegten Computer muss neu angelegt werden (Sicherheitsumstellung bzw. Liste nicht geschützt). Bitte „Liste zurücksetzen“ und die Computer neu hinterlegen.' );
        $roh = base64_decode( (string) $o, true );
        $j   = $roh !== false ? LSV07I_Tresor::entschluesseln( $roh, self::BINDUNG_APPS ) : null;
        $l   = $j !== null ? json_decode( $j, true ) : null;
        if ( ! is_array( $l ) ) throw new RuntimeException( 'Die Liste der hinterlegten Computer ist verändert oder nicht lesbar. Bitte im Protokoll prüfen und die Computer neu hinterlegen.' );
        if ( LSV07I_Tresor::braucht_umschluesseln( $roh ) ) self::apps_speichern( $l );   // nach Schlüsselwechsel
        return array_values( $l );
    }
    private static function apps_speichern( array $l ) {
        $enc = LSV07I_Tresor::verschluesseln( wp_json_encode( array_values( $l ) ), self::BINDUNG_APPS );
        if ( $enc === null ) throw new RuntimeException( 'Der Tresor ist nicht bereit.' );
        update_option( self::OPT_APPS, base64_encode( $enc ), false );
    }
    /** apps() für Aufrufe: Fehler als Meldung statt Absturz. */
    private static function apps_oder_fehler() {
        try { return self::apps(); }
        catch ( RuntimeException $e ) { self::log( 'kassenapp.liste', $e->getMessage(), false ); wp_send_json_error( [ 'message' => $e->getMessage(), 'liste' => 1 ] ); }
    }

    /** Liste der Computer leeren (nur wenn sie nicht mehr lesbar/geschützt ist). */
    public static function liste_neu() {
        self::pruefen();
        try { self::apps(); wp_send_json_error( [ 'message' => 'Die Liste ist in Ordnung — einzelne Computer bitte einzeln entfernen.' ] ); }
        catch ( RuntimeException $e ) { /* weiter */ }
        delete_option( self::OPT_APPS );
        self::log( 'kassenapp.liste_neu', 'Liste der Computer zurückgesetzt (war nicht lesbar oder nicht geschützt)' );
        wp_send_json_success( [ 'message' => 'Zurückgesetzt. Bitte die Computer neu hinterlegen.' ] );
    }

    // ── Aufrufe ──────────────────────────────────────────────────────────

    /** Abrechnungen, die exportiert würden: genehmigt, offen, nicht archiviert, nicht die eigenen. */
    private static function offene() {
        global $wpdb;
        $p   = $wpdb->prefix;
        $uid = get_current_user_id();
        $ids = $wpdb->get_col( $wpdb->prepare(
            "SELECT a.id FROM {$p}lsv07i_abrechnung a
               JOIN {$p}lsv07i_trainer t ON t.id = a.trainer_id
              WHERE a.abr_status = 'genehmigt' AND COALESCE(a.bezahlt,0) = 0 AND COALESCE(a.archiviert,0) = 0
                AND ( t.wp_user_id IS NULL OR t.wp_user_id <> %d )
           ORDER BY a.jahr, a.quartal, a.id", $uid ) );
        $eigene = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT COUNT(*) FROM {$p}lsv07i_abrechnung a JOIN {$p}lsv07i_trainer t ON t.id = a.trainer_id
              WHERE a.abr_status = 'genehmigt' AND COALESCE(a.bezahlt,0) = 0 AND COALESCE(a.archiviert,0) = 0 AND t.wp_user_id = %d", $uid ) );
        return [ array_map( 'intval', (array) $ids ), $eigene ];
    }

    public static function info() {
        self::pruefen();
        try { [ $pk ] = self::pruefschluessel(); }
        catch ( RuntimeException $e ) { wp_send_json_error( [ 'message' => $e->getMessage() ] ); }
        [ $ids, $eigene ] = self::offene();
        $summe = 0.0;
        foreach ( $ids as $id ) { $a = LSV07I_Ajax_Abrechnung::load_abrechnung( $id ); $summe += (float) ( $a['gesamt'] ?? 0 ); }
        wp_send_json_success( [
            'pruef_code' => LSV07I_Kassenapp_Format::code( LSV07I_Kassenapp_Format::VEREIN_PRE, $pk ),
            'pruef_fp'   => LSV07I_Kassenapp_Format::fingerabdruck( $pk ),
            'apps'       => array_map( fn( $a ) => [ 'id' => $a['id'], 'name' => $a['name'], 'fp' => $a['fp'], 'am' => $a['am'] ], self::apps_oder_fehler() ),
            'anzahl'     => count( $ids ),
            'summe'      => round( $summe, 2 ),
            'eigene'     => $eigene,
        ] );
    }

    public static function schluessel_add() {
        self::pruefen();
        $name = trim( sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ) );
        $pk   = LSV07I_Kassenapp_Format::code_lesen( LSV07I_Kassenapp_Format::APP_PRE, wp_unslash( $_POST['code'] ?? '' ) );
        if ( $name === '' || mb_strlen( $name ) > 60 ) wp_send_json_error( [ 'message' => 'Bitte einen Namen für den Computer angeben (z. B. „Laptop Kassenwart“).' ] );
        if ( $pk === null ) wp_send_json_error( [ 'message' => 'Der App-Schlüssel ist ungültig. Bitte in der Kassen-App kopieren und vollständig einfügen (beginnt mit „KASSE1:“).' ] );
        $apps = self::apps_oder_fehler();
        foreach ( $apps as $a ) if ( hash_equals( $a['pk'], base64_encode( $pk ) ) ) wp_send_json_error( [ 'message' => 'Dieser Computer ist schon hinterlegt (' . $a['name'] . ').' ] );
        if ( count( $apps ) >= self::MAX_APPS ) wp_send_json_error( [ 'message' => 'Es sind schon ' . self::MAX_APPS . ' Computer hinterlegt. Bitte erst einen entfernen.' ] );
        $fp = LSV07I_Kassenapp_Format::fingerabdruck( $pk );
        $apps[] = [ 'id' => wp_generate_uuid4(), 'name' => $name, 'pk' => base64_encode( $pk ), 'fp' => $fp, 'am' => current_time( 'mysql' ) ];
        self::apps_speichern( $apps );
        self::log( 'kassenapp.schluessel_add', 'Computer „' . $name . '“ hinterlegt (' . $fp . ')' );
        wp_send_json_success( [ 'message' => 'Computer „' . $name . '“ hinterlegt. Fingerabdruck ' . $fp . ' – bitte mit der App vergleichen.' ] );
    }

    public static function schluessel_del() {
        self::pruefen();
        $id = sanitize_text_field( wp_unslash( $_POST['id'] ?? '' ) );
        $apps = self::apps_oder_fehler(); $rest = []; $weg = null;
        foreach ( $apps as $a ) { if ( $a['id'] === $id ) $weg = $a; else $rest[] = $a; }
        if ( ! $weg ) wp_send_json_error( [ 'message' => 'Nicht gefunden.' ], 404 );
        self::apps_speichern( $rest );
        self::log( 'kassenapp.schluessel_del', 'Computer „' . $weg['name'] . '“ entfernt (' . $weg['fp'] . ')' );
        wp_send_json_success( [ 'message' => 'Entfernt. Neue Exporte kann dieser Computer nicht mehr öffnen.' ] );
    }

    /** Eine Abrechnung für die App — nur, was die Kasse braucht. */
    private static function zeile( $id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $a = LSV07I_Ajax_Abrechnung::load_abrechnung( $id );
        if ( ! $a ) return null;
        $t  = $wpdb->get_row( $wpdb->prepare( "SELECT name, wp_user_id FROM {$p}lsv07i_trainer WHERE id = %d", (int) $a['trainer_id'] ), ARRAY_A ) ?: [];
        $sd = $wpdb->get_row( $wpdb->prepare( "SELECT iban, bic, empfaenger_name FROM {$p}lsv07i_trainer_stammdaten WHERE trainer_id = %d", (int) $a['trainer_id'] ), ARRAY_A ) ?: [];
        /* Datensparsam (9.36.1): keine E-Mail, keine Anschrift. Für den
           IBAN-Vergleich in der App reicht ein Kürzel je Person — gleich für
           alle Profile desselben Kontos, ohne Rückschluss auf Konto-Nummern. */
        $wer    = ! empty( $t['wp_user_id'] ) ? 'u' . (int) $t['wp_user_id'] : 't' . (int) $a['trainer_id'];
        $person = substr( hash_hmac( 'sha256', 'kassenapp-person|' . $wer, wp_salt( 'auth' ) ), 0, 32 );
        $z = fn( $v ) => round( (float) $v, 2 );
        $ohne_geloescht = fn( $l ) => array_values( array_filter( (array) $l, fn( $r ) => empty( $r['manuell_geloescht'] ) ) );
        return [
            'id'      => 'A' . (int) $a['id'],
            'art'     => $a['bereich'] === 'sonder' ? 'sonder' : 'quartal',
            'bereich' => (string) $a['bereich'],
            'quartal' => (string) $a['quartal'],
            'jahr'    => (int) $a['jahr'],
            'trainer' => [ 'name' => (string) ( $t['name'] ?? $a['trainer_name'] ?? '' ), 'person' => $person ],
            'zahlung' => [
                'empfaenger' => (string) ( ( $sd['empfaenger_name'] ?? '' ) ?: ( $t['name'] ?? '' ) ),
                'iban'       => strtoupper( preg_replace( '/\s+/', '', (string) ( $sd['iban'] ?? '' ) ) ),
                'bic'        => strtoupper( preg_replace( '/\s+/', '', (string) ( $sd['bic'] ?? '' ) ) ),
            ],
            'stundensatz' => $z( $a['stundensatz'] ?? 0 ),
            'summen' => [
                'training_stunden'     => $z( $a['training_stunden'] ?? 0 ),
                'training_betrag'      => $z( $a['training_betrag'] ?? 0 ),
                'vorbereitung_stunden' => $z( $a['vorbereitung_stunden'] ?? 0 ),
                'vorbereitung_betrag'  => $z( $a['vorbereitung_betrag'] ?? 0 ),
                'wettkampf_betrag'     => $z( $a['wettkampf_betrag'] ?? 0 ),
                'km_betrag'            => $z( $a['km_betrag'] ?? 0 ),
                'sonder_stunden'       => $z( $a['sonder_stunden'] ?? 0 ),
                'sonder_betrag'        => $z( $a['sonder_betrag'] ?? 0 ),
                'gesamt'               => $z( $a['gesamt'] ?? 0 ),
                // Weicht die Rechnung aus den Zeilen vom festgeschriebenen
                // Betrag ab, zeigt die App das an (gezahlt wird „gesamt").
                'gesamt_gerechnet'     => $z( $a['gesamt_gerechnet'] ?? ( $a['gesamt'] ?? 0 ) ),
            ],
            'posten' => [
                'training'  => array_map( fn( $r ) => [ 'datum' => $r['datum'], 'mannschaft' => (string) ( $r['mannschaft_name'] ?? '' ), 'stunden' => $z( $r['stunden'] ?? 0 ), 'vorbereitung' => (int) ( $r['vorbereitung_aktiv'] ?? 0 ) ], $ohne_geloescht( $a['trainingstage'] ?? [] ) ),
                'wettkampf' => array_map( fn( $r ) => [ 'datum' => $r['datum'], 'name' => (string) ( $r['name'] ?? '' ), 'abschnitte' => (int) ( $r['abschnitte'] ?? 0 ), 'betrag' => $z( $r['betrag'] ?? 0 ) ], $ohne_geloescht( $a['wettkampf'] ?? [] ) ),
                'km'        => array_map( fn( $r ) => [ 'datum' => $r['datum'], 'beschreibung' => (string) ( $r['beschreibung'] ?? '' ), 'km' => $z( $r['km'] ?? 0 ), 'tage' => (int) ( $r['tage'] ?? 1 ), 'betrag' => $z( $r['betrag'] ?? 0 ) ], (array) ( $a['kilometer'] ?? [] ) ),
                'sonder'    => array_map( fn( $r ) => [ 'datum' => $r['datum'], 'beschreibung' => (string) ( $r['beschreibung'] ?? '' ), 'stunden' => $z( $r['stunden'] ?? 0 ) ], $ohne_geloescht( $a['sonder'] ?? [] ) ),
            ],
            'eingereicht_am' => (string) ( $a['eingereicht_am'] ?? '' ),
            'genehmigt_am'   => (string) ( $a['genehmigt_am'] ?? '' ),
            'kommentar'      => (string) ( $a['kommentar'] ?? '' ),
        ];
    }

    public static function export() {
        self::pruefen();
        $apps = self::apps_oder_fehler();
        if ( ! $apps ) wp_send_json_error( [ 'message' => 'Es ist noch kein Computer mit der Kassen-App hinterlegt.' ] );
        [ $ids ] = self::offene();
        if ( ! $ids ) wp_send_json_error( [ 'message' => 'Es gibt keine genehmigten, offenen Abrechnungen.' ] );
        try {
            [ , $sk ] = self::pruefschluessel();
            $liste = array_values( array_filter( array_map( [ __CLASS__, 'zeile' ], $ids ) ) );
            $summe = round( array_sum( array_map( fn( $z ) => $z['summen']['gesamt'], $liste ) ), 2 );
            $u = wp_get_current_user();
            $inhalt = [
                'typ'          => 'abrechnungen',
                'export_id'    => wp_generate_uuid4(),
                'quelle'       => substr( hash( 'sha256', home_url() ), 0, 12 ),
                'verein'       => get_bloginfo( 'name' ),
                'exportiert_von' => $u ? ( $u->display_name ?: $u->user_login ) : '',
                'erstellt'     => current_time( 'c' ),
                'abrechnungen' => $liste,
            ];
            $text = LSV07I_Kassenapp_Format::bauen( $inhalt, array_map( fn( $a ) => base64_decode( $a['pk'] ), $apps ), $sk, get_bloginfo( 'name' ) );
            sodium_memzero( $sk );
        } catch ( Throwable $e ) {
            self::log( 'kassenapp.export', 'Fehler: ' . $e->getMessage(), false );
            wp_send_json_error( [ 'message' => 'Export fehlgeschlagen: ' . $e->getMessage() ] );
        }
        self::log( 'kassenapp.export', count( $liste ) . ' Abrechnungen, ' . number_format( $summe, 2, ',', '.' ) . ' € · für ' . implode( ', ', array_map( fn( $a ) => $a['name'] . ' (' . $a['fp'] . ')', $apps ) ) . ' · ' . implode( ' ', array_column( $liste, 'id' ) ) );
        wp_send_json_success( [
            'dateiname' => 'LSV07-Kasse-' . current_time( 'Y-m-d-Hi' ) . '.lsv07kasse',
            'inhalt'    => $text,
            'anzahl'    => count( $liste ),
            'summe'     => $summe,
        ] );
    }
}
