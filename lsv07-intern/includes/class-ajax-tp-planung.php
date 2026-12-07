<?php
if ( ! defined( 'ABSPATH' ) ) exit;
/**
 * LSV07I_Ajax_TP_Planung (seit 9.27.0)
 * -----------------------------------
 * Trainingspläne an Mannschaftstage legen und über die Saison planen.
 *
 *   Zuordnung   Ein Plan je Mannschaft und Tag (lsv07i_tp_zuordnung).
 *               Legen darf, wer die Mannschaft führt (dieselbe Regel wie im
 *               Mannschaftsbuch: LSV07I_Access::erlaubte_mannschaften) und
 *               den Plan lesen darf (eigener oder freigegebener Plan, keine
 *               Vorlage).
 *   Sichtbar    Der Plan des Tages ist für ALLE Trainer der Mannschaft
 *               sichtbar — auch wenn er nicht freigegeben ist. Bearbeiten
 *               kann ihn weiterhin nur sein Ersteller. Diese Sicht gilt nur
 *               über die Zuordnung (tag_plan), nicht für die Planliste.
 *   Kalender    Je Mannschaft und Saison: die Trainingstage aus den
 *               Trainingszeiten, die gelegten Pläne und je Woche ein Ziel
 *               in Metern (lsv07i_tp_ziel) gegen den geplanten Umfang.
 *
 * Ein Plan im Papierkorb verschwindet aus Kalender und Mannschaftsbuch und
 * kommt beim Wiederherstellen mit seinen Zuordnungen zurück; endgültig
 * gelöscht nimmt er sie mit (LSV07I_Ajax_Trainingsplan::plan_entfernen).
 */
class LSV07I_Ajax_TP_Planung {

    /** Höchstens so viele Wochen zeigt der Kalender. */
    const MAX_WOCHEN = 60;
    /** Wochenziel höchstens (Meter). */
    const MAX_ZIEL = 200000;

    public static function init() {
        add_action( 'wp_ajax_lsv07i_tp_zuordnen',   [ __CLASS__, 'zuordnen'   ] );
        add_action( 'wp_ajax_lsv07i_tp_tag_plan',   [ __CLASS__, 'tag_plan'   ] );
        add_action( 'wp_ajax_lsv07i_tp_kalender',   [ __CLASS__, 'kalender'   ] );
        add_action( 'wp_ajax_lsv07i_tp_ziel_save',  [ __CLASS__, 'ziel_save'  ] );
    }

    public static function tabellen_sicherstellen() {
        static $erledigt = false;
        if ( $erledigt ) return;
        $erledigt = true;
        global $wpdb;
        $p = $wpdb->prefix;
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_tp_zuordnung (
            id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
            plan_id       INT UNSIGNED NOT NULL,
            mannschaft_id INT UNSIGNED NOT NULL,
            datum         DATE NOT NULL,
            angelegt_von  BIGINT UNSIGNED NOT NULL DEFAULT 0,
            angelegt_am   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_mann_datum (mannschaft_id, datum),
            KEY idx_plan (plan_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
        $wpdb->query( "CREATE TABLE IF NOT EXISTS {$p}lsv07i_tp_ziel (
            id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
            mannschaft_id INT UNSIGNED NOT NULL,
            woche         DATE NOT NULL,
            meter         INT UNSIGNED NOT NULL DEFAULT 0,
            geaendert_von BIGINT UNSIGNED NOT NULL DEFAULT 0,
            geaendert_am  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_mann_woche (mannschaft_id, woche)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci" );
    }

    // ── Hilfen ───────────────────────────────────────────────────────────

    private static function datum( $wert ) {
        $wert = trim( (string) $wert );
        if ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $wert, $t ) ) return null;
        return checkdate( (int) $t[2], (int) $t[3], (int) $t[1] ) ? $wert : null;
    }

    /** Montag der Woche eines Datums. */
    public static function montag( $datum ) {
        $ts = strtotime( $datum . ' 12:00:00' );
        return gmdate( 'Y-m-d', $ts - ( ( (int) gmdate( 'N', $ts ) ) - 1 ) * DAY_IN_SECONDS );
    }

    /** Mannschaft gehört der Person? Sonst Abbruch. */
    private static function mannschaft_pruefen( $mannschaft_id ) {
        if ( ! $mannschaft_id ) wp_send_json_error( [ 'message' => 'Bitte eine Mannschaft wählen.' ] );
        LSV07I_Access::mannschaft_pruefen( $mannschaft_id );
    }

    /** Kurzangaben eines Plans für Kalender und Mannschaftsbuch. */
    private static function plan_kurz( array $r ) {
        return [
            'plan_id'        => (int) $r['plan_id'],
            'titel'          => (string) $r['titel'],
            'umfang_m'       => (int) $r['umfang_m'],
            'ersteller_name' => (string) $r['ersteller_name'],
            'eigen'          => (int) $r['ersteller_id'] === get_current_user_id(),
        ];
    }

    /** Zuordnung eines Tages samt Plan (nicht im Papierkorb). */
    private static function zuordnung_holen( $mannschaft_id, $datum ) {
        global $wpdb;
        $p = $wpdb->prefix;
        return $wpdb->get_row( $wpdb->prepare(
            "SELECT z.plan_id, z.datum, t.titel, t.umfang_m, t.ersteller_name, t.ersteller_id
               FROM {$p}lsv07i_tp_zuordnung z
               JOIN {$p}lsv07i_trainingsplan t ON t.id = z.plan_id AND t.geloescht_am IS NULL
              WHERE z.mannschaft_id = %d AND z.datum = %s", $mannschaft_id, $datum
        ), ARRAY_A ) ?: null;
    }

    /**
     * Liegt dieser Plan (nicht im Papierkorb) auf einem Tag einer
     * Mannschaft, die die Person führt? Dann darf sie ihn sehen — samt
     * PDFs —, auch wenn er nicht freigegeben ist.
     */
    public static function ueber_zuordnung_sichtbar( $plan_id ) {
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $mannschaften = $wpdb->get_col( $wpdb->prepare(
            "SELECT DISTINCT z.mannschaft_id FROM {$p}lsv07i_tp_zuordnung z
               JOIN {$p}lsv07i_trainingsplan t ON t.id = z.plan_id AND t.geloescht_am IS NULL
              WHERE z.plan_id = %d", (int) $plan_id ) );
        foreach ( (array) $mannschaften as $m ) {
            if ( LSV07I_Access::darf_mannschaft( (int) $m ) ) return true;
        }
        return false;
    }

    // ── Endpunkte ────────────────────────────────────────────────────────

    /** Plan auf einen Mannschaftstag legen; plan_id 0 nimmt ihn weg. */
    public static function zuordnen() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        $datum         = self::datum( $_POST['datum'] ?? '' );
        $plan_id       = absint( $_POST['plan_id'] ?? 0 );
        self::mannschaft_pruefen( $mannschaft_id );
        if ( ! $datum ) wp_send_json_error( [ 'message' => 'Bitte ein Datum wählen.' ] );

        if ( ! $plan_id ) {
            $wpdb->delete( $p . 'lsv07i_tp_zuordnung', [ 'mannschaft_id' => $mannschaft_id, 'datum' => $datum ], [ '%d', '%s' ] );
            self::log( 'trainingsplan.zuordnung_weg', $mannschaft_id, $datum, '' );
            wp_send_json_success( [ 'plan' => null ] );
        }

        $plan = LSV07I_Ajax_Trainingsplan::lesbar( $plan_id );
        if ( ! $plan ) wp_send_json_error( [ 'message' => 'Diesen Plan kannst du nicht zuordnen.' ], 403 );
        if ( (int) $plan['ist_vorlage'] ) wp_send_json_error( [ 'message' => 'Eine Vorlage lässt sich nicht zuordnen — erst „Plan daraus erstellen".' ] );

        $wpdb->query( $wpdb->prepare(
            "INSERT INTO {$p}lsv07i_tp_zuordnung ( plan_id, mannschaft_id, datum, angelegt_von, angelegt_am )
             VALUES ( %d, %d, %s, %d, %s )
             ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), angelegt_von = VALUES(angelegt_von), angelegt_am = VALUES(angelegt_am)",
            $plan_id, $mannschaft_id, $datum, get_current_user_id(), current_time( 'mysql' ) ) );
        self::log( 'trainingsplan.zuordnung', $mannschaft_id, $datum, $plan['titel'], $plan_id );
        $z = self::zuordnung_holen( $mannschaft_id, $datum );
        wp_send_json_success( [ 'plan' => $z ? self::plan_kurz( $z ) : null ] );
    }

    /**
     * Der Plan des Tages für das Mannschaftsbuch — ganz, zum Ansehen und
     * fürs Vollbild. Sichtbar für jeden, der die Mannschaft führt, auch
     * wenn der Plan nicht freigegeben ist.
     */
    public static function tag_plan() {
        LSV07I_Access::check( 'mb_read' );
        self::tabellen_sicherstellen();
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        $datum         = self::datum( $_POST['datum'] ?? '' );
        self::mannschaft_pruefen( $mannschaft_id );
        if ( ! $datum ) wp_send_json_error( [ 'message' => 'Bitte ein Datum wählen.' ] );

        $kann_zuordnen = LSV07I_Access::is_intern()
            || ( class_exists( 'LSV07I_Permissions' ) && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_TRAININGSPLAN_READ ) );
        $z = self::zuordnung_holen( $mannschaft_id, $datum );
        if ( ! $z ) wp_send_json_success( [ 'plan' => null, 'kann_zuordnen' => $kann_zuordnen ] );

        $plan  = LSV07I_Ajax_Trainingsplan::plan_roh( (int) $z['plan_id'] );
        if ( ! $plan ) wp_send_json_success( [ 'plan' => null, 'kann_zuordnen' => $kann_zuordnen ] );
        $eigen = LSV07I_Access::is_admin() || (int) $plan['ersteller_id'] === get_current_user_id();
        wp_send_json_success( [
            'plan'          => LSV07I_Ajax_Trainingsplan::plan_daten( $plan, $eigen ),
            'kann_zuordnen' => $kann_zuordnen,
        ] );
    }

    /**
     * Kalender einer Mannschaft für eine Saison: Wochen mit Trainingstagen,
     * gelegten Plänen und Wochenziel. Ohne Saisonverwaltung: vier Wochen
     * zurück bis zwanzig voraus.
     */
    public static function kalender() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;

        // Mannschaften, die die Person führt
        $erlaubt = LSV07I_Access::erlaubte_mannschaften();
        $mannschaften = [];
        foreach ( (array) LSV07I_DB::get_mannschaften() as $g ) {
            if ( $erlaubt !== null && ! in_array( (int) $g['id'], $erlaubt, true ) ) continue;
            $mannschaften[] = [ 'id' => (int) $g['id'], 'name' => $g['name'] ];
        }
        $saisons = [];
        foreach ( ( class_exists( 'LSV07I_Saison' ) ? LSV07I_Saison::all() : [] ) as $s ) {
            $saisons[] = [ 'id' => (int) $s['id'], 'name' => $s['name'], 'start' => $s['start_datum'],
                           'ende' => $s['ende_datum'] ?? '', 'aktiv' => (int) ( $s['aktiv'] ?? 0 ) ];
        }

        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        if ( ! $mannschaft_id ) {
            wp_send_json_success( [ 'mannschaften' => $mannschaften, 'saisons' => $saisons, 'wochen' => [] ] );
        }
        self::mannschaft_pruefen( $mannschaft_id );

        // Zeitraum: gewählte Saison, sonst die aktive, sonst ein Fenster um heute
        $saison_id = absint( $_POST['saison_id'] ?? 0 );
        $saison = null;
        foreach ( $saisons as $s ) {
            if ( ( $saison_id && $s['id'] === $saison_id ) || ( ! $saison_id && $s['aktiv'] ) ) { $saison = $s; break; }
        }
        $heute = current_time( 'Y-m-d' );
        if ( $saison && $saison['start'] ) {
            $von = $saison['start'];
            $bis = $saison['ende'] ?: gmdate( 'Y-m-d', strtotime( $von . ' 12:00:00' ) + 364 * DAY_IN_SECONDS );
        } else {
            $von = gmdate( 'Y-m-d', strtotime( $heute . ' 12:00:00' ) - 28 * DAY_IN_SECONDS );
            $bis = gmdate( 'Y-m-d', strtotime( $heute . ' 12:00:00' ) + 140 * DAY_IN_SECONDS );
        }
        $von_mo = self::montag( $von );
        $grenze = gmdate( 'Y-m-d', strtotime( $von_mo . ' 12:00:00' ) + ( self::MAX_WOCHEN * 7 - 1 ) * DAY_IN_SECONDS );
        if ( $bis > $grenze ) $bis = $grenze;

        // Trainingstage aus den Trainingszeiten (Wochentag 1–7) der Saison
        $wochentage = [];
        $slots = $p . 'lsv07i_training_slots';
        if ( $wpdb->get_var( "SHOW TABLES LIKE '$slots'" ) ) {
            $hat_saison = (bool) $wpdb->get_results( "SHOW COLUMNS FROM $slots LIKE 'saison_id'" );
            if ( $hat_saison && $saison ) {
                $wochentage = $wpdb->get_col( $wpdb->prepare(
                    "SELECT DISTINCT wochentag FROM $slots WHERE mannschaft_id = %d AND ( saison_id = %d OR saison_id = 0 OR saison_id IS NULL )",
                    $mannschaft_id, $saison['id'] ) );
            } else {
                $wochentage = $wpdb->get_col( $wpdb->prepare(
                    "SELECT DISTINCT wochentag FROM $slots WHERE mannschaft_id = %d", $mannschaft_id ) );
            }
        }
        $wochentage = array_values( array_filter( array_map( 'intval', (array) $wochentage ), fn( $w ) => $w >= 1 && $w <= 7 ) );
        sort( $wochentage );

        // Gelegte Pläne und Ziele im Zeitraum
        $zu = [];
        foreach ( (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT z.plan_id, z.datum, t.titel, t.umfang_m, t.ersteller_name, t.ersteller_id
               FROM {$p}lsv07i_tp_zuordnung z
               JOIN {$p}lsv07i_trainingsplan t ON t.id = z.plan_id AND t.geloescht_am IS NULL
              WHERE z.mannschaft_id = %d AND z.datum BETWEEN %s AND %s", $mannschaft_id, $von_mo, $bis
        ), ARRAY_A ) as $r ) {
            $zu[ $r['datum'] ] = self::plan_kurz( $r );
        }
        $ziele = [];
        foreach ( (array) $wpdb->get_results( $wpdb->prepare(
            "SELECT woche, meter FROM {$p}lsv07i_tp_ziel WHERE mannschaft_id = %d AND woche BETWEEN %s AND %s",
            $mannschaft_id, $von_mo, $bis ), ARRAY_A ) as $r ) {
            $ziele[ $r['woche'] ] = (int) $r['meter'];
        }

        // Wochen bauen
        $wochen = []; $summe_ziel = 0; $summe_plan = 0;
        for ( $mo = $von_mo; $mo <= $bis; $mo = gmdate( 'Y-m-d', strtotime( $mo . ' 12:00:00' ) + 7 * DAY_IN_SECONDS ) ) {
            $tage = []; $geplant = 0;
            for ( $d = 0; $d < 7; $d++ ) {
                $datum = gmdate( 'Y-m-d', strtotime( $mo . ' 12:00:00' ) + $d * DAY_IN_SECONDS );
                $training = in_array( $d + 1, $wochentage, true ) && $datum >= $von && $datum <= $bis;
                if ( ! $training && ! isset( $zu[ $datum ] ) ) continue;
                $plan = $zu[ $datum ] ?? null;
                if ( $plan ) $geplant += $plan['umfang_m'];
                $tage[] = [ 'datum' => $datum, 'wochentag' => $d + 1, 'training' => $training, 'plan' => $plan ];
            }
            $ziel = $ziele[ $mo ] ?? 0;
            $summe_ziel += $ziel; $summe_plan += $geplant;
            $wochen[] = [ 'montag' => $mo, 'kw' => (int) gmdate( 'W', strtotime( $mo . ' 12:00:00' ) ),
                          'tage' => $tage, 'geplant' => $geplant, 'ziel' => $ziel ];
        }

        wp_send_json_success( [
            'mannschaften' => $mannschaften,
            'saisons'      => $saisons,
            'saison'       => $saison,
            'von'          => $von, 'bis' => $bis, 'heute' => $heute,
            'wochentage'   => $wochentage,
            'wochen'       => $wochen,
            'summe'        => [ 'ziel' => $summe_ziel, 'geplant' => $summe_plan ],
        ] );
    }

    /**
     * Wochenziel speichern. Mit `bis` gilt dasselbe Ziel für alle Wochen
     * von `woche` bis `bis` (höchstens 60). 0 nimmt das Ziel weg.
     */
    public static function ziel_save() {
        LSV07I_Access::check( 'sw_tp_read' );
        self::tabellen_sicherstellen();
        global $wpdb;
        $p = $wpdb->prefix;
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        self::mannschaft_pruefen( $mannschaft_id );
        $woche = self::datum( $_POST['woche'] ?? '' );
        if ( ! $woche ) wp_send_json_error( [ 'message' => 'Woche fehlt.' ] );
        $woche = self::montag( $woche );
        $roh   = trim( (string) ( $_POST['meter'] ?? '' ) );
        if ( $roh !== '' && ! preg_match( '/^\d{1,6}$/', $roh ) ) wp_send_json_error( [ 'message' => 'Das Ziel bitte als ganze Meter angeben.' ] );
        $meter = (int) $roh;
        if ( $meter > self::MAX_ZIEL ) wp_send_json_error( [ 'message' => 'Mehr als ' . number_format_i18n( self::MAX_ZIEL ) . ' m je Woche sind nicht vorgesehen.' ] );

        $bis = self::datum( $_POST['bis'] ?? '' );
        $bis = $bis ? self::montag( $bis ) : $woche;
        if ( $bis < $woche ) $bis = $woche;
        $n = 0;
        for ( $mo = $woche; $mo <= $bis && $n < self::MAX_WOCHEN; $mo = gmdate( 'Y-m-d', strtotime( $mo . ' 12:00:00' ) + 7 * DAY_IN_SECONDS ) ) {
            if ( $meter > 0 ) {
                $wpdb->query( $wpdb->prepare(
                    "INSERT INTO {$p}lsv07i_tp_ziel ( mannschaft_id, woche, meter, geaendert_von, geaendert_am )
                     VALUES ( %d, %s, %d, %d, %s )
                     ON DUPLICATE KEY UPDATE meter = VALUES(meter), geaendert_von = VALUES(geaendert_von), geaendert_am = VALUES(geaendert_am)",
                    $mannschaft_id, $mo, $meter, get_current_user_id(), current_time( 'mysql' ) ) );
            } else {
                $wpdb->delete( $p . 'lsv07i_tp_ziel', [ 'mannschaft_id' => $mannschaft_id, 'woche' => $mo ], [ '%d', '%s' ] );
            }
            $n++;
        }
        wp_send_json_success( [ 'wochen' => $n, 'meter' => $meter ] );
    }

    private static function log( $aktion, $mannschaft_id, $datum, $titel, $plan_id = 0 ) {
        if ( ! class_exists( 'LSV07I_Log' ) ) return;
        LSV07I_Log::write( $aktion, [
            'bereich' => 'Schwimmen', 'ziel_typ' => 'trainingsplan', 'ziel_id' => (int) $plan_id,
            'ziel_name' => trim( $titel . ' · Mannschaft #' . (int) $mannschaft_id . ' · ' . $datum, ' ·' ),
        ] );
    }
}
