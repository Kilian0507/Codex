<?php
/**
 * Plugin Name: LSV07 Wettkämpfe (aus Microsoft 365)
 * Description: Öffentliche Wettkampf-Übersicht [lsv07_wettkaempfe] mit den Daten der LSV07-Power-App. Liest ausschließlich die Liste „Wettkaempfe“ und die Bibliothek „Dokumente“ der Site „LSV07 Öffentlich“ (Microsoft Graph, Recht Sites.Selected — nur diese eine Site, nur lesen).
 * Version:     1.0.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Author:      LSV07
 * License:     GPL-2.0-or-later
 * Text Domain: lsv07-wettkaempfe
 */
if ( ! defined( 'ABSPATH' ) ) exit;

define( 'LSV07WK_VERSION', '1.0.0' );

/**
 * Datenschutz und Sicherheit
 *  - Auf der öffentlichen Site liegen nur freigegebene Wettkämpfe: Name, Ort, Zeitraum, Meldeschluss,
 *    Mannschaftsnamen, Links und Dokumente. Keine Personendaten. Der Ablauf in Power Automate spiegelt
 *    nur Freigegebenes; wird die Freigabe zurückgezogen, verschwindet der Eintrag.
 *  - Die App-Registrierung darf nur diese eine Site lesen (Sites.Selected + Lesefreigabe auf die Site).
 *  - Das Client-Geheimnis wird verschlüsselt gespeichert (AES-256-GCM, Schlüssel aus den WordPress-Salts)
 *    und nie wieder angezeigt.
 *  - Dokumente werden über einen eigenen Endpunkt ausgeliefert, der vorher prüft, dass die Datei zu
 *    einem gerade veröffentlichten Wettkampf gehört. Direkte Pfade auf SharePoint gibt es nicht.
 *  - Alles wird zwischengespeichert (Standard 15 Minuten); die Seite fragt Microsoft nicht bei jedem Aufruf.
 */
final class LSV07WK {
    const OPT        = 'lsv07wk_einstellungen';
    const GEHEIM     = 'lsv07wk_geheimnis';
    const SHORTCODE  = 'lsv07_wettkaempfe';
    const GRAPH      = 'https://graph.microsoft.com/v1.0';
    const MAX_DATEI  = 26214400;   // 25 MB
    const TYPEN      = [ 'ausschreibung' => 'Ausschreibung', 'meldeergebnis' => 'Meldeergebnis', 'protokoll' => 'Protokoll', 'sonstiges' => 'Dokument' ];

    public static function init() {
        // Nach dem internen Bereich registrieren: Ist dieses Plugin aktiv, kommt die Seite aus Microsoft 365.
        add_action( 'init', function () {
            remove_shortcode( self::SHORTCODE );
            add_shortcode( self::SHORTCODE, [ __CLASS__, 'render' ] );
        }, 20 );
        add_action( 'wp_enqueue_scripts', [ __CLASS__, 'css' ] );
        add_action( 'rest_api_init', [ __CLASS__, 'route' ] );
        add_action( 'admin_menu', [ __CLASS__, 'menue' ] );
        add_action( 'admin_post_lsv07wk_speichern', [ __CLASS__, 'speichern' ] );
        add_action( 'admin_post_lsv07wk_test', [ __CLASS__, 'test' ] );
    }

    // ── Einstellungen ──────────────────────────────────────────────────
    public static function e( $k, $standard = '' ) {
        $o = get_option( self::OPT, [] );
        return isset( $o[ $k ] ) && $o[ $k ] !== '' ? $o[ $k ] : $standard;
    }

    private static function schluessel() {
        $salz = ( defined( 'AUTH_KEY' ) ? AUTH_KEY : '' ) . ( defined( 'SECURE_AUTH_KEY' ) ? SECURE_AUTH_KEY : '' ) . ( defined( 'LOGGED_IN_SALT' ) ? LOGGED_IN_SALT : '' );
        return hash( 'sha256', 'lsv07wk|' . $salz, true );
    }

    private static function geheim_setzen( $klar ) {
        $iv  = random_bytes( 12 );
        $tag = '';
        $ct  = openssl_encrypt( $klar, 'aes-256-gcm', self::schluessel(), OPENSSL_RAW_DATA, $iv, $tag, 'lsv07wk' );
        update_option( self::GEHEIM, base64_encode( $iv . $tag . $ct ), false );
    }

    private static function geheim() {
        $roh = base64_decode( (string) get_option( self::GEHEIM, '' ), true );
        if ( ! $roh || strlen( $roh ) < 29 ) return '';
        $klar = openssl_decrypt( substr( $roh, 28 ), 'aes-256-gcm', self::schluessel(), OPENSSL_RAW_DATA, substr( $roh, 0, 12 ), substr( $roh, 12, 16 ), 'lsv07wk' );
        return $klar === false ? '' : $klar;
    }

    public static function menue() {
        add_options_page( 'LSV07 Wettkämpfe', 'LSV07 Wettkämpfe', 'manage_options', 'lsv07wk', [ __CLASS__, 'seite' ] );
    }

    public static function seite() {
        if ( ! current_user_can( 'manage_options' ) ) return;
        $hinweis = isset( $_GET['lsv07wk'] ) ? sanitize_key( $_GET['lsv07wk'] ) : '';
        $texte = [ 'gespeichert' => 'Gespeichert.', 'ok' => 'Verbindung in Ordnung — Liste gelesen.', 'fehler' => 'Verbindung fehlgeschlagen: ' . esc_html( (string) get_transient( 'lsv07wk_testfehler' ) ) ];
        ?>
        <div class="wrap">
            <h1>LSV07 Wettkämpfe aus Microsoft 365</h1>
            <?php if ( isset( $texte[ $hinweis ] ) ): ?><div class="notice notice-<?php echo $hinweis === 'fehler' ? 'error' : 'success'; ?>"><p><?php echo $texte[ $hinweis ]; // bereits escaped ?></p></div><?php endif; ?>
            <p>Die Seite mit dem Shortcode <code>[lsv07_wettkaempfe]</code> zeigt die freigegebenen Wettkämpfe der Power App. Benötigt wird eine App-Registrierung in Microsoft Entra mit dem Anwendungsrecht <strong>Sites.Selected</strong> und einer <strong>Lesefreigabe nur für die Site „LSV07 Öffentlich“</strong> (siehe Anleitung).</p>
            <form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
                <?php wp_nonce_field( 'lsv07wk_speichern' ); ?>
                <input type="hidden" name="action" value="lsv07wk_speichern">
                <table class="form-table" role="presentation">
                    <tr><th><label for="lsv07wk_tenant">Verzeichnis-ID (Tenant)</label></th><td><input class="regular-text" id="lsv07wk_tenant" name="tenant" value="<?php echo esc_attr( self::e( 'tenant' ) ); ?>" autocomplete="off"></td></tr>
                    <tr><th><label for="lsv07wk_client">Anwendungs-ID (Client)</label></th><td><input class="regular-text" id="lsv07wk_client" name="client" value="<?php echo esc_attr( self::e( 'client' ) ); ?>" autocomplete="off"></td></tr>
                    <tr><th><label for="lsv07wk_geheim">Geheimer Clientschlüssel</label></th><td><input class="regular-text" type="password" id="lsv07wk_geheim" name="geheim" value="" autocomplete="new-password" placeholder="<?php echo get_option( self::GEHEIM ) ? 'gespeichert — nur zum Ersetzen ausfüllen' : ''; ?>"><p class="description">Wird verschlüsselt gespeichert und nie wieder angezeigt.</p></td></tr>
                    <tr><th><label for="lsv07wk_site">Adresse der öffentlichen Site</label></th><td><input class="regular-text" id="lsv07wk_site" name="site" value="<?php echo esc_attr( self::e( 'site' ) ); ?>" placeholder="https://verein.sharepoint.com/sites/lsv07oeffentlich"></td></tr>
                    <tr><th><label for="lsv07wk_tage">Vergangene Wettkämpfe zeigen (Tage)</label></th><td><input type="number" min="0" max="365" id="lsv07wk_tage" name="tage" value="<?php echo (int) self::e( 'tage', 14 ); ?>"></td></tr>
                    <tr><th><label for="lsv07wk_cache">Zwischenspeicher (Minuten)</label></th><td><input type="number" min="1" max="1440" id="lsv07wk_cache" name="cache" value="<?php echo (int) self::e( 'cache', 15 ); ?>"></td></tr>
                </table>
                <?php submit_button( 'Speichern' ); ?>
            </form>
            <form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
                <?php wp_nonce_field( 'lsv07wk_test' ); ?>
                <input type="hidden" name="action" value="lsv07wk_test">
                <?php submit_button( 'Verbindung testen', 'secondary' ); ?>
            </form>
        </div>
        <?php
    }

    public static function speichern() {
        if ( ! current_user_can( 'manage_options' ) || ! check_admin_referer( 'lsv07wk_speichern' ) ) wp_die( 'Keine Berechtigung.', 403 );
        $site = esc_url_raw( trim( wp_unslash( $_POST['site'] ?? '' ) ), [ 'https' ] );
        if ( $site && ! preg_match( '#^https://[a-z0-9-]+\.sharepoint\.com/sites/[A-Za-z0-9_.-]+/?$#', $site ) ) $site = '';
        $o = [
            'tenant' => preg_replace( '/[^a-zA-Z0-9.-]/', '', wp_unslash( $_POST['tenant'] ?? '' ) ),
            'client' => preg_replace( '/[^a-fA-F0-9-]/', '', wp_unslash( $_POST['client'] ?? '' ) ),
            'site'   => untrailingslashit( $site ),
            'tage'   => max( 0, min( 365, (int) ( $_POST['tage'] ?? 14 ) ) ),
            'cache'  => max( 1, min( 1440, (int) ( $_POST['cache'] ?? 15 ) ) ),
        ];
        update_option( self::OPT, $o, false );
        $g = (string) wp_unslash( $_POST['geheim'] ?? '' );
        if ( $g !== '' ) self::geheim_setzen( $g );
        self::cache_leeren();
        wp_safe_redirect( add_query_arg( [ 'page' => 'lsv07wk', 'lsv07wk' => 'gespeichert' ], admin_url( 'options-general.php' ) ) );
        exit;
    }

    public static function test() {
        if ( ! current_user_can( 'manage_options' ) || ! check_admin_referer( 'lsv07wk_test' ) ) wp_die( 'Keine Berechtigung.', 403 );
        self::cache_leeren();
        $d = self::daten( true );
        if ( is_wp_error( $d ) ) set_transient( 'lsv07wk_testfehler', $d->get_error_message(), 300 );
        wp_safe_redirect( add_query_arg( [ 'page' => 'lsv07wk', 'lsv07wk' => is_wp_error( $d ) ? 'fehler' : 'ok' ], admin_url( 'options-general.php' ) ) );
        exit;
    }

    private static function cache_leeren() {
        delete_transient( 'lsv07wk_token' );
        delete_transient( 'lsv07wk_site' );
        delete_transient( 'lsv07wk_daten' );
    }

    // ── Microsoft Graph ────────────────────────────────────────────────
    private static function token() {
        $t = get_transient( 'lsv07wk_token' );
        if ( $t ) return $t;
        $tenant = self::e( 'tenant' ); $client = self::e( 'client' ); $geheim = self::geheim();
        if ( ! $tenant || ! $client || ! $geheim ) return new WP_Error( 'lsv07wk', 'Zugangsdaten fehlen (Einstellungen → LSV07 Wettkämpfe).' );
        $r = wp_remote_post( apply_filters( 'lsv07wk_login_basis', 'https://login.microsoftonline.com' ) . '/' . rawurlencode( $tenant ) . '/oauth2/v2.0/token', [
            'timeout' => 15,
            'body'    => [ 'client_id' => $client, 'client_secret' => $geheim, 'scope' => 'https://graph.microsoft.com/.default', 'grant_type' => 'client_credentials' ],
        ] );
        if ( is_wp_error( $r ) ) return new WP_Error( 'lsv07wk', 'Anmeldung nicht erreichbar.' );
        $j = json_decode( wp_remote_retrieve_body( $r ), true );
        if ( empty( $j['access_token'] ) ) return new WP_Error( 'lsv07wk', 'Anmeldung abgelehnt (' . sanitize_text_field( $j['error'] ?? wp_remote_retrieve_response_code( $r ) ) . ').' );
        set_transient( 'lsv07wk_token', $j['access_token'], max( 60, (int) ( $j['expires_in'] ?? 3600 ) - 120 ) );
        return $j['access_token'];
    }

    private static function graph( $pfad ) {
        $t = self::token();
        if ( is_wp_error( $t ) ) return $t;
        $r = wp_remote_get( apply_filters( 'lsv07wk_graph_basis', self::GRAPH ) . $pfad, [ 'timeout' => 15, 'headers' => [ 'Authorization' => 'Bearer ' . $t, 'Accept' => 'application/json' ] ] );
        if ( is_wp_error( $r ) ) return new WP_Error( 'lsv07wk', 'Microsoft Graph nicht erreichbar.' );
        $code = wp_remote_retrieve_response_code( $r );
        $j = json_decode( wp_remote_retrieve_body( $r ), true );
        if ( $code !== 200 ) return new WP_Error( 'lsv07wk', 'Graph antwortet ' . (int) $code . ( isset( $j['error']['code'] ) ? ' (' . sanitize_text_field( $j['error']['code'] ) . ')' : '' ) . '.' );
        return $j;
    }

    private static function site_id() {
        $id = get_transient( 'lsv07wk_site' );
        if ( $id ) return $id;
        $u = wp_parse_url( self::e( 'site' ) );
        if ( empty( $u['host'] ) || empty( $u['path'] ) ) return new WP_Error( 'lsv07wk', 'Adresse der öffentlichen Site fehlt.' );
        $j = self::graph( '/sites/' . rawurlencode( $u['host'] ) . ':' . str_replace( '%2F', '/', rawurlencode( $u['path'] ) ) . '?$select=id' );
        if ( is_wp_error( $j ) ) return $j;
        set_transient( 'lsv07wk_site', $j['id'], DAY_IN_SECONDS );
        return $j['id'];
    }

    /** Alle veröffentlichten Wettkämpfe (zwischengespeichert). */
    public static function daten( $frisch = false ) {
        if ( ! $frisch ) { $d = get_transient( 'lsv07wk_daten' ); if ( is_array( $d ) ) return $d; }
        $sid = self::site_id();
        if ( is_wp_error( $sid ) ) return $sid;
        $j = self::graph( '/sites/' . rawurlencode( $sid ) . '/lists/Wettkaempfe/items?$top=999&expand=fields($select=Title,QuelleID,Ort,Von,Bis,Meldeschluss,Mannschaften,Links,Dokumente)' );
        if ( is_wp_error( $j ) ) return $j;
        $aus = [];
        foreach ( (array) ( $j['value'] ?? [] ) as $it ) {
            $f = $it['fields'] ?? [];
            $id = (int) ( $f['QuelleID'] ?? 0 );
            if ( ! $id || empty( $f['Title'] ) || empty( $f['Von'] ) ) continue;
            $links = [];
            foreach ( (array) json_decode( (string) ( $f['Links'] ?? '' ), true ) as $l ) {
                $url = is_array( $l['Adresse'] ?? null ) ? ( $l['Adresse']['Url'] ?? '' ) : ( $l['Adresse'] ?? '' );
                if ( ! preg_match( '#^https?://#i', (string) $url ) ) continue;
                $links[] = [ 'titel' => sanitize_text_field( $l['Title'] ?? 'Link' ) ?: 'Link', 'url' => esc_url_raw( $url, [ 'http', 'https' ] ) ];
            }
            $docs = [];
            foreach ( (array) json_decode( (string) ( $f['Dokumente'] ?? '' ), true ) as $dk ) {
                $name = sanitize_file_name( (string) ( $dk['FileLeafRef'] ?? '' ) );
                if ( $name === '' ) continue;
                $typ = (string) ( $dk['Typ'] ?? 'sonstiges' );
                $docs[] = [ 'typ' => isset( self::TYPEN[ $typ ] ) ? $typ : 'sonstiges', 'name' => $name ];
            }
            $aus[] = [
                'id' => $id, 'name' => sanitize_text_field( $f['Title'] ), 'ort' => sanitize_text_field( $f['Ort'] ?? '' ),
                'von' => substr( (string) $f['Von'], 0, 10 ), 'bis' => substr( (string) ( $f['Bis'] ?? $f['Von'] ), 0, 10 ),
                'mannschaften' => array_values( array_filter( array_map( 'trim', explode( ',', sanitize_text_field( $f['Mannschaften'] ?? '' ) ) ) ) ),
                'links' => $links, 'dokumente' => $docs,
            ];
        }
        usort( $aus, fn( $a, $b ) => strcmp( $a['von'], $b['von'] ) );
        set_transient( 'lsv07wk_daten', $aus, 60 * (int) self::e( 'cache', 15 ) );
        return $aus;
    }

    // ── Dokumente ausliefern ───────────────────────────────────────────
    public static function route() {
        register_rest_route( 'lsv07-wk/v1', '/datei', [
            'methods' => 'GET', 'permission_callback' => '__return_true',
            'args' => [ 'wk' => [ 'required' => true, 'sanitize_callback' => 'absint' ], 'd' => [ 'required' => true, 'sanitize_callback' => 'sanitize_file_name' ] ],
            'callback' => [ __CLASS__, 'datei' ],
        ] );
    }

    public static function datei( WP_REST_Request $req ) {
        // einfache Bremse je Adresse (60 Abrufe je Minute)
        $ip = hash( 'sha256', (string) ( $_SERVER['REMOTE_ADDR'] ?? '' ) . wp_salt() );
        $n = (int) get_transient( 'lsv07wk_n_' . $ip );
        if ( $n > 60 ) return new WP_Error( 'lsv07wk', 'Zu viele Abrufe.', [ 'status' => 429 ] );
        set_transient( 'lsv07wk_n_' . $ip, $n + 1, 60 );
        $wk = (int) $req['wk']; $name = (string) $req['d'];
        $d = self::daten();
        if ( is_wp_error( $d ) ) return new WP_Error( 'lsv07wk', 'Derzeit nicht verfügbar.', [ 'status' => 503 ] );
        $treffer = false;
        foreach ( $d as $w ) if ( $w['id'] === $wk ) foreach ( $w['dokumente'] as $dk ) if ( $dk['name'] === $name ) $treffer = true;
        if ( ! $treffer ) return new WP_Error( 'lsv07wk', 'Nicht gefunden.', [ 'status' => 404 ] );
        $sid = self::site_id();
        if ( is_wp_error( $sid ) ) return new WP_Error( 'lsv07wk', 'Derzeit nicht verfügbar.', [ 'status' => 503 ] );
        $meta = self::graph( '/sites/' . rawurlencode( $sid ) . '/drive/root:/' . rawurlencode( 'wk' . $wk . '-' . $name ) );
        if ( is_wp_error( $meta ) || empty( $meta['@microsoft.graph.downloadUrl'] ) ) return new WP_Error( 'lsv07wk', 'Nicht gefunden.', [ 'status' => 404 ] );
        if ( (int) ( $meta['size'] ?? 0 ) > self::MAX_DATEI ) return new WP_Error( 'lsv07wk', 'Datei zu groß.', [ 'status' => 413 ] );
        $r = wp_remote_get( $meta['@microsoft.graph.downloadUrl'], [ 'timeout' => 30, 'limit_response_size' => self::MAX_DATEI ] );
        if ( is_wp_error( $r ) || wp_remote_retrieve_response_code( $r ) !== 200 ) return new WP_Error( 'lsv07wk', 'Derzeit nicht verfügbar.', [ 'status' => 503 ] );
        $typ = strtolower( pathinfo( $name, PATHINFO_EXTENSION ) ) === 'pdf' ? 'application/pdf' : 'application/octet-stream';
        nocache_headers();
        header( 'Content-Type: ' . $typ );
        header( 'X-Content-Type-Options: nosniff' );
        header( 'Content-Disposition: ' . ( $typ === 'application/pdf' ? 'inline' : 'attachment' ) . '; filename="' . str_replace( '"', '', $name ) . '"' );
        header( 'Content-Security-Policy: sandbox' );
        echo wp_remote_retrieve_body( $r ); // phpcs:ignore — Dateiinhalt
        exit;
    }

    // ── Ausgabe ────────────────────────────────────────────────────────
    public static function css() {
        global $post;
        if ( $post && has_shortcode( (string) $post->post_content, self::SHORTCODE ) ) {
            wp_enqueue_style( 'lsv07wk', plugins_url( 'assets/wettkaempfe.css', __FILE__ ), [], LSV07WK_VERSION );
        }
    }

    public static function render() {
        $d = self::daten();
        if ( is_wp_error( $d ) ) return '<div class="lsv07wk-wrap"><p class="lsv07wk-leer">Die Wettkämpfe sind gerade nicht abrufbar. Bitte später noch einmal versuchen.</p></div>';
        $heute = current_time( 'Y-m-d' );
        $grenze = gmdate( 'Y-m-d', strtotime( $heute . ' -' . (int) self::e( 'tage', 14 ) . ' days' ) );
        $an = array_filter( $d, fn( $w ) => $w['bis'] >= $heute );
        $vor = array_reverse( array_filter( $d, fn( $w ) => $w['bis'] < $heute && $w['bis'] >= $grenze ) );
        ob_start();
        echo '<div class="lsv07wk-wrap">';
        if ( ! $an && ! $vor ) {
            echo '<p class="lsv07wk-leer">Aktuell ist kein Wettkampf freigegeben.</p>';
        }
        if ( $an ) { echo '<h2 class="lsv07wk-h2">Anstehende Wettkämpfe</h2><div class="lsv07wk-liste">'; foreach ( $an as $w ) echo self::karte( $w ); echo '</div>'; }
        if ( $vor ) { echo '<h2 class="lsv07wk-h2 lsv07wk-h2-vergangen">Vergangene Wettkämpfe</h2><div class="lsv07wk-liste lsv07wk-liste-vergangen">'; foreach ( $vor as $w ) echo self::karte( $w ); echo '</div>'; }
        echo '</div>';
        return ob_get_clean();
    }

    private static function karte( $w ) {
        $von = date_i18n( 'd.m.Y', strtotime( $w['von'] ) ); $bis = date_i18n( 'd.m.Y', strtotime( $w['bis'] ) );
        $zeitraum = $w['von'] === $w['bis'] ? $von : $von . ' – ' . $bis;
        $h = '<article class="lsv07wk-karte"><div class="lsv07wk-datum"><span class="lsv07wk-tag">' . esc_html( date_i18n( 'd', strtotime( $w['von'] ) ) ) . '</span><span class="lsv07wk-monat">'
           . esc_html( date_i18n( 'M', strtotime( $w['von'] ) ) ) . '</span></div><div class="lsv07wk-info"><h3 class="lsv07wk-name">' . esc_html( $w['name'] ) . '</h3><div class="lsv07wk-meta"><span class="lsv07wk-zeitraum">'
           . esc_html( $zeitraum ) . '</span>' . ( $w['ort'] !== '' ? '<span class="lsv07wk-ort">' . esc_html( $w['ort'] ) . '</span>' : '' ) . '</div>';
        if ( $w['mannschaften'] ) {
            $h .= '<div class="lsv07wk-mann"><span class="lsv07wk-mann-titel">Mit dabei:</span>';
            foreach ( $w['mannschaften'] as $m ) $h .= '<span class="lsv07wk-mann-chip">' . esc_html( $m ) . '</span>';
            $h .= '</div>';
        }
        $h .= '</div>';
        if ( $w['dokumente'] || $w['links'] ) {
            $h .= '<div class="lsv07wk-dokumente">';
            foreach ( $w['dokumente'] as $dk ) {
                $url = add_query_arg( [ 'wk' => $w['id'], 'd' => $dk['name'] ], rest_url( 'lsv07-wk/v1/datei' ) );
                $h .= '<a class="lsv07wk-pdf" href="' . esc_url( $url ) . '" target="_blank" rel="noopener noreferrer nofollow">' . esc_html( self::TYPEN[ $dk['typ'] ] ) . '</a>';
            }
            foreach ( $w['links'] as $l ) $h .= '<a class="lsv07wk-pdf lsv07wk-link" href="' . esc_url( $l['url'] ) . '" target="_blank" rel="noopener noreferrer nofollow">' . esc_html( $l['titel'] ) . '</a>';
            $h .= '</div>';
        }
        return $h . '</article>';
    }
}

LSV07WK::init();

register_uninstall_hook( __FILE__, 'lsv07wk_entfernen' );
function lsv07wk_entfernen() {
    delete_option( LSV07WK::OPT );
    delete_option( LSV07WK::GEHEIM );
    delete_transient( 'lsv07wk_token' );
    delete_transient( 'lsv07wk_site' );
    delete_transient( 'lsv07wk_daten' );
}
