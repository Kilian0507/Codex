<?php
if ( ! defined( 'ABSPATH' ) ) exit;

class LSV07I_Access {

    private static function is_blocked() {
        return LSV07I_Permissions::gesperrt( get_current_user_id() );
    }

    // ══ ZUSTÄNDIGKEIT ══════════════════════════════════════════════════
    /*  Die EINE Antwort auf „welche Mannschaften/Gruppen darf diese Person
        sehen?". Das Tor check() prüft nur die Rolle; welche DATENSÄTZE
        jemand sieht, entscheidet diese Stelle. Vorher stand die Regel in
        vier Kopien (Meldung, Mannschaftsbuch, Attestverwaltung, Reflexion)
        — und rund zwanzig Endpunkte fragten gar nicht, darunter die
        Schwimmerlisten mit Geburtsdaten und Elternkontakten aller Kinder.

        Rückgabe: null = alle, sonst eine Liste von IDs (leer = keine).

        $reiter_mannschaften: Das Recht „alle Mannschaften sehen" gilt nur
        für den Reiter „Mannschaften" (siehe tab_scoped_rights). Nur dessen
        Endpunkte geben true mit; Atteste, Anwesenheit usw. nie. */
    public static function erlaubte_mannschaften( $reiter_mannschaften = false ) {
        if ( self::is_blocked() ) return [];
        if ( self::raw_is_admin() || self::is_schwimmwart() ) return null;
        if ( $reiter_mannschaften
          && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ_ALL ) ) return null;
        $tid = (int) self::get_trainer_id();
        if ( ! $tid ) return [];
        $ids = LSV07I_DB::get_trainer_mannschaften( $tid );
        return array_values( array_unique( array_filter( array_map( 'intval', (array) $ids ), fn( $i ) => $i > 0 ) ) );
    }

    /** Darf die Person diese Mannschaft sehen? 0 = „alle Mannschaften". */
    public static function darf_mannschaft( $mannschaft_id, $reiter_mannschaften = false ) {
        $erlaubt = self::erlaubte_mannschaften( $reiter_mannschaften );
        if ( $erlaubt === null ) return true;
        $mannschaft_id = (int) $mannschaft_id;
        return $mannschaft_id > 0 && in_array( $mannschaft_id, $erlaubt, true );
    }

    /** Bricht mit 403 ab, wenn die Mannschaft nicht zur Person gehört. */
    public static function mannschaft_pruefen( $mannschaft_id ) {
        if ( ! self::darf_mannschaft( $mannschaft_id ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Mannschaft fehlt die Berechtigung.' ], 403 );
        }
    }

    /** Darf die Person diesen Schwimmer sehen? Maßgeblich ist seine Mannschaft. */
    public static function darf_schwimmer( $schwimmer_id, $reiter_mannschaften = false ) {
        $erlaubt = self::erlaubte_mannschaften( $reiter_mannschaften );
        if ( $erlaubt === null ) return true;
        if ( ! $erlaubt ) return false;
        global $wpdb;
        $p = $wpdb->prefix;
        // Stammmannschaft ODER zusätzliche Gruppe — wie die Schwimmerlisten.
        $teams = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare(
            "SELECT team_id FROM {$p}mv_swimmers WHERE id = %d
             UNION SELECT gruppe_id FROM {$p}lsv07i_swimmer_gruppen WHERE swimmer_id = %d",
            (int) $schwimmer_id, (int) $schwimmer_id ) ) );
        return (bool) array_intersect( array_filter( $teams ), $erlaubt );
    }

    /**
     * Darf die Person diesen Trainingstermin sehen oder erfassen?
     * Trainer der Mannschaft — ODER als Springer für genau diesen Termin
     * eingetragen. Ein Springer betreut eine fremde Mannschaft, aber nur
     * an diesem einen Tag.
     */
    public static function darf_termin( $mannschaft_id, $slot_id, $datum ) {
        if ( self::darf_mannschaft( $mannschaft_id ) ) return true;
        $tid = (int) self::get_trainer_id();
        if ( ! $tid || ! $slot_id || ! $datum ) return false;
        global $wpdb;
        return (bool) $wpdb->get_var( $wpdb->prepare(
            "SELECT 1 FROM {$wpdb->prefix}lsv07i_springer
              WHERE slot_id = %d AND training_datum = %s AND trainer_id = %d LIMIT 1",
            (int) $slot_id, (string) $datum, $tid ) );
    }

    /**
     * Gruppen in Triathlon bzw. Fitness, die die Person sehen darf.
     * null = alle (Administration, Wart der Sparte), sonst die Gruppen, die
     * sie als Trainer betreut.
     */
    public static function erlaubte_gruppen( $sparte ) {
        if ( self::is_blocked() ) return [];
        if ( self::raw_is_admin() ) return null;
        if ( $sparte === 'tri' ) {
            if ( self::is_triathlonwart() ) return null;
            $tid = (int) self::get_tri_trainer_id(); $tabelle = 'lsv07i_tri_trainer_gruppe';
        } elseif ( $sparte === 'fit' ) {
            if ( self::is_fitnesswart() ) return null;
            $tid = (int) self::get_fit_trainer_id(); $tabelle = 'lsv07i_fit_trainer_gruppe';
        } else {
            return [];
        }
        if ( ! $tid ) return [];
        global $wpdb;
        $ids = $wpdb->get_col( $wpdb->prepare(
            "SELECT gruppe_id FROM {$wpdb->prefix}{$tabelle} WHERE trainer_id = %d", $tid ) );
        return array_values( array_unique( array_filter( array_map( 'intval', (array) $ids ), fn( $i ) => $i > 0 ) ) );
    }

    public static function darf_gruppe( $sparte, $gruppe_id ) {
        $erlaubt = self::erlaubte_gruppen( $sparte );
        if ( $erlaubt === null ) return true;
        $gruppe_id = (int) $gruppe_id;
        return $gruppe_id > 0 && in_array( $gruppe_id, $erlaubt, true );
    }

    public static function gruppe_pruefen( $sparte, $gruppe_id ) {
        if ( ! self::darf_gruppe( $sparte, $gruppe_id ) ) {
            wp_send_json_error( [ 'message' => 'Für diese Gruppe fehlt die Berechtigung.' ], 403 );
        }
    }

    /**
     * SQL-Bedingung „Spalte liegt in den erlaubten IDs" — fertig zum
     * Anhängen mit AND. null (alle) ergibt „1=1", eine leere Liste „1=0"
     * (nicht „IN ()", das wäre ein SQL-Fehler und fiele womöglich offen aus).
     */
    public static function sql_in( $spalte, $erlaubt ) {
        if ( $erlaubt === null ) return '1=1';
        $ids = array_values( array_filter( array_map( 'intval', (array) $erlaubt ), fn( $i ) => $i > 0 ) );
        if ( ! $ids ) return '1=0';
        return $spalte . ' IN (' . implode( ',', $ids ) . ')';
    }

    private static function user_roles() {
        if ( ! is_user_logged_in() ) return [];
        return (array) wp_get_current_user()->roles;
    }

    private static function raw_is_admin() {
        if ( self::is_blocked() ) return false;
        return in_array( 'administrator', self::user_roles(), true );
    }

    // ── Schwimmen ────────────────────────────────────────────────────────────
    // Achtung: ab Version 7.22 basieren ALLE is_*-Methoden ausschließlich auf dem
    // granularen Rechtesystem (lsv07i_user_rechte). WP-Administratoren haben
    // weiterhin Vollzugriff als Sicherheitsventil. Die alten WP-Rollen sind nur
    // noch für die einmalige Migration relevant — danach folgen Berechtigungen
    // den expliziten Rechten in der DB.

    public static function is_admin() {
        if ( ! self::raw_is_admin() ) return false;
        // WP-Admin = Vollzugriff. Kein zusätzlicher Permission-Check.
        return true;
    }

    public static function is_admin_raw() {
        return self::raw_is_admin();
    }

    public static function is_schwimmwart() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        // Schwimmwart = wer Mannschaften anlegen darf (klassische Schwimmwart-Aufgabe)
        return LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_CREATE );
    }

    public static function is_finanzwart() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        // Finanzwart = wer auf die Wart-Sicht der Abrechnungen zugreifen darf
        return LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_WART_READ );
    }

    public static function is_intern() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        // Intern = irgendein Schwimmen-Recht
        return LSV07I_Permissions::has_any_in_bereich( get_current_user_id(), 'schwimmen.' );
    }

    public static function is_trainer() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        // is_trainer ist DATEN-basiert (eigentlicher Trainer-Datensatz), nicht
        // permission-basiert. Bleibt wie gehabt — wer im Trainer-Datensatz steht,
        // ist Trainer.
        $t = LSV07I_DB::get_trainer_by_user( get_current_user_id() );
        return ! empty( $t );
    }

    public static function get_trainer_id() {
        $t = LSV07I_DB::get_trainer_by_user( get_current_user_id() );
        if ( $t ) return (int) $t['id'];
        return 0;
    }

    // Triathlon-Trainer-ID des aktuellen Nutzers (aus lsv07i_tri_trainer)
    public static function get_tri_trainer_id() {
        global $wpdb;
        $uid = get_current_user_id();
        if ( ! $uid ) return 0;
        $id = $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$wpdb->prefix}lsv07i_tri_trainer WHERE wp_user_id = %d AND aktiv = 1 LIMIT 1",
            $uid
        ) );
        return $id ? (int) $id : 0;
    }

    // ── Triathlon ────────────────────────────────────────────────────────────
    public static function is_triathlonwart() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        return LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_GRUPPE_CREATE );
    }

    public static function is_tri_intern() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        return LSV07I_Permissions::has_any_in_bereich( get_current_user_id(), 'triathlon.' );
    }

    // ── Fitness ──────────────────────────────────────────────────────────────
    public static function is_fitnesswart() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        return LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_GRUPPE_CREATE );
    }

    public static function is_fit_intern() {
        if ( self::is_blocked() ) return false;
        if ( self::raw_is_admin() ) return true;
        return LSV07I_Permissions::has_any_in_bereich( get_current_user_id(), 'fitness.' );
    }

    /**
     * Fitness-Trainer-ID (analog zu get_trainer_id und get_tri_trainer_id).
     */
    public static function get_fit_trainer_id() {
        global $wpdb;
        $uid = get_current_user_id();
        if ( ! $uid ) return 0;
        $id = $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$wpdb->prefix}lsv07i_fit_trainer WHERE wp_user_id = %d AND aktiv = 1 LIMIT 1",
            $uid
        ) );
        return $id ? (int) $id : 0;
    }

    // ── Allgemein ────────────────────────────────────────────────────────────
    public static function has_any_access() {
        if ( self::is_blocked() ) return false;
        if ( self::is_intern()
            || self::is_trainer()
            || self::is_schwimmwart()
            || self::is_finanzwart()
            || self::is_tri_intern()
            || self::is_triathlonwart()
            || self::is_fit_intern()
            || self::is_fitnesswart()
            || self::is_admin() ) return true;
        // 9.39.0: Der Meldungs-Empfänger darf hinein — sieht aber nur „Freigaben“ und die Glocke
        if ( class_exists( 'LSV07I_Meldung_Export' ) && LSV07I_Meldung_Export::ist_empfaenger() ) return true;

        // Auch wer per Rechteverwaltung ein Lese-Recht auf einen Bereich
        // besitzt, darf den internen Bereich betreten – sonst greift der
        // Gatekeeper vor der Bereichslogik und sperrt ihn komplett aus.
        if ( class_exists( 'LSV07I_Permissions' ) ) {
            $rechte = [
                LSV07I_Permissions::ABRECHNUNG_EIGEN_READ,
                LSV07I_Permissions::ABRECHNUNG_WART_READ,
                LSV07I_Permissions::ABRECHNUNG_KASSE_READ,
                LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ,
                LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ_ALL,
                LSV07I_Permissions::TRIATHLON_GRUPPE_READ,
                LSV07I_Permissions::FITNESS_GRUPPE_READ,
            ];
            foreach ( $rechte as $r ) {
                if ( LSV07I_Permissions::can_current( $r ) ) return true;
            }
        }
        return false;
    }

    /**
     * Darf dieser Nutzer ALLE Mannschaften sehen (statt als Trainer nur die
     * eigenen)? Rein lesend — Bearbeiten hängt weiterhin an den jeweiligen
     * Rechten und, bei Schwimmerdaten, an der Zuständigkeit für die
     * Mannschaft.
     */
    public static function sieht_alle_mannschaften() {
        if ( self::is_blocked() ) return false;
        if ( self::is_admin() || self::is_schwimmwart() ) return true;
        return class_exists( 'LSV07I_Permissions' )
            && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ_ALL );
    }

    public static function get_access_map() {
        $uid = get_current_user_id();
        $raw = self::raw_is_admin();
        $perm = class_exists( 'LSV07I_Permissions' );
        $can_wart  = $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_WART_READ );
        $can_kasse = $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ );
        $can_eigen = $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_EIGEN_READ );

        $is_sw = self::is_schwimmwart() || $can_wart;
        $is_fw = self::is_finanzwart()  || $can_kasse;

        // Kleiner Helfer: volle Bereichsrolle ODER spezifisches Leserecht.
        $tab = function( $rolle_ok, $recht ) use ( $perm ) {
            return $rolle_ok || ( $perm && LSV07I_Permissions::can_current( $recht ) );
        };
        $sw_intern  = self::is_intern();
        $tri_intern = self::is_tri_intern();
        $fit_intern = self::is_fit_intern();

        // Pro-Tab-Sichtbarkeit: jeder Tab kann einzeln per Leserecht in der
        // Rechteverwaltung freigeschaltet werden. Wer die volle Bereichsrolle
        // hat, sieht ohnehin alle Tabs des Bereichs.
        $P = 'LSV07I_Permissions';
        $tabs = [
            // Schwimmen
            // Das Recht "alle Mannschaften einsehen" öffnet den Tab ebenfalls —
            // sonst wäre es allein vergeben wirkungslos.
            'sw_mann'    => $tab( $sw_intern, $P::SCHWIMMEN_MANNSCHAFT_READ )
                              || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_MANNSCHAFT_READ_ALL ) ),
            'sw_anw'     => $tab( $sw_intern, $P::SCHWIMMEN_ANW_READ ),
            // Mannschaftsbuch: wie die Anwesenheit an der Bereichsrolle oder
            // am eigenen Leserecht — es ist das Arbeitsheft der Trainerin
            // und soll ohne Rechte-Runde benutzbar sein.
            'sw_mb'      => $tab( $sw_intern, $P::MANNSCHAFTSBUCH_READ ),
            // Atteste: wie das Mannschaftsbuch an der Bereichsrolle oder am
            // eigenen Leserecht. Wer nur erinnern darf, kommt ebenfalls hinein
            // — sonst wäre das Mailrecht allein vergeben wirkungslos.
            'sw_attest'  => $tab( $sw_intern, $P::ATTEST_READ )
                              || ( $perm && ( LSV07I_Permissions::can_current( $P::ATTEST_MAIL )
                                            || LSV07I_Permissions::can_current( $P::ADMIN_ATTEST_MAIL ) ) ),
            'sw_wk'      => $tab( $sw_intern, $P::SCHWIMMEN_WETTKAMPF_READ ),
            'sw_spr'     => $tab( $sw_intern, $P::SCHWIMMEN_SPRINGER_READ ),
            'sw_bz'      => $tab( $sw_intern, $P::SCHWIMMEN_BESTZEIT_READ ),
            'sw_refl'    => $tab( $sw_intern, $P::SCHWIMMEN_REFLEXION_READ ),
            'sw_tp'      => $tab( $sw_intern, $P::SCHWIMMEN_TRAININGSPLAN_READ ),
            // Wettkampfmeldungen: bewusst OHNE Fallback auf die Bereichsrolle.
            // Der Tab erscheint nur, wenn das Leserecht ausdrücklich vergeben
            // wurde. Admin sieht ihn immer.
            'sw_meld'    => self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_MELDUNG_READ ) ),
            // 9.39.0: Freigaben — nur der Meldungs-Empfänger und der Admin
            'sw_meld_empf' => self::is_admin() || ( class_exists( 'LSV07I_Meldung_Export' ) && LSV07I_Meldung_Export::ist_empfaenger() ),
            // Trainerübersicht: zeigt Kontaktdaten aller Trainer und ist
            // deshalb standardmäßig nur für Administratoren sichtbar.
            // Alle anderen brauchen das eigene Leserecht, das in der
            // Rechteverwaltung einzeln vergeben werden kann.
            'sw_trainer' => self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_TRAINER_READ ) ),
            // Akte: zeigt Geburtsdatum, Anwesenheit, Bestzeiten und Kommentar
            // gebündelt je Person — bewusst OHNE Rollen-Fallback, muss
            // ausdrücklich vergeben werden.
            // Abzeichen: wer verwalten darf, oder wer eine Mannschaft sieht,
            // die schon Abzeichen hat (Trainer der Mannschaft, nur lesend).
            'sw_abz'     => class_exists( 'LSV07I_Ajax_Abzeichen' ) && LSV07I_Ajax_Abzeichen::reiter_sichtbar(),
            'sw_akte'    => self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_AKTE_READ ) ),
            // Trainer-Bereich "Sportler": eigene Sportler anlegen/bearbeiten
            // — bewusst OHNE Rollen-Fallback, muss ausdrücklich vergeben werden.
            'tr_sportler'=> self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_TR_SPORTLER_MANAGE ) ),
            // Triathlon
            'tri_mann'   => $tab( $tri_intern, $P::TRIATHLON_GRUPPE_READ ),
            'tri_anw'    => $tab( $tri_intern, $P::TRIATHLON_ANW_READ ),
            'tri_trainer'=> self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::TRIATHLON_TRAINER_READ ) ),
            // Fitness
            'fit_mann'   => $tab( $fit_intern, $P::FITNESS_GRUPPE_READ ),
            'fit_anw'    => $tab( $fit_intern, $P::FITNESS_ANW_READ ),
            'fit_trainer'=> self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::FITNESS_TRAINER_READ ) ),
            // Admin-Unterbereiche mit bereits vorhandenen, bisher aber nie
            // zur Sichtbarkeit genutzten granularen Rechten. Die zugehörigen
            // Backends (class-ajax-log/-saison/-atteste/-rechte.php) prüfen
            // diese Rechte bereits als Alternative zu is_admin() — hier wird
            // nur die fehlende UI-Seite nachgezogen, damit ein Nutzer mit nur
            // EINEM dieser Rechte auch tatsächlich an den passenden Tab kommt,
            // statt vom pauschalen Admin-Gate ausgesperrt zu bleiben.
            // Support-Modus (9.35.0): Administratoren oder eigenes Recht
            'adm_support' => self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::ADMIN_SUPPORT ) ),
            'adm_log'     => self::is_admin()
                               || ( $perm && ( LSV07I_Permissions::can_current( $P::ADMIN_LOG_READ )
                                             || LSV07I_Permissions::can_current( $P::ADMIN_PERMISSIONS_READ ) ) ),
            'adm_saison'  => self::is_admin()
                               || ( $perm && ( LSV07I_Permissions::can_current( $P::ADMIN_SAISON_READ )
                                             || LSV07I_Permissions::can_current( $P::ADMIN_SAISON_MANAGE ) ) ),
            'adm_atteste' => self::is_admin()
                               || ( $perm && LSV07I_Permissions::can_current( $P::ADMIN_ATTEST_MAIL ) ),
            'adm_rechte'  => self::is_admin()
                               || ( $perm && ( LSV07I_Permissions::can_current( $P::ADMIN_PERMISSIONS_READ )
                                             || LSV07I_Permissions::can_current( $P::ADMIN_PERMISSIONS_UPDATE ) ) ),
            // Sonderabrechnung: bewusst OHNE Rollen-Fallback (auch nicht
            // is_trainer()) — dieser Tab soll ausschliesslich per explizit
            // vergebenem Recht sichtbar werden, unabhaengig davon, ob
            // jemand generell Trainer ist. Admin sieht ihn zum Testen immer.
            'tr_sonder'  => self::is_admin()
                              || ( $perm && LSV07I_Permissions::can_current( $P::ABRECHNUNG_SONDER_EIGEN_READ ) ),
        ];

        return [
            'schwimmen'       => $sw_intern || $tabs['sw_mann'] || $tabs['sw_anw'] || $tabs['sw_wk']
                                   || $tabs['sw_spr'] || $tabs['sw_bz'] || $tabs['sw_refl']
                                   || $tabs['sw_meld'] || $tabs['sw_akte'] || $tabs['sw_tp']
                                   || $tabs['sw_mb'] || $tabs['sw_attest'] || $tabs['sw_abz'],
            'verwaltung'      => $is_sw || $is_fw,
            'trainer'         => self::is_trainer() || $can_eigen,
            'admin'           => self::is_admin(),
            'triathlon'       => $tri_intern || $tabs['tri_mann'] || $tabs['tri_anw'],
            'tri_verwaltung'  => self::is_triathlonwart() || $is_fw,
            'fitness'         => $fit_intern || $tabs['fit_mann'] || $tabs['fit_anw'],
            'fit_verwaltung'  => self::is_fitnesswart() || $is_fw,
            'is_schwimmwart'  => $is_sw,
            'is_finanzwart'   => $is_fw,
            'is_triathlonwart'=> self::is_triathlonwart(),
            'is_fitnesswart'  => self::is_fitnesswart(),
            'is_admin'        => self::is_admin(),
            'is_admin_raw'    => $raw,
            'sieht_alle_mannschaften' => self::sieht_alle_mannschaften(),
            'is_trainer'      => self::is_trainer() || $can_eigen,
            // Wettkampf-Freigabe: eigenes Recht, kein Rollen-Fallback (siehe check()).
            'can_wk_approve'  => self::is_admin()
                                   || ( $perm && LSV07I_Permissions::can_current( $P::SCHWIMMEN_WETTKAMPF_APPROVE ) ),
            'tabs'            => $tabs,
        ];
    }

    /**
     * Der Einmal-Schlüssel stimmt nicht — sagen, WARUM.
     *
     * Drei Gründe, und jeder verlangt etwas anderes. „Ungültige Anfrage"
     * stand für alle drei und half bei keinem:
     *
     * 1. Abgemeldet. Dann hilft nur neu anmelden.
     * 2. Die Anfrage war zu gross. PHP wirft sie dann komplett weg,
     *    mitsamt dem Schlüssel — neu laden ändert daran nichts, die
     *    Datei muss kleiner werden.
     * 3. Der Schlüssel ist abgelaufen, weil die Seite lange offen stand.
     *
     * Die EINE Stelle dafür: Jeder Endpunkt, der den Schlüssel selbst
     * prüft, ruft bei einem Fehlschlag hierher. Die Methode antwortet
     * und beendet die Anfrage.
     */
    public static function schluessel_abgelehnt() {
        if ( ! is_user_logged_in() ) {
            wp_send_json_error( [ 'message' => 'Sie sind nicht mehr angemeldet — die Sitzung ist '
                . 'abgelaufen. Bitte die Seite neu laden und erneut anmelden. '
                . 'Die letzte Eingabe wurde nicht gespeichert.', 'grund' => 'abgemeldet' ], 403 );
        }
        $zu_gross = LSV07I_Meldung::anfrage_zu_gross();
        if ( $zu_gross !== '' ) {
            wp_send_json_error( [ 'message' => $zu_gross, 'grund' => 'zu_gross' ], 413 );
        }
        wp_send_json_error( [ 'message' => 'Der Sicherheitsschlüssel dieser Seite ist abgelaufen — '
            . 'das passiert, wenn sie lange offen stand oder Sie sich zwischendurch neu '
            . 'angemeldet haben. Bitte die Seite neu laden. '
            . 'Die letzte Eingabe wurde nicht gespeichert.', 'grund' => 'schluessel' ], 403 );
    }

    public static function check( $required = 'intern' ) {
        if ( ! check_ajax_referer( 'lsv07i_nonce', 'nonce', false ) ) self::schluessel_abgelehnt();
        $ok = false;
        // Permission-Fallback: wer das passende Recht hat, wird auch dann
        // zugelassen, wenn ihm die klassische WP-Rolle fehlt. So greifen die
        // in der Rechteverwaltung vergebenen Bereichsrechte tatsächlich.
        $perm = class_exists( 'LSV07I_Permissions' );
        switch ( $required ) {
            case 'intern':          $ok = self::is_intern();                                          break;
            // Nur-Lesen-Zugang zum Schwimmbereich (Mannschaftsliste = gemeinsame
            // Basis fast aller Tabs). Deshalb: volle intern-Rolle ODER IRGENDEIN
            // Schwimmen-Tab-Leserecht. So bekommt z.B. auch jemand mit reinem
            // Anwesenheits-Leserecht die zum Befüllen nötige Mannschaftsliste.
            case 'schwimmen_read':  $ok = self::is_intern()
                                          || ( $perm && (
                                                 LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MANNSCHAFT_READ_ALL )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_ANW_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_WETTKAMPF_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_SPRINGER_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_BESTZEIT_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_REFLEXION_READ )
                                              // Meldungen brauchen die Mannschaftsliste zum Auswählen
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_READ ) ) ); break;
            // Tab-spezifische Lese-Zugänge: jeweils volle intern-Rolle ODER
            // das Leserecht des betreffenden Tabs. So kann ein Nutzer z.B.
            // nur die Bestzeiten sehen, ohne Zugriff auf alle anderen Tabs.
            case 'sw_anw_read':     $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_ANW_READ ) ); break;
            // Mannschaftsbuch: Lesen wie die Anwesenheit. Schreiben hängt
            // zusätzlich daran, ob die Mannschaft zur Person gehört — das
            // prüft der Endpunkt selbst, nicht dieses Gatter.
            case 'mb_read':         $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::MANNSCHAFTSBUCH_READ ) ); break;
            case 'mb_edit':         $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::MANNSCHAFTSBUCH_EDIT ) ); break;
            // Atteste. Lesen darf auch, wer nur erinnern darf — sonst sähe
            // er einen leeren Reiter. Verschicken hängt dagegen allein am
            // Recht, nicht an der Bereichsrolle.
            case 'attest_read':     $ok = self::is_intern()
                                          || ( $perm && ( LSV07I_Permissions::can_current( LSV07I_Permissions::ATTEST_READ )
                                                        || LSV07I_Permissions::can_current( LSV07I_Permissions::ATTEST_MAIL )
                                                        || LSV07I_Permissions::can_current( LSV07I_Permissions::ADMIN_ATTEST_MAIL ) ) ); break;
            case 'attest_edit':     $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ATTEST_EDIT ) ); break;
            case 'attest_mail':     $ok = self::is_admin()
                                          || ( $perm && ( LSV07I_Permissions::can_current( LSV07I_Permissions::ATTEST_MAIL )
                                                        || LSV07I_Permissions::can_current( LSV07I_Permissions::ADMIN_ATTEST_MAIL ) ) ); break;
            case 'sw_wk_read':      $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_WETTKAMPF_READ ) ); break;
            case 'sw_spr_read':     $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_SPRINGER_READ ) ); break;
            case 'sw_bz_read':      $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_BESTZEIT_READ ) ); break;
            case 'sw_refl_read':    $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_REFLEXION_READ ) ); break;
            case 'sw_tp_read':      $ok = self::is_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_TRAININGSPLAN_READ ) ); break;
            // Wettkampfmeldungen: ausschliesslich per Recht, kein Rollen-Fallback.
            case 'sw_meld_read':    $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_READ ) ); break;
            case 'sw_meld_edit':    $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EDIT ) ); break;
            // 9.39.0: Ansicht des Meldungs-Empfängers (Konto unter Admin → Mails gewählt)
            case 'meld_empfang':    $ok = self::is_admin() || ( class_exists( 'LSV07I_Meldung_Export' ) && LSV07I_Meldung_Export::ist_empfaenger() ); break;
            case 'sw_meld_export':  $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_EXPORT ) ); break;
            case 'sw_meld_delete':  $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_MELDUNG_DELETE ) ); break;
            // Wettkampf-Freigabe: ausschliesslich per Recht, kein Rollen-Fallback —
            // wer freigeben darf, wird ausdrücklich in der Rechteverwaltung benannt.
            case 'sw_wk_approve':   $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_WETTKAMPF_APPROVE ) ); break;
            // Akte: ausschliesslich per Recht, kein Rollen-Fallback — siehe
            // Kommentar bei get_access_map()['tabs']['sw_akte'].
            case 'sw_akte_read':    $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_AKTE_READ ) ); break;
            // Trainer-Bereich "Sportler": ausschliesslich per Recht, kein
            // Rollen-Fallback — siehe Kommentar bei get_access_map()['tabs']['tr_sportler'].
            case 'tr_sportler_manage': $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_TR_SPORTLER_MANAGE ) ); break;
            case 'tri_read':        $ok = self::is_tri_intern()
                                          || ( $perm && (
                                                 LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_GRUPPE_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_ANW_READ ) ) ); break;
            case 'tri_anw_read':    $ok = self::is_tri_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_ANW_READ ) ); break;
            case 'fit_read':        $ok = self::is_fit_intern()
                                          || ( $perm && (
                                                 LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_GRUPPE_READ )
                                              || LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_ANW_READ ) ) ); break;
            case 'fit_anw_read':    $ok = self::is_fit_intern()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_ANW_READ ) ); break;
            // Trainerübersicht der Sportbereiche: Admin ODER das eigens dafür
            // vergebene Leserecht. Bewusst KEIN Fallback auf die Bereichsrolle.
            case 'sw_trainer_read': $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::SCHWIMMEN_TRAINER_READ ) ); break;
            case 'tri_trainer_read':$ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::TRIATHLON_TRAINER_READ ) ); break;
            case 'fit_trainer_read':$ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::FITNESS_TRAINER_READ ) ); break;
            case 'trainer':         $ok = self::is_trainer()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_EIGEN_READ ) ); break;
            // Sonderabrechnung: bewusst KEIN is_trainer()-Fallback — siehe
            // Kommentar bei get_access_map()['tabs']['tr_sonder'].
            case 'sonder_eigen':    $ok = self::is_admin()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_SONDER_EIGEN_READ ) ); break;
            // Die EIGENEN Stammdaten (Stundensatz, Bankdaten): für alle, die
            // den Reiter sehen — Trainer, eigene Abrechnung ODER nur
            // Sonderabrechnung (die rechnet ebenfalls mit dem Stundensatz).
            case 'stammdaten':      $ok = self::is_admin() || self::is_trainer()
                                          || ( $perm && ( LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_EIGEN_READ )
                                                        || LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_SONDER_EIGEN_READ ) ) ); break;
            case 'schwimmwart':     $ok = self::is_schwimmwart()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_WART_READ ) ); break;
            case 'finanzwart':      $ok = self::is_finanzwart()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ ) ); break;
            case 'verwaltung':      $ok = self::is_schwimmwart() || self::is_finanzwart()
                                          || ( $perm && ( LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_WART_READ )
                                                       || LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ ) ) ); break;
            case 'admin':           $ok = self::is_admin();                                           break;
            case 'admin_raw':       $ok = self::raw_is_admin();                                       break;
            case 'tri_intern':      $ok = self::is_tri_intern();                                      break;
            case 'triathlonwart':   $ok = self::is_triathlonwart();                                   break;
            case 'tri_verwaltung':  $ok = self::is_triathlonwart() || self::is_finanzwart()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ ) ); break;
            case 'fit_intern':      $ok = self::is_fit_intern();                                      break;
            case 'fitnesswart':     $ok = self::is_fitnesswart();                                     break;
            case 'fit_verwaltung':  $ok = self::is_fitnesswart() || self::is_finanzwart()
                                          || ( $perm && LSV07I_Permissions::can_current( LSV07I_Permissions::ABRECHNUNG_KASSE_READ ) ); break;
        }
        if ( ! $ok ) {
            wp_send_json_error( [ 'message' => 'Sie haben keine Berechtigung fuer diese Aktion.' ], 403 );
        }
    }
}
