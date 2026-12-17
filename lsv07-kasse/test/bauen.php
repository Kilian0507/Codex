<?php
// Testhilfe: baut eine Export-Datei wie der interne Bereich (gleiche PHP-Klasse): php bauen.php < {apps:[KASSE1..], abrechnungen:[...], schluessel:'verein'|'fremd'}
define( 'ABSPATH', '/x/' );
function wp_json_encode( $d, $f = 0 ) { return json_encode( $d, $f ); }
require __DIR__ . '/../../lsv07-intern/includes/class-kassenapp-format.php';
$F = 'LSV07I_Kassenapp_Format';
$in = json_decode( file_get_contents( 'php://stdin' ), true );
$datei = sys_get_temp_dir() . '/lsv07kasse-test-verein-' . preg_replace( '/[^a-z0-9]/', '', $in['schluessel'] ?? 'verein' ) . '.key';
if ( ! file_exists( $datei ) ) file_put_contents( $datei, base64_encode( sodium_crypto_sign_keypair() ) );
$kp = base64_decode( file_get_contents( $datei ) );
$vc = $F::code( 'VEREIN1', sodium_crypto_sign_publickey( $kp ) );
if ( ! $in['apps'] ) { echo json_encode( [ 'verein' => $vc ] ); exit; }
$pks = array_map( fn( $c ) => $F::code_lesen( 'KASSE1', $c ), $in['apps'] );
$inhalt = [ 'typ' => 'abrechnungen', 'export_id' => $in['export_id'] ?? bin2hex( random_bytes( 8 ) ), 'verein' => 'LSV 07', 'exportiert_von' => 'Test', 'erstellt' => date( 'c' ), 'abrechnungen' => $in['abrechnungen'] ];
echo json_encode( [ 'datei' => $F::bauen( $inhalt, $pks, sodium_crypto_sign_secretkey( $kp ), 'LSV 07' ), 'verein' => $F::code( 'VEREIN1', sodium_crypto_sign_publickey( $kp ) ) ] );
