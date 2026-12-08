<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Backup (seit 9.28.0)
 * ---------------------------
 * Sicherung und Wiederherstellung des ganzen internen Bereichs:
 *
 *   Datenbank  alle Tabellen des Plugins (lsv07i_*, lsv07_gruppen,
 *              mv_swimmers) mit Aufbau und Inhalt
 *   Optionen   alle Einstellungen lsv07i_* — OHNE alles, was den Tresor
 *              betrifft (Schlüssel, Ort der Schlüsseldatei, Umschlüsseln)
 *   Konten     die Einstellungen am Konto (usermeta lsv07i*), nicht die
 *              WordPress-Konten selbst
 *   Dateien    der ganze Ordner uploads/lsv07i-private (Atteste, PDFs,
 *              Dokumente, Profilbilder, Anhänge) — so, wie sie liegen:
 *              schon vom Tresor verschlüsselt
 *
 * Schutz der Datei
 * ----------------
 * Zwei Schlüsselteile, beide nötig:
 *   1. das Backup-Passwort (Argon2id, mindestens 12 Zeichen) und
 *   2. ein Zufallsteil, der mit dem Tresor-Schlüssel DIESES Servers
 *      verschlüsselt im Kopf der Datei steht.
 * Daraus wird ein Schlüssel für einen Datenstrom (XChaCha20-Poly1305,
 * libsodium secretstream): jedes Stück beglaubigt, die Reihenfolge fest,
 * das Ende markiert — eine gekürzte oder veränderte Datei fällt auf. Wer
 * die Datei ohne Passwort hat, bekommt nichts; wer das Passwort hat, aber
 * nicht den Tresor-Schlüssel dieses Servers, ebenso nichts.
 *
 * Wiederherstellen
 * ----------------
 *   1. Die ganze Datei wird geprüft (Passwort, Server, jedes Stück, Namen,
 *      Pfade), bevor irgendetwas geändert wird.
 *   2. Vom jetzigen Stand entsteht eine Sicherung auf dem Server
 *      (verschlüsselt mit demselben Passwort).
 *   3. Tabellen werden unter Zwischennamen aufgebaut und dann in EINEM
 *      Zug getauscht (RENAME TABLE), die Dateien in einen neuen Ordner
 *      geschrieben und dann gegen den alten getauscht.
 */
class LSV07I_Backup {

    const MAGIC   = "LSV07I-BACKUP-1\n";
    const FORMAT  = 1;
    const ENDUNG  = 'lsv07bak';
    /** Tabellen ausser lsv07i_* — ältere Namen, die das Plugin ebenfalls anlegt. */
    const TABELLEN_EXTRA = [ 'lsv07_gruppen', 'mv_swimmers' ];
    /** Diese Optionen gehören dem Tresor dieses Servers — nie ins Backup, nie überschreiben. */
    const OPTIONEN_NIE = [ 'lsv07i_schluessel', 'lsv07i_schluessel_datei', 'lsv07i_schluesseldatei_nicht',
                           'lsv07i_umschluesseln', 'lsv07i_umschluesseln_lauf' ];
    /** Grösse eines Datei-Stücks im Datenstrom (Klartext). */
    const STUECK = 1048576;
    /** Grösstes Stück beim Lesen (eine einzelne lange Tabellenzeile darf grösser sein als STUECK). */
    const STUECK_MAX = 67108864;
    const PW_MIN = 12;
    /** Argon2id: 3 Durchgänge, 64 MB — geht auch auf kleinem Webspace. */
    const KDF_OPS = 3;
    const KDF_MEM = 67108864;
    /** Obergrenzen beim Lesen fremder Köpfe (gegen Überlastung). */
    const KDF_OPS_MAX = 10;
    const KDF_MEM_MAX = 268435456;
    /** So viele Sicherungen vor einer Wiederherstellung bleiben liegen. */
    const VOR_BEHALTEN = 3;
    /** Zwischennamen beim Wiederherstellen (fangen NICHT mit lsv07i_ an). */
    const ZWISCHEN = 'lsvrst_';
    const ALT      = 'lsvalt_';

    // ── Orte ─────────────────────────────────────────────────────────────

    /** Ordner für Sicherungen und Uploads — gesperrt wie der private Ordner. */
    public static function ordner() {
        $up  = wp_upload_dir();
        $dir = trailingslashit( $up['basedir'] ) . 'lsv07i-backup';
        if ( ! is_dir( $dir ) ) wp_mkdir_p( $dir );
        if ( ! file_exists( $dir . '/.htaccess' ) ) {
            @file_put_contents( $dir . '/.htaccess', "# LSV07-Intern: Direktzugriff blockieren\nOrder Deny,Allow\nDeny from all\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n" );
        }
        if ( ! file_exists( $dir . '/index.html' ) ) @file_put_contents( $dir . '/index.html', '<!-- silence -->' );
        return $dir;
    }

    /** Der private Ordner mit allen abgelegten Dateien. */
    public static function privat_ordner() {
        $up = wp_upload_dir();
        return trailingslashit( $up['basedir'] ) . 'lsv07i-private';
    }

    public static function kann() {
        return function_exists( 'sodium_crypto_secretstream_xchacha20poly1305_init_push' )
            && function_exists( 'sodium_crypto_pwhash' )
            && LSV07I_Tresor::schluessel() !== null;
    }

    // ── Was gehört dazu ──────────────────────────────────────────────────

    public static function tabelle_erlaubt( $name ) {
        return is_string( $name )
            && ( preg_match( '/^lsv07i_[a-z0-9_]{1,50}$/', $name ) || in_array( $name, self::TABELLEN_EXTRA, true ) );
    }

    public static function option_erlaubt( $name ) {
        return is_string( $name ) && strncmp( $name, 'lsv07i_', 7 ) === 0
            && ! in_array( $name, self::OPTIONEN_NIE, true ) && strlen( $name ) <= 191;
    }

    /** Tabellen des Plugins in dieser Datenbank (ohne Präfix). */
    public static function tabellen() {
        global $wpdb;
        $p = $wpdb->prefix;
        $out = [];
        foreach ( (array) $wpdb->get_col( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . 'lsv07i_' ) . '%' ) ) as $t ) {
            $n = substr( $t, strlen( $p ) );
            if ( self::tabelle_erlaubt( $n ) ) $out[] = $n;
        }
        foreach ( self::TABELLEN_EXTRA as $n ) {
            if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $p . $n ) ) ) ) $out[] = $n;
        }
        sort( $out );
        return $out;
    }

    /** Ist dieser Pfad (relativ zum privaten Ordner) unbedenklich? */
    public static function pfad_erlaubt( $pfad ) {
        if ( ! is_string( $pfad ) || $pfad === '' || strlen( $pfad ) > 400 ) return false;
        if ( ! preg_match( '#^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$#', $pfad ) ) return false;
        foreach ( explode( '/', $pfad ) as $teil ) {
            if ( $teil === '.' || $teil === '..' ) return false;
        }
        return true;
    }

    /**
     * Der Aufbau einer Tabelle aus dem Backup — nur ein CREATE TABLE mit
     * Spaltenliste, kein „… SELECT" (das könnte Daten aus fremden Tabellen
     * kopieren) und kein „(LIKE …)". Mehrere Befehle führt $wpdb ohnehin
     * nie aus.
     */
    public static function create_erlaubt( $sql ) {
        return is_string( $sql ) && strlen( $sql ) < 65536
            && strncmp( $sql, 'CREATE TABLE `{{T}}` (', 22 ) === 0
            && ! preg_match( '/\bSELECT\b/i', $sql )
            && ! preg_match( '/^CREATE TABLE `\{\{T\}\}` \(\s*LIKE\b/i', $sql );
    }

    // ── Schlüssel ────────────────────────────────────────────────────────

    private static function schluessel( $pw, $salt, $ops, $mem, $server_teil ) {
        $kp = sodium_crypto_pwhash( 32, (string) $pw, $salt, $ops, $mem, SODIUM_CRYPTO_PWHASH_ALG_ARGON2ID13 );
        $k  = sodium_crypto_generichash( $server_teil . $salt, $kp, 32 );
        sodium_memzero( $kp );
        return $k;
    }

    // ── Werte für den Datenstrom ─────────────────────────────────────────

    /** Ein Wert einer Zeile: Text bleibt Text, Binäres wird base64 (['b' => …]). */
    private static function wert_raus( $v ) {
        if ( $v === null ) return null;
        $v = (string) $v;
        return mb_check_encoding( $v, 'UTF-8' ) ? $v : [ 'b' => base64_encode( $v ) ];
    }
    private static function wert_rein( $v ) {
        if ( is_array( $v ) ) return isset( $v['b'] ) ? (string) base64_decode( (string) $v['b'], true ) : '';
        return $v === null ? null : (string) $v;
    }

    // ── Export ───────────────────────────────────────────────────────────

    /**
     * Alles in eine verschlüsselte Datei schreiben.
     *
     * @return array|WP_Error Zusammenfassung (tabellen, zeilen, optionen, usermeta, dateien, bytes)
     */
    public static function exportieren( $pfad, $pw, $art = 'export' ) {
        global $wpdb;
        if ( ! self::kann() ) return new WP_Error( 'kann_nicht', 'Sicherungen gehen hier nicht: Der Tresor-Schlüssel oder libsodium fehlt.' );
        if ( strlen( (string) $pw ) < self::PW_MIN ) return new WP_Error( 'pw', 'Das Backup-Passwort braucht mindestens ' . self::PW_MIN . ' Zeichen.' );
        @set_time_limit( 0 );

        $salt   = random_bytes( SODIUM_CRYPTO_PWHASH_SALTBYTES );
        $server = random_bytes( 32 );
        $tresor = LSV07I_Tresor::verschluesseln( $server, 'lsv07i-backup:' . bin2hex( $salt ) );
        if ( $tresor === null ) return new WP_Error( 'tresor', 'Der Tresor konnte den Schlüsselteil nicht verschlüsseln.' );
        $user = wp_get_current_user();
        $kopf = [
            'format'   => self::FORMAT,
            'art'      => $art,
            'erstellt' => gmdate( 'c' ),
            'plugin'   => defined( 'LSV07I_VERSION' ) ? LSV07I_VERSION : '',
            'website'  => home_url(),
            'praefix'  => $wpdb->prefix,
            'von'      => $user ? $user->display_name : '',
            'kdf'      => [ 'alg' => 'argon2id13', 'ops' => self::KDF_OPS, 'mem' => self::KDF_MEM, 'salt' => base64_encode( $salt ) ],
            'tresor'   => base64_encode( $tresor ),
            'tresor_id'=> LSV07I_Tresor::haupt_id(),
        ];
        $kopf_json = wp_json_encode( $kopf );

        $fh = @fopen( $pfad, 'wb' );
        if ( ! $fh ) return new WP_Error( 'datei', 'Die Sicherungsdatei konnte nicht angelegt werden.' );
        $strom = new LSV07I_Backup_Strom( $fh );
        $sum = [ 'tabellen' => 0, 'zeilen' => 0, 'optionen' => 0, 'usermeta' => 0, 'dateien' => 0, 'bytes' => 0, 'je_tabelle' => [] ];
        try {
            fwrite( $fh, self::MAGIC . $kopf_json . "\n" );
            $k = self::schluessel( $pw, $salt, self::KDF_OPS, self::KDF_MEM, $server );
            $strom->start( $k );
            sodium_memzero( $k );
            $strom->json( 'H', $kopf );

            // Tabellen
            $p = $wpdb->prefix;
            foreach ( self::tabellen() as $name ) {
                $voll = $p . $name;
                $create = $wpdb->get_row( "SHOW CREATE TABLE `$voll`", ARRAY_N );
                if ( ! $create ) throw new RuntimeException( 'Aufbau von ' . $name . ' nicht lesbar.' );
                $sql = preg_replace( '/^CREATE TABLE `' . preg_quote( $voll, '/' ) . '`/', 'CREATE TABLE `{{T}}`', $create[1], 1 );
                $sql = preg_replace( '/ AUTO_INCREMENT=\d+/', '', $sql );
                $spalten = $wpdb->get_col( "SHOW COLUMNS FROM `$voll`" );
                $strom->json( 'T', [ 'name' => $name, 'create' => $sql, 'spalten' => $spalten ] );
                $pk = $wpdb->get_col( "SHOW KEYS FROM `$voll` WHERE Key_name = 'PRIMARY'", 4 );
                $ordnung = $pk ? 'ORDER BY ' . implode( ', ', array_map( fn( $c ) => '`' . str_replace( '`', '', $c ) . '`', $pk ) ) : '';
                $n = 0; $off = 0; $buendel = []; $groesse = 0;
                while ( true ) {
                    $rows = $wpdb->get_results( "SELECT * FROM `$voll` $ordnung LIMIT 500 OFFSET $off", ARRAY_N );
                    if ( $wpdb->last_error ) throw new RuntimeException( 'Tabelle ' . $name . ': ' . $wpdb->last_error );
                    if ( ! $rows ) break;
                    foreach ( $rows as $r ) {
                        $z = array_map( [ __CLASS__, 'wert_raus' ], $r );
                        $buendel[] = $z; $n++;
                        $groesse += strlen( wp_json_encode( $z ) );
                        if ( $groesse > 512000 ) { $strom->json( 'R', [ 'name' => $name, 'zeilen' => $buendel ] ); $buendel = []; $groesse = 0; }
                    }
                    $off += 500;
                    if ( count( $rows ) < 500 ) break;
                }
                if ( $buendel ) $strom->json( 'R', [ 'name' => $name, 'zeilen' => $buendel ] );
                $sum['tabellen']++; $sum['zeilen'] += $n; $sum['je_tabelle'][ $name ] = $n;
            }

            // Optionen (ohne Tresor)
            $opt = [];
            foreach ( (array) $wpdb->get_results( $wpdb->prepare(
                "SELECT option_name, option_value, autoload FROM {$wpdb->options} WHERE option_name LIKE %s ORDER BY option_name",
                $wpdb->esc_like( 'lsv07i_' ) . '%' ), ARRAY_A ) as $o ) {
                if ( ! self::option_erlaubt( $o['option_name'] ) ) continue;
                $opt[] = [ $o['option_name'], self::wert_raus( $o['option_value'] ), $o['autoload'] ];
            }
            foreach ( array_chunk( $opt, 200 ) as $teil ) $strom->json( 'O', $teil );
            $sum['optionen'] = count( $opt );

            // Einstellungen am Konto
            $um = [];
            foreach ( (array) $wpdb->get_results( $wpdb->prepare(
                "SELECT user_id, meta_key, meta_value FROM {$wpdb->usermeta} WHERE meta_key LIKE %s ORDER BY umeta_id",
                $wpdb->esc_like( 'lsv07i' ) . '%' ), ARRAY_A ) as $m ) {
                $um[] = [ (int) $m['user_id'], $m['meta_key'], self::wert_raus( $m['meta_value'] ) ];
            }
            foreach ( array_chunk( $um, 500 ) as $teil ) $strom->json( 'U', $teil );
            $sum['usermeta'] = count( $um );

            // Dateien, so wie sie liegen (vom Tresor verschlüsselt)
            $basis = self::privat_ordner();
            if ( is_dir( $basis ) ) {
                $it = new RecursiveIteratorIterator(
                    new RecursiveDirectoryIterator( $basis, FilesystemIterator::SKIP_DOTS ),
                    RecursiveIteratorIterator::LEAVES_ONLY );
                $liste = [];
                foreach ( $it as $f ) {
                    if ( $f->isLink() || ! $f->isFile() ) continue;
                    $rel = str_replace( '\\', '/', substr( $f->getPathname(), strlen( $basis ) + 1 ) );
                    if ( self::pfad_erlaubt( $rel ) ) $liste[] = $rel;
                }
                sort( $liste );
                foreach ( $liste as $rel ) {
                    $voll = $basis . '/' . $rel;
                    $g = filesize( $voll );
                    $in = @fopen( $voll, 'rb' );
                    if ( ! $in ) throw new RuntimeException( 'Datei nicht lesbar: ' . $rel );
                    $strom->json( 'F', [ 'pfad' => $rel, 'groesse' => (int) $g ] );
                    $gelesen = 0;
                    while ( ! feof( $in ) ) {
                        $buf = fread( $in, self::STUECK );
                        if ( $buf === false ) { fclose( $in ); throw new RuntimeException( 'Datei nicht lesbar: ' . $rel ); }
                        if ( $buf === '' ) break;
                        $strom->roh( 'D', $buf ); $gelesen += strlen( $buf );
                    }
                    fclose( $in );
                    if ( $gelesen !== (int) $g ) throw new RuntimeException( 'Datei hat sich beim Lesen verändert: ' . $rel );
                    $sum['dateien']++; $sum['bytes'] += $gelesen;
                }
            }

            $strom->json( 'Z', $sum, true );
            fclose( $fh );
        } catch ( Throwable $e ) {
            if ( is_resource( $fh ) ) fclose( $fh );
            @unlink( $pfad );
            return new WP_Error( 'export', 'Die Sicherung ist fehlgeschlagen: ' . $e->getMessage() );
        }
        $sum['groesse'] = (int) filesize( $pfad );
        return $sum;
    }

    // ── Lesen ────────────────────────────────────────────────────────────

    /**
     * Die Datei Stück für Stück entschlüsseln und jedes Stück an $bei geben.
     * Bricht beim ersten Fehler ab. Gibt den Kopf zurück oder WP_Error.
     *
     * @param callable $bei function( string $typ, mixed $inhalt ): true|WP_Error
     */
    public static function lesen( $pfad, $pw, callable $bei ) {
        if ( ! function_exists( 'sodium_crypto_secretstream_xchacha20poly1305_init_pull' ) ) {
            return new WP_Error( 'kann_nicht', 'libsodium fehlt auf diesem Server.' );
        }
        $fh = @fopen( $pfad, 'rb' );
        if ( ! $fh ) return new WP_Error( 'datei', 'Die Datei lässt sich nicht öffnen.' );
        try {
            if ( fread( $fh, strlen( self::MAGIC ) ) !== self::MAGIC ) return new WP_Error( 'format', 'Das ist keine Sicherung des internen Bereichs.' );
            $zeile = fgets( $fh, 65536 );
            $kopf  = is_string( $zeile ) ? json_decode( $zeile, true ) : null;
            if ( ! is_array( $kopf ) || (int) ( $kopf['format'] ?? 0 ) !== self::FORMAT ) return new WP_Error( 'format', 'Unbekanntes Format der Sicherung.' );
            $kdf  = $kopf['kdf'] ?? [];
            $salt = base64_decode( (string) ( $kdf['salt'] ?? '' ), true );
            $ops  = (int) ( $kdf['ops'] ?? 0 ); $mem = (int) ( $kdf['mem'] ?? 0 );
            if ( ( $kdf['alg'] ?? '' ) !== 'argon2id13' || ! is_string( $salt ) || strlen( $salt ) !== SODIUM_CRYPTO_PWHASH_SALTBYTES
                 || $ops < 1 || $ops > self::KDF_OPS_MAX || $mem < 8388608 || $mem > self::KDF_MEM_MAX ) {
                return new WP_Error( 'format', 'Der Kopf der Sicherung ist beschädigt.' );
            }
            $tresor = base64_decode( (string) ( $kopf['tresor'] ?? '' ), true );
            $server = is_string( $tresor ) ? LSV07I_Tresor::entschluesseln( $tresor, 'lsv07i-backup:' . bin2hex( $salt ) ) : null;
            if ( ! is_string( $server ) || strlen( $server ) !== 32 ) {
                return new WP_Error( 'server', 'Diese Sicherung gehört zu einem anderen Server (Tresor-Schlüssel passt nicht) oder ihr Kopf wurde verändert.' );
            }
            $k = self::schluessel( $pw, $salt, $ops, $mem, $server );
            $ssh = fread( $fh, SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_HEADERBYTES );
            if ( strlen( (string) $ssh ) !== SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_HEADERBYTES ) return new WP_Error( 'kurz', 'Die Sicherung ist unvollständig.' );
            $st = sodium_crypto_secretstream_xchacha20poly1305_init_pull( $ssh, $k );
            sodium_memzero( $k );
            $nr = 0; $ende = false;
            $max = self::STUECK_MAX + 1 + SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_ABYTES;
            while ( true ) {
                $len = fread( $fh, 4 );
                if ( $len === '' || $len === false ) break;
                if ( strlen( $len ) !== 4 ) return new WP_Error( 'kurz', 'Die Sicherung ist unvollständig.' );
                $n = unpack( 'N', $len )[1];
                if ( $n < 1 + SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_ABYTES || $n > $max ) return new WP_Error( 'kaputt', 'Die Sicherung ist beschädigt.' );
                $ct = '';
                while ( strlen( $ct ) < $n && ! feof( $fh ) ) { $t = fread( $fh, $n - strlen( $ct ) ); if ( $t === false || $t === '' ) break; $ct .= $t; }
                if ( strlen( $ct ) !== $n ) return new WP_Error( 'kurz', 'Die Sicherung ist unvollständig.' );
                if ( $ende ) return new WP_Error( 'kaputt', 'Hinter dem Ende der Sicherung steht noch etwas.' );
                $r = sodium_crypto_secretstream_xchacha20poly1305_pull( $st, $ct );
                if ( $r === false ) {
                    return $nr === 0
                        ? new WP_Error( 'passwort', 'Das Backup-Passwort stimmt nicht.' )
                        : new WP_Error( 'kaputt', 'Die Sicherung wurde verändert oder ist beschädigt.' );
                }
                [ $klar, $tag ] = $r;
                if ( $tag === SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL ) $ende = true;
                $typ = $klar[0] ?? ''; $inhalt = (string) substr( $klar, 1 );
                if ( $typ !== 'D' ) {
                    $inhalt = json_decode( $inhalt, true );
                    if ( $inhalt === null ) return new WP_Error( 'kaputt', 'Die Sicherung ist beschädigt.' );
                }
                if ( $nr === 0 ) {
                    if ( $typ !== 'H' || wp_json_encode( $inhalt ) !== wp_json_encode( $kopf ) ) return new WP_Error( 'kaputt', 'Der Kopf der Sicherung wurde verändert.' );
                } else {
                    $erg = $bei( $typ, $inhalt );
                    if ( is_wp_error( $erg ) ) return $erg;
                }
                $nr++;
            }
            if ( ! $ende ) return new WP_Error( 'kurz', 'Die Sicherung ist unvollständig (das Ende fehlt).' );
            return $kopf;
        } finally {
            fclose( $fh );
        }
    }

    // ── Prüfen ───────────────────────────────────────────────────────────

    /**
     * Die ganze Datei prüfen, ohne etwas zu ändern. Gibt eine Übersicht
     * zurück: Kopf, Tabellen mit Zeilen, Optionen, Konten-Einstellungen,
     * Dateien.
     */
    public static function pruefen( $pfad, $pw ) {
        $sum = [ 'tabellen' => [], 'zeilen' => 0, 'optionen' => 0, 'optionen_namen' => [], 'usermeta' => 0, 'dateien' => 0, 'bytes' => 0 ];
        $tab = null; $datei = null; $rest = 0; $z = null;
        $kopf = self::lesen( $pfad, $pw, function ( $typ, $d ) use ( &$sum, &$tab, &$datei, &$rest, &$z ) {
            if ( $typ !== 'D' && $datei !== null && $rest !== 0 ) return new WP_Error( 'kaputt', 'Datei ' . $datei . ' ist unvollständig.' );
            switch ( $typ ) {
                case 'T':
                    if ( ! self::tabelle_erlaubt( $d['name'] ?? null ) ) return new WP_Error( 'name', 'Unerlaubter Tabellenname in der Sicherung.' );
                    if ( ! self::create_erlaubt( $d['create'] ?? null ) ) return new WP_Error( 'create', 'Unerlaubter Tabellenaufbau in der Sicherung (' . $d['name'] . ').' );
                    if ( isset( $sum['tabellen'][ $d['name'] ] ) ) return new WP_Error( 'doppelt', 'Tabelle doppelt in der Sicherung.' );
                    if ( ! is_array( $d['spalten'] ?? null ) || ! $d['spalten'] ) return new WP_Error( 'kaputt', 'Spalten fehlen.' );
                    foreach ( $d['spalten'] as $c ) if ( ! is_string( $c ) || ! preg_match( '/^[A-Za-z0-9_]{1,64}$/', $c ) ) return new WP_Error( 'name', 'Unerlaubter Spaltenname.' );
                    $tab = $d; $sum['tabellen'][ $d['name'] ] = 0;
                    return true;
                case 'R':
                    if ( ! $tab || ( $d['name'] ?? '' ) !== $tab['name'] || ! is_array( $d['zeilen'] ?? null ) ) return new WP_Error( 'kaputt', 'Zeilen ohne Tabelle.' );
                    foreach ( $d['zeilen'] as $r ) if ( ! is_array( $r ) || count( $r ) !== count( $tab['spalten'] ) ) return new WP_Error( 'kaputt', 'Zeile passt nicht zur Tabelle ' . $tab['name'] . '.' );
                    $sum['tabellen'][ $tab['name'] ] += count( $d['zeilen'] ); $sum['zeilen'] += count( $d['zeilen'] );
                    return true;
                case 'O':
                    foreach ( (array) $d as $o ) {
                        if ( ! is_array( $o ) || ! self::option_erlaubt( $o[0] ?? null ) ) return new WP_Error( 'option', 'Unerlaubte Einstellung in der Sicherung.' );
                        $sum['optionen']++; $sum['optionen_namen'][] = $o[0];
                    }
                    return true;
                case 'U':
                    foreach ( (array) $d as $m ) {
                        if ( ! is_array( $m ) || strncmp( (string) ( $m[1] ?? '' ), 'lsv07i', 6 ) !== 0 ) return new WP_Error( 'meta', 'Unerlaubte Konto-Einstellung in der Sicherung.' );
                        $sum['usermeta']++;
                    }
                    return true;
                case 'F':
                    if ( ! self::pfad_erlaubt( $d['pfad'] ?? null ) || ! is_int( $d['groesse'] ?? null ) || $d['groesse'] < 0 ) return new WP_Error( 'pfad', 'Unerlaubter Dateipfad in der Sicherung.' );
                    $datei = $d['pfad']; $rest = $d['groesse']; $sum['dateien']++; $sum['bytes'] += $rest;
                    return true;
                case 'D':
                    if ( $datei === null ) return new WP_Error( 'kaputt', 'Dateiinhalt ohne Datei.' );
                    $rest -= strlen( $d );
                    if ( $rest < 0 ) return new WP_Error( 'kaputt', 'Datei ' . $datei . ' ist zu lang.' );
                    return true;
                case 'Z':
                    $z = $d;
                    return true;
            }
            return new WP_Error( 'kaputt', 'Unbekanntes Stück in der Sicherung.' );
        } );
        if ( is_wp_error( $kopf ) ) return $kopf;
        if ( $datei !== null && $rest !== 0 ) return new WP_Error( 'kaputt', 'Die letzte Datei ist unvollständig.' );
        if ( ! is_array( $z ) || (int) ( $z['zeilen'] ?? -1 ) !== $sum['zeilen'] || (int) ( $z['dateien'] ?? -1 ) !== $sum['dateien'] ) {
            return new WP_Error( 'kaputt', 'Die Zählung am Ende passt nicht zum Inhalt.' );
        }
        if ( defined( 'LSV07I_VERSION' ) && version_compare( (string) ( $kopf['plugin'] ?? '0' ), LSV07I_VERSION, '>' ) ) {
            return new WP_Error( 'neuer', 'Diese Sicherung stammt aus Version ' . $kopf['plugin'] . ' — hier ist ' . LSV07I_VERSION . ' installiert. Bitte erst das Plugin aktualisieren.' );
        }
        $sum['kopf'] = array_intersect_key( $kopf, array_flip( [ 'art', 'erstellt', 'plugin', 'website', 'von', 'praefix' ] ) );
        return $sum;
    }

    // ── Wiederherstellen ─────────────────────────────────────────────────

    /** Aufräumen: Zwischentabellen eines abgebrochenen Laufs. */
    private static function zwischen_weg() {
        global $wpdb;
        foreach ( [ self::ZWISCHEN, self::ALT ] as $pre ) {
            foreach ( (array) $wpdb->get_col( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $wpdb->prefix . $pre ) . '%' ) ) as $t ) {
                $wpdb->query( 'DROP TABLE IF EXISTS `' . str_replace( '`', '', $t ) . '`' );
            }
        }
    }

    public static function ordner_weg( $dir ) {
        if ( ! is_dir( $dir ) || is_link( $dir ) ) return;
        $it = new RecursiveIteratorIterator( new RecursiveDirectoryIterator( $dir, FilesystemIterator::SKIP_DOTS ), RecursiveIteratorIterator::CHILD_FIRST );
        foreach ( $it as $f ) { if ( $f->isDir() && ! $f->isLink() ) @rmdir( $f->getPathname() ); else @unlink( $f->getPathname() ); }
        @rmdir( $dir );
    }

    /**
     * Den Stand aus der Datei herstellen. Vorher: ganze Prüfung und eine
     * Sicherung des jetzigen Stands (mit demselben Passwort).
     *
     * @return array|WP_Error
     */
    public static function wiederherstellen( $pfad, $pw ) {
        global $wpdb;
        $p = $wpdb->prefix;
        @set_time_limit( 0 );
        ignore_user_abort( true );

        $pruef = self::pruefen( $pfad, $pw );
        if ( is_wp_error( $pruef ) ) return $pruef;

        // 1. Sicherung des jetzigen Stands
        $vor_name = 'vor-wiederherstellung-' . current_time( 'Ymd-His' ) . '-' . bin2hex( random_bytes( 3 ) ) . '.' . self::ENDUNG;
        $vor = self::exportieren( self::ordner() . '/' . $vor_name, $pw, 'vor_wiederherstellung' );
        if ( is_wp_error( $vor ) ) return new WP_Error( 'vor', 'Vor dem Wiederherstellen konnte der jetzige Stand nicht gesichert werden — es wurde nichts geändert. ' . $vor->get_error_message() );
        self::vor_aufraeumen();

        // 2. Aufbauen: Tabellen unter Zwischennamen, Dateien in neuen Ordner
        self::zwischen_weg();
        $neu = self::privat_ordner() . '.neu-' . bin2hex( random_bytes( 4 ) );
        if ( ! wp_mkdir_p( $neu ) ) return new WP_Error( 'ordner', 'Der Ordner für die Dateien konnte nicht angelegt werden. Es wurde nichts geändert.' );
        $tabellen = []; $optionen = []; $meta = [];
        $tab = null; $out = null; $datei = null;
        $fehler = null;
        $kopf = self::lesen( $pfad, $pw, function ( $typ, $d ) use ( $wpdb, $p, $neu, &$tabellen, &$optionen, &$meta, &$tab, &$out, &$datei ) {
            if ( $typ !== 'D' && $out ) { fclose( $out ); $out = null; }
            switch ( $typ ) {
                case 'T':
                    $z = $p . self::ZWISCHEN . $d['name'];
                    $sql = str_replace( 'CREATE TABLE `{{T}}`', 'CREATE TABLE `' . $z . '`', $d['create'] );
                    if ( $wpdb->query( $sql ) === false ) return new WP_Error( 'create', 'Tabelle ' . $d['name'] . ' ließ sich nicht anlegen: ' . $wpdb->last_error );
                    $tab = $d; $tabellen[] = $d['name'];
                    return true;
                case 'R':
                    $z = $p . self::ZWISCHEN . $tab['name'];
                    $spalten = '`' . implode( '`,`', $tab['spalten'] ) . '`';
                    $werte = [];
                    foreach ( $d['zeilen'] as $r ) {
                        $w = [];
                        foreach ( $r as $v ) { $v = self::wert_rein( $v ); $w[] = $v === null ? 'NULL' : "'" . $wpdb->_real_escape( $v ) . "'"; }
                        $werte[] = '(' . implode( ',', $w ) . ')';
                    }
                    foreach ( array_chunk( $werte, 200 ) as $teil ) {
                        if ( $wpdb->query( "INSERT INTO `$z` ($spalten) VALUES " . implode( ',', $teil ) ) === false ) {
                            return new WP_Error( 'insert', 'Zeilen für ' . $tab['name'] . ' ließen sich nicht schreiben: ' . $wpdb->last_error );
                        }
                    }
                    return true;
                case 'O': foreach ( $d as $o ) $optionen[] = $o; return true;
                case 'U': foreach ( $d as $m ) $meta[] = $m; return true;
                case 'F':
                    $ziel = $neu . '/' . $d['pfad'];
                    if ( ! wp_mkdir_p( dirname( $ziel ) ) ) return new WP_Error( 'ordner', 'Ordner für ' . $d['pfad'] . ' nicht anlegbar.' );
                    $out = @fopen( $ziel, 'wb' );
                    if ( ! $out ) return new WP_Error( 'datei', 'Datei ' . $d['pfad'] . ' nicht schreibbar.' );
                    $datei = $d['pfad'];
                    return true;
                case 'D':
                    if ( ! $out || fwrite( $out, $d ) !== strlen( $d ) ) return new WP_Error( 'datei', 'Datei ' . $datei . ' nicht schreibbar.' );
                    return true;
                case 'Z': return true;
            }
            return true;
        } );
        if ( $out ) fclose( $out );
        if ( is_wp_error( $kopf ) ) {
            self::zwischen_weg(); self::ordner_weg( $neu );
            return new WP_Error( $kopf->get_error_code(), $kopf->get_error_message() . ' Es wurde nichts geändert.' );
        }

        // 3. Tauschen — Tabellen in einem Zug
        $vorhanden = self::tabellen();
        $teile = [];
        foreach ( $tabellen as $n ) {
            if ( in_array( $n, $vorhanden, true ) ) $teile[] = "`{$p}{$n}` TO `{$p}" . self::ALT . "{$n}`";
            $teile[] = "`{$p}" . self::ZWISCHEN . "{$n}` TO `{$p}{$n}`";
        }
        if ( $teile && $wpdb->query( 'RENAME TABLE ' . implode( ', ', $teile ) ) === false ) {
            $err = $wpdb->last_error;
            self::zwischen_weg(); self::ordner_weg( $neu );
            return new WP_Error( 'tausch', 'Der Tausch der Tabellen ist fehlgeschlagen — es wurde nichts geändert. ' . $err );
        }
        self::zwischen_weg();
        // Tabellen, die es in der Sicherung nicht gab: leeren (der Aufbau bleibt)
        $geleert = [];
        foreach ( array_diff( $vorhanden, $tabellen ) as $n ) { $wpdb->query( "TRUNCATE TABLE `{$p}{$n}`" ); $geleert[] = $n; }

        // Optionen: alle erlaubten ersetzen, Tresor bleibt unberührt
        foreach ( (array) $wpdb->get_col( $wpdb->prepare( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like( 'lsv07i_' ) . '%' ) ) as $n ) {
            if ( self::option_erlaubt( $n ) ) $wpdb->delete( $wpdb->options, [ 'option_name' => $n ] );
        }
        foreach ( $optionen as $o ) {
            if ( ! self::option_erlaubt( $o[0] ) ) continue;
            $wpdb->replace( $wpdb->options, [ 'option_name' => $o[0], 'option_value' => self::wert_rein( $o[1] ), 'autoload' => in_array( $o[2], [ 'yes', 'no', 'on', 'off', 'auto', 'auto-on', 'auto-off' ], true ) ? $o[2] : 'no' ] );
        }
        // Einstellungen am Konto — nur für Konten, die es hier gibt
        $wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->usermeta} WHERE meta_key LIKE %s", $wpdb->esc_like( 'lsv07i' ) . '%' ) );
        $konten = array_flip( array_map( 'intval', (array) $wpdb->get_col( "SELECT ID FROM {$wpdb->users}" ) ) );
        foreach ( $meta as $m ) {
            if ( ! isset( $konten[ (int) $m[0] ] ) || strncmp( (string) $m[1], 'lsv07i', 6 ) !== 0 ) continue;
            $wpdb->insert( $wpdb->usermeta, [ 'user_id' => (int) $m[0], 'meta_key' => $m[1], 'meta_value' => self::wert_rein( $m[2] ) ] );
        }
        wp_cache_flush();

        // Dateien: Ordner tauschen
        $privat = self::privat_ordner();
        $alt = $privat . '.alt-' . bin2hex( random_bytes( 4 ) );
        $datei_hinweis = '';
        if ( is_dir( $privat ) && ! @rename( $privat, $alt ) ) {
            $datei_hinweis = 'Die Dateien konnten nicht getauscht werden (Ordner gesperrt); die Datenbank ist wiederhergestellt. Die Dateien liegen in ' . basename( $neu ) . '.';
        } elseif ( ! @rename( $neu, $privat ) ) {
            if ( is_dir( $alt ) ) @rename( $alt, $privat );
            $datei_hinweis = 'Die Dateien konnten nicht an ihren Platz gebracht werden; die Datenbank ist wiederhergestellt, die alten Dateien sind geblieben.';
        } else {
            self::ordner_weg( $alt );
        }
        if ( class_exists( 'LSV07I_TP_Dateien' ) ) LSV07I_TP_Dateien::base_dir();   // Sperrdateien sicherstellen

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'backup.wiederhergestellt', [ 'bereich' => 'System',
                'details' => 'Stand vom ' . ( $pruef['kopf']['erstellt'] ?? '?' ) . ', ' . count( $tabellen ) . ' Tabellen, ' . $pruef['dateien'] . ' Dateien; vorher gesichert als ' . $vor_name ] );
        }
        return [ 'pruef' => $pruef, 'vor' => $vor_name, 'geleert' => $geleert, 'hinweis' => $datei_hinweis ];
    }

    // ── Sicherungen auf dem Server ───────────────────────────────────────

    /** Sicherungen vor einer Wiederherstellung (neueste zuerst). */
    public static function vor_liste() {
        $out = [];
        foreach ( (array) glob( self::ordner() . '/vor-wiederherstellung-*.' . self::ENDUNG ) as $f ) {
            $out[] = [ 'name' => basename( $f ), 'groesse' => (int) filesize( $f ), 'zeit' => gmdate( 'c', (int) filemtime( $f ) ) ];
        }
        usort( $out, fn( $a, $b ) => strcmp( $b['name'], $a['name'] ) );
        return $out;
    }

    public static function vor_name_erlaubt( $name ) {
        return is_string( $name ) && preg_match( '/^vor-wiederherstellung-\d{8}-\d{6}-[0-9a-f]{6}\.' . self::ENDUNG . '$/', $name );
    }

    private static function vor_aufraeumen() {
        $l = self::vor_liste();
        foreach ( array_slice( $l, self::VOR_BEHALTEN ) as $f ) @unlink( self::ordner() . '/' . $f['name'] );
    }

    /** Liegengebliebene Exporte und Uploads (älter als zwei Stunden) löschen. */
    public static function aufraeumen() {
        $grenze = time() - 2 * HOUR_IN_SECONDS;
        foreach ( array_merge( (array) glob( self::ordner() . '/export-*' ), (array) glob( self::ordner() . '/upload-*' ) ) as $f ) {
            if ( is_file( $f ) && filemtime( $f ) < $grenze ) @unlink( $f );
        }
        foreach ( (array) glob( self::privat_ordner() . '.neu-*' ) as $d ) if ( filemtime( $d ) < $grenze ) self::ordner_weg( $d );
    }
}

/**
 * Der verschlüsselte Datenstrom: Stücke mit Typ-Byte, je 4 Byte Länge
 * davor, das letzte mit Endmarke.
 */
class LSV07I_Backup_Strom {
    private $fh; private $st = null;
    public function __construct( $fh ) { $this->fh = $fh; }
    public function start( $k ) {
        [ $this->st, $kopf ] = sodium_crypto_secretstream_xchacha20poly1305_init_push( $k );
        if ( fwrite( $this->fh, $kopf ) !== strlen( $kopf ) ) throw new RuntimeException( 'Schreiben fehlgeschlagen.' );
    }
    public function roh( $typ, $daten, $ende = false ) {
        $ct = sodium_crypto_secretstream_xchacha20poly1305_push( $this->st, $typ . $daten, '',
            $ende ? SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL : SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_MESSAGE );
        $b = pack( 'N', strlen( $ct ) ) . $ct;
        if ( fwrite( $this->fh, $b ) !== strlen( $b ) ) throw new RuntimeException( 'Schreiben fehlgeschlagen (Speicherplatz?).' );
    }
    public function json( $typ, $daten, $ende = false ) {
        $j = wp_json_encode( $daten );
        if ( $j === false ) throw new RuntimeException( 'Daten nicht kodierbar.' );
        $this->roh( $typ, $j, $ende );
    }
}
