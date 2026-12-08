<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * Browser-Speicher für den OneDrive-Betrieb.
 *
 * Warum. Ohne Zwischenspeicher auf dem Webserver lädt jede Anfrage ihre
 * Tabellen aus OneDrive. Der Browser darf sich Antworten darum merken —
 * verschlüsselt — und der Server sagt beim nächsten Mal nur noch
 * „unverändert", wenn sich an den Tabellen nichts geändert hat. Das kostet
 * eine einzige Sammelanfrage nach den Versionskennungen (eTags) statt
 * Herunterladen, Entschlüsseln und Aufbauen der Tabellen.
 *
 * Das Kennzeichen (Kopfzeile X-LSV07I-Stand) nennt die Tabellen, die die
 * Antwort gelesen hat, und einen Prüfwert über deren eTags; dazu einen
 * Prüfwert über alles andere, was die Antwort bestimmt: Aktion, Angaben,
 * Nutzer, Login-Sitzung, Rollen und Rechte, WordPress-Nutzerdaten, Version,
 * Tag. Es ist mit einem Server-Geheimnis signiert und gilt 15 Minuten.
 *
 * Nie zwischengespeichert wird eine Antwort, wenn die Anfrage etwas
 * geändert oder protokolliert hat (z. B. das Ansehen eines Attests): Ein
 * „unverändert" würde die Aktion überspringen — und damit den
 * Protokolleintrag. Ebenso keine Antwort mit Fehler oder Absage.
 *
 * Im Browser liegt alles AES-GCM-verschlüsselt (IndexedDB). Der Schlüssel
 * hängt an der Login-Sitzung, kommt mit der Seite und wird nie im Browser
 * abgelegt: Nach dem Abmelden (oder Ablauf der Sitzung) ist das Gespeicherte
 * nicht mehr lesbar und wird beim Abmelden ohnehin gelöscht.
 */
class LSV07I_OD_Browser {

    const FELD      = 'od_tag';
    const KOPF      = 'X-LSV07I-Stand';
    const WP_STAND  = 'lsv07i_od_wp_stand';
    const MAX_ALTER = 900;   // Sekunden

    /** Hat diese Anfrage mit „unverändert" geantwortet? Dann kein neues Kennzeichen. */
    private static $beantwortet = false;

    public static function init() {
        /* Nutzer, Rollen und Profile liegen in WordPress, nicht in OneDrive —
           ändern sie sich, gilt kein altes Kennzeichen mehr. */
        foreach ( [ 'profile_update', 'user_register', 'deleted_user', 'set_user_role', 'add_user_role', 'remove_user_role' ] as $h ) {
            add_action( $h, [ __CLASS__, 'wp_geaendert' ] );
        }
        if ( ! self::aktiv() ) return;
        add_action( 'admin_init', [ __CLASS__, 'pruefen' ], 1 );
        add_action( 'template_redirect', [ __CLASS__, 'nicht_zwischenspeichern' ] );
    }

    public static function aktiv() {
        return LSV07I_OD_Tabellen::modus() === 'onedrive' && LSV07I_OD_Graph::eingerichtet();
    }

    /** Bringt eine Anfrage ein Kennzeichen mit? (Dann wird erst geprüft, nicht vorgeladen.) */
    public static function mit_kennzeichen() {
        return wp_doing_ajax() && ! empty( $_POST[ self::FELD ] ) && is_string( $_POST[ self::FELD ] );
    }

    public static function wp_geaendert() {
        update_option( self::WP_STAND, wp_generate_password( 16, false ), false );
    }

    /** Die Seite mit dem Schlüssel darf in keinem Zwischenspeicher (Proxy, Seiten-Cache) landen. */
    public static function nicht_zwischenspeichern() {
        if ( ! is_user_logged_in() ) return;
        $post = get_post();
        if ( $post && has_shortcode( (string) $post->post_content, 'lsv07_intern' ) ) {
            nocache_headers();
            if ( ! defined( 'DONOTCACHEPAGE' ) ) define( 'DONOTCACHEPAGE', true );
        }
    }

    private static function geheim( $wofuer ) {
        return hash( 'sha256', wp_salt( 'auth' ) . '|lsv07i-od-browser|' . $wofuer, true );
    }

    private static function b64( $roh ) { return rtrim( strtr( base64_encode( $roh ), '+/', '-_' ), '=' ); }
    private static function unb64( $s ) {
        $r = base64_decode( strtr( $s, '-_', '+/' ), true );
        return $r === false ? null : $r;
    }

    /** Schlüssel für den Browser — je Login-Sitzung, nie gespeichert (wird bei Bedarf neu abgeleitet). */
    public static function browser_schluessel() {
        if ( ! self::aktiv() || ! is_user_logged_in() ) return '';
        $tok = wp_get_session_token();
        if ( ! is_string( $tok ) || $tok === '' ) return '';
        return self::b64( hash_hmac( 'sha256', get_current_user_id() . '|' . $tok, self::geheim( 'schluessel' ), true ) );
    }

    /** Alles außer den Tabellen, was die Antwort bestimmt. */
    private static function kontext( $aktion ) {
        $u = wp_get_current_user();
        $post = wp_unslash( $_POST );
        unset( $post['action'], $post['nonce'], $post[ self::FELD ] );
        ksort( $post );
        return hash( 'sha256', wp_json_encode( [
            $aktion, $post, (int) $u->ID, hash( 'sha256', (string) wp_get_session_token() ),
            array_values( (array) $u->roles ), (array) $u->allcaps,
            (string) get_option( self::WP_STAND, '' ), LSV07I_VERSION, wp_date( 'Y-m-d' ),
        ] ) );
    }

    private static function stand_hash( array $stand ) {
        ksort( $stand );
        return hash( 'sha256', wp_json_encode( $stand ) );
    }

    private static function signieren( array $d ) {
        $nutz = self::b64( wp_json_encode( $d ) );
        return $nutz . '.' . self::b64( hash_hmac( 'sha256', $nutz, self::geheim( 'kennzeichen' ), true ) );
    }

    private static function oeffnen( $tag ) {
        if ( strlen( $tag ) > 4000 || substr_count( $tag, '.' ) !== 1 ) return null;
        [ $nutz, $mac ] = explode( '.', $tag );
        $soll = self::b64( hash_hmac( 'sha256', $nutz, self::geheim( 'kennzeichen' ), true ) );
        if ( ! hash_equals( $soll, $mac ) ) return null;
        $j = self::unb64( $nutz );
        $d = $j === null ? null : json_decode( $j, true );
        if ( ! is_array( $d ) || ( $d['v'] ?? 0 ) !== 1 || ! is_array( $d['t'] ?? null ) || ! is_int( $d['z'] ?? null ) ) return null;
        foreach ( $d['t'] as $n ) if ( ! is_string( $n ) || ! LSV07I_OD_Tabellen::tabelle_erlaubt( $n ) ) return null;
        return $d;
    }

    private static function aktion() {
        $a = isset( $_REQUEST['action'] ) ? sanitize_key( (string) $_REQUEST['action'] ) : '';
        if ( strpos( $a, 'lsv07i_' ) !== 0 || strpos( $a, 'lsv07i_od_' ) === 0 ) return '';
        return $a;
    }

    /**
     * Vor der Aktion: Ist der Stand des Browsers noch aktuell? Dann
     * „unverändert" — sonst läuft die Aktion ganz normal.
     */
    public static function pruefen() {
        if ( ! self::mit_kennzeichen() ) return;
        $ok = false;
        try {
            $aktion = self::aktion();
            if ( $aktion === '' || ! is_user_logged_in() || ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) return;
            if ( get_option( LSV07I_OD_Umzug::WARTUNG ) ) return;
            $ok = self::gueltig( (string) wp_unslash( $_POST[ self::FELD ] ), $aktion );
        } finally {
            if ( ! $ok ) LSV07I_OD_Tabellen::vorladen_nachholen();
        }
        if ( ! $ok ) return;                 // Aktion läuft ganz normal
        self::$beantwortet = true;
        wp_send_json( [ 'success' => true, 'od_unveraendert' => true ] );
    }

    /** Gilt dieses Kennzeichen für diese Aktion, diesen Nutzer, diese Angaben und den jetzigen Stand? */
    public static function gueltig( $tag, $aktion ) {
        $d = self::oeffnen( $tag );
        if ( ! $d || time() - $d['z'] > self::MAX_ALTER || $d['z'] > time() + 60 ) return false;
        if ( ! hash_equals( (string) ( $d['k'] ?? '' ), self::kontext( $aktion ) ) ) return false;
        $stand = LSV07I_OD_Tabellen::stand_von( $d['t'] );
        return is_array( $stand ) && hash_equals( (string) ( $d['h'] ?? '' ), self::stand_hash( $stand ) );
    }

    /**
     * Am Ende einer reinen Lese-Anfrage: Kennzeichen für den Browser, oder ''.
     * $antwort ist die (gepufferte) Ausgabe.
     */
    public static function kennzeichen( $antwort ) {
        if ( self::$beantwortet || ! wp_doing_ajax() || http_response_code() !== 200 ) return '';
        $aktion = self::aktion();
        if ( $aktion === '' || ! is_user_logged_in() ) return '';
        if ( ! preg_match( '/^\s*\{"success":true[,}]/', (string) $antwort ) ) return '';
        $stand = LSV07I_OD_Tabellen::gelesen_stand();
        if ( ! $stand ) return '';
        return self::signieren( [ 'v' => 1, 't' => array_keys( $stand ), 'h' => self::stand_hash( $stand ), 'z' => time(), 'k' => self::kontext( $aktion ) ] );
    }
}
