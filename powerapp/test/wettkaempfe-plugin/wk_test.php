<?php
/* Prüfungen für lsv07-wettkaempfe gegen echtes WordPress und den Graph-Nachbau. */
$_SERVER['HTTP_HOST'] = '127.0.0.1:8099';
require '/tmp/claude-0/s/931970418413/scratchpad/wp/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
$ok = 0; $fehl = [];
$zus = function ( $b, $t ) use ( &$ok, &$fehl ) { if ( $b ) { $ok++; echo "✓ $t\n"; } else { $fehl[] = $t; echo "✗ $t\n"; } };
$r = activate_plugin( 'lsv07-wettkaempfe/lsv07-wettkaempfe.php' );
$zus( ! is_wp_error( $r ) && is_plugin_active( 'lsv07-wettkaempfe/lsv07-wettkaempfe.php' ), 'Plugin aktiviert' );
@unlink( __DIR__ . '/anfragen.log' );

// Einstellungen speichern (wie das Formular), Geheimnis verschlüsselt
$admin = get_users( [ 'role' => 'administrator', 'number' => 1 ] )[0];
wp_set_current_user( $admin->ID );
delete_option( 'lsv07wk_einstellungen' ); delete_option( 'lsv07wk_geheimnis' );
$_POST = wp_slash( [ 'tenant' => 'abc-123', 'client' => '0000aaaa-1111-2222-3333-444455556666', 'geheim' => 'geheim-123', 'site' => 'https://verein.sharepoint.com/sites/oe', 'tage' => 14, 'cache' => 15,
                     '_wpnonce' => wp_create_nonce( 'lsv07wk_speichern' ) ] );
$_REQUEST = $_POST;
add_filter( 'wp_redirect', function () { throw new Exception( 'umgeleitet' ); } );
try { LSV07WK::speichern(); } catch ( Exception $e ) {}
$roh = (string) get_option( 'lsv07wk_geheimnis' );
$zus( $roh !== '' && strpos( base64_decode( $roh ), 'geheim-123' ) === false && strpos( serialize( get_option( 'lsv07wk_einstellungen' ) ), 'geheim' ) === false, 'Geheimnis nur verschlüsselt gespeichert' );
$o = get_option( 'lsv07wk_einstellungen' );
$zus( $o['site'] === 'https://verein.sharepoint.com/sites/oe' && $o['tenant'] === 'abc-123', 'Einstellungen übernommen' );
// ungültige Site-Adresse wird verworfen
$_POST['site'] = 'https://boese.example.com/x'; $_POST['geheim'] = ''; $_REQUEST = $_POST;
try { LSV07WK::speichern(); } catch ( Exception $e ) {}
$zus( get_option( 'lsv07wk_einstellungen' )['site'] === '' && get_option( 'lsv07wk_geheimnis' ) === $roh, 'Fremde Site-Adresse abgelehnt, Geheimnis bleibt' );
$_POST['site'] = 'https://verein.sharepoint.com/sites/oe'; $_REQUEST = $_POST;
try { LSV07WK::speichern(); } catch ( Exception $e ) {}

// Daten lesen und darstellen
$d = LSV07WK::daten( true );
$zus( is_array( $d ) && count( $d ) === 2, 'Wettkämpfe aus Graph gelesen' );
$w = $d[1]['id'] === 5 ? $d[1] : $d[0];
$zus( count( $w['links'] ) === 1 && $w['links'][0]['url'] === 'https://example.org/live', 'Nur http(s)-Links übernommen (javascript: verworfen)' );
$zus( $w['mannschaften'] === [ 'Leistung', 'Nachwuchs' ] && $w['dokumente'][0]['name'] === 'a.pdf', 'Mannschaften und Dokumente gelesen' );
$html = LSV07WK::render();
$zus( strpos( $html, '<script>' ) === false && strpos( $html, 'Pokal' ) !== false, 'Ausgabe escaped (kein Skript)' );
$zus( strpos( $html, 'Alt' ) === false, 'Lange vergangener Wettkampf ausgeblendet' );
$zus( preg_match( '#lsv07-wk(/|%2F)v1(/|%2F)datei#', $html ) && strpos( $html, 'sharepoint.com' ) === false, 'Dokumente nur über den eigenen Endpunkt verlinkt' );
// Zwischenspeicher: zweiter Aufruf fragt Graph nicht
$vorher = substr_count( (string) @file_get_contents( __DIR__ . '/anfragen.log' ), 'Wettkaempfe' );
LSV07WK::daten();
$zus( substr_count( (string) @file_get_contents( __DIR__ . '/anfragen.log' ), 'Wettkaempfe' ) === $vorher, 'Zwischenspeicher genutzt' );

// Download-Endpunkt über HTTP
$basis = rest_url( 'lsv07-wk/v1/datei' );
$g = wp_remote_get( add_query_arg( [ 'wk' => 5, 'd' => 'a.pdf' ], $basis ), [ 'timeout' => 20 ] );
$zus( wp_remote_retrieve_response_code( $g ) === 200 && strpos( wp_remote_retrieve_body( $g ), '%PDF' ) === 0 && wp_remote_retrieve_header( $g, 'x-content-type-options' ) === 'nosniff', 'Veröffentlichtes Dokument wird ausgeliefert (nosniff)' );
$g = wp_remote_get( add_query_arg( [ 'wk' => 5, 'd' => 'geheim.pdf' ], $basis ), [ 'timeout' => 20 ] );
$zus( wp_remote_retrieve_response_code( $g ) === 404, 'Nicht gelistete Datei: 404' );
$g = wp_remote_get( add_query_arg( [ 'wk' => 5, 'd' => '../../x.pdf' ], $basis ), [ 'timeout' => 20 ] );
$zus( wp_remote_retrieve_response_code( $g ) === 404, 'Pfad-Tricks: 404' );
$g = wp_remote_get( add_query_arg( [ 'wk' => 99, 'd' => 'a.pdf' ], $basis ), [ 'timeout' => 20 ] );
$zus( wp_remote_retrieve_response_code( $g ) === 404, 'Fremder Wettkampf: 404' );

// Falsches Geheimnis: freundliche Meldung, kein Absturz
delete_transient( 'lsv07wk_token' ); delete_transient( 'lsv07wk_daten' );
$_POST['geheim'] = 'falsch'; $_REQUEST = $_POST;
try { LSV07WK::speichern(); } catch ( Exception $e ) {}
$html = LSV07WK::render();
$zus( strpos( $html, 'nicht abrufbar' ) !== false, 'Falsche Zugangsdaten: freundliche Meldung' );
$e = LSV07WK::daten( true );
$zus( is_wp_error( $e ) && strpos( $e->get_error_message(), 'falsch' ) === false && strpos( $e->get_error_message(), 'abgelehnt' ) !== false, 'Fehlermeldung ohne Geheimnis' );

deactivate_plugins( 'lsv07-wettkaempfe/lsv07-wettkaempfe.php' );
delete_option( 'lsv07wk_einstellungen' ); delete_option( 'lsv07wk_geheimnis' );
echo "\n$ok bestanden, " . count( $fehl ) . " fehlgeschlagen\n";
exit( $fehl ? 1 : 0 );
