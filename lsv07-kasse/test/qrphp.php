<?php
define('ABSPATH', '/x/');
require __DIR__ . '/../../lsv07-abrechnung/includes/class-qr.php';
$in = json_decode( file_get_contents( 'php://stdin' ), true );
$out = [];
foreach ( $in as $t ) { $m = LSV07A_QR::matrix( $t ); $out[] = $m ? implode( '', array_map( 'implode', $m['module'] ) ) : null; }
$ib = []; foreach ( [ 'DE89370400440532013000', 'DE89 3704 0044 0532 0130 01', 'de89370400440532013000', 'AT611904300234573201', 'XX00', 'GB82WEST12345698765432' ] as $i ) $ib[] = LSV07A_QR::iban( $i );
$ep = []; foreach ( [ [ 'name' => 'Anna Müller', 'iban' => 'DE89370400440532013000', 'betrag' => 87.6, 'zweck' => "Abr\nQ3" ], [ 'name' => '', 'iban' => 'DE89370400440532013000', 'betrag' => 1 ], [ 'name' => 'X', 'iban' => 'DE89370400440532013000', 'betrag' => 1, 'bic' => 'COBADEFF' ], [ 'name' => 'X', 'iban' => 'DE89370400440532013000', 'betrag' => 1, 'bic' => 'CO' ] ] as $f ) $ep[] = LSV07A_QR::epc( $f );
echo json_encode( [ 'm' => $out, 'iban' => $ib, 'epc' => $ep ] );
