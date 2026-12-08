<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Ajax_Backup (seit 9.28.0)
 * --------------------------------
 * Endpunkte für Sicherung und Wiederherstellung. Alles hier:
 *   - nur WordPress-Administration (Admin des Bereichs UND manage_options),
 *   - Export, Prüfen und Wiederherstellen nur nach erneuter Eingabe des
 *     eigenen WordPress-Passworts (höchstens 5 Fehlversuche je Viertelstunde,
 *     falsche Backup-Passwörter zählen mit),
 *   - jeder Schritt steht im Protokoll.
 *
 * Ablauf Export: exportieren() schreibt die verschlüsselte Datei in den
 * gesperrten Ordner und gibt ein Einmal-Kennzeichen zurück; download()
 * liefert sie EINMAL aus und löscht sie danach.
 *
 * Ablauf Wiederherstellen: upload() nimmt die Datei in Teilen an (1 MB, so
 * passt es zu jeder PHP-Grenze), pruefen() prüft sie ganz, erst danach
 * nimmt wiederherstellen() sie — mit dem Wort „WIEDERHERSTELLEN".
 */
class LSV07I_Ajax_Backup {

    const FEHL_MAX   = 5;
    const TEIL_MAX   = 2097152;        // höchstens 2 MB je Teil
    const DATEI_MAX  = 4294967296;     // höchstens 4 GB je Upload
    const WORT       = 'WIEDERHERSTELLEN';

    public static function init() {
        foreach ( [ 'export', 'download', 'upload', 'pruefen', 'wiederherstellen', 'liste', 'loeschen' ] as $a ) {
            add_action( 'wp_ajax_lsv07i_backup_' . $a, [ __CLASS__, $a ] );
        }
        add_action( 'lsv07i_backup_aufraeumen', [ 'LSV07I_Backup', 'aufraeumen' ] );
        if ( ! wp_next_scheduled( 'lsv07i_backup_aufraeumen' ) ) {
            wp_schedule_event( time() + HOUR_IN_SECONDS, 'hourly', 'lsv07i_backup_aufraeumen' );
        }
    }

    // ── Rechte ───────────────────────────────────────────────────────────

    private static function nur_admin() {
        LSV07I_Access::check( 'admin' );
        if ( ! current_user_can( 'manage_options' ) || ! LSV07I_Access::is_admin_raw() ) {
            wp_send_json_error( [ 'message' => 'Sicherungen gibt es nur für die WordPress-Administration.' ], 403 );
        }
    }

    private static function fehl_key() { return 'lsv07i_backup_fehl_' . get_current_user_id(); }

    private static function fehlversuch() {
        $k = self::fehl_key();
        set_transient( $k, (int) get_transient( $k ) + 1, 15 * MINUTE_IN_SECONDS );
    }

    /** Eigenes WordPress-Passwort erneut prüfen — mit Sperre nach 5 Fehlversuchen. */
    private static function passwort_pruefen() {
        if ( (int) get_transient( self::fehl_key() ) >= self::FEHL_MAX ) {
            wp_send_json_error( [ 'message' => 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' ], 429 );
        }
        $uid  = get_current_user_id();
        $user = get_userdata( $uid );
        $pw   = (string) wp_unslash( $_POST['wp_passwort'] ?? '' );
        if ( ! $user || $pw === '' || ! wp_check_password( $pw, $user->user_pass, $uid ) ) {
            self::fehlversuch();
            wp_send_json_error( [ 'message' => 'Dein WordPress-Passwort stimmt nicht.' ], 403 );
        }
    }

    private static function backup_pw() { return (string) wp_unslash( $_POST['passwort'] ?? '' ); }

    private static function log( $aktion, $details ) {
        if ( class_exists( 'LSV07I_Log' ) ) LSV07I_Log::write( $aktion, [ 'bereich' => 'System', 'details' => $details ] );
    }

    private static function kennzeichen( $roh ) {
        $roh = (string) $roh;
        return preg_match( '/^[0-9a-f]{32}$/', $roh ) ? $roh : '';
    }

    // ── Export ───────────────────────────────────────────────────────────

    public static function export() {
        self::nur_admin();
        self::passwort_pruefen();
        $pw = self::backup_pw();
        if ( strlen( $pw ) < LSV07I_Backup::PW_MIN ) wp_send_json_error( [ 'message' => 'Das Backup-Passwort braucht mindestens ' . LSV07I_Backup::PW_MIN . ' Zeichen.' ] );
        if ( ! hash_equals( $pw, (string) wp_unslash( $_POST['passwort2'] ?? '' ) ) ) wp_send_json_error( [ 'message' => 'Die beiden Backup-Passwörter stimmen nicht überein.' ] );
        LSV07I_Backup::aufraeumen();
        $id   = bin2hex( random_bytes( 16 ) );
        $pfad = LSV07I_Backup::ordner() . '/export-' . $id . '.' . LSV07I_Backup::ENDUNG;
        $sum  = LSV07I_Backup::exportieren( $pfad, $pw, 'export' );
        if ( is_wp_error( $sum ) ) wp_send_json_error( [ 'message' => $sum->get_error_message() ] );
        set_transient( 'lsv07i_backup_dl_' . $id, [ 'uid' => get_current_user_id(), 'pfad' => $pfad ], 30 * MINUTE_IN_SECONDS );
        self::log( 'backup.export', $sum['tabellen'] . ' Tabellen, ' . $sum['zeilen'] . ' Zeilen, ' . $sum['dateien'] . ' Dateien' );
        unset( $sum['je_tabelle'] );
        wp_send_json_success( [ 'id' => $id, 'zusammenfassung' => $sum ] );
    }

    /**
     * Datei ausliefern: ein frischer Export (id, einmal, danach gelöscht)
     * oder eine Sicherung vor einer Wiederherstellung (datei, bleibt liegen).
     */
    public static function download() {
        if ( ! is_user_logged_in() || ! wp_verify_nonce( (string) ( $_REQUEST['nonce'] ?? '' ), 'lsv07i_nonce' )
             || ! current_user_can( 'manage_options' ) || ! LSV07I_Access::is_admin_raw() ) {
            status_header( 403 ); echo 'Keine Berechtigung.'; exit;
        }
        $id = self::kennzeichen( $_REQUEST['id'] ?? '' );
        $name = (string) ( $_REQUEST['datei'] ?? '' );
        $loeschen = false;
        if ( $id ) {
            $t = get_transient( 'lsv07i_backup_dl_' . $id );
            if ( ! is_array( $t ) || (int) $t['uid'] !== get_current_user_id() || ! is_file( $t['pfad'] ) ) { status_header( 404 ); echo 'Dieser Download ist abgelaufen oder wurde schon geladen.'; exit; }
            delete_transient( 'lsv07i_backup_dl_' . $id );
            $pfad = $t['pfad']; $loeschen = true;
            $dl_name = 'lsv07-intern-backup-' . current_time( 'Y-m-d-His' ) . '.' . LSV07I_Backup::ENDUNG;
        } elseif ( LSV07I_Backup::vor_name_erlaubt( $name ) && is_file( LSV07I_Backup::ordner() . '/' . $name ) ) {
            $pfad = LSV07I_Backup::ordner() . '/' . $name;
            $dl_name = 'lsv07-intern-' . $name;
        } else {
            status_header( 404 ); echo 'Datei nicht gefunden.'; exit;
        }
        self::log( 'backup.download', basename( $dl_name ) );
        nocache_headers();
        header( 'Content-Type: application/octet-stream' );
        header( 'Content-Disposition: attachment; filename="' . $dl_name . '"' );
        header( 'Content-Length: ' . filesize( $pfad ) );
        header( 'X-Content-Type-Options: nosniff' );
        while ( ob_get_level() ) ob_end_clean();
        $fh = fopen( $pfad, 'rb' );
        while ( ! feof( $fh ) ) { echo fread( $fh, 1048576 ); flush(); }
        fclose( $fh );
        if ( $loeschen ) @unlink( $pfad );
        exit;
    }

    // ── Hochladen in Teilen ──────────────────────────────────────────────

    public static function upload() {
        self::nur_admin();
        $id    = self::kennzeichen( $_POST['upload_id'] ?? '' );
        $index = absint( $_POST['index'] ?? 0 );
        $total = absint( $_POST['total'] ?? 0 );
        if ( $total < 1 || $total > (int) ( self::DATEI_MAX / 1048576 ) || $index >= $total ) wp_send_json_error( [ 'message' => 'Ungültiger Teil.' ] );
        if ( empty( $_FILES['teil']['tmp_name'] ) || ( ! is_uploaded_file( $_FILES['teil']['tmp_name'] ) && ! ( defined( 'LSV07I_PRUEFSTAND' ) && LSV07I_PRUEFSTAND ) ) ) {
            wp_send_json_error( [ 'message' => 'Teil fehlt (Upload-Grenze des Servers?).' ] );
        }
        $groesse = (int) $_FILES['teil']['size'];
        if ( $groesse < 1 || $groesse > self::TEIL_MAX ) wp_send_json_error( [ 'message' => 'Teil zu groß.' ] );
        if ( $index === 0 ) {
            LSV07I_Backup::aufraeumen();
            $id = bin2hex( random_bytes( 16 ) );
            $stand = [ 'uid' => get_current_user_id(), 'naechster' => 0, 'total' => $total, 'bytes' => 0 ];
        } else {
            $stand = $id ? get_transient( 'lsv07i_backup_up_' . $id ) : null;
            if ( ! is_array( $stand ) || (int) $stand['uid'] !== get_current_user_id() ) wp_send_json_error( [ 'message' => 'Upload abgelaufen. Bitte neu beginnen.' ] );
            if ( $index !== (int) $stand['naechster'] || $total !== (int) $stand['total'] ) wp_send_json_error( [ 'message' => 'Teile in falscher Reihenfolge. Bitte neu beginnen.' ] );
        }
        if ( $stand['bytes'] + $groesse > self::DATEI_MAX ) wp_send_json_error( [ 'message' => 'Die Datei ist zu groß.' ] );
        $pfad = LSV07I_Backup::ordner() . '/upload-' . $id . '.part';
        $in = fopen( $_FILES['teil']['tmp_name'], 'rb' );
        $out = fopen( $pfad, $index === 0 ? 'wb' : 'ab' );
        if ( ! $in || ! $out ) wp_send_json_error( [ 'message' => 'Teil konnte nicht gespeichert werden.' ] );
        $n = stream_copy_to_stream( $in, $out );
        fclose( $in ); fclose( $out );
        if ( $n !== $groesse ) wp_send_json_error( [ 'message' => 'Teil konnte nicht gespeichert werden (Speicherplatz?).' ] );
        $stand['naechster'] = $index + 1; $stand['bytes'] += $n;
        set_transient( 'lsv07i_backup_up_' . $id, $stand, 2 * HOUR_IN_SECONDS );
        wp_send_json_success( [ 'upload_id' => $id, 'fertig' => $stand['naechster'] === $stand['total'], 'bytes' => $stand['bytes'] ] );
    }

    /** Fertig hochgeladene Datei des Nutzers, oder Abbruch. */
    private static function hochgeladen() {
        $id = self::kennzeichen( $_POST['upload_id'] ?? '' );
        $stand = $id ? get_transient( 'lsv07i_backup_up_' . $id ) : null;
        if ( ! is_array( $stand ) || (int) $stand['uid'] !== get_current_user_id() || (int) $stand['naechster'] !== (int) $stand['total'] ) {
            wp_send_json_error( [ 'message' => 'Keine vollständig hochgeladene Sicherung gefunden. Bitte die Datei erneut wählen.' ] );
        }
        $pfad = LSV07I_Backup::ordner() . '/upload-' . $id . '.part';
        if ( ! is_file( $pfad ) ) wp_send_json_error( [ 'message' => 'Die hochgeladene Datei ist nicht mehr da. Bitte erneut wählen.' ] );
        return [ $id, $pfad ];
    }

    // ── Prüfen und wiederherstellen ──────────────────────────────────────

    public static function pruefen() {
        self::nur_admin();
        self::passwort_pruefen();
        [ $id, $pfad ] = self::hochgeladen();
        $erg = LSV07I_Backup::pruefen( $pfad, self::backup_pw() );
        if ( is_wp_error( $erg ) ) {
            if ( $erg->get_error_code() === 'passwort' ) self::fehlversuch();
            self::log( 'backup.pruefen_fehler', $erg->get_error_message() );
            wp_send_json_error( [ 'message' => $erg->get_error_message() ] );
        }
        set_transient( 'lsv07i_backup_ok_' . $id, [ 'uid' => get_current_user_id(), 'hash' => hash_file( 'sha256', $pfad ) ], 30 * MINUTE_IN_SECONDS );
        self::log( 'backup.geprueft', 'Stand vom ' . ( $erg['kopf']['erstellt'] ?? '?' ) );
        unset( $erg['optionen_namen'] );
        wp_send_json_success( $erg );
    }

    public static function wiederherstellen() {
        self::nur_admin();
        if ( (string) wp_unslash( $_POST['bestaetigung'] ?? '' ) !== self::WORT ) {
            wp_send_json_error( [ 'message' => 'Zur Bestätigung bitte „' . self::WORT . '" eintippen.' ] );
        }
        self::passwort_pruefen();
        [ $id, $pfad ] = self::hochgeladen();
        $ok = get_transient( 'lsv07i_backup_ok_' . $id );
        if ( ! is_array( $ok ) || (int) $ok['uid'] !== get_current_user_id() || ! hash_equals( (string) $ok['hash'], hash_file( 'sha256', $pfad ) ) ) {
            wp_send_json_error( [ 'message' => 'Bitte die Sicherung zuerst prüfen.' ] );
        }
        $erg = LSV07I_Backup::wiederherstellen( $pfad, self::backup_pw() );
        if ( is_wp_error( $erg ) ) {
            if ( $erg->get_error_code() === 'passwort' ) self::fehlversuch();
            self::log( 'backup.wiederherstellen_fehler', $erg->get_error_message() );
            wp_send_json_error( [ 'message' => $erg->get_error_message() ] );
        }
        delete_transient( 'lsv07i_backup_ok_' . $id );
        delete_transient( 'lsv07i_backup_up_' . $id );
        @unlink( $pfad );
        unset( $erg['pruef']['optionen_namen'] );
        wp_send_json_success( $erg );
    }

    // ── Sicherungen vor einer Wiederherstellung ──────────────────────────

    public static function liste() {
        self::nur_admin();
        LSV07I_Backup::aufraeumen();
        wp_send_json_success( [ 'dateien' => LSV07I_Backup::vor_liste(), 'kann' => LSV07I_Backup::kann(), 'pw_min' => LSV07I_Backup::PW_MIN ] );
    }

    public static function loeschen() {
        self::nur_admin();
        $name = (string) ( $_POST['datei'] ?? '' );
        if ( ! LSV07I_Backup::vor_name_erlaubt( $name ) ) wp_send_json_error( [ 'message' => 'Unbekannte Datei.' ] );
        @unlink( LSV07I_Backup::ordner() . '/' . $name );
        self::log( 'backup.geloescht', $name );
        wp_send_json_success( [ 'dateien' => LSV07I_Backup::vor_liste() ] );
    }
}
