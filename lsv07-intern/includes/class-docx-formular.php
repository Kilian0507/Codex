<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * LSV07I_Docx_Formular — füllt die Formularfelder (FORMTEXT, FORMCHECKBOX)
 * einer Word-Vorlage aus, ohne das Layout anzufassen. Gebraucht für die
 * DSV-Formulare 101 (Meldebogen) und 102 (Meldeliste).
 *
 * Felder werden in Dokument-Reihenfolge angesprochen; die Vorlagen liegen
 * fest im Plugin (assets/vorlagen), ihre Feldfolge prüft der Export.
 * Werte gehen nur als Text-Knoten in das XML (DOM), nie als Markup.
 */
class LSV07I_Docx_Formular {

    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

    /** @var array<string,string> Dateien der Vorlage */
    private $teile = [];
    /** @var DOMDocument */
    public $dok;
    /** @var DOMXPath */
    public $xp;

    public static function verfuegbar() {
        return class_exists( 'ZipArchive' ) && class_exists( 'DOMDocument' );
    }

    public function __construct( $pfad ) {
        $zip = new ZipArchive();
        if ( $zip->open( $pfad, defined( 'ZipArchive::RDONLY' ) ? ZipArchive::RDONLY : 0 ) !== true ) throw new RuntimeException( 'Vorlage nicht lesbar.' );
        for ( $i = 0; $i < $zip->numFiles; $i++ ) {
            $name = $zip->getNameIndex( $i );
            $this->teile[ $name ] = (string) $zip->getFromIndex( $i );
        }
        $zip->close();
        if ( ! isset( $this->teile['word/document.xml'] ) ) throw new RuntimeException( 'Vorlage ist kein Word-Dokument.' );
        $this->dok = new DOMDocument();
        $this->dok->preserveWhiteSpace = true;
        if ( ! $this->dok->loadXML( $this->teile['word/document.xml'], LIBXML_NONET ) ) throw new RuntimeException( 'Vorlage beschädigt.' );
        $this->xp = new DOMXPath( $this->dok );
        $this->xp->registerNamespace( 'w', self::W );
    }

    /**
     * Alle Formularfelder unter $wurzel (Standard: ganzes Dokument), in
     * Dokument-Reihenfolge.
     * @return array<int,array{typ:string,begin:DOMElement,separate:?DOMElement,ende:?DOMElement,ergebnis:DOMElement[]}>
     */
    public function felder( $wurzel = null ) {
        $runs = $this->xp->query( './/w:r', $wurzel ?: $this->dok->documentElement );
        $felder = []; $akt = null; $zustand = null;
        foreach ( $runs as $r ) {
            $fc = $this->xp->query( 'w:fldChar', $r )->item( 0 );
            if ( $fc ) {
                $typ = $fc->getAttributeNS( self::W, 'fldCharType' );
                if ( $typ === 'begin' ) {
                    $ff = $this->xp->query( 'w:ffData', $fc )->item( 0 );
                    $akt = $ff ? [ 'typ' => $this->xp->query( 'w:checkBox', $ff )->length ? 'check' : 'text', 'begin' => $r, 'ff' => $ff,
                                   'separate' => null, 'ende' => null, 'ergebnis' => [] ] : null;
                    $zustand = 'code';
                } elseif ( $typ === 'separate' ) {
                    if ( $akt ) $akt['separate'] = $r;
                    $zustand = 'ergebnis';
                } elseif ( $typ === 'end' ) {
                    if ( $akt ) { $akt['ende'] = $r; $felder[] = $akt; }
                    $akt = null; $zustand = null;
                }
                continue;
            }
            if ( $akt && $zustand === 'ergebnis' ) $akt['ergebnis'][] = $r;
        }
        return $felder;
    }

    /** Text in ein Textfeld setzen ('' lässt das Feld leer). */
    public function text( array $feld, $wert ) {
        if ( $feld['typ'] !== 'text' ) return;
        $wert = self::sauber( $wert );
        $ziel = null;
        foreach ( $feld['ergebnis'] as $r ) {
            foreach ( iterator_to_array( $this->xp->query( 'w:t', $r ) ) as $t ) {
                if ( ! $ziel ) { $ziel = $t; continue; }
                $t->parentNode->removeChild( $t );
            }
        }
        if ( ! $ziel ) {
            $anker = $feld['separate'] ?: $feld['begin'];
            $run = $this->dok->createElementNS( self::W, 'w:r' );
            $rpr = $this->xp->query( 'w:rPr', $feld['begin'] )->item( 0 );
            if ( $rpr ) $run->appendChild( $rpr->cloneNode( true ) );
            $ziel = $this->dok->createElementNS( self::W, 'w:t' );
            $run->appendChild( $ziel );
            $anker->parentNode->insertBefore( $run, $anker->nextSibling );
        }
        while ( $ziel->firstChild ) $ziel->removeChild( $ziel->firstChild );
        // leer: ein Leerzeichen, damit Word das Feld weiter anzeigt
        $ziel->appendChild( $this->dok->createTextNode( $wert === '' ? ' ' : $wert ) );
        $ziel->setAttributeNS( 'http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve' );
    }

    /** Kontrollkästchen setzen. */
    public function haken( array $feld, $an ) {
        if ( $feld['typ'] !== 'check' ) return;
        $cb = $this->xp->query( 'w:checkBox', $feld['ff'] )->item( 0 );
        foreach ( iterator_to_array( $this->xp->query( 'w:checked|w:default', $cb ) ) as $x ) $cb->removeChild( $x );
        $d = $this->dok->createElementNS( self::W, 'w:default' );
        $d->setAttributeNS( self::W, 'w:val', $an ? '1' : '0' );
        $cb->appendChild( $d );
    }

    /** Fertige .docx als Bytes. */
    public function speichern() {
        $this->teile['word/document.xml'] = $this->dok->saveXML();
        if ( ! function_exists( 'wp_tempnam' ) ) require_once ABSPATH . 'wp-admin/includes/file.php';
        $tmp = wp_tempnam( 'lsv07i-docx' );
        $zip = new ZipArchive();
        if ( $zip->open( $tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE ) !== true ) throw new RuntimeException( 'Datei nicht erzeugbar.' );
        // [Content_Types].xml zuerst, wie Word es schreibt
        $reihe = array_keys( $this->teile );
        usort( $reihe, fn( $a, $b ) => ( $a === '[Content_Types].xml' ? -1 : 0 ) - ( $b === '[Content_Types].xml' ? -1 : 0 ) );
        foreach ( $reihe as $name ) $zip->addFromString( $name, $this->teile[ $name ] );
        $zip->close();
        $bytes = (string) file_get_contents( $tmp );
        @unlink( $tmp );
        return $bytes;
    }

    public static function sauber( $t ) {
        $t = preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', (string) $t );
        return trim( preg_replace( '/\s+/u', ' ', (string) $t ) );
    }
}
