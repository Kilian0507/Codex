<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_OD_Graph (seit 9.28.0)
 * -----------------------------
 * Zugang zu SharePoint/OneDrive for Business über Microsoft Graph — für
 * den Speicherort „OneDrive" des internen Bereichs.
 *
 * Anmeldung: App-Registrierung in Microsoft Entra mit der Berechtigung
 * „Sites.Selected" — die App sieht NUR die eine freigegebene Site.
 * Client-Credentials (Tenant-ID, Client-ID, Geheimnis). Das Geheimnis
 * liegt verschlüsselt (Tresor) in der Datenbank, das Zugriffstoken
 * verschlüsselt und höchstens eine Stunde in einem Transient.
 *
 * Alle Pfade sind relativ zum eingestellten Ordner in der Dokument-
 * bibliothek der Site. Gelesen wird ohne automatische Weiterleitung: Der
 * Download-Link von Microsoft ist vorab beglaubigt, unser Token geht nie
 * an einen anderen Rechner.
 *
 * Für die Prüfungen lassen sich die Adressen von Graph und Anmeldung über
 * die Konstanten LSV07I_OD_GRAPH und LSV07I_OD_LOGIN umstellen.
 */
class LSV07I_OD_Graph {

    const KONFIG     = 'lsv07i_od_konfig';
    const GEHEIMNIS  = 'lsv07i_od_geheimnis';
    const TOKEN      = 'lsv07i_od_token';
    const KLEIN_MAX  = 4000000;          // bis hier ein einfaches PUT, darüber Upload-Sitzung
    const TEIL       = 3276800;          // Teilgrösse der Upload-Sitzung (10 × 320 KiB)
    const PARALLEL   = 8;                // gleichzeitige Downloads
    const VERSUCHE   = 4;                // bei 429/503

    /** Letzter Fehler (für Meldungen). */
    public static $fehler = '';
    private static $token_cache = null;

    // ── Einstellungen ────────────────────────────────────────────────────

    public static function konfig() {
        $k = get_option( self::KONFIG, [] );
        return is_array( $k ) ? $k : [];
    }

    public static function eingerichtet() {
        $k = self::konfig();
        return ! empty( $k['tenant'] ) && ! empty( $k['client_id'] ) && ! empty( $k['site_id'] ) && self::geheimnis() !== '';
    }

    public static function geheimnis() {
        $roh = get_option( self::GEHEIMNIS, '' );
        if ( ! is_string( $roh ) || $roh === '' ) return '';
        $k = LSV07I_Tresor::entschluesseln( base64_decode( $roh, true ) ?: '', 'lsv07i-od-geheimnis' );
        return is_string( $k ) ? $k : '';
    }

    public static function geheimnis_setzen( $wert ) {
        $ct = LSV07I_Tresor::verschluesseln( (string) $wert, 'lsv07i-od-geheimnis' );
        if ( $ct === null ) return false;
        update_option( self::GEHEIMNIS, base64_encode( $ct ), false );
        delete_transient( self::TOKEN );
        self::$token_cache = null;
        return true;
    }

    private static function graph_basis() { return defined( 'LSV07I_OD_GRAPH' ) ? rtrim( LSV07I_OD_GRAPH, '/' ) : 'https://graph.microsoft.com/v1.0'; }
    private static function login_basis() { return defined( 'LSV07I_OD_LOGIN' ) ? rtrim( LSV07I_OD_LOGIN, '/' ) : 'https://login.microsoftonline.com'; }

    /** Ordner in der Bibliothek, in dem alles liegt. */
    private static function ordner() {
        $o = trim( (string) ( self::konfig()['ordner'] ?? 'LSV07-Intern' ), '/' );
        return $o === '' ? 'LSV07-Intern' : $o;
    }

    /** Pfad sicher kodieren; .. und leere Teile gibt es nicht. */
    public static function pfad( $rel ) {
        $teile = [];
        foreach ( explode( '/', self::ordner() . '/' . ltrim( (string) $rel, '/' ) ) as $t ) {
            if ( $t === '' || $t === '.' ) continue;
            if ( $t === '..' ) { self::$fehler = 'Ungültiger Pfad.'; return null; }
            $teile[] = rawurlencode( $t );
        }
        return implode( '/', $teile );
    }

    private static function item_url( $rel, $nach = '' ) {
        $p = self::pfad( $rel );
        if ( $p === null ) return null;
        return self::graph_basis() . '/sites/' . rawurlencode( (string) ( self::konfig()['site_id'] ?? '' ) ) . '/drive/root:/' . $p . ( $nach !== '' ? ':' . $nach : '' );
    }

    // ── Token ────────────────────────────────────────────────────────────

    public static function token( $neu = false ) {
        if ( ! $neu && self::$token_cache && self::$token_cache['bis'] > time() + 60 ) return self::$token_cache['token'];
        if ( ! $neu ) {
            $roh = get_transient( self::TOKEN );
            if ( is_string( $roh ) && $roh !== '' ) {
                $j = LSV07I_Tresor::entschluesseln( base64_decode( $roh, true ) ?: '', 'lsv07i-od-token' );
                $d = is_string( $j ) ? json_decode( $j, true ) : null;
                if ( is_array( $d ) && $d['bis'] > time() + 60 ) { self::$token_cache = $d; return $d['token']; }
            }
        }
        $k = self::konfig();
        $r = self::http( 'POST', self::login_basis() . '/' . rawurlencode( (string) ( $k['tenant'] ?? '' ) ) . '/oauth2/v2.0/token', [
            'Content-Type: application/x-www-form-urlencoded',
        ], http_build_query( [
            'client_id' => (string) ( $k['client_id'] ?? '' ), 'client_secret' => self::geheimnis(),
            'scope' => 'https://graph.microsoft.com/.default', 'grant_type' => 'client_credentials',
        ] ), false );
        $j = json_decode( (string) $r['body'], true );
        if ( $r['code'] !== 200 || empty( $j['access_token'] ) ) {
            self::$fehler = 'Anmeldung bei Microsoft fehlgeschlagen' . ( ! empty( $j['error_description'] ) ? ': ' . strtok( $j['error_description'], "\r\n" ) : ' (' . $r['code'] . ').' );
            return null;
        }
        $d = [ 'token' => $j['access_token'], 'bis' => time() + max( 300, (int) ( $j['expires_in'] ?? 3600 ) ) ];
        self::$token_cache = $d;
        $ct = LSV07I_Tresor::verschluesseln( wp_json_encode( $d ), 'lsv07i-od-token' );
        if ( $ct !== null ) set_transient( self::TOKEN, base64_encode( $ct ), max( 60, $d['bis'] - time() - 120 ) );
        return $d['token'];
    }

    // ── HTTP ─────────────────────────────────────────────────────────────

    private static function curl( $methode, $url, array $kopf, $body ) {
        $ch = curl_init( $url );
        curl_setopt_array( $ch, [
            CURLOPT_CUSTOMREQUEST  => $methode,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADER         => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER     => $kopf,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT        => 120,
            CURLOPT_NOPROXY        => 'localhost,127.0.0.1',
            CURLOPT_PROTOCOLS      => defined( 'LSV07I_OD_GRAPH' ) ? ( CURLPROTO_HTTPS | CURLPROTO_HTTP ) : CURLPROTO_HTTPS,   // HTTP nur für den Prüfstand
        ] );
        if ( $body !== null ) curl_setopt( $ch, CURLOPT_POSTFIELDS, $body );
        return $ch;
    }

    private static function antwort( $ch, $roh ) {
        $code = (int) curl_getinfo( $ch, CURLINFO_RESPONSE_CODE );
        $hl   = (int) curl_getinfo( $ch, CURLINFO_HEADER_SIZE );
        $kopf = [];
        foreach ( explode( "\r\n", substr( (string) $roh, 0, $hl ) ) as $z ) {
            if ( strpos( $z, ':' ) !== false ) { [ $n, $w ] = explode( ':', $z, 2 ); $kopf[ strtolower( trim( $n ) ) ] = trim( $w ); }
        }
        return [ 'code' => $code, 'kopf' => $kopf, 'body' => (string) substr( (string) $roh, $hl ), 'fehler' => curl_error( $ch ) ];
    }

    /** Eine Anfrage, mit Token (wenn $auth) und Wiederholung bei 429/503/401. */
    private static function http( $methode, $url, array $kopf = [], $body = null, $auth = true ) {
        for ( $v = 0; $v < self::VERSUCHE; $v++ ) {
            $h = $kopf;
            if ( $auth ) {
                // Den Token nur an Microsoft Graph schicken — nie an eine Adresse aus einer Antwort (nextLink o. Ä.), die woanders hinzeigt
                if ( strpos( $url, self::graph_basis() . '/' ) !== 0 ) { self::$fehler = 'Unerwartete Adresse in der Antwort von OneDrive.'; return [ 'code' => 0, 'kopf' => [], 'body' => '', 'fehler' => self::$fehler ]; }
                $t = self::token( $v > 0 && isset( $r ) && $r['code'] === 401 );
                if ( ! $t ) return [ 'code' => 0, 'kopf' => [], 'body' => '', 'fehler' => self::$fehler ];
                $h[] = 'Authorization: Bearer ' . $t;
            }
            $ch = self::curl( $methode, $url, $h, $body );
            $r  = self::antwort( $ch, curl_exec( $ch ) );
            curl_close( $ch );
            if ( $r['code'] === 429 || $r['code'] === 503 || ( $r['code'] === 401 && $auth && $v === 0 ) ) {
                $warte = min( 10, max( 1, (int) ( $r['kopf']['retry-after'] ?? ( 1 << $v ) ) ) );
                if ( $r['code'] !== 401 ) sleep( $warte );
                continue;
            }
            return $r;
        }
        return $r;
    }

    private static function graph_fehler( $r, $was ) {
        $j = json_decode( (string) $r['body'], true );
        self::$fehler = $was . ' (' . ( $r['code'] ?: 'keine Verbindung' ) . ( ! empty( $j['error']['message'] ) ? ': ' . $j['error']['message'] : ( $r['fehler'] ? ': ' . $r['fehler'] : '' ) ) . ')';
        return null;
    }

    // ── Einrichtung ──────────────────────────────────────────────────────

    /** Site-ID aus Hostname und Pfad (z. B. verein.sharepoint.com, /sites/intern). */
    public static function site_aufloesen( $host, $pfad ) {
        $host = strtolower( trim( (string) $host ) );
        $pfad = '/' . trim( (string) $pfad, '/' );
        if ( ! preg_match( '/^[a-z0-9.-]+\.sharepoint\.com$/', $host ) && ! defined( 'LSV07I_OD_GRAPH' ) ) { self::$fehler = 'Bitte den SharePoint-Hostnamen angeben, z. B. verein.sharepoint.com.'; return null; }
        $r = self::http( 'GET', self::graph_basis() . '/sites/' . rawurlencode( $host ) . ':' . implode( '/', array_map( 'rawurlencode', explode( '/', $pfad ) ) ) . '?$select=id,displayName,webUrl' );
        if ( $r['code'] !== 200 ) return self::graph_fehler( $r, 'Site nicht gefunden' );
        $j = json_decode( $r['body'], true );
        return [ 'id' => (string) ( $j['id'] ?? '' ), 'name' => (string) ( $j['displayName'] ?? '' ), 'url' => (string) ( $j['webUrl'] ?? '' ) ];
    }

    // ── Dateien ──────────────────────────────────────────────────────────

    /** Metadaten: ['etag','groesse','ordner'] oder null (fehlt) — false bei Fehler. */
    public static function meta( $rel ) {
        $url = self::item_url( $rel );
        if ( $url === null ) return false;
        $r = self::http( 'GET', $url . '?$select=eTag,size,folder,file,lastModifiedDateTime' );
        if ( $r['code'] === 404 ) return null;
        if ( $r['code'] !== 200 ) { self::graph_fehler( $r, 'Lesen fehlgeschlagen' ); return false; }
        $j = json_decode( $r['body'], true );
        return [ 'etag' => (string) ( $j['eTag'] ?? '' ), 'groesse' => (int) ( $j['size'] ?? 0 ), 'ordner' => isset( $j['folder'] ),
                 'zeit' => strtotime( (string) ( $j['lastModifiedDateTime'] ?? '' ) ) ?: time() ];
    }

    /** Metadaten vieler Pfade auf einmal ($batch, je 20). [rel => meta|null], false bei Fehler. */
    public static function meta_viele( array $rels ) {
        $aus = [];
        $site = rawurlencode( (string) ( self::konfig()['site_id'] ?? '' ) );
        foreach ( array_chunk( array_values( array_unique( $rels ) ), 20 ) as $teil ) {
            $req = [];
            foreach ( $teil as $i => $rel ) {
                $p = self::pfad( $rel );
                if ( $p === null ) return false;
                $req[] = [ 'id' => (string) $i, 'method' => 'GET', 'url' => '/sites/' . $site . '/drive/root:/' . $p . '?$select=eTag,size,folder' ];
            }
            $r = self::http( 'POST', self::graph_basis() . '/$batch', [ 'Content-Type: application/json' ], wp_json_encode( [ 'requests' => $req ] ) );
            if ( $r['code'] !== 200 ) { self::graph_fehler( $r, 'Abfrage fehlgeschlagen' ); return false; }
            $j = json_decode( $r['body'], true );
            foreach ( (array) ( $j['responses'] ?? [] ) as $a ) {
                $rel = $teil[ (int) $a['id'] ] ?? null;
                if ( $rel === null ) continue;
                if ( (int) $a['status'] === 404 ) { $aus[ $rel ] = null; continue; }
                if ( (int) $a['status'] !== 200 ) { self::$fehler = 'Abfrage fehlgeschlagen (' . (int) $a['status'] . ').'; return false; }
                $aus[ $rel ] = [ 'etag' => (string) ( $a['body']['eTag'] ?? '' ), 'groesse' => (int) ( $a['body']['size'] ?? 0 ), 'ordner' => isset( $a['body']['folder'] ) ];
            }
        }
        return $aus;
    }

    /**
     * Inhalte vieler Dateien parallel laden. [rel => ['inhalt','etag']|null], false bei Fehler.
     * Erst die Metadaten samt Download-Link, dann die Inhalte gleichzeitig.
     */
    public static function lesen_viele( array $rels ) {
        $rels = array_values( array_unique( $rels ) );
        $aus = [];
        $mh = curl_multi_init();
        $site = rawurlencode( (string) ( self::konfig()['site_id'] ?? '' ) );
        $links = [];
        foreach ( array_chunk( $rels, 20 ) as $teil ) {
            $req = [];
            foreach ( $teil as $i => $rel ) {
                $p = self::pfad( $rel );
                if ( $p === null ) return false;
                $req[] = [ 'id' => (string) $i, 'method' => 'GET', 'url' => '/sites/' . $site . '/drive/root:/' . $p . '?$select=eTag,size,@microsoft.graph.downloadUrl' ];
            }
            $r = self::http( 'POST', self::graph_basis() . '/$batch', [ 'Content-Type: application/json' ], wp_json_encode( [ 'requests' => $req ] ) );
            if ( $r['code'] !== 200 ) { self::graph_fehler( $r, 'Lesen fehlgeschlagen' ); return false; }
            foreach ( (array) ( json_decode( $r['body'], true )['responses'] ?? [] ) as $a ) {
                $rel = $teil[ (int) $a['id'] ] ?? null;
                if ( $rel === null ) continue;
                if ( (int) $a['status'] === 404 ) { $aus[ $rel ] = null; continue; }
                $dl = $a['body']['@microsoft.graph.downloadUrl'] ?? '';
                if ( (int) $a['status'] !== 200 || ! $dl ) { self::$fehler = 'Lesen fehlgeschlagen (' . (int) $a['status'] . ').'; return false; }
                $links[ $rel ] = [ 'url' => $dl, 'etag' => (string) ( $a['body']['eTag'] ?? '' ) ];
            }
        }
        // Inhalte parallel (Download-Links sind vorab beglaubigt — ohne unser Token)
        foreach ( array_chunk( $links, self::PARALLEL, true ) as $gruppe ) {
            $chs = [];
            foreach ( $gruppe as $rel => $l ) {
                $ch = self::curl( 'GET', $l['url'], [], null );
                curl_multi_add_handle( $mh, $ch ); $chs[ $rel ] = $ch;
            }
            do { $st = curl_multi_exec( $mh, $laeuft ); if ( $laeuft ) curl_multi_select( $mh, 1.0 ); } while ( $laeuft && $st === CURLM_OK );
            foreach ( $chs as $rel => $ch ) {
                $r = self::antwort( $ch, curl_multi_getcontent( $ch ) );
                curl_multi_remove_handle( $mh, $ch ); curl_close( $ch );
                if ( $r['code'] !== 200 ) { curl_multi_close( $mh ); self::$fehler = 'Download fehlgeschlagen (' . $r['code'] . ').'; return false; }
                $aus[ $rel ] = [ 'inhalt' => $r['body'], 'etag' => $gruppe[ $rel ]['etag'] ];
            }
        }
        curl_multi_close( $mh );
        return $aus;
    }

    /** Eine Datei lesen: ['inhalt','etag'] | null (fehlt) | false (Fehler). */
    public static function lesen( $rel ) {
        $r = self::lesen_viele( [ $rel ] );
        if ( $r === false ) return false;
        return $r[ $rel ] ?? null;
    }

    /**
     * Schreiben. $wenn: '' = egal, '*' = nur wenn neu, sonst eTag = nur wenn
     * unverändert. Gibt den neuen eTag zurück, 'konflikt' bei 412/409, oder
     * null bei Fehler.
     */
    public static function schreiben( $rel, $inhalt, $wenn = '' ) {
        $kopf = [ 'Content-Type: application/octet-stream' ];
        $neu_nur = $wenn === '*';
        if ( $wenn !== '' && ! $neu_nur ) $kopf[] = 'If-Match: ' . $wenn;
        if ( strlen( $inhalt ) <= self::KLEIN_MAX ) {
            $url = self::item_url( $rel, '/content' );
            if ( $url === null ) return null;
            $url .= '?@microsoft.graph.conflictBehavior=' . ( $neu_nur ? 'fail' : 'replace' );
            $r = self::http( 'PUT', $url, $kopf, $inhalt );
            if ( $r['code'] === 412 || $r['code'] === 409 ) return 'konflikt';
            if ( $r['code'] !== 200 && $r['code'] !== 201 ) return self::graph_fehler( $r, 'Speichern in OneDrive fehlgeschlagen' );
            return (string) ( json_decode( $r['body'], true )['eTag'] ?? '' );
        }
        // Grosse Datei: Upload-Sitzung
        $url = self::item_url( $rel, '/createUploadSession' );
        if ( $url === null ) return null;
        $h = [ 'Content-Type: application/json' ];
        if ( $wenn !== '' && ! $neu_nur ) $h[] = 'If-Match: ' . $wenn;
        $r = self::http( 'POST', $url, $h, wp_json_encode( [ 'item' => [ '@microsoft.graph.conflictBehavior' => $neu_nur ? 'fail' : 'replace' ] ] ) );
        if ( $r['code'] === 412 || $r['code'] === 409 ) return 'konflikt';
        $up = json_decode( $r['body'], true )['uploadUrl'] ?? '';
        if ( $r['code'] !== 200 || ! $up ) return self::graph_fehler( $r, 'Speichern in OneDrive fehlgeschlagen' );
        $n = strlen( $inhalt );
        for ( $off = 0; $off < $n; $off += self::TEIL ) {
            $stueck = substr( $inhalt, $off, self::TEIL );
            $ch = self::curl( 'PUT', $up, [ 'Content-Range: bytes ' . $off . '-' . ( $off + strlen( $stueck ) - 1 ) . '/' . $n, 'Content-Type: application/octet-stream' ], $stueck );
            $a = self::antwort( $ch, curl_exec( $ch ) ); curl_close( $ch );
            if ( $a['code'] === 412 || $a['code'] === 409 ) return 'konflikt';
            if ( ! in_array( $a['code'], [ 200, 201, 202 ], true ) ) return self::graph_fehler( $a, 'Speichern in OneDrive fehlgeschlagen' );
            if ( $a['code'] !== 202 ) return (string) ( json_decode( $a['body'], true )['eTag'] ?? '' );
        }
        self::$fehler = 'Upload unvollständig.';
        return null;
    }

    /** Löschen. true, auch wenn es die Datei schon nicht mehr gibt. */
    public static function loeschen( $rel ) {
        $url = self::item_url( $rel );
        if ( $url === null ) return false;
        $r = self::http( 'DELETE', $url );
        if ( $r['code'] === 204 || $r['code'] === 404 ) return true;
        self::graph_fehler( $r, 'Löschen fehlgeschlagen' );
        return false;
    }

    /** Verschieben/umbenennen (ersetzt ein vorhandenes Ziel). */
    public static function verschieben( $von, $nach ) {
        $url = self::item_url( $von );
        $zp  = self::pfad( dirname( $nach ) === '.' ? '' : dirname( $nach ) );
        if ( $url === null || $zp === null ) return false;
        $r = self::http( 'PATCH', $url . '?@microsoft.graph.conflictBehavior=replace', [ 'Content-Type: application/json' ], wp_json_encode( [
            'name' => basename( $nach ), 'parentReference' => [ 'path' => '/drive/root:/' . rawurldecode( $zp ) ],
        ] ) );
        if ( $r['code'] === 200 ) return true;
        self::graph_fehler( $r, 'Verschieben fehlgeschlagen' );
        return false;
    }

    /** Inhalt eines Ordners: [name => ['ordner'=>bool,'groesse'=>int,'etag'=>string]] | null (fehlt) | false. */
    public static function liste( $rel ) {
        $url = self::item_url( $rel, '/children' );
        if ( $url === null ) return false;
        $url .= '?$select=name,eTag,size,folder,file&$top=999';
        $aus = [];
        while ( $url ) {
            $r = self::http( 'GET', $url );
            if ( $r['code'] === 404 ) return null;
            if ( $r['code'] !== 200 ) { self::graph_fehler( $r, 'Ordner nicht lesbar' ); return false; }
            $j = json_decode( $r['body'], true );
            foreach ( (array) ( $j['value'] ?? [] ) as $e ) {
                $aus[ (string) $e['name'] ] = [ 'ordner' => isset( $e['folder'] ), 'groesse' => (int) ( $e['size'] ?? 0 ), 'etag' => (string) ( $e['eTag'] ?? '' ) ];
            }
            $url = (string) ( $j['@odata.nextLink'] ?? '' );
        }
        return $aus;
    }
}
