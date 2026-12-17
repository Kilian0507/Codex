<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * Dateiformat „.lsv07kasse" (9.36.0) — der Weg der Abrechnungen vom
 * internen Bereich zur Kassen-App, per E-Mail.
 *
 * Gegenstück: lsv07-kasse/src/format.js (Node, nur Bordmittel). Beide
 * Seiten benutzen nur Bausteine, die PHP (sodium, openssl, hash_hkdf)
 * und Electron/Node (crypto, BoringSSL) von Haus aus können — darum
 * AES-256-GCM und nicht ChaCha20 (fehlt in Electrons BoringSSL).
 *
 *  - Inhalt: JSON, gzip, verschlüsselt mit einem Zufallsschlüssel (CEK)
 *    per AES-256-GCM (12-Byte-Nonce, 16-Byte-Tag).
 *  - Für JEDEN hinterlegten App-Schlüssel (X25519) wird der CEK einzeln
 *    eingepackt: Wegwerf-Schlüsselpaar → X25519 → HKDF-SHA256 → mit
 *    AES-256-GCM verschlossen. Nur diese Computer können öffnen.
 *    Jeder Schlüssel wird genau einmal benutzt.
 *  - Der Verein unterschreibt die ganze Datei mit Ed25519. Die App kennt
 *    den Prüfschlüssel des Vereins und öffnet nur, was er unterschrieben
 *    hat — sonst könnte jeder, der den (öffentlichen) App-Schlüssel kennt,
 *    eine Datei mit fremden IBANs unterschieben.
 */
class LSV07I_Kassenapp_Format {

    const MAGIC     = 'lsv07kasse/1';
    const HKDF_INFO = 'lsv07kasse/1 schluessel';
    const APP_PRE   = 'KASSE1';
    const VEREIN_PRE = 'VEREIN1';

    public static function verfuegbar() {
        return function_exists( 'sodium_crypto_scalarmult' ) && function_exists( 'sodium_crypto_sign_detached' )
            && function_exists( 'openssl_encrypt' ) && in_array( 'aes-256-gcm', array_map( 'strtolower', (array) openssl_get_cipher_methods() ), true )
            && function_exists( 'hash_hkdf' );
    }

    /** AES-256-GCM: Ergebnis = Geheimtext || 16-Byte-Tag. */
    private static function zu( $klar, $aad, $n, $k ) {
        $tag = '';
        $ct  = openssl_encrypt( $klar, 'aes-256-gcm', $k, OPENSSL_RAW_DATA, $n, $tag, $aad, 16 );
        if ( $ct === false || strlen( $tag ) !== 16 ) throw new RuntimeException( 'Verschlüsseln fehlgeschlagen.' );
        return $ct . $tag;
    }
    private static function auf( $roh, $aad, $n, $k ) {
        if ( ! is_string( $roh ) || strlen( $roh ) < 16 || strlen( (string) $n ) !== 12 ) return false;
        return openssl_decrypt( substr( $roh, 0, -16 ), 'aes-256-gcm', $k, OPENSSL_RAW_DATA, $n, substr( $roh, -16 ), $aad );
    }

    private static function b64u( $b ) { return rtrim( strtr( base64_encode( $b ), '+/', '-_' ), '=' ); }
    private static function b64u_lesen( $s ) {
        $s = strtr( (string) $s, '-_', '+/' );
        $r = base64_decode( $s . str_repeat( '=', ( 4 - strlen( $s ) % 4 ) % 4 ), true );
        return $r === false ? null : $r;
    }

    /** Fingerabdruck zum Anzeigen und Vergleichen: 16 Hex-Zeichen in Vierergruppen. */
    public static function fingerabdruck( $pk ) {
        return implode( ' ', str_split( strtoupper( substr( hash( 'sha256', $pk ), 0, 16 ) ), 4 ) );
    }

    /** Schlüssel als Text zum Kopieren: PRÄFIX:base64url:Prüfzeichen. */
    public static function code( $praefix, $pk ) {
        return $praefix . ':' . self::b64u( $pk ) . ':' . substr( hash( 'sha256', $praefix . $pk ), 0, 6 );
    }

    /** Text → 32-Byte-Schlüssel, oder null bei Tippfehler/falscher Art. */
    public static function code_lesen( $praefix, $code ) {
        $code = preg_replace( '/\s+/', '', (string) $code );
        $t = explode( ':', $code );
        if ( count( $t ) !== 3 || $t[0] !== $praefix ) return null;
        $pk = self::b64u_lesen( $t[1] );
        if ( $pk === null || strlen( $pk ) !== 32 ) return null;
        if ( ! hash_equals( substr( hash( 'sha256', $praefix . $pk ), 0, 6 ), strtolower( $t[2] ) ) ) return null;
        return $pk;
    }

    /** Was unterschrieben wird — Zeile für Zeile, auf beiden Seiten gleich gebaut. */
    public static function zu_unterschreiben( array $d ) {
        $z = [ self::MAGIC, $d['erstellt'], $d['absender'], $d['pruef'], (string) count( $d['empfaenger'] ) ];
        foreach ( $d['empfaenger'] as $e ) $z[] = $e['fp'] . '|' . $e['epk'] . '|' . $e['n'] . '|' . $e['k'];
        $z[] = $d['n'];
        $z[] = $d['daten'];
        return implode( "\n", $z );
    }

    private static function aad( $erstellt, $pruef ) { return self::MAGIC . '|' . $erstellt . '|' . $pruef; }

    /**
     * Datei bauen.
     * @param array  $inhalt     wird JSON
     * @param array  $empfaenger Liste von 32-Byte-X25519-Schlüsseln
     * @param string $sign_sk    64-Byte-Ed25519-Geheimschlüssel des Vereins
     * @param string $absender   Anzeigename (Verein/Seite)
     * @return string JSON-Text der Datei
     */
    public static function bauen( array $inhalt, array $empfaenger, $sign_sk, $absender ) {
        if ( ! self::verfuegbar() ) throw new RuntimeException( 'Verschlüsselung (sodium/openssl) fehlt auf dem Server.' );
        if ( ! $empfaenger ) throw new RuntimeException( 'Kein App-Schlüssel hinterlegt.' );
        $erstellt = gmdate( 'Y-m-d\TH:i:s\Z' );
        $pruef    = self::b64u( sodium_crypto_sign_publickey_from_secretkey( $sign_sk ) );
        $cek      = random_bytes( 32 );
        $n        = random_bytes( 12 );
        $roh      = gzencode( wp_json_encode( $inhalt, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ), 9 );
        $daten    = self::zu( $roh, self::aad( $erstellt, $pruef ), $n, $cek );
        $liste = [];
        foreach ( $empfaenger as $pk ) {
            if ( strlen( $pk ) !== 32 ) throw new RuntimeException( 'Ungültiger App-Schlüssel.' );
            $kp  = sodium_crypto_box_keypair();
            $esk = sodium_crypto_box_secretkey( $kp );
            $epk = sodium_crypto_box_publickey( $kp );
            $ss  = sodium_crypto_scalarmult( $esk, $pk );
            $kek = hash_hkdf( 'sha256', $ss, 32, self::HKDF_INFO, $epk . $pk );
            $fp  = substr( hash( 'sha256', $pk, true ), 0, 8 );
            $kn  = random_bytes( 12 );
            $liste[] = [
                'fp'  => self::b64u( $fp ),
                'epk' => self::b64u( $epk ),
                'n'   => self::b64u( $kn ),
                'k'   => self::b64u( self::zu( $cek, $fp, $kn, $kek ) ),
            ];
            sodium_memzero( $esk ); sodium_memzero( $ss ); sodium_memzero( $kek );
        }
        $d = [
            'format'     => self::MAGIC,
            'erstellt'   => $erstellt,
            'absender'   => (string) $absender,
            'pruef'      => $pruef,
            'empfaenger' => $liste,
            'n'          => self::b64u( $n ),
            'daten'      => self::b64u( $daten ),
        ];
        $d['sig'] = self::b64u( sodium_crypto_sign_detached( self::zu_unterschreiben( $d ), $sign_sk ) );
        sodium_memzero( $cek );
        return wp_json_encode( $d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT );
    }

    /**
     * Datei öffnen (für Tests und als Referenz — die App macht dasselbe).
     * @return array Inhalt; wirft bei falscher Signatur, fremdem Schlüssel, Manipulation.
     */
    public static function oeffnen( $text, $app_sk, $verein_pk ) {
        $d = json_decode( (string) $text, true );
        if ( ! is_array( $d ) || ( $d['format'] ?? '' ) !== self::MAGIC ) throw new RuntimeException( 'Keine Kassen-Datei.' );
        foreach ( [ 'erstellt', 'absender', 'pruef', 'empfaenger', 'n', 'daten', 'sig' ] as $f ) {
            if ( ! isset( $d[ $f ] ) ) throw new RuntimeException( 'Datei unvollständig.' );
        }
        $pruef = self::b64u_lesen( $d['pruef'] );
        if ( $pruef === null || ! hash_equals( $verein_pk, $pruef ) ) throw new RuntimeException( 'Nicht vom Verein unterschrieben.' );
        $sig = self::b64u_lesen( $d['sig'] );
        if ( $sig === null || strlen( $sig ) !== 64 || ! sodium_crypto_sign_verify_detached( $sig, self::zu_unterschreiben( $d ), $verein_pk ) ) {
            throw new RuntimeException( 'Unterschrift ungültig — Datei verändert.' );
        }
        $pk = sodium_crypto_box_publickey_from_secretkey( $app_sk );
        $fp = substr( hash( 'sha256', $pk, true ), 0, 8 );
        foreach ( $d['empfaenger'] as $e ) {
            if ( ! hash_equals( $fp, (string) self::b64u_lesen( $e['fp'] ) ) ) continue;
            $epk = self::b64u_lesen( $e['epk'] );
            $ss  = sodium_crypto_scalarmult( $app_sk, $epk );
            $kek = hash_hkdf( 'sha256', $ss, 32, self::HKDF_INFO, $epk . $pk );
            $cek = self::auf( self::b64u_lesen( $e['k'] ), $fp, self::b64u_lesen( $e['n'] ), $kek );
            if ( $cek === false ) throw new RuntimeException( 'Schlüssel passt nicht.' );
            $roh = self::auf( self::b64u_lesen( $d['daten'] ), self::aad( $d['erstellt'], $d['pruef'] ), self::b64u_lesen( $d['n'] ), $cek );
            if ( $roh === false ) throw new RuntimeException( 'Inhalt beschädigt.' );
            return json_decode( gzdecode( $roh ), true );
        }
        throw new RuntimeException( 'Diese Datei ist nicht für diesen Computer bestimmt.' );
    }
}
