<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class LSV07I_Ajax_Bestzeiten {

    const STRECKEN = [
        '50F'   => '50m Freistil',
        '100F'  => '100m Freistil',
        '200F'  => '200m Freistil',
        '400F'  => '400m Freistil',
        '800F'  => '800m Freistil',
        '1500F' => '1500m Freistil',
        '50B'   => '50m Brust',
        '100B'  => '100m Brust',
        '200B'  => '200m Brust',
        '50R'   => '50m Rücken',
        '100R'  => '100m Rücken',
        '200R'  => '200m Rücken',
        '50S'   => '50m Schmetterling',
        '100S'  => '100m Schmetterling',
        '200S'  => '200m Schmetterling',
        '100L'  => '100m Lagen',
        '200L'  => '200m Lagen',
        '400L'  => '400m Lagen',
    ];

    public static function init() {
        add_action( 'wp_ajax_lsv07i_bz_get',             [ __CLASS__, 'get'             ] );
        add_action( 'wp_ajax_lsv07i_bz_loeschen',        [ __CLASS__, 'loeschen'        ] );
        add_action( 'wp_ajax_lsv07i_bz_loeschen_einzeln',[ __CLASS__, 'loeschen_einzeln'] );
        add_action( 'wp_ajax_lsv07i_bz_paste_preview',   [ __CLASS__, 'paste_preview'   ] );
        add_action( 'wp_ajax_lsv07i_bz_paste_commit',    [ __CLASS__, 'paste_commit'    ] );
        add_action( 'wp_ajax_lsv07i_bz_export',          [ __CLASS__, 'export'          ] );
        add_action( 'wp_ajax_lsv07i_bz_swimmers',        [ __CLASS__, 'swimmers'        ] );
        add_action( 'wp_ajax_lsv07i_bz_verlauf',         [ __CLASS__, 'verlauf'         ] );
        add_action( 'wp_ajax_lsv07i_bz_datei_text',      [ __CLASS__, 'datei_text'      ] );
    }

// ── Nach erfolgreichem Import: Mail an Trainer ─────────────────────────────
    private static function notify_trainer_bestzeiten( $mannschaft_id, $anzahl ) {
        if ( $anzahl < 1 ) return;
        global $wpdb;
        $mann = $wpdb->get_row( $wpdb->prepare(
            "SELECT name FROM {$wpdb->prefix}lsv07_gruppen WHERE id = %d LIMIT 1",
            $mannschaft_id
        ), ARRAY_A );
        if ( ! $mann ) return;
        LSV07I_Mail::bestzeiten_hochgeladen( $mannschaft_id, $mann['name'], $anzahl );
    }

    // ── Bestzeiten laden ──────────────────────────────────────────────────────
    /* ── Mannschaften der Schwimmer: LIVE, wie im Mannschaftsbuch ─────────
       Bis 9.29 galt für eine Bestzeit die Mannschaft, die beim Import in
       der Zeile gespeichert wurde. Wechselte jemand die Mannschaft oder kam
       eine Zusatz-Mannschaft dazu, stimmte die Rangliste nicht mehr. Seit
       9.30.0 gehört eine Zeit dem SCHWIMMER; in welchen Mannschaften sie
       zählt, ergibt sich jedes Mal neu aus seiner Hauptmannschaft (team_id)
       und seinen Zusatz-Mannschaften (lsv07i_swimmer_gruppen) — dieselbe
       Regel wie LSV07I_DB::get_schwimmer(). Wer in zwei Mannschaften ist,
       steht mit denselben Zeiten in beiden. Die gespeicherte mannschaft_id
       zählt nur noch für Altzeilen ohne Schwimmer-Nummer. */

    /** [ swimmer_id => [ gruppe_id => name, … ] ] für die genannten Schwimmer (null = alle). */
    public static function mannschaften_von( $sids = null ) {
        global $wpdb; $p = $wpdb->prefix;
        $in = '';
        if ( $sids !== null ) {
            $sids = array_values( array_unique( array_filter( array_map( 'intval', (array) $sids ) ) ) );
            if ( ! $sids ) return [];
            $in = implode( ',', $sids );
        }
        $sg = $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_swimmer_gruppen'" )
            ? " UNION SELECT sg.swimmer_id AS sid, sg.gruppe_id AS gid FROM {$p}lsv07i_swimmer_gruppen sg" . ( $in !== '' ? " WHERE sg.swimmer_id IN ($in)" : '' )
            : '';
        $rows = $wpdb->get_results(
            "SELECT x.sid, x.gid, g.name FROM (
                 SELECT s.id AS sid, s.team_id AS gid FROM {$p}mv_swimmers s WHERE s.team_id > 0" . ( $in !== '' ? " AND s.id IN ($in)" : '' ) . "
                 $sg ) x
               JOIN {$p}lsv07_gruppen g ON g.id = x.gid
           ORDER BY g.sort_order ASC, g.name ASC", ARRAY_A );
        $aus = [];
        foreach ( (array) $rows as $r ) $aus[ (int) $r['sid'] ][ (int) $r['gid'] ] = $r['name'];
        return $aus;
    }

    /** Aktive Schwimmer, die (live) in mindestens einer der Mannschaften sind. */
    public static function schwimmer_in( array $gids ) {
        global $wpdb; $p = $wpdb->prefix;
        $gids = array_values( array_unique( array_filter( array_map( 'intval', $gids ) ) ) );
        if ( ! $gids ) return [];
        $in = implode( ',', $gids );
        $sg = $wpdb->get_var( "SHOW TABLES LIKE '{$p}lsv07i_swimmer_gruppen'" )
            ? " OR EXISTS ( SELECT 1 FROM {$p}lsv07i_swimmer_gruppen sg WHERE sg.swimmer_id = s.id AND sg.gruppe_id IN ($in) )" : '';
        return array_map( 'intval', (array) $wpdb->get_col(
            "SELECT s.id FROM {$p}mv_swimmers s WHERE s.active = 1 AND ( s.team_id IN ($in)$sg )" ) );
    }

    /**
     * WHERE-Teil für Bestzeiten-Abfragen (Alias b): gewählte Mannschaft und,
     * für Trainer, nur Schwimmer ihrer Mannschaften. null = nichts sichtbar.
     */
    private static function sichtbar_where( $mannschaft_id ) {
        $sieht_alle = LSV07I_Access::is_admin_raw() || LSV07I_Access::is_schwimmwart();
        $teile = [];
        $filter = function ( array $gids ) {
            $sids = self::schwimmer_in( $gids );
            $gin  = implode( ',', array_map( 'intval', $gids ) );
            return '( ' . ( $sids ? 'b.swimmer_id IN (' . implode( ',', $sids ) . ') OR ' : '' )
                 . "( b.swimmer_id = 0 AND b.mannschaft_id IN ($gin) ) )";
        };
        if ( $mannschaft_id ) $teile[] = $filter( [ (int) $mannschaft_id ] );
        if ( ! $sieht_alle ) {
            $tid  = (int) LSV07I_Access::get_trainer_id();
            $mids = array_filter( array_map( 'intval', (array) ( $tid ? LSV07I_DB::get_trainer_mannschaften( $tid ) : [] ) ), fn( $i ) => $i > 0 );
            if ( ! $mids ) return null;
            $teile[] = $filter( $mids );
        }
        return $teile ? implode( ' AND ', $teile ) : '1=1';
    }

    /** Mannschaftsnamen live an Zeilen hängen ('mannschaft_name' = „A, B"). */
    private static function mannschaften_anhaengen( array $rows ) {
        $live = self::mannschaften_von( array_map( fn( $r ) => (int) $r['swimmer_id'], $rows ) );
        foreach ( $rows as &$r ) {
            $sid = (int) $r['swimmer_id'];
            if ( $sid > 0 ) {
                $m = $live[ $sid ] ?? [];
                $r['mannschaft_ids']  = array_keys( $m );
                $r['mannschaft_name'] = implode( ', ', $m );
                $r['mannschaft_id']   = $m ? (int) array_key_first( $m ) : (int) $r['mannschaft_id'];
            } else {
                $r['mannschaft_ids'] = [ (int) $r['mannschaft_id'] ];
            }
        }
        unset( $r );
        return $rows;
    }

    public static function get() {
        LSV07I_Access::check( 'sw_bz_read' );
        global $wpdb;
        $p             = $wpdb->prefix;
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        $strecke       = sanitize_text_field( $_POST['strecke'] ?? '' );

        $sicht = self::sichtbar_where( $mannschaft_id );
        if ( $sicht === null ) { wp_send_json_success( [ 'eintraege' => [], 'strecken' => self::STRECKEN ] ); return; }
        $where = $sicht;
        $args  = [];
        if ( $strecke && isset( self::STRECKEN[$strecke] ) ) { $where .= ' AND b.strecke = %s'; $args[] = $strecke; }

        $sql = "SELECT b.id, b.swimmer_id, b.mannschaft_id, b.swimmer_name, b.strecke, b.zeit_raw,
                       b.zeit_sek, b.datum, b.bahn, b.wettkampf, b.importiert_am, g.name AS mannschaft_name
                  FROM {$p}lsv07i_bestzeiten b
             LEFT JOIN {$p}lsv07_gruppen g ON g.id = b.mannschaft_id
                 WHERE $where ORDER BY b.strecke ASC, b.zeit_sek ASC, b.datum ASC";
        // Schwimmer in mehreren Mannschaften stehen einmal in der Liste — mit allen Mannschaften.

        $rows = $args
            ? $wpdb->get_results( $wpdb->prepare( $sql, ...$args ), ARRAY_A )
            : $wpdb->get_results( $sql, ARRAY_A );

        /* Seit 9.30.0 stehen mehrere Zeiten je Schwimmer und Strecke in der
           Tabelle (Verlauf). Die Rangliste zeigt je Schwimmer die schnellste;
           „anzahl" sagt, wie viele Zeiten es auf dieser Strecke gibt. */
        $rows    = self::mannschaften_anhaengen( self::nur_beste( $rows ) );
        $grouped = [];
        foreach ( $rows as $r ) $grouped[ $r['strecke'] ][] = $r;

        $result = [];
        foreach ( $grouped as $eintraege ) {
            $platz = 1;
            foreach ( $eintraege as $e ) { $e['platz'] = $platz++; $result[] = $e; }
        }

        wp_send_json_success( [ 'eintraege' => $result, 'strecken' => self::STRECKEN ] );
    }

    // ── Export: breite Tabelle (Schwimmer × Strecken) als CSV oder Druck-HTML ──
    public static function export() {
        LSV07I_Access::check( 'sw_bz_read' );
        global $wpdb;
        $p             = $wpdb->prefix;
        $format        = sanitize_text_field( $_POST['format'] ?? 'csv' );      // csv | pdf
        $scope         = sanitize_text_field( $_POST['scope'] ?? 'alle' );      // alle | mannschaft | schwimmer
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        $swimmer_val   = sanitize_text_field( $_POST['swimmer_id'] ?? '' );     // 'id:<n>' oder 'name:<name>'

        $sicht = self::sichtbar_where( $scope === 'mannschaft' ? $mannschaft_id : 0 );
        if ( $sicht === null ) { wp_send_json_error( [ 'message' => 'Keine Mannschaften zugeordnet.' ] ); return; }
        $where = $sicht;
        $args  = [];

        if ( $scope === 'schwimmer' && $swimmer_val !== '' ) {
            // Wert kann 'id:<n>' oder 'name:<name>' sein (oder eine reine Zahl als Fallback)
            if ( strpos( $swimmer_val, 'name:' ) === 0 ) {
                $where .= ' AND b.swimmer_name = %s'; $args[] = substr( $swimmer_val, 5 );
            } elseif ( strpos( $swimmer_val, 'id:' ) === 0 ) {
                $where .= ' AND b.swimmer_id = %d'; $args[] = (int) substr( $swimmer_val, 3 );
            } else {
                $where .= ' AND b.swimmer_id = %d'; $args[] = (int) $swimmer_val;
            }
        }

        $sql = "SELECT b.swimmer_id, b.mannschaft_id, b.swimmer_name, b.strecke, b.zeit_raw,
                       b.zeit_sek, g.name AS mannschaft_name
                  FROM {$p}lsv07i_bestzeiten b
             LEFT JOIN {$p}lsv07_gruppen g ON g.id = b.mannschaft_id
                 WHERE $where
              ORDER BY g.name ASC, b.swimmer_name ASC";

        $rows = $args
            ? $wpdb->get_results( $wpdb->prepare( $sql, ...$args ), ARRAY_A )
            : $wpdb->get_results( $sql, ARRAY_A );

        if ( empty( $rows ) ) {
            wp_send_json_error( [ 'message' => 'Keine Bestzeiten für die gewählte Auswahl gefunden.' ] );
            return;
        }
        $rows = self::mannschaften_anhaengen( $rows );   // Mannschaften live, „A, B"
        usort( $rows, fn( $a, $b ) => strcasecmp( (string) $a['mannschaft_name'], (string) $b['mannschaft_name'] ) ?: strcasecmp( $a['swimmer_name'], $b['swimmer_name'] ) );

        // Nach Schwimmer gruppieren: pro Schwimmer eine Zeile, Strecken als Spalten.
        // Schlüssel ist die swimmer_id, wenn vorhanden — sonst der Name. So werden
        // Schwimmer mit swimmer_id=0 (Altdaten) NICHT fälschlich verschmolzen.
        $swimmers = [];   // key => [ name, mannschaft, zeiten => [strecke => zeit_raw] ]
        foreach ( $rows as $r ) {
            $sid = (int) $r['swimmer_id'];
            $key = $sid > 0 ? 'id:' . $sid : 'name:' . $r['swimmer_name'];
            if ( ! isset( $swimmers[ $key ] ) ) {
                $swimmers[ $key ] = [
                    'name'       => $r['swimmer_name'],
                    'mannschaft' => $r['mannschaft_name'] ?: '–',
                    'zeiten'     => [],
                ];
            }
            // Wenn dieselbe Strecke mehrfach vorkommt, die schnellere Zeit behalten
            if ( isset( $swimmers[ $key ]['zeiten'][ $r['strecke'] ] ) ) {
                $alt = $swimmers[ $key ]['zeiten_sek'][ $r['strecke'] ] ?? PHP_FLOAT_MAX;
                if ( (float) $r['zeit_sek'] < $alt ) {
                    $swimmers[ $key ]['zeiten'][ $r['strecke'] ]     = $r['zeit_raw'];
                    $swimmers[ $key ]['zeiten_sek'][ $r['strecke'] ] = (float) $r['zeit_sek'];
                }
            } else {
                $swimmers[ $key ]['zeiten'][ $r['strecke'] ]     = $r['zeit_raw'];
                $swimmers[ $key ]['zeiten_sek'][ $r['strecke'] ] = (float) $r['zeit_sek'];
            }
        }

        // Schwimmer alphabetisch nach Name sortieren (Schlüssel sind gemischt id:/name:)
        uasort( $swimmers, fn( $a, $b ) => strcasecmp( $a['name'], $b['name'] ) );

        // ALLE Strecken als Spalten ausgeben — auch solche, für die (noch)
        // keine Zeit erfasst ist. Zuvor wurden leere Strecken herausgefiltert,
        // wodurch auf dem PDF je nach Auswahl unterschiedlich viele Spalten
        // erschienen und Strecken fehlten. Ein fester, vollständiger
        // Spaltensatz macht die Liste außerdem vergleichbar (gleiche Spalte =
        // gleiche Strecke, egal welcher Export).
        $alle_strecken = self::STRECKEN;

        // Titel je nach Scope
        $titel = 'Bestzeiten – Alle Schwimmer';
        if ( $scope === 'mannschaft' && $mannschaft_id ) {
            $mn = $wpdb->get_var( $wpdb->prepare( "SELECT name FROM {$p}lsv07_gruppen WHERE id = %d", $mannschaft_id ) );
            $titel = 'Bestzeiten – ' . ( $mn ?: 'Mannschaft' );
        } elseif ( $scope === 'schwimmer' && $swimmer_val !== '' ) {
            $first = reset( $swimmers );
            $titel = 'Bestzeiten – ' . ( $first['name'] ?? 'Schwimmer' );
        }

        if ( $format === 'pdf' ) {
            $html = self::build_export_html( $titel, $alle_strecken, $swimmers );
            wp_send_json_success( [ 'html' => $html, 'titel' => $titel ] );
        } else {
            $csv = self::build_export_csv( $alle_strecken, $swimmers );
            $dateiname = self::slugify( $titel ) . '.csv';
            wp_send_json_success( [ 'csv' => $csv, 'dateiname' => $dateiname,
                                    'anzahl' => count( $swimmers ) ] );
        }
    }

    // ── Liste der Schwimmer, die Bestzeiten haben (für Export-Dropdown) ────────
    public static function swimmers() {
        LSV07I_Access::check( 'sw_bz_read' );
        global $wpdb;
        $p = $wpdb->prefix;
        $sicht = self::sichtbar_where( 0 );
        if ( $sicht === null ) { wp_send_json_success( [] ); return; }

        /* Je Schwimmer EIN Eintrag — auch wenn er in mehreren Mannschaften
           ist oder seine Zeiten unter verschiedenen Mannschaften eingelesen
           wurden. Name und Jahrgang aus den Stammdaten, Mannschaften live. */
        $ids = array_map( 'intval', (array) $wpdb->get_col( "SELECT DISTINCT b.swimmer_id FROM {$p}lsv07i_bestzeiten b WHERE b.swimmer_id > 0 AND $sicht" ) );
        $out = []; $namen = [];
        if ( $ids ) {
            $sw = $wpdb->get_results( "SELECT id, first_name, last_name, birth_date FROM {$p}mv_swimmers WHERE id IN (" . implode( ',', $ids ) . ")", ARRAY_A );
            $live = self::mannschaften_von( $ids );
            foreach ( (array) $sw as $r ) {
                $name = trim( $r['last_name'] . ', ' . $r['first_name'], ', ' );
                $namen[ mb_strtolower( $name ) ] = true;
                $namen[ mb_strtolower( trim( $r['first_name'] . ' ' . $r['last_name'] ) ) ] = true;
                $jg = $r['birth_date'] ? ' (' . substr( $r['birth_date'], 0, 4 ) . ')' : '';
                $m  = $live[ (int) $r['id'] ] ?? [];
                $out[] = [ 'id' => 'id:' . (int) $r['id'], 'name' => $name . $jg . ( $m ? ' – ' . implode( ', ', $m ) : '' ), 'sort' => $name ];
            }
        }
        // Altzeilen ohne Schwimmer-Nummer nur, wenn der Name nicht schon oben steht
        $alt = $wpdb->get_results( "SELECT DISTINCT b.swimmer_name, g.name AS mannschaft_name FROM {$p}lsv07i_bestzeiten b
                                     LEFT JOIN {$p}lsv07_gruppen g ON g.id = b.mannschaft_id WHERE b.swimmer_id = 0 AND $sicht", ARRAY_A );
        $gesehen = [];
        foreach ( (array) $alt as $r ) {
            $n = preg_replace( '/\s*\(\d{4}\)\s*$/', '', (string) $r['swimmer_name'] );
            $k = mb_strtolower( $n );
            if ( isset( $namen[ $k ] ) || isset( $gesehen[ $k ] ) ) continue;
            $gesehen[ $k ] = true;
            $out[] = [ 'id' => 'name:' . $r['swimmer_name'], 'name' => $r['swimmer_name'] . ( $r['mannschaft_name'] ? ' – ' . $r['mannschaft_name'] : '' ), 'sort' => $n ];
        }
        usort( $out, fn( $a, $b ) => strcasecmp( $a['sort'], $b['sort'] ) );
        wp_send_json_success( array_map( fn( $o ) => [ 'id' => $o['id'], 'name' => $o['name'] ], $out ) );
    }

    private static function slugify( $text ) {
        $text = strtolower( $text );
        $text = strtr( $text, [ 'ä'=>'ae','ö'=>'oe','ü'=>'ue','ß'=>'ss' ] );
        $text = preg_replace( '/[^a-z0-9]+/', '_', $text );
        return trim( $text, '_' );
    }

    private static function build_export_csv( $strecken, $swimmers ) {
        $out = fopen( 'php://temp', 'r+' );
        fprintf( $out, chr(0xEF).chr(0xBB).chr(0xBF) ); // UTF-8 BOM für Excel
        // Kopfzeile
        $header = array_merge( [ 'Schwimmer', 'Mannschaft' ], array_values( $strecken ) );
        fputcsv( $out, LSV07I_DB::csv_zeile( $header ), ';', '"', '\\' );
        foreach ( $swimmers as $sw ) {
            $zeile = [ $sw['name'], $sw['mannschaft'] ];
            foreach ( array_keys( $strecken ) as $code ) {
                $zeile[] = $sw['zeiten'][ $code ] ?? '';
            }
            fputcsv( $out, LSV07I_DB::csv_zeile( $zeile ), ';', '"', '\\' );
        }
        rewind( $out );
        $csv = stream_get_contents( $out );
        fclose( $out );
        return $csv;
    }

    /**
     * Gruppiert die Streckencodes nach Lage (Suffix des Codes, z.B. '50F' → F).
     * Damit lässt sich eine zweizeilige, kompakte Kopfzeile bauen
     * ("Freistil" über "50 · 100 · 200 …") statt 18× "50m Freistil" —
     * nur so passen alle Strecken nebeneinander auf ein Querformat-Blatt.
     */
    private static function strecken_gruppen() {
        $lagen = [
            'F' => 'Freistil',
            'B' => 'Brust',
            'R' => 'Rücken',
            'S' => 'Schmetterling',
            'L' => 'Lagen',
        ];
        $out = [];
        foreach ( $lagen as $suffix => $name ) {
            $out[ $suffix ] = [ 'name' => $name, 'strecken' => [] ];
        }
        foreach ( array_keys( self::STRECKEN ) as $code ) {
            $suffix = substr( $code, -1 );
            $meter  = substr( $code, 0, -1 );
            if ( isset( $out[ $suffix ] ) ) {
                $out[ $suffix ]['strecken'][ $code ] = $meter;
            }
        }
        // Falls STRECKEN künftig erweitert/gekürzt wird: leere Gruppen weglassen
        return array_filter( $out, fn( $g ) => ! empty( $g['strecken'] ) );
    }

    private static function build_export_html( $titel, $strecken, $swimmers ) {
        $esc     = fn( $s ) => htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' );
        $datum   = date_i18n( 'd.m.Y' );
        $gruppen = self::strecken_gruppen();

        // Reihenfolge der Spalten einmal festlegen, damit Kopf und Zellen
        // garantiert synchron laufen.
        $codes = [];
        foreach ( $gruppen as $g ) {
            foreach ( array_keys( $g['strecken'] ) as $code ) $codes[] = $code;
        }

        // Zweizeilige Kopfzeile: Lage (zusammengefasst) über Streckenlänge
        $h  = '<thead><tr>';
        $h .= '<th class="nm" rowspan="2">Schwimmer</th>';
        $h .= '<th class="mn" rowspan="2">Mannschaft</th>';
        foreach ( $gruppen as $g ) {
            $h .= '<th class="grp" colspan="' . count( $g['strecken'] ) . '">' . $esc( $g['name'] ) . '</th>';
        }
        $h .= '</tr><tr>';
        foreach ( $gruppen as $g ) {
            foreach ( $g['strecken'] as $meter ) {
                $h .= '<th class="dist">' . $esc( $meter ) . '</th>';
            }
        }
        $h .= '</tr></thead><tbody>';

        foreach ( $swimmers as $sw ) {
            $h .= '<tr><td class="nm">' . $esc( $sw['name'] ) . '</td>'
                . '<td class="mn">' . $esc( $sw['mannschaft'] ) . '</td>';
            foreach ( $codes as $code ) {
                $z = $sw['zeiten'][ $code ] ?? '';
                $h .= '<td class="zt">' . $esc( $z ) . '</td>';
            }
            $h .= '</tr>';
        }
        $h .= '</tbody>';

        $logo = class_exists( 'LSV07I_Shortcode' ) ? LSV07I_Shortcode::logo_url() : '';
        return '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">'
            . '<title>' . $esc( $titel ) . '</title><style>'
            . '@page{size:A4 landscape;margin:8mm}'
            . 'body{font-family:Arial,Helvetica,sans-serif;margin:16px;color:#1a202c}'
            . 'h1{font-size:16px;margin:0 0 2px}'
            . '.meta{font-size:11px;color:#555;margin-bottom:0}'
            . '.kopf{display:flex;align-items:center;gap:5mm;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #d2d6dc}'
            . '.kopf .logo{height:14mm;max-width:50mm;object-fit:contain}'
            /* table-layout:fixed => Spalten teilen sich die Breite gleichmäßig
               auf, statt dass einzelne lange Namen die Tabelle sprengen. */
            . 'table{border-collapse:collapse;width:100%;table-layout:fixed}'
            . 'th,td{border:1px solid #b6c2d2;padding:2px 3px;overflow:hidden}'
            . 'thead th{background:#1e3a5f;color:#fff;text-align:center;font-weight:600}'
            . 'th.grp{font-size:9.5px;border-bottom:1px solid #4a6d99}'
            . 'th.dist{font-size:9px;font-weight:500}'
            . 'th.nm,td.nm{text-align:left;width:32mm}'
            . 'th.mn,td.mn{text-align:left;width:22mm}'
            . 'th.nm,th.mn{font-size:9.5px}'
            . 'td{font-size:8.5px}'
            /* Lange Namen umbrechen statt abschneiden — kein Informationsverlust */
            . 'td.nm{font-weight:600;line-height:1.15;word-break:break-word}'
            . 'td.mn{line-height:1.15;word-break:break-word}'
            . 'td.zt{font-family:"Courier New",monospace;text-align:center;font-size:8px;letter-spacing:-.2px;white-space:nowrap}'
            . 'tbody tr:nth-child(even) td{background:#f1f5f9}'
            /* Kopfzeile auf jeder Druckseite wiederholen */
            . 'thead{display:table-header-group}'
            . 'tr{page-break-inside:avoid}'
            . '@media print{body{margin:0}.noprint{display:none}}'
            . '.noprint{margin-bottom:14px}'
            . '.btn{background:#3584e4;color:#fff;border:none;padding:8px 16px;border-radius:6px;font-size:13px;cursor:pointer}'
            . '.hint{font-size:11px;color:#555;margin-top:6px}'
            . '</style></head><body>'
            . '<div class="noprint"><button class="btn" onclick="window.print()">Als PDF drucken / speichern</button>'
            . '<div class="hint">Tipp: Im Druckdialog <strong>Querformat</strong> wählen (ist voreingestellt), damit alle Strecken auf das Blatt passen.</div></div>'
            /* Kopf wie bei allen PDFs: oben links das Seitenlogo, daneben
               Titel und Stand. */
            . '<div class="kopf">'
            . ( $logo !== '' ? '<img class="logo" src="' . esc_url( $logo ) . '" alt="">' : '' )
            . '<div><h1>' . $esc( $titel ) . '</h1>'
            . '<div class="meta">Stand: ' . $esc( $datum ) . ' · ' . count( $swimmers ) . ' Schwimmer · alle ' . count( $codes ) . ' Strecken</div></div></div>'
            . '<table>' . $h . '</table>'
            . '<script>window.onload=function(){setTimeout(function(){window.print();},400);};</script>'
            . '</body></html>';
    }

    // ── Löschen ───────────────────────────────────────────────────────────────
    public static function loeschen() {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) LSV07I_Access::schluessel_abgelehnt();
        if ( ! LSV07I_Access::is_admin_raw() && ! LSV07I_Access::is_schwimmwart() ) {
            wp_send_json_error( [ 'message' => 'Keine Berechtigung.' ] );
        }
        global $wpdb;
        $alle = ! empty( $_POST['alle'] );
        $mid  = absint( $_POST['mannschaft_id'] ?? 0 );

        if ( $alle ) {
            // Komplett leeren — über alle Mannschaften
            $deleted = $wpdb->query( "DELETE FROM {$wpdb->prefix}lsv07i_bestzeiten" );
        } else {
            if ( ! $mid ) wp_send_json_error( [ 'message' => 'Mannschaft fehlt.' ] );
            $deleted = $wpdb->delete(
                $wpdb->prefix . 'lsv07i_bestzeiten',
                [ 'mannschaft_id' => $mid ],
                [ '%d' ]
            );
        }
        if ( $deleted === false ) {
            wp_send_json_error( [ 'message' => 'Datenbankfehler beim Löschen.' ] );
        }
        wp_send_json_success( [ 'deleted' => (int) $deleted ] );
    }

    // ── Einzelne Bestzeit löschen ─────────────────────────────────────────────
    public static function loeschen_einzeln() {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) LSV07I_Access::schluessel_abgelehnt();
        if ( ! LSV07I_Access::is_admin_raw() && ! LSV07I_Access::is_schwimmwart() ) {
            wp_send_json_error( [ 'message' => 'Keine Berechtigung.' ] );
        }
        global $wpdb;
        // Seit 9.30.0: eine einzelne Zeit aus dem Verlauf (per Nummer)
        $bz_id = absint( $_POST['id'] ?? 0 );
        if ( $bz_id ) {
            $deleted = $wpdb->delete( $wpdb->prefix . 'lsv07i_bestzeiten', [ 'id' => $bz_id ], [ '%d' ] );
            if ( $deleted === false ) wp_send_json_error( [ 'message' => 'Datenbankfehler beim Löschen.' ] );
            if ( class_exists( 'LSV07I_Log' ) ) LSV07I_Log::write( 'bestzeiten.loeschen', [ 'bereich' => 'Schwimmen', 'ziel_id' => $bz_id ] );
            wp_send_json_success( [ 'deleted' => (int) $deleted ] );
        }
        $mid     = absint( $_POST['mannschaft_id'] ?? 0 );
        $name    = sanitize_text_field( $_POST['swimmer_name'] ?? '' );
        $strecke = sanitize_text_field( $_POST['strecke'] ?? '' );
        if ( ! $mid || $name === '' || $strecke === '' ) {
            wp_send_json_error( [ 'message' => 'Unvollständige Daten.' ] );
        }
        $deleted = $wpdb->delete(
            $wpdb->prefix . 'lsv07i_bestzeiten',
            [ 'mannschaft_id' => $mid, 'swimmer_name' => $name, 'strecke' => $strecke ],
            [ '%d', '%s', '%s' ]
        );
        if ( $deleted === false ) {
            wp_send_json_error( [ 'message' => 'Datenbankfehler beim Löschen.' ] );
        }
        wp_send_json_success( [ 'deleted' => (int) $deleted ] );
    }

    // ── XLSX → 2D-Array ───────────────────────────────────────────────────────
    private static function xlsx_to_array( $file ) {
        $zip = new ZipArchive();
        if ( $zip->open( $file ) !== true ) {
            // Kopie mit .xlsx-Endung versuchen
            $tmp2 = tempnam( sys_get_temp_dir(), 'lsv07' ) . '.xlsx';
            copy( $file, $tmp2 );
            $ok = $zip->open( $tmp2 );
            @unlink( $tmp2 );
            if ( $ok !== true ) return new WP_Error( 'zip', 'Kein gültiges XLSX.' );
        }

        // Shared Strings
        $shared = [];
        $ss = $zip->getFromName( 'xl/sharedStrings.xml' );
        if ( $ss ) {
            $dom = new DOMDocument();
            @$dom->loadXML( $ss );
            foreach ( $dom->getElementsByTagName( 'si' ) as $si ) {
                $text = '';
                foreach ( $si->getElementsByTagName( 't' ) as $t ) $text .= $t->textContent;
                $shared[] = $text;
            }
        }

        // Sheet
        $sheet = $zip->getFromName( 'xl/worksheets/sheet1.xml' );
        $zip->close();
        if ( ! $sheet ) return new WP_Error( 'sheet', 'Kein Sheet1.' );

        $dom2 = new DOMDocument();
        @$dom2->loadXML( $sheet );

        $rows = [];
        foreach ( $dom2->getElementsByTagName( 'row' ) as $row_el ) {
            $r = (int) $row_el->getAttribute( 'r' ) - 1;
            $row = [];
            foreach ( $row_el->getElementsByTagName( 'c' ) as $c ) {
                preg_match( '/^([A-Z]+)/', $c->getAttribute( 'r' ), $m );
                $col = 0;
                foreach ( str_split( $m[1] ) as $ch ) $col = $col * 26 + ord($ch) - 64;
                $col--;
                $t    = $c->getAttribute( 't' );
                $vn   = $c->getElementsByTagName( 'v' )->item(0);
                $v    = $vn ? $vn->textContent : null;
                if ( $v === null || $v === '' ) continue;
                $row[$col] = ($t === 's') ? ($shared[(int)$v] ?? '') : ( (float)$v === 0.0 ? '' : $v );
            }
            if ( ! empty( $row ) ) {
                $max = max( array_keys( $row ) );
                for ( $j = 0; $j <= $max; $j++ ) if ( ! isset( $row[$j] ) ) $row[$j] = null;
                ksort( $row );
                $rows[$r] = array_values( $row );
            } else {
                $rows[$r] = [];
            }
        }
        ksort( $rows );
        return array_values( $rows );
    }

    // ── Zeit → Sekunden ───────────────────────────────────────────────────────
    private static function zeit_zu_sekunden( $raw ) {
        $s = str_replace( ',', '.', trim( (string) $raw ) );
        if ( preg_match( '/^(\d+):(\d{1,2})\.(\d+)$/', $s, $m ) )
            return (float)$m[1]*60 + (float)$m[2] + (float)('0.'.$m[3]);
        if ( preg_match( '/^(\d+):(\d{1,2})$/', $s, $m ) )
            return (float)$m[1]*60 + (float)$m[2];
        if ( preg_match( '/^(\d+)\.(\d+)$/', $s, $m ) )
            return (float)$m[1] + (float)('0.'.$m[2]);
        return 0.0;
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  PASTE-IMPORT (Copy/Paste aus Excel)
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Parst aus Excel kopierten Text und liefert eine Vorschau.
     *
     * Erwartetes Format:
     *  Header-Zeile mit  "Name\t50F\t100F\t..."
     *  Datenzeilen mit   "Vorname Nachname (JJJJ)\t0:34,63\t..." oder
     *                    "Nachname, Vorname (JJJJ)\t0:34,63\t..."
     *
     * Liefert pro Zeile:
     *   - geparsten Namen + Geburtsjahr
     *   - gefundenen Schwimmer (mit ID) oder null
     *   - Liste der erkannten Zeiten (Strecke + Roh + Sekunden)
     *   - Status: ok | unbekannt | invalid
     */
    public static function paste_preview() {
        $nonce = $_REQUEST['nonce'] ?? '';
        if ( ! wp_verify_nonce( $nonce, 'lsv07i_nonce' ) ) {
            wp_send_json_error( [ 'message' => 'Sitzung abgelaufen. Bitte Seite neu laden.' ] );
        }
        if ( ! self::darf_importieren() ) {
            wp_send_json_error( [ 'message' => 'Keine Berechtigung zum Import von Bestzeiten.' ] );
        }

        $text = (string) wp_unslash( $_POST['text'] ?? '' );
        if ( trim( $text ) === '' ) {
            wp_send_json_error( [ 'message' => 'Kein Text empfangen.' ] );
        }

        $parsed = self::parse_paste( $text );
        if ( is_wp_error( $parsed ) ) {
            wp_send_json_error( [ 'message' => $parsed->get_error_message() ] );
        }

        // Schwimmer mannschaftsübergreifend laden (samt aktueller Mannschaft)
        global $wpdb;
        $p = $wpdb->prefix;
        /* Nur aktive Schwimmer: Ausgetretene standen sonst ein zweites Mal
           zur Auswahl (gleicher Name, alter Datensatz). Mannschaften live. */
        $schwimmer = $wpdb->get_results(
            "SELECT s.id, s.first_name, s.last_name, s.birth_date,
                    s.team_id AS mannschaft_id,
                    g.name   AS mannschaft_name
               FROM {$p}mv_swimmers s
          LEFT JOIN {$p}lsv07_gruppen g ON g.id = s.team_id
              WHERE s.active = 1
              ORDER BY s.last_name, s.first_name", ARRAY_A );
        $live_m = self::mannschaften_von( array_map( fn( $x ) => (int) $x['id'], (array) $schwimmer ) );
        foreach ( $schwimmer as &$sx ) { if ( ! empty( $live_m[ (int) $sx['id'] ] ) ) $sx['mannschaft_name'] = implode( ', ', $live_m[ (int) $sx['id'] ] ); }
        unset( $sx );

        // Match jede geparste Zeile
        $rows_out = [];
        foreach ( $parsed['rows'] as $r ) {
            $match = self::match_schwimmer( $r['name_raw'], $r['jahrgang'], $schwimmer );
            if ( ! $match ) {
                // Kein Treffer
                $r['matched']  = null;
                $r['status']   = 'unbekannt';
                $r['hinweis']  = '';
            } elseif ( ( $match['confidence'] ?? '' ) === 'ambiguous' ) {
                // Mehrere passende Schwimmer — Trainer muss zuordnen
                $r['matched']    = null;
                $r['status']     = 'ambiguous';
                $r['kandidaten'] = $match['kandidaten'];
                $r['hinweis']    = sprintf(
                    'Mehrere passende Schwimmer (%d) — bitte zuordnen.',
                    count( $match['kandidaten'] )
                );
            } elseif ( ( $match['confidence'] ?? '' ) === 'fuzzy_doppelname' ) {
                // Match über Doppelname-Toleranz — vorschlagen, aber bestätigen lassen
                $r['matched'] = $match;
                $r['status']  = 'fuzzy';
                $r['hinweis'] = $match['hinweis'] ?: 'Doppelname-Übereinstimmung — bitte prüfen.';
            } else {
                // Exakter Treffer
                $r['matched'] = $match;
                $r['status']  = 'ok';
                $r['hinweis'] = '';
            }
            // Alle verfügbaren Schwimmer mitgeben für manuelle Zuordnung
            // (wir liefern sie nur einmal, nicht pro Zeile)
            $rows_out[] = $r;
        }

        wp_send_json_success( [
            'strecken'  => $parsed['strecken'],
            'aufbau'    => $parsed['aufbau'] ?? 'tabelle',
            'mit_datum' => (int) ( $parsed['mit_datum'] ?? 0 ),
            'unlesbar'  => (int) ( $parsed['unlesbar'] ?? 0 ),
            'rows'      => $rows_out,
            // Für die manuelle Zuordnung im Frontend: Liste aller Schwimmer
            // (mannschaftsübergreifend, mit Mannschaft als Zusatzinfo)
            'schwimmer' => array_map( function( $sw ) {
                return [
                    'id'              => (int) $sw['id'],
                    'first_name'      => $sw['first_name'],
                    'last_name'       => $sw['last_name'],
                    'jahrgang'        => $sw['birth_date'] ? (int) substr( $sw['birth_date'], 0, 4 ) : 0,
                    'mannschaft_id'   => (int) ( $sw['mannschaft_id'] ?? 0 ),
                    'mannschaft_name' => $sw['mannschaft_name'] ?? '',
                ];
            }, $schwimmer ),
        ] );
    }

    /**
     * Speichert die zuvor in der Vorschau bestätigten Zeiten.
     * Erwartet ein JSON-Array mit Einträgen:
     *   { schwimmer_id, name, zeiten: [ { strecke, raw, datum, bahn, wettkampf }, … ] }
     * (die alte Form zeiten: { 50F: '0:34,63', … } wird weiter angenommen).
     *
     * Seit 9.30.0 wird NICHTS mehr überschrieben: Jede Zeit kommt als eigene
     * Zeile in den Verlauf. Doppelt eingelesene Zeiten (gleicher Schwimmer,
     * gleiche Strecke, gleiche Zeit, gleiches Datum) werden übersprungen. Hat
     * eine vorhandene gleiche Zeit noch kein Datum, bekommt sie das Datum aus
     * dem neuen Import (Altdaten von vor 9.30.0).
     */
    public static function paste_commit() {
        $nonce = $_REQUEST['nonce'] ?? '';
        if ( ! wp_verify_nonce( $nonce, 'lsv07i_nonce' ) ) {
            wp_send_json_error( [ 'message' => 'Sitzung abgelaufen. Bitte Seite neu laden.' ] );
        }
        if ( ! self::darf_importieren() ) {
            wp_send_json_error( [ 'message' => 'Keine Berechtigung zum Import von Bestzeiten.' ] );
        }

        $rows_json = (string) wp_unslash( $_POST['rows_json'] ?? '' );
        $rows = json_decode( $rows_json, true );
        if ( ! is_array( $rows ) ) {
            wp_send_json_error( [ 'message' => 'Ungültige Daten.' ] );
        }

        global $wpdb;
        $p       = $wpdb->prefix;
        $user_id = get_current_user_id();
        $neu = $doppelt = $datiert = $skipped_swimmer = $skipped_zeiten = $schwimmer_ok = 0;

        foreach ( $rows as $r ) {
            $sid  = absint( $r['schwimmer_id'] ?? 0 );
            $name = sanitize_text_field( $r['name'] ?? '' );
            if ( ! $sid || $name === '' ) { $skipped_swimmer++; continue; }
            // Gibt es den Schwimmer? Seine aktuelle Mannschaft gilt.
            $sw = $wpdb->get_row( $wpdb->prepare( "SELECT id, team_id FROM {$p}mv_swimmers WHERE id = %d", $sid ), ARRAY_A );
            if ( ! $sw ) { $skipped_swimmer++; continue; }
            $mannschaft_id = (int) $sw['team_id'];

            $zeiten = self::zeiten_liste( $r['zeiten'] ?? [] );
            $dieser = 0;
            foreach ( $zeiten as $z ) {
                $strecke = (string) ( $z['strecke'] ?? '' );
                if ( ! isset( self::STRECKEN[ $strecke ] ) ) { $skipped_zeiten++; continue; }
                $raw = self::text_kurz( $z['raw'] ?? '', 20 );
                $sek = self::zeit_zu_sekunden( $raw );
                if ( $raw === '' || $sek <= 0 ) { $skipped_zeiten++; continue; }
                $datum     = self::datum_lesen( (string) ( $z['datum'] ?? '' ) );
                $bahn      = self::bahn_lesen( (string) ( $z['bahn'] ?? '' ) );
                $wettkampf = self::text_kurz( $z['wettkampf'] ?? '', 200 );

                // Schon da? Gleiche Zeit auf derselben Strecke …
                $gleich = $wpdb->get_results( $wpdb->prepare(
                    "SELECT id, datum FROM {$p}lsv07i_bestzeiten
                      WHERE swimmer_id = %d AND strecke = %s AND ABS( zeit_sek - %f ) < 0.0005",
                    $sid, $strecke, $sek ), ARRAY_A );
                $treffer = null; $ohne_datum = null;
                foreach ( $gleich as $g ) {
                    if ( (string) $g['datum'] === (string) $datum ) { $treffer = $g; break; }
                    if ( $g['datum'] === null ) $ohne_datum = $g;
                }
                if ( ! $treffer && $datum === null && $gleich ) $treffer = $gleich[0];   // ohne Datum: gleiche Zeit reicht
                if ( $treffer ) { $doppelt++; continue; }
                if ( $ohne_datum && $datum !== null ) {
                    $wpdb->update( $p . 'lsv07i_bestzeiten',
                        [ 'datum' => $datum, 'bahn' => $bahn, 'wettkampf' => $wettkampf ],
                        [ 'id' => (int) $ohne_datum['id'] ], [ '%s', $bahn === null ? null : '%d', '%s' ], [ '%d' ] );
                    $datiert++; $dieser++;
                    continue;
                }
                $zeile = [
                    'swimmer_id'     => $sid,
                    'mannschaft_id'  => $mannschaft_id,
                    'swimmer_name'   => $name,
                    'strecke'        => $strecke,
                    'zeit_raw'       => $raw,
                    'zeit_sek'       => $sek,
                    'datum'          => $datum,
                    'bahn'           => $bahn,
                    'wettkampf'      => $wettkampf,
                    'importiert_von' => $user_id,
                ];
                $ok = $wpdb->insert( $p . 'lsv07i_bestzeiten', $zeile,
                    [ '%d', '%d', '%s', '%s', '%s', '%f', $datum === null ? null : '%s', $bahn === null ? null : '%d', '%s', '%d' ] );
                if ( $ok ) { $neu++; $dieser++; } else { $skipped_zeiten++; }
            }
            if ( $dieser > 0 ) $schwimmer_ok++;
        }

        if ( class_exists( 'LSV07I_Log' ) ) LSV07I_Log::write( 'bestzeiten.import', [
            'bereich' => 'Schwimmen', 'details' => "neu $neu, doppelt $doppelt, Datum ergänzt $datiert" ] );

        $satz = ( $neu === 1 ? '1 neue Zeit' : "$neu neue Zeiten" ) . ' gespeichert'
              . ( $schwimmer_ok ? ( $schwimmer_ok === 1 ? ' für 1 Schwimmer.' : " für $schwimmer_ok Schwimmer." ) : '.' );
        if ( $datiert )         $satz .= $datiert === 1 ? ' Bei 1 vorhandenen Zeit wurde das Datum ergänzt.' : " Bei $datiert vorhandenen Zeiten wurde das Datum ergänzt.";
        if ( $doppelt )         $satz .= $doppelt === 1 ? ' 1 Zeit war schon da.' : " $doppelt Zeiten waren schon da.";
        $satz .= ' Ältere Zeiten bleiben im Verlauf erhalten.';
        if ( $skipped_swimmer ) $satz .= $skipped_swimmer === 1 ? ' 1 Zeile ohne Zuordnung wurde übersprungen.' : " $skipped_swimmer Zeilen ohne Zuordnung wurden übersprungen.";
        if ( $skipped_zeiten )  $satz .= $skipped_zeiten === 1 ? ' 1 Zeitangabe war leer oder unlesbar.' : " $skipped_zeiten Zeitangaben waren leer oder unlesbar.";

        wp_send_json_success( [
            'imported'        => $neu,
            'neu'             => $neu,
            'doppelt'         => $doppelt,
            'datiert'         => $datiert,
            'schwimmer'       => $schwimmer_ok,
            'ersetzt'         => 0,
            'skipped_swimmer' => $skipped_swimmer,
            'skipped_zeiten'  => $skipped_zeiten,
            'message'         => $satz,
        ] );
    }

    /** Zeiten aus der Vorschau: neue Liste oder alte Form { strecke: zeit }. */
    private static function zeiten_liste( $z ) {
        if ( ! is_array( $z ) ) return [];
        if ( $z && array_keys( $z ) !== range( 0, count( $z ) - 1 ) ) {
            $aus = [];
            foreach ( $z as $strecke => $raw ) $aus[] = [ 'strecke' => (string) $strecke, 'raw' => (string) $raw ];
            return $aus;
        }
        return array_values( array_filter( $z, 'is_array' ) );
    }

    private static function text_kurz( $v, $max ) {
        $v = sanitize_text_field( (string) $v );
        return function_exists( 'mb_substr' ) ? mb_substr( $v, 0, $max ) : substr( $v, 0, $max );
    }

    /** Datum in vielen Schreibweisen → 'Y-m-d' oder null. Plausibel: 1950 bis morgen. */
    public static function datum_lesen( $t ) {
        $t = trim( (string) $t );
        if ( $t === '' ) return null;
        $j = $m = $d = 0;
        if ( preg_match( '/^(\d{4})-(\d{1,2})-(\d{1,2})/', $t, $x ) ) { $j = (int) $x[1]; $m = (int) $x[2]; $d = (int) $x[3]; }
        elseif ( preg_match( '/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{2,4})$/', $t, $x ) ) {
            $d = (int) $x[1]; $m = (int) $x[2]; $j = (int) $x[3];
            if ( $j < 100 ) $j += ( $j > (int) date( 'y' ) + 1 ) ? 1900 : 2000;
        }
        elseif ( preg_match( '/^\d{5}(\.\d+)?$/', $t ) ) {           // Excel-Seriennummer
            $ts = ( (int) $t - 25569 ) * 86400;
            $j = (int) gmdate( 'Y', $ts ); $m = (int) gmdate( 'n', $ts ); $d = (int) gmdate( 'j', $ts );
        }
        else return null;
        if ( ! checkdate( $m, $d, $j ) || $j < 1950 ) return null;
        $iso = sprintf( '%04d-%02d-%02d', $j, $m, $d );
        if ( $iso > gmdate( 'Y-m-d', time() + 86400 ) ) return null;
        return $iso;
    }

    /** Bahnlänge: 25 (Kurzbahn) oder 50 (Langbahn), sonst null. */
    public static function bahn_lesen( $t ) {
        $t = strtolower( trim( (string) $t ) );
        if ( $t === '' ) return null;
        if ( preg_match( '/^25\s*m?$|kurz|^kb$|^scm$|^sc$/', $t ) ) return 25;
        if ( preg_match( '/^50\s*m?$|lang|^lb$|^lcm$|^lc$/', $t ) ) return 50;
        return null;
    }

    /**
     * Strecke in vielen Schreibweisen → Code wie '100F'. Lage optional extra.
     * „100m Freistil", „100 F", „100F", „Freistil 100", „100 Delphin",
     * „200 Lagen", „100 Rü", dazu Lage in eigener Spalte („Brust", „B").
     */
    public static function strecke_code( $text, $lage = '' ) {
        $t = strtolower( trim( (string) $text . ' ' . (string) $lage ) );
        $t = strtr( $t, [ 'ü' => 'u', 'ä' => 'a', 'ö' => 'o' ] );
        if ( ! preg_match( '/(?<!\d)(\d{2,4})(?!\d)\s*(?:m(?![a-z]))?/', $t, $x ) ) return null;
        $dist = (int) $x[1];
        $rest = trim( str_replace( $x[0], ' ', $t ) );
        $l = null;
        if ( preg_match( '/freistil|kraul|\bfr?\b|\bf\b/', $rest ) ) $l = 'F';
        elseif ( preg_match( '/brust|\bb\b|\bbr\b/', $rest ) ) $l = 'B';
        elseif ( preg_match( '/rucken|\br\b|\bru\b/', $rest ) ) $l = 'R';
        elseif ( preg_match( '/schmetterling|delphin|delfin|butterfly|\bs\b|\bd\b|\bsch\b/', $rest ) ) $l = 'S';
        elseif ( preg_match( '/lagen|\bl\b|\bim\b/', $rest ) ) $l = 'L';
        elseif ( preg_match( '/^(\d{2,4})\s*([fbrsl])$/', str_replace( ' ', '', $t ), $y ) ) $l = strtoupper( $y[2] );
        if ( ! $l ) return null;
        $code = $dist . $l;
        return isset( self::STRECKEN[ $code ] ) ? $code : null;
    }

    /**
     * Liest Bestzeiten aus eingefügtem Text (Excel, CSV, DSV-Bestzeitenexport).
     *
     * Zwei Aufbauten werden erkannt:
     *  1. Tabelle je Schwimmer: erste Spalte „Name", dann Strecken als
     *     Spalten (50F, 100F, … oder „100m Freistil"). Das Datum kann
     *     – in einer eigenen Spalte direkt rechts neben der Strecke stehen
     *       („Datum", „50F Datum" …),
     *     – in einer Spalte „Datum" für die ganze Zeile,
     *     – oder in der Zelle hinter der Zeit („0:34,63 (12.05.2024)").
     *  2. Liste je Zeit (so liefern es Bestzeiten-Exporte in der Regel):
     *     Spalten für Name (oder Nachname + Vorname), Jahrgang, Strecke (oder
     *     Strecke + Lage), Zeit, Datum, dazu wahlweise Bahn und Wettkampf/Ort.
     * Trennzeichen: Tabulator, Semikolon oder Komma. Die Kopfzeile darf
     * irgendwo in den ersten Zeilen stehen.
     */
    private static function parse_paste( $text ) {
        $text  = str_replace( [ "\r\n", "\r" ], "\n", (string) $text );
        $text  = preg_replace( '/^\xEF\xBB\xBF/', '', $text );
        if ( trim( $text ) === '' ) return new WP_Error( 'leer', 'Kein Text empfangen.' );

        $probe   = substr( $text, 0, 4000 );
        $trenner = strpos( $probe, "\t" ) !== false ? "\t" : ( substr_count( $probe, ';' ) >= substr_count( $probe, ',' ) ? ';' : ',' );
        $tab = self::tabelle_lesen( $text, $trenner );
        if ( ! $tab ) return new WP_Error( 'leer', 'Kein Text empfangen.' );

        // Kopfzeile suchen (erste 15 Zeilen)
        for ( $i = 0; $i < min( 15, count( $tab ) ); $i++ ) {
            $kopf = $tab[ $i ];
            $liste = self::kopf_liste( $kopf );
            if ( $liste ) return self::parse_liste( $tab, $i, $liste );
            $matrix = self::kopf_matrix( $kopf );
            if ( $matrix ) return self::parse_matrix( $tab, $i, $matrix );
        }
        return new WP_Error( 'no_header',
            'Keine Kopfzeile erkannt. Erwartet wird entweder eine Tabelle mit „Name" in der ersten Spalte und den Strecken '
          . '(50F, 100F, … oder „100m Freistil") als Spalten, oder eine Liste mit Spalten für Name, Strecke, Zeit und Datum. '
          . 'Bitte die ganze Tabelle samt Überschrift kopieren.' );
    }

    /**
     * Text → Zeilen und Zellen. Beachtet Anführungszeichen wie Excel: Eine
     * Zelle mit Zeilenumbruch (z. B. Zeit und darunter das Datum in EINER
     * Zelle) kommt beim Kopieren als "0:34,63⏎12.05.2024" — sie bleibt eine
     * Zelle. Leere Zeilen fallen weg.
     */
    private static function tabelle_lesen( $text, $trenner ) {
        $zeilen = []; $zeile = []; $zelle = ''; $in = false; $n = strlen( $text );
        for ( $i = 0; $i < $n; $i++ ) {
            $c = $text[ $i ];
            if ( $in ) {
                if ( $c === '"' ) {
                    if ( $i + 1 < $n && $text[ $i + 1 ] === '"' ) { $zelle .= '"'; $i++; }
                    else $in = false;
                } else $zelle .= $c;
                continue;
            }
            if ( $c === '"' && trim( $zelle ) === '' ) { $in = true; $zelle = ''; continue; }
            if ( $c === $trenner ) { $zeile[] = trim( $zelle ); $zelle = ''; continue; }
            if ( $c === "\n" ) {
                $zeile[] = trim( $zelle ); $zelle = '';
                if ( implode( '', $zeile ) !== '' ) $zeilen[] = $zeile;
                $zeile = []; continue;
            }
            $zelle .= $c;
        }
        $zeile[] = trim( $zelle );
        if ( implode( '', $zeile ) !== '' ) $zeilen[] = $zeile;
        return $zeilen;
    }

    /**
     * Steht in dieser Zeile das Datum zu den Zeiten der Zeile darüber?
     * So liefert es der DSV-Bestzeitenexport: unter jeder Zeit ihr Datum.
     * Erkannt an: Namensfeld leer (oder „Datum"), mindestens ein Datum in
     * den Streckenspalten und keine Zeit.
     */
    private static function ist_datumszeile( $cols, $k ) {
        $name = trim( (string) ( $cols[0] ?? '' ) );
        if ( $name !== '' && ! preg_match( '/^(datum|date)\b/i', $name ) && ! self::datum_lesen( $name ) ) return false;
        $daten = 0;
        foreach ( $k['strecken'] as $ci => $_ ) {
            $z = trim( (string) ( $cols[ $ci ] ?? '' ) );
            if ( $z === '' || $z === '-' ) continue;
            if ( self::datum_lesen( $z ) ) { $daten++; continue; }
            return false;   // etwas anderes als ein Datum: keine Datumszeile
        }
        return $daten > 0;
    }

    private static function kopf_norm( $h ) {
        $h = strtolower( trim( (string) $h ) );
        return strtr( $h, [ 'ü' => 'ue', 'ä' => 'ae', 'ö' => 'oe', 'ß' => 'ss' ] );
    }

    /** Listen-Kopf: Spalte für Zeit UND für Strecke nötig. Liefert Spaltennummern oder null. */
    private static function kopf_liste( $kopf ) {
        $s = [];
        foreach ( $kopf as $ci => $h ) {
            $n = self::kopf_norm( $h );
            if ( $n === '' ) continue;
            if ( ! isset( $s['zeit'] ) && preg_match( '/^(zeit|endzeit|bestzeit|schwimmzeit|time|ergebnis)$/', $n ) ) $s['zeit'] = $ci;
            elseif ( ! isset( $s['strecke'] ) && preg_match( '/^(strecke|disziplin|wettkampfart|distanz|event)$/', $n ) ) $s['strecke'] = $ci;
            elseif ( ! isset( $s['lage'] ) && preg_match( '/^(lage|schwimmart|stil|stroke)$/', $n ) ) $s['lage'] = $ci;
            elseif ( ! isset( $s['datum'] ) && preg_match( '/^(datum|date|wettkampfdatum|tag)$/', $n ) ) $s['datum'] = $ci;
            elseif ( ! isset( $s['nachname'] ) && preg_match( '/^(nachname|familienname|name, vorname|last ?name)$/', $n ) ) $s['nachname'] = $ci;
            elseif ( ! isset( $s['vorname'] ) && preg_match( '/^(vorname|first ?name)$/', $n ) ) $s['vorname'] = $ci;
            elseif ( ! isset( $s['name'] ) && preg_match( '/^(name|schwimmer|schwimmerin|sportler|athlet)$/', $n ) ) $s['name'] = $ci;
            elseif ( ! isset( $s['jahrgang'] ) && preg_match( '/^(jahrgang|jg\.?|geburtsjahr|jahr)$/', $n ) ) $s['jahrgang'] = $ci;
            elseif ( ! isset( $s['bahn'] ) && preg_match( '/^(bahn|bahnlaenge|becken|beckenlaenge|kurz\/lang|course)$/', $n ) ) $s['bahn'] = $ci;
            elseif ( ! isset( $s['wettkampf'] ) && preg_match( '/^(wettkampf|veranstaltung|meet|ort|wettkampfort|veranstaltungsort)$/', $n ) ) $s['wettkampf'] = $ci;
        }
        if ( ! isset( $s['zeit'], $s['strecke'] ) ) return null;
        if ( ! isset( $s['name'] ) && ! isset( $s['nachname'] ) ) return null;
        return $s;
    }

    /** Tabellen-Kopf: „Name" vorn und mindestens eine Strecke. */
    private static function kopf_matrix( $kopf ) {
        if ( self::kopf_norm( $kopf[0] ?? '' ) !== 'name' ) return null;
        $str = []; $dat = []; $zeile_datum = null;
        foreach ( $kopf as $ci => $h ) {
            if ( $ci === 0 ) continue;
            $n = self::kopf_norm( $h );
            if ( isset( self::STRECKEN[ trim( (string) $h ) ] ) ) { $str[ $ci ] = trim( (string) $h ); continue; }
            if ( preg_match( '/datum|date/', $n ) ) {
                $code = self::strecke_code( preg_replace( '/datum|date/', '', $n ) );
                if ( ! $code && preg_match( '/^(\d{2,4}[fbrsl])\b/i', trim( (string) $h ), $x ) && isset( self::STRECKEN[ strtoupper( $x[1] ) ] ) ) $code = strtoupper( $x[1] );
                if ( $code ) { $dat[ $code ] = $ci; continue; }
                if ( $n === 'datum' || $n === 'date' ) {
                    if ( isset( $str[ $ci - 1 ] ) && ! isset( $dat[ $str[ $ci - 1 ] ] ) ) $dat[ $str[ $ci - 1 ] ] = $ci;  // rechts neben der Strecke
                    else $zeile_datum = $ci;
                }
                continue;
            }
            $code = self::strecke_code( $h );
            if ( $code ) $str[ $ci ] = $code;
        }
        if ( ! $str ) return null;
        return [ 'strecken' => $str, 'datum' => $dat, 'zeile_datum' => $zeile_datum ];
    }

    /** Zeit und Datum aus einer Zelle: „0:34,63", „0:34,63 (12.05.2024)", „0:34,63 12.05.24". */
    private static function zelle_zeit( $zelle ) {
        $z = trim( (string) $zelle ); $datum = null;
        if ( preg_match( '/^(\S+)\s*\(?\s*(\d{1,2}\.\d{1,2}\.\d{2,4}|\d{4}-\d{2}-\d{2})\s*\)?$/', $z, $x ) ) { $z = $x[1]; $datum = self::datum_lesen( $x[2] ); }
        return [ $z, $datum ];
    }

    private static function zeit_eintrag( $strecke, $raw, $datum, $bahn = null, $wettkampf = '' ) {
        $sek = self::zeit_zu_sekunden( $raw );
        return [ 'strecke' => $strecke, 'raw' => $raw, 'sek' => $sek, 'gueltig' => $sek > 0,
                 'datum' => $datum, 'bahn' => $bahn, 'wettkampf' => $wettkampf ];
    }

    private static function name_jahrgang( $name_raw ) {
        $jahrgang = null; $name = trim( (string) $name_raw );
        if ( preg_match( '/^(.+?)\s*\((\d{4})\)\s*$/', $name, $m ) ) { $name = trim( $m[1] ); $jahrgang = (int) $m[2]; }
        return [ $name, $jahrgang ];
    }

    private static function parse_matrix( $tab, $hi, $k ) {
        $rows = [];
        $spalte = [];   // je Schwimmerzeile: Spalte → Index in 'zeiten' (für die Datumszeile darunter)
        for ( $i = $hi + 1; $i < count( $tab ); $i++ ) {
            $cols = $tab[ $i ];
            // Datum unter der Zeit (DSV-Bestzeitenexport): gehört zur Zeile darüber
            if ( $rows && self::ist_datumszeile( $cols, $k ) ) {
                $letzte = count( $rows ) - 1;
                foreach ( $spalte[ $letzte ] as $ci => $zi ) {
                    $d = self::datum_lesen( $cols[ $ci ] ?? '' );
                    if ( $d && empty( $rows[ $letzte ]['zeiten'][ $zi ]['datum'] ) ) $rows[ $letzte ]['zeiten'][ $zi ]['datum'] = $d;
                }
                continue;
            }
            $name_raw = trim( (string) ( $cols[0] ?? '' ) );
            if ( $name_raw === '' ) continue;
            [ $name, $jahrgang ] = self::name_jahrgang( $name_raw );
            $zd = $k['zeile_datum'] !== null ? self::datum_lesen( $cols[ $k['zeile_datum'] ] ?? '' ) : null;
            $zeiten = []; $sp = [];
            foreach ( $k['strecken'] as $ci => $strecke ) {
                [ $raw, $datum ] = self::zelle_zeit( $cols[ $ci ] ?? '' );
                if ( $raw === '' || $raw === '0' || $raw === '-' ) continue;
                if ( isset( $k['datum'][ $strecke ] ) ) $datum = self::datum_lesen( $cols[ $k['datum'][ $strecke ] ] ?? '' ) ?: $datum;
                $sp[ $ci ] = count( $zeiten );
                $zeiten[] = self::zeit_eintrag( $strecke, $raw, $datum ?: $zd );
            }
            $rows[] = [ 'name_raw' => $name_raw, 'name' => $name, 'jahrgang' => $jahrgang, 'zeiten' => $zeiten ];
            $spalte[] = $sp;
        }
        return [ 'strecken' => array_values( array_unique( $k['strecken'] ) ), 'rows' => $rows, 'aufbau' => 'tabelle',
                 'mit_datum' => self::zaehle_datum( $rows ) ];
    }

    private static function parse_liste( $tab, $hi, $s ) {
        $je = []; $strecken = []; $unlesbar = 0;
        for ( $i = $hi + 1; $i < count( $tab ); $i++ ) {
            $c = $tab[ $i ];
            $g = fn( $f ) => isset( $s[ $f ] ) ? trim( (string) ( $c[ $s[ $f ] ] ?? '' ) ) : '';
            if ( isset( $s['nachname'] ) ) {
                $nn = $g( 'nachname' ); $vn = $g( 'vorname' );
                $name_raw = $vn !== '' && strpos( $nn, ',' ) === false ? $nn . ', ' . $vn : $nn;
            } else $name_raw = $g( 'name' );
            if ( trim( $name_raw ) === '' ) continue;
            [ $name, $jahrgang ] = self::name_jahrgang( $name_raw );
            $jg = (int) preg_replace( '/\D/', '', $g( 'jahrgang' ) );
            if ( $jg >= 1900 && $jg <= 2100 ) $jahrgang = $jg;
            elseif ( $jg > 0 && $jg < 100 ) $jahrgang = $jg + ( $jg > (int) date( 'y' ) ? 1900 : 2000 );
            $code = self::strecke_code( $g( 'strecke' ), $g( 'lage' ) );
            $raw  = $g( 'zeit' );
            if ( ! $code || $raw === '' ) { $unlesbar++; continue; }
            $key = mb_strtolower( $name ) . '|' . (int) $jahrgang;
            if ( ! isset( $je[ $key ] ) ) {
                $je[ $key ] = [ 'name_raw' => $jahrgang ? $name . ' (' . $jahrgang . ')' : $name, 'name' => $name, 'jahrgang' => $jahrgang, 'zeiten' => [] ];
            }
            $je[ $key ]['zeiten'][] = self::zeit_eintrag( $code, $raw, self::datum_lesen( $g( 'datum' ) ),
                self::bahn_lesen( $g( 'bahn' ) ), self::text_kurz( $g( 'wettkampf' ), 200 ) );
            $strecken[ $code ] = true;
        }
        if ( ! $je ) return new WP_Error( 'leer', 'In der Liste wurde keine lesbare Zeit gefunden. Stehen Strecke (z. B. „100m Freistil") und Zeit (z. B. „1:05,23") in den erkannten Spalten?' );
        $order = array_keys( self::STRECKEN );
        $str = array_keys( $strecken ); usort( $str, fn( $a, $b ) => array_search( $a, $order ) - array_search( $b, $order ) );
        $rows = array_values( $je );
        return [ 'strecken' => $str, 'rows' => $rows, 'aufbau' => 'liste', 'unlesbar' => $unlesbar,
                 'mit_datum' => self::zaehle_datum( $rows ) ];
    }

    private static function zaehle_datum( $rows ) {
        $n = 0; foreach ( $rows as $r ) foreach ( $r['zeiten'] as $z ) if ( ! empty( $z['datum'] ) ) $n++;
        return $n;
    }

    /**
     * Aus vielen Zeilen (Verlauf) je Schwimmer und Strecke die schnellste —
     * bei gleicher Zeit die frühere. Schwimmer ohne Nummer (Altdaten) über
     * den Namen. Hängt „anzahl" (Zeiten auf dieser Strecke) an.
     */
    public static function nur_beste( array $rows ) {
        $beste = []; $anzahl = [];
        foreach ( $rows as $r ) {
            $k = ( (int) ( $r['swimmer_id'] ?? 0 ) > 0 ? 'id:' . (int) $r['swimmer_id'] : 'name:' . ( $r['swimmer_name'] ?? '' ) ) . '|' . $r['strecke'];
            $anzahl[ $k ] = ( $anzahl[ $k ] ?? 0 ) + 1;
            $sek = (float) $r['zeit_sek'];
            if ( $sek <= 0 && isset( $beste[ $k ] ) ) continue;
            if ( ! isset( $beste[ $k ] ) || ( $sek > 0 && ( (float) $beste[ $k ]['zeit_sek'] <= 0 || $sek < (float) $beste[ $k ]['zeit_sek']
                 || ( abs( $sek - (float) $beste[ $k ]['zeit_sek'] ) < 0.0005 && (string) ( $r['datum'] ?? '' ) !== '' && ( (string) ( $beste[ $k ]['datum'] ?? '' ) === '' || $r['datum'] < $beste[ $k ]['datum'] ) ) ) ) ) {
                $beste[ $k ] = $r;
            }
        }
        $aus = [];
        foreach ( $beste as $k => $r ) { $r['anzahl'] = $anzahl[ $k ]; $aus[] = $r; }
        usort( $aus, fn( $a, $b ) => strcmp( $a['strecke'], $b['strecke'] ) ?: ( (float) $a['zeit_sek'] <=> (float) $b['zeit_sek'] ) );
        return $aus;
    }

    /**
     * Verlauf eines Schwimmers: alle Zeiten (je Strecke) mit Datum — für die
     * Grafik. Trainer sehen nur Schwimmer ihrer Mannschaften.
     */
    public static function verlauf() {
        LSV07I_Access::check( 'sw_bz_read' );
        global $wpdb;
        $p   = $wpdb->prefix;
        $sid = absint( $_POST['swimmer_id'] ?? 0 );
        if ( ! $sid ) wp_send_json_error( [ 'message' => 'Schwimmer fehlt.' ] );
        $sw = $wpdb->get_row( $wpdb->prepare( "SELECT id, first_name, last_name, birth_date, team_id FROM {$p}mv_swimmers WHERE id = %d", $sid ), ARRAY_A );
        if ( ! $sw ) wp_send_json_error( [ 'message' => 'Diesen Schwimmer gibt es nicht.' ] );
        if ( ! ( LSV07I_Access::is_admin_raw() || LSV07I_Access::is_schwimmwart() ) ) {
            $tid  = (int) LSV07I_Access::get_trainer_id();
            $mids = array_map( 'intval', (array) ( $tid ? LSV07I_DB::get_trainer_mannschaften( $tid ) : [] ) );
            $hat  = array_keys( self::mannschaften_von( [ $sid ] )[ $sid ] ?? [] );   // live, wie im Mannschaftsbuch
            if ( ! array_intersect( $mids, array_map( 'intval', $hat ) ) ) wp_send_json_error( [ 'message' => 'Keine Berechtigung für diesen Schwimmer.' ], 403 );
        }
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT id, strecke, zeit_raw, zeit_sek, datum, bahn, wettkampf, DATE(importiert_am) AS importiert
               FROM {$p}lsv07i_bestzeiten WHERE swimmer_id = %d AND zeit_sek > 0
           ORDER BY strecke ASC, COALESCE( datum, DATE(importiert_am) ) ASC, zeit_sek ASC", $sid ), ARRAY_A );
        $je = [];
        foreach ( (array) $rows as $r ) {
            $je[ $r['strecke'] ][] = [
                'id' => (int) $r['id'], 'zeit' => $r['zeit_raw'], 'sek' => (float) $r['zeit_sek'],
                'datum' => $r['datum'], 'ohne_datum' => $r['datum'] === null, 'tag' => $r['datum'] ?: $r['importiert'],
                'bahn' => $r['bahn'] === null ? null : (int) $r['bahn'], 'wettkampf' => $r['wettkampf'],
            ];
        }
        $order = array_keys( self::STRECKEN );
        uksort( $je, fn( $a, $b ) => array_search( $a, $order ) - array_search( $b, $order ) );
        wp_send_json_success( [
            'name' => trim( $sw['first_name'] . ' ' . $sw['last_name'] ),
            'mannschaften' => array_values( self::mannschaften_von( [ $sid ] )[ $sid ] ?? [] ),
            'jahrgang' => $sw['birth_date'] ? (int) substr( $sw['birth_date'], 0, 4 ) : 0,
            'strecken' => self::STRECKEN, 'verlauf' => $je,
            'darf_loeschen' => LSV07I_Access::is_admin_raw() || LSV07I_Access::is_schwimmwart(),
        ] );
    }

    /** Hochgeladene CSV- oder Excel-Datei als Text (Tabulator-getrennt) für die Vorschau. */
    public static function datei_text() {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) LSV07I_Access::schluessel_abgelehnt();
        if ( ! self::darf_importieren() ) wp_send_json_error( [ 'message' => 'Keine Berechtigung zum Import von Bestzeiten.' ] );
        $f = $_FILES['datei'] ?? null;
        if ( ! $f || ! empty( $f['error'] ) || ! is_uploaded_file( $f['tmp_name'] ) ) wp_send_json_error( [ 'message' => 'Keine Datei empfangen.' ] );
        if ( (int) $f['size'] > 5 * 1024 * 1024 ) wp_send_json_error( [ 'message' => 'Die Datei ist größer als 5 MB.' ] );
        $endung = strtolower( pathinfo( (string) $f['name'], PATHINFO_EXTENSION ) );
        if ( $endung === 'xlsx' ) {
            $tab = self::xlsx_to_array( $f['tmp_name'] );
            if ( is_wp_error( $tab ) ) wp_send_json_error( [ 'message' => $tab->get_error_message() ] );
            $text = implode( "\n", array_map( fn( $z ) => implode( "\t", array_map( fn( $c ) => str_replace( [ "\t", "\n", "\r" ], ' ', (string) $c ), (array) $z ) ), $tab ) );
        } elseif ( in_array( $endung, [ 'csv', 'txt', 'tsv' ], true ) ) {
            $text = (string) file_get_contents( $f['tmp_name'] );
            if ( ! mb_check_encoding( $text, 'UTF-8' ) ) $text = mb_convert_encoding( $text, 'UTF-8', 'Windows-1252' );
        } else {
            wp_send_json_error( [ 'message' => 'Bitte eine CSV- oder Excel-Datei (.xlsx) wählen.' ] );
        }
        wp_send_json_success( [ 'text' => $text ] );
    }

    /**
     * Versucht einen Schwimmer in der Mannschafts-Liste zu finden.
     * Match-Strategie:
     *   1. Name (egal ob "Vorname Nachname" oder "Nachname, Vorname")
     *   2. Geburtsjahr aus birth_date
     * Liefert Schwimmer-Array mit id, first_name, last_name, jahrgang oder null.
     */
    /**
     * Findet den Schwimmer zu einem CSV-Namen.
     * Rückgabe: ['id'=>…, 'first_name'=>…, 'last_name'=>…, 'jahrgang'=>…,
     *            'confidence'=>'exact'|'fuzzy_doppelname',
     *            'hinweis'=>'… optionale Erläuterung …']
     * oder ['confidence'=>'ambiguous', 'kandidaten'=>[…]]  bei Mehrdeutigkeit
     * oder null bei keinem Treffer.
     *
     * Toleranzen:
     *  - Komma-Format "Nachname, Vorname" und "Vorname Nachname"
     *  - Reihenfolge Vor-/Nachname egal (Heuristik)
     *  - Jahrgang in Klammern "(2010)" wird verglichen, wenn beide Seiten ihn haben
     *  - Doppelnamen: "Anna-Maria" matcht "Anna" (und umgekehrt), wenn ein Teil
     *    eines Doppelnamens (per Bindestrich oder Leerzeichen geteilt) dem
     *    Vergleichswert entspricht. Match-Stufe: fuzzy_doppelname.
     */
    /**
     * Ordnet einen Namen aus der Zwischenablage einem Schwimmer zu.
     *
     * Gesucht wird in mehreren Stufen, von streng nach tolerant. Sobald eine
     * Stufe Treffer liefert, entscheidet sie — so gewinnt eine exakte
     * Übereinstimmung immer gegen einen unscharfen Treffer.
     *
     *   1. exakt                Name stimmt zeichengenau (Groß/klein egal)
     *   2. Schreibweise         ü/ue/u, ä/ae/a, ö/oe/o, ß/ss werden gleichgesetzt
     *   3. Doppelname           „Anna" trifft „Anna-Maria", „Karl" trifft „Karl Heinz"
     *   4. nur ein Namensteil   nur Nachname (oder nur Vorname) angegeben
     *   5. Tippfehler           ein bis zwei abweichende Zeichen
     *
     * Stufe 1 und 2 gelten als sicher, ab Stufe 3 wird zur Bestätigung
     * vorgelegt. Mehrere Treffer innerhalb einer Stufe ⇒ „ambiguous".
     */
    public static function match_schwimmer( $name_raw, $jahrgang, $schwimmer_liste ) {
        // Name aus Eingabe normalisieren (führende/mehrfache Leerzeichen weg)
        $name_clean = preg_replace( '/\s+/', ' ', trim( (string) $name_raw ) );
        // Jahrgang in Klammern am Ende übernehmen, wenn keiner mitgegeben wurde
        if ( preg_match( '/^(.+?)\s*\((\d{4})\)\s*$/', $name_clean, $m ) ) {
            $name_clean = trim( $m[1] );
            if ( ! $jahrgang ) $jahrgang = (int) $m[2];
        }
        if ( $name_clean === '' ) return null;

        // Vor-/Nachname trennen
        $vorname = $nachname = '';
        $nur_ein_teil = false;
        if ( strpos( $name_clean, ',' ) !== false ) {
            list( $nachname, $vorname ) = array_map( 'trim', explode( ',', $name_clean, 2 ) );
            if ( $vorname === '' ) $nur_ein_teil = true;
        } else {
            $parts = preg_split( '/\s+/', $name_clean );
            if ( count( $parts ) >= 2 ) {
                $nachname = array_pop( $parts );
                $vorname  = implode( ' ', $parts );
            } else {
                $nachname     = $name_clean;
                $nur_ein_teil = true;
            }
        }

        $vorname_n  = self::norm( $vorname );
        $nachname_n = self::norm( $nachname );
        $vorname_h  = self::norm_hart( $vorname );
        $nachname_h = self::norm_hart( $nachname );

        // Treffer je Stufe sammeln
        $stufen = [ 'exakt' => [], 'schreibweise' => [], 'doppelname' => [], 'einzelteil' => [], 'tippfehler' => [] ];

        foreach ( $schwimmer_liste as $sw ) {
            $sw_jahr = ! empty( $sw['birth_date'] ) ? (int) substr( $sw['birth_date'], 0, 4 ) : 0;
            // Jahrgang muss passen, wenn beide Seiten ihn haben
            if ( $jahrgang && $sw_jahr && $jahrgang !== $sw_jahr ) continue;

            $sw_v = self::norm( $sw['first_name'] );
            $sw_n = self::norm( $sw['last_name'] );
            $sw_vh = self::norm_hart( $sw['first_name'] );
            $sw_nh = self::norm_hart( $sw['last_name'] );

            // ── 1) Exakt (auch mit vertauschter Reihenfolge) ──────────────
            if ( ! $nur_ein_teil
              && ( ( $sw_v === $vorname_n && $sw_n === $nachname_n )
                || ( $sw_v === $nachname_n && $sw_n === $vorname_n ) ) ) {
                $stufen['exakt'][] = self::result( $sw, $sw_jahr, 'exact', '' );
                continue;
            }

            // ── 2) Abweichende Schreibweise (Umlaute, ß) ──────────────────
            if ( ! $nur_ein_teil
              && ( ( $sw_vh === $vorname_h && $sw_nh === $nachname_h )
                || ( $sw_vh === $nachname_h && $sw_nh === $vorname_h ) ) ) {
                $sw_full = trim( $sw['first_name'] . ' ' . $sw['last_name'] );
                $stufen['schreibweise'][] = self::result( $sw, $sw_jahr, 'exact',
                    "Abweichende Schreibweise (Stammdaten: „{$sw_full}“)" );
                continue;
            }

            // ── 3) Doppelname ─────────────────────────────────────────────
            if ( ! $nur_ein_teil ) {
                $v_match      = self::name_teilmatch( $sw_vh, $vorname_h );
                $n_match      = self::name_teilmatch( $sw_nh, $nachname_h );
                $v_match_swap = self::name_teilmatch( $sw_vh, $nachname_h );
                $n_match_swap = self::name_teilmatch( $sw_nh, $vorname_h );
                if ( ( $v_match && $n_match ) || ( $v_match_swap && $n_match_swap ) ) {
                    $unterschiede = [];
                    if ( $sw_v !== $vorname_n && $sw_v !== $nachname_n ) {
                        $unterschiede[] = "Vorname Stammdaten „{$sw['first_name']}“, Eingabe „{$vorname}“";
                    }
                    if ( $sw_n !== $nachname_n && $sw_n !== $vorname_n ) {
                        $unterschiede[] = "Nachname Stammdaten „{$sw['last_name']}“, Eingabe „{$nachname}“";
                    }
                    $stufen['doppelname'][] = self::result( $sw, $sw_jahr, 'fuzzy_doppelname',
                        $unterschiede
                            ? 'Doppelname-Übereinstimmung: ' . implode( '; ', $unterschiede )
                            : 'Doppelname-Übereinstimmung' );
                    continue;
                }
            }

            // ── 4) Nur ein Namensteil angegeben ───────────────────────────
            if ( $nur_ein_teil ) {
                if ( $sw_nh === $nachname_h || $sw_vh === $nachname_h
                  || self::name_teilmatch( $sw_nh, $nachname_h )
                  || self::name_teilmatch( $sw_vh, $nachname_h ) ) {
                    $sw_full = trim( $sw['first_name'] . ' ' . $sw['last_name'] );
                    $stufen['einzelteil'][] = self::result( $sw, $sw_jahr, 'fuzzy_doppelname',
                        "Nur ein Namensteil angegeben — passt auf „{$sw_full}“" );
                }
                continue;
            }

            // ── 5) Tippfehler ─────────────────────────────────────────────
            $v_nah = self::fast_gleich( $sw_vh, $vorname_h );
            $n_nah = self::fast_gleich( $sw_nh, $nachname_h );
            if ( ( $v_nah && $n_nah )
              || ( $sw_vh === $vorname_h && $n_nah )
              || ( $sw_nh === $nachname_h && $v_nah ) ) {
                $sw_full = trim( $sw['first_name'] . ' ' . $sw['last_name'] );
                $stufen['tippfehler'][] = self::result( $sw, $sw_jahr, 'fuzzy_doppelname',
                    "Schreibweise weicht leicht ab (Stammdaten: „{$sw_full}“)" );
            }
        }

        // Erste Stufe mit Treffern entscheidet
        foreach ( $stufen as $treffer ) {
            if ( count( $treffer ) === 1 ) return $treffer[0];
            if ( count( $treffer ) > 1 ) {
                return [ 'confidence' => 'ambiguous', 'kandidaten' => $treffer ];
            }
        }
        return null;
    }

    /**
     * Zwei Namensteile gelten als "fast gleich", wenn sie sich nur in wenigen
     * Zeichen unterscheiden. Die erlaubte Abweichung wächst mit der Länge,
     * damit kurze Namen (Tim/Tom, Jan/Jon) nicht fälschlich zusammenfallen.
     */
    private static function fast_gleich( $a, $b ) {
        if ( $a === '' || $b === '' ) return false;
        if ( $a === $b ) return true;
        $len = min( mb_strlen( $a ), mb_strlen( $b ) );
        if ( $len < 4 ) return false;                 // zu kurz für Toleranz
        $erlaubt = $len >= 8 ? 2 : 1;
        if ( abs( mb_strlen( $a ) - mb_strlen( $b ) ) > $erlaubt ) return false;
        if ( levenshtein( $a, $b ) <= $erlaubt ) return true;
        // Vertauschte Nachbarzeichen („Jonsa" statt „Jonas") zählen als ein
        // Fehler; levenshtein() wertet sie als zwei.
        return self::nachbartausch( $a, $b );
    }

    /** Prüft, ob sich zwei gleich lange Wörter nur durch einen Tausch
     *  zweier benachbarter Zeichen unterscheiden. */
    private static function nachbartausch( $a, $b ) {
        if ( strlen( $a ) !== strlen( $b ) ) return false;
        $abw = [];
        for ( $i = 0; $i < strlen( $a ); $i++ ) {
            if ( $a[ $i ] !== $b[ $i ] ) {
                $abw[] = $i;
                if ( count( $abw ) > 2 ) return false;
            }
        }
        if ( count( $abw ) !== 2 ) return false;
        [ $i, $j ] = $abw;
        return $j === $i + 1 && $a[ $i ] === $b[ $j ] && $a[ $j ] === $b[ $i ];
    }

    /** Rückgabe-Struktur eines Treffers. */
    private static function result( $sw, $jahrgang, $confidence, $hinweis ) {
        return [
            'id'              => (int) $sw['id'],
            'first_name'      => $sw['first_name'],
            'last_name'       => $sw['last_name'],
            'jahrgang'        => $jahrgang,
            'mannschaft_id'   => (int) ( $sw['mannschaft_id'] ?? 0 ),
            'mannschaft_name' => $sw['mannschaft_name'] ?? '',
            'confidence'      => $confidence,
            'hinweis'         => $hinweis,
        ];
    }

    /**
     * Vergleicht einen Stammdaten-Namensteil ($soll) mit einem CSV-Namensteil
     * ($ist) und akzeptiert Doppelnamen-Übereinstimmungen.
     * Beide Werte müssen bereits normalisiert sein (lowercase, Whitespace).
     *
     * Match-Fälle:
     *  - Exakte Gleichheit
     *  - Einer der Werte ist Teil eines Doppelnamens des anderen (mit „-" oder Leerzeichen)
     *  - Beide haben Doppelnamen mit mindestens einem gemeinsamen Bestandteil
     */
    private static function name_teilmatch( $soll, $ist ) {
        if ( $soll === '' || $ist === '' ) return false;
        if ( $soll === $ist ) return true;
        // Zerlegen an "-" oder Leerzeichen (Doppelname-Bestandteile)
        $soll_parts = preg_split( '/[\s\-]+/', $soll, -1, PREG_SPLIT_NO_EMPTY );
        $ist_parts  = preg_split( '/[\s\-]+/', $ist,  -1, PREG_SPLIT_NO_EMPTY );
        // Mindestens ein gemeinsamer Bestandteil mit ≥ 2 Buchstaben
        foreach ( $soll_parts as $sp ) {
            if ( mb_strlen( $sp ) < 2 ) continue;
            if ( in_array( $sp, $ist_parts, true ) ) return true;
        }
        return false;
    }

    /**
     * Normalisiert Strings für Namensvergleich:
     * Kleinbuchstaben, Whitespace zusammenfassen, Umlaute behalten.
     */
    public static function norm( $s ) {
        $s = trim( (string) $s );
        $s = function_exists( 'mb_strtolower' ) ? mb_strtolower( $s, 'UTF-8' ) : strtolower( $s );
        $s = preg_replace( '/\s+/', ' ', $s );
        return $s;
    }

    /**
     * Härtere Normalisierung für den Vergleich abweichender Schreibweisen:
     * Umlaute und ß werden auf ihre Grundform gebracht, damit „Müller",
     * „Mueller" und „Muller" alle als derselbe Name gelten. Ebenso werden
     * Akzente entfernt und Bindestriche zu Leerzeichen. Nur zum Vergleichen,
     * angezeigt wird immer die Originalschreibweise.
     */
    public static function norm_hart( $s ) {
        $s = self::norm( $s );
        // Zuerst die deutschen Sonderfälle mit zwei Buchstaben
        $s = strtr( $s, [
            'ä' => 'a', 'ö' => 'o', 'ü' => 'u', 'ß' => 'ss',
            'æ' => 'ae', 'ø' => 'o', 'å' => 'a',
        ] );
        // "ue"/"oe"/"ae" als Umschrift behandeln — nach der Umlaut-Ersetzung,
        // damit "Müller"→"muller" und "Mueller"→"muller" zusammenfallen.
        // Bewusst OHNE "ss"→"s": das würde sonst auch echte Namenspaare wie
        // Hasse/Hase zusammenfallen lassen. Für ß genügt die Ersetzung oben,
        // weil "Groß" und "Gross" beide auf "gross" landen.
        $s = strtr( $s, [ 'ae' => 'a', 'oe' => 'o', 'ue' => 'u' ] );
        // Verbleibende Akzente entfernen
        if ( function_exists( 'iconv' ) ) {
            $t = @iconv( 'UTF-8', 'ASCII//TRANSLIT//IGNORE', $s );
            if ( $t !== false && $t !== '' ) $s = strtolower( $t );
        }
        // Alles außer Buchstaben/Ziffern/Leerzeichen raus
        $s = preg_replace( '/[^a-z0-9 ]+/u', ' ', $s );
        $s = preg_replace( '/\s+/', ' ', trim( $s ) );
        return $s;
    }

    /**
     * Wer darf Bestzeiten importieren: Administrator, Schwimmwart oder wer
     * das Einzelrecht "Bestzeiten importieren" zugewiesen bekommen hat.
     * Ohne diese Ergänzung schlug der Import bei Trainern fehl, denen das
     * Recht ausdrücklich vergeben worden war.
     */
    private static function darf_importieren() {
        if ( LSV07I_Access::is_admin_raw() )    return true;
        if ( LSV07I_Access::is_schwimmwart() )  return true;
        return class_exists( 'LSV07I_Permissions' )
            && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_BESTZEIT_IMPORT );
    }

}
