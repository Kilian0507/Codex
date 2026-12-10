<?php
if ( ! defined( 'ABSPATH' ) ) exit;

/**
 * Export für die Power App (9.29.0).
 *
 * Rechnet alle Daten des internen Bereichs auf das Listenmodell der Power
 * App um (powerapp/schema/listen.json) und gibt sie als eine Datei aus,
 * die das Browser-Skript auf der SharePoint-Site einspielt.
 *
 * Umrechnung
 *  - Ein Modell für alle Sparten: Personen aus lsv07i_personen und den alten
 *    Tabellen (mv_swimmers, lsv07i_trainer, tri_*, fit_*) werden über die
 *    Verknüpfungen der Migration 6.6.0 zusammengeführt; was nicht verknüpft
 *    ist, wird eigene Person. Fitness-Personen (ohne Verknüpfung) nur bei
 *    exakt gleichem Vornamen, Nachnamen und Geburtsdatum bzw. gleichem
 *    WordPress-Konto. Jede Zusammenführung steht im Bericht.
 *  - Jeder Eintrag trägt „AltID“ (Herkunft). Verknüpfungen stehen als
 *    Verweis „Liste|AltID“, Konten als „wp:ID“ — das Skript ordnet sie
 *    beim Einspielen den Microsoft-365-Konten zu.
 *  - Nicht übernommen (Entscheid des Vereins): Reflexionsbögen, Attest-
 *    Scans (nur das Ablaufdatum), Profilbilder, IP-Adressen im Protokoll,
 *    Migrations- und Fusionsprotokolle.
 *
 * Datei
 *  - Innen ein ZIP (ohne Kompression): manifest.json, daten/<Liste>.json,
 *    dateien/… (entschlüsselt).
 *  - Außen mit dem Export-Passwort verschlüsselt: „LSV07EXP1“, Salz (16),
 *    IV (12), AES-256-GCM (Schlüssel per PBKDF2-SHA256, 310.000 Runden),
 *    Tag (16) am Ende — das Skript entschlüsselt mit WebCrypto.
 *  - Nur WordPress-Administration, mit WordPress-Passwort; die Datei wird
 *    nur in den Download geschrieben, nichts bleibt auf dem Server.
 */
class LSV07I_Export_PowerApp {

    const MAGIC   = 'LSV07EXP1';
    const RUNDEN  = 310000;
    const VERSION = 1;

    /** @var array<string,array> Liste => Zeilen */
    private $daten = [];
    /** @var array<string,string> Pfad im ZIP => absoluter Pfad auf dem Server */
    private $dateien = [];
    private $bericht = [];
    /** Altverweis „mv:17“ → AltID der Person */
    private $person = [];
    private $konten = [];
    private $p;

    public static function init() {
        add_action( 'wp_ajax_lsv07i_powerapp_export', [ __CLASS__, 'ajax_export' ] );
        add_action( 'wp_ajax_lsv07i_powerapp_vorschau', [ __CLASS__, 'ajax_vorschau' ] );
    }

    // ── Zugang ─────────────────────────────────────────────────────────

    private static function nur_admin() {
        if ( ! is_user_logged_in() || ! current_user_can( 'manage_options' ) || ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) {
            wp_send_json_error( [ 'message' => 'Den Export macht nur die WordPress-Administration.' ], 403 );
        }
    }

    private static function passwort_pruefen() {
        $u = wp_get_current_user();
        $k = 'lsv07i_pa_fehl_' . $u->ID;
        if ( (int) get_transient( $k ) >= 5 ) wp_send_json_error( [ 'message' => 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' ], 429 );
        $pw = (string) wp_unslash( $_POST['wp_passwort'] ?? '' );
        if ( $pw === '' || ! wp_check_password( $pw, $u->user_pass, $u->ID ) ) {
            set_transient( $k, (int) get_transient( $k ) + 1, 15 * MINUTE_IN_SECONDS );
            wp_send_json_error( [ 'message' => 'Dein WordPress-Passwort stimmt nicht.' ], 403 );
        }
        delete_transient( $k );
    }

    /** Zahlen je Liste und Bericht, ohne Datei. */
    public static function ajax_vorschau() {
        self::nur_admin();
        $e = new self();
        $e->bauen( false );
        wp_send_json_success( [ 'listen' => array_map( 'count', $e->daten ), 'dateien' => count( $e->dateien ), 'konten' => count( $e->konten ), 'bericht' => $e->bericht ] );
    }

    public static function ajax_export() {
        self::nur_admin();
        self::passwort_pruefen();
        $pw = (string) wp_unslash( $_POST['export_passwort'] ?? '' );
        if ( strlen( $pw ) < 12 ) wp_send_json_error( [ 'message' => 'Das Export-Passwort braucht mindestens 12 Zeichen.' ] );
        if ( ! class_exists( 'ZipArchive' ) ) wp_send_json_error( [ 'message' => 'Auf diesem Server fehlt ZipArchive.' ] );
        wp_raise_memory_limit( 'admin' );
        @set_time_limit( 0 );
        $e = new self();
        $e->bauen( true );
        $bin = $e->datei( $pw );
        if ( $bin === null ) wp_send_json_error( [ 'message' => 'Die Export-Datei ließ sich nicht erstellen.' ] );
        if ( class_exists( 'LSV07I_Log' ) ) LSV07I_Log::write( 'powerapp.export', [ 'bereich' => 'System', 'details' => wp_json_encode( array_map( 'count', $e->daten ) ) ] );
        nocache_headers();
        header( 'Content-Type: application/octet-stream' );
        header( 'Content-Disposition: attachment; filename="lsv07-export-' . gmdate( 'Y-m-d' ) . '.lsv07exp"' );
        header( 'Content-Length: ' . strlen( $bin ) );
        echo $bin; // phpcs:ignore
        exit;
    }

    // ── Datei ──────────────────────────────────────────────────────────

    /** ZIP (ohne Kompression) bauen und mit dem Passwort verschlüsseln. */
    public function datei( $passwort ) {
        $tmp = wp_tempnam( 'lsv07exp' );
        $zip = new ZipArchive();
        if ( $zip->open( $tmp, ZipArchive::OVERWRITE ) !== true ) return null;
        $manifest = [
            'version'  => self::VERSION,
            'erstellt' => gmdate( 'c' ),
            'quelle'   => 'lsv07-intern ' . LSV07I_VERSION,
            'konten'   => array_values( $this->konten ),
            'listen'   => [],
            'bericht'  => $this->bericht,
        ];
        foreach ( $this->daten as $liste => $zeilen ) {
            $zip->addFromString( 'daten/' . $liste . '.json', wp_json_encode( $zeilen, JSON_UNESCAPED_UNICODE ) );
            $zip->setCompressionName( 'daten/' . $liste . '.json', ZipArchive::CM_STORE );
            $manifest['listen'][] = [ 'name' => $liste, 'anzahl' => count( $zeilen ) ];
        }
        foreach ( $this->dateien as $innen => $pfad ) {
            $inhalt = LSV07I_Tresor::datei_inhalt( $pfad );
            if ( $inhalt === null ) { $this->bericht[] = 'Datei nicht lesbar, ausgelassen: ' . $innen; continue; }
            $zip->addFromString( $innen, $inhalt );
            $zip->setCompressionName( $innen, ZipArchive::CM_STORE );
        }
        $manifest['bericht'] = $this->bericht;
        $zip->addFromString( 'manifest.json', wp_json_encode( $manifest, JSON_UNESCAPED_UNICODE ) );
        $zip->setCompressionName( 'manifest.json', ZipArchive::CM_STORE );
        $zip->close();
        $klar = file_get_contents( $tmp );
        @unlink( $tmp );
        if ( $klar === false ) return null;
        return self::verschluesseln( $klar, $passwort );
    }

    public static function verschluesseln( $klar, $passwort ) {
        $salz = random_bytes( 16 );
        $iv   = random_bytes( 12 );
        $key  = hash_pbkdf2( 'sha256', $passwort, $salz, self::RUNDEN, 32, true );
        $tag  = '';
        $ct   = openssl_encrypt( $klar, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, self::MAGIC, 16 );
        if ( $ct === false ) return null;
        return self::MAGIC . $salz . $iv . $ct . $tag;
    }

    public static function entschluesseln( $bin, $passwort ) {
        $m = strlen( self::MAGIC );
        if ( substr( $bin, 0, $m ) !== self::MAGIC || strlen( $bin ) < $m + 44 ) return null;
        $salz = substr( $bin, $m, 16 ); $iv = substr( $bin, $m + 16, 12 );
        $ct = substr( $bin, $m + 28, -16 ); $tag = substr( $bin, -16 );
        $key = hash_pbkdf2( 'sha256', $passwort, $salz, self::RUNDEN, 32, true );
        $k = openssl_decrypt( $ct, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, self::MAGIC );
        return $k === false ? null : $k;
    }

    // ── Umrechnung ─────────────────────────────────────────────────────

    public function daten() { return $this->daten; }
    public function bericht() { return $this->bericht; }
    public function dateien() { return $this->dateien; }

    private function q( $sql ) {
        global $wpdb;
        $r = $wpdb->get_results( $sql, ARRAY_A );
        return is_array( $r ) ? $r : [];
    }

    private function gibt( $tabelle ) {
        global $wpdb;
        return (bool) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $this->p . $tabelle ) ) );
    }

    private function t( $tabelle ) {
        return $this->gibt( $tabelle ) ? $this->q( "SELECT * FROM `{$this->p}{$tabelle}` ORDER BY 1" ) : [];
    }

    private function zeile( $liste, $alt, array $f, array $r = [], array $extra = [] ) {
        $z = [ 'alt' => $alt, 'f' => array_filter( $f, fn( $v ) => $v !== null && $v !== '' ) ];
        if ( $r ) $z['r'] = array_filter( $r, fn( $v ) => $v !== null && $v !== '' && $v !== [] );
        $this->daten[ $liste ][] = $z + $extra;
    }

    private static function datum( $v ) {
        $v = (string) $v;
        return ( $v === '' || strpos( $v, '0000' ) === 0 ) ? null : substr( $v, 0, 10 );
    }

    /** Ortszeit von WordPress → UTC (ISO). */
    private static function zeit( $v ) {
        $v = (string) $v;
        if ( $v === '' || strpos( $v, '0000' ) === 0 ) return null;
        return str_replace( ' ', 'T', get_gmt_from_date( $v, 'Y-m-d H:i:s' ) ) . 'Z';
    }

    private static function ja( $v ) { return (bool) (int) $v; }
    private static function zahl( $v ) { return $v === null || $v === '' ? null : 0 + $v; }
    private static function hhmm( $v ) { return $v ? substr( (string) $v, 0, 5 ) : null; }

    private function konto( $wp_id ) {
        $wp_id = (int) $wp_id;
        if ( $wp_id <= 0 ) return null;
        if ( ! isset( $this->konten[ $wp_id ] ) ) {
            $u = get_user_by( 'id', $wp_id );
            if ( ! $u ) return null;
            $this->konten[ $wp_id ] = [ 'id' => 'wp:' . $wp_id, 'email' => $u->user_email, 'name' => $u->display_name ?: $u->user_login, 'login' => $u->user_login ];
        }
        return 'wp:' . $wp_id;
    }

    private function pref( $alt_typ, $id ) {
        $k = $alt_typ . ':' . (int) $id;
        return isset( $this->person[ $k ] ) ? 'Personen|' . $this->person[ $k ] : null;
    }

    private static function gruppe( $sparte, $id ) {
        $id = (int) $id;
        return $id ? 'Gruppen|g:' . $sparte . ':' . $id : null;
    }

    private static function sparte_kurz( $s ) {
        return [ 'schwimmen' => 's', 'triathlon' => 't', 'fitness' => 'f' ][ strtolower( (string) $s ) ] ?? 's';
    }

    private static function sparte_name( $s ) {
        return [ 'schwimmen' => 'Schwimmen', 'triathlon' => 'Triathlon', 'fitness' => 'Fitness' ][ strtolower( (string) $s ) ] ?? 'Schwimmen';
    }

    private static function name_teilen( $vorname, $name ) {
        $vorname = trim( (string) $vorname ); $name = trim( (string) $name );
        if ( $vorname !== '' ) {
            if ( stripos( $name, $vorname . ' ' ) === 0 ) $name = trim( substr( $name, strlen( $vorname ) ) );
            return [ $vorname, $name !== '' ? $name : $vorname ];
        }
        if ( strpos( $name, ',' ) !== false ) { [ $n, $v ] = array_map( 'trim', explode( ',', $name, 2 ) ); return [ $v, $n ]; }
        $teile = preg_split( '/\s+/', $name );
        if ( count( $teile ) < 2 ) return [ '', $name ];
        $n = array_pop( $teile );
        return [ implode( ' ', $teile ), $n ];
    }

    /** Alles umrechnen. $dateien=false: nur zählen (Vorschau). */
    public function bauen( $mit_dateien = true ) {
        global $wpdb;
        $this->p = $wpdb->prefix;
        $this->daten = []; $this->dateien = []; $this->bericht = []; $this->person = []; $this->konten = [];
        $this->verein();
        $this->personen();
        $this->training();
        $this->mannschaftsbuch();
        $this->wettkampf( $mit_dateien );
        $this->trainingsplan( $mit_dateien );
        $this->abrechnung();
        $this->sonstiges( $mit_dateien );
        if ( ! $mit_dateien ) $this->dateien = array_fill_keys( array_keys( $this->dateien ), '' );
        return $this;
    }

    private function verein() {
        foreach ( $this->t( 'lsv07i_saisons' ) as $s ) {
            $this->zeile( 'Saisons', 'saison:' . $s['id'], [ 'Title' => $s['name'], 'Start' => self::datum( $s['start_datum'] ), 'Ende' => self::datum( $s['ende_datum'] ), 'Aktiv' => self::ja( $s['aktiv'] ) ] );
        }
        foreach ( $this->t( 'lsv07_gruppen' ) as $g ) {
            $this->zeile( 'Gruppen', 'g:s:' . $g['id'], [ 'Title' => $g['name'], 'Sparte' => 'Schwimmen', 'Sortierung' => (int) $g['sort_order'], 'Aktiv' => true ] );
        }
        foreach ( $this->t( 'lsv07i_tri_gruppen' ) as $g ) {
            $this->zeile( 'Gruppen', 'g:t:' . $g['id'], [ 'Title' => $g['name'], 'Sparte' => 'Triathlon', 'Sortierung' => (int) $g['sort_order'], 'Aktiv' => self::ja( $g['aktiv'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_fit_gruppen' ) as $g ) {
            $this->zeile( 'Gruppen', 'g:f:' . $g['id'], [ 'Title' => $g['name'], 'Sparte' => 'Fitness', 'Sortierung' => (int) $g['sort_order'], 'Aktiv' => self::ja( $g['aktiv'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_config' ) as $c ) {
            $this->zeile( 'Konfiguration', 'cfg:' . $c['cfg_key'], [ 'Title' => $c['cfg_key'], 'Wert' => (string) $c['cfg_value'] ] );
        }
    }

    // ── Personen ───────────────────────────────────────────────────────

    private function personen() {
        $P = [];   // AltID => Daten
        $add = function ( $alt, array $d ) use ( &$P ) { $P[ $alt ] = $d + [ 'sparten' => [], 'trainer' => false, 'konto' => null, 'notizen' => [] ]; };
        $mv = []; foreach ( $this->t( 'mv_swimmers' ) as $r ) $mv[ (int) $r['id'] ] = $r;
        $tr = []; foreach ( $this->t( 'lsv07i_trainer' ) as $r ) $tr[ (int) $r['id'] ] = $r;
        $ts = []; foreach ( $this->t( 'lsv07i_tri_sportler' ) as $r ) $ts[ (int) $r['id'] ] = $r;
        $tt = []; foreach ( $this->t( 'lsv07i_tri_trainer' ) as $r ) $tt[ (int) $r['id'] ] = $r;

        // 1) zentrale Personen, mit Verknüpfung zu den alten Tabellen
        foreach ( $this->t( 'lsv07i_personen' ) as $r ) {
            $alt = 'p:' . $r['id'];
            $add( $alt, [ 'vorname' => $r['vorname'], 'nachname' => $r['nachname'], 'geburt' => self::datum( $r['geburtsdatum'] ), 'geschlecht' => $r['geschlecht'], 'email' => $r['email'], 'telefon' => $r['telefon'], 'dsv' => $r['dsv_id'], 'mitglied' => $r['mitgliedsnummer'], 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
            if ( (int) $r['wp_user_id'] ) $P[ $alt ]['konto'] = (int) $r['wp_user_id'];
            if ( trim( (string) $r['notes'] ) !== '' ) $P[ $alt ]['notizen'][] = trim( $r['notes'] );
            foreach ( [ 'legacy_swimmer_id' => 'mv', 'legacy_trainer_id' => 'tr', 'legacy_tri_sportler_id' => 'ts', 'legacy_tri_trainer_id' => 'tt' ] as $sp => $typ ) {
                if ( ! empty( $r[ $sp ] ) ) $this->person[ $typ . ':' . (int) $r[ $sp ] ] = $alt;
            }
        }
        foreach ( $this->t( 'lsv07i_personen_sparten_rolle' ) as $r ) {
            $alt = 'p:' . $r['person_id'];
            if ( ! isset( $P[ $alt ] ) || ! self::ja( $r['aktiv'] ) ) continue;
            $P[ $alt ]['sparten'][ self::sparte_name( $r['sparte'] ) ] = true;
            if ( $r['rolle'] === 'trainer' ) $P[ $alt ]['trainer'] = true;
        }

        // 2) alte Tabellen: ergänzen bzw. eigene Person
        foreach ( $mv as $id => $r ) {
            $alt = $this->person[ 'mv:' . $id ] ?? null;
            if ( ! $alt || ! isset( $P[ $alt ] ) ) {
                $alt = 'mv:' . $id; $this->person[ 'mv:' . $id ] = $alt;
                $add( $alt, [ 'vorname' => $r['first_name'], 'nachname' => $r['last_name'], 'geburt' => self::datum( $r['birth_date'] ), 'geschlecht' => null, 'email' => $r['email'], 'telefon' => '', 'dsv' => $r['dsv_id'], 'mitglied' => '', 'aktiv' => self::ja( $r['active'] ), 'datenschutz' => false, 'attest' => null ] );
            }
            $P[ $alt ]['sparten']['Schwimmen'] = true;
            $P[ $alt ]['datenschutz'] = $P[ $alt ]['datenschutz'] || self::ja( $r['datenschutz'] ?? 0 );
            $P[ $alt ]['attest'] = self::datum( $r['attest_expires'] ?? '' ) ?: $P[ $alt ]['attest'];
            if ( trim( (string) ( $r['notes'] ?? '' ) ) !== '' && ! in_array( trim( $r['notes'] ), $P[ $alt ]['notizen'], true ) ) $P[ $alt ]['notizen'][] = trim( $r['notes'] );
            foreach ( [ 'geburt' => self::datum( $r['birth_date'] ), 'dsv' => $r['dsv_id'], 'email' => $r['email'] ] as $k => $v ) if ( ! $P[ $alt ][ $k ] && $v ) $P[ $alt ][ $k ] = $v;
        }
        foreach ( $tr as $id => $r ) {
            $alt = $this->person[ 'tr:' . $id ] ?? null;
            if ( ! $alt || ! isset( $P[ $alt ] ) ) {
                [ $v, $n ] = self::name_teilen( $r['vorname'] ?? '', $r['name'] );
                $alt = 'tr:' . $id; $this->person[ 'tr:' . $id ] = $alt;
                $add( $alt, [ 'vorname' => $v, 'nachname' => $n, 'geburt' => self::datum( $r['geburtsdatum'] ?? '' ), 'geschlecht' => null, 'email' => $r['email'], 'telefon' => $r['telefon'] ?? '', 'dsv' => '', 'mitglied' => '', 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
            }
            $P[ $alt ]['trainer'] = true; $P[ $alt ]['sparten']['Schwimmen'] = true;
            if ( ! $P[ $alt ]['konto'] && (int) $r['wp_user_id'] ) $P[ $alt ]['konto'] = (int) $r['wp_user_id'];
        }
        foreach ( $ts as $id => $r ) {
            $alt = $this->person[ 'ts:' . $id ] ?? null;
            if ( ! $alt || ! isset( $P[ $alt ] ) ) {
                $alt = 'ts:' . $id; $this->person[ 'ts:' . $id ] = $alt;
                $add( $alt, [ 'vorname' => $r['first_name'], 'nachname' => $r['last_name'], 'geburt' => self::datum( $r['birth_date'] ), 'geschlecht' => null, 'email' => $r['email'], 'telefon' => '', 'dsv' => '', 'mitglied' => '', 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
                if ( trim( (string) $r['notes'] ) !== '' ) $P[ $alt ]['notizen'][] = trim( $r['notes'] );
            }
            $P[ $alt ]['sparten']['Triathlon'] = true;
        }
        foreach ( $tt as $id => $r ) {
            $alt = $this->person[ 'tt:' . $id ] ?? null;
            if ( ! $alt || ! isset( $P[ $alt ] ) ) {
                [ $v, $n ] = self::name_teilen( '', $r['name'] );
                $alt = 'tt:' . $id; $this->person[ 'tt:' . $id ] = $alt;
                $add( $alt, [ 'vorname' => $v, 'nachname' => $n, 'geburt' => null, 'geschlecht' => null, 'email' => $r['email'], 'telefon' => '', 'dsv' => '', 'mitglied' => '', 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
            }
            $P[ $alt ]['trainer'] = true; $P[ $alt ]['sparten']['Triathlon'] = true;
            if ( ! $P[ $alt ]['konto'] && (int) $r['wp_user_id'] ) $P[ $alt ]['konto'] = (int) $r['wp_user_id'];
        }

        // 3) Fitness: ohne Verknüpfung — nur eindeutige Treffer zusammenführen
        $nach_name = []; $nach_konto = [];
        foreach ( $P as $alt => $d ) {
            if ( $d['geburt'] ) $nach_name[ mb_strtolower( trim( $d['vorname'] ) . '|' . trim( $d['nachname'] ) . '|' . $d['geburt'] ) ][] = $alt;
            if ( $d['konto'] ) $nach_konto[ $d['konto'] ][] = $alt;
        }
        foreach ( $this->t( 'lsv07i_fit_sportler' ) as $r ) {
            $k = mb_strtolower( trim( $r['first_name'] ) . '|' . trim( $r['last_name'] ) . '|' . self::datum( $r['birth_date'] ) );
            $treffer = self::datum( $r['birth_date'] ) ? ( $nach_name[ $k ] ?? [] ) : [];
            if ( count( $treffer ) === 1 ) {
                $alt = $treffer[0];
                $this->bericht[] = "Fitness-Sportler {$r['first_name']} {$r['last_name']} mit vorhandener Person zusammengeführt (gleicher Name und Geburtsdatum).";
            } else {
                $alt = 'fs:' . $r['id'];
                $add( $alt, [ 'vorname' => $r['first_name'], 'nachname' => $r['last_name'], 'geburt' => self::datum( $r['birth_date'] ), 'geschlecht' => null, 'email' => $r['email'], 'telefon' => '', 'dsv' => '', 'mitglied' => '', 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
                if ( trim( (string) $r['notes'] ) !== '' ) $P[ $alt ]['notizen'][] = trim( $r['notes'] );
            }
            $this->person[ 'fs:' . $r['id'] ] = $alt;
            $P[ $alt ]['sparten']['Fitness'] = true;
        }
        foreach ( $this->t( 'lsv07i_fit_trainer' ) as $r ) {
            $treffer = (int) $r['wp_user_id'] ? ( $nach_konto[ (int) $r['wp_user_id'] ] ?? [] ) : [];
            if ( count( $treffer ) === 1 ) {
                $alt = $treffer[0];
                $this->bericht[] = "Fitness-Trainer {$r['name']} mit vorhandener Person zusammengeführt (gleiches WordPress-Konto).";
            } else {
                [ $v, $n ] = self::name_teilen( '', $r['name'] );
                $alt = 'ft:' . $r['id'];
                $add( $alt, [ 'vorname' => $v, 'nachname' => $n, 'geburt' => null, 'geschlecht' => null, 'email' => $r['email'], 'telefon' => '', 'dsv' => '', 'mitglied' => '', 'aktiv' => self::ja( $r['aktiv'] ), 'datenschutz' => false, 'attest' => null ] );
                if ( (int) $r['wp_user_id'] ) $P[ $alt ]['konto'] = (int) $r['wp_user_id'];
            }
            $this->person[ 'ft:' . $r['id'] ] = $alt;
            $P[ $alt ]['trainer'] = true; $P[ $alt ]['sparten']['Fitness'] = true;
        }

        // Ausgabe Personen + Atteste
        foreach ( $P as $alt => $d ) {
            $vor = trim( (string) $d['vorname'] ); $nach = trim( (string) $d['nachname'] );
            if ( $nach === '' && $vor === '' ) { $nach = '(ohne Namen)'; $this->bericht[] = "Person {$alt} ohne Namen."; }
            if ( $vor === '' ) $vor = '-';
            if ( $nach === '' ) $nach = '-';
            $this->zeile( 'Personen', $alt, [
                'Title' => $nach . ', ' . $vor, 'Vorname' => $vor, 'Nachname' => $nach, 'Geburtsdatum' => $d['geburt'],
                'Geschlecht' => in_array( $d['geschlecht'], [ 'w', 'm', 'd' ], true ) ? $d['geschlecht'] : null,
                'DSVID' => $d['dsv'], 'Mitgliedsnummer' => $d['mitglied'], 'IstTrainer' => $d['trainer'],
                'Sparten' => array_keys( $d['sparten'] ), 'Notizen' => implode( "\n\n", $d['notizen'] ),
                'Datenschutz' => $d['datenschutz'], 'Aktiv' => $d['aktiv'],
            ], [], $d['konto'] ? [ 'k' => [ 'Konto' => $this->konto( $d['konto'] ) ] ] : [] );
            if ( $d['attest'] ) $this->zeile( 'Atteste', 'attest:' . $alt, [ 'GueltigBis' => $d['attest'] ], [ 'Person' => 'Personen|' . $alt ] );
        }

        // Gruppenzugehörigkeit (doppelte fallen weg)
        $gesehen = [];
        $pg = function ( $person, $gruppe, $rolle ) use ( &$gesehen ) {
            if ( ! $person || ! $gruppe ) return;
            $k = $person . '|' . $gruppe . '|' . $rolle;
            if ( isset( $gesehen[ $k ] ) ) return;
            $gesehen[ $k ] = true;
            $this->zeile( 'PersonGruppe', 'pg:' . md5( $k ), [ 'Rolle' => $rolle ], [ 'Person' => $person, 'Gruppe' => $gruppe ] );
        };
        foreach ( $this->t( 'lsv07i_personen_mannschaft' ) as $r ) $pg( 'Personen|p:' . $r['person_id'], self::gruppe( self::sparte_kurz( $r['sparte'] ), $r['mannschaft_id'] ), $r['rolle'] === 'trainer' ? 'Trainer' : 'Sportler' );
        foreach ( $mv as $id => $r ) if ( (int) $r['team_id'] ) $pg( $this->pref( 'mv', $id ), self::gruppe( 's', $r['team_id'] ), 'Sportler' );
        foreach ( $this->t( 'lsv07i_swimmer_gruppen' ) as $r ) $pg( $this->pref( 'mv', $r['swimmer_id'] ), self::gruppe( 's', $r['gruppe_id'] ), 'Sportler' );
        foreach ( $this->t( 'lsv07i_trainer_mannschaft' ) as $r ) $pg( $this->pref( 'tr', $r['trainer_id'] ), self::gruppe( 's', $r['mannschaft_id'] ), 'Trainer' );
        foreach ( $this->t( 'lsv07i_tri_sportler_gruppe' ) as $r ) $pg( $this->pref( 'ts', $r['sportler_id'] ), self::gruppe( 't', $r['gruppe_id'] ), 'Sportler' );
        foreach ( $this->t( 'lsv07i_tri_trainer_gruppe' ) as $r ) $pg( $this->pref( 'tt', $r['trainer_id'] ), self::gruppe( 't', $r['gruppe_id'] ), 'Trainer' );
        foreach ( $this->t( 'lsv07i_fit_sportler_gruppe' ) as $r ) $pg( $this->pref( 'fs', $r['sportler_id'] ), self::gruppe( 'f', $r['gruppe_id'] ), 'Sportler' );
        foreach ( $this->t( 'lsv07i_fit_trainer_gruppe' ) as $r ) $pg( $this->pref( 'ft', $r['trainer_id'] ), self::gruppe( 'f', $r['gruppe_id'] ), 'Trainer' );

        // Kontakte, Trainer-Nachweise, Bankdaten
        foreach ( $this->t( 'lsv07i_kontakte' ) as $r ) {
            $this->zeile( 'Kontakte', 'kontakt:' . $r['id'], [ 'Title' => $r['name'], 'Telefon' => $r['telefon'], 'EMail' => $r['email'], 'Sortierung' => (int) $r['sort_order'] ], [ 'Person' => $this->pref( 'mv', $r['swimmer_id'] ) ] );
        }
        foreach ( $tr as $id => $r ) {
            $f = [ 'Trainervertrag' => self::ja( $r['trainervertrag'] ?? 0 ), 'Fuehrungszeugnis' => self::datum( $r['fuehrungszeugnis'] ?? '' ), 'Verhaltenskodex' => self::ja( $r['verhaltenskodex'] ?? 0 ),
                   'Datenschutz' => self::ja( $r['datenschutz'] ?? 0 ), 'Rettungsschwimmer' => self::datum( $r['rettungsschwimmer'] ?? '' ), 'Trainerlizenz' => self::ja( $r['trainerlizenz'] ?? 0 ),
                   'Lizenznummer' => $r['lizenznummer'] ?? '', 'LizenzGueltig' => self::datum( $r['lizenz_gueltig'] ?? '' ), 'EMailPrivat' => $r['email_privat'] ?? '', 'Telefon' => $r['telefon'] ?? '' ];
            $this->zeile( 'TrainerNachweise', 'nachweis:tr:' . $id, $f, [ 'Person' => $this->pref( 'tr', $id ) ] );
        }
        foreach ( $this->t( 'lsv07i_trainer_stammdaten' ) as $r ) {
            $wp = (int) ( $tr[ (int) $r['trainer_id'] ]['wp_user_id'] ?? 0 );
            $this->zeile( 'TrainerBank', 'bank:' . $r['id'], [ 'Title' => $r['empfaenger_name'], 'IBAN' => $r['iban'], 'BIC' => $r['bic'], 'Strasse' => $r['strasse'], 'PLZ' => $r['plz'], 'Ort' => $r['ort'], 'Stundensatz' => self::zahl( $r['stundensatz'] ), 'VorbereitungAktiv' => self::ja( $r['vorbereitung_aktiv'] ) ],
                [ 'Person' => $this->pref( 'tr', $r['trainer_id'] ) ], $wp ? [ 'autor' => $this->konto( $wp ) ] : [] );
            if ( ! $wp ) $this->bericht[] = "Bankdaten {$r['id']}: Trainer ohne WordPress-Konto — nur der Vorstand sieht sie.";
        }
    }

    // ── Training ───────────────────────────────────────────────────────

    private function training() {
        foreach ( [ 's' => 'lsv07i_training_slots', 't' => 'lsv07i_tri_slots', 'f' => 'lsv07i_fit_slots' ] as $sp => $tab ) {
            foreach ( $this->t( $tab ) as $r ) {
                $this->zeile( 'Trainingszeiten', "slot:$sp:" . $r['id'], [ 'Wochentag' => (int) $r['wochentag'], 'Von' => self::hhmm( $r['zeit_von'] ), 'Bis' => self::hhmm( $r['zeit_bis'] ) ],
                    [ 'Saison' => 'Saisons|saison:' . $r['saison_id'], 'Gruppe' => self::gruppe( $sp, $r['mannschaft_id'] ?? $r['gruppe_id'] ) ] );
            }
        }
        foreach ( $this->t( 'lsv07i_training_ausfall' ) as $r ) {
            $this->zeile( 'Trainingsausfall', 'ausfall:' . $r['id'], [ 'Title' => $r['grund'], 'Datum' => self::datum( $r['training_datum'] ) ], [ 'Trainingszeit' => 'Trainingszeiten|slot:s:' . $r['slot_id'] ] );
        }
        // Anwesenheit: Schwimmen
        foreach ( $this->t( 'lsv07i_anwesenheit' ) as $r ) {
            $this->zeile( 'Anwesenheit', 'anw:s:' . $r['id'], [ 'Title' => $r['kommentar'], 'Datum' => self::datum( $r['training_datum'] ), 'Ausgefallen' => self::ja( $r['ausgefallen'] ) ],
                [ 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ), 'Trainingszeit' => (int) $r['slot_id'] ? 'Trainingszeiten|slot:s:' . $r['slot_id'] : null ] );
        }
        foreach ( $this->t( 'lsv07i_anwesenheit_eintraege' ) as $r ) {
            $trainer = $r['teilnehmer_typ'] === 'trainer';
            $per = $this->pref( $trainer ? 'tr' : 'mv', $r['teilnehmer_id'] );
            if ( ! $per ) continue;
            $this->zeile( 'AnwesenheitEintrag', 'anwe:s:' . $r['id'], [ 'Rolle' => $trainer ? 'Trainer' : 'Sportler', 'Status' => self::status3( $r['status'] ) ], [ 'Anwesenheit' => 'Anwesenheit|anw:s:' . $r['anwesenheit_id'], 'Person' => $per ] );
        }
        // Triathlon, Fitness
        foreach ( [ 't' => [ 'lsv07i_tri_anwesenheit', 'lsv07i_tri_anwesenheit_eintraege', 'ts' ], 'f' => [ 'lsv07i_fit_anwesenheit', 'lsv07i_fit_anwesenheit_eintraege', 'fs' ] ] as $sp => [ $ta, $te, $typ ] ) {
            foreach ( $this->t( $ta ) as $r ) {
                $this->zeile( 'Anwesenheit', "anw:$sp:" . $r['id'], [ 'Datum' => self::datum( $r['training_datum'] ), 'Ausgefallen' => self::ja( $r['ausgefallen'] ), 'Ausfallgrund' => $r['ausfall_grund'] ?? '' ],
                    [ 'Gruppe' => self::gruppe( $sp, $r['gruppe_id'] ), 'Trainingszeit' => (int) $r['slot_id'] ? "Trainingszeiten|slot:$sp:" . $r['slot_id'] : null ] );
            }
            foreach ( $this->t( $te ) as $r ) {
                $per = $this->pref( $typ, $r['sportler_id'] );
                if ( ! $per ) continue;
                $this->zeile( 'AnwesenheitEintrag', "anwe:$sp:" . $r['id'], [ 'Rolle' => 'Sportler', 'Status' => self::status3( $r['status'] ) ], [ 'Anwesenheit' => "Anwesenheit|anw:$sp:" . $r['anwesenheit_id'], 'Person' => $per ] );
            }
        }
        foreach ( $this->t( 'lsv07i_anwesenheit_ausschluss' ) as $r ) {
            $this->zeile( 'AnwesenheitAusschluss', 'aus:' . $r['id'], [], [ 'Trainingszeit' => 'Trainingszeiten|slot:s:' . $r['slot_id'], 'Person' => $this->pref( 'tr', $r['trainer_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_springer' ) as $r ) {
            $this->zeile( 'Springer', 'springer:' . $r['id'], [ 'Datum' => self::datum( $r['training_datum'] ) ], [ 'Trainingszeit' => 'Trainingszeiten|slot:s:' . $r['slot_id'], 'Person' => $this->pref( 'tr', $r['trainer_id'] ) ] );
        }
    }

    private static function status3( $s ) {
        $s = (string) $s;
        if ( in_array( $s, [ 'anwesend', 'abwesend', 'entschuldigt' ], true ) ) return $s;
        return in_array( $s, [ 'krank', 'beurlaubt' ], true ) ? 'entschuldigt' : 'abwesend';
    }

    private function mannschaftsbuch() {
        foreach ( $this->t( 'lsv07i_mb_tag' ) as $r ) {
            $this->zeile( 'MBTag', 'mbtag:' . $r['id'], [ 'Datum' => self::datum( $r['datum'] ), 'Dokumentation' => $r['dokumentation'], 'Bahnen' => $r['bahnen'] ],
                [ 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ), 'Anwesenheit' => (int) $r['anwesenheit_id'] ? 'Anwesenheit|anw:s:' . $r['anwesenheit_id'] : null ] );
        }
        foreach ( $this->t( 'lsv07i_mb_anwesenheit' ) as $r ) {
            $per = $this->pref( 'mv', $r['schwimmer_id'] );
            if ( ! $per ) continue;
            $this->zeile( 'MBAnwesenheit', 'mbanw:' . $r['id'], [ 'Status' => $r['status'], 'Verspaetung' => (int) $r['verspaetung'], 'VerspaetungGrund' => $r['verspaetung_grund'] ], [ 'Tag' => 'MBTag|mbtag:' . $r['tag_id'], 'Person' => $per ] );
        }
        foreach ( $this->t( 'lsv07i_mb_eintrag' ) as $r ) {
            $this->zeile( 'MBEintrag', 'mbe:' . $r['id'], [ 'Art' => $r['art'] === 'aufgabe' ? 'aufgabe' : 'vermerk', 'Kategorie' => $r['kategorie'], 'Text' => $r['text'], 'Erledigt' => self::ja( $r['erledigt'] ) ],
                [ 'Tag' => (int) $r['tag_id'] ? 'MBTag|mbtag:' . $r['tag_id'] : null, 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ), 'Person' => (int) $r['schwimmer_id'] ? $this->pref( 'mv', $r['schwimmer_id'] ) : null ] );
        }
    }

    // ── Wettkampf ──────────────────────────────────────────────────────

    private function wettkampf( $mit_dateien ) {
        $wg = [];
        foreach ( $this->t( 'lsv07i_wettkampf_mannschaft' ) as $r ) $wg[ (int) $r['wettkampf_id'] ][] = self::gruppe( 's', $r['mannschaft_id'] );
        foreach ( $this->t( 'lsv07i_wettkampf' ) as $r ) {
            $extra = (int) ( $r['freigegeben_von'] ?? 0 ) ? [ 'k' => [ 'FreigegebenVon' => $this->konto( $r['freigegeben_von'] ) ] ] : [];
            $this->zeile( 'Wettkaempfe', 'wk:' . $r['id'], [
                'Title' => $r['name'], 'Ort' => $r['ort'], 'Von' => self::datum( $r['datum_von'] ), 'Bis' => self::datum( $r['datum_bis'] ),
                'Meldeschluss' => self::zeit( $r['meldeschluss'] ?? '' ), 'Pauschale' => self::zahl( $r['pauschale'] ), 'Freigegeben' => self::ja( $r['freigegeben'] ),
                'OhneAusschreibung' => self::ja( $r['ohne_ausschreibung'] ?? 0 ), 'FreigegebenAm' => self::zeit( $r['freigegeben_am'] ?? '' ),
                'MailFreigabe' => self::ja( $r['mail_approve_gesendet'] ?? 0 ), 'MailMeldeergebnis' => self::ja( $r['mail_meldeergebnis_gesendet'] ?? 0 ), 'MailProtokoll' => self::ja( $r['mail_protokoll_gesendet'] ?? 0 ),
            ], [ 'Gruppen' => array_values( array_filter( $wg[ (int) $r['id'] ] ?? [] ) ) ], $extra );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_tage' ) as $r ) {
            $this->zeile( 'WettkampfTage', 'wktag:' . $r['id'], [ 'Datum' => self::datum( $r['datum'] ), 'AbschnittePlan' => (int) $r['abschnitte_plan'] ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'] ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_anwesenheit' ) as $r ) {
            $this->zeile( 'WettkampfAnwesenheit', 'wkanw:' . $r['id'], [], [ 'Tag' => 'WettkampfTage|wktag:' . $r['wettkampf_tag_id'], 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_anw_eintraege' ) as $r ) {
            $trainer = $r['teilnehmer_typ'] === 'trainer';
            $per = $this->pref( $trainer ? 'tr' : 'mv', $r['teilnehmer_id'] );
            if ( ! $per ) continue;
            $this->zeile( 'WettkampfAnwEintrag', 'wkanwe:' . $r['id'], [ 'Rolle' => $trainer ? 'Trainer' : 'Sportler', 'Status' => self::status3( $r['status'] ), 'Abschnitte' => (int) $r['abschnitte'] ],
                [ 'WkAnwesenheit' => 'WettkampfAnwesenheit|wkanw:' . $r['wk_anwesenheit_id'], 'Person' => $per ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_link' ) as $r ) {
            $this->zeile( 'WettkampfLinks', 'wklink:' . $r['id'], [ 'Title' => $r['titel'], 'Adresse' => [ 'url' => $r['url'], 'text' => $r['titel'] ], 'Sortierung' => (int) $r['sortierung'] ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'] ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_erinnerung' ) as $r ) {
            $this->zeile( 'WettkampfErinnerung', 'wkerin:' . $r['id'], [ 'Title' => $r['email'] ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'] ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_mail_empfaenger' ) as $r ) {
            $this->zeile( 'WettkampfMailEmpfaenger', 'wkmail:' . $r['id'], [ 'Title' => $r['email'], 'Freigabeanfrage' => self::ja( $r['freigabe_anfrage'] ), 'ErinnerungMeldeergebnis' => self::ja( $r['erinnerung_meldeergebnis'] ), 'ErinnerungProtokoll' => self::ja( $r['erinnerung_protokoll'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_wettkampf_dokument' ) as $r ) {
            $innen = 'dateien/wettkampf/' . $r['id'] . '-' . sanitize_file_name( $r['dateiname'] );
            $typ = in_array( $r['typ'], [ 'ausschreibung', 'meldeergebnis', 'protokoll' ], true ) ? $r['typ'] : 'sonstiges';
            $this->zeile( 'WettkampfDokumente', 'wkdok:' . $r['id'], [ 'Title' => $r['dateiname'], 'Typ' => $typ ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'] ], [ 'datei' => $innen, 'name' => $r['dateiname'] ] );
            $this->dateien[ $innen ] = $mit_dateien && class_exists( 'LSV07I_Wettkampf_Dateien' ) ? trailingslashit( LSV07I_Wettkampf_Dateien::dir_for( $r['wettkampf_id'] ) ) . $r['gespeichert_als'] : '';
        }
        foreach ( $this->t( 'lsv07i_wettkampf_wk' ) as $r ) {
            $this->zeile( 'WettkampfListe', 'wkl:' . $r['id'], [
                'Nr' => $r['nr'], 'Art' => $r['art'] ?? '', 'Abschnitt' => $r['abschnitt'], 'Strecke' => $r['strecke'], 'IstStaffel' => self::ja( $r['ist_staffel'] ),
                'Geschlecht' => $r['geschlecht'], 'JgVon' => (int) $r['jg_von'] ?: null, 'JgBis' => (int) $r['jg_bis'] ?: null,
                'Wertungen' => (string) ( $r['wertungen'] ?? '' ), 'Pflicht' => (string) ( $r['pflicht'] ?? '' ), 'Sortierung' => (int) $r['sortierung'], 'Quelle' => $r['quelle'],
            ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'] ] );
        }
        foreach ( $this->t( 'lsv07i_meldung' ) as $r ) {
            // Abschnitte je Schwimmer: alte Schwimmer-ID → AltID der Person
            $aus = json_decode( (string) ( $r['abschnitte_aus'] ?? '' ), true );
            $aus_neu = [];
            // als Liste [{p: AltID der Person, a: [Abschnitte]}] — die App kann Schlüssel eines Objekts nicht durchlaufen
            foreach ( is_array( $aus ) ? $aus : [] as $sid => $l ) { $per = $this->pref( 'mv', $sid ); if ( $per && is_array( $l ) ) $aus_neu[] = [ 'p' => substr( $per, strlen( 'Personen|' ) ), 'a' => array_values( array_map( 'strval', $l ) ) ]; }
            $this->zeile( 'Meldungen', 'meld:' . $r['id'], [ 'Abschnitte' => (int) $r['abschnitte'], 'Wettkampfnummern' => (int) $r['wettkampfnummern'],
                'OhneWk' => (string) ( $r['ohne_wk'] ?? '' ), 'AbschnitteAus' => $aus_neu ? wp_json_encode( $aus_neu ) : '' ], [ 'Wettkampf' => 'Wettkaempfe|wk:' . $r['wettkampf_id'], 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ] );
        }
        $wk_bis = [];
        foreach ( $this->q( "SELECT m.id, w.datum_bis FROM {$this->p}lsv07i_meldung m JOIN {$this->p}lsv07i_wettkampf w ON w.id = m.wettkampf_id" ) as $r ) $wk_bis[ (int) $r['id'] ] = $r['datum_bis'];
        foreach ( $this->t( 'lsv07i_meldung_start' ) as $r ) {
            $attest = self::datum( $r['attest_bis'] ?? '' );
            $this->zeile( 'MeldungStarts', 'start:' . $r['id'], [
                'IstStaffel' => self::ja( $r['ist_staffel'] ?? 0 ), 'Name' => $r['schwimmer_name'], 'Jahrgang' => (int) $r['jahrgang'] ?: null, 'Abschnitt' => $r['abschnitt'], 'WettkampfNr' => $r['wettkampf_nr'],
                'Strecke' => $r['strecke'], 'Meldezeit' => $r['meldezeit'], 'AttestOk' => $attest ? $attest >= (string) ( $wk_bis[ (int) $r['meldung_id'] ] ?? '' ) : false, 'Sortierung' => (int) $r['sortierung'],
            ], [ 'Meldung' => 'Meldungen|meld:' . $r['meldung_id'], 'Person' => (int) $r['schwimmer_id'] ? $this->pref( 'mv', $r['schwimmer_id'] ) : null ] );
        }
        foreach ( $this->t( 'lsv07i_bestzeiten' ) as $r ) {
            $this->zeile( 'Bestzeiten', 'bz:' . $r['id'], [ 'Name' => $r['swimmer_name'], 'Strecke' => $r['strecke'], 'Zeit' => $r['zeit_raw'], 'Sekunden' => self::zahl( $r['zeit_sek'] ), 'ImportiertAm' => self::zeit( $r['importiert_am'] ) ],
                [ 'Person' => (int) $r['swimmer_id'] ? $this->pref( 'mv', $r['swimmer_id'] ) : null, 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_abzeichen' ) as $r ) {
            $extra = [];
            if ( $r['bild'] !== '' && class_exists( 'LSV07I_Ajax_Abzeichen' ) ) {
                $innen = 'dateien/abzeichen/' . $r['id'] . '-' . sanitize_file_name( $r['bild'] );
                $this->dateien[ $innen ] = $mit_dateien ? LSV07I_Ajax_Abzeichen::ordner() . '/' . $r['bild'] : '';
                $extra = [ 'bild' => [ 'Bild' => $innen ] ];
            }
            $this->zeile( 'Abzeichen', 'abz:' . $r['id'], [ 'Title' => $r['name'], 'Sortierung' => (int) $r['sortierung'] ], [ 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ], $extra );
        }
        foreach ( $this->t( 'lsv07i_abzeichen_vergabe' ) as $r ) {
            $this->zeile( 'AbzeichenVergabe', 'abzv:' . $r['id'], [ 'VergebenAm' => self::datum( $r['vergeben_am'] ) ], [ 'Abzeichen' => 'Abzeichen|abz:' . $r['abzeichen_id'], 'Person' => $this->pref( 'mv', $r['swimmer_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_schwimmer_dateien' ) as $r ) {
            if ( $r['art'] === 'attest' ) continue;   // Entscheid: keine Attest-Scans
            $innen = 'dateien/schwimmer/' . $r['id'] . '-' . sanitize_file_name( $r['dateiname'] );
            $this->zeile( 'SchwimmerDokumente', 'sdok:' . $r['id'], [ 'Title' => $r['dateiname'], 'Art' => $r['art'], 'Kommentar' => $r['kommentar'] ], [ 'Person' => $this->pref( 'mv', $r['schwimmer_id'] ) ], [ 'datei' => $innen, 'name' => $r['dateiname'] ] );
            $this->dateien[ $innen ] = $mit_dateien && class_exists( 'LSV07I_Schwimmer_Dateien' ) ? trailingslashit( LSV07I_Schwimmer_Dateien::dir_for( $r['schwimmer_id'] ) ) . $r['gespeichert_als'] : '';
        }
    }

    // ── Trainingsplan ──────────────────────────────────────────────────

    private function trainingsplan( $mit_dateien ) {
        $sess = [];
        foreach ( $this->gibt( 'lsv07i_trainingsplan_session' ) ? $this->q( "SELECT * FROM {$this->p}lsv07i_trainingsplan_session ORDER BY trainingsplan_id, sortierung, id" ) : [] as $s ) {
            $z = [ 'art' => $s['art'] ?: 'session', 'anzahl' => $s['anzahl'], 'strecke' => $s['strecke'], 'beschreibung' => (string) $s['beschreibung'], 'ausruestung' => $s['ausruestung'],
                   'kommentar' => (string) $s['kommentar'], 'videos' => (string) $s['videos'], 'werkzeuge' => $s['werkzeuge'], 'abgang' => (int) $s['abgang'], 'intensitaet' => $s['intensitaet'],
                   'titel' => $s['titel'] ?? '', 'wdh' => (int) ( $s['wdh'] ?? 0 ) ];
            $sess[ (int) $s['trainingsplan_id'] ][] = array_filter( $z, fn( $v ) => $v !== '' && $v !== 0 && $v !== null ) + [ 'art' => $z['art'] ];
        }
        foreach ( $this->t( 'lsv07i_trainingsplan' ) as $r ) {
            $zeilen = $sess[ (int) $r['id'] ] ?? [];
            $int = array_values( array_unique( array_filter( array_column( $zeilen, 'intensitaet' ) ) ) );
            $this->zeile( 'Trainingsplaene', 'tp:' . $r['id'], [
                'Title' => $r['titel'], 'Inhalt' => wp_json_encode( $zeilen, JSON_UNESCAPED_UNICODE ), 'Freigegeben' => self::ja( $r['freigegeben'] ), 'IstVorlage' => self::ja( $r['ist_vorlage'] ?? 0 ),
                'Schlagworte' => $r['schlagworte'] ?? '', 'Intensitaeten' => implode( ',', $int ), 'UmfangM' => (int) ( $r['umfang_m'] ?? 0 ), 'GeloeschtAm' => self::zeit( $r['geloescht_am'] ?? '' ),
            ], [], (int) $r['ersteller_id'] ? [ 'autor' => $this->konto( $r['ersteller_id'] ) ] : [] );
        }
        foreach ( $this->t( 'lsv07i_trainingsplan_vorlage' ) as $r ) {
            $this->zeile( 'TPVorlagen', 'tpv:' . $r['id'], [ 'Title' => $r['strecke'], 'Anzahl' => $r['anzahl'], 'Beschreibung' => $r['beschreibung'], 'Ausruestung' => $r['ausruestung'], 'Kommentar' => $r['kommentar'],
                'Videos' => $r['videos'] ?? '', 'Werkzeuge' => $r['werkzeuge'] ?? '', 'Abgang' => (int) ( $r['abgang'] ?? 0 ), 'Intensitaet' => $r['intensitaet'] ?? '', 'Freigegeben' => self::ja( $r['freigegeben'] ) ],
                [], (int) $r['ersteller_id'] ? [ 'autor' => $this->konto( $r['ersteller_id'] ) ] : [] );
        }
        foreach ( $this->t( 'lsv07i_tp_datei' ) as $r ) {
            $innen = 'dateien/trainingsplan/' . $r['id'] . '-' . sanitize_file_name( $r['dateiname'] );
            $this->zeile( 'TPDateien', 'tpd:' . $r['id'], [ 'Title' => $r['dateiname'], 'Sortierung' => (int) $r['sortierung'] ], [ 'Plan' => 'Trainingsplaene|tp:' . $r['plan_id'] ], [ 'datei' => $innen, 'name' => $r['dateiname'] ] );
            $this->dateien[ $innen ] = $mit_dateien && class_exists( 'LSV07I_TP_Dateien' ) ? trailingslashit( LSV07I_TP_Dateien::dir_for( $r['plan_id'] ) ) . $r['gespeichert_als'] : '';
        }
        foreach ( $this->t( 'lsv07i_tp_zuordnung' ) as $r ) {
            $this->zeile( 'TPZuordnung', 'tpz:' . $r['id'], [ 'Datum' => self::datum( $r['datum'] ) ], [ 'Plan' => 'Trainingsplaene|tp:' . $r['plan_id'], 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_tp_ziel' ) as $r ) {
            $this->zeile( 'TPZiel', 'tpziel:' . $r['id'], [ 'Woche' => self::datum( $r['woche'] ), 'Meter' => (int) $r['meter'] ], [ 'Gruppe' => self::gruppe( 's', $r['mannschaft_id'] ) ] );
        }
    }

    // ── Abrechnung ─────────────────────────────────────────────────────

    private function abrechnung() {
        $wp_von = []; foreach ( $this->t( 'lsv07i_trainer' ) as $r ) $wp_von[ (int) $r['id'] ] = (int) $r['wp_user_id'];
        $autor = [];
        foreach ( $this->t( 'lsv07i_abrechnung' ) as $r ) {
            $wp = $wp_von[ (int) $r['trainer_id'] ] ?? 0;
            $autor[ (int) $r['id'] ] = $wp ? $this->konto( $wp ) : null;
            $status = in_array( $r['abr_status'], [ 'entwurf', 'eingereicht', 'zurueckgegeben', 'genehmigt' ], true ) ? $r['abr_status'] : 'entwurf';
            if ( self::ja( $r['bezahlt'] ) ) $status = 'bezahlt';
            $this->zeile( 'Abrechnungen', 'abr:' . $r['id'], [
                'Bereich' => self::sparte_name( $r['bereich'] ), 'Quartal' => $r['quartal'], 'Jahr' => (int) $r['jahr'], 'Status' => $status, 'Kommentar' => $r['kommentar'],
                'EingereichtAm' => self::zeit( $r['eingereicht_am'] ), 'Rueckgabegrund' => $r['rueckgabe_grund'], 'SatzFest' => self::zahl( $r['satz_fest'] ), 'GesamtFest' => self::zahl( $r['gesamt_fest'] ), 'Archiviert' => self::ja( $r['archiviert'] ),
            ], [ 'Person' => $this->pref( 'tr', $r['trainer_id'] ) ], $autor[ (int) $r['id'] ] ? [ 'autor' => $autor[ (int) $r['id'] ] ] : [] );
            foreach ( [ 'genehmigt' => $r['genehmigt_am'], 'bezahlt' => $r['bezahlt_am'] ] as $vorgang => $am ) {
                if ( ! self::zeit( $am ) ) continue;
                $this->zeile( 'AbrPruefung', "abrp:$vorgang:" . $r['id'], [ 'AbrechnungID' => 0, 'Vorgang' => $vorgang, 'Betrag' => self::zahl( $r['gesamt_fest'] ), 'Grund' => 'Übernommen aus dem internen Bereich (' . self::zeit( $am ) . ')' ],
                    [ 'Person' => $this->pref( 'tr', $r['trainer_id'] ) ], [ 'id_von' => [ 'AbrechnungID' => 'Abrechnungen|abr:' . $r['id'] ] ] );
            }
            if ( ! $wp ) $this->bericht[] = "Abrechnung {$r['id']}: Trainer ohne WordPress-Konto — nur der Vorstand sieht sie.";
        }
        $a = fn( $id ) => isset( $autor[ (int) $id ] ) && $autor[ (int) $id ] ? [ 'autor' => $autor[ (int) $id ] ] : [];
        foreach ( $this->t( 'lsv07i_abr_trainingstage' ) as $r ) {
            $q = in_array( $r['quelle'], [ 'anwesenheit', 'springer' ], true ) ? $r['quelle'] : 'manuell';
            $this->zeile( 'AbrTrainingstage', 'abrt:' . $r['id'], [ 'Title' => $r['mannschaft_name'], 'Datum' => self::datum( $r['datum'] ), 'Stunden' => self::zahl( $r['stunden'] ), 'StundenPlan' => self::zahl( $r['stunden_plan'] ),
                'Quelle' => $q, 'Begruendung' => $r['begruendung'], 'Vorbereitung' => self::ja( $r['vorbereitung_aktiv'] ), 'Geloescht' => self::ja( $r['manuell_geloescht'] ) ],
                [ 'Abrechnung' => 'Abrechnungen|abr:' . $r['abrechnung_id'], 'Anwesenheit' => (int) $r['anwesenheit_id'] ? 'Anwesenheit|anw:s:' . $r['anwesenheit_id'] : null ], $a( $r['abrechnung_id'] ) );
        }
        foreach ( $this->t( 'lsv07i_abr_kilometer' ) as $r ) {
            $this->zeile( 'AbrKilometer', 'abrk:' . $r['id'], [ 'Title' => $r['beschreibung'], 'Datum' => self::datum( $r['datum'] ), 'Km' => self::zahl( $r['km'] ), 'Tage' => (int) $r['tage'], 'Satz' => self::zahl( $r['satz'] ), 'Betrag' => self::zahl( $r['betrag'] ) ],
                [ 'Abrechnung' => 'Abrechnungen|abr:' . $r['abrechnung_id'] ], $a( $r['abrechnung_id'] ) );
        }
        foreach ( $this->t( 'lsv07i_abr_sonder' ) as $r ) {
            $this->zeile( 'AbrSonder', 'abrs:' . $r['id'], [ 'Title' => $r['beschreibung'], 'Datum' => self::datum( $r['datum'] ), 'Stunden' => self::zahl( $r['stunden'] ), 'Geloescht' => self::ja( $r['manuell_geloescht'] ) ],
                [ 'Abrechnung' => 'Abrechnungen|abr:' . $r['abrechnung_id'] ], $a( $r['abrechnung_id'] ) );
        }
        foreach ( $this->t( 'lsv07i_abr_wettkampf' ) as $r ) {
            $this->zeile( 'AbrWettkampf', 'abrw:' . $r['id'], [ 'Title' => $r['name'], 'Datum' => self::datum( $r['datum'] ), 'Abschnitte' => (int) $r['abschnitte'], 'Pauschale' => self::zahl( $r['pauschale'] ), 'Betrag' => self::zahl( $r['betrag'] ), 'Quelle' => $r['quelle'], 'Geloescht' => self::ja( $r['manuell_geloescht'] ) ],
                [ 'Abrechnung' => 'Abrechnungen|abr:' . $r['abrechnung_id'], 'WettkampfTag' => (int) $r['wettkampf_tag_id'] ? 'WettkampfTage|wktag:' . $r['wettkampf_tag_id'] : null, 'Gruppe' => (int) $r['mannschaft_id'] ? self::gruppe( 's', $r['mannschaft_id'] ) : null ], $a( $r['abrechnung_id'] ) );
        }
    }

    // ── Tickets, Benachrichtigungen, Rechte, Protokoll ─────────────────

    private function sonstiges( $mit_dateien ) {
        $komm = [];
        foreach ( $this->t( 'lsv07i_ticket_kommentare' ) as $r ) {
            $wer = get_user_by( 'id', (int) $r['autor_user_id'] );
            $komm[ (int) $r['ticket_id'] ][] = '[' . substr( (string) $r['erstellt_am'], 0, 16 ) . ' ' . ( $wer ? $wer->display_name : 'System' ) . '] ' . trim( wp_strip_all_tags( (string) $r['text'] ) );
        }
        $anh = [];
        foreach ( $this->t( 'lsv07i_ticket_anhang' ) as $r ) {
            $innen = 'dateien/tickets/' . $r['id'] . '-' . sanitize_file_name( $r['dateiname'] );
            $anh[ (int) $r['ticket_id'] ][] = [ 'datei' => $innen, 'name' => $r['dateiname'] ];
            $up = wp_upload_dir( null, false );
            $this->dateien[ $innen ] = $mit_dateien ? trailingslashit( $up['basedir'] ) . 'lsv07i-private/tickets/' . $r['gespeichert_als'] : '';
        }
        foreach ( $this->t( 'lsv07i_tickets' ) as $r ) {
            $prio = in_array( $r['prioritaet'], [ 'niedrig', 'normal', 'hoch' ], true ) ? $r['prioritaet'] : 'normal';
            $st = in_array( $r['status'], [ 'offen', 'in_arbeit', 'wartet', 'erledigt', 'geschlossen' ], true ) ? $r['status'] : 'offen';
            $extra = [];
            if ( (int) $r['ersteller_user_id'] ) $extra['autor'] = $this->konto( $r['ersteller_user_id'] );
            if ( (int) $r['zugewiesen_an'] ) $extra['k'] = [ 'ZugewiesenAn' => $this->konto( $r['zugewiesen_an'] ) ];
            if ( ! empty( $anh[ (int) $r['id'] ] ) ) $extra['anh'] = $anh[ (int) $r['id'] ];
            $this->zeile( 'Tickets', 'ticket:' . $r['id'], [ 'Title' => $r['titel'], 'Nummer' => $r['nummer'], 'Beschreibung' => $r['beschreibung'], 'Kategorie' => $r['kategorie'], 'Prioritaet' => $prio, 'Status' => $st,
                'GeschlossenAm' => self::zeit( $r['geschlossen_am'] ), 'Verlauf' => implode( "\n", $komm[ (int) $r['id'] ] ?? [] ) ], [], $extra );
        }
        foreach ( $this->t( 'lsv07i_benachrichtigung' ) as $r ) {
            $this->zeile( 'Benachrichtigungen', 'ben:' . $r['id'], [ 'Title' => $r['titel'], 'Text' => $r['text'] ], [], (int) $r['ersteller_id'] ? [ 'autor' => $this->konto( $r['ersteller_id'] ) ] : [] );
        }
        foreach ( $this->t( 'lsv07i_benachrichtigung_gelesen' ) as $r ) {
            if ( ! (int) $r['user_id'] ) continue;
            $this->zeile( 'BenachrichtigungGelesen', 'bgel:' . $r['id'], [], [ 'Benachrichtigung' => 'Benachrichtigungen|ben:' . $r['benachrichtigung_id'] ], [ 'autor' => $this->konto( $r['user_id'] ) ] );
        }
        foreach ( $this->t( 'lsv07i_user_rechte' ) as $r ) {
            $k = $this->konto( $r['user_id'] );
            if ( ! $k ) continue;
            $extra = [ 'k' => [ 'Konto' => $k ] ];
            if ( (int) ( $r['granted_by'] ?? 0 ) && ( $g = $this->konto( $r['granted_by'] ) ) ) $extra['k']['GewaehrtVon'] = $g;
            $this->zeile( 'Rechte', 'recht:' . $r['user_id'] . ':' . $r['recht'], [ 'Title' => $r['recht'] ], [], $extra );
        }
        foreach ( $this->t( 'lsv07i_rechte_templates' ) as $r ) {
            $this->zeile( 'RechteVorlagen', 'rvorl:' . $r['id'], [ 'Title' => $r['name'], 'Beschreibung' => $r['beschreibung'], 'RechteJSON' => $r['rights_json'] ] );
        }
        foreach ( get_users( [ 'meta_key' => 'lsv07i_standard_mannschaft', 'fields' => [ 'ID' ] ] ) as $u ) {
            $g = (int) get_user_meta( $u->ID, 'lsv07i_standard_mannschaft', true );
            if ( $g ) $this->zeile( 'Einstellungen', 'einst:' . $u->ID, [], [ 'Standardgruppe' => self::gruppe( 's', $g ) ], [ 'autor' => $this->konto( $u->ID ) ] );
        }
        foreach ( $this->t( 'lsv07i_log' ) as $r ) {
            $extra = (int) $r['user_id'] && ( $k = $this->konto( $r['user_id'] ) ) ? [ 'k' => [ 'Konto' => $k ] ] : [];
            $this->zeile( 'Protokoll', 'log:' . $r['id'], [ 'Title' => $r['aktion'], 'KontoName' => $r['user_name'], 'Bereich' => $r['bereich'], 'ZielTyp' => $r['ziel_typ'], 'ZielID' => $r['ziel_id'],
                'ZielName' => $r['ziel_name'], 'Erfolg' => self::ja( $r['erfolg'] ), 'Details' => $r['details'], 'Zeitpunkt' => self::zeit( $r['zeitpunkt'] ) ], [], $extra );   // IP bewusst nicht
        }
    }
}
