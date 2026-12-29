<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Ajax_Trainingsplan
 * --------------------------
 * Trainingspläne für Schwimmen: ein Plan hat einen Titel und eine
 * geordnete Liste von Sessions (Anzahl, Strecke, Beschreibung,
 * Ausrüstung, Kommentar). Jeder Plan gehört seinem Ersteller — nur der
 * Ersteller (oder Admin) darf ihn bearbeiten, löschen oder freigeben.
 *
 * Sichtbarkeit:
 *   - "Meine Trainingspläne": alle eigenen Pläne, unabhängig vom
 *     Freigabe-Status.
 *   - "Freigegeben": Pläne ANDERER Trainer, die diese ausdrücklich per
 *     Freigeben-Knopf geteilt haben — reiner Lesezugriff (ansehen,
 *     PDF-Export), keine Bearbeitung fremder Pläne.
 *
 * Anzeige/PDF-Export liegen komplett clientseitig (jsPDF, siehe app.js) —
 * dieser Endpunkt liefert nur die Daten.
 *
 * Zusätzlich kann ein Plan PDFs tragen (eingescannte Pläne, Vorlagen des
 * Verbands). Die Dateien liegen geschützt ausserhalb des Web-Zugriffs, siehe
 * LSV07I_TP_Dateien; ausgeliefert werden sie ausschliesslich über
 * datei_download() — mit derselben Sichtbarkeitsregel wie der Plan selbst.
 */

class LSV07I_Ajax_Trainingsplan {

    public static function init() {
        add_action( 'wp_ajax_lsv07i_tp_liste',          [ __CLASS__, 'liste'          ] );
        add_action( 'wp_ajax_lsv07i_tp_get',            [ __CLASS__, 'get'            ] );
        add_action( 'wp_ajax_lsv07i_tp_save',           [ __CLASS__, 'save'           ] );
        add_action( 'wp_ajax_lsv07i_tp_freigeben',      [ __CLASS__, 'freigeben'      ] );
        add_action( 'wp_ajax_lsv07i_tp_loeschen',       [ __CLASS__, 'loeschen'       ] );
        add_action( 'wp_ajax_lsv07i_tp_datei_upload',   [ __CLASS__, 'datei_upload'   ] );
        add_action( 'wp_ajax_lsv07i_tp_datei_delete',   [ __CLASS__, 'datei_delete'   ] );
        add_action( 'wp_ajax_lsv07i_tp_datei_download', [ __CLASS__, 'datei_download' ] );
        add_action( 'wp_ajax_lsv07i_tp_papierkorb',      [ __CLASS__, 'papierkorb'      ] );
        add_action( 'wp_ajax_lsv07i_tp_wiederherstellen', [ __CLASS__, 'wiederherstellen' ] );
        add_action( 'wp_ajax_lsv07i_tp_endgueltig',      [ __CLASS__, 'endgueltig'      ] );
        add_action( 'wp_ajax_lsv07i_tp_kopieren',        [ __CLASS__, 'kopieren'        ] );
        /* Papierkorb: Gelöschte Pläne bleiben 30 Tage wiederherstellbar,
           danach räumt der tägliche Lauf sie samt Sessions und PDFs ab. */
        add_action( 'lsv07i_tp_papierkorb_leeren', [ __CLASS__, 'papierkorb_leeren' ] );
        if ( ! wp_next_scheduled( 'lsv07i_tp_papierkorb_leeren' ) ) {
            wp_schedule_event( strtotime( 'tomorrow 3:41' ), 'daily', 'lsv07i_tp_papierkorb_leeren' );
        }
    }

    /** Tage, die ein gelöschter Plan im Papierkorb bleibt. */
    const PAPIERKORB_TAGE = 30;

    /** Intensitätsbereiche (Kürzel => Bezeichnung). Leer = keine Angabe. */
    const INTENSITAETEN = [
        'REKOM' => 'Kompensation',
        'GA1'   => 'Grundlagenausdauer 1',
        'GA2'   => 'Grundlagenausdauer 2',
        'EB'    => 'Entwicklungsbereich',
        'SA'    => 'Schnelligkeitsausdauer',
        'S'     => 'Schnelligkeit',
        'TECH'  => 'Technik',
    ];
    /** Abgangszeit: höchstens 99:59 (Sekunden). */
    const MAX_ABGANG = 5999;

    /** Gliederung (seit 9.27.0): höchstens so viele Sessions bzw. Zeilen je Plan. */
    const MAX_SESSIONS = 100;
    const MAX_ZEILEN   = 200;
    /** Wiederholungen einer Serie. */
    const MAX_WDH      = 99;
    /** Schlagworte je Plan und Länge eines Schlagworts. */
    const MAX_SCHLAGWORTE = 10;
    const MAX_SCHLAGWORT_LAENGE = 30;

    private static function tabellen_sicherstellen() {
        global $wpdb;
        $p = $wpdb->prefix;
        if ( $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_trainingsplan'" ) ) {
            self::spalten_sicherstellen( 'lsv07i_trainingsplan_session' );
            self::plan_spalten_sicherstellen();
            return;
        }

        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_trainingsplan (
            id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
            titel          VARCHAR(200) NOT NULL DEFAULT '',
            ersteller_id   BIGINT UNSIGNED NOT NULL DEFAULT 0,
            ersteller_name VARCHAR(160) NOT NULL DEFAULT '',
            freigegeben    TINYINT(1) NOT NULL DEFAULT 0,
            erstellt_am    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            geaendert_am   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_ersteller (ersteller_id),
            KEY idx_freigegeben (freigegeben)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );

        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_trainingsplan_session (
            id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
            trainingsplan_id  INT UNSIGNED NOT NULL,
            sortierung        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            anzahl            VARCHAR(20) NOT NULL DEFAULT '',
            strecke           VARCHAR(60) NOT NULL DEFAULT '',
            beschreibung      TEXT,
            ausruestung       VARCHAR(200) NOT NULL DEFAULT '',
            kommentar         TEXT,
            PRIMARY KEY (id),
            KEY idx_plan (trainingsplan_id, sortierung)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
        self::spalten_sicherstellen( 'lsv07i_trainingsplan_session' );
        self::plan_spalten_sicherstellen();
    }

    /** Seit 9.26.0: Umfang in Metern (beim Speichern berechnet) und Papierkorb. */
    private static function plan_spalten_sicherstellen() {
        static $erledigt = false;
        if ( $erledigt ) return;
        $erledigt = true;
        global $wpdb;
        $t = $wpdb->prefix . 'lsv07i_trainingsplan';
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'umfang_m'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN umfang_m INT UNSIGNED NOT NULL DEFAULT 0" );
            /* Einmalig für die schon vorhandenen Pläne nachrechnen — sonst
               stünde bei ihnen bis zum nächsten Speichern kein Umfang. */
            $s = $wpdb->prefix . 'lsv07i_trainingsplan_session';
            $summe = [];
            foreach ( (array) $wpdb->get_results( "SELECT trainingsplan_id, anzahl, strecke FROM $s", ARRAY_A ) as $r ) {
                $pid = (int) $r['trainingsplan_id'];
                $summe[ $pid ] = ( $summe[ $pid ] ?? 0 ) + (int) self::session_meter( $r['anzahl'], $r['strecke'] );
            }
            foreach ( $summe as $pid => $m ) {
                if ( $m > 0 ) $wpdb->update( $t, [ 'umfang_m' => min( $m, 4294967295 ) ], [ 'id' => $pid ], [ '%d' ], [ '%d' ] );
            }
        }
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'geloescht_am'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN geloescht_am DATETIME NULL DEFAULT NULL, ADD KEY idx_geloescht (geloescht_am)" );
        }
        /* Seit 9.27.0: Schlagworte und „ganzer Plan als Vorlage". */
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'schlagworte'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN schlagworte VARCHAR(400) NOT NULL DEFAULT ''" );
        }
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'ist_vorlage'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN ist_vorlage TINYINT(1) NOT NULL DEFAULT 0" );
        }
        /* Gliederung: Abschnitte und Serien stehen als eigene Zeilen
           zwischen den Sessions (art = abschnitt | serie | serie_ende). */
        $s = $wpdb->prefix . 'lsv07i_trainingsplan_session';
        if ( $wpdb->get_var( "SHOW TABLES LIKE '$s'" ) ) {
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $s LIKE 'art'" ) ) {
                $wpdb->query( "ALTER TABLE $s ADD COLUMN art VARCHAR(12) NOT NULL DEFAULT 'session'" );
            }
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $s LIKE 'titel'" ) ) {
                $wpdb->query( "ALTER TABLE $s ADD COLUMN titel VARCHAR(80) NOT NULL DEFAULT ''" );
            }
            if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $s LIKE 'wdh'" ) ) {
                $wpdb->query( "ALTER TABLE $s ADD COLUMN wdh SMALLINT UNSIGNED NOT NULL DEFAULT 0" );
            }
        }
    }

    // ── Videos und Werkzeuge einer Session (seit 9.11.0) ─────────────────
    /*  Je Session lassen sich Videos (als Links) anhängen und Werkzeuge für
        das Vollbild festlegen: Countdown mit Dauer, Stoppuhr, Startsignal
        (langer Pfiff zum Bereitmachen, kurzer zum Start). EINE Stelle für
        das Prüfen beider Felder — Trainingspläne und Session-Vorlagen
        benutzen sie gemeinsam. */

    const MAX_VIDEOS = 5;
    const MAX_COUNTDOWN = 5999;   // 99:59
    /** Startsignal: Schlüssel => [min, max] (Sekunden bzw. Anzahl). */
    const START_GRENZEN = [
        'pause'          => [ 2, 60 ],
        'runden'         => [ 1, 50 ],
        'starts'         => [ 1, 20 ],
        'start_abstand'  => [ 1, 600 ],
        'runden_abstand' => [ 1, 5999 ],
    ];

    /** Die zwei Spalten nachrüsten, wo sie fehlen (Pläne und Vorlagen). */
    public static function spalten_sicherstellen( $tabelle ) {
        static $erledigt = [];
        if ( isset( $erledigt[ $tabelle ] ) ) return;
        $erledigt[ $tabelle ] = true;
        global $wpdb;
        $t = $wpdb->prefix . $tabelle;
        if ( ! $wpdb->get_var( "SHOW TABLES LIKE '$t'" ) ) return;
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'videos'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN videos TEXT NULL" );
        }
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'werkzeuge'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN werkzeuge VARCHAR(255) NOT NULL DEFAULT ''" );
        }
        /* Seit 9.26.0: Abgangszeit (Sekunden, 0 = keine) und Intensität. */
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'abgang'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN abgang SMALLINT UNSIGNED NOT NULL DEFAULT 0" );
        }
        if ( ! $wpdb->get_results( "SHOW COLUMNS FROM $t LIKE 'intensitaet'" ) ) {
            $wpdb->query( "ALTER TABLE $t ADD COLUMN intensitaet VARCHAR(10) NOT NULL DEFAULT ''" );
        }
    }

    /** Abgangszeit prüfen: ganze Sekunden 1 bis 5999, sonst 0 (keine). */
    public static function abgang_bereinigen( $roh ) {
        $roh = trim( (string) $roh );
        if ( $roh === '' || ! preg_match( '/^\d{1,4}$/', $roh ) ) return 0;
        $v = (int) $roh;
        return ( $v >= 1 && $v <= self::MAX_ABGANG ) ? $v : 0;
    }

    /** Intensität prüfen: nur bekannte Kürzel, sonst leer. */
    public static function intensitaet_bereinigen( $roh ) {
        $roh = strtoupper( trim( (string) $roh ) );
        return isset( self::INTENSITAETEN[ $roh ] ) ? $roh : '';
    }

    // ── Umfang: Meter und Lage aus Anzahl und Strecke ─────────────────
    /*  Dieselben Regeln stehen in app.js (tpUmfang) — die Oberfläche
        rechnet beim Tippen, der Server beim Speichern. Beide werden gegen
        dieselben Beispiele geprüft.
          Anzahl:  „8x", „8 ×", „8", „3x4" (Produkt), leer = 1
          Strecke: „100m Freistil", „4x50 m Beine", „100 Freistil"
                   (Zahl am Anfang ohne m), nicht „3 min".            */

    /** Faktor aus dem Anzahl-Feld; null, wenn es keine Zahl ist. */
    public static function anzahl_faktor( $anzahl ) {
        $a = mb_strtolower( trim( (string) $anzahl ) );
        if ( $a === '' ) return 1;
        if ( ! preg_match( '/^(\d{1,3}(?:\s*[x×*]\s*\d{1,3})*)\s*[x×*]?$/u', $a, $m ) ) return null;
        $f = 1;
        foreach ( preg_split( '/\s*[x×*]\s*/u', $m[1] ) as $z ) $f *= (int) $z;
        return $f >= 1 ? $f : null;
    }

    /** Meter aus dem Strecke-Feld; null, wenn keine Meterangabe erkennbar ist. */
    public static function strecke_meter( $strecke ) {
        $s = mb_strtolower( trim( (string) $strecke ) );
        if ( $s === '' ) return null;
        $mult = '(?:(\d{1,3})\s*[x×*]\s*)?(?:(\d{1,3})\s*[x×*]\s*)?';
        if ( ! preg_match( '/' . $mult . '(\d{2,5})\s*(?:m|meter)(?![a-zäöüß])/u', $s, $m )
             && ! preg_match( '/^' . $mult . '(\d{2,5})(?=\s|$)(?!\s*(?:min|sek|sec|std|stunde)|\s*s(?![a-zäöüß]))/u', $s, $m ) ) {
            return null;
        }
        $v = (int) $m[3];
        if ( $m[1] !== '' ) $v *= (int) $m[1];
        if ( $m[2] !== '' ) $v *= (int) $m[2];
        return ( $v >= 1 && $v <= 20000 ) ? $v : null;
    }

    /** Lage aus dem Strecke-Feld: F, R, B, S, L, BEINE, ARME oder ''. */
    public static function strecke_lage( $strecke ) {
        $s = (string) $strecke;
        /* Kürzel als eigenes Wort: einzelne Buchstaben und „IM" nur groß
           geschrieben (sonst wäre „im Wechsel" Lagen), längere auch klein. */
        $tok = function ( $gross, $beliebig = '' ) use ( $s ) {
            $r = '/(?<![\p{L}])(?:' . $gross . ')(?![\p{L}])/u';
            if ( preg_match( $r, $s ) ) return true;
            return $beliebig !== '' && preg_match( '/(?<![\p{L}])(?:' . $beliebig . ')(?![\p{L}])/iu', $s );
        };
        if ( preg_match( '/bein/iu', $s ) ) return 'BEINE';
        if ( preg_match( '/(?<![\p{L}])(arme|armzug|pull)/iu', $s ) ) return 'ARME';
        if ( preg_match( '/lagen/iu', $s ) || $tok( 'L|IM', 'la' ) ) return 'L';
        if ( preg_match( '/schmetterling|delfin|delphin|butterfly/iu', $s ) || $tok( 'S', 'sm|de|del|fly' ) ) return 'S';
        if ( preg_match( '/rücken|ruecken/iu', $s ) || $tok( 'R', 'rü|ru' ) ) return 'R';
        if ( preg_match( '/brust/iu', $s ) || $tok( 'B', 'br' ) ) return 'B';
        if ( preg_match( '/freistil|kraul/iu', $s ) || $tok( 'F|K', 'fr|kr' ) ) return 'F';
        return '';
    }

    // ── Gliederung: Abschnitte und Serien (seit 9.27.0) ─────────────────
    /*  Ein Plan ist eine Liste von Zeilen. Neben den Sessions gibt es:
          abschnitt   Überschrift (Einschwimmen, Hauptteil, … oder frei)
          serie       Beginn einer Serie mit Wiederholungen (3× …)
          serie_ende  Ende der Serie
        Serien stehen nicht ineinander, ein Abschnitt beginnt nie mitten in
        einer Serie. Was der Browser schickt, wird hier in diese Form
        gebracht: Eine offene Serie schliesst vor dem nächsten Abschnitt,
        der nächsten Serie und am Ende; ein Ende ohne Beginn fällt weg;
        leere Serien und Abschnitte ohne Session ebenso. */

    private static function kurztitel( $roh ) {
        return mb_substr( sanitize_text_field( (string) $roh ), 0, 80 );
    }

    /** Eine Session prüfen; null, wenn sie leer ist. */
    public static function session_bereinigen( array $s ) {
        $anzahl       = sanitize_text_field( $s['anzahl'] ?? '' );
        $strecke      = sanitize_text_field( $s['strecke'] ?? '' );
        $beschreibung = sanitize_textarea_field( $s['beschreibung'] ?? '' );
        $ausruestung  = sanitize_text_field( $s['ausruestung'] ?? '' );
        $kommentar    = sanitize_textarea_field( $s['kommentar'] ?? '' );
        $videos       = self::videos_bereinigen( $s['videos'] ?? [] );
        $werkzeuge    = self::werkzeuge_bereinigen( $s['werkzeuge'] ?? [] );
        $abgang       = self::abgang_bereinigen( $s['abgang'] ?? '' );
        $intensitaet  = self::intensitaet_bereinigen( $s['intensitaet'] ?? '' );
        if ( $anzahl === '' && $strecke === '' && $beschreibung === '' && $ausruestung === '' && $kommentar === ''
             && ! $videos && ! self::werkzeuge_inhalt( $werkzeuge ) && ! $abgang && $intensitaet === '' ) return null;
        return compact( 'anzahl', 'strecke', 'beschreibung', 'ausruestung', 'kommentar', 'videos', 'werkzeuge', 'abgang', 'intensitaet' );
    }

    /** Zeilen eines Plans in die gültige Form bringen (siehe oben). */
    public static function gliederung_bereinigen( array $roh ) {
        $z = []; $offen = false;
        foreach ( $roh as $s ) {
            if ( ! is_array( $s ) ) continue;
            $art = (string) ( $s['art'] ?? 'session' );
            if ( $art === 'abschnitt' ) {
                if ( $offen ) { $z[] = [ 'art' => 'serie_ende' ]; $offen = false; }
                $titel = self::kurztitel( $s['titel'] ?? '' );
                if ( $titel !== '' ) $z[] = [ 'art' => 'abschnitt', 'titel' => $titel ];
            } elseif ( $art === 'serie' ) {
                if ( $offen ) $z[] = [ 'art' => 'serie_ende' ];
                $w = trim( (string) ( $s['wdh'] ?? '' ) );
                $w = preg_match( '/^\d{1,2}$/', $w ) ? (int) $w : 0;
                $z[] = [ 'art' => 'serie', 'titel' => self::kurztitel( $s['titel'] ?? '' ),
                         'wdh' => ( $w >= 1 && $w <= self::MAX_WDH ) ? $w : 2 ];
                $offen = true;
            } elseif ( $art === 'serie_ende' ) {
                if ( $offen ) { $z[] = [ 'art' => 'serie_ende' ]; $offen = false; }
            } else {
                $sess = self::session_bereinigen( $s );
                if ( $sess !== null ) $z[] = [ 'art' => 'session' ] + $sess;
            }
        }
        if ( $offen ) $z[] = [ 'art' => 'serie_ende' ];

        // Leere Serien weg
        $a = []; $n = count( $z );
        for ( $i = 0; $i < $n; $i++ ) {
            if ( $z[ $i ]['art'] === 'serie' ) {
                $j = $i + 1; $inhalt = 0;
                while ( $j < $n && $z[ $j ]['art'] !== 'serie_ende' ) { if ( $z[ $j ]['art'] === 'session' ) $inhalt++; $j++; }
                if ( ! $inhalt ) { $i = $j; continue; }
            }
            $a[] = $z[ $i ];
        }
        // Abschnitte ohne Session bis zum nächsten Abschnitt weg
        $b = []; $n = count( $a );
        for ( $i = 0; $i < $n; $i++ ) {
            if ( $a[ $i ]['art'] === 'abschnitt' ) {
                $inhalt = 0;
                for ( $j = $i + 1; $j < $n && $a[ $j ]['art'] !== 'abschnitt'; $j++ ) if ( $a[ $j ]['art'] === 'session' ) $inhalt++;
                if ( ! $inhalt ) continue;
            }
            $b[] = $a[ $i ];
        }
        return $b;
    }

    /** Umfang einer Zeilenliste: Sessions in einer Serie zählen mal Wiederholungen. */
    public static function umfang_zeilen( array $zeilen ) {
        $u = 0; $faktor = 1;
        foreach ( $zeilen as $z ) {
            $art = $z['art'] ?? 'session';
            if ( $art === 'serie' ) { $faktor = max( 1, (int) ( $z['wdh'] ?? 1 ) ); continue; }
            if ( $art === 'serie_ende' ) { $faktor = 1; continue; }
            if ( $art !== 'session' ) continue;
            $u += $faktor * (int) self::session_meter( $z['anzahl'] ?? '', $z['strecke'] ?? '' );
        }
        return min( $u, 4294967295 );
    }

    /** Schlagworte: durch Komma getrennt, höchstens 10 zu je 30 Zeichen, keine Doppelten. */
    public static function schlagworte_bereinigen( $roh ) {
        $out = []; $gesehen = [];
        foreach ( preg_split( '/[,;\n]+/', (string) $roh ) as $w ) {
            $w = trim( preg_replace( '/\s+/u', ' ', sanitize_text_field( $w ) ) );
            if ( $w === '' ) continue;
            $w = mb_substr( $w, 0, self::MAX_SCHLAGWORT_LAENGE );
            $k = mb_strtolower( $w );
            if ( isset( $gesehen[ $k ] ) ) continue;
            $gesehen[ $k ] = true;
            $out[] = $w;
            if ( count( $out ) >= self::MAX_SCHLAGWORTE ) break;
        }
        return implode( ', ', $out );
    }

    /** Meter einer Session (Anzahl × Strecke); null, wenn nicht erkennbar. */
    public static function session_meter( $anzahl, $strecke ) {
        $f = self::anzahl_faktor( $anzahl );
        $m = self::strecke_meter( $strecke );
        if ( $f === null || $m === null ) return null;
        $v = $f * $m;
        return $v <= 100000 ? $v : null;
    }

    /**
     * Video-Links prüfen: nur http(s), höchstens fünf je Session, keine
     * Doppelten. Was danach im Browser eingebettet wird, entscheidet die
     * Oberfläche (YouTube, Vimeo, Videodatei) — sie baut die Adresse des
     * Players aus der erkannten Kennung neu, nicht aus dem Link.
     *
     * @param array|string $roh Liste oder Text mit einem Link pro Zeile
     * @return string[]
     */
    public static function videos_bereinigen( $roh ) {
        $liste = is_array( $roh ) ? $roh : preg_split( '/[\r\n]+/', (string) $roh );
        $out = [];
        foreach ( $liste as $u ) {
            $u = trim( (string) $u );
            if ( $u === '' || strlen( $u ) > 500 ) continue;
            if ( ! preg_match( '#^https?://#i', $u ) ) continue;
            $u = esc_url_raw( $u, [ 'http', 'https' ] );
            if ( $u === '' ) continue;
            /* Nur Aufbau prüfen, nichts abrufen: Der Server lädt die Videos
               nie selbst (wp_http_validate_url würde dafür DNS befragen).
               Zugangsdaten in der Adresse (https://name:pass@…) werden
               nicht gespeichert. */
            $teile = wp_parse_url( $u );
            if ( ! is_array( $teile ) || empty( $teile['host'] )
                 || ! in_array( strtolower( $teile['scheme'] ?? '' ), [ 'http', 'https' ], true )
                 || isset( $teile['user'] ) || isset( $teile['pass'] ) ) continue;
            if ( in_array( $u, $out, true ) ) continue;
            $out[] = $u;
            if ( count( $out ) >= self::MAX_VIDEOS ) break;
        }
        return $out;
    }

    /** Hat die Session ein Werkzeug? Die abgeschaltete Badeuhr allein ist kein Inhalt. */
    public static function werkzeuge_inhalt( array $w ) {
        unset( $w['badeuhr_aus'], $w['badeuhr'] );
        return (bool) $w;
    }

    /**
     * Werkzeuge prüfen: countdown (Sekunden, 1 bis 5999), stoppuhr (1),
     * badeuhr_aus (1), start (1) samt Startsignal-Vorgaben. Alles andere
     * fällt weg.
     */
    public static function werkzeuge_bereinigen( $roh ) {
        if ( is_string( $roh ) ) $roh = json_decode( $roh, true );
        if ( ! is_array( $roh ) ) return [];
        $w = [];
        $cd = isset( $roh['countdown'] ) ? (int) $roh['countdown'] : 0;
        if ( $cd >= 1 && $cd <= self::MAX_COUNTDOWN ) $w['countdown'] = $cd;
        if ( ! empty( $roh['stoppuhr'] ) ) $w['stoppuhr'] = 1;
        /* 9.45.0: Die Badeuhr ist je Session AUS, bis sie eingeschaltet wird
           („badeuhr“ 1/0). Ältere Sessions ohne diese Angabe behalten ihr
           Verhalten: an, außer „badeuhr_aus“. */
        if ( array_key_exists( 'badeuhr', $roh ) ) $w['badeuhr'] = empty( $roh['badeuhr'] ) ? 0 : 1;
        elseif ( ! empty( $roh['badeuhr_aus'] ) ) $w['badeuhr_aus'] = 1;
        if ( ! empty( $roh['start'] ) ) {
            $w['start'] = 1;
            /* Startsignal-Vorgaben: nur gültige Zahlen, sonst gilt die
               Vorgabe der Oberfläche. Dieselben Grenzen wie dort (TPW_ST). */
            foreach ( self::START_GRENZEN as $key => [ $min, $max ] ) {
                if ( ! isset( $roh[ $key ] ) || ! is_numeric( $roh[ $key ] ) ) continue;
                $v = (int) $roh[ $key ];
                if ( $v >= $min && $v <= $max && (string) $v === trim( (string) $roh[ $key ] ) ) $w[ $key ] = $v;
            }
            /* Eine Runde muss vorbei sein, bevor die nächste beginnt. */
            $runden = $w['runden'] ?? 1; $starts = $w['starts'] ?? 1; $sabst = $w['start_abstand'] ?? 5;
            if ( $runden > 1 ) {
                $min = ( $starts - 1 ) * $sabst + 1;
                if ( ( $w['runden_abstand'] ?? 60 ) < $min ) $w['runden_abstand'] = min( 5999, $min );
            }
        }
        return $w;
    }

    /** Gespeicherte Felder für die Oberfläche lesbar machen. */
    public static function session_ausgeben( array $s ) {
        $v = json_decode( (string) ( $s['videos'] ?? '' ), true );
        $s['videos']    = is_array( $v ) ? self::videos_bereinigen( $v ) : [];
        $w = self::werkzeuge_bereinigen( (string) ( $s['werkzeuge'] ?? '' ) );
        /* 9.45.0: ältere Sessions (ohne „badeuhr“) hatten die Badeuhr an,
           außer sie war abgeschaltet — so bleibt es. Die Oberfläche sieht
           nur noch „badeuhr“ 1/0. */
        if ( ! array_key_exists( 'badeuhr', $w ) ) $w['badeuhr'] = empty( $w['badeuhr_aus'] ) ? 1 : 0;
        unset( $w['badeuhr_aus'] );
        $s['werkzeuge'] = (object) $w;
        $s['abgang']      = self::abgang_bereinigen( $s['abgang'] ?? 0 );
        $s['intensitaet'] = self::intensitaet_bereinigen( $s['intensitaet'] ?? '' );
        return $s;
    }

    /** Lädt einen Plan und prüft, ob der aktuelle Nutzer sein Ersteller ist (oder Admin). Sonst null.
     *  Pläne im Papierkorb gibt es nur mit $im_papierkorb = true — und dann NUR diese. */
    private static function eigener_plan( $id, $im_papierkorb = false ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $plan = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_trainingsplan WHERE id = %d AND geloescht_am IS " . ( $im_papierkorb ? 'NOT NULL' : 'NULL' ), $id
        ), ARRAY_A );
        if ( ! $plan ) return null;
        if ( ! LSV07I_Access::is_admin() && (int) $plan['ersteller_id'] !== get_current_user_id() ) return null;
        return $plan;
    }

    /**
     * Lädt einen Plan, wenn der aktuelle Nutzer ihn ansehen darf: entweder als
     * Ersteller/Admin oder weil der Plan freigegeben ist. Sonst null.
     * Grundlage für den Datei-Download — eine PDF ist genau so weit sichtbar
     * wie der Plan, an dem sie hängt.
     */
    private static function lesbarer_plan( $id ) {
        global $wpdb;
        $p    = $wpdb->prefix;
        $plan = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_trainingsplan WHERE id = %d AND geloescht_am IS NULL", $id
        ), ARRAY_A );
        if ( ! $plan ) return null;
        if ( LSV07I_Access::is_admin() ) return $plan;
        if ( (int) $plan['ersteller_id'] === get_current_user_id() ) return $plan;
        if ( (int) $plan['freigegeben'] === 1 ) return $plan;
        return null;
    }

    /**
     * Inhalt eines Plans: `sessions` nur die Sessions, jede mit ihrem
     * Abschnitt und ihrer Serie (abschnitt, serie_nr, serie_wdh,
     * serie_titel) — so zeigen Ansicht, PDF und Vollbild die Gliederung,
     * ohne Zeilen anderer Art kennen zu müssen. `gliederung` alle Zeilen
     * in ihrer Reihenfolge, für den Editor.
     */
    private static function inhalt_laden( $plan_id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT anzahl, strecke, beschreibung, ausruestung, kommentar, videos, werkzeuge, abgang, intensitaet, art, titel, wdh
               FROM {$p}lsv07i_trainingsplan_session
              WHERE trainingsplan_id = %d
           ORDER BY sortierung ASC, id ASC", $plan_id
        ), ARRAY_A );
        $sessions = []; $gl = [];
        $abschnitt = ''; $in = false; $nr = 0; $wdh = 0; $stitel = '';
        foreach ( (array) $rows as $r ) {
            $art = $r['art'] ?: 'session';
            if ( $art === 'abschnitt' ) { $abschnitt = (string) $r['titel']; $gl[] = [ 'art' => 'abschnitt', 'titel' => $abschnitt ]; continue; }
            if ( $art === 'serie' ) {
                $in = true; $nr++; $wdh = max( 1, (int) $r['wdh'] ); $stitel = (string) $r['titel'];
                $gl[] = [ 'art' => 'serie', 'titel' => $stitel, 'wdh' => $wdh ]; continue;
            }
            if ( $art === 'serie_ende' ) { $in = false; $gl[] = [ 'art' => 'serie_ende' ]; continue; }
            unset( $r['art'], $r['titel'], $r['wdh'] );
            $s = self::session_ausgeben( $r );
            $gl[] = [ 'art' => 'session' ] + $s;
            $s['abschnitt']   = $abschnitt;
            $s['serie_nr']    = $in ? $nr : 0;
            $s['serie_wdh']   = $in ? $wdh : 0;
            $s['serie_titel'] = $in ? $stitel : '';
            $sessions[] = $s;
        }
        return [ 'sessions' => $sessions, 'gliederung' => $gl ];
    }

    /** Daten eines Plans für die Oberfläche (Ansicht, Editor, Vollbild). */
    public static function plan_daten( array $plan, $kann_bearbeiten ) {
        $inhalt = self::inhalt_laden( (int) $plan['id'] );
        return [
            'id'             => (int) $plan['id'],
            'titel'          => $plan['titel'],
            'ersteller_name' => $plan['ersteller_name'],
            'freigegeben'    => (int) $plan['freigegeben'],
            'geaendert_am'   => $plan['geaendert_am'],
            'umfang_m'       => (int) $plan['umfang_m'],
            'schlagworte'    => (string) ( $plan['schlagworte'] ?? '' ),
            'ist_vorlage'    => (int) ( $plan['ist_vorlage'] ?? 0 ),
            'kann_bearbeiten'=> (bool) $kann_bearbeiten,
            'sessions'       => $inhalt['sessions'],
            'gliederung'     => $inhalt['gliederung'],
            'dateien'        => LSV07I_TP_Dateien::list_for( (int) $plan['id'] ),
        ];
    }

    /** Für die Planung: Plan lesen, wenn er nicht im Papierkorb liegt und sichtbar ist. */
    public static function lesbar( $id ) {
        self::tabellen_sicherstellen();
        return self::lesbarer_plan( (int) $id );
    }

    /** Für die Planung: Plan ohne Rechteprüfung (nur nicht im Papierkorb). */
    public static function plan_roh( $id ) {
        self::tabellen_sicherstellen();
        global $wpdb;
        return $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}lsv07i_trainingsplan WHERE id = %d AND geloescht_am IS NULL", (int) $id
        ), ARRAY_A ) ?: null;
    }

    public static function liste() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $uid = get_current_user_id();

        $eigene = $wpdb->get_results( $wpdb->prepare(
            "SELECT t.id, t.titel, t.freigegeben, t.geaendert_am, t.umfang_m, t.schlagworte, t.ist_vorlage,
                    ( SELECT COUNT(*) FROM {$p}lsv07i_trainingsplan_session s WHERE s.trainingsplan_id = t.id AND s.art = 'session' ) AS sessions_anzahl,
                    ( SELECT GROUP_CONCAT( DISTINCT s.intensitaet ) FROM {$p}lsv07i_trainingsplan_session s WHERE s.trainingsplan_id = t.id AND s.intensitaet != '' ) AS intensitaeten
               FROM {$p}lsv07i_trainingsplan t
              WHERE t.ersteller_id = %d AND t.geloescht_am IS NULL
           ORDER BY t.geaendert_am DESC", $uid
        ), ARRAY_A );

        $freigegeben = $wpdb->get_results( $wpdb->prepare(
            "SELECT t.id, t.titel, t.ersteller_name, t.geaendert_am, t.umfang_m, t.schlagworte, t.ist_vorlage,
                    ( SELECT COUNT(*) FROM {$p}lsv07i_trainingsplan_session s WHERE s.trainingsplan_id = t.id AND s.art = 'session' ) AS sessions_anzahl,
                    ( SELECT GROUP_CONCAT( DISTINCT s.intensitaet ) FROM {$p}lsv07i_trainingsplan_session s WHERE s.trainingsplan_id = t.id AND s.intensitaet != '' ) AS intensitaeten
               FROM {$p}lsv07i_trainingsplan t
              WHERE t.freigegeben = 1 AND t.ersteller_id != %d AND t.geloescht_am IS NULL
           ORDER BY t.geaendert_am DESC", $uid
        ), ARRAY_A );

        $im_korb = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT COUNT(*) FROM {$p}lsv07i_trainingsplan WHERE ersteller_id = %d AND geloescht_am IS NOT NULL", $uid
        ) );

        wp_send_json_success( [ 'eigene' => $eigene ?: [], 'freigegeben' => $freigegeben ?: [], 'papierkorb_anzahl' => $im_korb ] );
    }

    public static function get() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );
        if ( ! $id ) wp_send_json_error( [ 'message' => 'Trainingsplan nicht gefunden.' ] );

        $plan = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_trainingsplan WHERE id = %d AND geloescht_am IS NULL", $id
        ), ARRAY_A );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Trainingsplan nicht gefunden.' ] );

        $ist_eigener = LSV07I_Access::is_admin() || (int) $plan['ersteller_id'] === get_current_user_id();
        if ( ! $ist_eigener && ! (int) $plan['freigegeben'] ) {
            wp_send_json_error( [ 'message' => 'Dieser Trainingsplan ist nicht freigegeben.' ], 403 );
        }

        wp_send_json_success( self::plan_daten( $plan, $ist_eigener ) );
    }

    public static function save() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );

        $titel = sanitize_text_field( $_POST['titel'] ?? '' );
        if ( $titel === '' ) wp_send_json_error( [ 'message' => 'Bitte einen Titel angeben.' ] );

        $roh = json_decode( (string) wp_unslash( $_POST['sessions_json'] ?? '[]' ), true );
        if ( ! is_array( $roh ) ) wp_send_json_error( [ 'message' => 'Sessions nicht lesbar.' ] );
        if ( count( $roh ) > self::MAX_ZEILEN ) wp_send_json_error( [ 'message' => 'Mehr als ' . self::MAX_ZEILEN . ' Zeilen sind nicht vorgesehen.' ] );

        $zeilen   = self::gliederung_bereinigen( $roh );
        $sessions = array_values( array_filter( $zeilen, fn( $z ) => $z['art'] === 'session' ) );
        if ( count( $sessions ) > self::MAX_SESSIONS ) wp_send_json_error( [ 'message' => 'Mehr als ' . self::MAX_SESSIONS . ' Sessions sind nicht vorgesehen.' ] );
        $umfang      = self::umfang_zeilen( $zeilen );
        $schlagworte = self::schlagworte_bereinigen( wp_unslash( $_POST['schlagworte'] ?? '' ) );
        $neu         = ! $id;
        // Ein Plan braucht Inhalt — entweder Sessions oder mindestens eine PDF.
        // Ein rein eingescannter Plan ist ein gültiger Trainingsplan, deshalb
        // zählen bereits hochgeladene Dateien (und beim Anlegen die im Editor
        // vorgemerkte, die direkt nach dem Speichern hochgeladen wird) mit.
        if ( empty( $sessions ) ) {
            $hat_pdf = ! empty( $_POST['pdf_folgt'] )
                || ( $id && LSV07I_TP_Dateien::list_for( $id ) );
            if ( ! $hat_pdf ) {
                wp_send_json_error( [ 'message' => 'Bitte mindestens eine Session anlegen oder eine PDF hochladen.' ] );
            }
        }

        if ( $id ) {
            $plan = self::eigener_plan( $id );
            if ( ! $plan ) wp_send_json_error( [ 'message' => 'Kein eigener Trainingsplan.' ], 403 );
            $wpdb->update( $p . 'lsv07i_trainingsplan',
                [ 'titel' => $titel, 'geaendert_am' => current_time( 'mysql' ), 'umfang_m' => $umfang, 'schlagworte' => $schlagworte ],
                [ 'id' => $id ], [ '%s', '%s', '%d', '%s' ], [ '%d' ]
            );
        } else {
            $user = wp_get_current_user();
            $wpdb->insert( $p . 'lsv07i_trainingsplan', [
                'titel'          => $titel,
                'ersteller_id'   => get_current_user_id(),
                'ersteller_name' => $user ? $user->display_name : '',
                'freigegeben'    => 0,
                'umfang_m'       => $umfang,
                'schlagworte'    => $schlagworte,
                'ist_vorlage'    => ! empty( $_POST['ist_vorlage'] ) ? 1 : 0,
            ] );
            $id = (int) $wpdb->insert_id;
        }

        $wpdb->delete( $p . 'lsv07i_trainingsplan_session', [ 'trainingsplan_id' => $id ], [ '%d' ] );
        foreach ( $zeilen as $i => $s ) {
            if ( $s['art'] !== 'session' ) {
                $wpdb->insert( $p . 'lsv07i_trainingsplan_session', [
                    'trainingsplan_id' => $id, 'sortierung' => $i, 'art' => $s['art'],
                    'titel' => $s['titel'] ?? '', 'wdh' => (int) ( $s['wdh'] ?? 0 ),
                ] );
                continue;
            }
            $wpdb->insert( $p . 'lsv07i_trainingsplan_session', [
                'trainingsplan_id' => $id,
                'sortierung'       => $i,
                'art'              => 'session',
                'anzahl'           => $s['anzahl'],
                'strecke'          => $s['strecke'],
                'beschreibung'     => $s['beschreibung'],
                'ausruestung'      => $s['ausruestung'],
                'kommentar'        => $s['kommentar'],
                'videos'           => $s['videos'] ? wp_json_encode( $s['videos'] ) : null,
                'werkzeuge'        => $s['werkzeuge'] ? wp_json_encode( $s['werkzeuge'] ) : '',
                'abgang'           => $s['abgang'],
                'intensitaet'      => $s['intensitaet'],
            ] );
        }

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( $neu ? 'trainingsplan.create' : 'trainingsplan.update', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $id, 'ziel_name' => $titel,
            ] );
        }

        wp_send_json_success( [ 'id' => $id, 'umfang_m' => $umfang ] );
    }

    public static function freigeben() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );
        $freigegeben = ! empty( $_POST['freigegeben'] ) ? 1 : 0;

        $plan = self::eigener_plan( $id );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Kein eigener Trainingsplan.' ], 403 );

        $wpdb->update( $p . 'lsv07i_trainingsplan',
            [ 'freigegeben' => $freigegeben, 'geaendert_am' => current_time( 'mysql' ) ],
            [ 'id' => $id ], [ '%d', '%s' ], [ '%d' ]
        );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( $freigegeben ? 'trainingsplan.freigeben' : 'trainingsplan.zurueckziehen', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $id, 'ziel_name' => $plan['titel'],
            ] );
        }

        wp_send_json_success( [ 'freigegeben' => $freigegeben ] );
    }

    public static function loeschen() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );

        $plan = self::eigener_plan( $id );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Kein eigener Trainingsplan.' ], 403 );

        /* Seit 9.26.0 in den Papierkorb: Der Plan verschwindet sofort aus
           allen Listen (auch bei anderen, wenn er freigegeben war), lässt
           sich aber 30 Tage lang mit „Rückgängig" zurückholen. */
        $wpdb->update( $p . 'lsv07i_trainingsplan',
            [ 'geloescht_am' => current_time( 'mysql' ) ], [ 'id' => $id ], [ '%s' ], [ '%d' ] );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'trainingsplan.delete', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $id, 'ziel_name' => $plan['titel'],
            ] );
        }

        wp_send_json_success( [ 'id' => $id, 'titel' => $plan['titel'], 'tage' => self::PAPIERKORB_TAGE ] );
    }

    /** Eigene Pläne im Papierkorb (neueste zuerst). */
    public static function papierkorb() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT t.id, t.titel, t.geloescht_am, t.umfang_m, t.ist_vorlage,
                    ( SELECT COUNT(*) FROM {$p}lsv07i_trainingsplan_session s WHERE s.trainingsplan_id = t.id AND s.art = 'session' ) AS sessions_anzahl
               FROM {$p}lsv07i_trainingsplan t
              WHERE t.ersteller_id = %d AND t.geloescht_am IS NOT NULL
           ORDER BY t.geloescht_am DESC", get_current_user_id()
        ), ARRAY_A );
        $rows = (array) $rows;
        foreach ( $rows as &$r ) {
            $bis = strtotime( $r['geloescht_am'] ) + self::PAPIERKORB_TAGE * DAY_IN_SECONDS;
            $r['endet_am'] = gmdate( 'Y-m-d', $bis );
        }
        unset( $r );
        wp_send_json_success( [ 'plaene' => $rows ?: [], 'tage' => self::PAPIERKORB_TAGE ] );
    }

    /** Plan aus dem Papierkorb zurückholen — mit seinem alten Freigabe-Stand. */
    public static function wiederherstellen() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $id   = absint( $_POST['id'] ?? 0 );
        $plan = self::eigener_plan( $id, true );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Dieser Plan liegt nicht in deinem Papierkorb.' ], 403 );
        $wpdb->query( $wpdb->prepare(
            "UPDATE {$wpdb->prefix}lsv07i_trainingsplan SET geloescht_am = NULL WHERE id = %d", $id
        ) );
        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'trainingsplan.restore', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $id, 'ziel_name' => $plan['titel'],
            ] );
        }
        wp_send_json_success( [ 'id' => $id ] );
    }

    /** Plan aus dem Papierkorb endgültig löschen (samt Sessions und PDFs). */
    public static function endgueltig() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        $id   = absint( $_POST['id'] ?? 0 );
        $plan = self::eigener_plan( $id, true );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Dieser Plan liegt nicht in deinem Papierkorb.' ], 403 );
        self::plan_entfernen( $id );
        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'trainingsplan.purge', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $id, 'ziel_name' => $plan['titel'],
            ] );
        }
        wp_send_json_success();
    }

    /** Täglich: Pläne, die länger als 30 Tage im Papierkorb liegen, löschen. */
    public static function papierkorb_leeren() {
        global $wpdb;
        $p = $wpdb->prefix;
        if ( ! $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_trainingsplan'" ) ) return;
        self::plan_spalten_sicherstellen();
        $grenze = gmdate( 'Y-m-d H:i:s', current_time( 'timestamp' ) - self::PAPIERKORB_TAGE * DAY_IN_SECONDS );
        $ids = $wpdb->get_col( $wpdb->prepare(
            "SELECT id FROM {$p}lsv07i_trainingsplan WHERE geloescht_am IS NOT NULL AND geloescht_am < %s", $grenze
        ) );
        foreach ( (array) $ids as $id ) self::plan_entfernen( (int) $id );
    }

    private static function plan_entfernen( $id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        LSV07I_TP_Dateien::delete_all_for( $id );
        $wpdb->delete( $p . 'lsv07i_trainingsplan_session', [ 'trainingsplan_id' => $id ], [ '%d' ] );
        $wpdb->delete( $p . 'lsv07i_trainingsplan', [ 'id' => $id ], [ '%d' ] );
        /* Zuordnungen zu Mannschaftstagen gehen mit. Im Papierkorb bleiben
           sie stehen (unsichtbar) und kommen beim Wiederherstellen zurück. */
        if ( $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_tp_zuordnung'" ) ) {
            $wpdb->delete( $p . 'lsv07i_tp_zuordnung', [ 'plan_id' => $id ], [ '%d' ] );
        }
    }

    /**
     * Plan kopieren — als neuen eigenen Plan oder als Vorlage. Aus einer
     * Vorlage wird so ein Plan („Plan daraus erstellen"). Kopiert werden
     * Gliederung, Sessions, Schlagworte und PDFs; die Kopie ist privat.
     */
    public static function kopieren() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );
        $als_vorlage = ! empty( $_POST['als_vorlage'] ) ? 1 : 0;
        $quelle = $id ? self::lesbarer_plan( $id ) : null;
        if ( ! $quelle ) wp_send_json_error( [ 'message' => 'Diesen Plan kannst du nicht kopieren.' ], 403 );

        $titel = mb_substr( sanitize_text_field( wp_unslash( $_POST['titel'] ?? '' ) ), 0, 200 );
        if ( $titel === '' ) {
            $titel = ( $als_vorlage || (int) $quelle['ist_vorlage'] ) ? $quelle['titel'] : 'Kopie von ' . $quelle['titel'];
            $titel = mb_substr( $titel, 0, 200 );
        }
        $user = wp_get_current_user();
        $wpdb->insert( $p . 'lsv07i_trainingsplan', [
            'titel'          => $titel,
            'ersteller_id'   => get_current_user_id(),
            'ersteller_name' => $user ? $user->display_name : '',
            'freigegeben'    => 0,
            'umfang_m'       => (int) $quelle['umfang_m'],
            'schlagworte'    => (string) $quelle['schlagworte'],
            'ist_vorlage'    => $als_vorlage,
        ] );
        $neu = (int) $wpdb->insert_id;
        if ( ! $neu ) wp_send_json_error( [ 'message' => LSV07I_Meldung::datenbank( 'Die Kopie konnte nicht angelegt werden.' ) ] );
        $wpdb->query( $wpdb->prepare(
            "INSERT INTO {$p}lsv07i_trainingsplan_session
                    ( trainingsplan_id, sortierung, anzahl, strecke, beschreibung, ausruestung, kommentar, videos, werkzeuge, abgang, intensitaet, art, titel, wdh )
             SELECT %d, sortierung, anzahl, strecke, beschreibung, ausruestung, kommentar, videos, werkzeuge, abgang, intensitaet, art, titel, wdh
               FROM {$p}lsv07i_trainingsplan_session WHERE trainingsplan_id = %d ORDER BY sortierung, id", $neu, $id ) );
        $pdfs = LSV07I_TP_Dateien::kopieren( $id, $neu );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( $als_vorlage ? 'trainingsplan.als_vorlage' : 'trainingsplan.copy', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $neu,
                'ziel_name' => $titel . ' (aus #' . $id . ')',
            ] );
        }
        wp_send_json_success( [ 'id' => $neu, 'titel' => $titel, 'pdfs' => $pdfs, 'ist_vorlage' => $als_vorlage ] );
    }

    // ── PDFs am Plan ────────────────────────────────────────────────────────

    public static function datei_upload() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        $plan_id = absint( $_POST['plan_id'] ?? 0 );

        $plan = $plan_id ? self::eigener_plan( $plan_id ) : null;
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Kein eigener Trainingsplan.' ], 403 );

        if ( empty( $_FILES['datei'] ) ) {
            wp_send_json_error( [ 'message' => 'Keine Datei übermittelt.' ] );
        }

        $datei = LSV07I_TP_Dateien::store_upload( $plan_id, $_FILES['datei'] );
        if ( is_wp_error( $datei ) ) {
            wp_send_json_error( [ 'message' => $datei->get_error_message() ] );
        }

        global $wpdb;
        $wpdb->update( $wpdb->prefix . 'lsv07i_trainingsplan',
            [ 'geaendert_am' => current_time( 'mysql' ) ], [ 'id' => $plan_id ], [ '%s' ], [ '%d' ] );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'trainingsplan.datei_upload', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => $plan_id,
                'ziel_name' => $plan['titel'] . ' · ' . $datei['dateiname'],
            ] );
        }

        wp_send_json_success( [
            'message' => 'PDF hochgeladen.',
            'datei'   => [
                'id'        => (int) $datei['id'],
                'plan_id'   => (int) $datei['plan_id'],
                'dateiname' => $datei['dateiname'],
                'groesse'   => (int) $datei['groesse'],
            ],
            'dateien' => LSV07I_TP_Dateien::list_for( $plan_id ),
        ] );
    }

    public static function datei_delete() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        $id = absint( $_POST['id'] ?? 0 );

        $datei = $id ? LSV07I_TP_Dateien::get( $id ) : null;
        if ( ! $datei ) wp_send_json_error( [ 'message' => 'Datei nicht gefunden.' ] );

        $plan = self::eigener_plan( (int) $datei['plan_id'] );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Kein eigener Trainingsplan.' ], 403 );

        LSV07I_TP_Dateien::delete( $id );

        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'trainingsplan.datei_delete', [
                'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => (int) $datei['plan_id'],
                'ziel_name' => $plan['titel'] . ' · ' . $datei['dateiname'],
            ] );
        }

        wp_send_json_success( [ 'dateien' => LSV07I_TP_Dateien::list_for( (int) $datei['plan_id'] ) ] );
    }

    /**
     * Liefert die PDF-Bytes aus. Die Datei liegt ausserhalb des Web-Zugriffs,
     * das hier ist der einzige Weg an sie heran — deshalb wird die
     * Sichtbarkeit des Plans hier noch einmal vollständig geprüft.
     *
     * Standardmässig "inline": das Vollbild rendert die Seiten selbst mit
     * pdf.js und lädt die Datei dafür per XHR. Mit dl=1 kommt sie stattdessen
     * als Download heraus.
     */
    public static function datei_download() {
        if ( ! is_user_logged_in() ) { status_header( 403 ); echo 'Bitte anmelden.'; exit; }

        $nonce = $_REQUEST['nonce'] ?? '';
        if ( ! wp_verify_nonce( $nonce, 'lsv07i_nonce' ) ) { status_header( 403 ); echo 'Ungültige Anfrage.'; exit; }

        $perm = class_exists( 'LSV07I_Permissions' );
        $ok   = LSV07I_Access::is_intern()
             || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_TRAININGSPLAN_READ ) );
        if ( ! $ok ) { status_header( 403 ); echo 'Keine Berechtigung.'; exit; }

        self::tabellen_sicherstellen();
        $id    = absint( $_REQUEST['id'] ?? 0 );
        $datei = $id ? LSV07I_TP_Dateien::get( $id ) : null;
        if ( ! $datei || ! file_exists( $datei['path'] ) ) {
            status_header( 404 ); echo 'Datei nicht gefunden.'; exit;
        }

        /* Sichtbar wie der Plan: eigener, freigegebener — oder als Plan des
           Tages einer Mannschaft, die die Person führt (9.27.0). */
        if ( ! self::lesbarer_plan( (int) $datei['plan_id'] )
             && ! LSV07I_Ajax_TP_Planung::ueber_zuordnung_sichtbar( (int) $datei['plan_id'] ) ) {
            status_header( 403 ); echo 'Dieser Trainingsplan ist nicht freigegeben.'; exit;
        }

        $als_download = ! empty( $_REQUEST['dl'] );

        nocache_headers();
        header( 'Content-Type: application/pdf' );
        /* Über den Tresor: Die Datei liegt verschlüsselt (siehe LSV07I_Tresor). */
        $klartext_datei = LSV07I_Tresor::datei_inhalt( $datei['path'] );
        if ( $klartext_datei === null ) { status_header( 404 ); echo 'Datei nicht gefunden.'; exit; }
        // Ascii-Fallback + RFC-6266-kodierter Original-Dateiname (Umlaute etc.)
        $ascii = preg_replace( '/[^\x20-\x7E]/', '_', $datei['dateiname'] );
        header( 'Content-Disposition: ' . ( $als_download ? 'attachment' : 'inline' )
              . '; filename="' . $ascii . '"'
              . "; filename*=UTF-8''" . rawurlencode( $datei['dateiname'] ) );
        header( 'X-Content-Type-Options: nosniff' );

        if ( ob_get_level() ) ob_end_clean();
        LSV07I_Tresor::ausgeben( $klartext_datei );
        exit;
    }
}
