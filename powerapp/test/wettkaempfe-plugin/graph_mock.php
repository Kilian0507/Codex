<?php
// Nachbau Microsoft-Anmeldung + Graph für lsv07-wettkaempfe
$u = parse_url($_SERVER['REQUEST_URI']); $p = rawurldecode($u['path']);
file_put_contents(__DIR__ . '/anfragen.log', $_SERVER['REQUEST_METHOD'] . ' ' . $_SERVER['REQUEST_URI'] . "\n", FILE_APPEND);
header('Content-Type: application/json');
if (preg_match('#^/[^/]+/oauth2/v2.0/token$#', $p)) {
  if (($_POST['client_secret'] ?? '') !== 'geheim-123' || ($_POST['grant_type'] ?? '') !== 'client_credentials') { http_response_code(401); echo json_encode(['error' => 'invalid_client']); exit; }
  echo json_encode(['access_token' => 'tok', 'expires_in' => 3600]); exit;
}
if ($p === '/dl/a') { header('Content-Type: application/pdf'); echo "%PDF-1.4 test"; exit; }
if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer tok') { http_response_code(401); echo '{"error":{"code":"InvalidAuthenticationToken"}}'; exit; }
if ($p === '/v1.0/sites/verein.sharepoint.com:/sites/oe') { echo json_encode(['id' => 'site1']); exit; }
if ($p === '/v1.0/sites/site1/lists/Wettkaempfe/items') {
  $heute = date('Y-m-d');
  echo json_encode(['value' => [
    ['fields' => ['Title' => '<script>alert(1)</script>Pokal', 'QuelleID' => '5', 'Ort' => 'Halle', 'Von' => date('Y-m-d', strtotime('+10 days')) . 'T12:00:00Z', 'Bis' => date('Y-m-d', strtotime('+11 days')) . 'T12:00:00Z',
      'Mannschaften' => 'Leistung, Nachwuchs', 'Links' => json_encode([['Title' => 'Böse', 'Adresse' => 'javascript:alert(1)'], ['Title' => 'Live', 'Adresse' => ['Url' => 'https://example.org/live', 'Description' => 'Live']]]),
      'Dokumente' => json_encode([['Typ' => 'ausschreibung', 'FileLeafRef' => 'a.pdf', 'FileRef' => '/sites/intern/WettkampfDokumente/a.pdf']])]],
    ['fields' => ['Title' => 'Alt', 'QuelleID' => '6', 'Ort' => 'X', 'Von' => '2020-01-01T12:00:00Z', 'Bis' => '2020-01-01T12:00:00Z']],
  ]]); exit;
}
// jede Datei „gibt es“ — die Prüfung muss das Plugin leisten
if (strpos($p, '/v1.0/sites/site1/drive/root:/') === 0) { echo json_encode(['size' => 13, '@microsoft.graph.downloadUrl' => 'http://127.0.0.1:8093/dl/a']); exit; }
http_response_code(404); echo '{"error":{"code":"itemNotFound"}}';
