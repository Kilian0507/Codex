<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Sparte_Abrechnung (9.41.0)
 * ---------------------------------
 * „Abrechnen" für Trainer von Fitness und Triathlon. Funktioniert wie im
 * Mannschaftsbuch Schwimmen: Nach dem Laden einer Trainingseinheit steht
 * jeder Trainer der Gruppe mit einem Knopf da. Ein Klick trägt den Tag in
 * seine Quartalsabrechnung ein oder nimmt ihn wieder heraus.
 *
 * Seit 9.41.0 gibt es je Quartal EINE Abrechnung für alle Sparten
 * (bereich 'schwimmen' in lsv07i_abrechnung). Die Zeile erkennt man an der
 * Quelle ('fitness' / 'triathlon'), und in der Mannschaftsspalte steht
 * „Fitness: Gruppe". Ältere offene Abrechnungen mit bereich
 * 'fitness'/'triathlon' werden beim ersten Zugriff in die gemeinsame
 * übernommen. Eingereichte und genehmigte bleiben, wie sie geprüft wurden.
 *
 * Die Trainer einer Sparte (lsv07i_fit_trainer / lsv07i_tri_trainer)
 * werden über die Person (Admin → Personen) oder ihr WordPress-Konto dem
 * allgemeinen Trainerprofil (lsv07i_trainer) zugeordnet, an dem die
 * Abrechnung hängt.
 */
class LSV07I_Sparte_Abrechnung {

    const SPARTEN = [
        'fit' => [ 'quelle' => 'fitness',   'name' => 'Fitness',   'legacy' => 'legacy_fit_trainer_id' ],
        'tri' => [ 'quelle' => 'triathlon', 'name' => 'Triathlon', 'legacy' => 'legacy_tri_trainer_id' ],
    ];
    /** In diesen Bereich gehen alle Sparten (eine Abrechnung je Quartal). */
    const ZIEL_BEREICH = 'schwimmen';

    private static function sp( $sparte ) {
        if ( ! isset( self::SPARTEN[ $sparte ] ) ) wp_send_json_error( [ 'message' => 'Unbekannte Sparte.' ] );
        return self::SPARTEN[ $sparte ];
    }

    private static function quartal_von( $datum ) {
        $ts = strtotime( $datum );
        return [ 'Q' . (int) ceil( (int) date( 'n', $ts ) / 3 ), (int) date( 'Y', $ts ) ];
    }

    /** Gibt es diese Spalte (Personen-Tabelle ist erst ab 9.x da)? */
    private static function spalte_da( $tabelle, $spalte ) {
        global $wpdb;
        static $cache = [];
        $k = $tabelle . '.' . $spalte;
        if ( ! isset( $cache[ $k ] ) ) {
            $cache[ $k ] = (bool) $wpdb->get_var( $wpdb->prepare(
                "SELECT 1 FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s LIMIT 1",
                $wpdb->prefix . $tabelle, $spalte ) );
        }
        return $cache[ $k ];
    }

    /**
     * Das allgemeine Trainerprofil (lsv07i_trainer) zu einem Trainer der
     * Sparte. Liefert [ id, fehler ]. Legt ein Profil nur an, wenn der
     * Trainer ein WordPress-Konto hat und dort kein deaktiviertes Profil
     * liegt — Deaktivieren bleibt eine Entscheidung der Verwaltung.
     */
    public static function profil( $sparte, array $t, $anlegen = false ) {
        global $wpdb;
        $p  = $wpdb->prefix;
        $sp = self::sp( $sparte );

        // 1. Über die Person (Admin → Personen verknüpft beide Datensätze).
        if ( self::spalte_da( 'lsv07i_personen', $sp['legacy'] ) && self::spalte_da( 'lsv07i_personen', 'legacy_trainer_id' ) ) {
            $tid = (int) $wpdb->get_var( $wpdb->prepare(
                "SELECT t.id FROM {$p}lsv07i_personen pe
                   JOIN {$p}lsv07i_trainer t ON t.id = pe.legacy_trainer_id AND t.aktiv = 1
                  WHERE pe.{$sp['legacy']} = %d LIMIT 1", (int) $t['id'] ) );
            if ( $tid ) return [ $tid, '' ];
        }
        $uid = (int) ( $t['wp_user_id'] ?? 0 );
        if ( ! $uid ) {
            return [ 0, $t['name'] . ' hat kein Benutzerkonto — bitte unter Admin → Personen mit einem Konto oder Trainerprofil verknüpfen.' ];
        }
        // 2. Über das WordPress-Konto.
        $tid = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$p}lsv07i_trainer WHERE wp_user_id = %d AND aktiv = 1 ORDER BY id ASC LIMIT 1", $uid ) );
        if ( $tid ) return [ $tid, '' ];
        if ( $wpdb->get_var( $wpdb->prepare(
            "SELECT 1 FROM {$p}lsv07i_trainer WHERE wp_user_id = %d AND aktiv = 0 LIMIT 1", $uid ) ) ) {
            return [ 0, 'Das Trainerprofil von ' . $t['name'] . ' ist deaktiviert.' ];
        }
        if ( ! $anlegen ) return [ 0, '' ];   // wird beim ersten „Abrechnen" angelegt
        $u = get_userdata( $uid );
        if ( ! $u ) return [ 0, 'Das Benutzerkonto von ' . $t['name'] . ' gibt es nicht mehr.' ];
        $wpdb->insert( $p . 'lsv07i_trainer', [
            'name'       => $t['name'] !== '' ? $t['name'] : ( $u->display_name ?: $u->user_login ),
            'email'      => $t['email'] ?? $u->user_email,
            'wp_user_id' => $uid,
            'aktiv'      => 1,
        ], [ '%s', '%s', '%d', '%d' ] );
        $tid = (int) $wpdb->insert_id;
        if ( $tid && class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( 'abrechnung.trainerprofil_angelegt', [
                'bereich' => 'Abrechnung', 'ziel_typ' => 'trainer', 'ziel_id' => $tid, 'ziel_name' => $t['name'],
                'details' => 'Beim Abrechnen in ' . $sp['name'] . ' angelegt.',
            ] );
        }
        return [ $tid, $tid ? '' : 'Trainerprofil konnte nicht angelegt werden.' ];
    }

    /**
     * Die gemeinsame Quartalsabrechnung holen (und bei $anlegen anlegen).
     * Übernimmt dabei offene Abrechnungen älterer Fassungen mit eigenem
     * Bereich für diese Sparte.
     */
    public static function abrechnung( $trainer_id, $quartal, $jahr, $anlegen = false ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $abr = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, abr_status FROM {$p}lsv07i_abrechnung
              WHERE trainer_id = %d AND bereich = %s AND quartal = %s AND jahr = %d LIMIT 1",
            (int) $trainer_id, self::ZIEL_BEREICH, $quartal, (int) $jahr ), ARRAY_A );
        if ( ! $abr && $anlegen ) {
            $wpdb->insert( $p . 'lsv07i_abrechnung', [
                'trainer_id' => (int) $trainer_id, 'bereich' => self::ZIEL_BEREICH,
                'quartal' => $quartal, 'jahr' => (int) $jahr, 'abr_status' => 'entwurf',
            ], [ '%d', '%s', '%s', '%d', '%s' ] );
            if ( $wpdb->insert_id ) $abr = [ 'id' => (int) $wpdb->insert_id, 'abr_status' => 'entwurf' ];
        }
        if ( $abr && LSV07I_Ajax_Abrechnung::ist_bearbeitbar( $abr['abr_status'] ) ) {
            self::alte_uebernehmen( (int) $trainer_id, $quartal, (int) $jahr, (int) $abr['id'] );
        }
        return $abr;
    }

    /**
     * Offene Abrechnungen mit bereich 'fitness'/'triathlon' (bis 9.40.x)
     * gehen in die gemeinsame über: ihre Zeilen wandern, die leere Hülle
     * wird gelöscht. Eingereichte, genehmigte oder bezahlte bleiben.
     */
    public static function alte_uebernehmen( $trainer_id, $quartal, $jahr, $ziel_id ) {
        global $wpdb;
        $p = $wpdb->prefix;
        $alte = $wpdb->get_results( $wpdb->prepare(
            "SELECT id, bereich FROM {$p}lsv07i_abrechnung
              WHERE trainer_id = %d AND quartal = %s AND jahr = %d
                AND bereich IN ( 'fitness', 'triathlon' ) AND id <> %d
                AND " . LSV07I_Ajax_Abrechnung::sql_bearbeitbar( 'abr_status' ),
            (int) $trainer_id, $quartal, (int) $jahr, (int) $ziel_id ), ARRAY_A );
        foreach ( (array) $alte as $a ) {
            $name = $a['bereich'] === 'fitness' ? 'Fitness' : 'Triathlon';
            $wpdb->query( $wpdb->prepare(
                "UPDATE {$p}lsv07i_abr_trainingstage
                    SET abrechnung_id = %d,
                        mannschaft_name = IF( mannschaft_name LIKE %s, mannschaft_name, LEFT( CONCAT( %s, mannschaft_name ), 100 ) )
                  WHERE abrechnung_id = %d",
                (int) $ziel_id, $name . ':%', $name . ': ', (int) $a['id'] ) );
            foreach ( [ 'lsv07i_abr_wettkampf', 'lsv07i_abr_kilometer' ] as $tab ) {
                $wpdb->update( $p . $tab, [ 'abrechnung_id' => (int) $ziel_id ], [ 'abrechnung_id' => (int) $a['id'] ], [ '%d' ], [ '%d' ] );
            }
            $wpdb->delete( $p . 'lsv07i_abrechnung', [ 'id' => (int) $a['id'] ], [ '%d' ] );
            if ( class_exists( 'LSV07I_Log' ) ) {
                LSV07I_Log::write( 'abrechnung.sparte_uebernommen', [
                    'bereich' => 'Abrechnung', 'ziel_typ' => 'abrechnung', 'ziel_id' => (int) $ziel_id,
                    'ziel_name' => $quartal . ' ' . $jahr,
                    'details' => 'Offene ' . $name . '-Abrechnung Nr. ' . (int) $a['id'] . ' in die gemeinsame Quartalsabrechnung übernommen.',
                ] );
            }
        }
    }

    /**
     * 9.41.1: Auswahl „Mannschaft" beim manuellen Training — Schwimmen,
     * Fitness und Triathlon. Die Namen der Sparten tragen denselben Vorsatz
     * wie die per „Abrechnen" eingetragenen Tage („Fitness: Rücken").
     * Doppelte Namen erscheinen nur einmal.
     */
    public static function mannschaften_fuer_abrechnung() {
        global $wpdb;
        $p = $wpdb->prefix;
        $out = [];
        foreach ( (array) LSV07I_DB::get_mannschaften() as $m ) {
            $out[] = [ 'sparte' => 'Schwimmen', 'name' => (string) $m['name'] ];
        }
        foreach ( self::SPARTEN as $sp => $d ) {
            /* 9.41.2: alle Gruppen, wie sie unter Triathlon/Fitness → Gruppen
               stehen. Die Sparten selbst werten „aktiv" bei Gruppen nirgends
               aus; der Filter darauf liess dort sichtbare Gruppen fehlen. */
            if ( ! self::spalte_da( "lsv07i_{$sp}_gruppen", 'name' ) ) continue;
            foreach ( (array) $wpdb->get_col( "SELECT name FROM {$p}lsv07i_{$sp}_gruppen WHERE name <> '' ORDER BY sort_order ASC, name ASC" ) as $n ) {
                $name = mb_substr( $d['name'] . ': ' . $n, 0, 100 );
                if ( ! in_array( $name, array_column( $out, 'name' ), true ) ) $out[] = [ 'sparte' => $d['name'], 'name' => $name ];
            }
        }
        return $out;
    }

    /** Alle aktiven Trainer der Gruppe der Session, mit Stand der Abrechnung. */
    public static function trainer_liste( $sparte, array $session ) {
        global $wpdb;
        $p  = $wpdb->prefix;
        $sp = self::sp( $sparte );
        $rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT t.id, t.name, t.email, t.wp_user_id
               FROM {$p}lsv07i_{$sparte}_trainer t
               JOIN {$p}lsv07i_{$sparte}_trainer_gruppe tg ON tg.trainer_id = t.id
              WHERE tg.gruppe_id = %d AND t.aktiv = 1
           ORDER BY t.name ASC", (int) $session['gruppe_id'] ), ARRAY_A );
        list( $q, $j ) = self::quartal_von( $session['training_datum'] );
        $out = [];
        foreach ( (array) $rows as $t ) {
            list( $tid, $hinweis ) = self::profil( $sparte, $t );
            $abgerechnet = 0; $gesperrt = 0;
            if ( $tid ) {
                $abr = $wpdb->get_row( $wpdb->prepare(
                    "SELECT id, abr_status FROM {$p}lsv07i_abrechnung
                      WHERE trainer_id = %d AND bereich = %s AND quartal = %s AND jahr = %d LIMIT 1",
                    $tid, self::ZIEL_BEREICH, $q, $j ), ARRAY_A );
                // Auch eine alte, schon eingereichte Sparten-Abrechnung zählt.
                $abr_ids = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare(
                    "SELECT id FROM {$p}lsv07i_abrechnung
                      WHERE trainer_id = %d AND quartal = %s AND jahr = %d AND bereich IN ( %s, %s )",
                    $tid, $q, $j, self::ZIEL_BEREICH, $sp['quelle'] ) ) );
                if ( $abr_ids ) {
                    $abgerechnet = (int) (bool) $wpdb->get_var( $wpdb->prepare(
                        "SELECT 1 FROM {$p}lsv07i_abr_trainingstage
                          WHERE abrechnung_id IN (" . implode( ',', $abr_ids ) . ")
                            AND quelle = %s AND anwesenheit_id = %d AND manuell_geloescht = 0 LIMIT 1",
                        $sp['quelle'], (int) $session['id'] ) );
                }
                if ( $abr && ! LSV07I_Ajax_Abrechnung::ist_bearbeitbar( $abr['abr_status'] ) ) $gesperrt = 1;
            }
            $out[] = [
                'id'          => (int) $t['id'],
                'name'        => (string) $t['name'],
                'abgerechnet' => $abgerechnet,
                'gesperrt'    => $gesperrt,
                'hinweis'     => $hinweis,
            ];
        }
        return $out;
    }

    /**
     * Trainingstag für einen Trainer der Gruppe ein- oder austragen.
     * Aufrufer hat Session (eigene Gruppe) und Recht schon geprüft.
     */
    public static function abrechnen( $sparte, array $session, $trainer_id, $an, $stunden ) {
        global $wpdb;
        $p  = $wpdb->prefix;
        $sp = self::sp( $sparte );

        if ( $an && ! empty( $session['ausgefallen'] ) ) {   // herausnehmen geht immer
            wp_send_json_error( [ 'message' => 'Das Training ist ausgefallen — dafür wird nichts abgerechnet.' ] );
        }
        $t = $wpdb->get_row( $wpdb->prepare(
            "SELECT t.id, t.name, t.email, t.wp_user_id
               FROM {$p}lsv07i_{$sparte}_trainer t
               JOIN {$p}lsv07i_{$sparte}_trainer_gruppe tg ON tg.trainer_id = t.id AND tg.gruppe_id = %d
              WHERE t.id = %d AND t.aktiv = 1 LIMIT 1",
            (int) $session['gruppe_id'], (int) $trainer_id ), ARRAY_A );
        if ( ! $t ) wp_send_json_error( [ 'message' => 'Diese Person ist kein Trainer dieser Gruppe.' ] );

        list( $tid, $fehler ) = self::profil( $sparte, $t, (bool) $an );
        if ( ! $tid ) {
            if ( ! $an ) wp_send_json_error( [ 'message' => 'Für ' . $t['name'] . ' gibt es keine Abrechnung.' ] );
            wp_send_json_error( [ 'message' => $fehler ?: 'Kein Trainerprofil.' ] );
        }
        list( $q, $j ) = self::quartal_von( $session['training_datum'] );
        $abr = self::abrechnung( $tid, $q, $j, (bool) $an );
        if ( ! $abr ) wp_send_json_error( [ 'message' => 'Für ' . $t['name'] . ' gibt es keine Abrechnung ' . $q . ' ' . $j . '.' ] );
        if ( ! LSV07I_Ajax_Abrechnung::ist_bearbeitbar( $abr['abr_status'] ) ) {
            wp_send_json_error( [ 'message' => 'Die Abrechnung ' . $q . ' ' . $j . ' von ' . $t['name'] . ' ist schon eingereicht — sie wird nicht mehr verändert.' ] );
        }

        $zeile = $wpdb->get_row( $wpdb->prepare(
            "SELECT id, manuell_geloescht FROM {$p}lsv07i_abr_trainingstage
              WHERE abrechnung_id = %d AND quelle = %s AND anwesenheit_id = %d LIMIT 1",
            (int) $abr['id'], $sp['quelle'], (int) $session['id'] ), ARRAY_A );

        if ( $an ) {
            if ( $zeile ) {
                // Bewusst gedrückt: ein früher entfernter Tag kommt zurück.
                if ( (int) $zeile['manuell_geloescht'] ) {
                    $wpdb->update( $p . 'lsv07i_abr_trainingstage', [ 'manuell_geloescht' => 0 ], [ 'id' => (int) $zeile['id'] ], [ '%d' ], [ '%d' ] );
                }
            } else {
                $wpdb->insert( $p . 'lsv07i_abr_trainingstage', [
                    'abrechnung_id'     => (int) $abr['id'],
                    'datum'             => $session['training_datum'],
                    'mannschaft_name'   => mb_substr( $sp['name'] . ': ' . $session['gruppe_name'], 0, 100 ),
                    'stunden'           => (float) $stunden,
                    'stunden_plan'      => (float) $stunden,
                    'quelle'            => $sp['quelle'],
                    'anwesenheit_id'    => (int) $session['id'],
                    'begruendung'       => $sp['name'] . '-Training',
                    'manuell_geloescht' => 0,
                ], [ '%d', '%s', '%s', '%f', '%f', '%s', '%d', '%s', '%d' ] );
                if ( ! $wpdb->insert_id ) wp_send_json_error( [ 'message' => 'Trainingstag konnte nicht eingetragen werden.' ] );
            }
        } elseif ( $zeile ) {
            $wpdb->delete( $p . 'lsv07i_abr_trainingstage', [ 'id' => (int) $zeile['id'] ], [ '%d' ] );
        }
        if ( class_exists( 'LSV07I_Log' ) ) {
            LSV07I_Log::write( $an ? 'abrechnung.sparte_abgerechnet' : 'abrechnung.sparte_entfernt', [
                'bereich' => 'Abrechnung', 'ziel_typ' => 'abrechnung', 'ziel_id' => (int) $abr['id'],
                'ziel_name' => $t['name'] . ' – ' . $q . ' ' . $j,
                'details' => $sp['name'] . ': ' . $session['gruppe_name'] . ', ' . $session['training_datum'],
            ] );
        }
        return $an ? 'Trainingstag in die Abrechnung eingetragen.' : 'Trainingstag aus der Abrechnung entfernt.';
    }
}
