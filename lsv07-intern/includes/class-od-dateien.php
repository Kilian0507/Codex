<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_OD_Dateien (seit 9.28.0)
 * -------------------------------
 * Der private Ordner (Atteste, PDFs, Dokumente, Profilbilder, Anhänge)
 * im Speicherort „OneDrive": Statt uploads/lsv07i-private liefert
 * privat() den Pfad lsv07iod://p — ein Stream-Wrapper, mit dem der
 * vorhandene Code (fopen, file_get_contents, file_put_contents, rename,
 * unlink, is_file, filesize, opendir …) unverändert in die SharePoint-
 * Bibliothek liest und schreibt (Ordner dateien/).
 *
 * Die Dateien sind wie bisher schon vom Tresor verschlüsselt, bevor sie
 * geschrieben werden — Microsoft sieht nur verschlüsselte Bytes.
 *
 * Gelesene und geschriebene Inhalte bleiben nur für die Dauer der Anfrage
 * im Arbeitsspeicher (damit z. B. das Zurücklesen nach dem Schreiben nicht
 * noch einmal lädt); auf der Platte des Webservers landet nichts.
 * Schutzdateien (.htaccess, index.html, README-NGINX.txt) braucht es dort
 * nicht — sie werden nicht geschrieben.
 */
class LSV07I_OD_Dateien {

    const SCHEMA = 'lsv07iod';
    const SCHUTZ = [ '.htaccess', 'index.html', 'index.php', 'README-NGINX.txt', 'README.txt' ];

    /** @var resource|null */ public $context;
    private $rel = ''; private $modus = 'r'; private $puffer = ''; private $pos = 0; private $schreiben = false;
    private $liste = []; private $li = 0;

    private static $inhalt = [];    // rel => Inhalt (nur diese Anfrage)
    private static $stat = [];      // rel => ['ordner'=>bool,'groesse'=>int] | false
    private static $ordner = [];    // rel => true (in dieser Anfrage angelegt)

    public static function start() {
        if ( ! in_array( self::SCHEMA, stream_get_wrappers(), true ) ) stream_wrapper_register( self::SCHEMA, __CLASS__ );
    }

    /** Basis des privaten Ordners — lokal oder in OneDrive. */
    public static function privat() {
        if ( LSV07I_OD_Tabellen::modus() === 'onedrive' && LSV07I_OD_Graph::eingerichtet() ) return self::SCHEMA . '://p';
        $up = wp_upload_dir();
        return trailingslashit( $up['basedir'] ) . 'lsv07i-private';
    }

    public static function lokal_privat() {
        $up = wp_upload_dir();
        return trailingslashit( $up['basedir'] ) . 'lsv07i-private';
    }

    /**
     * Einen Ordner samt Inhalt löschen (OneDrive löscht Ordner rekursiv —
     * realpath() und Co. gibt es für den Wrapper nicht). Zahl der Dateien.
     */
    public static function ordner_loeschen( $url ) {
        $rel = self::rel_aus( $url );
        if ( $rel === null || $rel === 'dateien' ) return 0;
        $zahl = self::zaehlen( $rel, 0 );
        if ( ! LSV07I_OD_Graph::loeschen( $rel ) ) return 0;
        self::vergessen();
        return $zahl;
    }

    private static function zaehlen( $rel, $tiefe ) {
        $l = LSV07I_OD_Graph::liste( $rel );
        if ( ! is_array( $l ) || $tiefe > 20 ) return 0;
        $z = 0;
        foreach ( $l as $n => $i ) $z += $i['ordner'] ? self::zaehlen( $rel . '/' . $n, $tiefe + 1 ) : ( self::schutzdatei( $n ) ? 0 : 1 );
        return $z;
    }

    public static function ist_onedrive( $pfad ) { return strpos( (string) $pfad, self::SCHEMA . '://' ) === 0; }

    public static function vergessen() { self::$inhalt = self::$stat = self::$ordner = []; clearstatcache(); }

    /** lsv07iod://p/a/b → dateien/a/b */
    private static function rel_aus( $url ) {
        $p = (string) preg_replace( '#^' . self::SCHEMA . '://p/?#', '', (string) $url );
        $p = trim( str_replace( '\\', '/', $p ), '/' );
        foreach ( explode( '/', $p ) as $t ) if ( $t === '..' ) return null;
        return 'dateien' . ( $p === '' ? '' : '/' . $p );
    }

    private static function schutzdatei( $rel ) { return in_array( basename( $rel ), self::SCHUTZ, true ); }

    private static function stat_holen( $rel ) {
        if ( array_key_exists( $rel, self::$stat ) ) return self::$stat[ $rel ];
        if ( isset( self::$ordner[ $rel ] ) ) return self::$stat[ $rel ] = [ 'ordner' => true, 'groesse' => 0 ];
        $m = LSV07I_OD_Graph::meta( $rel );
        if ( $m === false ) return false;
        return self::$stat[ $rel ] = $m ? [ 'ordner' => $m['ordner'], 'groesse' => $m['groesse'], 'zeit' => $m['zeit'] ?? time() ] : null;
    }

    private static function stat_array( array $s ) {
        $mode = $s['ordner'] ? 040750 : 0100640;
        $t = (int) ( $s['zeit'] ?? time() );
        $a = [ 0, 0, $mode, 1, 0, 0, 0, (int) $s['groesse'], $t, $t, $t, -1, -1 ];
        return $a + [ 'dev' => 0, 'ino' => 0, 'mode' => $mode, 'nlink' => 1, 'uid' => 0, 'gid' => 0, 'rdev' => 0, 'size' => (int) $s['groesse'], 'atime' => $t, 'mtime' => $t, 'ctime' => $t, 'blksize' => -1, 'blocks' => -1 ];
    }

    // ── Stream ───────────────────────────────────────────────────────────

    public function stream_open( $path, $mode, $options, &$opened ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null ) return false;
        $this->rel = $rel; $this->modus = $mode;
        $m = str_replace( [ 'b', 't' ], '', $mode );
        if ( $m === 'r' || $m === 'r+' ) {
            if ( isset( self::$inhalt[ $rel ] ) ) { $this->puffer = self::$inhalt[ $rel ]; }
            else {
                $r = LSV07I_OD_Graph::lesen( $rel );
                if ( ! $r ) return false;
                $this->puffer = $r['inhalt'];
                self::$inhalt[ $rel ] = $r['inhalt'];
            }
            $this->schreiben = $m === 'r+';
            return true;
        }
        if ( $m === 'x' || $m === 'x+' ) { $s = self::stat_holen( $rel ); if ( $s ) return false; }
        if ( $m === 'a' || $m === 'a+' || $m === 'c' || $m === 'c+' ) {
            $s = self::stat_holen( $rel );
            if ( $s ) { $r = isset( self::$inhalt[ $rel ] ) ? [ 'inhalt' => self::$inhalt[ $rel ] ] : LSV07I_OD_Graph::lesen( $rel ); $this->puffer = $r ? $r['inhalt'] : ''; }
            $this->pos = ( $m[0] === 'a' ) ? strlen( $this->puffer ) : 0;
        } else {
            $this->puffer = '';
        }
        $this->schreiben = true;
        return true;
    }

    public function stream_read( $n ) { $s = (string) substr( $this->puffer, $this->pos, $n ); $this->pos += strlen( $s ); return $s; }
    public function stream_write( $d ) {
        if ( ! $this->schreiben ) return 0;
        if ( $this->modus[0] === 'a' ) $this->pos = strlen( $this->puffer );
        $this->puffer = substr( $this->puffer, 0, $this->pos ) . $d . (string) substr( $this->puffer, $this->pos + strlen( $d ) );
        $this->pos += strlen( $d );
        return strlen( $d );
    }
    public function stream_eof() { return $this->pos >= strlen( $this->puffer ); }
    public function stream_tell() { return $this->pos; }
    public function stream_seek( $o, $w ) {
        $neu = $w === SEEK_SET ? $o : ( $w === SEEK_CUR ? $this->pos + $o : strlen( $this->puffer ) + $o );
        if ( $neu < 0 ) return false;
        $this->pos = $neu; return true;
    }
    public function stream_stat() { return self::stat_array( [ 'ordner' => false, 'groesse' => strlen( $this->puffer ) ] ); }
    public function stream_flush() { return true; }
    public function stream_lock( $op ) { return true; }
    public function stream_set_option( $o, $a1, $a2 ) { return false; }
    public function stream_truncate( $n ) { $this->puffer = substr( str_pad( $this->puffer, $n, "\0" ), 0, $n ); return true; }
    public function stream_close() {
        if ( ! $this->schreiben ) return;
        if ( self::schutzdatei( $this->rel ) ) return;
        clearstatcache();
        $e = LSV07I_OD_Graph::schreiben( $this->rel, $this->puffer );
        if ( is_string( $e ) && $e !== '' && $e !== 'konflikt' ) {
            self::$inhalt[ $this->rel ] = $this->puffer;
            self::$stat[ $this->rel ] = [ 'ordner' => false, 'groesse' => strlen( $this->puffer ), 'zeit' => time() ];
        } else {
            unset( self::$inhalt[ $this->rel ], self::$stat[ $this->rel ] );
            trigger_error( 'LSV07-Intern: Datei konnte nicht in OneDrive gespeichert werden: ' . LSV07I_OD_Graph::$fehler, E_USER_WARNING );
        }
    }

    // ── Pfade ────────────────────────────────────────────────────────────

    public function url_stat( $path, $flags ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null ) return false;
        if ( $rel === 'dateien' ) return self::stat_array( [ 'ordner' => true, 'groesse' => 0 ] );
        if ( self::schutzdatei( $rel ) ) return self::stat_array( [ 'ordner' => false, 'groesse' => 1 ] );
        $s = self::stat_holen( $rel );
        return $s ? self::stat_array( $s ) : false;
    }

    public function unlink( $path ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null ) return false;
        if ( self::schutzdatei( $rel ) ) return true;
        unset( self::$inhalt[ $rel ] ); self::$stat[ $rel ] = null;
        clearstatcache();   // PHP merkt sich Dateiangaben auch bei Stream-Wrappern
        return LSV07I_OD_Graph::loeschen( $rel );
    }

    public function rename( $von, $nach ) {
        $a = self::rel_aus( $von ); $b = self::rel_aus( $nach );
        if ( $a === null || $b === null ) return false;
        clearstatcache();
        if ( ! LSV07I_OD_Graph::verschieben( $a, $b ) ) return false;
        if ( isset( self::$inhalt[ $a ] ) ) self::$inhalt[ $b ] = self::$inhalt[ $a ];
        self::$stat[ $b ] = self::$stat[ $a ] ?? null; unset( self::$inhalt[ $a ] ); self::$stat[ $a ] = null;
        if ( self::$stat[ $b ] === null ) unset( self::$stat[ $b ] );
        return true;
    }

    /** Ordner entstehen in OneDrive beim ersten Schreiben von selbst. */
    public function mkdir( $path, $mode, $options ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null ) return false;
        self::$ordner[ $rel ] = true; unset( self::$stat[ $rel ] );
        if ( $options & STREAM_MKDIR_RECURSIVE ) { $d = dirname( $rel ); while ( $d !== '.' && $d !== '' && $d !== 'dateien' ) { self::$ordner[ $d ] = true; unset( self::$stat[ $d ] ); $d = dirname( $d ); } }
        return true;
    }

    public function rmdir( $path, $options ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null || $rel === 'dateien' ) return false;
        unset( self::$ordner[ $rel ] ); self::$stat[ $rel ] = null;
        clearstatcache();
        return LSV07I_OD_Graph::loeschen( $rel );
    }

    public function stream_metadata( $path, $option, $value ) { return true; }

    public function dir_opendir( $path, $options ) {
        $rel = self::rel_aus( $path );
        if ( $rel === null ) return false;
        $l = LSV07I_OD_Graph::liste( $rel );
        if ( $l === false ) return false;
        if ( $l === null ) { if ( isset( self::$ordner[ $rel ] ) ) $l = []; else return false; }
        foreach ( $l as $n => $i ) self::$stat[ $rel . '/' . $n ] = [ 'ordner' => $i['ordner'], 'groesse' => $i['groesse'] ];
        $this->liste = array_keys( $l ); $this->li = 0;
        return true;
    }
    public function dir_readdir() { return $this->li < count( $this->liste ) ? $this->liste[ $this->li++ ] : false; }
    public function dir_rewinddir() { $this->li = 0; return true; }
    public function dir_closedir() { return true; }
}
