<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class LSV07I_Ajax_Schwimmen {

    public static function init() {
        $actions = [
            'lsv07i_schwimmen_get_data',
            'lsv07i_schwimmen_get_schwimmer',
            'lsv07i_schwimmen_get_schwimmer_alle',
            'lsv07i_schwimmen_get_profil',
            'lsv07i_schwimmen_update_schwimmer',
            'lsv07i_schwimmen_get_trainer',
            'lsv07i_schwimmen_ziele',
            'lsv07i_schwimmen_verschieben',
        ];
        foreach ( $actions as $action ) {
            add_action( 'wp_ajax_' . $action, [ __CLASS__, str_replace( 'lsv07i_schwimmen_', '', $action ) ] );
        }
    }

    public static function get_data() {
        LSV07I_Access::check( 'schwimmen_read' );
        global $wpdb;
        $p          = $wpdb->prefix;
        $trainer_id = LSV07I_Access::get_trainer_id();
        $is_admin   = LSV07I_Access::is_admin();
        $is_sw      = LSV07I_Access::is_schwimmwart();
        // "Alle Mannschaften einsehen" wirkt hier wie Admin/Schwimmwart —
        // aber nur auf die Mannschaftsliste. Die Trainings-Slots bleiben
        // bewusst auf die eigenen Mannschaften beschränkt: über sie läuft die
        // Anwesenheitserfassung, und die ist Bearbeiten, nicht Lesen.
        $sieht_alle = $is_admin || $is_sw || LSV07I_Access::sieht_alle_mannschaften();

        if ( $trainer_id && ! $is_admin && ! $is_sw ) {
            // Eigene Mannschaften des Trainers.
            // $in MUSS vor der Verzweigung stehen: Die Springer-Abfrage weiter
            // unten verwendet es in jedem Fall. Betreut jemand (noch) keine
            // Mannschaft, stand dort eine undefinierte Variable — PHP-Warnung
            // plus ein "NOT IN ()", das MySQL als Syntaxfehler zurückweist.
            // Wird die Warnung ausgegeben, steht sie vor der JSON-Antwort; die
            // Oberfläche konnte sie nicht mehr lesen und blieb auf
            // "Wird geladen…" stehen. Die 0 trifft keine Mannschaft und
            // lässt damit alle als "fremd" gelten — genau richtig hier.
            $mannschaft_ids = LSV07I_DB::get_trainer_mannschaften( $trainer_id );
            $in = empty( $mannschaft_ids )
                ? '0'
                : implode( ',', array_map( 'absint', $mannschaft_ids ) );
            if ( empty( $mannschaft_ids ) ) {
                $mannschaften = [];
                $slots        = [];
            } else {
                $mannschaften = $wpdb->get_results(
                    "SELECT * FROM {$p}lsv07_gruppen WHERE id IN ($in) ORDER BY sort_order ASC",
                    ARRAY_A
                );
                // Slots: eigene Mannschaften
                $slots = $wpdb->get_results(
                    "SELECT s.*, g.name AS mannschaft_name
                       FROM {$p}lsv07i_training_slots s
                  LEFT JOIN {$p}lsv07_gruppen g ON g.id = s.mannschaft_id
                      WHERE s.mannschaft_id IN ($in)
                   ORDER BY s.wochentag ASC, s.zeit_von ASC",
                    ARRAY_A
                );
            }

            // Zusätzlich: Slots wo der Trainer gerade als Springer eingetragen ist
            // (nur zukünftige / heutige Trainings)
            $springer_slots = $wpdb->get_results( $wpdb->prepare(
                "SELECT DISTINCT s.*, g.name AS mannschaft_name, 1 AS ist_springer_slot
                   FROM {$p}lsv07i_training_slots s
              LEFT JOIN {$p}lsv07_gruppen g ON g.id = s.mannschaft_id
                   JOIN {$p}lsv07i_springer sp ON sp.slot_id = s.id
                        AND sp.trainer_id = %d AND sp.training_datum >= CURDATE() - INTERVAL 1 DAY
                  WHERE s.mannschaft_id NOT IN ($in)
               ORDER BY s.wochentag ASC, s.zeit_von ASC",
                $trainer_id
            ), ARRAY_A );

            // Springer-Slots zusammenführen. (array) sichert gegen eine
            // fehlgeschlagene Abfrage ab — die liefert null, und ein foreach
            // darüber wäre wieder eine Warnung vor der JSON-Antwort.
            $slot_ids_seen = array_column( (array) $slots, 'id' );
            foreach ( (array) $springer_slots as $ss ) {
                if ( ! in_array( $ss['id'], $slot_ids_seen, false ) ) {
                    $ss['ist_springer_slot'] = true;
                    $slots[] = $ss;
                }
            }
        } elseif ( $is_admin || $is_sw ) {
            $mannschaften = LSV07I_DB::get_mannschaften();
            $slots        = LSV07I_DB::get_slots();
        } else {
            /* Ohne Trainerprofil und ohne Verwaltungsrolle: nichts. Vorher
               bekam hier jedes Konto mit irgendeinem Schwimm-Recht alle
               Mannschaften und alle Trainingszeiten des Vereins. Wer alle
               Mannschaften sehen darf, bekommt die Liste gleich darunter. */
            $mannschaften = [];
            $slots        = [];
        }

        // Wer alle Mannschaften einsehen darf, bekommt die vollständige Liste —
        // auch als Trainer mit eigenen Mannschaften.
        if ( $sieht_alle ) {
            $mannschaften = LSV07I_DB::get_mannschaften();
        }

        wp_send_json_success( [
            'mannschaften' => $mannschaften,
            'slots'        => $slots,
            // Sagt der Oberfläche, dass hier fremde Mannschaften dabei sind
            // und nichts davon bearbeitet werden kann.
            'alle_mannschaften' => (bool) $sieht_alle,
        ] );
    }

    public static function get_schwimmer() {
        LSV07I_Access::check( 'schwimmen_read' );
        $mannschaft_id = absint( $_POST['mannschaft_id'] ?? 0 );
        /* Nur Mannschaften, für die die Person zuständig ist. 0 heisst „alle
           Schwimmer des Vereins" und ist deshalb nur erlaubt, wer ohnehin
           alle sieht. Vorher genügte irgendein Schwimm-Recht. */
        if ( ! LSV07I_Access::darf_mannschaft( $mannschaft_id, true )
          && ! ( $mannschaft_id === 0 && LSV07I_Access::erlaubte_mannschaften( true ) === null ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ], 403 );
        }
        wp_send_json_success( LSV07I_DB::get_schwimmer( $mannschaft_id ) );
    }

    /**
     * Die Schwimmer MEHRERER Mannschaften in EINER Anfrage.
     *
     * Die Mannschaftsübersicht holte bisher je Mannschaft einzeln nach. Bei
     * ein, zwei eigenen Mannschaften fiel das nicht auf — wer alle
     * Mannschaften sieht, löst damit aber ein Dutzend gleichzeitiger
     * Anfragen aus, von denen auf kleinen Servern einzelne hängenbleiben:
     * dann laden eben „nicht alle Mannschaften". Eine Anfrage kann das nicht
     * passieren.
     *
     * Antwort: { "<mannschaft_id>": [ schwimmer, … ], … }
     */
    public static function get_schwimmer_alle() {
        LSV07I_Access::check( 'schwimmen_read' );

        $ids = array_values( array_unique( array_filter(
            array_map( 'absint', (array) ( $_POST['mannschaft_ids'] ?? [] ) )
        ) ) );
        // Nur die Mannschaften, für die die Person zuständig ist.
        $erlaubt = LSV07I_Access::erlaubte_mannschaften( true );
        if ( $erlaubt !== null ) $ids = array_values( array_intersect( $ids, $erlaubt ) );
        if ( empty( $ids ) ) wp_send_json_success( new stdClass() );
        if ( count( $ids ) > 200 ) $ids = array_slice( $ids, 0, 200 );

        $out = [];
        foreach ( $ids as $id ) $out[ (string) $id ] = [];

        // get_schwimmer(0) liefert alle aktiven Schwimmer inklusive ihrer
        // Gruppen-IDs (Mannschaft + zusätzliche Gruppen) — die Zuordnung
        // steht damit schon fest und braucht keine weitere Abfrage.
        foreach ( (array) LSV07I_DB::get_schwimmer( 0 ) as $s ) {
            $gids = ! empty( $s['alle_gruppen_ids'] ) ? $s['alle_gruppen_ids'] : [];
            if ( empty( $gids ) && ! empty( $s['team_id'] ) ) $gids = [ (int) $s['team_id'] ];
            foreach ( $gids as $g ) {
                $k = (string) (int) $g;
                if ( isset( $out[ $k ] ) ) $out[ $k ][] = $s;
            }
        }

        wp_send_json_success( $out );
    }

    /**
     * Vollständiges Schwimmer-Profil: Stammdaten + Anwesenheit + Bestzeiten
     */
    public static function get_profil() {
        LSV07I_Access::check( 'schwimmen_read' );
        global $wpdb;
        $p          = $wpdb->prefix;
        $swimmer_id = absint( $_POST['swimmer_id'] ?? 0 );
        if ( ! $swimmer_id ) wp_send_json_error( [ 'message' => 'Fehlende ID.' ] );
        /* Nur Schwimmer der eigenen Mannschaften. Dieselbe Antwort für „gibt
           es nicht" und „nicht Ihrer": Sonst verriete die Meldung, welche
           Kennungen vergeben sind. */
        if ( ! LSV07I_Access::darf_schwimmer( $swimmer_id, true ) ) {
            wp_send_json_error( [ 'message' => 'Schwimmer nicht gefunden.' ] );
        }

        // ── Stammdaten ──────────────────────────────────────────────────────
        $swimmer = $wpdb->get_row( $wpdb->prepare(
            "SELECT s.*, g.name AS mannschaft_name
               FROM {$p}mv_swimmers s
          LEFT JOIN {$p}lsv07_gruppen g ON g.id = s.team_id
              WHERE s.id = %d LIMIT 1",
            $swimmer_id
        ), ARRAY_A );

        if ( ! $swimmer ) wp_send_json_error( [ 'message' => 'Schwimmer nicht gefunden.' ] );

        $swimmer['attest_status'] = LSV07I_DB::attest_status( $swimmer['attest_expires'] );
        $swimmer['kontakte'] = $wpdb->get_results( $wpdb->prepare(
            "SELECT * FROM {$p}lsv07i_kontakte WHERE swimmer_id = %d ORDER BY sort_order ASC",
            $swimmer_id
        ), ARRAY_A );

        /* ── Anwesenheitsstatistik ───────────────────────────────────────
         * Grundlage sind die EINTRÄGE dieses Schwimmers, nicht die Sessions
         * seiner aktuellen Mannschaft.
         *
         * Vorher war der Nenner „alle Trainings der Mannschaft, in der er
         * heute steht" — über sämtliche Saisons hinweg. Wer die Mannschaft
         * gewechselt hatte, bekam die Trainings der neuen Mannschaft aus der
         * Zeit davor angerechnet und verlor seine alten; wer in zwei
         * Mannschaften mitschwimmt, sammelte Einträge, die im Nenner fehlten
         * — daraus wurden Quoten über 100 %.
         *
         * Die eigenen Einträge lösen das: Sie sagen genau, für welche
         * Trainings dieser Schwimmer erfasst wurde — mannschafts- und
         * saisonübergreifend richtig. Der Zeitraum ist die laufende Saison,
         * damit ein Saisonwechsel die Zählung neu beginnt.
         */
        $saison_start = '';
        if ( class_exists( 'LSV07I_Saison' ) ) {
            $aktiv = LSV07I_Saison::active();
            if ( $aktiv && ! empty( $aktiv['start_datum'] ) ) $saison_start = $aktiv['start_datum'];
        }
        $where_saison = $saison_start
            ? $wpdb->prepare( 'AND a.training_datum >= %s', $saison_start )
            : '';

        $anw_stats = $wpdb->get_results( $wpdb->prepare(
            "SELECT e.status, COUNT(*) AS anzahl
               FROM {$p}lsv07i_anwesenheit_eintraege e
               JOIN {$p}lsv07i_anwesenheit a ON a.id = e.anwesenheit_id
              WHERE e.teilnehmer_id = %d AND e.teilnehmer_typ = 'schwimmer'
                AND a.ausgefallen = 0 AND " . LSV07I_Trainingszeit::sql_zaehlt( 'a' ) . " $where_saison
           GROUP BY e.status",
            $swimmer_id
        ), ARRAY_A );

        $anwesend = 0; $abwesend = 0; $entschuldigt = 0;
        foreach ( $anw_stats as $row ) {
            if ( $row['status'] === 'anwesend' )     $anwesend     = (int) $row['anzahl'];
            if ( $row['status'] === 'abwesend' )     $abwesend     = (int) $row['anzahl'];
            if ( $row['status'] === 'entschuldigt' ) $entschuldigt = (int) $row['anzahl'];
        }
        // Nenner: die erfassten Trainings dieses Schwimmers. Kann den Zähler
        // nie unterschreiten — die Quote bleibt damit zwangsläufig ≤ 100 %.
        $sessions_mann = $anwesend + $abwesend + $entschuldigt;

        // Letzte Trainings: ebenfalls die Termine, für die er erfasst wurde.
        // Über den LEFT JOIN auf die Mannschaft kamen vorher auch Trainings
        // seiner heutigen Mannschaft ohne jeden Eintrag herein — die standen
        // dann ohne Status da und sahen aus wie Fehler.
        $letzte_trainings = $wpdb->get_results( $wpdb->prepare(
            "SELECT a.training_datum, a.ausgefallen, e.status,
                    g.name AS mannschaft_name
               FROM {$p}lsv07i_anwesenheit_eintraege e
               JOIN {$p}lsv07i_anwesenheit a ON a.id = e.anwesenheit_id
          LEFT JOIN {$p}lsv07_gruppen g ON g.id = a.mannschaft_id
              WHERE e.teilnehmer_id = %d AND e.teilnehmer_typ = 'schwimmer'
                AND a.training_datum <= CURDATE() $where_saison
           ORDER BY a.training_datum DESC, a.id DESC LIMIT 8",
            $swimmer_id
        ), ARRAY_A );

        // ── Bestzeiten ───────────────────────────────────────────────────────
        // Bestzeiten: primär über swimmer_id, mit Fallback über den Namen.
        // Der Fallback fängt Altdaten ab, bei denen die swimmer_id nicht
        // (mehr) mit der mv_swimmers-ID übereinstimmt, der Name aber passt.
        $fn = trim( (string) $swimmer['first_name'] );
        $ln = trim( (string) $swimmer['last_name'] );
        if ( $fn !== '' && $ln !== '' ) {
            $bestzeiten = $wpdb->get_results( $wpdb->prepare(
                "SELECT strecke, zeit_raw, zeit_sek, datum, importiert_am
                   FROM {$p}lsv07i_bestzeiten
                  WHERE swimmer_id = %d
                     OR swimmer_name = %s
                     OR swimmer_name = %s
               ORDER BY strecke ASC, zeit_sek ASC",
                $swimmer_id, $ln . ', ' . $fn, $fn . ' ' . $ln
            ), ARRAY_A );
        } else {
            $bestzeiten = $wpdb->get_results( $wpdb->prepare(
                "SELECT strecke, zeit_raw, zeit_sek, datum, importiert_am
                   FROM {$p}lsv07i_bestzeiten
                  WHERE swimmer_id = %d
               ORDER BY strecke ASC, zeit_sek ASC",
                $swimmer_id
            ), ARRAY_A );
        }

        // Doppelte Strecken entfernen (falls id- und name-Match überlappen):
        // pro Strecke nur den ersten (besten) Eintrag behalten.
        $seen = [];
        $bestzeiten = array_values( array_filter( $bestzeiten, function( $b ) use ( &$seen ) {
            if ( isset( $seen[ $b['strecke'] ] ) ) return false;
            $seen[ $b['strecke'] ] = true;
            return true;
        } ) );

        // Der Bearbeiten-Knopf im Profil erscheint nur, wenn das Speichern
        // danach auch wirklich durchgeht — sonst verspricht er etwas, das
        // hinterher abgelehnt wird (etwa bei einer fremden Mannschaft oder
        // mit reinem Leserecht auf alle Mannschaften).
        list( $darf_bearbeiten ) = self::darf_schwimmer_bearbeiten( $swimmer_id, $swimmer );

        wp_send_json_success( [
            'swimmer'         => $swimmer,
            'kann_bearbeiten' => (bool) $darf_bearbeiten,
            'anwesenheit'     => [
                'sessions_mann' => $sessions_mann,
                'anwesend'      => $anwesend,
                'abwesend'      => $abwesend,
                'entschuldigt'  => $entschuldigt,
                'letzte'        => $letzte_trainings,
            ],
            'bestzeiten'      => $bestzeiten,
        ] );
    }

    /**
     * Trainer (seiner eigenen Mannschaft) darf Schwimmer-Daten ändern:
     * Attest, DSV-ID, Notizen, Kontaktpersonen, Datenschutz.
     * Admin/Schwimmwart dürfen auch ohne Mannschafts-Check ändern.
     */
    /**
     * Darf der aktuelle Nutzer die Daten DIESES Schwimmers ändern?
     *
     * Admin und Schwimmwart dürfen alles, ein Trainer nur Schwimmer seiner
     * eigenen Mannschaften. Bewusst eine gemeinsame Stelle für die Prüfung
     * beim Speichern UND für den Bearbeiten-Knopf im Profil: sonst laufen
     * beide auseinander und der Knopf verspricht etwas, das das Speichern
     * dann ablehnt. Ein reines Leserecht auf alle Mannschaften führt hier
     * ausdrücklich zu false.
     *
     * @return array [ bool $darf, string $grund ]
     */
    private static function darf_schwimmer_bearbeiten( $swimmer_id, $swimmer = null ) {
        global $wpdb;
        $p = $wpdb->prefix;

        $user = wp_get_current_user();
        /* Über die zentralen Prüfungen, nicht über die WP-Rolle: Die kennt
           weder die Kontosperre noch die Rechteverwaltung. */
        if ( LSV07I_Access::is_admin() || LSV07I_Access::is_schwimmwart() ) return [ true, '' ];
        if ( ! LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_SCHWIMMER_UPDATE ) ) {
            return [ false, 'Für das Bearbeiten von Schwimmern fehlt das Recht.' ];
        }

        $trainer_id = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$p}lsv07i_trainer WHERE wp_user_id = %d AND aktiv = 1
              ORDER BY id ASC LIMIT 1",
            $user->ID
        ) );
        if ( ! $trainer_id ) return [ false, 'Kein Trainer-Profil.' ];

        if ( $swimmer === null ) {
            $swimmer = $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$p}mv_swimmers WHERE id = %d AND active = 1 LIMIT 1", $swimmer_id
            ), ARRAY_A );
        }
        if ( ! $swimmer ) return [ false, 'Schwimmer nicht gefunden.' ];

        // Mannschaften des Trainers
        $tm_ids = $wpdb->get_col( $wpdb->prepare(
            "SELECT mannschaft_id FROM {$p}lsv07i_trainer_mannschaft WHERE trainer_id = %d",
            $trainer_id
        ) );
        // Mannschaften des Schwimmers (M:N + team_id)
        $sw_ids = $wpdb->get_col( $wpdb->prepare(
            "SELECT gruppe_id FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id = %d", (int) $swimmer['id']
        ) );
        if ( $swimmer['team_id'] ) $sw_ids[] = (int) $swimmer['team_id'];

        $overlap = array_intersect( array_map( 'intval', $tm_ids ), array_map( 'intval', $sw_ids ) );
        if ( empty( $overlap ) ) return [ false, 'Du bist nicht Trainer dieser Mannschaft.' ];
        return [ true, '' ];
    }

    public static function update_schwimmer() {
        LSV07I_Access::check( 'intern' );
        global $wpdb;
        $p  = $wpdb->prefix;
        $id = absint( $_POST['id'] ?? 0 );
        if ( ! $id ) wp_send_json_error( [ 'message' => 'Keine Schwimmer-ID.' ] );

        $swimmer = $wpdb->get_row( $wpdb->prepare(
            "SELECT * FROM {$p}mv_swimmers WHERE id = %d AND active = 1 LIMIT 1", $id
        ), ARRAY_A );
        if ( ! $swimmer ) wp_send_json_error( [ 'message' => 'Schwimmer nicht gefunden.' ] );

        list( $darf, $grund ) = self::darf_schwimmer_bearbeiten( $id, $swimmer );
        if ( ! $darf ) wp_send_json_error( [ 'message' => $grund ] );

        // Erlaubte Felder aktualisieren (keine Namen/Geburt/Mannschaft)
        $attest      = sanitize_text_field( $_POST['attest_expires'] ?? '' );
        $dsv_id      = sanitize_text_field( $_POST['dsv_id']         ?? '' );
        $datenschutz = absint( $_POST['datenschutz'] ?? 0 );
        $notes       = sanitize_textarea_field( $_POST['notes']      ?? '' );

        $wpdb->update( $p . 'mv_swimmers', [
            'attest_expires' => $attest ?: null,
            'dsv_id'         => $dsv_id,
            'datenschutz'    => $datenschutz,
            'notes'          => $notes,
        ], [ 'id' => $id ], [ '%s', '%s', '%d', '%s' ], [ '%d' ] );

        // Kontaktpersonen (optional)
        if ( isset( $_POST['kontakte_json'] ) ) {
            $kontakte = json_decode( stripslashes( $_POST['kontakte_json'] ), true );
            if ( is_array( $kontakte ) ) {
                LSV07I_DB::save_kontakte( $id, $kontakte );
            }
        }

        wp_send_json_success( [ 'message' => 'Schwimmerdaten gespeichert.' ] );
    }

    /**
     * Die Mannschaften, in die versetzt werden darf — ALLE.
     *
     * Das ist der Kern der Änderung: Versetzen soll auch in eine
     * Mannschaft gehen, die man selbst nicht betreut. Wer nur seine
     * eigenen zur Auswahl hat, muss für jede Umgruppierung jemanden
     * fragen, der mehr Rechte hat — und bis dahin steht der Sportler in
     * der falschen Mannschaft.
     *
     * Herausgegeben wird nur, was die Auswahl braucht: Nummer und Name
     * der Mannschaft. Keine Sportler, keine Trainer, keine Zahlen. Und
     * nur an jemanden, der auch versetzen darf — die Prüfung ist
     * dieselbe wie beim Versetzen selbst, sonst wäre dieser Endpunkt
     * ein Weg, die Vereinsstruktur ohne Recht auszulesen.
     */
    public static function ziele() {
        LSV07I_Access::check( 'intern' );
        $sid = absint( $_POST['swimmer_id'] ?? 0 );
        if ( ! $sid ) wp_send_json_error( [ 'message' => 'Keine Schwimmer-ID.' ] );

        list( $darf, $grund ) = self::darf_schwimmer_bearbeiten( $sid );
        if ( ! $darf ) wp_send_json_error( [ 'message' => $grund ], 403 );

        global $wpdb;
        $p = $wpdb->prefix;
        $mannschaften = $wpdb->get_results(
            "SELECT id, name FROM {$p}lsv07_gruppen ORDER BY name ASC", ARRAY_A
        );
        $aktuell = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT team_id FROM {$p}mv_swimmers WHERE id = %d", $sid
        ) );
        wp_send_json_success( [
            'mannschaften' => $mannschaften,
            /* Damit die Auswahl sagen kann, wo der Sportler JETZT steht —
               sonst versetzt man ihn versehentlich dorthin zurück. */
            'aktuell'      => $aktuell,
        ] );
    }

    /**
     * Einen Sportler in eine andere Mannschaft versetzen.
     *
     * Zwei verschiedene Fragen, zwei verschiedene Antworten:
     *
     * • Woher? Aus einer Mannschaft, die man betreut (oder als
     *   Administration/Schwimmwart ohnehin verwalten darf). Das ist
     *   dieselbe Prüfung wie beim Ändern der Daten des Sportlers —
     *   wer seine Daten ändern darf, darf ihn auch versetzen.
     *
     * • Wohin? In jede Mannschaft des Vereins. Ein Trainer muss die
     *   Zielmannschaft NICHT betreuen.
     *
     * Was der Sportler danach ist, ist nicht mehr Sache dessen, der ihn
     * versetzt hat: Wer die Zielmannschaft nicht betreut, sieht ihn
     * danach nicht mehr. Darum steht das auch in der Oberfläche, bevor
     * man es tut — und darum wird es protokolliert: Ein Versetzen
     * ändert, wer die Daten dieser Person sehen darf.
     */
    public static function verschieben() {
        LSV07I_Access::check( 'intern' );
        $sid  = absint( $_POST['swimmer_id'] ?? 0 );
        $ziel = absint( $_POST['ziel_mannschaft_id'] ?? 0 );
        if ( ! $sid || ! $ziel ) wp_send_json_error( [ 'message' => 'Fehlende Angaben.' ] );

        list( $darf, $grund ) = self::darf_schwimmer_bearbeiten( $sid );
        if ( ! $darf ) wp_send_json_error( [ 'message' => $grund ], 403 );

        global $wpdb;
        $p = $wpdb->prefix;
        $vorher = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT team_id FROM {$p}mv_swimmers WHERE id = %d", $sid
        ) );

        list( $ok, $meldung, $sportler ) = LSV07I_DB::schwimmer_verschieben( $sid, $ziel );
        if ( ! $ok ) wp_send_json_error( [ 'message' => $meldung ] );

        $namen = $wpdb->get_results( $wpdb->prepare(
            "SELECT id, name FROM {$p}lsv07_gruppen WHERE id IN (%d, %d)", $vorher, $ziel
        ), ARRAY_A );
        $nach_id = [];
        foreach ( $namen as $m ) $nach_id[ (int) $m['id'] ] = $m['name'];

        LSV07I_Log::write( 'schwimmer.verschieben', [
            'bereich'   => 'Schwimmen',
            'ziel_typ'  => 'schwimmer',
            'ziel_id'   => $sid,
            'ziel_name' => trim( $sportler['first_name'] . ' ' . $sportler['last_name'] ),
            'details'   => 'von ' . ( $nach_id[ $vorher ] ?? ( '#' . $vorher ) )
                         . ' nach ' . ( $nach_id[ $ziel ] ?? ( '#' . $ziel ) ),
        ] );

        wp_send_json_success( [
            'ziel_name' => $nach_id[ $ziel ] ?? '',
            /* Sagt der Oberfläche, ob der Sportler für dieses Konto noch
               zu sehen ist. Sonst müsste sie es raten — und ein Profil
               stehen lassen, das es für dieses Konto nicht mehr gibt. */
            'noch_sichtbar' => (bool) self::darf_schwimmer_bearbeiten( $sid )[0],
        ] );
    }

    /**
     * Trainer-Übersicht für ALLE mit Schwimmen-Zugang (nur 'intern' nötig,
     * keine Admin-/Schwimmwart-Rechte). Liefert bewusst nur die für die
     * Übersicht benötigten, unkritischen Felder – keine sensiblen Daten.
     */
    public static function get_trainer() {
        // Enthält Kontaktdaten aller Trainer: nur Admin oder wer das
        // eigens dafür vergebene Leserecht hat.
        LSV07I_Access::check( 'sw_trainer_read' );
        $trainer = LSV07I_DB::get_all_trainer();
        $slim = array_map( function( $t ) {
            return [
                'id'            => $t['id'],
                'name'          => $t['name'] ?? '',
                'display_name'  => $t['display_name'] ?? ( $t['name'] ?? '' ),
                'telefon'       => $t['telefon'] ?? '',
                'email'         => $t['email'] ?? '',
                'email_privat'  => $t['email_privat'] ?? '',
                'mannschaft_ids'=> $t['mannschaft_ids'] ?? '',
            ];
        }, $trainer );
        wp_send_json_success( [
            'trainer'      => $slim,
            'mannschaften' => LSV07I_DB::get_mannschaften(),
        ] );
    }
}
